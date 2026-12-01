import Link from "next/link";
import { redirect } from "next/navigation";
import { BedSingle, Check, Send } from "lucide-react";
import { requireUser } from "../../lib/current-user";
import { db } from "../../lib/db";
import { friendlyError } from "../../lib/friendly-error";
import { REQUIRED_DOCUMENTS } from "../../domain/inventory";
import { ActionForm, Brand, Badge } from "../../components/ui";
import { HoldTimer } from "../../components/hold-timer";
export const dynamic = "force-dynamic";
export const metadata = { title: "Your application" };

const DOCS: Record<string, { title: string; hint: string }> = {
  IDENTITY: {
    title: "National ID or passport",
    hint: "A clear scan or photo of the photo page.",
  },
  REGISTRATION: {
    title: "Student registration letter",
    hint: "From your university or college, for this academic year.",
  },
  RESIDENCE: {
    title: "Proof of residence",
    hint: "A utility bill, bank statement or letter showing your home address.",
  },
};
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
  QUARANTINED: ["Scanning…", "amber"],
  CLEAN: ["Received", "green"],
  APPROVED: ["Approved", "green"],
  REJECTED: ["Upload again", "red"],
  INFECTED: ["Failed the virus scan", "red"],
};

// The student's application, in four steps. Nothing here asks for a code: a
// student fills this in, submits it, and then waits for confirmation.
export default async function Application({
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
    },
  });
  // Nothing started yet: pick a bed first. Already submitted: the portal.
  if (!active) redirect("/rooms");
  if (active.status !== "DRAFT") redirect("/portal");

  const hold = active.reservations.find(
    (r) => r.state === "HOLD" && r.expiresAt! > new Date(),
  );
  const latest = (kind: string) =>
    active.documents.find((d) => d.kind === kind);
  const required = REQUIRED_DOCUMENTS(u.residentType);
  const uploaded = required.filter((k) => latest(k));
  const ready = required.filter((k) =>
    ["CLEAN", "APPROVED"].includes(latest(k)?.state || ""),
  );
  const scanning = required.some((k) => latest(k)?.state === "QUARANTINED");
  const contactDone = !!u.emergencyName && !!u.emergencyPhone;
  const steps = [
    { key: "bed", title: "Your bed", done: !!hold },
    { key: "contact", title: "Emergency contact", done: contactDone },
    {
      key: "documents",
      title: "Your documents",
      done: ready.length === required.length,
    },
    { key: "submit", title: "Submit for review", done: false },
  ];
  const current = steps.findIndex((s) => !s.done);
  const doneCount = steps.filter((s) => s.done).length;
  const canSubmit = steps.slice(0, 3).every((s) => s.done);
  const room = hold?.bed;
  const missing = [
    !hold && "choose a bed again, your hold ended",
    !contactDone && "add your emergency contact",
    uploaded.length < required.length &&
      `upload ${required.length - uploaded.length} more document${required.length - uploaded.length === 1 ? "" : "s"}`,
    scanning && "wait for your files to finish scanning",
  ].filter(Boolean) as string[];

  return (
    <div className="onboard">
      <header className="onboard-top">
        <Brand sub="Student portal" />
        <form action="/api/actions" method="post">
          <input type="hidden" name="action" value="sessions.revoke" />
          <button className="text-link">Sign out</button>
        </form>
      </header>
      <main id="main" className="onboard-main">
        <div className="onboard-intro">
          <span className="pill-label">
            Step {Math.min(doneCount + 1, steps.length)} of {steps.length}
          </span>
          <h1>
            Hi {u.name.split(" ")[0]},
            <span className="accent-serif">
              {" "}
              let’s finish your application.
            </span>
          </h1>
          <p>
            Four short steps. Your progress is saved, so you can leave and come
            back. Nothing goes to our team until you submit.
          </p>
          <div
            className="onboard-progress"
            role="progressbar"
            aria-label="Application progress"
            aria-valuemin={0}
            aria-valuemax={steps.length}
            aria-valuenow={doneCount}
          >
            <span style={{ width: `${(doneCount / steps.length) * 100}%` }} />
          </div>
        </div>

        {q.error && (
          <p role="alert" className="notice error">
            {friendlyError(q.error)}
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

              {s.key === "bed" && (
                <div className="onboard-body">
                  {hold ? (
                    <div className="onboard-bed">
                      <span className="update-icon">
                        <BedSingle size={16} />
                      </span>
                      <div>
                        <strong>
                          Room {room!.room.name} · {room!.label}
                        </strong>
                        <p className="small muted">
                          {active.property.name} ·{" "}
                          {hold.startAt.toISOString().slice(0, 10)} to{" "}
                          {hold.endAt.toISOString().slice(0, 10)}
                        </p>
                      </div>
                      <span className="badge timber">
                        Held for you ·{" "}
                        <HoldTimer expiresAt={hold.expiresAt!.toISOString()} />
                      </span>
                    </div>
                  ) : (
                    <p className="notice error">
                      Your bed hold ended, so the bed was released.{" "}
                      <Link className="text-link" href="/rooms">
                        Choose a bed again
                      </Link>
                      . Your details and documents are kept.
                    </p>
                  )}
                  {hold && (
                    <p className="small muted">
                      Want a different bed?{" "}
                      <Link className="text-link" href="/rooms">
                        See the rooms
                      </Link>
                      .
                    </p>
                  )}
                </div>
              )}

              {s.key === "contact" && (
                <div className="onboard-body">
                  <p className="muted">
                    Someone we can call in an emergency. We need this before you
                    can move in.
                  </p>
                  <ActionForm action="profile" next="/onboarding#documents">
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
                        {contactDone ? "Update contact" : "Save and continue"}
                      </button>
                    </div>
                  </ActionForm>
                </div>
              )}

              {s.key === "documents" && (
                <div className="onboard-body">
                  <p className="muted">
                    PDF, JPG or PNG, up to 10 MB each. Every file is
                    virus-scanned and stored encrypted; only authorised staff
                    can open it.
                  </p>
                  <div className="doc-checklist">
                    {[
                      ...required.map((k) => ({
                        kind: k,
                        ...DOCS[k],
                        optional: false,
                      })),
                      ...OPTIONAL.map((d) => ({ ...d, optional: true })),
                    ].map((d) => {
                      const doc = latest(d.kind);
                      const [label, tone] = doc
                        ? STATE[doc.state] || [doc.state, ""]
                        : d.optional
                          ? ["Optional", ""]
                          : ["Required", "amber"];
                      const needsUpload =
                        !doc || ["REJECTED", "INFECTED"].includes(doc.state);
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
                            <p className="small notice error">{doc.reason}</p>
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
                                value="/onboarding#documents"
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
                              <input type="hidden" name="kind" value={d.kind} />
                              <label>
                                <span className="sr-only">{d.title} file</span>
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
                                  I agree that the medical reviewer may see this
                                  declaration.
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
                  {scanning && (
                    <p className="small muted">
                      A file is being scanned. This takes a few seconds;{" "}
                      <Link className="text-link" href="/onboarding#documents">
                        refresh
                      </Link>{" "}
                      to check.
                    </p>
                  )}
                </div>
              )}

              {s.key === "submit" && (
                <div className="onboard-body">
                  {canSubmit ? (
                    <>
                      <p className="muted">
                        Our team will check your documents and confirm your
                        application, usually within one or two working days.
                        Your bed stays held while we review. You will get a
                        notice as soon as there is a decision.
                      </p>
                      <ActionForm
                        action="application.submit"
                        id={active.id}
                        next="/portal"
                      >
                        <button className="button">
                          Submit my application <Send size={15} />
                        </button>
                      </ActionForm>
                    </>
                  ) : (
                    <p className="muted">
                      Before you can submit: {missing.join("; ")}.
                    </p>
                  )}
                </div>
              )}
            </li>
          ))}
        </ol>
      </main>
    </div>
  );
}
