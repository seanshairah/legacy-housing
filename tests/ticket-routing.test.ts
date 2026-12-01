import { afterAll, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { db } from "../src/lib/db";
import { createTicket } from "../src/domain/operations";
import { assertTestDatabase } from "./safety";
assertTestDatabase();
afterAll(async () => {
  await db.$disconnect();
});
async function fixture() {
  const run = randomUUID();
  const property = await db.property.create({
    data: {
      name: "Synthetic ticket routing",
      slug: `routing-${run}`,
      description: "Synthetic routing fixture",
      location: "Test only",
    },
  });
  const roles = [
    "RESIDENT",
    "ADMISSIONS",
    "PROPERTY_MANAGER",
    "CARETAKER",
    "FINANCE",
    "AUDITOR",
  ] as const;
  const people: Record<string, { id: string }> = {};
  for (const role of roles) {
    people[role] = await db.user.create({
      data: {
        name: `Synthetic ${role}`,
        email: `routing-${run}-${role}@example.invalid`,
        phone: `routing-${run}-${role}`,
        passwordHash: "not-used-by-this-test",
        emailVerifiedAt: new Date(),
        phoneVerifiedAt: new Date(),
      },
    });
    if (role !== "RESIDENT")
      await db.membership.create({
        data: { userId: people[role].id, propertyId: property.id, role },
      });
  }
  await db.application.create({
    data: {
      propertyId: property.id,
      userId: people.RESIDENT.id,
      status: "ACTIVE",
    },
  });
  return { property, people };
}
const notices = (userId: string, ref: string) =>
  db.notification.findMany({
    where: { userId, body: { contains: ref } },
  });
it("routes a student complaint to the Accommodation Administrator and the Property Manager only", async () => {
  const { property, people } = await fixture();
  const ticket = await createTicket(people.RESIDENT, {
    propertyId: property.id,
    type: "COMPLAINT",
    category: "Noise",
    priority: "HIGH",
    subject: "Synthetic noise complaint",
    body: "Synthetic complaint text, not real personal data.",
  });
  for (const role of ["ADMISSIONS", "PROPERTY_MANAGER"]) {
    const got = await notices(people[role].id, ticket.id);
    expect(got, role).toHaveLength(1);
    expect(got[0].title).toContain("Student complaint");
  }
  for (const role of ["FINANCE", "AUDITOR", "CARETAKER"])
    expect(await notices(people[role].id, ticket.id), role).toHaveLength(0);
  // The student gets their own receipt, not a staff alert.
  const own = await notices(people.RESIDENT.id, ticket.id);
  expect(own).toHaveLength(1);
  expect(own[0].title).not.toContain("Student complaint");
});
it("routes maintenance to the property manager and caretaker, not the admissions desk", async () => {
  const { property, people } = await fixture();
  const ticket = await createTicket(people.RESIDENT, {
    propertyId: property.id,
    type: "MAINTENANCE",
    category: "Plumbing",
    priority: "NORMAL",
    subject: "Synthetic leaking tap",
    body: "Synthetic maintenance text, not real personal data.",
  });
  expect(await notices(people.PROPERTY_MANAGER.id, ticket.id)).toHaveLength(1);
  expect(await notices(people.CARETAKER.id, ticket.id)).toHaveLength(1);
  expect(await notices(people.ADMISSIONS.id, ticket.id)).toHaveLength(0);
});
