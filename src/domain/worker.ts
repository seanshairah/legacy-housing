import {
  assertNotificationVersion,
  notificationTemplate,
  identityNotification,
} from "./notification-templates";
import { operationalLog, operationalErrorCode } from "../lib/logger";
import { scheduledReminders } from "./scheduler";
import { billCurrentMonth } from "./tenancy";
import { db, transaction } from "../lib/db";
import { token, decrypt, hash } from "../lib/security";
import { expireHolds, offerWaitlist } from "./inventory";
import { scanDocument } from "./documents";
import { reconcilePaynow, pollPendingPaynow } from "./paynow";
import {
  type Channel,
  QuotaDeferred,
  assertEmailQuota,
  channelConfigured,
  sendEmail,
  sendSms,
  sendWhatsapp,
} from "./channels";
// Reminders and escalations are idempotent per tier/milestone; sweeping them
// once a minute is ample and keeps the five-second job loop light.
let lastReminderSweep = 0;
export async function workOnce() {
  await expireHolds();
  await billCurrentMonth();
  await offerWaitlist();
  if (Date.now() - lastReminderSweep >= 60000) {
    lastReminderSweep = Date.now();
    await scheduledReminders();
  }
  await pollPendingPaynow();
  for (const d of await db.document.findMany({
    where: { state: "QUARANTINED", nextScanAt: { lte: new Date() } },
    take: 10,
  })) {
    try {
      await scanDocument(d.id);
    } catch {
      await db.document.updateMany({
        where: { id: d.id, state: "QUARANTINED" },
        data: { scanResult: "SCANNER_UNAVAILABLE_OR_INTEGRITY_ERROR" },
      });
    }
  }
  // Recover abandoned leases; conditional claim prevents duplicate delivery by active workers.
  const recovered = await db.outboxEvent.updateMany({
    where: {
      state: "PROCESSING",
      lockedAt: { lt: new Date(Date.now() - 5 * 60000) },
    },
    data: { state: "PENDING", lockedAt: null },
  });
  if (recovered.count)
    operationalLog("worker.claims_recovered", {
      count: recovered.count,
      outcome: "recovered",
    });
  let processed = 0;
  const pending = await db.outboxEvent.findMany({
    where: { state: "PENDING", availableAt: { lte: new Date() } },
    take: 25,
    orderBy: { createdAt: "asc" },
  });
  for (const e of pending) {
    const claim = await db.outboxEvent.updateMany({
      where: { id: e.id, state: "PENDING" },
      data: {
        state: "PROCESSING",
        lockedAt: new Date(),
        attempts: { increment: 1 },
      },
    });
    if (!claim.count) continue;
    processed++;
    const started = Date.now();
    try {
      assertNotificationVersion(e.version);
      if (e.type === "announcement.published" && !e.userId)
        await fanOutAnnouncement(e);
      else if (e.type === "paynow.reconcile")
        await reconcilePaynow((e.payload as { paymentId: string }).paymentId);
      else if (e.userId) await deliver(e);
      // DELIVERED means a configured outbound operation succeeded, or an internal event was consumed.

      await db.outboxEvent.update({
        where: { id: e.id },
        data: { state: "DELIVERED", lastError: null, lockedAt: null },
      });
      operationalLog("worker.outbox_completed", {
        jobId: e.id,
        type: e.type,
        propertyId: e.propertyId,
        attempt: e.attempts + 1,
        outcome: e.userId ? "delivered" : "consumed",
        durationMs: Date.now() - started,
        templateVersion: e.version,
        traceId: e.traceId,
      });
    } catch (error) {
      const errorCode = operationalErrorCode(error);
      if (error instanceof QuotaDeferred) {
        // A quota wait is not a failure: it does not count towards dead-lettering.
        await db.outboxEvent.update({
          where: { id: e.id },
          data: {
            state: "PENDING",
            attempts: e.attempts,
            lastError: errorCode,
            lockedAt: null,
            availableAt: error.until,
          },
        });
        operationalLog("worker.outbox_deferred", {
          jobId: e.id,
          type: e.type,
          outcome: "deferred",
          errorCode,
          traceId: e.traceId,
        });
        continue;
      }
      await db.outboxEvent.update({
        where: { id: e.id },
        data: {
          state: e.attempts >= 4 ? "DEAD" : "PENDING",
          lastError: errorCode,
          lockedAt: null,
          availableAt: new Date(
            Date.now() + Math.min(3600, 2 ** (e.attempts + 1) * 30) * 1000,
          ),
        },
      });
      operationalLog(
        "worker.outbox_failed",
        {
          jobId: e.id,
          type: e.type,
          propertyId: e.propertyId,
          attempt: e.attempts + 1,
          outcome: e.attempts >= 4 ? "dead" : "retry",
          errorCode,
          durationMs: Date.now() - started,
          templateVersion: e.version,
          traceId: e.traceId,
        },
        "error",
      );
    }
  }
  return { processed, trace: token().slice(0, 8) };
}

