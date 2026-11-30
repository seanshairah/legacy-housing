import { afterEach, expect, it, vi } from "vitest";
import { randomBytes, randomUUID } from "node:crypto";
import { db } from "../src/lib/db";
import { fullFixture } from "./browser/support";
import { reserve, paymentHoldGraceMs } from "../src/domain/inventory";
import { issueCharge, proposePayment } from "../src/domain/finance";
import { configureOrganisationPaynow } from "../src/domain/organisations";
import {
  expressPhone,
  initiatePaynow,
  paynowHash,
  pollInterval,
  pollPendingPaynow,
  verifyPaynow,
  checkReturnedPayment,
} from "../src/domain/paynow";
import { command } from "../src/domain/commands";
process.env.DATA_KEY ||= randomBytes(32).toString("hex");
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
const KEY = "synthetic-express-integration-key";
// A simulated Paynow merchant that signs every response like the real service.
function simulatedPaynow(status: () => string = () => "paid") {
  const posts: {
    path: string;
    reference: string;
    fields: Record<string, string>;
  }[] = [];
  const intents = new Map<string, string>();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: URL, init: RequestInit) => {
      const target = new URL(String(url));
      expect(target.origin).toBe("https://www.paynow.co.zw");
      const fields = Object.fromEntries(new URLSearchParams(String(init.body)));
      posts.push({
        path: target.pathname,
        reference:
          fields.reference || target.searchParams.get("reference") || "",
        fields,
      });
      let result: Record<string, string>;
      if (target.pathname.startsWith("/interface/")) {
        expect(verifyPaynow(fields, KEY)).toBe(true);
        intents.set(fields.reference, fields.amount);
        result = {
          status: "Ok",
          pollurl: `https://www.paynow.co.zw/poll?reference=${fields.reference}`,
          ...(target.pathname.endsWith("initiatetransaction")
            ? {
                browserurl: `https://www.paynow.co.zw/hosted?r=${fields.reference}`,
              }
            : { instructions: "Dial to approve" }),
          paynowreference: `pn-${fields.reference}`,
        };
      } else {
        const reference = target.searchParams.get("reference")!;
        result = {
          reference,
          amount: intents.get(reference)!,
          paynowreference: `pn-${reference}`,
          status: status(),
        };
      }
      return new Response(
        new URLSearchParams({ ...result, hash: paynowHash(result, KEY) }),
      );
    }),
  );
  return posts;
}
async function merchantFixture() {
  vi.stubEnv("APP_URL", "https://example.invalid");
  const organisation = await db.organisation.create({
    data: {
      name: "Synthetic express merchant",
      slug: `express-${randomUUID()}`,
      legalEntity: "Synthetic entity",
    },
  });
  const f = await fullFixture(organisation.id);
  await db.organisationMembership.create({
    data: {
      organisationId: organisation.id,
      userId: f.people.ADMIN.id,
      role: "ADMIN",
    },
  });
  await configureOrganisationPaynow(f.people.ADMIN, organisation.id, {
    mode: "live",
    credentials: {
      integrationId: "express-merchant",
      integrationKey: KEY,
      currency: "USD",
    },
  });
  const { reservation } = await reserve(f.people.RESIDENT, {
    bedId: f.room.beds[0].id,
    startAt: f.start,
    endAt: f.end,
    consent: true,
    termsVersion: "application-policy-v1",
  });
  await issueCharge(f.people.FINANCE, {
    userId: f.people.RESIDENT.id,
    propertyId: f.property.id,
    category: "RENT",
    reference: `INV-${f.run}`,
    description: "Synthetic express invoice",
    amount: "25.00",
    dueAt: f.start,
  });
  return { f, reservation };
}

it("normalises wallet numbers and refuses a number on the wrong network", () => {
  expect(expressPhone("ECOCASH", "+263 77 123 4567")).toEqual({
    method: "ecocash",
    phone: "0771234567",
  });
  expect(expressPhone("ONEMONEY", "263711234567").phone).toBe("0711234567");
  expect(() => expressPhone("ONEMONEY", "0771234567")).toThrow(
    "MOBILE_WALLET_NUMBER_INVALID",
  );
  expect(() => expressPhone("ECOCASH", "12345")).toThrow(
    "MOBILE_WALLET_NUMBER_INVALID",
  );
  expect(() => expressPhone("CARD", "0771234567")).toThrow(
    "UNSUPPORTED_PAYNOW_CHANNEL",
  );
});

