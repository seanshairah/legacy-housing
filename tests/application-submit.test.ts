import { afterAll, expect, it } from "vitest";
import { randomBytes, randomUUID } from "node:crypto";
import { db } from "../src/lib/db";
import { fullFixture, testPdf } from "./browser/support";
import {
  reserve,
  reviewApplication,
  submitApplication,
  REQUIRED_DOCUMENTS,
} from "../src/domain/inventory";
import { listAdmissionsReviews } from "../src/domain/admissions";
import { upload } from "../src/domain/documents";
import { assertTestDatabase } from "./safety";
assertTestDatabase();
process.env.DATA_KEY ||= randomBytes(32).toString("hex");
process.env.FILE_KEY ||= randomBytes(32).toString("hex");
const previousStorage = process.env.STORAGE_ROOT;
process.env.STORAGE_ROOT = ".data/ticket-test-private";
afterAll(async () => {
  if (previousStorage === undefined) delete process.env.STORAGE_ROOT;
  else process.env.STORAGE_ROOT = previousStorage;
  await db.$disconnect();
});
async function draft() {
  const f = await fullFixture();
  const student = f.people.RESIDENT;
  const { application, reservation } = await reserve(student, {
    bedId: f.room.beds[0].id,
    startAt: f.start,
    endAt: f.end,
    consent: true,
    termsVersion: "application-policy-v1",
  });
  const user = await db.user.findUniqueOrThrow({ where: { id: student.id } });
  const addDocs = async () => {
    for (const kind of REQUIRED_DOCUMENTS(user.residentType))
      await db.document.create({
        data: {
          userId: student.id,
          propertyId: f.property.id,
          applicationId: application.id,
          kind,
          filename: `${kind}.pdf`,
          mime: "application/pdf",
          bytes: 100,
          hash: randomUUID(),
          storageKey: randomUUID(),
          state: "CLEAN",
          scanResult: "CLEAN",
        },
      });
  };
  return { f, student, application, reservation, addDocs };
}

it("a student can reserve and upload documents before verifying any contact", async () => {
  const f = await fullFixture();
  const student = f.people.RESIDENT;
  await db.user.update({
    where: { id: student.id },
    data: { emailVerifiedAt: null, phoneVerifiedAt: null },
  });
  const { application } = await reserve(student, {
    bedId: f.room.beds[0].id,
    startAt: f.start,
    endAt: f.end,
    consent: true,
    termsVersion: "application-policy-v1",
  });
  expect(application.status).toBe("DRAFT");
  const doc = await upload(student, {
    propertyId: f.property.id,
    applicationId: application.id,
    kind: "IDENTITY",
    filename: "id.pdf",
    bytes: await testPdf(),
  });
  expect(doc.state).toBe("QUARANTINED");
});

it("submitting needs an emergency contact, every required document and a live hold", async () => {
  const { f, student, application, reservation, addDocs } = await draft();
  await db.user.update({
    where: { id: student.id },
    data: { emergencyName: null, emergencyPhone: null },
  });
  await expect(submitApplication(student, application.id)).rejects.toThrow(
    "EMERGENCY_CONTACT_REQUIRED",
  );
  await db.user.update({
    where: { id: student.id },
    data: { emergencyName: "Parent", emergencyPhone: "+263770000099" },
  });
  await expect(submitApplication(student, application.id)).rejects.toThrow(
    "DOCUMENTS_REQUIRED",
  );
  await addDocs();
  // Someone else cannot submit it for them.
  await expect(
    submitApplication(f.people.OTHER, application.id),
  ).rejects.toThrow("FORBIDDEN");
  // A lapsed hold has to be re-chosen first.
  await db.reservation.update({
    where: { id: reservation.id },
    data: { expiresAt: new Date(Date.now() - 1000) },
  });
  await expect(submitApplication(student, application.id)).rejects.toThrow(
    "HOLD_EXPIRED_RESELECT_BED",
  );
});

it("a draft is private; submitting shows it to staff, alerts admissions and holds the bed through review", async () => {
  const { f, student, application, reservation, addDocs } = await draft();
  await addDocs();
  const staff = f.people.ADMISSIONS;
  const listed = async () =>
    (await listAdmissionsReviews(staff, f.property.id)).data.map((a) => a.id);
  expect(await listed()).not.toContain(application.id);
  const submitted = await submitApplication(student, application.id);
  expect(submitted.status).toBe("SUBMITTED");
  expect(await listed()).toContain(application.id);
  // The bed stays held for review: about 72 hours, well past the short hold.
  const held = await db.reservation.findUniqueOrThrow({
    where: { id: reservation.id },
  });
  expect(held.expiresAt!.getTime() - Date.now()).toBeGreaterThan(71 * 3600000);
  // The admissions desk is told; Finance is not.
  expect(
    await db.notification.count({
      where: {
        userId: staff.id,
        title: { startsWith: "New application" },
        body: { contains: application.id },
      },
    }),
  ).toBe(1);
  expect(
    await db.notification.count({
      where: {
        userId: f.people.FINANCE.id,
        body: { contains: application.id },
      },
    }),
  ).toBe(0);
  await expect(submitApplication(student, application.id)).rejects.toThrow(
    "APPLICATION_ALREADY_SUBMITTED",
  );
});

it("confirming an application gives the deposit a full window, not the time left on the short hold", async () => {
  const { f, student, application, reservation, addDocs } = await draft();
  await addDocs();
  await db.document.updateMany({
    where: { applicationId: application.id },
    data: { state: "APPROVED" },
  });
  await submitApplication(student, application.id);
  // Pretend review took almost all of the review window.
  await db.reservation.update({
    where: { id: reservation.id },
    data: { expiresAt: new Date(Date.now() + 3600000) },
  });
  await reviewApplication(
    f.people.ADMISSIONS,
    application.id,
    "APPROVED",
    "Documents checked",
  );
  const held = await db.reservation.findUniqueOrThrow({
    where: { id: reservation.id },
  });
  expect(held.expiresAt!.getTime() - Date.now()).toBeGreaterThan(71 * 3600000);
  const deposit = await db.charge.findFirstOrThrow({
    where: { userId: student.id, category: "DEPOSIT" },
  });
  expect(deposit.dueAt.getTime() - Date.now()).toBeGreaterThan(71 * 3600000);
});
