import Link from "next/link";
import {
  ArrowUpRight,
  BedSingle,
  Check,
  FileText,
  KeyRound,
  ShieldCheck,
  UserRound,
  Wallet,
} from "lucide-react";
import { requireUser } from "../../lib/current-user";
import { db } from "../../lib/db";
import { account, money } from "../../domain/finance";
import { ActionForm, Brand, Badge } from "../../components/ui";
import { VerifyContacts } from "../../components/verify-contacts";
import { HoldTimer } from "../../components/hold-timer";
export const dynamic = "force-dynamic";
export const metadata = { title: "Set up your account" };

const DOCS: { kind: string; title: string; hint: string; students?: true }[] = [
  {
    kind: "IDENTITY",
    title: "National ID or passport",
    hint: "A clear scan or photo of the photo page.",
  },
  {
    kind: "REGISTRATION",
    title: "Student registration letter",
    hint: "From Chinhoyi University of Technology, for this academic year.",
    students: true,
  },
  {
    kind: "RESIDENCE",
    title: "Proof of residence",
    hint: "A utility bill, bank statement or letter showing your home address.",
  },
];
const OPTIONAL = [
  {
    kind: "SPONSOR",
    title: "Sponsorship letter",
    hint: "If a sponsor, bursary or parent pays your fees.",
  },
  {
    kind: "MEDICAL",
    title: "Medical declaration",
    hint: "Only if you want the property team to know about a condition. Seen only by the medical reviewer.",
  },
];
const STATE: Record<string, [string, string]> = {
  QUARANTINED: ["Scanning", "amber"],
  CLEAN: ["Waiting for review", "blue"],
  APPROVED: ["Approved", "green"],
  REJECTED: ["Needs a new upload", "red"],
  INFECTED: ["Rejected by virus scan", "red"],
};

