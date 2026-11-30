import { z } from "zod";
import { db } from "../lib/db";
import { type Actor, permit } from "./access";
// Platform billing under the master proposal: US$1.99 per active student per
// month, billed per six-month semester, plus US$100 a month hosting. An active
// student is a resident with a room allocated during the billing period.
// Applicants (holds), former residents outside the period and empty rooms are
// never counted. Rates come from configuration so a signed change needs no code.
export const ALLOCATED_STATES = ["CONFIRMED", "ACTIVE", "ENDED"] as const;
export const billingRates = () => ({
  perStudentMonthlyMinor: BigInt(process.env.PLATFORM_RATE_MINOR || "199"),
  hostingMonthlyMinor: BigInt(process.env.HOSTING_MONTHLY_MINOR || "10000"),
});
const periodInput = z.object({
  start: z
    .string()
    .regex(/^\d{4}-\d{2}$/, "Choose the first month of the billing period"),
  months: z.coerce.number().int().min(1).max(12).default(6),
});
export function billingPeriod(input: unknown) {
  const d = periodInput.parse(input);
  const [year, month] = d.start.split("-").map(Number);
  if (month < 1 || month > 12) throw new Error("INVALID_REPORT_PERIOD");
  const from = new Date(Date.UTC(year, month - 1, 1));
  const to = new Date(Date.UTC(year, month - 1 + d.months, 1));
  return { from, to, months: d.months };
}
export async function activeStudentBilling(
  actor: Actor,
  propertyId: string,
  input: unknown,
) {
  await permit(actor, propertyId, "settings");
  const { from, to, months } = billingPeriod(input);
  const reservations = await db.reservation.findMany({
    where: {
      propertyId,
      state: { in: [...ALLOCATED_STATES] },
      startAt: { lt: to },
      endAt: { gt: from },
    },
    include: {
      user: { select: { id: true, name: true, residentType: true } },
      bed: { include: { room: true } },
    },
    orderBy: [{ userId: "asc" }, { startAt: "asc" }],
  });
  // One person counts once however many allocations or transfers they had.
  const people = new Map<
    string,
    {
      userId: string;
      name: string;
      residentType: string;
      rooms: string[];
      firstDay: Date;
      lastDay: Date;
    }
  >();
  for (const r of reservations) {
    const start = r.startAt > from ? r.startAt : from;
    const end = r.endAt < to ? r.endAt : to;
    const known = people.get(r.userId);
    const room = `${r.bed.room.name} / ${r.bed.label}`;
    if (known) {
      if (!known.rooms.includes(room)) known.rooms.push(room);
      if (start < known.firstDay) known.firstDay = start;
      if (end > known.lastDay) known.lastDay = end;
    } else
      people.set(r.userId, {
        userId: r.userId,
        name: r.user.name,
        residentType: r.user.residentType,
        rooms: [room],
        firstDay: start,
        lastDay: end,
      });
  }
  const residents = [...people.values()].sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  const rates = billingRates();
  const count = BigInt(residents.length);
  const platformMinor = count * rates.perStudentMonthlyMinor * BigInt(months);
  const hostingMinor = rates.hostingMonthlyMinor * BigInt(months);
  return {
    from,
    to,
    months,
    activeStudents: residents.length,
    byType: {
      STUDENT: residents.filter((r) => r.residentType === "STUDENT").length,
      PRIVATE: residents.filter((r) => r.residentType !== "STUDENT").length,
    },
    rates,
    platformMinor,
    hostingMinor,
    totalMinor: platformMinor + hostingMinor,
    residents,
  };
}
export function billingCsv(
  report: Awaited<ReturnType<typeof activeStudentBilling>>,
) {
  return [
    ["resident_id", "name", "resident_type", "rooms", "first_day", "last_day"],
    ...report.residents.map((r) => [
      r.userId,
      r.name,
      r.residentType,
      r.rooms.join("; "),
      r.firstDay.toISOString().slice(0, 10),
      new Date(r.lastDay.getTime() - 1).toISOString().slice(0, 10),
    ]),
  ];
}
