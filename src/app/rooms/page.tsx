import { hash } from "../../lib/security";
import { randomUUID } from "node:crypto";
import { LiveRefresh } from "../../components/live-refresh";
import { quoteRates } from "../../domain/pricing";
import Link from "next/link";
import {
  ArrowUpRight,
  BedDouble,
  Accessibility,
  Building2,
  Check,
} from "lucide-react";
import { db } from "../../lib/db";
import {
  PublicNav,
  PublicFooter,
  Badge,
  ActionForm,
  Empty,
} from "../../components/ui";
import { currentUser } from "../../lib/current-user";
import { money } from "../../domain/finance";
import { FloorPlan } from "../../components/floor-plan";
import { bedStatus, STATUS_LABEL } from "../../domain/occupancy";
export const dynamic = "force-dynamic";
export default async function Rooms({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const q = await searchParams,
    user = await currentUser();
  const start = new Date(q.startAt || new Date().toISOString().slice(0, 10)),
    end = new Date(
      q.endAt ||
        new Date(Date.now() + 120 * 86400000).toISOString().slice(0, 10),
    );
  const valid = !isNaN(start.getTime()) && !isNaN(end.getTime()) && end > start;
  const properties = await db.property.findMany({
    where: { published: true },
    include: {
      templates: {
        where: { approvedAt: { not: null } },
        orderBy: { version: "desc" },
        take: 1,
      },
      buildings: {
        include: {
          floors: {
            orderBy: { level: "asc" },
            include: {
              rooms: {
                include: {
                  beds: {
                    include: {
                      reservations: {
                        where: {
                          state: {
                            in: ["HOLD", "CONFIRMED", "ACTIVE", "BLOCKED"],
                          },
                          ...(valid
                            ? { startAt: { lt: end }, endAt: { gt: start } }
                            : {}),
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  });
  const selected = properties.find((p) => p.id === q.property) || properties[0];
  // Where a signed-out visitor returns to after creating an account.
  const here = `/rooms?${new URLSearchParams(
    Object.fromEntries(
      (["property", "startAt", "endAt", "category"] as const)
        .filter((k) => q[k])
        .map((k) => [k, q[k]!]),
    ),
  )}`;
  const myApplication = user
    ? await db.application.findFirst({
        where: {
          userId: user.id,
          status: { notIn: ["DECLINED", "WITHDRAWN", "ENDED"] },
        },
        select: { id: true, status: true },
      })
    : null;
  const canChooseBed = !myApplication || myApplication.status === "DRAFT";
  const rates =
    selected && valid
      ? await db.ratePlan.findMany({
          where: {
            propertyId: selected.id,
            startAt: { lt: end },
            endAt: { gt: start },
          },
        })
      : [];
  return (
    <>
      <PublicNav current="/rooms" />
      <LiveRefresh />
      <main id="main" className="catalogue">
        <div className="page-hero">
          <span className="pill-label">Applications open</span>
          <h1>
            Find your <span className="accent-serif">kind of space.</span>
          </h1>
          <p>
            Pick your dates, explore every floor and reserve a single bed. In
            shared rooms each bed is booked and billed on its own.
          </p>
        </div>
        <form className="filter-bar" method="get" id="apply">
          {properties.length > 1 ? (
            <label>
              Property
              <select name="property" defaultValue={selected?.id}>
                {properties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            selected && (
              <input type="hidden" name="property" value={selected.id} />
            )
          )}
          <label>
            Move-in
            <input
              name="startAt"
              type="date"
              defaultValue={valid ? start.toISOString().slice(0, 10) : ""}
              required
            />
          </label>
          <label>
            Move-out
            <input
              name="endAt"
              type="date"
              defaultValue={valid ? end.toISOString().slice(0, 10) : ""}
              required
            />
          </label>
          <label>
            Room category
            <select name="category" defaultValue={q.category || ""}>
              <option value="">All rooms</option>
              {[
                ["SINGLE", "Single"],
                ["SHARED", "Shared"],
                ["PREMIUM", "Premium"],
                ["ACCESSIBLE", "Accessible"],
              ].map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <button className="button">
            Check availability <ArrowUpRight size={17} />
          </button>
        </form>
        {q.error && (
          <p role="alert" className="notice error">
            {q.error.replaceAll("_", " ").toLowerCase()}
          </p>
        )}
        {q.success && (
          <p role="status" className="notice">
            {q.success}
          </p>
        )}
        {!user ? (
          <p className="notice">
            Browse freely. When you find a bed, choose{" "}
            <strong>Start application</strong>. You create your account first,
            with no codes to enter, then come straight back here.{" "}
            <Link
              className="text-link"
              href={`/auth?next=${encodeURIComponent(here)}`}
            >
              Already registered? Sign in
            </Link>
          </p>
        ) : myApplication && !canChooseBed ? (
          <p className="notice">
            You already have an application.{" "}
            <Link className="text-link" href="/portal">
              Open my application
            </Link>
          </p>
        ) : myApplication ? (
          <p className="notice">
            Your application is a draft. Choose the bed you want, or{" "}
            <Link className="text-link" href="/onboarding">
              continue your application
            </Link>
            .
          </p>
        ) : null}
        {selected?.slug.startsWith("demo-") && (
          <p className="demo-note">
            Development catalogue · synthetic inventory and illustrative prices.
            Real property details require client approval.
          </p>
        )}
        {!valid ? (
          <p className="notice error">
            Choose valid move-in and move-out dates.
          </p>
        ) : selected ? (
          <>
            <div className="catalogue-header">
              <div>
                <h2>{selected.name}</h2>
                <p className="muted">{selected.location}</p>
              </div>
              <Badge tone="green">{selected.currency} · per month</Badge>
            </div>
            {selected.templates[0] && (
              <details className="panel">
                <summary>
                  Tenancy conditions · version {selected.templates[0].version}
                </summary>
                <p style={{ whiteSpace: "pre-wrap" }}>
                  {selected.templates[0].body}
                </p>
                <p className="small muted">
                  Review these conditions before applying. Your issued agreement
                  will also identify your dates, rate and space.
                </p>
              </details>
            )}
            {selected.buildings.map((b) => (
              <div key={b.id}>
                <h3 className="plan-title">{b.name} · floor plan</h3>
                <FloorPlan
                  building={b.name}
                  from={start}
                  to={end}
                  linkRooms
                  floors={b.floors.map((f) => ({
                    ...f,
                    rooms: f.rooms.filter(
                      (r) =>
                        !q.category ||
                        r.category === q.category ||
                        (q.category === "ACCESSIBLE" && r.accessible),
                    ),
                  }))}
                />
                {b.floors.map((f) => (
                  <section key={f.id} className="floor-section">
                    <div className="floor-heading">
                      <Building2 size={20} />
                      <h3>
                        {b.name} / {f.name}
                      </h3>
                      <span className="muted small">
                        An accessible list of every room
                      </span>
                    </div>
                    <div className="rooms-grid">
                      {f.rooms
                        .filter(
                          (r) =>
                            !q.category ||
                            r.category === q.category ||
                            (q.category === "ACCESSIBLE" && r.accessible),
                        )
                        .map((r) => (
                          <article
                            key={r.id}
                            id={`room-${r.id}`}
                            className="room-card"
                          >
                            <div className="room-plan">
                              <div className="plan-door" />
                              {r.beds.map((bed) => (
                                <div
                                  className={`plan-bed ${bedStatus(bed, start, end) === "AVAILABLE" ? "" : "occupied"}`}
                                  key={bed.id}
                                >
                                  <BedDouble size={30} />
                                  <small>{bed.label}</small>
                                </div>
                              ))}
                              {r.accessible && (
                                <Accessibility
                                  className="plan-access"
                                  size={20}
                                />
                              )}
                            </div>
                            <div className="room-card-head">
                              <div>
                                <Badge>{r.category.toLowerCase()}</Badge>
                                <h3>Room {r.name}</h3>
                              </div>
                              <strong>
                                {money(r.monthlyMinor, selected.currency)}
                                <small>/ month base rate</small>
                              </strong>
                            </div>
                            <p className="muted small">
                              {r.beds.length === 1
                                ? "Your own space"
                                : "Shared room · each bed reserved separately"}
                              {r.accessible ? " · Accessible room" : ""}
                            </p>
                            <div className="bed-list">
                              {r.beds.map((bed) => {
                                const status = bedStatus(bed, start, end);
                                const available = status === "AVAILABLE";
                                const quote = quoteRates(
                                  {
                                    bedId: bed.id,
                                    roomId: r.id,
                                    baseMinor: r.monthlyMinor,
                                    currency: selected.currency,
                                    startAt: start,
                                    endAt: end,
                                  },
                                  rates,
                                );
                                return (
                                  <div key={bed.id}>
                                    <span>
                                      <span
                                        className={`availability-dot ${available ? "" : "unavailable"}`}
                                      />
                                      {bed.label}{" "}
                                      <small>{STATUS_LABEL[status]}</small>
                                    </span>
                                    <p
                                      className="small muted"
                                      style={{ margin: "8px 0" }}
                                    >
                                      {money(
                                        BigInt(quote.totalMinor),
                                        quote.currency,
                                      )}{" "}
                                      for selected stay
                                    </p>
                                    {available &&
                                      (!user ? (
                                        <Link
                                          className="button small-button"
                                          href={`/auth?mode=register&next=${encodeURIComponent(here)}`}
                                        >
                                          Start application{" "}
                                          <ArrowUpRight size={14} />
                                        </Link>
                                      ) : !myApplication ? (
                                        <ActionForm
                                          action="reserve"
                                          idempotencyKey={randomUUID()}
                                          next="/onboarding"
                                          bedId={bed.id}
                                          tenancyTermsHash={
                                            selected.templates[0]
                                              ? hash(selected.templates[0].body)
                                              : ""
                                          }
                                          expectedPriceMinor={quote.totalMinor}
                                          startAt={start.toISOString()}
                                          endAt={end.toISOString()}
                                        >
                                          <label className="check-label">
                                            <input
                                              type="checkbox"
                                              name="consent"
                                              required
                                            />
                                            <span>
                                              I accept the{" "}
                                              <Link href="/privacy">
                                                application policy
                                              </Link>
                                              {selected.templates[0] &&
                                                " and the displayed tenancy conditions"}
                                            </span>
                                          </label>
                                          <button className="button small-button">
                                            Reserve this bed{" "}
                                            <ArrowUpRight size={14} />
                                          </button>
                                        </ActionForm>
                                      ) : myApplication.status === "DRAFT" ? (
                                        <ActionForm
                                          action="reselect"
                                          id={myApplication.id}
                                          bedId={bed.id}
                                          next="/onboarding"
                                        >
                                          <button className="button small-button">
                                            Choose this bed{" "}
                                            <ArrowUpRight size={14} />
                                          </button>
                                        </ActionForm>
                                      ) : null)}
                                  </div>
                                );
                              })}
                            </div>
                          </article>
                        ))}
                    </div>
                  </section>
                ))}
              </div>
            ))}
            <div className="waitlist-banner">
              <div>
                <h3>Haven’t found your fit?</h3>
                <p>
                  Join the waiting list for these dates. A place is confirmed
                  only after you receive and accept an offer.
                </p>
              </div>
              {user ? (
                <ActionForm
                  action="waitlist"
                  propertyId={selected.id}
                  startAt={start.toISOString()}
                  endAt={end.toISOString()}
                >
                  <button className="button secondary">
                    Join waiting list <Check size={17} />
                  </button>
                </ActionForm>
              ) : (
                <Link className="button secondary" href="/auth">
                  Sign in to join
                </Link>
              )}
            </div>
          </>
        ) : (
          <Empty
            title="Our catalogue is being prepared"
            body="Check back soon for property and room information."
          />
        )}
      </main>
      <PublicFooter />
    </>
  );
}
