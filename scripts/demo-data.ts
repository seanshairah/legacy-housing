// Demonstration data for showing the platform to the Fund.
//
// Every record is created through the platform's own domain functions
// (reserve, upload and scan, review, pay, lease, check-in, tickets), so the
// demo shows real behaviour, audit history and balances, not inserted rows.
// All people are fictional and use @demo.legacy.invalid addresses; no money
// moves and no agreement has legal effect.
//
// Guards: refuses to run unless DEMO_DATA=true and DEMO_DATABASE_CONFIRM names
// the target database, and refuses any database that already holds accounts
// that are not demo accounts. Needs the ClamAV scanner, and must run on the
// host whose STORAGE_ROOT the web app reads, because uploaded files are
// stored there.
//
//   DEMO_DATA=true DEMO_DATABASE_CONFIRM=<db name> npm run demo:data
//   npm run demo:codes      # current authenticator codes for demo staff
import { mkdir, writeFile } from "node:fs/promises";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { db } from "../src/lib/db";
import {
  passwordHash,
  token,
  hash,
  encrypt,
  decrypt,
  newTotpSecret,
  totp,
} from "../src/lib/security";
import {
  reserve,
  reviewApplication,
  submitApplication,
  joinWaitlist,
} from "../src/domain/inventory";
import { upload, scanDocument, reviewDocument } from "../src/domain/documents";
import {
  proposePayment,
  reviewProof,
  issueCharge,
} from "../src/domain/finance";
import {
  issueLease,
  submitSignedLease,
  executeLease,
  checkIn,
  checkOut,
} from "../src/domain/leases";
import { createTicket, updateTicket } from "../src/domain/operations";
import { billCurrentMonth } from "../src/domain/tenancy";
import { scheduledReminders } from "../src/domain/scheduler";
import { command } from "../src/domain/commands";
import { APPLICATION_POLICY_VERSION } from "../src/domain/policies";

const DOMAIN = "@demo.legacy.invalid";
const CREDENTIALS = ".data/demo-credentials.json";
const DAY = 86400000;
type Person = { id: string; email: string; name: string };

if (process.argv[2] === "codes") {
  // Prints the current six-digit code for each demo staff account.
  const staff = await db.user.findMany({
    where: { email: { endsWith: DOMAIN }, mfaConfirmed: true },
    orderBy: { email: "asc" },
  });
  for (const s of staff)
    console.log(
      `${s.email.padEnd(44)} ${totp(decrypt(s.mfaSecret!).toString()).generate()}`,
    );
  await db.$disconnect();
  process.exit(0);
}

