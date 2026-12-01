import { afterAll, beforeAll, expect, it } from "vitest";
import { randomBytes, randomUUID } from "node:crypto";
import { db } from "../src/lib/db";
import { assertTestDatabase } from "./safety";
import { decrypt, passwordHash } from "../src/lib/security";
import {
  CODE_MAX_ATTEMPTS,
  LOCKOUT_THRESHOLD,
  lockedAccounts,
  login,
  register,
  requestPasswordReset,
  resendVerification,
  session,
  setSmsMfa,
  unlockAccount,
  verifyCode,
} from "../src/domain/identity";
import { command } from "../src/domain/commands";
assertTestDatabase();
process.env.DATA_KEY ||= randomBytes(32).toString("hex");
const password = "Typed code regression password 2026!";
let digest = "",
  serial = 0;
beforeAll(async () => {
  digest = await passwordHash(password);
});
afterAll(async () => {
  await db.$disconnect();
});
const phone = () =>
  `+2637${Date.now().toString().slice(-6)}${String(serial++).padStart(3, "0")}`;
// Codes only exist encrypted inside the outbox; read the latest one for a kind.
async function latestCode(userId: string, type: string) {
  const job = await db.outboxEvent.findFirstOrThrow({
    where: { userId, type },
    orderBy: { createdAt: "desc" },
  });
  const payload = job.payload as { encrypted: string; channel: string };
  return {
    code: decrypt(payload.encrypted).toString(),
    channel: payload.channel,
  };
}
async function person(verified = true) {
  const key = randomUUID();
  return db.user.create({
    data: {
      email: `codes-${key}@example.invalid`,
      name: "Synthetic code person",
      phone: phone(),
      passwordHash: digest,
      ...(verified
        ? { emailVerifiedAt: new Date(), phoneVerifiedAt: new Date() }
        : {}),
    },
  });
}
async function propertyWithAdmin() {
  const key = randomUUID();
  const property = await db.property.create({
    data: {
      name: "Synthetic code property",
      slug: `codes-${key}`,
      description: "Synthetic",
      location: "Test only",
    },
  });
  const admin = await db.user.create({
    data: {
      email: `codes-admin-${key}@example.invalid`,
      name: "Synthetic administrator",
      phone: phone(),
      passwordHash: digest,
      mfaConfirmed: true,
    },
  });
  await db.membership.create({
    data: { userId: admin.id, propertyId: property.id, role: "ADMIN" },
  });
  const finance = await db.user.create({
    data: {
      email: `codes-finance-${key}@example.invalid`,
      name: "Synthetic finance",
      phone: phone(),
      passwordHash: digest,
      mfaConfirmed: true,
    },
  });
  await db.membership.create({
    data: { userId: finance.id, propertyId: property.id, role: "FINANCE" },
  });
  return { property, admin, finance };
}

// A mobile code only exists when an SMS provider is configured.
async function withSms<T>(fn: () => Promise<T>) {
  const before = [process.env.SMSPOP_API_KEY, process.env.SMSPOP_SENDER_ID];
  process.env.SMSPOP_API_KEY = "test-sms-key";
  process.env.SMSPOP_SENDER_ID = "TEST";
  try {
    return await fn();
  } finally {
    for (const [i, k] of ["SMSPOP_API_KEY", "SMSPOP_SENDER_ID"].entries())
      if (before[i] === undefined) delete process.env[k];
      else process.env[k] = before[i];
  }
}

it("registration sends no codes: the student is in at once and verifies by email later", async () => {
  const email = `register-${randomUUID()}@example.invalid`;
  const id = await register({
    name: "Synthetic registrant",
    email,
    phone: phone(),
    password,
    institution: "Synthetic University",
  });
  // No codes, and the account works straight away.
  expect(
    await db.outboxEvent.count({
      where: { userId: id, type: { in: ["identity.email", "identity.phone"] } },
    }),
  ).toBe(0);
  expect(await session(await login(email, password))).not.toBeNull();
  // Defaults to a student: this is student accommodation.
  expect(
    (await db.user.findUniqueOrThrow({ where: { id } })).residentType,
  ).toBe("STUDENT");
  // Verifying is on request. Without SMS only the email code is sent.
  await resendVerification(email);
  expect(
    await db.outboxEvent.count({
      where: { userId: id, type: "identity.phone" },
    }),
  ).toBe(0);
  const { code } = await latestCode(id, "identity.email");
  expect(await verifyCode({ email, code })).toEqual({
    emailVerified: true,
    phoneVerified: false,
  });
  const { contactsVerified } = await import("../src/domain/contacts");
  const user = await db.user.findUniqueOrThrow({ where: { id } });
  expect(contactsVerified(user)).toBe(true);
  await withSms(async () => expect(contactsVerified(user)).toBe(false));
});

