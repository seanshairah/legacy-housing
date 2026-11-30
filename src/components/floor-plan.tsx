import {
  bedStatus,
  roomSummary,
  STATUS_LABEL,
  type BedStatus,
} from "../domain/occupancy";
type Bed = {
  id: string;
  label: string;
  blocked: boolean;
  reservations: {
    state: string;
    startAt: Date;
    endAt: Date;
    expiresAt: Date | null;
  }[];
};
type Floor = {
  id: string;
  name: string;
  rooms: {
    id: string;
    name: string;
    category: string;
    accessible: boolean;
    beds: Bed[];
  }[];
};
const ORDER: BedStatus[] = [
  "AVAILABLE",
  "HELD",
  "RESERVED",
  "OCCUPIED",
  "MAINTENANCE",
];
// A plan of each floor: every room as a tile with its status in words and one
// marker per bed. Colour repeats the words; it never carries meaning alone.
export function FloorPlan({
  building,
  floors,
  from,
  to,
  linkRooms = false,
}: {
  building: string;
  floors: Floor[];
  from: Date;
  to: Date;
  linkRooms?: boolean;
}) {
  const now = new Date();
  return (
    <div className="floor-plan">
      <ul className="plan-legend" aria-label="Floor plan key">
        {ORDER.map((s) => (
          <li key={s}>
            <span className={`plan-pip ${s.toLowerCase()}`} aria-hidden />
            {STATUS_LABEL[s]}
          </li>
        ))}
      </ul>
      {floors.map((floor) => {
        const counts = new Map<BedStatus, number>();
        return (
          <section
            className="plan-floor"
            key={floor.id}
            aria-label={`${building}, ${floor.name} plan`}
          >
            <div className="plan-floor-head">
              <h4>{floor.name}</h4>
              <span className="small muted">
                {(() => {
                  for (const r of floor.rooms)
                    for (const b of r.beds) {
                      const s = bedStatus(b, from, to, now);
                      counts.set(s, (counts.get(s) || 0) + 1);
                    }
                  const free = counts.get("AVAILABLE") || 0;
                  const total = [...counts.values()].reduce((a, b) => a + b, 0);
                  return `${free} of ${total} spaces free`;
                })()}
              </span>
            </div>
            <ul className="plan-rooms">
              {floor.rooms.map((room) => {
                const statuses = room.beds.map((b) =>
                  bedStatus(b, from, to, now),
                );
                const summary = roomSummary(statuses);
                const detail = room.beds
                  .map((b, i) => `${b.label}: ${STATUS_LABEL[statuses[i]]}`)
                  .join(", ");
                const body = (
                  <>
                    <strong>{room.name}</strong>
                    <span className="plan-room-meta">
                      {room.category.toLowerCase()}
                      {room.accessible ? " · accessible" : ""}
                    </span>
                    <span className="plan-room-status">{summary.label}</span>
                    <span className="plan-pips" aria-hidden>
                      {statuses.map((s, i) => (
                        <span
                          key={room.beds[i].id}
                          className={`plan-pip ${s.toLowerCase()}`}
                          title={`${room.beds[i].label}: ${STATUS_LABEL[s]}`}
                        />
                      ))}
                    </span>
                  </>
                );
                return (
                  <li
                    key={room.id}
                    className={`plan-room ${summary.status.toLowerCase()}`}
                  >
                    {linkRooms ? (
                      <a
                        href={`#room-${room.id}`}
                        aria-label={`Room ${room.name}, ${summary.label}. ${detail}`}
                      >
                        {body}
                      </a>
                    ) : (
                      <div
                        role="group"
                        aria-label={`Room ${room.name}, ${summary.label}. ${detail}`}
                      >
                        {body}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