export default async function Onboarding({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const u = await requireUser(),
    q = await searchParams;
  const active = await db.application.findFirst({
    where: {
      userId: u.id,
      status: { notIn: ["DECLINED", "WITHDRAWN", "ENDED"] },
    },
    orderBy: { createdAt: "desc" },
    include: {
      property: true,
      reservations: {
        where: { state: { in: ["HOLD", "CONFIRMED", "ACTIVE"] } },
        include: { bed: { include: { room: true } } },
      },
      documents: { orderBy: { version: "desc" } },
      lease: true,
    },
  });
  const reservation = active?.reservations[0];
  const latest = (kind: string) =>
    active?.documents.find((d) => d.kind === kind);
  const student = u.residentType === "STUDENT";
  const required = DOCS.filter((d) => !d.students || student);
  const docsUploaded = required.every((d) => latest(d.kind));
  const docsApproved = required.every(
    (d) => latest(d.kind)?.state === "APPROVED",
  );
  const totals = active ? await account(u.id, active.propertyId) : null;
  const deposit = totals?.lines.find((c) => c.category === "DEPOSIT");
  const verified = !!u.emailVerifiedAt && !!u.phoneVerifiedAt;
  const details = !!u.emergencyName && !!u.emergencyPhone;
  const steps = [
    { key: "account", title: "Create your account", done: true },
    { key: "verify", title: "Verify your email and mobile", done: verified },
    { key: "details", title: "Add your emergency contact", done: details },
    { key: "bed", title: "Choose and reserve your bed", done: !!reservation },
    { key: "documents", title: "Upload your documents", done: docsUploaded },
    {
      key: "review",
      title: "Review, deposit and lease",
      done: ["LEASE_SIGNING_PENDING", "READY_FOR_MOVE_IN", "ACTIVE"].includes(
        active?.status || "",
      ),
    },
  ];
  const current = steps.findIndex((s) => !s.done);
  const doneCount = steps.filter((s) => s.done).length;
  const allDone = current === -1;
  const open = (key: string) =>
    steps.findIndex((s) => s.key === key) === current;

  return (
    <div className="onboard">
      <header className="onboard-top">
        <Brand sub="Student portal" />
        <Link href="/portal" className="text-link">
          Go to my portal <ArrowUpRight size={15} />
        </Link>
      </header>
      <main id="main" className="onboard-main">
        <div className="onboard-intro">
          <span className="pill-label">
            Step {Math.min(doneCount + 1, steps.length)} of {steps.length}
          </span>
          <h1>
            {allDone ? "You’re all set, " : "Welcome, "}
            {u.name.split(" ")[0]}.
            <span className="accent-serif">
              {allDone
                ? " See you at check-in."
                : current === steps.length - 1
                  ? " Almost there."
                  : " Let’s get you a room."}
            </span>
          </h1>
          <p>
            Everything Legacy Heights needs before you move in, in one place.
            Your progress is saved as you go.
          </p>
          <div
            className="onboard-progress"
            role="progressbar"
            aria-label="Setup progress"
            aria-valuemin={0}
            aria-valuemax={steps.length}
            aria-valuenow={doneCount}
          >
            <span style={{ width: `${(doneCount / steps.length) * 100}%` }} />
          </div>
          <ul className="onboard-needs">
            <li>
              <ShieldCheck size={16} /> Verified email and mobile number
            </li>
            <li>
              <UserRound size={16} /> An emergency contact
            </li>
            <li>
              <FileText size={16} /> ID or passport
              {student ? ", CUT registration letter" : ""} and proof of
              residence
            </li>
            <li>
              <Wallet size={16} /> The deposit, by EcoCash, OneMoney, card or
              bank transfer
            </li>
          </ul>
        </div>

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

        <ol className="onboard-steps">
          {steps.map((s, i) => (
            <li
              key={s.key}
              id={s.key}
              className={`onboard-step${s.done ? " done" : ""}${i === current ? " current" : ""}`}
            >
              <div className="onboard-step-head">
                <span className="onboard-dot" aria-hidden>
                  {s.done ? <Check size={14} /> : i + 1}
                </span>
                <h2>{s.title}</h2>
                <Badge tone={s.done ? "green" : i === current ? "amber" : ""}>
                  {s.done ? "Done" : i === current ? "Next" : "Later"}
                </Badge>
              </div>

              {s.key === "account" && (
                <p className="muted small">
                  {u.email} ·{" "}
                  {student ? `Student · ${u.institution}` : "Private resident"}
                </p>
              )}

              {s.key === "verify" && s.done && (
                <p className="muted small">
                  {u.email} and {u.phone} are verified.
                </p>
              )}
              {s.key === "verify" && !s.done && (
                <div className="onboard-body">
                  <p className="muted">
                    We sent a six-digit code to your email and another to your
                    mobile. Codes last 15 minutes.
                  </p>
                  <VerifyContacts
                    email={u.email}
                    phone={u.phone}
                    emailVerified={!!u.emailVerifiedAt}
                    phoneVerified={!!u.phoneVerifiedAt}
                  />
                </div>
              )}

              {s.key === "details" && (
                <div className="onboard-body">
                  {s.done ? (
                    <p className="muted small">
                      {u.emergencyName} · {u.emergencyPhone}
                    </p>
                  ) : (
                    <p className="muted">
                      Someone we can call in an emergency. We need this before
                      you can check in.
                    </p>
                  )}
                  <details open={!s.done} className="onboard-edit">
                    {s.done && <summary>Change emergency contact</summary>}
                    <ActionForm action="profile" next="/onboarding#bed">
                      <div className="inline-fields">
                        <label>
                          Contact name
                          <input
                            name="emergencyName"
                            defaultValue={u.emergencyName || ""}
                            required
                            minLength={2}
                            autoComplete="off"
                          />
                        </label>
                        <label>
                          Contact mobile
                          <input
                            name="emergencyPhone"
                            defaultValue={u.emergencyPhone || ""}
                            placeholder="+263…"
                            pattern="\+[1-9][0-9]{7,14}"
                            required
                            inputMode="tel"
                          />
                        </label>
                        <button className="button">
                          {details ? "Update contact" : "Save and continue"}
                        </button>
                      </div>
                    </ActionForm>
                  </details>
                </div>
              )}

              {s.key === "bed" && (
                <div className="onboard-body">
                  {reservation ? (
                    <div className="onboard-bed">
                      <span className="update-icon">
                        <BedSingle size={16} />
                      </span>
                      <div>
                        <strong>
                          Room {reservation.bed.room.name} ·{" "}
                          {reservation.bed.label}
                        </strong>
                        <p className="small muted">
                          {active!.property.name} ·{" "}
                          {reservation.startAt.toISOString().slice(0, 10)} to{" "}
                          {reservation.endAt.toISOString().slice(0, 10)}
                        </p>
                      </div>
                      {reservation.state === "HOLD" &&
                        reservation.expiresAt && (
                          <span className="badge timber">
                            Held ·{" "}
                            <HoldTimer
                              expiresAt={reservation.expiresAt.toISOString()}
                            />
                          </span>
                        )}
                    </div>
                  ) : (
                    <>
                      <p className="muted">
                        Pick your dates, look floor by floor and reserve one
                        bed. Your bed is held while you finish the steps below.
                      </p>
                      {open("bed") ? (
                        <Link className="button" href="/rooms">
                          Choose my bed <ArrowUpRight size={15} />
                        </Link>
                      ) : (
                        <p className="small muted">
                          Available once the steps above are done.
                        </p>
                      )}
                    </>
                  )}
                </div>
              )}

              {s.key === "documents" && (
                <div className="onboard-body">
                  {!active ? (
                    <p className="muted">
                      Reserve a bed first. Your documents are attached to that
                      application.
                    </p>
                  ) : (
                    <>
                      <p className="muted">
                        PDF, JPG or PNG, up to 10 MB each. Every file is
                        virus-scanned and stored encrypted; only authorised
                        staff can open it.
                      </p>
                      <div className="doc-checklist">
                        {[
                          ...required.map((d) => ({ ...d, optional: false })),
                          ...OPTIONAL.map((d) => ({ ...d, optional: true })),
                        ].map((d) => {
                          const doc = latest(d.kind);
                          const [label, tone] = doc
                            ? STATE[doc.state] || [doc.state, ""]
                            : d.optional
                              ? ["Optional", ""]
                              : ["Required", "amber"];
                          const needsUpload =
                            !doc ||
                            ["REJECTED", "INFECTED"].includes(doc.state);
                          return (
                            <div key={d.kind} className="doc-item">
                              <div className="doc-item-head">
                                <span>
                                  <strong>{d.title}</strong>
                                  <small>{d.hint}</small>
                                </span>
                                <Badge tone={tone}>{label}</Badge>
                              </div>
                              {doc?.reason && doc.state === "REJECTED" && (
                                <p className="small notice error">
                                  {doc.reason}
                                </p>
                              )}
                              {doc && !needsUpload && (
                                <p className="small muted">
                                  {doc.filename} · version {doc.version}
                                </p>
                              )}
                              {(needsUpload || d.optional) && (
                                <form
                                  action="/api/actions"
                                  method="post"
                                  encType="multipart/form-data"
                                  className="doc-upload"
                                >
                                  <input
                                    type="hidden"
                                    name="action"
                                    value="upload"
                                  />
                                  <input
                                    type="hidden"
                                    name="next"
                                    value="/onboarding"
                                  />
                                  <input
                                    type="hidden"
                                    name="propertyId"
                                    value={active.propertyId}
                                  />
                                  <input
                                    type="hidden"
                                    name="applicationId"
                                    value={active.id}
                                  />
                                  <input
                                    type="hidden"
                                    name="kind"
                                    value={d.kind}
                                  />
                                  <label>
                                    <span className="sr-only">
                                      {d.title} file
                                    </span>
                                    <input
                                      type="file"
                                      name="file"
                                      accept=".pdf,.png,.jpg,.jpeg"
                                      required
                                    />
                                  </label>
                                  {d.kind === "MEDICAL" && (
                                    <label className="check-label">
                                      <input
                                        type="checkbox"
                                        name="medicalConsent"
                                        required
                                      />
                                      I agree that the medical reviewer may see
                                      this declaration.
                                    </label>
                                  )}
                                  <button className="button secondary small-button">
                                    {doc ? "Upload a new version" : "Upload"}
                                  </button>
                                </form>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </>
                  )}
                </div>
              )}

              {s.key === "review" && active && (
                <div className="onboard-body">
                  <ul className="onboard-status">
                    <li className={docsApproved ? "ok" : ""}>
                      Documents{" "}
                      {docsApproved
                        ? "approved"
                        : docsUploaded
                          ? "with the review team"
                          : "still needed"}
                    </li>
                    <li
                      className={
                        active.status === "DEPOSIT_PENDING" || deposit
                          ? "ok"
                          : ""
                      }
                    >
                      Application{" "}
                      {["SUBMITTED", "DOCUMENTS_PENDING", "IN_REVIEW"].includes(
                        active.status,
                      )
                        ? "waiting for a decision"
                        : "approved"}
                    </li>
                    <li
                      className={
                        deposit && deposit.remaining === 0n ? "ok" : ""
                      }
                    >
                      {deposit
                        ? deposit.remaining === 0n
                          ? "Deposit paid"
                          : `Deposit due: ${money(deposit.remaining, deposit.currency)}`
                        : "Deposit invoice issued after approval"}
                    </li>
                    <li
                      className={
                        active.lease?.status === "EXECUTED" ? "ok" : ""
                      }
                    >
                      {active.lease
                        ? active.lease.status === "EXECUTED"
                          ? "Lease signed"
                          : "Lease ready to sign"
                        : "Lease issued once the deposit is paid"}
                    </li>
                  </ul>
                  <div className="onboard-actions">
                    {deposit && deposit.remaining > 0n && (
                      <Link className="button" href="/portal#account">
                        Pay the deposit <ArrowUpRight size={15} />
                      </Link>
                    )}
                    {active.lease && active.lease.status !== "EXECUTED" && (
                      <Link className="button" href="/portal#documents">
                        Sign my lease <KeyRound size={15} />
                      </Link>
                    )}
                    <Link className="button secondary" href="/portal">
                      Open my portal
                    </Link>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ol>
      </main>
    </div>
  );
}