it("with SMS available, both the email and the mobile code are sent and each is bound to its own account", async () => {
  const email = `register-${randomUUID()}@example.invalid`;
  const id = await register({
    name: "Synthetic registrant",
    email,
    phone: phone(),
    password,
    institution: "Synthetic University",
  });
  await withSms(() => resendVerification(email));
  const emailCode = await latestCode(id, "identity.email");
  const smsCode = await latestCode(id, "identity.phone");
  expect(emailCode.code).toMatch(/^\d{6}$/);
  expect(emailCode.channel).toBe("EMAIL");
  expect(smsCode.channel).toBe("SMS");
  // A code is bound to its own account: another email cannot redeem it.
  const stranger = await person(false);
  await expect(
    verifyCode({ email: stranger.email, code: emailCode.code }),
  ).rejects.toThrow("INVALID_OR_EXPIRED_CODE");
  expect(await verifyCode({ email, code: emailCode.code })).toEqual({
    emailVerified: true,
    phoneVerified: false,
  });
  await expect(verifyCode({ email, code: emailCode.code })).rejects.toThrow(
    "INVALID_OR_EXPIRED_CODE",
  );
  expect(await verifyCode({ email, code: smsCode.code })).toEqual({
    emailVerified: true,
    phoneVerified: true,
  });
});

it("a code is spent after five wrong attempts, even when the right code follows", async () => {
  const u = await person(false);
  await resendVerification(u.email);
  const { code } = await latestCode(u.id, "identity.email");
  const wrong = code === "000000" ? "111111" : "000000";
  for (let i = 0; i < CODE_MAX_ATTEMPTS; i++)
    await expect(verifyCode({ email: u.email, code: wrong })).rejects.toThrow(
      "INVALID_OR_EXPIRED_CODE",
    );
  await expect(verifyCode({ email: u.email, code })).rejects.toThrow(
    "INVALID_OR_EXPIRED_CODE",
  );
  expect(
    (await db.user.findUniqueOrThrow({ where: { id: u.id } })).emailVerifiedAt,
  ).toBeNull();
});

it("resend replaces earlier codes and only covers contacts still unverified", async () => {
  const u = await person(false);
  await db.user.update({
    where: { id: u.id },
    data: { emailVerifiedAt: new Date() },
  });
  await withSms(() => resendVerification(u.email));
  const first = await latestCode(u.id, "identity.phone");
  await db.rateLimit.deleteMany({ where: { key: `resend:${u.email}` } });
  await withSms(() => resendVerification(u.email));
  const second = await latestCode(u.id, "identity.phone");
  expect(
    await db.outboxEvent.count({
      where: { userId: u.id, type: "identity.email" },
    }),
  ).toBe(0);
  if (first.code !== second.code)
    await expect(
      verifyCode({ email: u.email, code: first.code }),
    ).rejects.toThrow("INVALID_OR_EXPIRED_CODE");
  expect(
    (await verifyCode({ email: u.email, code: second.code })).phoneVerified,
  ).toBe(true);
  // Unknown emails get the same silent outcome.
  await expect(
    resendVerification(`nobody-${randomUUID()}@example.invalid`),
  ).resolves.toBeUndefined();
});

it("recovers by SMS only to a verified number, changes the password, ends sessions and cannot be replayed", async () => {
  const verified = await person(true);
  const before = await login(verified.email, password);
  await requestPasswordReset(verified.email, "SMS");
  const reset = await latestCode(verified.id, "identity.reset");
  expect(reset.channel).toBe("SMS");
  const next = "A recovered typed code password 2026!";
  await verifyCode({ email: verified.email, code: reset.code, password: next });
  expect(await session(before)).toBeNull();
  await expect(
    verifyCode({ email: verified.email, code: reset.code, password }),
  ).rejects.toThrow("INVALID_OR_EXPIRED_CODE");
  expect(await login(verified.email, next)).toBeTruthy();
  // A reset code cannot verify contacts, and a contact code cannot reset.
  const unverified = await person(false);
  await requestPasswordReset(unverified.email, "SMS");
  const fallback = await latestCode(unverified.id, "identity.reset");
  expect(fallback.channel).toBe("EMAIL");
  await expect(
    verifyCode({ email: unverified.email, code: fallback.code }),
  ).rejects.toThrow("INVALID_OR_EXPIRED_CODE");
});