const url = new URL(process.env.DATABASE_URL || "postgresql://invalid/none");
const database = url.pathname.replace(/^\//, "");
if (
  process.env.DEMO_DATA !== "true" ||
  process.env.DEMO_DATABASE_CONFIRM !== database
)
  throw new Error(
    `Refusing to write demo data. Set DEMO_DATA=true and DEMO_DATABASE_CONFIRM=${database} to confirm this database is for demonstration.`,
  );
const strangers = await db.user.count({
  where: { NOT: { email: { endsWith: DOMAIN } } },
});
if (strangers)
  throw new Error(
    `Refusing to write demo data: ${strangers} non-demo account(s) already exist in ${database}.`,
  );
if (await db.property.findUnique({ where: { slug: "legacy-heights-demo" } })) {
  console.log("Demo data already exists in this database. Nothing changed.");
  await db.$disconnect();
  process.exit(0);
}

const password = `Demo-${token().slice(0, 10)}-2026!`;
const digest = await passwordHash(password);
let phoneSerial = 100;
const credentials: { password: string; staff: Record<string, unknown>[] } = {
  password,
  staff: [],
};

async function person(
  slug: string,
  name: string,
  extra: Record<string, unknown> = {},
): Promise<Person> {
  const email = `${slug}${DOMAIN}`;
  const u = await db.user.create({
    data: {
      email,
      name,
      phone: `+26377${String(1000000 + phoneSerial++).slice(-7)}`,
      passwordHash: digest,
      emailVerifiedAt: new Date(),
      phoneVerifiedAt: new Date(),
      emergencyName: "Demo emergency contact",
      emergencyPhone: "+263772000000",
      ...extra,
    },
  });
  return { id: u.id, email, name };
}
async function staffMember(slug: string, name: string, roles: string[]) {
  const secret = newTotpSecret();
  const p = await person(slug, name, {
    mfaSecret: encrypt(secret),
    mfaConfirmed: true,
  });
  for (const role of roles)
    await db.membership.create({
      data: { userId: p.id, propertyId: property.id, role },
    });
  credentials.staff.push({
    email: p.email,
    roles,
    authenticatorSecret: secret,
    authenticatorUri: totp(secret).toString(),
  });
  return p;
}
const student = (slug: string, name: string, institution: string) =>
  person(slug, name, { residentType: "STUDENT", institution });

// ── Property, floors, rooms and beds ────────────────────────────────────
const property = await db.property.create({
  data: {
    name: "Legacy Heights · Demo",
    slug: "legacy-heights-demo",
    description:
      "Demonstration inventory for Legacy Heights Student Accommodation. Rooms, rates and people are illustrative until the Fund supplies its own.",
    location: "Harare · demonstration",
    published: true,
    // The longest hold the database allows (24 hours). Prepare the demo
    // data within a day of the demo so applicants' holds are still live.
    holdMinutes: 1440,
    depositMinor: 15000n,
    makerChecker: true,
  },
});
const building = await db.building.create({
  data: { propertyId: property.id, name: "Main block" },
});
const layout = [
  { category: "SINGLE", beds: 1, rate: 18000n },
  { category: "SHARED", beds: 2, rate: 14000n },
  { category: "SHARED", beds: 2, rate: 14000n },
  { category: "PREMIUM", beds: 1, rate: 24000n },
  { category: "SHARED", beds: 2, rate: 14000n },
  { category: "SINGLE", beds: 1, rate: 18000n },
];
const beds: { id: string; room: string; category: string }[] = [];
for (const [level, floorName] of [
  "Ground floor",
  "First floor",
  "Second floor",
  "Third floor",
].entries()) {
  const floor = await db.floor.create({
    data: { buildingId: building.id, name: floorName, level },
  });
  for (const [i, room] of layout.entries()) {
    const name = `${level + 1}0${i + 1}`;
    const created = await db.room.create({
      data: {
        floorId: floor.id,
        name,
        category: room.category,
        accessible: level === 0 && i === 0,
        monthlyMinor: room.rate,
        beds: {
          create: Array.from({ length: room.beds }, (_, b) => ({
            label: `Bed ${String.fromCharCode(65 + b)}`,
          })),
        },
      },
      include: { beds: true },
    });
    // Room 306 is out of service for maintenance and is never allocated.
    if (name !== "306")
      for (const b of created.beds)
        beds.push({ id: b.id, room: name, category: created.category });
  }
}
// One room is out of service for maintenance.
await db.bed.updateMany({
  where: { room: { name: "306", floor: { buildingId: building.id } } },
  data: { blocked: true },
});
const tenancyBody = [
  "LEGACY HEIGHTS DEMONSTRATION TENANCY CONDITIONS (NOT FOR LEGAL USE)",
  "1. The resident occupies the allocated bed for the dates shown in the agreement.",
  "2. Rent is due monthly in advance; the deposit secures the allocation.",
  "3. Quiet hours run from 22:00 to 06:00. Visitors sign in at reception.",
  "4. Report maintenance through the resident portal.",
  "This text illustrates the workflow. The Fund's approved conditions replace it before launch.",
].join("\n");
const template = await db.leaseTemplate.create({
  data: {
    propertyId: property.id,
    version: 1,
    title: "Demonstration tenancy agreement · not for legal use",
    body: tenancyBody,
    hash: hash(tenancyBody),
    approvedAt: new Date(),
    approvedBy: "DEMO_DATA",
  },
});

// ── Staff: the five Scope of Works roles plus a medical reviewer and auditor
const admin = await staffMember("admin", "Rudo Mhlanga", ["ADMIN"]);
const admissions = await staffMember("accommodation", "Tafadzwa Ncube", [
  "ADMISSIONS",
]);
const finance = await staffMember("finance", "Blessing Chari", ["FINANCE"]);
await staffMember("finance-approver", "Ruvimbo Sithole", ["FINANCE_APPROVER"]);
const manager = await staffMember("property", "Tinashe Mutasa", [
  "PROPERTY_MANAGER",
]);
const caretaker = await staffMember("caretaker", "Gift Dube", ["CARETAKER"]);
await staffMember("medical", "Dr Memory Banda", ["MEDICAL_REVIEWER"]);
await staffMember("auditor", "Kudakwashe Moyo", ["AUDITOR"]);

// ── Helpers that drive the real workflow ─────────────────────────────────
const today = new Date(new Date().toISOString().slice(0, 10));
const semesterEnd = new Date(today.getTime() + 150 * DAY);
const later = new Date(today.getTime() + 14 * DAY);
const nextBed = (category?: string) => {
  const i = beds.findIndex((b) => !category || b.category === category);
  if (i < 0) throw new Error("DEMO_INVENTORY_EXHAUSTED");
  return beds.splice(i, 1)[0].id;
};
async function pdf(title: string) {
  const doc = await PDFDocument.create(),
    page = doc.addPage([595, 842]),
    font = await doc.embedFont(StandardFonts.Helvetica);
  page.drawText(title, { x: 40, y: 780, size: 14, font });
  page.drawText(
    "DEMONSTRATION DOCUMENT. Not a real identity, bank or legal record.",
    {
      x: 40,
      y: 750,
      size: 10,
      font,
    },
  );
  return Buffer.from(await doc.save());
}
async function document(p: Person, kind: string, medical = false) {
  const d = await upload(p, {
    propertyId: property.id,
    kind,
    filename: `${kind.toLowerCase()}-${p.email.split("@")[0]}.pdf`,
    medicalConsent: medical,
    bytes: await pdf(`${kind} · ${p.name}`),
  });
  await scanDocument(d.id);
  return d;
}
const REQUIRED = ["IDENTITY", "RESIDENCE", "REGISTRATION"];
type Stage =
  | "DOCUMENTS_UPLOADED"
  | "KYC_APPROVED"
  | "DEPOSIT_DUE"
  | "PROOF_SUBMITTED"
  | "LEASE_ISSUED"
  | "LEASE_SIGNED"
  | "RESIDENT";
const order: Stage[] = [
  "DOCUMENTS_UPLOADED",
  "KYC_APPROVED",
  "DEPOSIT_DUE",
  "PROOF_SUBMITTED",
  "LEASE_ISSUED",
  "LEASE_SIGNED",
  "RESIDENT",
];
const reached = (stage: Stage, target: Stage) =>
  order.indexOf(stage) >= order.indexOf(target);
let bankSerial = 1000;
async function journey(
  p: Person,
  stage: Stage,
  opts: { start?: Date; category?: string; sponsor?: boolean } = {},
) {
  const start = opts.start || today;
  const { application } = await reserve(p, {
    bedId: nextBed(opts.category),
    startAt: start,
    endAt: semesterEnd,
    consent: true,
    termsVersion: APPLICATION_POLICY_VERSION,
    tenancyTermsHash: hash(tenancyBody),
    idempotencyKey: `demo-${p.id}`,
  });
  const docs = [];
  for (const kind of REQUIRED) docs.push(await document(p, kind));
  if (opts.sponsor) await document(p, "SPONSOR");
  // The student submits once their documents are in; staff see it from here.
  await submitApplication(p, application.id);
  if (!reached(stage, "KYC_APPROVED")) return { application };
  for (const d of docs)
    await reviewDocument(
      admissions,
      d.id,
      true,
      "Checked against the original at the residence office",
    );
  if (!reached(stage, "DEPOSIT_DUE")) return { application };
  await reviewApplication(
    admissions,
    application.id,
    "APPROVED",
    "Eligible: registered student, documents complete",
  );
  if (!reached(stage, "PROOF_SUBMITTED")) return { application };
  const proof = await document(p, "PAYMENT_PROOF");
  const payment = await proposePayment(p, {
    propertyId: property.id,
    userId: p.id,
    amount: "150.00",
    method: "BANK",
    proofDocumentId: proof.id,
    bankReference: `CBZ-DEMO-${bankSerial++}`,
    idempotencyKey: `demo-deposit-${p.id}`,
  });
  if (!reached(stage, "LEASE_ISSUED")) return { application };
  await reviewProof(
    finance,
    payment.id,
    "APPROVE",
    "Matched to the bank statement line (demonstration, no funds)",
  );
  const lease = await issueLease(admissions, application.id, template.id);
  if (!reached(stage, "LEASE_SIGNED")) return { application, lease };
  const signed = await document(p, "SIGNED_LEASE");
  await submitSignedLease(p, lease.id, signed.id, true);
  if (!reached(stage, "RESIDENT")) return { application, lease };
  await executeLease(
    admin,
    lease.id,
    "Signed copy checked against the issued agreement",
  );
  await checkIn(caretaker, lease.id);
  return { application, lease };
}

// ── Residents across every stage ─────────────────────────────────────────
const universities = [
  "University of Zimbabwe",
  "Harare Institute of Technology",
  "Women's University in Africa",
];
const residentNames = [
  "Tariro Chikore",
  "Munashe Gumbo",
  "Kudzai Marufu",
  "Rumbidzai Nyoni",
  "Tawanda Mapfumo",
  "Chipo Mazarura",
  "Nyasha Shumba",
  "Farai Mlambo",
  "Ropafadzo Zvobgo",
  "Takudzwa Musona",
  "Anesu Chiweshe",
  "Vimbai Ndlovu",
];
const residents: { p: Person; lease: { id: string } }[] = [];
for (const [i, name] of residentNames.entries()) {
  const p = await student(
    `resident-${String(i + 1).padStart(2, "0")}`,
    name,
    universities[i % 3],
  );
  const { lease } = await journey(p, "RESIDENT", { sponsor: i % 4 === 0 });
  residents.push({ p, lease: lease! });
}
const pipeline: [string, string, Stage][] = [
  ["applicant-documents", "Rutendo Makoni", "DOCUMENTS_UPLOADED"],
  ["applicant-review", "Simbarashe Chirwa", "KYC_APPROVED"],
  ["applicant-deposit", "Tendai Mukaro", "DEPOSIT_DUE"],
  ["applicant-proof", "Natasha Dzvairo", "PROOF_SUBMITTED"],
  ["applicant-lease", "Tapiwa Gwatidzo", "LEASE_ISSUED"],
  ["applicant-signed", "Panashe Murimi", "LEASE_SIGNED"],
];
for (const [slug, name, stage] of pipeline)
  await journey(await student(slug, name, universities[1]), stage, {
    start: later,
  });
// Declined application: the hold is released.
const declined = await student(
  "applicant-declined",
  "Lloyd Chinyanga",
  universities[0],
);
const { application: declinedApp } = await journey(
  declined,
  "DOCUMENTS_UPLOADED",
  { start: later },
);
await reviewApplication(
  admissions,
  declinedApp.id,
  "DECLINED",
  "Registration letter is for a different institution; welcome to reapply",
);
// A student with a medical declaration only the medical reviewer can open.
const medical = residents[2].p;
await document(medical, "MEDICAL", true);
// Waiting list and a browsing student with no application yet.
const waiting = await student("waitlist", "Sekai Chimombe", universities[2]);
await joinWaitlist(waiting, {
  propertyId: property.id,
  startAt: later,
  endAt: semesterEnd,
});
await student("browsing", "Ruvarashe Kanengoni", universities[0]);
// A student part-way through the application steps: bed held, one document
// uploaded, no emergency contact, nothing submitted yet.
const drafter = await student(
  "applicant-draft",
  "Chipo Madondo",
  universities[1],
);
await reserve(drafter, {
  bedId: nextBed(),
  startAt: later,
  endAt: semesterEnd,
  consent: true,
  termsVersion: APPLICATION_POLICY_VERSION,
  tenancyTermsHash: hash(tenancyBody),
  idempotencyKey: `demo-${drafter.id}`,
});
await document(drafter, "IDENTITY");
await db.user.update({
  where: { id: drafter.id },
  data: { emergencyName: null, emergencyPhone: null },
});
// A locked account for the administrator unlock queue.
await db.application.create({
  data: {
    userId: (await student("locked", "Brian Mutizwa", universities[1])).id,
    propertyId: property.id,
    status: "WITHDRAWN",
  },
});
await db.user.update({
  where: { email: `locked${DOMAIN}` },
  data: { lockedAt: new Date(), failedLogins: 10 },
});

// ── Money: rent, utilities, penalties, payments and arrears ──────────────
// Rent is billed monthly in advance: this month (prorated from move-in) and
// next month in full. The worker's own billing uses the same reference, so
// neither month is ever charged twice.
await billCurrentMonth();
await billCurrentMonth(
  new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 1)),
);
let rentSerial = 5000;
async function payRent(p: Person, amount: string) {
  const proof = await document(p, "PAYMENT_PROOF");
  const payment = await proposePayment(p, {
    propertyId: property.id,
    userId: p.id,
    amount,
    method: "BANK",
    proofDocumentId: proof.id,
    bankReference: `STANBIC-DEMO-${rentSerial++}`,
    idempotencyKey: `demo-rent-${p.id}-${amount}`,
  });
  return payment;
}
for (const [i, r] of residents.entries()) {
  await issueCharge(finance, {
    userId: r.p.id,
    propertyId: property.id,
    reference: `UTL-${today.toISOString().slice(0, 7)}-${i + 1}`,
    category: "UTILITIES",
    description: "Electricity and water share",
    amount: "12.50",
    dueAt: new Date(today.getTime() + 10 * DAY),
  });
  const outstanding = await db.charge.findMany({
    where: { userId: r.p.id, propertyId: property.id, category: "RENT" },
  });
  const rent = outstanding.reduce((n, c) => n + c.amountMinor, 0n);
  const amount = (minor: bigint) =>
    `${minor / 100n}.${String(minor % 100n).padStart(2, "0")}`;
  if (i < 6) {
    // Paid in full and verified.
    const p = await payRent(r.p, amount(rent));
    await reviewProof(
      finance,
      p.id,
      "APPROVE",
      "Matched to the bank statement (demonstration, no funds)",
    );
  } else if (i < 8) {
    // Part-paid: balance outstanding.
    const p = await payRent(r.p, "50.00");
    await reviewProof(
      finance,
      p.id,
      "APPROVE",
      "Part payment matched (demonstration, no funds)",
    );
  } else if (i < 10) {
    // Proof submitted and waiting for Finance.
    await payRent(r.p, amount(rent));
  }
  // Residents 10 and 11 have paid nothing: they appear as debtors.
}
await issueCharge(finance, {
  userId: residents[11].p.id,
  propertyId: property.id,
  reference: `PEN-${today.toISOString().slice(0, 7)}-1`,
  category: "PENALTY",
  description: "Late payment penalty",
  amount: "10.00",
  dueAt: today,
});
const rejected = await payRent(residents[10].p, "20.00");
await reviewProof(
  finance,
  rejected.id,
  "REJECT",
  "Reference not found on the bank statement; please upload the full slip",
);

