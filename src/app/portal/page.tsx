import { LeaseTerms } from "../../components/lease-terms";
import { PaymentEvidence } from "../../components/payment-evidence";
import { hash } from "../../lib/security";
import { LiveRefresh } from "../../components/live-refresh";
import { ElectronicSigningForm } from "../../components/e-sign-form";
import { activity } from "../../lib/activity";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AwaitingPortal } from "../../components/awaiting-portal";
import {
  ArrowUpRight,
  BedDouble,
  Wallet,
  FileText,
  Wrench,
  LogOut,
  ShieldCheck,
  Bell,
  House,
  ClipboardList,
  LifeBuoy,
  CalendarDays,
  Timer,
  Building2,
} from "lucide-react";
import { HoldTimer } from "../../components/hold-timer";
import { requireUser } from "../../lib/current-user";
import { db } from "../../lib/db";
import { money, account } from "../../domain/finance";
import { channelConfigured } from "../../domain/channels";
import { contactsVerified, smsAvailable } from "../../domain/contacts";
import { VerifyContacts } from "../../components/verify-contacts";
import { checkReturnedPayment } from "../../domain/paynow";
import {
  Brand,
  PageHead,
  Stat,
  Badge,
  Empty,
  ActionForm,
} from "../../components/ui";
export const dynamic = "force-dynamic";
export default async function Portal({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const u = await requireUser(),
    q = await searchParams;
  await activity(u.id, null, "portal.viewed", u.id);
  if (q.payment) await checkReturnedPayment(u.id, q.payment);
  const [applications, documents, payments, tickets, notices, leases] =
    await Promise.all([
      db.application.findMany({
        where: { userId: u.id },
        include: {
          property: true,
          reservations: { include: { bed: { include: { room: true } } } },
          history: { orderBy: { createdAt: "desc" } },
        },
        orderBy: { createdAt: "desc" },
      }),
      db.document.findMany({
        where: { userId: u.id },
        orderBy: { createdAt: "desc" },
      }),
      db.payment.findMany({
        where: { userId: u.id },
        include: { receipt: true },
        orderBy: { createdAt: "desc" },
      }),
      db.ticket.findMany({
        where: { userId: u.id },
        include: {
          messages: {
            where: { internal: false },
            orderBy: { createdAt: "asc" },
          },
        },
        orderBy: { createdAt: "desc" },
      }),
      db.notification.findMany({
        where: { userId: u.id },
        take: 8,
        orderBy: { createdAt: "desc" },
      }),
      db.lease.findMany({
        where: { userId: u.id },
        include: {
          reservation: { include: { bed: { include: { room: true } } } },
        },
      }),
    ]);
  const tenancyBeds = await db.bed.findMany({
    where: {
      blocked: false,
      room: {
        floor: {
          building: { propertyId: { in: leases.map((l) => l.propertyId) } },
        },
      },
    },
    include: { room: { include: { floor: { include: { building: true } } } } },
    orderBy: { label: "asc" },
  });
  const preference = await db.notificationPreference.findUnique({
    where: { userId: u.id },
  });
  const privacyRequests = await db.privacyRequest.findMany({
    where: { userId: u.id },
    orderBy: { createdAt: "desc" },
    take: 20,
  });
  const offers = await db.waitlist.findMany({
    where: { userId: u.id, state: "OFFERED" },
    include: {
      property: {
        include: {
          templates: {
            where: { approvedAt: { not: null } },
            orderBy: { version: "desc" },
            take: 1,
          },
        },
      },
    },
  });
  const active = applications.find(
    (a) => !["DECLINED", "WITHDRAWN", "ENDED"].includes(a.status),
  );
  const totals = active ? await account(u.id, active.propertyId) : null;
  const reservation = active?.reservations.find((r) =>
    ["ACTIVE", "CONFIRMED", "HOLD"].includes(r.state),
  );
  const isStaff =
    !!u.memberships.length ||
    !!u.organisationMemberships.length ||
    !!u.platformGrant;
  // A brand-new student has nothing to manage yet: show them the rooms.
  if (!active && !applications.length && !leases.length && !isStaff)
    redirect("/rooms");
  if (active?.status === "DRAFT") redirect("/onboarding");
  // Between submitting and being confirmed the student sees a short, focused
  // page. The full portal opens once the application is confirmed.
  if (
    active &&
    ["SUBMITTED", "DOCUMENTS_PENDING", "IN_REVIEW"].includes(active.status)
  ) {
    const held = reservation;
    return (
      <AwaitingPortal
        user={u}
        error={q.error}
        application={{
          id: active.id,
          status: active.status,
          message: active.message,
          propertyId: active.propertyId,
          submittedAt: active.createdAt,
        }}
        bed={
          held
            ? {
                name: `Room ${held.bed.room.name} · ${held.bed.label}`,
                holdEnds:
                  held.state === "HOLD" && held.expiresAt
                    ? held.expiresAt
                    : undefined,
                from: held.startAt,
                to: held.endAt,
              }
            : undefined
        }
        documents={[
          ...documents.filter((d) => d.applicationId === active.id),
        ].sort((a, b) => b.version - a.version)}
        notices={notices
          .filter((n) => !n.title.startsWith("Document scan"))
          .slice(0, 5)}
      />
    );
  }
  const initials = u.name
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  const openTickets = tickets.filter(
    (t) => !["CLOSED", "RESOLVED"].includes(t.status),
  ).length;
  const unread = notices.filter((n) => !n.readAt).length;
  // Where the student is in the four steps, from the application's real status.
  const stage = !active
    ? 0
    : ["SUBMITTED", "DOCUMENTS_PENDING", "IN_REVIEW"].includes(active.status)
      ? 1
      : active.status === "DEPOSIT_PENDING"
        ? 2
        : active.status === "LEASE_SIGNING_PENDING"
          ? 3
          : ["READY_FOR_MOVE_IN"].includes(active.status)
            ? 3
            : active.status === "ACTIVE"
              ? 4
              : 0;
  const currency = active?.property.currency || "USD";
  const outstanding = totals?.outstanding ?? 0n;
  const bedName = reservation
    ? `Room ${reservation.bed.room.name} · ${reservation.bed.label}`
    : "";
  const holdEnds =
    reservation?.state === "HOLD" && reservation.expiresAt
      ? reservation.expiresAt.toISOString()
      : undefined;
  const next: {
    chip: string;
    step: string;
    title: string;
    body: string;
    cta: string;
    href: string;
    secondary?: [string, string];
    hold?: string;
  } = !active
    ? {
        chip: "Applications open",
        step: "Step 1 of 4",
        title: "Find your bed for the semester.",
        body: "Pick a room on the live floor plan and reserve a single bed. Verify your email and mobile first.",
        cta: "See available rooms",
        href: "/rooms",
      }
    : stage === 1
      ? {
          chip: "Documents",
          step: "Step 2 of 4",
          title: `Upload your documents to keep ${bedName || "your bed"}.`,
          body: "We need your ID or passport, proof of residence and, for students, your registration letter.",
          cta: "Upload documents",
          href: "#documents",
          hold: holdEnds,
        }
      : stage === 2
        ? {
            chip: "Deposit",
            step: "Step 3 of 4",
            title: `Pay your ${money(outstanding, currency)} deposit to keep ${bedName || "your bed"}.`,
            body: "If it isn’t paid before the hold ends, the bed is released.",
            cta: "Pay now",
            href: "#account",
            secondary: ["#account", "Upload a bank proof"],
            hold: holdEnds,
          }
        : stage === 3
          ? {
              chip: "Lease",
              step: "Step 4 of 4",
              title: "Read and sign your lease.",
              body: "Sign online with your authenticator, or upload a signed paper copy.",
              cta: "Open my lease",
              href: "#documents",
            }
          : outstanding > 0n
            ? {
                chip: "Balance due",
                step: bedName || "Resident",
                title: `You have ${money(outstanding, currency)} to pay.`,
                body: "Pay by EcoCash, OneMoney, card or bank transfer. Receipts appear here straight away.",
                cta: "Pay now",
                href: "#account",
                secondary: ["#support", "Report an issue"],
              }
            : {
                chip: "All set",
                step: bedName || "Resident",
                title: "You’re all set. Welcome home.",
                body: "Rent, repairs and notices live here. Tell us if anything in your room needs attention.",
                cta: "Report an issue",
                href: "#support",
                secondary: ["#account", "View statement"],
              };
  // A confirmed student first verifies their contact details: the email is
  // needed to sign the lease and to receive receipts.
  const contactsOk = contactsVerified(u);
  const needsVerify = !!active && stage >= 2 && !contactsOk;
  if (needsVerify) {
    next.chip = "You’re confirmed";
    next.step = "Next: verify";
    next.title = "Welcome in. Verify your email to continue.";
    next.body =
      "It takes a minute. You need it to sign your lease and to receive receipts.";
    next.cta = "Verify now";
    next.href = "#verify";
    next.secondary =
      stage === 2 ? ["#account", "Pay your deposit"] : next.secondary;
  }
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Brand sub="Student portal" />
        <div className="person-card">
          <span className="avatar online">{initials}</span>
          <span>
            <strong>{u.name}</strong>
            <small>
              {u.residentType === "STUDENT"
                ? u.institution || "Student"
                : "Private resident"}
            </small>
          </span>
        </div>
        <nav aria-label="Student portal">
          <Link className="active" href="/portal">
            <House size={18} />
            Home
          </Link>
          <a href="#application">
            <ClipboardList size={18} />
            My application
          </a>
          <a href="#account">
            <Wallet size={18} />
            Payments
            {totals && totals.outstanding > 0n && (
              <span className="nav-count">1</span>
            )}
          </a>
          <a href="#documents">
            <FileText size={18} />
            Documents & lease
          </a>
          <a href="#support">
            <Wrench size={18} />
            Requests & feedback
            {openTickets > 0 && (
              <span className="nav-count">{openTickets}</span>
            )}
          </a>
          <a href="#notices">
            <Bell size={18} />
            Notices
            {unread > 0 && <span className="nav-count">{unread}</span>}
          </a>
          <a href="#profile">
            <ShieldCheck size={18} />
            Profile & security
          </a>
          {!!u.memberships.length && (
            <Link href="/workspace/overview">
              <ArrowUpRight size={18} />
              Staff workspace
            </Link>
          )}
          {(!!u.memberships.length ||
            !!u.organisationMemberships.length ||
            !!u.platformGrant) && (
            <Link href="/workspace/organisations">
              <Building2 size={18} />
              Organisation settings
            </Link>
          )}
        </nav>
        <div className="sidebar-help">
          <LifeBuoy size={18} />
          <strong>Something not right in your room?</strong>
          <a href="#support">Report an issue</a>
        </div>
        <div className="sidebar-bottom">
          <div className="avatar">{initials}</div>
          <div>
            <strong>{u.name}</strong>
            <small>
              {u.residentType === "STUDENT" ? "Student resident" : "Resident"}
            </small>
          </div>
          <form action="/api/actions" method="post">
            <input type="hidden" name="action" value="sessions.revoke" />
            <button aria-label="Sign out of all sessions">
              <LogOut size={17} />
            </button>
          </form>
        </div>
      </aside>
      <div className="app-main">
        <header className="app-topbar">
          <span>
            <CalendarDays size={16} />
            {new Date().toLocaleDateString("en-ZA", {
              weekday: "long",
              day: "numeric",
              month: "long",
              timeZone: "Africa/Harare",
            })}
          </span>
          <div>
            <Link className="button secondary small-button" href="/rooms">
              Explore rooms <ArrowUpRight size={15} />
            </Link>
            <a
              href="#notices"
              className={`icon-button${unread ? " has-dot" : ""}`}
              aria-label={`Notices${unread ? `, ${unread} unread` : ""}`}
            >
              <Bell size={17} />
            </a>
          </div>
        </header>
        <LiveRefresh />
        <main id="main" className="workspace-content">
          <section className="portal-hero">
            <PageHead
              greeting
              title={`Hello, ${u.name.split(" ")[0]}.`}
              accent="Here’s what’s next."
            />
            <div className="next-card">
              <div className="next-meta">
                {next.hold ? (
                  <span className="hold-chip">
                    <Timer size={14} />
                    Bed held · <HoldTimer expiresAt={next.hold} />
                  </span>
                ) : (
                  <span className="hold-chip">{next.chip}</span>
                )}
                <span>{next.step}</span>
              </div>
              <div>
                <p className="next-title">{next.title}</p>
                <p className="next-body">{next.body}</p>
              </div>
              <div className="actions">
                <a className="button" href={next.href}>
                  {next.cta} <ArrowUpRight size={15} />
                </a>
                {next.secondary && (
                  <a className="button secondary" href={next.secondary[0]}>
                    {next.secondary[1]}
                  </a>
                )}
              </div>
            </div>
          </section>
          {q.error && (
            <div role="alert" className="notice error">
              {q.error.replaceAll("_", " ").toLowerCase()}
            </div>
          )}
          {q.success && (
            <div role="status" className="notice">
              {q.success}
            </div>
          )}
          {q.payment &&
            (() => {
              const returned = payments.find((p) => p.id === q.payment);
              if (!returned) return null;
              const text =
                returned.status === "PAID"
                  ? "Payment confirmed by Paynow. Your receipt is ready below."
                  : ["FAILED", "CANCELLED"].includes(returned.status)
                    ? "The payment was not completed, so nothing was charged. You can try again."
                    : q.notice === "approve"
                      ? "Check your phone and approve the payment with your wallet PIN. This page updates when Paynow confirms it."
                      : "Waiting for Paynow to confirm the payment. This page updates automatically.";
              return (
                <div
                  role="status"
                  className={`notice${["FAILED", "CANCELLED"].includes(returned.status) ? " error" : ""}`}
                >
                  {text}
                </div>
              );
            })()}
          {offers.map((offer) => (
            <section key={offer.id} className="notice">
              <h3>A space is available at {offer.property.name}</h3>
              <p>
                Your waiting-list offer expires with its temporary bed hold.
                Accept after reviewing the application policy to begin.
              </p>
              {offer.property.templates[0] && (
                <details>
                  <summary>Review tenancy conditions</summary>
                  <p style={{ whiteSpace: "pre-wrap" }}>
                    {offer.property.templates[0].body}
                  </p>
                </details>
              )}
              <ActionForm
                action="waitlist.accept"
                id={offer.id}
                tenancyTermsHash={
                  offer.property.templates[0]
                    ? hash(offer.property.templates[0].body)
                    : ""
                }
              >
                <label className="check-label">
                  <input name="consent" type="checkbox" required />I accept the
                  application policy and any displayed tenancy conditions.
                </label>
                <button className="button">Accept offer & apply</button>
              </ActionForm>
            </section>
          ))}
          <div className="stats-grid">
            <Stat
              label="Your space"
              value={
                reservation
                  ? `Room ${reservation.bed.room.name}`
                  : "Find your space"
              }
              note={
                reservation
                  ? `${reservation.bed.label} · ${reservation.state.toLowerCase()}`
                  : "Explore the room catalogue"
              }
              icon={<BedDouble size={18} />}
            />
            <Stat
              label="Outstanding balance"
              value={
                totals
                  ? money(totals.outstanding, active!.property.currency)
                  : "—"
              }
              note={
                totals
                  ? `Unallocated credit: ${money(totals.credit)}`
                  : "Your charges will appear here"
              }
            />
            <Stat
              label="Documents"
              value={documents.filter((d) => d.state === "APPROVED").length}
              note={`${documents.length} submitted · ${documents.filter((d) => d.state === "QUARANTINED").length} awaiting scan`}
            />
            <Stat
              label="Open requests"
              value={
                tickets.filter(
                  (t) => !["CLOSED", "RESOLVED"].includes(t.status),
                ).length
              }
              note="We’re here when you need us"
              icon={<Wrench size={18} />}
            />
          </div>
          {needsVerify && (
            <section id="verify" className="panel">
              <div className="panel-head">
                <h2>Verify your contact details</h2>
                <Badge tone="amber">Needed</Badge>
              </div>
              <VerifyContacts
                email={u.email}
                phone={u.phone}
                emailVerified={!!u.emailVerifiedAt}
                phoneVerified={!!u.phoneVerifiedAt}
                smsAvailable={smsAvailable()}
              />
            </section>
          )}
          <div className="dashboard-grid">
            <section id="application" className="panel">
              <div className="panel-head">
                <h2>Your next chapter</h2>
                <Badge>
                  {active?.status.replaceAll("_", " ").toLowerCase() ||
                    "Not started"}
                </Badge>
              </div>
              {!active ? (
                <Empty
                  title="Your next home is waiting"
                  body="Choose an available room to start your application. Verify both your email and phone before reserving."
                />
              ) : (
                <>
                  <p className="muted">{active.property.name}</p>
                  {active.message && <p className="notice">{active.message}</p>}
                  <ol className="journey-steps">
                    {[
                      ["Application", "Your application is securely recorded."],
                      [
                        "Documents",
                        "Upload identity, residence and, for students, registration evidence.",
                      ],
                      [
                        "Deposit",
                        "Pay the issued deposit after approval. Proof uploads require finance verification.",
                      ],
                      [
                        "Lease & move-in",
                        "Review, sign, and submit your agreement. Staff confirm your move-in.",
                      ],
                    ].map(([title, body], i) => (
                      <li
                        key={title}
                        className={
                          i < stage ? "done" : i === stage ? "current" : ""
                        }
                      >
                        <span>{i < stage ? "✓" : i + 1}</span>
                        <div>
                          <strong>{title}</strong>
                          <p>{body}</p>
                        </div>
                      </li>
                    ))}
                  </ol>
                  {reservation?.state === "HOLD" && (
                    <p className="notice">
                      Temporary hold ends{" "}
                      {reservation.expiresAt?.toLocaleString("en-ZA", {
                        timeZone: "Africa/Harare",
                      })}
                      . An expired hold does not guarantee a bed.
                    </p>
                  )}
                  {active.decisionReason && (
                    <p className="notice">
                      Review note: {active.decisionReason}
                    </p>
                  )}
                  {!["ACTIVE", "READY_FOR_MOVE_IN"].includes(active.status) && (
                    <details>
                      <summary>Withdraw application</summary>
                      <ActionForm action="application.withdraw" id={active.id}>
                        <label>
                          Reason
                          <input name="reason" required />
                        </label>
                        <button className="text-button danger">
                          Withdraw and release reservation
                        </button>
                      </ActionForm>
                      <p className="small muted">
                        Any deposit disposition is reviewed separately under the
                        approved cancellation policy.
                      </p>
                    </details>
                  )}
                  <details>
                    <summary>Application history</summary>
                    {active.history.map((h) => (
                      <p key={h.id} className="small">
                        {h.createdAt.toISOString().slice(0, 10)} · {h.status} ·{" "}
                        {h.reason}
                      </p>
                    ))}
                  </details>
                </>
              )}
            </section>
            <section id="notices" className="panel">
              <div className="panel-head">
                <h2>Updates for you</h2>
                <Bell size={18} />
              </div>
              {notices.length ? (
                notices.map((n) => (
                  <div className="update-item" key={n.id}>
                    <span className="update-icon">
                      <Bell size={16} />
                    </span>
                    <div>
                      <strong>{n.title}</strong>
                      <p>{n.body}</p>
                      <small>{n.createdAt.toLocaleDateString("en-ZA")}</small>
                    </div>
                  </div>
                ))
              ) : (
                <Empty
                  title="All caught up"
                  body="Application, payment, and support updates will appear here."
                />
              )}
            </section>
          </div>
          <section id="account" className="panel">
            <div className="panel-head">
              <h2>Your account</h2>
              {active && (
                <a
                  className="text-link"
                  href={`/api/financial/statement/${active.propertyId}`}
                >
                  Download statement PDF ↗
                </a>
              )}
              <Badge>Transparent, verified payments</Badge>
            </div>
            {active &&
              totals &&
              totals.credit > 0n &&
              totals.outstanding > 0n && (
                <ActionForm
                  action="credit.apply"
                  propertyId={active.propertyId}
                  userId={u.id}
                >
                  <p className="notice">
                    You have {money(totals.credit)} in verified unallocated
                    funds.
                  </p>
                  <button className="button secondary">
                    Apply available credit to open invoices
                  </button>
                </ActionForm>
              )}
            {totals?.lines.length ? (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Invoice</th>
                      <th>Description</th>
                      <th>Due</th>
                      <th>Amount</th>
                      <th>Outstanding</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {totals.lines.map((c) => (
                      <tr key={c.id}>
                        <td>{c.reference}</td>
                        <td>{c.description}</td>
                        <td>{c.dueAt.toISOString().slice(0, 10)}</td>
                        <td>{money(c.amountMinor, c.currency)}</td>
                        <td>{money(c.remaining, c.currency)}</td>
                        <td>
                          <a
                            className="text-link"
                            href={`/api/financial/invoice/${c.id}`}
                          >
                            PDF ↗
                          </a>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="muted">No invoices yet.</p>
            )}
            {active && totals && totals.outstanding > 0n && (
              <ActionForm
                action="payment"
                userId={u.id}
                propertyId={active.propertyId}
                idempotencyKey={crypto.randomUUID()}
              >
                <div className="inline-fields">
                  <label>
                    Amount ({active.property.currency})
                    <input
                      name="amount"
                      defaultValue={`${totals.outstanding / 100n}.${String(totals.outstanding % 100n).padStart(2, "0")}`}
                      pattern="[0-9]+(\.[0-9]{1,2})?"
                      required
                    />
                  </label>
                  <label>
                    Payment method
                    <select name="method">
                      <option value="BANK">Bank transfer · proof review</option>
                      <option value="PAYNOW_ECOCASH">
                        EcoCash · approve on your phone
                      </option>
                      <option value="PAYNOW_ONEMONEY">
                        OneMoney · approve on your phone
                      </option>
                      <option value="PAYNOW">
                        Paynow checkout · card, EcoCash or OneMoney
                      </option>
                    </select>
                  </label>
                  <label>
                    Wallet number{" "}
                    <span className="muted">(EcoCash or OneMoney)</span>
                    <input
                      name="walletPhone"
                      inputMode="tel"
                      autoComplete="tel"
                      placeholder="077…"
                      maxLength={16}
                    />
                  </label>
                  <label>
                    Scanned proof
                    <select name="proofDocumentId">
                      <option value="">Choose uploaded proof</option>
                      {documents
                        .filter(
                          (d) =>
                            d.kind === "PAYMENT_PROOF" &&
                            ["CLEAN", "APPROVED"].includes(d.state),
                        )
                        .map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.filename}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label>
                    Bank reference
                    <input name="bankReference" />
                  </label>
                  <button className="button">
                    Submit payment <ArrowUpRight size={16} />
                  </button>
                </div>
                <p className="small muted">
                  Uploading evidence does not confirm payment. Finance verifies
                  bank transfers; Paynow settlement is confirmed with the
                  provider.
                </p>
              </ActionForm>
            )}
            {payments.length > 0 && (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Payment</th>
                      <th>Method</th>
                      <th>Amount</th>
                      <th>Status</th>
                      <th>Receipt</th>
                    </tr>
                  </thead>
                  <tbody>
                    {payments.map((p) => (
                      <tr key={p.id}>
                        <td>{p.reference}</td>
                        <td>{p.method}</td>
                        <td>{money(p.amountMinor, p.currency)}</td>
                        <td>
                          <Badge tone={p.status === "PAID" ? "green" : ""}>
                            {p.status.toLowerCase()}
                          </Badge>
                        </td>
                        <td>
                          {p.receipt ? (
                            <a
                              className="text-link"
                              href={`/api/financial/receipt/${p.receipt.id}`}
                            >
                              Download PDF ↗
                            </a>
                          ) : (
                            "Pending verification"
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
          {active && (
            <PaymentEvidence
              actor={u}
              propertyId={active.propertyId}
              page={Math.max(
                1,
                Math.min(10000, parseInt(q.evidencePage || "1") || 1),
              )}
            />
          )}
          <section id="documents" className="panel">
            <div className="panel-head">
              <h2>Documents & agreements</h2>
              <ShieldCheck size={19} />
            </div>
            <p className="muted">
              Private, encrypted uploads. Files remain quarantined until malware
              scanning succeeds. PDF, PNG or JPEG, up to 10 MB.
            </p>
            {active && (
              <form
                action="/api/actions"
                method="post"
                encType="multipart/form-data"
                className="inline-fields"
              >
                <input type="hidden" name="action" value="upload" />
                <input type="hidden" name="next" value="/portal" />
                <input
                  type="hidden"
                  name="propertyId"
                  value={active.propertyId}
                />
                <input type="hidden" name="applicationId" value={active.id} />
                <label>
                  Document type
                  <select name="kind">
                    {[
                      "IDENTITY",
                      "RESIDENCE",
                      "REGISTRATION",
                      "SPONSOR",
                      "MEDICAL",
                      "PAYMENT_PROOF",
                      "SIGNED_LEASE",
                      "SUPPORT",
                    ].map((k) => (
                      <option key={k}>{k}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Choose file
                  <input
                    type="file"
                    name="file"
                    accept=".pdf,.png,.jpg,.jpeg"
                    required
                  />
                </label>
                <label className="check-label">
                  <input type="checkbox" name="medicalConsent" />
                  For medical uploads only: I explicitly consent to authorized
                  medical reviewers processing this voluntary declaration for
                  accommodation support, separately from standard KYC.
                </label>
                <button className="button secondary">
                  Upload securely <ArrowUpRight size={16} />
                </button>
              </form>
            )}
            <div className="document-list">
              {documents.map((d) => (
                <div key={d.id}>
                  <div>
                    <FileText size={20} />
                    <span>
                      <strong>{d.kind.replaceAll("_", " ")}</strong>
                      <small>
                        {d.filename} · version {d.version}
                        {d.reason ? ` · ${d.reason}` : ""}
                      </small>
                    </span>
                  </div>
                  <Badge
                    tone={
                      d.state === "APPROVED"
                        ? "green"
                        : d.state === "REJECTED"
                          ? "red"
                          : ""
                    }
                  >
                    {d.state.toLowerCase()}
                  </Badge>
                  {["CLEAN", "APPROVED"].includes(d.state) && (
                    <a href={`/api/documents/${d.id}`} className="text-button">
                      Download ↗
                    </a>
                  )}
                </div>
              ))}
            </div>
            {leases.map((l) => (
              <div key={l.id} className="lease-card">
                <div className="panel-head">
                  <h3>Room {l.reservation.bed.room.name} · Lease</h3>
                  <Badge tone="green">
                    {l.status.replaceAll("_", " ").toLowerCase()}
                  </Badge>
                </div>
                <a className="text-link" href={`/api/financial/lease/${l.id}`}>
                  Download agreement PDF ↗
                </a>
                <details>
                  <summary>Read agreement online</summary>
                  <LeaseTerms snapshot={JSON.parse(l.documentSnapshot)} />
                </details>
                <p className="small muted">
                  Document fingerprint: {l.documentHash}
                </p>
                {l.signedDocumentId && (
                  <p>
                    <a
                      className="text-link"
                      href={`/api/documents/${l.signedDocumentId}`}
                    >
                      Download signed lease copy ↗
                    </a>
                  </p>
                )}
                {l.status === "AWAITING_SIGNATURE" &&
                  JSON.parse(l.documentSnapshot)
                    .electronicSigningDisclosure && (
                    <ElectronicSigningForm
                      leaseId={l.id}
                      mfaEnabled={u.mfaConfirmed}
                    />
                  )}
                {l.status === "AWAITING_SIGNATURE" && (
                  <ActionForm action="lease.sign" id={l.id}>
                    <label>
                      Scanned signed agreement
                      <select name="documentId" required>
                        <option value="">Choose your signed upload</option>
                        {documents
                          .filter(
                            (d) =>
                              d.kind === "SIGNED_LEASE" &&
                              ["CLEAN", "APPROVED"].includes(d.state),
                          )
                          .map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.filename}
                            </option>
                          ))}
                      </select>
                    </label>
                    <label className="check-label">
                      <input name="consent" type="checkbox" required />I confirm
                      this is my signed copy of the agreement presented.
                    </label>
                    <button className="button">
                      Submit for execution review
                    </button>
                  </ActionForm>
                )}
                {l.status === "EXECUTED" && (
                  <ActionForm action="exit" id={l.id}>
                    <label>
                      Notice or renewal/transfer request
                      <textarea name="reason" required minLength={10} />
                    </label>
                    <button className="button secondary">
                      Send tenancy request
                    </button>
                  </ActionForm>
                )}
                {l.status === "EXECUTED" && (
                  <ActionForm action="tenancy.request" leaseId={l.id}>
                    <h3>Renew or transfer your stay</h3>
                    <div className="inline-fields">
                      <label>
                        Request type
                        <select name="type">
                          <option>RENEWAL</option>
                          <option>TRANSFER</option>
                        </select>
                      </label>
                      <label>
                        Preferred room & space
                        <select
                          name="targetBedId"
                          defaultValue={l.reservation.bedId}
                          required
                        >
                          {tenancyBeds
                            .filter(
                              (b) =>
                                b.room.floor.building.propertyId ===
                                l.propertyId,
                            )
                            .map((b) => (
                              <option key={b.id} value={b.id}>
                                Room {b.room.name} / {b.label} ·{" "}
                                {b.room.floor.name}
                              </option>
                            ))}
                        </select>
                      </label>
                      <label>
                        New start date
                        <input
                          name="startAt"
                          type="date"
                          defaultValue={l.reservation.endAt
                            .toISOString()
                            .slice(0, 10)}
                          required
                        />
                      </label>
                      <label>
                        New end date
                        <input name="endAt" type="date" required />
                      </label>
                    </div>
                    <label>
                      Reason
                      <textarea name="reason" required minLength={10} />
                    </label>
                    <button className="button secondary">
                      Request tenancy change
                    </button>
                  </ActionForm>
                )}
              </div>
            ))}
          </section>
          <section id="support" className="panel">
            <div className="panel-head">
              <h2>A little help goes a long way</h2>
              <Wrench size={19} />
            </div>
            {active && (
              <ActionForm action="ticket" propertyId={active.propertyId}>
                <div className="inline-fields">
                  <label>
                    Type
                    <select name="type">
                      {[
                        "MAINTENANCE",
                        "COMPLAINT",
                        "COMPLIMENT",
                        "SUPPORT",
                      ].map((t) => (
                        <option key={t}>{t}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Category
                    <input
                      name="category"
                      placeholder="e.g. Plumbing"
                      required
                    />
                  </label>
                  <label>
                    Priority
                    <select name="priority">
                      <option>NORMAL</option>
                      <option>HIGH</option>
                      <option>URGENT</option>
                    </select>
                  </label>
                  <label>
                    Subject
                    <input
                      name="subject"
                      required
                      minLength={4}
                      maxLength={160}
                    />
                  </label>
                </div>
                <label>
                  Tell us what’s happening
                  <textarea
                    name="body"
                    required
                    minLength={10}
                    maxLength={5000}
                  />
                </label>
                <button className="button">
                  Create request <ArrowUpRight size={16} />
                </button>
              </ActionForm>
            )}
            {tickets.map((t) => (
              <details className="ticket-detail" key={t.id}>
                <summary>
                  <span>{t.subject}</span>
                  <Badge>{t.status.replaceAll("_", " ")}</Badge>
                </summary>
                <p>{t.body}</p>
                {t.messages.map((m) => (
                  <p className="ticket-message" key={m.id}>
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
                    <small>{m.createdAt.toLocaleString("en-ZA")}</small>
                  </p>
                ))}
                {t.status === "RESOLVED" && (
                  <ActionForm action="ticket.update" id={t.id}>
                    <input type="hidden" name="status" value="CLOSED" />
                    <input
                      type="hidden"
                      name="body"
                      value="Resident confirms the resolution is satisfactory."
                    />
                    <label className="check-label">
                      <input
                        type="checkbox"
                        name="resolutionConfirmed"
                        required
                      />
                      I confirm this request has been resolved.
                    </label>
                    <button className="button secondary">
                      Confirm resolution
                    </button>
                  </ActionForm>
                )}
                <ActionForm action="ticket.update" id={t.id}>
                  <input type="hidden" name="status" value="OPEN" />
                  <label>
                    Reply or reopen
                    <textarea name="body" required minLength={2} />
                  </label>
                  <label>
                    Optional scanned attachment
                    <select name="documentId">
                      <option value="">No attachment</option>
                      {documents
                        .filter(
                          (d) =>
                            d.kind === "SUPPORT" &&
                            d.propertyId === t.propertyId &&
                            ["CLEAN", "APPROVED"].includes(d.state),
                        )
                        .map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.filename}
                          </option>
                        ))}
                    </select>
                  </label>
                  <button className="button secondary">Send reply</button>
                </ActionForm>
              </details>
            ))}
          </section>
          <section id="profile" className="panel">
            <div className="panel-head">
              <h2>Profile & security</h2>
              <ShieldCheck size={19} />
            </div>
            <p>
              {u.email} · Email {u.emailVerifiedAt ? "verified" : "unverified"}{" "}
              · Mobile {u.phoneVerifiedAt ? "verified" : "unverified"} · Second
              step{" "}
              {u.mfaConfirmed
                ? "authenticator app"
                : u.smsMfa
                  ? "SMS code"
                  : "not enabled"}
            </p>
            <ActionForm action="profile">
              <div className="inline-fields">
                <label>
                  Emergency contact name
                  <input
                    name="emergencyName"
                    defaultValue={u.emergencyName || ""}
                    required
                  />
                </label>
                <label>
                  Emergency contact mobile
                  <input
                    name="emergencyPhone"
                    defaultValue={u.emergencyPhone || ""}
                    placeholder="+263…"
                    required
                  />
                </label>
                <button className="button secondary">Update contact</button>
              </div>
            </ActionForm>
            <ActionForm action="privacy.request">
              <h3>Data access & privacy request</h3>
              <a className="text-link" href="/api/v1/me-export">
                Download your account data securely ↗
              </a>
              <div className="inline-fields">
                <label>
                  Organisation
                  <select name="organisationId" required>
                    {Array.from(
                      new Map(
                        applications.map((a) => [
                          a.property.organisationId,
                          a.property.name,
                        ]),
                      ).entries(),
                    ).map(([id, name]) => (
                      <option value={id} key={id}>
                        {name}
                      </option>
                    ))}
                    {!applications.length && (
                      <option value="mipf">MIPF — Legacy Heights</option>
                    )}
                  </select>
                </label>
                <label>
                  Request type
                  <select name="type">
                    <option>ACCESS</option>
                    <option>EXPORT</option>
                    <option>CORRECTION</option>
                    <option>ERASURE</option>
                  </select>
                </label>
                <label>
                  Details
                  <input name="reason" required />
                </label>
                <button className="button secondary">Submit request</button>
              </div>
            </ActionForm>
            {privacyRequests.map((r) => (
              <p className="small" key={r.id}>
                {r.type} · {r.state}:{" "}
                {r.resolution || "Awaiting privacy review"}
              </p>
            ))}
            <ActionForm action="preferences">
              <h3>Notification preferences</h3>
              <label className="check-label">
                <input
                  type="checkbox"
                  name="email"
                  defaultChecked={preference?.email !== false}
                />
                Email notifications
              </label>
              <label className="check-label">
                <input
                  type="checkbox"
                  name="sms"
                  defaultChecked={!!preference?.sms}
                  disabled={!u.phoneVerifiedAt}
                />
                SMS notifications
                {!channelConfigured("SMS") && (
                  <span className="muted small"> · not yet connected</span>
                )}
              </label>
              <label className="check-label">
                <input
                  type="checkbox"
                  name="whatsapp"
                  defaultChecked={!!preference?.whatsapp}
                  disabled={!u.phoneVerifiedAt}
                />
                WhatsApp notifications
                {!channelConfigured("WHATSAPP") && (
                  <span className="muted small"> · not yet connected</span>
                )}
              </label>
              {!u.phoneVerifiedAt && (
                <p className="small muted">
                  Verify your mobile number to receive SMS or WhatsApp messages.
                </p>
              )}
              <button className="button secondary">Save preferences</button>
            </ActionForm>
            {!u.mfaConfirmed && (
              <ActionForm action="security.sms_mfa">
                <h3>Sign-in code by SMS</h3>
                <p className="small muted">
                  {u.smsMfa
                    ? "On. Each sign-in asks for a code sent to your verified mobile number."
                    : "Add a second step to sign-in: a code sent to your verified mobile number. An authenticator app is stronger and replaces this when set up."}
                </p>
                <input
                  type="hidden"
                  name="enabled"
                  value={u.smsMfa ? "off" : "on"}
                />
                <div className="inline-fields">
                  <label>
                    Confirm your password
                    <input
                      name="password"
                      type="password"
                      required
                      autoComplete="current-password"
                    />
                  </label>
                  <button
                    className="button secondary"
                    disabled={!u.smsMfa && !u.phoneVerifiedAt}
                  >
                    {u.smsMfa ? "Turn off SMS codes" : "Turn on SMS codes"}
                  </button>
                </div>
              </ActionForm>
            )}
            <div className="inline-fields">
              <Link className="text-link" href="/auth">
                Set up authenticator ↗
              </Link>
              <ActionForm action="sessions.revoke">
                <button className="text-button danger">
                  Sign out of all sessions
                </button>
              </ActionForm>
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}