it("locks after repeated wrong passwords, discloses the lock only with the right password, and unlocks by reset or administrator", async () => {
  const f = await propertyWithAdmin();
  const u = await person(true);
  await db.application.create({
    data: { userId: u.id, propertyId: f.property.id },
  });
  for (let i = 0; i < LOCKOUT_THRESHOLD; i++) {
    await db.rateLimit.deleteMany({ where: { key: `login:${u.email}` } });
    await expect(
      login(u.email, "Wrong password entirely 2026!"),
    ).rejects.toThrow("INVALID_CREDENTIALS");
  }
  await db.rateLimit.deleteMany({ where: { key: `login:${u.email}` } });
  await expect(login(u.email, "Wrong password entirely 2026!")).rejects.toThrow(
    "INVALID_CREDENTIALS",
  );
  await expect(login(u.email, password)).rejects.toThrow(
    "ACCOUNT_LOCKED_RESET_OR_CONTACT_ADMIN",
  );
  expect(
    await db.auditEvent.count({
      where: { objectId: u.id, action: "identity.account_locked" },
    }),
  ).toBe(1);
  expect(
    (await lockedAccounts(f.admin, f.property.id)).map((x) => x.id),
  ).toContain(u.id);
  await expect(lockedAccounts(f.finance, f.property.id)).rejects.toThrow(
    "FORBIDDEN",
  );
  await expect(
    command(f.finance, "account.unlock", {
      userId: u.id,
      reason: "Finance should not be able to unlock accounts",
    }),
  ).rejects.toThrow();
  await command(f.admin, "account.unlock", {
    userId: u.id,
    reason: "Identity confirmed in person at the residence office",
  });
  await db.rateLimit.deleteMany({ where: { key: `login:${u.email}` } });
  expect(await login(u.email, password)).toBeTruthy();
  expect(
    await db.auditEvent.count({
      where: {
        objectId: u.id,
        action: "identity.account_unlocked",
        actorId: f.admin.id,
      },
    }),
  ).toBe(1);
  await expect(
    unlockAccount(f.admin, {
      userId: u.id,
      reason: "Nothing left to unlock here",
    }),
  ).rejects.toThrow("ACCOUNT_NOT_LOCKED");
  // Self-service: a completed reset also clears a lock.
  await db.user.update({
    where: { id: u.id },
    data: { lockedAt: new Date(), failedLogins: LOCKOUT_THRESHOLD },
  });
  await requestPasswordReset(u.email, "EMAIL");
  const reset = await latestCode(u.id, "identity.reset");
  await verifyCode({
    email: u.email,
    code: reset.code,
    password: "Self unlocked typed code password 2026!",
  });
  const after = await db.user.findUniqueOrThrow({ where: { id: u.id } });
  expect(after.lockedAt).toBeNull();
  expect(after.failedLogins).toBe(0);
});

it("an SMS second step sends a sign-in code and accepts it once", async () => {
  const u = await person(true);
  await expect(
    setSmsMfa(u, { password: "Not the password at all 2026", enabled: "on" }),
  ).rejects.toThrow("PASSWORD_CONFIRMATION_FAILED");
  await setSmsMfa(u, { password, enabled: "on" });
  await expect(login(u.email, password)).rejects.toThrow("SMS_CODE_SENT");
  const { code, channel } = await latestCode(u.id, "identity.mfa_sms");
  expect(channel).toBe("SMS");
  const wrong = code === "000000" ? "111111" : "000000";
  await expect(login(u.email, password, wrong)).rejects.toThrow(
    "SMS_CODE_INVALID_OR_EXPIRED",
  );
  const raw = await login(u.email, password, code);
  expect((await session(raw))?.id).toBe(u.id);
  await db.rateLimit.deleteMany({ where: { key: `login:${u.email}` } });
  await expect(login(u.email, password, code)).rejects.toThrow(
    "SMS_CODE_INVALID_OR_EXPIRED",
  );
  // Requires a verified mobile number.
  const unverified = await person(false);
  await expect(
    setSmsMfa(unverified, { password, enabled: "on" }),
  ).rejects.toThrow("VERIFY_MOBILE_BEFORE_SMS_MFA");
});
