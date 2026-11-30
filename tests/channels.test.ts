import { afterEach, expect, it, vi } from "vitest";
import { randomBytes, randomUUID } from "node:crypto";
import { db } from "../src/lib/db";
import { fullFixture } from "./browser/support";
import { workOnce } from "../src/domain/worker";
import { emailUsage, emailWindows } from "../src/domain/channels";
import { encrypt } from "../src/lib/security";
process.env.DATA_KEY ||= randomBytes(32).toString("hex");
process.env.FILE_KEY ||= randomBytes(32).toString("hex");
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
function capture(status = 200) {
  const calls: { url: string; key: string; body: string }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: URL | string, init: RequestInit) => {
      calls.push({
        url: String(url),
        key: new Headers(init.headers).get("idempotency-key") || "",
        body: String(init.body),
      });
      return new Response("{}", { status });
    }),
  );
  return calls;
}
async function job(
  userId: string,
  propertyId: string | null,
  type: string,
  payload = {},
) {
  return db.outboxEvent.create({
    data: {
      type,
      userId,
      propertyId,
      payload,
      traceId: randomUUID(),
      createdAt: new Date(0),
    },
  });
}
const deliveries = (outboxEventId: string) =>
  db.delivery.findMany({
    where: { outboxEventId },
    orderBy: { channel: "asc" },
  });

it("delivers WhatsApp through the Fund's approved template on the Cloud API", async () => {
  const f = await fullFixture();
  vi.stubEnv("APP_URL", "https://example.invalid");
  vi.stubEnv("WHATSAPP_ACCESS_TOKEN", "synthetic-token");
  vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "1234567890");
  vi.stubEnv("WHATSAPP_TEMPLATE", "legacy_update");
  await db.notificationPreference.create({
    data: { userId: f.people.RESIDENT.id, email: false, whatsapp: true },
  });
  const calls = capture();
  const e = await job(f.people.RESIDENT.id, f.property.id, "payment.settled", {
    privateDetail: "NEVER SENT",
  });
  await workOnce();
  const mine = calls.filter((c) => c.key === e.id);
  expect(mine).toHaveLength(1);
  expect(mine[0].url).toBe(
    "https://graph.facebook.com/v21.0/1234567890/messages",
  );
  const body = JSON.parse(mine[0].body);
  expect(body.type).toBe("template");
  expect(body.template.name).toBe("legacy_update");
  expect(body.to).toBe(f.people.RESIDENT.phone.replace(/^\+/, ""));
  expect(mine[0].body).not.toContain("NEVER SENT");
  expect((await deliveries(e.id)).map((d) => [d.channel, d.state])).toEqual([
    ["WHATSAPP", "DELIVERED"],
  ]);
  expect(
    (await db.outboxEvent.findUniqueOrThrow({ where: { id: e.id } })).state,
  ).toBe("DELIVERED");
});

it("an opted-in channel the Fund has not connected is skipped without blocking email", async () => {
  const f = await fullFixture();
  vi.stubEnv("APP_URL", "https://example.invalid");
  vi.stubEnv("RESEND_API_KEY", "synthetic-key");
  vi.stubEnv("EMAIL_FROM", "test@example.invalid");
  vi.stubEnv("SMSPOP_API_KEY", "");
  vi.stubEnv("WHATSAPP_ACCESS_TOKEN", "");
  await db.notificationPreference.create({
    data: {
      userId: f.people.RESIDENT.id,
      email: true,
      sms: true,
      whatsapp: true,
    },
  });
  const calls = capture();
  const e = await job(f.people.RESIDENT.id, f.property.id, "lease.issued");
  await workOnce();
  expect(calls.filter((c) => c.key === e.id).map((c) => c.url)).toEqual([
    "https://api.resend.com/emails",
  ]);
  expect(
    (await deliveries(e.id)).map((d) => [d.channel, d.state, d.lastError]),
  ).toEqual([
    ["EMAIL", "DELIVERED", null],
    ["SMS", "SKIPPED", "SMS_PROVIDER_NOT_CONFIGURED"],
    ["WHATSAPP", "SKIPPED", "WHATSAPP_PROVIDER_NOT_CONFIGURED"],
  ]);
  expect(
    (await db.outboxEvent.findUniqueOrThrow({ where: { id: e.id } })).state,
  ).toBe("DELIVERED");
});

it("defers notices at the email allowance without counting a failure, while keeping a reserve for sign-in codes", async () => {
  const f = await fullFixture();
  vi.stubEnv("APP_URL", "https://example.invalid");
  vi.stubEnv("RESEND_API_KEY", "synthetic-key");
  vi.stubEnv("EMAIL_FROM", "test@example.invalid");
  const usage = await emailUsage();
  // One message left today, and that one is reserved for identity codes.
  vi.stubEnv("EMAIL_DAILY_LIMIT", String(usage.today + 1));
  vi.stubEnv("EMAIL_MONTHLY_LIMIT", String(usage.month + 1000));
  vi.stubEnv("EMAIL_IDENTITY_RESERVE", "1");
  const calls = capture();
  const notice = await job(
    f.people.RESIDENT.id,
    f.property.id,
    "payment.settled",
  );
  const code = await job(f.people.ADMIN.id, null, "identity.email", {
    encrypted: encrypt("123456"),
    channel: "EMAIL",
  });
  await workOnce();
  const deferred = await db.outboxEvent.findUniqueOrThrow({
    where: { id: notice.id },
  });
  expect(deferred.state).toBe("PENDING");
  expect(deferred.attempts).toBe(0);
  expect(deferred.lastError).toBe("EMAIL_QUOTA_DEFERRED");
  expect(deferred.availableAt.getTime()).toBe(emailWindows().nextDay.getTime());
  expect((await deliveries(notice.id))[0].state).toBe("DEFERRED");
  expect(calls.some((c) => c.key === notice.id)).toBe(false);
  expect(calls.filter((c) => c.key === code.id)).toHaveLength(1);
  expect(
    (await db.outboxEvent.findUniqueOrThrow({ where: { id: code.id } })).state,
  ).toBe("DELIVERED");
});

it("counts the email allowance by Harare day and month", () => {
  const before = emailWindows(new Date("2026-11-30T21:59:00Z"));
  expect(before.dayStart.toISOString()).toBe("2026-11-29T22:00:00.000Z");
  expect(before.monthStart.toISOString()).toBe("2026-10-31T22:00:00.000Z");
  const after = emailWindows(new Date("2026-11-30T22:00:00Z"));
  expect(after.dayStart.toISOString()).toBe("2026-11-30T22:00:00.000Z");
  expect(after.monthStart.toISOString()).toBe("2026-11-30T22:00:00.000Z");
  expect(after.nextMonth.toISOString()).toBe("2026-12-31T22:00:00.000Z");
});
