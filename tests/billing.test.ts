import { afterAll, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { db } from "../src/lib/db";
import { fullFixture } from "./browser/support";
import {
  activeStudentBilling,
  billingCsv,
  billingPeriod,
} from "../src/domain/billing";
import { permit, roleLabel } from "../src/domain/access";
afterAll(async () => {
  await db.$disconnect();
});
const d = (iso: string) => new Date(`${iso}T00:00:00Z`);
async function resident(propertyId: string, residentType = "STUDENT") {
  const id = randomUUID();
  await db.user.create({
    data: {
      id,
      email: `billing-${id}@example.invalid`,
      name: `Billing resident ${id.slice(0, 6)}`,
      phone: `+999${id.replaceAll("-", "").slice(0, 12)}`,
      passwordHash: "not-used",
      residentType,
    },
  });
  await db.application.create({ data: { userId: id, propertyId } });
  return id;
}
it("counts each resident with a room allocated in the period once, and prices the semester", async () => {
  const f = await fullFixture();
  const [a, b, c] = f.room.beds.map((x) => x.id);
  const stay = async (
    userId: string,
    bedId: string,
    state: string,
    start: string,
    end: string,
  ) =>
    db.reservation.create({
      data: {
        propertyId: f.property.id,
        userId,
        bedId,
        state,
        startAt: d(start),
        endAt: d(end),
        expiresAt: state === "HOLD" ? new Date(Date.now() + 3600000) : null,
      },
    });
  const active = await resident(f.property.id);
  await stay(active, a, "ACTIVE", "2026-12-01", "2027-07-01");
  const moved = await resident(f.property.id);
  await stay(moved, b, "ENDED", "2026-11-01", "2027-02-01");
  await stay(moved, c, "CONFIRMED", "2027-02-01", "2027-06-01");
  const privateTenant = await resident(f.property.id, "PRIVATE");
  await stay(privateTenant, b, "CONFIRMED", "2027-03-01", "2027-05-01");
  // Not counted: a past resident, an applicant on a hold, a cancelled stay.
  const former = await resident(f.property.id);
  await stay(former, c, "ENDED", "2026-08-01", "2026-12-15");
  const applicant = await resident(f.property.id);
  await stay(applicant, a, "HOLD", "2027-07-01", "2027-12-01");
  const cancelled = await resident(f.property.id);
  await stay(cancelled, c, "CANCELLED", "2027-06-01", "2027-06-30");
  const report = await activeStudentBilling(f.people.ADMIN, f.property.id, {
    start: "2027-01",
    months: "6",
  });
  expect(report.activeStudents).toBe(3);
  expect(report.byType).toEqual({ STUDENT: 2, PRIVATE: 1 });
  expect(report.platformMinor).toBe(3n * 199n * 6n);
  expect(report.hostingMinor).toBe(60000n);
  const mover = report.residents.find((r) => r.userId === moved)!;
  expect(mover.rooms).toHaveLength(2);
  expect(mover.firstDay.toISOString().slice(0, 10)).toBe("2027-01-01");
  const csv = billingCsv(report);
  expect(csv).toHaveLength(4);
  expect(csv.flat()).not.toContain(former);
  expect(csv.flat()).not.toContain(applicant);
  await expect(
    activeStudentBilling(f.people.FINANCE, f.property.id, { start: "2027-01" }),
  ).rejects.toThrow("FORBIDDEN");
});
it("validates the billing period", () => {
  expect(billingPeriod({ start: "2027-07", months: 6 }).to.toISOString()).toBe(
    "2028-01-01T00:00:00.000Z",
  );
  expect(() => billingPeriod({ start: "2027-13" })).toThrow();
  expect(() => billingPeriod({ start: "2027-01", months: 13 })).toThrow();
});
it("Accommodation Administration reviews standard documents but never medical ones", async () => {
  const f = await fullFixture();
  await permit(f.people.ADMISSIONS, f.property.id, "kyc");
  await expect(
    permit(f.people.ADMISSIONS, f.property.id, "medical"),
  ).rejects.toThrow("FORBIDDEN");
  expect(roleLabel("ADMISSIONS")).toBe("Accommodation Administration");
  expect(roleLabel("ADMIN")).toBe("System Administrator");
  expect(roleLabel("SOMETHING_NEW")).toBe("something new");
});
