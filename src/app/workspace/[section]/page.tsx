import { FinancialReport } from "../../../components/financial-report";
import { SecurityPanel } from "../../../components/security-panel";
import { activity } from "../../../lib/activity";
import { PrivacyAdmin } from "../../../components/privacy-admin";
import { ReportPanel } from "../../../components/report-panel";
import { ApiKeyForm } from "../../../components/api-key-form";
import { InvitationPanel } from "../../../components/invitation-panel";
import { AdmissionsReview } from "../../../components/admissions-review";
import { PaymentEvidence } from "../../../components/payment-evidence";
import { RetentionPanel } from "../../../components/retention-panel";
import Link from "next/link";
import type { CSSProperties } from "react";
import { redirect } from "next/navigation";
import {
  ArrowUpRight,
  Bell,
  Search,
  ChevronDown,
  Building2,
  House,
} from "lucide-react";
import { db } from "../../../lib/db";
import { lockedAccounts } from "../../../domain/identity";
import { roleLabel } from "../../../domain/roles";
import { FloorPlan } from "../../../components/floor-plan";
import { BillingPanel } from "../../../components/billing-panel";
import { bedStatus, STATUS_LABEL } from "../../../domain/occupancy";
import { requireUser } from "../../../lib/current-user";
import { rolePermissions } from "../../../domain/access";
import { money, account } from "../../../domain/finance";
import {
  Brand,
  PageHead,
  Stat,
  Badge,
  Empty,
  ActionForm,
  navItems,
} from "../../../components/ui";
export const dynamic = "force-dynamic";
export default async function Workspace({
  params,
  searchParams,
}: {
  params: Promise<{ section: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const u = await requireUser(),
    { section } = await params,
    q = await searchParams;
  if (!u.memberships.length) redirect("/portal");
  const capabilities = new Set(
    u.memberships.flatMap((m) => rolePermissions[m.role] || []),
  );
  const menu = navItems.filter((n) => capabilities.has(n.cap));
  if (!menu.length) redirect("/portal");
  if (section === "overview" && !capabilities.has("reports"))
    redirect(`/workspace/${menu[0]?.key || "overview"}`);
  const item = navItems.find((n) => n.key === section);
  if (section !== "overview" && (!item || !capabilities.has(item.cap)))
    redirect(`/workspace/${menu[0]?.key || "overview"}`);
  const permittedProperties = u.memberships
    .filter((m) => rolePermissions[m.role]?.includes(item?.cap || "reports"))
    .map((m) => m.propertyId);
  const properties = await db.property.findMany({
      where: { id: { in: permittedProperties } },
      include: {
        organisation: { select: { id: true, name: true, branding: true } },
      },
      orderBy: { name: "asc" },
    }),
    selected = properties.find((p) => p.id === q.property) || properties[0];
  if (!selected) redirect("/portal");
  const brand = selected.organisation.branding as {
    displayName?: string;
    primaryColour?: string;
  };
  const brandName =
    brand.displayName ||
    (selected.organisation.id !== "mipf"
      ? selected.organisation.name
      : undefined);
  const colour = /^#[a-f0-9]{6}$/i.test(brand.primaryColour || "")
    ? brand.primaryColour
    : undefined;
  // A custom button colour must retain readable white text.
  const luminance = colour
    ? [1, 3, 5]
        .map((i) => parseInt(colour.slice(i, i + 2), 16) / 255)
        .map((n) => (n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4))
        .reduce((sum, n, i) => sum + n * [0.2126, 0.7152, 0.0722][i], 0)
    : 0;
  const theme =
    colour && 1.05 / (luminance + 0.05) >= 4.5
      ? ({
          "--green": colour,
          "--brand-green": colour,
          "--accent": colour,
        } as CSSProperties)
      : undefined;
  const p = selected.id,
    next = `/workspace/${section}`,
    needle = (q.search || "").slice(0, 80),
    ticketType = (
      ["COMPLAINT", "MAINTENANCE", "SUPPORT", "COMPLIMENT"] as const
    ).find((t) => t === q.type),
    page = Math.max(1, Math.min(10000, parseInt(q.page || "1") || 1)),
    skip = (page - 1) * 20;
  await activity(u.id, p, "workspace.viewed", section);
  const today = new Date(),
    tomorrow = new Date(today.getTime() + 86400000);
  const hasPropertyCapability = (capability: string) =>
    u.memberships.some(
      (m) =>
        m.propertyId === p && rolePermissions[m.role]?.includes(capability),
    );
  const ticketCounts: Record<string, number> =
    section === "operations"
      ? Object.fromEntries(
          (
            await db.ticket.groupBy({
              by: ["type"],
              where: {
                propertyId: p,
                status: { notIn: ["RESOLVED", "CLOSED"] },
              },
              _count: { _all: true },
            })
          ).map((g) => [g.type, g._count._all]),
        )
      : {};
  const supportFiles =
    section === "operations"
      ? await db.document.findMany({
          where: {
            userId: u.id,
            propertyId: p,
            kind: "SUPPORT",
            state: { in: ["CLEAN", "APPROVED"] },
          },
          select: { id: true, filename: true },
        })
      : [];
  const templates =
    section === "leases"
      ? await db.leaseTemplate.findMany({
          where: { propertyId: p, approvedAt: { not: null } },
          orderBy: { version: "desc" },
        })
      : [];
  const operators =
    section === "operations"
      ? await db.membership.findMany({
          where: {
            propertyId: p,
            role: {
              in: [
                "ADMIN",
                "CARETAKER",
                "MAINTENANCE_OFFICER",
                "PROPERTY_MANAGER",
              ],
            },
          },
          include: { user: true },
        })
      : [];
  const [title, subtitle] = (
    {
      overview: ["Dashboard", "Occupancy, money and service at a glance."],
      admissions: ["Applications", "Every application and its next step."],
      inventory: ["Rooms & pricing", "Floors, rooms, beds and dated rates."],
      kyc: ["Document review", "Scanned uploads waiting for a decision."],
      medical: [
        "Sensitive reviews",
        "Medical declarations. Restricted access.",
      ],
      finance: ["Finance", "Invoices, payments, proofs and debtors."],
      leases: ["Leases & occupancy", "Agreements, check-ins and renewals."],
      operations: ["Service desk", "Requests, complaints and compliments."],
      integrations: ["Integrations", "Connections and data exchange."],
      reports: ["Reports", "Occupancy, revenue, leases and service."],
      security: [
        "Security & audit",
        "Alerts, locked accounts and the audit record.",
      ],
      settings: ["Settings", "Property, staff, retention and billing."],
    } as Record<string, [string, string]>
  )[section] || ["Workspace", ""];
  const [beds, active, applicationsCount, openTickets] = await Promise.all([
    db.bed.count({
      where: { room: { floor: { building: { propertyId: p } } } },
    }),
    db.reservation.count({ where: { propertyId: p, state: "ACTIVE" } }),
    db.application.count({
      where: {
        propertyId: p,
        status: { in: ["SUBMITTED", "IN_REVIEW", "DOCUMENTS_PENDING"] },
      },
    }),
    db.ticket.count({
      where: { propertyId: p, status: { notIn: ["CLOSED", "RESOLVED"] } },
    }),
  ]);
  return (
    <div className="app-shell" style={theme}>
      <aside className="sidebar dark">
        <Brand displayName={brandName} sub="Administration" />
        <div className="sidebar-label">Property</div>
        <div className="property-switch">
          <Building2 size={18} />
          <span>{selected.name}</span>
          <ChevronDown size={14} />
        </div>
        <nav>
          {[
            { key: "overview", label: "Overview", icon: Building2, cap: "" },
            ...menu.filter((n) => n.key !== "overview"),
          ].map((n) => (
            <Link
              key={n.key}
              className={section === n.key ? "active" : ""}
              href={`/workspace/${n.key}?property=${p}`}
            >
              <n.icon size={18} />
              {n.label}
              {n.key === "admissions" && applicationsCount > 0 && (
                <span className="nav-count">{applicationsCount}</span>
              )}
            </Link>
          ))}
          <Link href="/workspace/organisations">
            <Building2 size={18} />
            Organisation settings
          </Link>
          <Link href="/portal">
            <House size={18} />
            Resident portal
          </Link>
        </nav>
        <div className="sidebar-bottom">
          <div className="avatar">{u.name[0]}</div>
          <div>
            <strong>{u.name}</strong>
            <small>
              {u.memberships
                .map((m) => roleLabel(m.role))
                .filter((v, i, a) => a.indexOf(v) === i)
                .join(" · ")}
            </small>
          </div>
        </div>
      </aside>
      <div className="app-main">
        <header className="app-topbar">
          <span>
            {selected.name} <span className="muted">/ {title}</span>
          </span>
          <div>
            <span className="topbar-date">
              {new Date().toLocaleDateString("en-ZA", {
                weekday: "long",
                day: "numeric",
                month: "long",
                timeZone: "Africa/Harare",
              })}
            </span>
            <Link
              href={`/workspace/security?property=${p}`}
              className="icon-button"
              aria-label="Security alerts and activity"
            >
              <Bell size={17} />
            </Link>
            <div className="avatar small-avatar">{u.name[0]}</div>
          </div>
        </header>
        <main id="main" className="workspace-content">
          <PageHead
            title={title}
            description={subtitle}
            action={
              <Link href="/rooms" className="button secondary">
                View catalogue <ArrowUpRight size={17} />
              </Link>
            }
          />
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
          {selected.slug.startsWith("demo-") && (
            <p className="demo-note">
              Local development · synthetic property data · no live payments or
              client documents
            </p>
          )}
          <form method="get" className="workspace-filters">
            <label className="search-input">
              <Search size={16} />
              <input
                name="search"
                aria-label="Search records"
                defaultValue={needle}
                placeholder="Search this workspace…"
              />
            </label>
            <label className="sr-only" htmlFor="property">
              Property
            </label>
            <select name="property" id="property" defaultValue={p}>
              {properties.map((property) => (
                <option key={property.id} value={property.id}>
                  {property.name}
                </option>
              ))}
            </select>
            <button className="button secondary small-button">
              Apply filters
            </button>
          </form>
          {section === "overview" && (
            <>
              <div className="stats-grid">
                <Stat
                  label="Occupancy"
                  value={`${beds ? Math.round((active / beds) * 100) : 0}%`}
                  note={`${active} occupied of ${beds} beds`}
                />
                <Stat
                  label="Applications to review"
                  value={applicationsCount}
                  note="Submitted and in-review records"
                />
                <Stat
                  label="Open service requests"
                  value={openTickets}
                  note="Awaiting resolution"
                />
                <Stat
                  label="Available capacity"
                  value={beds - active}
                  note="Before holds, blocks, and date filters"
                />
              </div>
              <div className="dashboard-grid">
                <section className="panel">
                  <div className="panel-head">
                    <h2>Property at a glance</h2>
                    <Badge tone="green">Live records</Badge>
                  </div>
                  <div className="occupancy-visual">
                    <div
                      className="occupancy-ring"
                      style={
                        {
                          "--progress": `${beds ? (active / beds) * 100 : 0}%`,
                        } as React.CSSProperties
                      }
                    >
                      <strong>
                        {beds ? Math.round((active / beds) * 100) : 0}%
                      </strong>
                      <span>occupied</span>
                    </div>
                    <div>
                      <h3>Room to make a difference.</h3>
                      <p className="muted">
                        Use the catalogue’s stay dates to see actual
                        availability. Occupancy reflects checked-in residents.
                      </p>
                      <div className="legend">
                        <span>
                          <i />
                          Occupied {active}
                        </span>
                        <span>
                          <i />
                          Other spaces {beds - active}
                        </span>
                      </div>
                    </div>
                  </div>
                </section>
                <section className="panel">
                  <div className="panel-head">
                    <h2>Your priorities</h2>
                    <span className="muted small">TODAY</span>
                  </div>
                  {menu
                    .filter((n) =>
                      [
                        "admissions",
                        "kyc",
                        "finance",
                        "operations",
                        "leases",
                      ].includes(n.key),
                    )
                    .map((n) => (
                      <Link
                        className="priority-link"
                        key={n.key}
                        href={`/workspace/${n.key}?property=${p}`}
                      >
                        <span className="update-icon">
                          <n.icon size={18} />
                        </span>
                        <span>
                          <strong>{n.label}</strong>
                          <small>Open your property queue</small>
                        </span>
                        <ArrowUpRight size={17} />
                      </Link>
                    ))}
                </section>
              </div>
              <section className="panel">
                <div className="panel-head">
                  <h2>Recent property activity</h2>
                  <Badge>Auditable actions</Badge>
                </div>
                {hasPropertyCapability("audit") ? (
                  <AuditRows propertyId={p} hideViews />
                ) : (
                  <p className="muted">
                    Detailed activity is available to authorized administrators
                    and auditors. Your action results appear in each workspace.
                  </p>
                )}
              </section>
            </>
          )}
          {section === "admissions" && (
            <section className="panel">
              <div className="panel-head">
                <h2>Applications queue</h2>
                <Badge>{applicationsCount} awaiting review</Badge>
              </div>
              {(
                await db.application.findMany({
                  where: {
                    propertyId: p,
                    status: { not: "DRAFT" },
                    ...(needle
                      ? {
                          user: {
                            name: { contains: needle, mode: "insensitive" },
                          },
                        }
                      : {}),
                  },
                  include: {
                    user: true,
                    documents: true,
                    reservations: {
                      include: { bed: { include: { room: true } } },
                    },
                  },
                  orderBy: { createdAt: "desc" },
                  skip,
                  take: 20,
                })
              ).map((a) => (
                <div key={a.id} className="record-card">
                  <div className="panel-head">
                    <div>
                      <h3>{a.user.name}</h3>
                      <p className="muted small">
                        {a.user.email} · {a.user.residentType} ·{" "}
                        {a.createdAt.toISOString().slice(0, 10)}
                      </p>
                    </div>
                    <Badge>{a.status.replaceAll("_", " ").toLowerCase()}</Badge>
                  </div>
                  <p className="small">
                    Documents approved:{" "}
                    {a.documents.filter((d) => d.state === "APPROVED").length} ·{" "}
                    {a.reservations
                      .map(
                        (r) =>
                          `${r.bed.room.name} / ${r.bed.label}: ${r.state}`,
                      )
                      .join(" · ")}
                  </p>
                  {["SUBMITTED", "IN_REVIEW", "DOCUMENTS_PENDING"].includes(
                    a.status,
                  ) && (
                    <ActionForm
                      action="application.review"
                      next={next}
                      id={a.id}
                    >
                      <div className="inline-fields">
                        <label>
                          Decision
                          <select name="decision">
                            <option value="APPROVED">
                              Approve (requires approved KYC)
                            </option>
                            <option value="DECLINED">Decline</option>
                          </select>
                        </label>
                        <label>
                          Review reason
                          <input name="reason" required />
                        </label>
                        <button className="button small-button">
                          Record decision
                        </button>
                      </div>
                    </ActionForm>
                  )}
                  {a.reservations.some((r) => r.state === "EXPIRED") && (
                    <ActionForm action="reselect" next={next} id={a.id}>
                      <label>
                        New bed ID (from inventory)
                        <input name="bedId" required />
                      </label>
                      <button className="button secondary">
                        Offer new hold
                      </button>
                    </ActionForm>
                  )}
                </div>
              ))}
            </section>
          )}
          {section === "inventory" && (
            <>
              <section className="panel">
                <div className="panel-head">
                  <h2>Buildings, floors & individual spaces</h2>
                  <Badge>{beds} beds</Badge>
                </div>
                {(
                  await db.building.findMany({
                    where: { propertyId: p },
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
                                        in: [
                                          "ACTIVE",
                                          "CONFIRMED",
                                          "HOLD",
                                          "BLOCKED",
                                        ],
                                      },
                                      endAt: { gt: new Date() },
                                    },
                                  },
                                },
                              },
                            },
                          },
                        },
                      },
                    },
                  })
                ).map((b) => (
                  <div key={b.id}>
                    <h3>{b.name}</h3>
                    <FloorPlan
                      building={b.name}
                      floors={b.floors}
                      from={today}
                      to={tomorrow}
                    />
                    {b.floors.map((f) => (
                      <div key={f.id}>
                        <div className="floor-heading">
                          <strong>{f.name}</strong>
                        </div>
                        <div className="inventory-grid">
                          {f.rooms.map((r) => (
                            <div className="inventory-room" key={r.id}>
                              <div className="panel-head">
                                <strong>Room {r.name}</strong>
                                <Badge>{r.category}</Badge>
                              </div>
                              <p className="muted small">
                                {money(r.monthlyMinor, selected.currency)} /
                                month
                              </p>
                              {r.beds.map((bed) => (
                                <div className="bed-row" key={bed.id}>
                                  <div>
                                    <strong>{bed.label}</strong>
                                    <small>{bed.id}</small>
                                  </div>
                                  {(() => {
                                    const status = bedStatus(
                                      bed,
                                      today,
                                      tomorrow,
                                    );
                                    const upcoming = bed.reservations.filter(
                                      (r) => r.startAt >= tomorrow,
                                    ).length;
                                    return (
                                      <Badge
                                        tone={
                                          status === "MAINTENANCE"
                                            ? "red"
                                            : status === "AVAILABLE"
                                              ? "green"
                                              : ""
                                        }
                                      >
                                        {STATUS_LABEL[status]} today
                                        {upcoming
                                          ? ` · ${upcoming} upcoming`
                                          : ""}
                                      </Badge>
                                    );
                                  })()}
                                  <ActionForm
                                    action="bed.block"
                                    next={next}
                                    id={bed.id}
                                    blocked={String(!bed.blocked)}
                                  >
                                    <input
                                      name="reason"
                                      placeholder="Reason"
                                      aria-label={`Reason to change ${bed.label}`}
                                      required
                                    />
                                    <button className="text-button">
                                      {bed.blocked ? "Release" : "Block"}
                                    </button>
                                  </ActionForm>
                                </div>
                              ))}
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                ))}
              </section>
              <section className="panel">
                <h2>Dated room / bed / term pricing</h2>
                <p className="muted">
                  Rules apply to new reservations only. Higher-specificity
                  bed/room rules take precedence, then priority and term length.
                  Existing reservations keep their price snapshot.
                </p>
                <ActionForm action="rateplan" next={next} propertyId={p}>
                  <div className="inline-fields">
                    <label>
                      Rule title
                      <input name="title" required minLength={3} />
                    </label>
                    <label>
                      Room ID (optional)
                      <input name="roomId" />
                    </label>
                    <label>
                      Bed ID (optional)
                      <input name="bedId" />
                    </label>
                    <label>
                      From
                      <input name="startAt" type="date" required />
                    </label>
                    <label>
                      Until (exclusive)
                      <input name="endAt" type="date" required />
                    </label>
                    <label>
                      Minimum nights
                      <input
                        name="minNights"
                        type="number"
                        defaultValue="1"
                        min="1"
                        max="732"
                        required
                      />
                    </label>
                    <label>
                      Priority
                      <input
                        name="priority"
                        type="number"
                        defaultValue="0"
                        min="0"
                        max="100"
                        required
                      />
                    </label>
                    <label>
                      Monthly rate
                      <input name="amount" required />
                    </label>
                    <button className="button secondary">
                      Create dated price rule
                    </button>
                  </div>
                </ActionForm>
              </section>
              <section className="panel">
                <h2>Add room & beds</h2>
                <ActionForm action="inventory.add" next={next} propertyId={p}>
                  <div className="inline-fields">
                    {[
                      ["building", "Building"],
                      ["floor", "Floor name"],
                      ["level", "Floor number"],
                      ["room", "Room name"],
                      ["beds", "Number of beds"],
                      ["monthly", `Monthly price (${selected.currency})`],
                    ].map(([name, label]) => (
                      <label key={name}>
                        {label}
                        <input name={name} required />
                      </label>
                    ))}
                    <label>
                      Category
                      <select name="category">
                        {["SINGLE", "SHARED", "PREMIUM", "ACCESSIBLE"].map(
                          (c) => (
                            <option key={c}>{c}</option>
                          ),
                        )}
                      </select>
                    </label>
                    <button className="button">Add inventory</button>
                  </div>
                </ActionForm>
              </section>
            </>
          )}
          {["kyc", "medical"].includes(section) && (
            <section className="panel">
              <div className="panel-head">
                <h2>Document review</h2>
                <Badge>Medical access is separately controlled</Badge>
              </div>
              {(
                await db.document.findMany({
                  where: {
                    propertyId: p,
                    kind:
                      section === "medical"
                        ? "MEDICAL"
                        : {
                            notIn: ["MEDICAL", "PAYMENT_PROOF", "SIGNED_LEASE"],
                          },
                    ...(needle
                      ? {
                          user: {
                            name: { contains: needle, mode: "insensitive" },
                          },
                        }
                      : {}),
                  },
                  include: { user: true },
                  orderBy: { createdAt: "desc" },
                  skip,
                  take: 20,
                })
              ).map((d) => (
                <div key={d.id} className="record-card">
                  <div className="panel-head">
                    <div>
                      <h3>
                        {d.user.name} · {d.kind}
                      </h3>
                      <p className="muted small">
                        {d.filename} · v{d.version} · {d.bytes} bytes
                      </p>
                    </div>
                    <Badge tone={d.state === "APPROVED" ? "green" : ""}>
                      {d.state}
                    </Badge>
                  </div>
                  {["CLEAN", "APPROVED"].includes(d.state) && (
                    <a className="text-link" href={`/api/documents/${d.id}`}>
                      Secure download ↗
                    </a>
                  )}
                  {d.state === "CLEAN" && (
                    <ActionForm action="document.review" next={next} id={d.id}>
                      <div className="inline-fields">
                        <label>
                          Decision
                          <select name="decision">
                            <option>APPROVED</option>
                            <option>REJECTED</option>
                          </select>
                        </label>
                        <label>
                          Reason
                          <input name="reason" required />
                        </label>
                        <button className="button small-button">
                          Record review
                        </button>
                      </div>
                    </ActionForm>
                  )}
                  {d.scanResult && (
                    <p className="small muted">Scanner: {d.scanResult}</p>
                  )}
                </div>
              ))}
            </section>
          )}
          {section === "finance" && (
            <Finance
              propertyId={p}
              next={next}
              canWrite={hasPropertyCapability("finance")}
              search={needle}
              skip={skip}
            />
          )}
          {section === "leases" && (
            <section className="panel">
              <div className="panel-head">
                <h2>Leasing & residency</h2>
                <Badge>Immutable executed agreements</Badge>
              </div>
              {(
                await db.tenancyRequest.findMany({
                  where: { propertyId: p, state: "PENDING" },
                  take: 20,
                  orderBy: { createdAt: "asc" },
                })
              ).map((r) => (
                <div className="record-card" key={r.id}>
                  <h3>{r.type} request</h3>
                  <p>{r.reason}</p>
                  <p className="small muted">
                    {r.startAt.toISOString().slice(0, 10)} —{" "}
                    {r.endAt.toISOString().slice(0, 10)} · resident {r.userId}
                  </p>
                  <ActionForm action="tenancy.review" next={next} id={r.id}>
                    <div className="inline-fields">
                      <label>
                        Decision
                        <select name="decision">
                          <option>APPROVED</option>
                          <option>DECLINED</option>
                        </select>
                      </label>
                      <label>
                        Review reason
                        <input name="reason" required />
                      </label>
                      <button className="button secondary">
                        Review request
                      </button>
                    </div>
                  </ActionForm>
                </div>
              ))}
              {(
                await db.application.findMany({
                  where: {
                    propertyId: p,
                    status: "LEASE_SIGNING_PENDING",
                    lease: null,
                  },
                  include: { user: true },
                })
              ).map((a) => (
                <div key={a.id} className="record-card">
                  <h3>{a.user.name} · Ready for agreement</h3>
                  <ActionForm
                    action="lease.issue"
                    next={next}
                    applicationId={a.id}
                  >
                    <div className="inline-fields">
                      <label>
                        Approved template
                        <select name="templateId" required>
                          {templates.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.title} · v{t.version}
                            </option>
                          ))}
                        </select>
                      </label>
                      <button className="button small-button">
                        Issue lease
                      </button>
                    </div>
                  </ActionForm>
                </div>
              ))}
              {(
                await db.lease.findMany({
                  where: { propertyId: p },
                  include: {
                    user: true,
                    reservation: {
                      include: { bed: { include: { room: true } } },
                    },
                    events: { orderBy: { createdAt: "desc" } },
                  },
                  orderBy: { createdAt: "desc" },
                  skip,
                  take: 20,
                })
              ).map((l) => (
                <div key={l.id} className="record-card">
                  <div className="panel-head">
                    <div>
                      <h3>
                        {l.user.name} · Room {l.reservation.bed.room.name}
                      </h3>
                      <p className="small muted">
                        {l.reservation.startAt.toISOString().slice(0, 10)} —{" "}
                        {l.reservation.endAt.toISOString().slice(0, 10)}
                      </p>
                    </div>
                    <Badge>
                      {l.status} / {l.reservation.state}
                    </Badge>
                  </div>
                  <a
                    className="text-link"
                    href={`/api/financial/lease/${l.id}`}
                  >
                    Agreement PDF ↗
                  </a>
                  {l.signedDocumentId && (
                    <a
                      className="text-link"
                      href={`/api/documents/${l.signedDocumentId}`}
                    >
                      {" "}
                      Signed evidence ↗
                    </a>
                  )}
                  {l.status === "REVIEW" && (
                    <ActionForm action="lease.execute" next={next} id={l.id}>
                      <label>
                        Signing evidence review
                        <input name="reason" required />
                      </label>
                      <button className="button">Approve execution</button>
                    </ActionForm>
                  )}
                  {l.status === "REVIEW" && (
                    <ActionForm action="lease.return" next={next} id={l.id}>
                      <label>
                        Reason a new signature is needed
                        <textarea
                          name="reason"
                          required
                          minLength={10}
                          maxLength={2000}
                        />
                      </label>
                      <button className="button secondary">
                        Return for a new signature
                      </button>
                    </ActionForm>
                  )}
                  {l.status === "EXECUTED" &&
                    l.reservation.state === "CONFIRMED" && (
                      <ActionForm action="checkin" next={next} id={l.id}>
                        <button className="button">
                          Check in (validates requirements)
                        </button>
                      </ActionForm>
                    )}
                  {l.reservation.state === "ACTIVE" && (
                    <ActionForm action="checkout" next={next} id={l.id}>
                      <label>
                        Move-out inspection / deposit disposition
                        <textarea name="reason" required />
                      </label>
                      <button className="button secondary">
                        Check out & block for turnover
                      </button>
                    </ActionForm>
                  )}
                  <details>
                    <summary>Evidence trail</summary>
                    {l.events.map((e) => (
                      <p key={e.id} className="small">
                        {e.type} · {e.createdAt.toISOString()} ·{" "}
                        {JSON.stringify(e.evidence)}
                      </p>
                    ))}
                  </details>
                </div>
              ))}
            </section>
          )}
          {section === "operations" && (
            <section className="panel">
              <div className="panel-head">
                <h2>Service, feedback & complaints</h2>
                <Badge>{openTickets} open</Badge>
              </div>
              <form
                action="/api/actions"
                method="post"
                encType="multipart/form-data"
                className="inline-fields"
              >
                <input type="hidden" name="action" value="upload" />
                <input type="hidden" name="next" value={next} />
                <input type="hidden" name="propertyId" value={p} />
                <input type="hidden" name="kind" value="SUPPORT" />
                <label>
                  Upload a support attachment
                  <input
                    name="file"
                    type="file"
                    accept=".pdf,.png,.jpg,.jpeg"
                    required
                  />
                </label>
                <button className="button secondary">
                  Upload for scanning
                </button>
              </form>
              <nav className="tab-row" aria-label="Filter by type">
                {(
                  [
                    ["", "All"],
                    ["COMPLAINT", "Complaints"],
                    ["MAINTENANCE", "Maintenance"],
                    ["SUPPORT", "Support"],
                    ["COMPLIMENT", "Compliments"],
                  ] as const
                ).map(([k, label]) => (
                  <Link
                    key={k || "all"}
                    href={`${next}?property=${p}${k ? `&type=${k}` : ""}`}
                    aria-current={(ticketType || "") === k ? "page" : undefined}
                    className={`tab${(ticketType || "") === k ? " active" : ""}`}
                  >
                    {label}
                    {k ? ` · ${ticketCounts[k] || 0}` : ""}
                  </Link>
                ))}
              </nav>
              {(
                await db.ticket.findMany({
                  where: {
                    propertyId: p,
                    ...(ticketType ? { type: ticketType } : {}),
                    ...(needle
                      ? { subject: { contains: needle, mode: "insensitive" } }
                      : {}),
                  },
                  include: {
                    user: true,
                    messages: { orderBy: { createdAt: "asc" } },
                  },
                  orderBy: { createdAt: "desc" },
                  skip,
                  take: 20,
                })
              ).map((t) => (
                <div className="record-card" key={t.id}>
                  <div className="panel-head">
                    <div>
                      <h3>{t.subject}</h3>
                      <p className="small muted">
                        {t.user.name} · {t.type} · {t.category} · {t.priority}
                        {t.escalationLevel > 0 &&
                          !["RESOLVED", "CLOSED"].includes(t.status) && (
                            <>
                              {" "}
                              ·{" "}
                              <strong>
                                {t.escalationLevel === 1
                                  ? "Escalated to property manager"
                                  : "Escalated to administration"}
                              </strong>
                            </>
                          )}
                      </p>
                    </div>
                    <Badge
                      tone={
                        t.dueAt < new Date() &&
                        !["RESOLVED", "CLOSED"].includes(t.status)
                          ? "red"
                          : ""
                      }
                    >
                      {t.status}
                    </Badge>
                  </div>
                  <p>{t.body}</p>
                  <p className="small muted">
                    SLA due {t.dueAt.toISOString()} · First response{" "}
                    {t.firstResponseAt?.toISOString() || "pending"}
                  </p>
                  {t.messages.map((m) => (
                    <p className="ticket-message" key={m.id}>
                      {m.internal && <strong>Internal staff note · </strong>}
                      {m.body}
                      {m.documentId && (
                        <a
                          className="text-link"
                          href={`/api/documents/${m.documentId}`}
                        >
                          {" "}
                          Download attachment ↗
                        </a>
                      )}
                    </p>
                  ))}
                  <ActionForm action="ticket.update" next={next} id={t.id}>
                    <div className="inline-fields">
                      <label>
                        Status
                        <select name="status" defaultValue={t.status}>
                          {[
                            "OPEN",
                            "IN_PROGRESS",
                            "WAITING",
                            "RESOLVED",
                            "CLOSED",
                          ].map((s) => (
                            <option key={s}>{s}</option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Assign to
                        <select name="assignedTo">
                          <option value="">Keep assignment</option>
                          {operators.map((m) => (
                            <option key={m.id} value={m.userId}>
                              {m.user.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Scanned attachment
                        <select name="documentId">
                          <option value="">No attachment</option>
                          {supportFiles.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.filename}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Update / response
                        <textarea name="body" required minLength={2} />
                      </label>
                      <button className="button small-button">
                        Update request
                      </button>
                    </div>
                  </ActionForm>
                  <details>
                    <summary>Add an internal staff note</summary>
                    <ActionForm action="ticket.update" next={next} id={t.id}>
                      <input type="hidden" name="status" value={t.status} />
                      <input type="hidden" name="internal" value="on" />
                      <label>
                        Internal note
                        <textarea
                          name="body"
                          required
                          minLength={2}
                          maxLength={5000}
                        />
                      </label>
                      <button className="button secondary">
                        Save internal note
                      </button>
                    </ActionForm>
                  </details>
                </div>
              ))}
            </section>
          )}
          {section === "integrations" && <Integrations propertyId={p} />}
          {section === "finance" && (
            <FinancialReport actor={u} propertyId={p} />
          )}
          {section === "reports" && (
            <ReportPanel
              actor={u}
              propertyId={p}
              filters={q}
              canReadFinance={u.memberships.some(
                (m) =>
                  m.propertyId === p &&
                  rolePermissions[m.role]?.includes("finance.read"),
              )}
            />
          )}
          {section === "security" && (
            <>
              <SecurityPanel
                actor={u}
                propertyId={p}
                canReview={u.memberships.some(
                  (m) => m.propertyId === p && m.role === "ADMIN",
                )}
              />
              {hasPropertyCapability("settings") && (
                <section className="panel">
                  <div className="panel-head">
                    <h2>Locked accounts</h2>
                    <Badge>System administration</Badge>
                  </div>
                  <p className="small muted">
                    An account locks after ten wrong sign-in attempts. The
                    person can unlock it themselves with a recovery code, or you
                    can unlock it here after confirming who they are. Unlocking
                    ends their sessions and is recorded.
                  </p>
                  {(await lockedAccounts(u, p)).map((locked) => (
                    <div className="record-card" key={locked.id}>
                      <strong>{locked.name}</strong>
                      <p className="small muted">
                        {locked.email} · locked{" "}
                        {locked.lockedAt?.toLocaleString("en-ZW")}
                      </p>
                      <ActionForm action="account.unlock" next={next}>
                        <input type="hidden" name="userId" value={locked.id} />
                        <div className="inline-fields">
                          <label>
                            How you confirmed their identity
                            <input name="reason" required minLength={10} />
                          </label>
                          <button className="button secondary small-button">
                            Unlock account
                          </button>
                        </div>
                      </ActionForm>
                    </div>
                  ))}
                </section>
              )}
              <section className="panel">
                <div className="panel-head">
                  <h2>Append-only activity record</h2>
                  <Badge>Property scoped</Badge>
                </div>
                <AuditRows propertyId={p} />
              </section>
              <section className="panel">
                <h2>Delivery & worker exceptions</h2>
                {(
                  await db.outboxEvent.findMany({
                    where: {
                      propertyId: p,
                      state: { in: ["DEAD", "PENDING"] },
                    },
                    take: 30,
                    orderBy: { createdAt: "desc" },
                  })
                ).map((e) => (
                  <div className="record-card" key={e.id}>
                    <strong>{e.type}</strong>
                    <p className="small muted">
                      {e.state} · {e.attempts} attempts ·{" "}
                      {e.lastError || "Queued"}
                    </p>
                    {hasPropertyCapability("settings") && (
                      <ActionForm action="job.retry" next={next} id={e.id}>
                        <button className="button secondary small-button">
                          Retry delivery
                        </button>
                      </ActionForm>
                    )}
                  </div>
                ))}
              </section>
            </>
          )}
          {section === "admissions" && (
            <AdmissionsReview
              actor={u}
              propertyId={p}
              page={Math.max(1, parseInt(q.reviewPage || "1") || 1)}
              search={q.reviewSearch || ""}
              status={q.reviewStatus || "ALL"}
              assignedTo={q.reviewAssigned || ""}
              noteApplicationId={q.reviewNoteApp}
              notePage={Math.max(1, parseInt(q.reviewNotePage || "1") || 1)}
            />
          )}
          {section === "finance" && (
            <PaymentEvidence
              actor={u}
              propertyId={p}
              page={Math.max(
                1,
                Math.min(10000, parseInt(q.evidencePage || "1") || 1),
              )}
            />
          )}
          {section === "settings" && (
            <>
              <Settings
                propertyId={p}
                organisationId={selected.organisationId}
                next={next}
              />
              <InvitationPanel
                propertyId={p}
                roles={Object.keys(rolePermissions)}
              />
              <BillingPanel
                actor={u}
                propertyId={p}
                currency={selected.currency}
                start={q.billingStart}
                months={q.billingMonths}
              />
              <RetentionPanel
                actor={u}
                propertyId={p}
                after={q.retentionAfter}
                historyPage={Math.max(
                  1,
                  Math.min(100000, parseInt(q.retentionPage || "1") || 1),
                )}
              />
              <PrivacyAdmin actor={u} propertyId={p} />
            </>
          )}
          {!["overview", "integrations", "settings", "reports"].includes(
            section,
          ) && (
            <div className="pagination">
              {page > 1 && (
                <Link
                  href={`${next}?property=${p}&page=${page - 1}&search=${encodeURIComponent(needle)}`}
                >
                  ← Previous
                </Link>
              )}
              <span>Page {page} · up to 20 records</span>
              <Link
                href={`${next}?property=${p}&page=${page + 1}&search=${encodeURIComponent(needle)}`}
              >
                Next →
              </Link>
            </div>
          )}
          <div className="workspace-footer">
            <span>LEGACY HEIGHTS · CONSIDERED LIVING</span>
            <span>Connected records. Clearer decisions.</span>
          </div>
        </main>
      </div>
    </div>
  );
}
async function AuditRows({
  propertyId,
  hideViews = false,
}: {
  propertyId: string;
  hideViews?: boolean;
}) {
  const rows = await db.auditEvent.findMany({
    where: {
      propertyId,
      ...(hideViews
        ? { action: { notIn: ["workspace.viewed", "portal.viewed"] } }
        : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 30,
  });
  // Show people by name; automated actors (worker, scheduler) by role.
  const people = new Map(
    (
      await db.user.findMany({
        where: { id: { in: [...new Set(rows.map((r) => r.actorId))] } },
        select: { id: true, name: true },
      })
    ).map((u) => [u.id, u.name]),
  );
  const describe = (action: string) => {
    const text = action.replaceAll(".", " · ").replaceAll("_", " ");
    return text.charAt(0).toUpperCase() + text.slice(1);
  };
  return rows.length ? (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>When</th>
            <th>Activity</th>
            <th>Actor</th>
            <th>Reference</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((a) => (
            <tr key={a.id}>
              <td>
                {a.createdAt.toISOString().replace("T", " ").slice(0, 19)}
              </td>
              <td title={a.action}>{describe(a.action)}</td>
              <td>
                {people.get(a.actorId) ||
                  `System (${a.actorId.replaceAll("-", " ")})`}
              </td>
              <td>
                <code>{a.objectId.slice(0, 16)}</code>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : (
    <Empty
      title="A clean page"
      body="Property actions will appear here with their actor, time, and reference."
    />
  );
}
async function Finance({
  propertyId: p,
  next,
  canWrite,
  search,
  skip,
}: {
  propertyId: string;
  next: string;
  canWrite: boolean;
  search: string;
  skip: number;
}) {
  const residents = await db.application.findMany({
      where: {
        propertyId: p,
        status: { notIn: ["DECLINED", "WITHDRAWN", "DRAFT"] },
      },
      include: { user: true },
    }),
    payments = await db.payment.findMany({
      where: {
        propertyId: p,
        ...(search
          ? { user: { name: { contains: search, mode: "insensitive" } } }
          : {}),
      },
      include: { user: true, receipt: true, refunds: true },
      orderBy: { createdAt: "desc" },
      skip,
      take: 20,
    });
  const proofGroups = await db.payment.groupBy({
    by: ["proofHash"],
    where: { propertyId: p, proofHash: { not: null } },
    _count: { proofHash: true },
  });
  const duplicateProofs = new Set(
    proofGroups
      .filter((row) => row._count.proofHash > 1)
      .map((row) => row.proofHash),
  );
  return (
    <>
      {canWrite && (
        <section className="panel">
          <h2>Record received cash for independent verification</h2>
          <p className="muted">
            Staff only. This creates a pending tender, not a settled payment. A
            separate reviewer verifies the cash/voucher when maker-checker is
            enabled.
          </p>
          <ActionForm
            action="payment"
            next={next}
            propertyId={p}
            method="CASH"
            idempotencyKey={crypto.randomUUID()}
          >
            <div className="inline-fields">
              <label>
                Resident
                <select name="userId">
                  {residents.map((a) => (
                    <option key={a.id} value={a.userId}>
                      {a.user.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Amount received
                <input name="amount" required />
              </label>
              <label>
                Unique cash voucher reference
                <input name="bankReference" required />
              </label>
              <button className="button secondary">
                Submit cash tender for verification
              </button>
            </div>
          </ActionForm>
        </section>
      )}
      <section className="panel">
        <div className="panel-head">
          <h2>Resident accounts</h2>
          <Badge>Balances derived from postings</Badge>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Resident</th>
                <th>Outstanding</th>
                <th>Unallocated credit</th>
              </tr>
            </thead>
            <tbody>
              {await Promise.all(
                residents.map(async (a) => {
                  const t = await account(a.userId, p);
                  return (
                    <tr key={a.id}>
                      <td>{a.user.name}</td>
                      <td>{money(t.outstanding)}</td>
                      <td>{money(t.credit)}</td>
                    </tr>
                  );
                }),
              )}
            </tbody>
          </table>
        </div>
      </section>
      {canWrite && (
        <section className="panel">
          <h2>Issue invoice / charge</h2>
          <ActionForm action="charge" next={next} propertyId={p}>
            <div className="inline-fields">
              <label>
                Resident
                <select name="userId" required>
                  {residents.map((a) => (
                    <option key={a.id} value={a.userId}>
                      {a.user.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Category
                <select name="category">
                  {["RENT", "DEPOSIT", "UTILITIES", "PENALTY", "OTHER"].map(
                    (c) => (
                      <option key={c}>{c}</option>
                    ),
                  )}
                </select>
              </label>
              <label>
                Amount
                <input name="amount" required pattern="[0-9]+(\.[0-9]{1,2})?" />
              </label>
              <label>
                Due date
                <input name="dueAt" type="date" required />
              </label>
              <label>
                Unique invoice / billing reference
                <input name="reference" required minLength={5} />
              </label>
              <label>
                Description
                <input name="description" required minLength={3} />
              </label>
              <button className="button">Issue invoice</button>
            </div>
          </ActionForm>
        </section>
      )}
      <section className="panel">
        <div className="panel-head">
          <h2>Payment & proof review</h2>
          <Badge>Evidence is not settlement</Badge>
        </div>
        {payments.map((payment) => (
          <div className="record-card" key={payment.id}>
            <div className="panel-head">
              <div>
                <h3>
                  {payment.user.name} ·{" "}
                  {money(payment.amountMinor, payment.currency)}
                </h3>
                <p className="small muted">
                  {payment.reference} · {payment.method} ·{" "}
                  {payment.bankReference}
                </p>
              </div>
              <Badge tone={payment.status === "PAID" ? "green" : ""}>
                {payment.status}
              </Badge>
            </div>
            {payment.proofHash && duplicateProofs.has(payment.proofHash) && (
              <p className="notice error">
                Duplicate evidence fingerprint detected. Independently verify
                bank transaction references before approval.
              </p>
            )}
            {payment.proofDocumentId && (
              <a
                className="text-link"
                href={`/api/documents/${payment.proofDocumentId}`}
              >
                Review bank evidence ↗
              </a>
            )}
            {canWrite && payment.status === "PROOF_REVIEW" && (
              <ActionForm action="proof.review" next={next} id={payment.id}>
                <div className="inline-fields">
                  <label>
                    Decision
                    <select name="decision">
                      <option value="APPROVE">Verify & post</option>
                      <option value="REJECT">Reject evidence</option>
                    </select>
                  </label>
                  <label>
                    Verified bank / cash evidence and reason
                    <input name="reason" required />
                  </label>
                  <button className="button small-button">
                    Record finance decision
                  </button>
                </div>
              </ActionForm>
            )}
            {payment.receipt && (
              <a
                className="text-link"
                href={`/api/financial/receipt/${payment.receipt.id}`}
              >
                Issued receipt PDF ↗
              </a>
            )}
            {canWrite &&
              ["PAID", "PARTIALLY_REFUNDED"].includes(payment.status) && (
                <details>
                  <summary>Record verified refund / reversal</summary>
                  <p className="small muted">
                    This records an externally verified refund; it does not move
                    money. Keep the bank/provider reference as evidence.
                  </p>
                  <ActionForm action="refund" next={next} id={payment.id}>
                    <div className="inline-fields">
                      <label>
                        Amount
                        <input name="amount" required />
                      </label>
                      <label>
                        Verified refund reference
                        <input name="reference" required />
                      </label>
                      <label>
                        Reason
                        <input name="reason" required />
                      </label>
                      <button className="button secondary">
                        Record refund
                      </button>
                    </div>
                  </ActionForm>
                </details>
              )}
          </div>
        ))}
      </section>
    </>
  );
}
async function Integrations({ propertyId }: { propertyId: string }) {
  const configured = await db.integration.findMany({ where: { propertyId } });
  return (
    <>
      <div className="integration-grid">
        {[
          [
            "PAYNOW",
            "Paynow Zimbabwe",
            "Verified settlement and hosted checkout",
            "Merchant credentials and sandbox verification required",
          ],
          [
            "ACCOUNTING",
            "Accounting / ERP",
            "Permissioned invoice and payment CSV exchange",
            "Choose ERP and provide sandbox access",
          ],
          [
            "SIS",
            "Student information",
            "Institution and registration mappings",
            "Institution agreement and consent required",
          ],
          [
            "PMS",
            "Property management",
            "Inventory / tenancy export contracts",
            "Choose system of record and provider",
          ],
          [
            "EMAIL",
            "Email delivery",
            "Transactional notification queue",
            "Resend key and verified sender required",
          ],
          [
            "SMS",
            "Mobile verification",
            "Phone verification and optional alerts",
            "SMS Pop account and approved sender required",
          ],
          [
            "WHATSAPP",
            "WhatsApp notices",
            "Opted-in notices through the Fund's WhatsApp Business number",
            "Business account, approved template and access token required",
          ],
          [
            "SIGNATURE",
            "Electronic signature",
            "Manual signed-upload evidence workflow available",
            "Approved template and legal review required",
          ],
          [
            "STORAGE",
            "Private documents",
            "Encrypted volume + ClamAV quarantine",
            "Production managed storage and KMS review required",
          ],
        ].map(([provider, title, desc, dependency]) => (
          <div className="panel integration-card" key={provider}>
            <div className="integration-logo">{title[0]}</div>
            <h3>{title}</h3>
            <p>{desc}</p>
            <Badge>
              {configured
                .find((c) => c.provider === provider)
                ?.status.replaceAll("_", " ") || "Ready for configuration"}
            </Badge>
            <p className="small muted">{dependency}</p>
            {["ACCOUNTING", "SIS", "PMS"].includes(provider) && (
              <a
                href={`/api/v1/export?propertyId=${propertyId}&resource=${provider === "ACCOUNTING" ? "invoices" : provider === "SIS" ? "applications" : "inventory"}`}
                className="text-link"
              >
                Export permitted CSV ↗
              </a>
            )}
          </div>
        ))}
      </div>
      <section className="panel">
        <ApiKeyForm propertyId={propertyId} />
        {(
          await db.apiKey.findMany({
            where: { propertyId },
            select: { id: true, name: true, active: true, expiresAt: true },
          })
        ).map((k) => (
          <div key={k.id} className="record-card">
            <strong>{k.name}</strong>
            <p className="small muted">
              {k.active ? "Active" : "Revoked"} · expires{" "}
              {k.expiresAt.toISOString().slice(0, 10)}
            </p>
            {k.active && (
              <ActionForm
                action="api_key.revoke"
                next="/workspace/integrations"
                id={k.id}
              >
                <button className="text-button danger">Revoke key</button>
              </ActionForm>
            )}
          </div>
        ))}
        <h2 style={{ marginTop: 30 }}>Test local exchange adapters</h2>
        <ActionForm
          action="connector.test"
          next="/workspace/integrations"
          propertyId={propertyId}
        >
          <div className="inline-fields">
            <label>
              Connector
              <select name="provider">
                <option>ACCOUNTING_CSV</option>
                <option>SIS_CSV</option>
                <option>PMS_CSV</option>
              </select>
            </label>
            <button className="button secondary">
              Validate local connection
            </button>
          </div>
        </ActionForm>
        <h2 style={{ marginTop: 30 }}>Honest integration status</h2>
        <p>
          No external service is labelled live without supporting sandbox
          evidence. Credentials belong in secure environment settings. This UI
          never stores raw keys in browser state or displays saved secrets.
        </p>
        <Link href="/api/v1/openapi" prefetch={false} className="text-link">
          OpenAPI contract ↗
        </Link>
      </section>
    </>
  );
}
async function Settings({
  propertyId: p,
  organisationId,
  next,
}: {
  propertyId: string;
  organisationId: string;
  next: string;
}) {
  const members = await db.membership.findMany({
    where: { propertyId: p },
    include: { user: true },
  });
  return (
    <>
      <section className="panel">
        <h2>Add a property to this client</h2>
        <p className="muted">
          Requires organisation administrator access. New properties remain
          unpublished until inventory and factual content are approved.
        </p>
        <ActionForm
          action="property.create"
          organisationId={organisationId}
          next={next}
        >
          <div className="inline-fields">
            {[
              ["name", "Property name"],
              ["slug", "URL slug"],
              ["legalEntity", "Legal entity"],
              ["location", "Location"],
              ["description", "Approved description"],
              ["deposit", "Deposit amount"],
              ["holdMinutes", "Hold minutes"],
            ].map(([name, label]) => (
              <label key={name}>
                {label}
                <input name={name} required />
              </label>
            ))}
            <label>
              Currency
              <select name="currency">
                <option>USD</option>
                <option>ZWG</option>
              </select>
            </label>
            <button className="button secondary">
              Create unpublished property
            </button>
          </div>
        </ActionForm>
        <ActionForm action="property.publish" next={next} propertyId={p}>
          <label className="check-label">
            <input type="checkbox" name="approved" required />I confirm this
            property has approved factual catalogue content and inventory.
          </label>
          <button className="button secondary">
            Publish current property catalogue
          </button>
        </ActionForm>
      </section>
      <section className="panel">
        <h2>Scoped staff access</h2>
        <table>
          <thead>
            <tr>
              <th>Staff</th>
              <th>Role</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {members.map((m) => (
              <tr key={m.id}>
                <td>{m.user.name}</td>
                <td>{roleLabel(m.role)}</td>
                <td>
                  <ActionForm action="membership.revoke" next={next} id={m.id}>
                    <button className="text-button danger">Revoke grant</button>
                  </ActionForm>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <ActionForm action="membership" next={next} propertyId={p}>
          <div className="inline-fields">
            <label>
              Registered user ID
              <input name="userId" required />
            </label>
            <label>
              Role
              <select name="role">
                {Object.keys(rolePermissions).map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </select>
            </label>
            <button className="button secondary">Grant scoped access</button>
          </div>
        </ActionForm>
      </section>
      <section className="panel">
        <h2>Approve a new lease template version</h2>
        <p className="muted">
          Use operative terms approved by qualified counsel. Existing issued and
          executed agreements are not altered by template changes.
        </p>
        <ActionForm action="template" next={next} propertyId={p}>
          <label>
            Title
            <input name="title" required minLength={3} />
          </label>
          <label>
            Approved terms
            <textarea name="body" required minLength={100} rows={8} />
          </label>
          <label>
            Electronic signing disclosure (optional)
            <textarea
              name="signingDisclosure"
              minLength={30}
              maxLength={4000}
              rows={4}
            />
            <span className="small muted">
              Leave blank for manual signing only. Enter the approved disclosure
              to enable authenticator-backed electronic signing for new
              agreements.
            </span>
          </label>
          <label className="check-label">
            <input type="checkbox" name="legalApproval" required />I confirm
            these terms have been approved for this property.
          </label>
          <button className="button">Create approved version</button>
        </ActionForm>
      </section>
      <section className="panel">
        <h2>Publish a property notice</h2>
        <ActionForm action="announcement" next={next} propertyId={p}>
          <label>
            Title
            <input name="title" required minLength={3} />
          </label>
          <label>
            Message
            <textarea name="body" required minLength={5} />
          </label>
          <button className="button secondary">Publish notice</button>
        </ActionForm>
      </section>
    </>
  );
}