it("sends an EcoCash prompt by express checkout and keeps the hold alive once while the student approves", async () => {
  const { f, reservation } = await merchantFixture();
  const soon = new Date(Date.now() + 2 * 60000);
  await db.reservation.update({
    where: { id: reservation.id },
    data: { expiresAt: soon },
  });
  const posts = simulatedPaynow(() => "sent");
  const result = await command(f.people.RESIDENT, "payment", {
    userId: f.people.RESIDENT.id,
    propertyId: f.property.id,
    amount: "25.00",
    method: "PAYNOW_ECOCASH",
    walletPhone: "0771234567",
    idempotencyKey: randomUUID(),
  });
  const payment = await db.payment.findFirstOrThrow({
    where: { userId: f.people.RESIDENT.id, method: "PAYNOW" },
  });
  expect(result).toEqual({
    redirect: `https://example.invalid/portal?payment=${payment.id}&notice=approve`,
  });
  const sent = posts.find((p) => p.path === "/interface/remotetransaction")!;
  expect(sent.fields.phone).toBe("0771234567");
  expect(sent.fields.method).toBe("ecocash");
  expect(payment.paynowChannel).toBe("ECOCASH");
  expect(payment.redirectUrl).toBeNull();
  expect(payment.pollUrl).toContain("paynow.co.zw/poll");
  const held = await db.reservation.findUniqueOrThrow({
    where: { id: reservation.id },
  });
  expect(held.state).toBe("HOLD");
  expect(held.expiresAt!.getTime()).toBeGreaterThan(
    Date.now() + paymentHoldGraceMs() - 60000,
  );
  // Asking again does not send another prompt or extend again.
  await initiatePaynow(f.people.RESIDENT, payment.id, "0771234567");
  expect(posts.filter((p) => p.path.startsWith("/interface/"))).toHaveLength(1);
  expect(
    await db.auditEvent.count({
      where: { action: "hold.extended_for_payment", objectId: reservation.id },
    }),
  ).toBe(1);
});

it("never revives an expired hold when payment starts late", async () => {
  const { f, reservation } = await merchantFixture();
  const past = new Date(Date.now() - 60000);
  await db.reservation.update({
    where: { id: reservation.id },
    data: { expiresAt: past },
  });
  simulatedPaynow(() => "sent");
  const p = await proposePayment(f.people.RESIDENT, {
    userId: f.people.RESIDENT.id,
    propertyId: f.property.id,
    amount: "25.00",
    method: "PAYNOW",
    idempotencyKey: randomUUID(),
  });
  await initiatePaynow(f.people.RESIDENT, p.id);
  const after = await db.reservation.findUniqueOrThrow({
    where: { id: reservation.id },
  });
  expect(after.expiresAt!.getTime()).toBe(past.getTime());
});

it("polls a payment whose callback never arrived, settles it once and then slows down", async () => {
  const { f } = await merchantFixture();
  let state = "sent";
  const posts = simulatedPaynow(() => state);
  const p = await proposePayment(f.people.RESIDENT, {
    userId: f.people.RESIDENT.id,
    propertyId: f.property.id,
    amount: "25.00",
    method: "PAYNOW",
    idempotencyKey: randomUUID(),
  });
  await initiatePaynow(f.people.RESIDENT, p.id);
  const polls = () =>
    posts.filter((x) => x.path === "/poll" && x.reference === p.reference)
      .length;
  // Let the worker reach this payment first in a shared test database.
  await db.payment.update({
    where: { id: p.id },
    data: { lastPolledAt: new Date(0) },
  });
  const first = new Date();
  await db.payment.updateMany({
    where: { method: "PAYNOW", status: "PENDING", id: { not: p.id } },
    data: { lastPolledAt: first },
  });
  await pollPendingPaynow(first);
  expect(polls()).toBe(1);
  expect(
    (await db.payment.findUniqueOrThrow({ where: { id: p.id } })).status,
  ).toBe("PENDING");
  // Within the interval nothing is polled again.
  await pollPendingPaynow(new Date(first.getTime() + 30000));
  expect(polls()).toBe(1);
  state = "paid";
  await pollPendingPaynow(new Date(first.getTime() + 61000));
  expect(polls()).toBe(2);
  const settled = await db.payment.findUniqueOrThrow({ where: { id: p.id } });
  expect(settled.status).toBe("PAID");
  expect(await db.receipt.count({ where: { paymentId: p.id } })).toBe(1);
  await pollPendingPaynow(new Date(first.getTime() + 3600000));
  expect(polls()).toBe(2);
  expect(pollInterval(10 * 60000)).toBe(60000);
  expect(pollInterval(2 * 3600000)).toBe(600000);
  expect(pollInterval(24 * 3600000)).toBe(3600000);
});

it("checks the result when the payer returns, but never for someone else's payment", async () => {
  const { f } = await merchantFixture();
  const posts = simulatedPaynow(() => "cancelled");
  const p = await proposePayment(f.people.RESIDENT, {
    userId: f.people.RESIDENT.id,
    propertyId: f.property.id,
    amount: "25.00",
    method: "PAYNOW",
    idempotencyKey: randomUUID(),
  });
  await initiatePaynow(f.people.RESIDENT, p.id);
  await checkReturnedPayment(f.people.OTHER.id, p.id);
  expect(posts.filter((x) => x.path === "/poll")).toHaveLength(0);
  await checkReturnedPayment(f.people.RESIDENT.id, p.id);
  await checkReturnedPayment(f.people.RESIDENT.id, p.id);
  expect(posts.filter((x) => x.path === "/poll")).toHaveLength(1);
  const after = await db.payment.findUniqueOrThrow({ where: { id: p.id } });
  expect(after.status).toBe("CANCELLED");
  expect(await db.allocation.count({ where: { paymentId: p.id } })).toBe(0);
});