// ── Check-out and turnover ───────────────────────────────────────────────
await checkOut(
  caretaker,
  residents[9].lease.id,
  "Room inspected: clean, keys returned, small scuff on the desk noted",
);

// ── Requests, complaints and compliments ─────────────────────────────────
type TicketSpec = {
  who: number;
  type: "MAINTENANCE" | "COMPLAINT" | "COMPLIMENT" | "SUPPORT";
  category: string;
  priority: "NORMAL" | "HIGH" | "URGENT";
  subject: string;
  body: string;
  status?: "IN_PROGRESS" | "WAITING" | "RESOLVED";
  reply?: string;
  overdueHours?: number;
};
const tickets: TicketSpec[] = [
  {
    who: 0,
    type: "MAINTENANCE",
    category: "Plumbing",
    priority: "URGENT",
    subject: "Shower not draining in room 101",
    body: "Water pools in the shower and runs into the room.",
    overdueHours: 30,
  },
  {
    who: 1,
    type: "MAINTENANCE",
    category: "Electrical",
    priority: "HIGH",
    subject: "Desk light flickers",
    body: "The desk light flickers and goes off after a few minutes.",
    status: "IN_PROGRESS",
    reply: "An electrician is booked for tomorrow morning.",
  },
  {
    who: 2,
    type: "MAINTENANCE",
    category: "Furniture",
    priority: "NORMAL",
    subject: "Wardrobe door off its hinge",
    body: "The left wardrobe door has come off its top hinge.",
    status: "RESOLVED",
    reply: "Hinge replaced this afternoon. Please confirm it is working.",
  },
  {
    who: 3,
    type: "COMPLAINT",
    category: "Noise",
    priority: "NORMAL",
    subject: "Noise after quiet hours on the second floor",
    body: "Music has been loud after 23:00 on several nights this week.",
    status: "IN_PROGRESS",
    reply: "Thank you. Security will patrol the second floor after 22:00.",
  },
  {
    who: 4,
    type: "COMPLAINT",
    category: "Wi-Fi",
    priority: "HIGH",
    subject: "Wi-Fi drops every evening",
    body: "The connection drops between 19:00 and 22:00 most days.",
    overdueHours: 4,
  },
  {
    who: 5,
    type: "COMPLIMENT",
    category: "Staff",
    priority: "NORMAL",
    subject: "Thank you to the caretaker team",
    body: "Gift fixed my window quickly and was very helpful.",
    status: "RESOLVED",
    reply: "Thank you, we have passed this on to the team.",
  },
  {
    who: 6,
    type: "SUPPORT",
    category: "Account",
    priority: "NORMAL",
    subject: "Sponsorship letter for my bursary",
    body: "My sponsor needs a letter confirming my accommodation.",
    status: "WAITING",
    reply: "Please upload the sponsor's request so we can prepare the letter.",
  },
  {
    who: 7,
    type: "MAINTENANCE",
    category: "Plumbing",
    priority: "NORMAL",
    subject: "Dripping tap in the shared bathroom",
    body: "The basin tap in the first-floor bathroom keeps dripping.",
  },
];
for (const t of tickets) {
  const p = residents[t.who].p;
  const ticket = await createTicket(p, {
    propertyId: property.id,
    type: t.type,
    category: t.category,
    priority: t.priority,
    subject: t.subject,
    body: t.body,
  });
  if (t.status)
    await updateTicket(
      t.type === "MAINTENANCE" ? caretaker : manager,
      ticket.id,
      {
        status: t.status,
        body: t.reply!,
        assignedTo: t.type === "MAINTENANCE" ? caretaker.id : undefined,
      },
    );
  if (t.overdueHours)
    await db.ticket.update({
      where: { id: ticket.id },
      data: { dueAt: new Date(Date.now() - t.overdueHours * 3600000) },
    });
}
await scheduledReminders();

