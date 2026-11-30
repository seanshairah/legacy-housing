import { expect, it } from "vitest";
import { bedStatus, roomSummary } from "../src/domain/occupancy";
const now = new Date("2026-12-01T08:00:00Z");
const from = new Date("2027-01-10T00:00:00Z"),
  to = new Date("2027-06-30T00:00:00Z");
const r = (state: string, start: string, end: string, expiresAt?: string) => ({
  state,
  startAt: new Date(start),
  endAt: new Date(end),
  expiresAt: expiresAt ? new Date(expiresAt) : null,
});
it("derives each of the five statuses for the selected period", () => {
  const bed = (reservations: ReturnType<typeof r>[], blocked = false) =>
    bedStatus({ blocked, reservations }, from, to, now);
  expect(bed([])).toBe("AVAILABLE");
  expect(bed([], true)).toBe("MAINTENANCE");
  expect(bed([r("BLOCKED", "2027-02-01", "2027-02-05")])).toBe("MAINTENANCE");
  expect(bed([r("ACTIVE", "2026-09-01", "2027-03-01")])).toBe("OCCUPIED");
  expect(bed([r("CONFIRMED", "2027-01-10", "2027-06-30")])).toBe("RESERVED");
  expect(
    bed([r("HOLD", "2027-01-10", "2027-06-30", "2026-12-01T08:15:00Z")]),
  ).toBe("HELD");
});
it("ignores lapsed holds and stays outside the period, and lets the strongest commitment win", () => {
  const bed = (reservations: ReturnType<typeof r>[]) =>
    bedStatus({ blocked: false, reservations }, from, to, now);
  expect(
    bed([r("HOLD", "2027-01-10", "2027-06-30", "2026-12-01T07:59:00Z")]),
  ).toBe("AVAILABLE");
  expect(bed([r("ACTIVE", "2026-01-01", "2027-01-10")])).toBe("AVAILABLE");
  expect(bed([r("CONFIRMED", "2027-06-30", "2027-12-01")])).toBe("AVAILABLE");
  expect(
    bed([
      r("HOLD", "2027-01-10", "2027-03-01", "2026-12-02T00:00:00Z"),
      r("CONFIRMED", "2027-03-01", "2027-06-30"),
    ]),
  ).toBe("RESERVED");
});
it("summarises a room in words", () => {
  expect(roomSummary(["AVAILABLE"]).label).toBe("Available");
  expect(roomSummary(["AVAILABLE", "OCCUPIED"]).label).toBe("1 of 2 free");
  expect(roomSummary(["OCCUPIED", "OCCUPIED"]).label).toBe("Occupied");
  expect(roomSummary(["HELD", "RESERVED"])).toMatchObject({
    status: "FULL",
    label: "Full",
  });
  expect(roomSummary(["MAINTENANCE"]).label).toBe("Under maintenance");
});
