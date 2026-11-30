import { db, transaction, type Tx } from "../lib/db";
import { event } from "./events";
const DAY = 86400000;
// Lease reminders go out at these points before the end date, once each. A
// lease first seen inside a window gets that window's reminder only.
export const LEASE_REMINDER_DAYS = [60, 30, 14, 7, 1] as const;
export function leaseMilestone(endAt: Date, now: Date) {
  const daysLeft = Math.ceil((endAt.getTime() - now.getTime()) / DAY);
  if (daysLeft < 0) return null;
  return [...LEASE_REMINDER_DAYS].reverse().find((d) => daysLeft <= d) ?? null;
}
// Overdue requests escalate in two tiers, each notified once: first to the
// property manager (and the assignee), then to the System Administrator.
export const seniorEscalationMs = () =>
  Number(process.env.SLA_SENIOR_ESCALATION_HOURS || 24) * 3600000;
export function escalationLevel(dueAt: Date, now: Date) {
  if (dueAt >= now) return 0;
  return now.getTime() - dueAt.getTime() >= seniorEscalationMs() ? 2 : 1;
}
const LEASE_STAFF = [
  "ADMIN",
  "ADMISSIONS",
  "PROPERTY_MANAGER",
  "LEASING_OFFICER",
];
async function staffIds(tx: Tx, propertyId: string, roles: string[]) {
  return (
    await tx.membership.findMany({
      where: { propertyId, role: { in: roles }, user: { active: true } },
      distinct: ["userId"],
      select: { userId: true },
    })
  ).map((m) => m.userId);
}
async function claimOnce(tx: Tx, externalId: string) {
  if (
    await tx.inboxEvent.findUnique({
      where: { provider_externalId: { provider: "scheduler", externalId } },
    })
  )
    return false;
  await tx.inboxEvent.create({
    data: { provider: "scheduler", externalId, payloadHash: externalId },
  });
  return true;
}
export async function scheduledReminders(now = new Date()) {
  let ticketCursor: string | undefined, leaseCursor: string | undefined;
  let escalations = 0,
    leaseReminders = 0;
  const seniorBefore = new Date(now.getTime() - seniorEscalationMs());
  while (true) {
    const tickets = await db.ticket.findMany({
      where: {
        dueAt: { lt: now },
        status: { notIn: ["RESOLVED", "CLOSED"] },
        OR: [
          { escalationLevel: 0 },
          { escalationLevel: 1, dueAt: { lt: seniorBefore } },
        ],
      },
      orderBy: { id: "asc" },
      ...(ticketCursor ? { cursor: { id: ticketCursor }, skip: 1 } : {}),
      take: 100,
    });
    for (const t of tickets) {
      const level = escalationLevel(t.dueAt, now);
      if (level <= t.escalationLevel) continue;
      const created = await transaction(async (tx) => {
        const changed = await tx.ticket.updateMany({
          where: { id: t.id, escalationLevel: { lt: level } },
          data: { escalationLevel: level, escalatedAt: now },
        });
        if (!changed.count) return false;
        await event(
          tx,
          "scheduler",
          t.propertyId,
          "service_request.sla_escalated",
          t.id,
          { level, dueAt: t.dueAt.toISOString() },
          t.userId,
        );
        let recipients =
          level === 1
            ? await staffIds(tx, t.propertyId, ["PROPERTY_MANAGER"])
            : await staffIds(tx, t.propertyId, ["ADMIN"]);
        if (!recipients.length)
          recipients = await staffIds(tx, t.propertyId, ["ADMIN"]);
        if (level === 1 && t.assignedTo) recipients.push(t.assignedTo);
        for (const userId of new Set(recipients))
          await tx.notification.create({
            data: {
              userId,
              title:
                level === 1
                  ? "Service request past its response time"
                  : "Service request escalated to administration",
              body: `"${t.subject.slice(0, 80)}" (${t.priority.toLowerCase()}) is ${level === 1 ? "overdue" : `more than ${Math.round(seniorEscalationMs() / 3600000)} hours overdue`}. Reference ${t.id}.`,
            },
          });
        return true;
      });
      if (created) escalations++;
    }
    if (tickets.length < 100) break;
    ticketCursor = tickets.at(-1)!.id;
  }
  const horizon = new Date(now.getTime() + LEASE_REMINDER_DAYS[0] * DAY);
  while (true) {
    const leases = await db.lease.findMany({
      where: {
        status: "EXECUTED",
        reservation: {
          state: { in: ["ACTIVE", "CONFIRMED"] },
          endAt: { gte: now, lte: horizon },
        },
      },
      include: { reservation: true },
      orderBy: { id: "asc" },
      ...(leaseCursor ? { cursor: { id: leaseCursor }, skip: 1 } : {}),
      take: 100,
    });
    for (const l of leases) {
      const milestone = leaseMilestone(l.reservation.endAt, now);
      if (milestone === null) continue;
      const created = await transaction(async (tx) => {
        if (!(await claimOnce(tx, `expiry:${l.id}:${milestone}`))) return false;
        await event(
          tx,
          "scheduler",
          l.propertyId,
          "lease.expiry_reminder",
          l.id,
          { endAt: l.reservation.endAt.toISOString(), daysBefore: milestone },
          l.userId,
        );
        for (const userId of await staffIds(tx, l.propertyId, LEASE_STAFF))
          await tx.notification.create({
            data: {
              userId,
              title: `Lease ends in ${milestone} day${milestone === 1 ? "" : "s"}`,
              body: `Lease ${l.id} ends on ${l.reservation.endAt.toISOString().slice(0, 10)}. Check for a renewal request or plan the check-out.`,
            },
          });
        return true;
      });
      if (created) leaseReminders++;
    }
    if (leases.length < 100) break;
    leaseCursor = leases.at(-1)!.id;
  }
  return { escalations, leaseReminders };
}