// ── Notices ──────────────────────────────────────────────────────────────
for (const [title, body] of [
  [
    "Water supply maintenance on Saturday",
    "Water will be off from 08:00 to 12:00 on Saturday while the main tank is cleaned. Please store water the night before.",
  ],
  [
    "Welcome to the new semester",
    "Welcome to Legacy Heights. Rent for this month is on your account; pay by EcoCash, OneMoney, card or bank transfer from your portal.",
  ],
])
  await command(manager, "announcement", {
    propertyId: property.id,
    title,
    body,
  });

await mkdir(".data", { recursive: true, mode: 0o700 });
await writeFile(CREDENTIALS, JSON.stringify(credentials, null, 2), {
  mode: 0o600,
});
const counts = await Promise.all([
  db.user.count({ where: { email: { endsWith: DOMAIN } } }),
  db.application.count({ where: { propertyId: property.id } }),
  db.document.count({ where: { propertyId: property.id } }),
  db.charge.count({ where: { propertyId: property.id } }),
  db.payment.count({ where: { propertyId: property.id } }),
  db.ticket.count({ where: { propertyId: property.id } }),
]);
console.log(`Demo data ready in ${database}:
  ${counts[0]} people, ${counts[1]} applications, ${counts[2]} documents,
  ${counts[3]} charges, ${counts[4]} payments, ${counts[5]} requests.

Every demo account uses the password: ${password}
Staff sign in with an authenticator code; run \`npm run demo:codes\` for the
current code of each staff account, or add the secrets in ${CREDENTIALS}
to an authenticator app.`);
await db.$disconnect();