async function fanOutAnnouncement(job: {
  id: string;
  propertyId: string | null;
  payload: unknown;
  version: number;
  traceId: string;
}) {
  const announcementId = (job.payload as { objectId?: string })?.objectId;
  if (!announcementId || !job.propertyId)
    throw new Error("ANNOUNCEMENT_SCOPE_MISMATCH");
  await transaction(async (tx) => {
    const announcement = await tx.announcement.findUnique({
      where: { id: announcementId },
    });
    if (!announcement || announcement.propertyId !== job.propertyId)
      throw new Error("ANNOUNCEMENT_SCOPE_MISMATCH");
    let cursor: string | undefined;
    while (true) {
      const recipients = await tx.user.findMany({
        where: {
          active: true,
          OR: [
            { memberships: { some: { propertyId: job.propertyId! } } },
            {
              applications: {
                some: {
                  propertyId: job.propertyId!,
                  status: { notIn: ["DECLINED", "WITHDRAWN", "ENDED"] },
                },
              },
            },
          ],
        },
        select: { id: true },
        orderBy: { id: "asc" },
        take: 100,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });
      const data = recipients.map((user) => ({
        id: `notice_${hash(`${job.id}:${user.id}`)}`,
        userId: user.id,
      }));
      await tx.notification.createMany({
        data: data.map((entry) => ({
          ...entry,
          title: "New property notice",
          body: "Read the complete property notice in your portal.",
        })),
        skipDuplicates: true,
      });
      await tx.outboxEvent.createMany({
        data: data.map((entry) => ({
          ...entry,
          propertyId: job.propertyId,
          type: "announcement.available",
          version: job.version,
          traceId: job.traceId,
          payload: { objectId: announcement.id },
        })),
        skipDuplicates: true,
      });
      if (recipients.length < 100) break;
      cursor = recipients.at(-1)!.id;
    }
  });
}

const IDENTITY_TYPES = [
  "identity.email",
  "identity.phone",
  "identity.reset",
  "identity.mfa_sms",
];
type Planned = { channel: Channel; subject: string; text: string };
// Each channel has its own delivery record, so a retry resends only what failed
// and an unconfigured optional channel never blocks the others.
async function deliver(e: {
  id: string;
  type: string;
  userId: string | null;
  payload: unknown;
  version: number;
}) {
  const u = await db.user.findUniqueOrThrow({ where: { id: e.userId! } });
  const identity = IDENTITY_TYPES.includes(e.type);
  let plan: Planned[];
  if (identity) {
    const payload = e.payload as { encrypted: string; channel?: string };
    const template = identityNotification(
      e.type,
      e.version,
      decrypt(payload.encrypted).toString(),
    );
    const channel: Channel =
      e.type === "identity.email"
        ? "EMAIL"
        : e.type === "identity.reset"
          ? payload.channel === "SMS"
            ? "SMS"
            : "EMAIL"
          : "SMS";
    plan = [
      {
        channel,
        subject: template.subject,
        text: channel === "EMAIL" ? template.email : template.sms,
      },
    ];
  } else {
    const template = notificationTemplate(
      e.type,
      e.version,
      process.env.APP_URL || "http://localhost:3001",
    );
    const preference = await db.notificationPreference.findUnique({
      where: { userId: u.id },
    });
    plan = [];
    if (preference?.email !== false)
      plan.push({
        channel: "EMAIL",
        subject: template.subject,
        text: template.email,
      });
    if (preference?.sms)
      plan.push({
        channel: "SMS",
        subject: template.subject,
        text: template.sms,
      });
    if (preference?.whatsapp)
      plan.push({
        channel: "WHATSAPP",
        subject: template.subject,
        text: template.sms,
      });
  }
  let failure: unknown;
  for (const item of plan) {
    const record = await db.delivery.upsert({
      where: {
        outboxEventId_channel: { outboxEventId: e.id, channel: item.channel },
      },
      create: { outboxEventId: e.id, userId: u.id, channel: item.channel },
      update: {},
    });
    if (["DELIVERED", "SKIPPED"].includes(record.state)) continue;
    const optional = !identity && item.channel !== "EMAIL";
    const skip = optional
      ? !channelConfigured(item.channel)
        ? `${item.channel}_PROVIDER_NOT_CONFIGURED`
        : !u.phoneVerifiedAt
          ? "MOBILE_NOT_VERIFIED"
          : null
      : null;
    if (skip) {
      await db.delivery.update({
        where: { id: record.id },
        data: { state: "SKIPPED", lastError: skip },
      });
      continue;
    }
    try {
      if (item.channel === "EMAIL") {
        await assertEmailQuota(identity);
        await sendEmail(u.email, item.subject, item.text, e.id);
      } else if (item.channel === "SMS")
        await sendSms(u.phone, item.text, e.id);
      else await sendWhatsapp(u.phone, item.text, e.id);
      await db.delivery.update({
        where: { id: record.id },
        data: {
          state: "DELIVERED",
          deliveredAt: new Date(),
          lastError: null,
          attempts: { increment: 1 },
        },
      });
    } catch (error) {
      const deferred = error instanceof QuotaDeferred;
      await db.delivery.update({
        where: { id: record.id },
        data: {
          state: deferred ? "DEFERRED" : "FAILED",
          lastError: operationalErrorCode(error),
          attempts: deferred ? undefined : { increment: 1 },
        },
      });
      if (!failure || (failure instanceof QuotaDeferred && !deferred))
        failure = error;
    }
  }
  if (failure) throw failure;
}
