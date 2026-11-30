// One definition of a bed's status, used by the student floor plan, the room
// cards and the staff inventory so they can never disagree. A status always
// refers to a period: the dates a student is looking at, or today for staff.
export type BedStatus =
  "AVAILABLE" | "HELD" | "RESERVED" | "OCCUPIED" | "MAINTENANCE";
export const STATUS_LABEL: Record<BedStatus, string> = {
  AVAILABLE: "Available",
  HELD: "Held",
  RESERVED: "Reserved",
  OCCUPIED: "Occupied",
  MAINTENANCE: "Under maintenance",
};
type ReservationLike = {
  state: string;
  startAt: Date;
  endAt: Date;
  expiresAt: Date | null;
};
export function bedStatus(
  bed: { blocked: boolean; reservations: ReservationLike[] },
  from: Date,
  to: Date,
  now = new Date(),
): BedStatus {
  if (bed.blocked) return "MAINTENANCE";
  const live = bed.reservations.filter(
    (r) =>
      r.startAt < to &&
      r.endAt > from &&
      (r.state !== "HOLD" || (r.expiresAt !== null && r.expiresAt > now)),
  );
  // The most binding commitment wins.
  for (const [state, status] of [
    ["BLOCKED", "MAINTENANCE"],
    ["ACTIVE", "OCCUPIED"],
    ["CONFIRMED", "RESERVED"],
    ["HOLD", "HELD"],
  ] as const)
    if (live.some((r) => r.state === state)) return status;
  return "AVAILABLE";
}
export function roomSummary(statuses: BedStatus[]) {
  const free = statuses.filter((s) => s === "AVAILABLE").length;
  const uniform = statuses.every((s) => s === statuses[0]);
  const status: BedStatus | "FULL" =
    free > 0 ? "AVAILABLE" : uniform && statuses.length ? statuses[0] : "FULL";
  const label =
    statuses.length === 0
      ? "No spaces"
      : free > 0
        ? statuses.length === 1
          ? "Available"
          : `${free} of ${statuses.length} free`
        : status === "FULL"
          ? "Full"
          : STATUS_LABEL[status as BedStatus];
  return { status, free, label };
}
