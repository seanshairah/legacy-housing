import { BedSingle, Check, Clock, Mail } from "lucide-react";
import { Badge, Brand } from "./ui";
import { HoldTimer } from "./hold-timer";
import { LiveRefresh } from "./live-refresh";
import { REQUIRED_DOCUMENTS } from "../domain/inventory";
import { friendlyError } from "../lib/friendly-error";

type Doc = {
  kind: string;
  state: string;
  filename: string;
  reason: string | null;
  version: number;
};
const TITLE: Record<string, string> = {
  IDENTITY: "National ID or passport",
  REGISTRATION: "Student registration letter",
  RESIDENCE: "Proof of residence",
  SPONSOR: "Sponsorship letter",
  MEDICAL: "Medical declaration",
};
const STATE: Record<string, [string, string]> = {
  QUARANTINED: ["Scanning…", "amber"],
  CLEAN: ["Received", "green"],
  APPROVED: ["Approved", "green"],
  REJECTED: ["Needs a new upload", "red"],
  INFECTED: ["Failed the virus scan", "red"],
};
const HEADLINE: Record<string, string> = {
  SUBMITTED: "We have your application.",
  IN_REVIEW: "We’re reviewing your application.",
  DOCUMENTS_PENDING: "We need a little more from you.",
};
// The temporary portal a student sees between submitting and being confirmed.
// It shows only what matters while they wait; the full portal opens once the
// application is confirmed.
export function AwaitingPortal({
  user,
  application,
  bed,
  documents,
  notices,
  error,
}: {
  user: { name: string; email: string; residentType: string };
  application: {
    id: string;
    status: string;
    message: string | null;
    propertyId: string;
    submittedAt: Date;
  };
  bed?: { name: string; holdEnds?: Date; from: Date; to: Date };
  documents: Doc[];
  notices: { id: string; title: string; body: string; createdAt: Date }[];
  error?: string;
}) {
  const first = user.name.split(" ")[0];
  const latest = (k: string) => documents.find((d) => d.kind === k);
  const needsAction = application.status === "DOCUMENTS_PENDING";
  const rows = [
    ...REQUIRED_DOCUMENTS(user.residentType),
    ...["SPONSOR", "MEDICAL"].filter((k) => latest(k)),
  ];
  const steps = [
    ["Application submitted", true],
    [
      application.status === "IN_REVIEW"
        ? "Under review"
        : "Waiting for review",
      false,
    ],
    ["Confirmed", false],
    ["Pay your deposit", false],
    ["Sign your lease", false],
  ] as const;
  return (
    <div className="onboard">
      <header className="onboard-top">
        <Brand sub="Student portal" />
        <form action="/api/actions" method="post">
          <input type="hidden" name="action" value="sessions.revoke" />
          <button className="text-link">Sign out</button>
        </form>
      </header>
      <LiveRefresh />
      <main id="main" className="onboard-main">
        <section className="await-hero" aria-labelledby="await-title">
          <span className={`pill-label${needsAction ? " amber" : ""}`}>
            <Clock size={13} aria-hidden />{" "}
            {needsAction ? "Action needed" : "Awaiting confirmation"}
          </span>
          <h1 id="await-title">
            {HEADLINE[application.status] || "We have your application."}
            <span className="accent-serif"> Thanks, {first}.</span>
          </h1>
          <p>
            {needsAction
              ? "Our team asked for something before they can confirm your application. Details are below."
              : "Our team is checking your details and documents. This usually takes one or two working days. You will get an email and a notice here the moment you are confirmed, and this page updates by itself."}
          </p>
          {needsAction && application.message && (
            <p className="notice error" role="status">
              {application.message}
            </p>
          )}
          {error && (
            <p role="alert" className="notice error">
              {friendlyError(error)}
            </p>
          )}
          <ol className="await-steps" aria-label="Where you are">
            {steps.map(([label, done], i) => (
              <li
                key={label}
                className={done ? "done" : i === 1 ? "current" : ""}
                aria-current={i === 1 ? "step" : undefined}
              >
                <span className="await-dot" aria-hidden>
                  {done ? <Check size={13} /> : i + 1}
                </span>
                {label}
              </li>
            ))}
          </ol>
        </section>

        <div className="await-grid">
          {bed && (
            <section className="panel">
              <div className="panel-head">
                <h2>Your bed</h2>
                {bed.holdEnds && (
                  <Badge tone="amber">
                    Held · <HoldTimer expiresAt={bed.holdEnds.toISOString()} />
                  </Badge>
                )}
              </div>
              <div className="onboard-bed">
                <span className="update-icon">
                  <BedSingle size={16} />
                </span>
                <div>
                  <strong>{bed.name}</strong>
                  <p className="small muted">
                    {bed.from.toISOString().slice(0, 10)} to{" "}
                    {bed.to.toISOString().slice(0, 10)}
                  </p>
                </div>
              </div>
              <p className="small muted">
                We hold this bed while we review your application.
              </p>
            </section>
          )}

          <section className="panel">
            <div className="panel-head">
              <h2>Your documents</h2>
            </div>
            <div className="doc-checklist">
              {rows.map((kind) => {
                const doc = latest(kind);
                const [label, tone] = doc
                  ? STATE[doc.state] || [doc.state, ""]
                  : ["Missing", "red"];
                const again =
                  !doc || ["REJECTED", "INFECTED"].includes(doc.state);
                return (
                  <div key={kind} className="doc-item">
                    <div className="doc-item-head">
                      <span>
                        <strong>{TITLE[kind]}</strong>
                        {doc && <small>{doc.filename}</small>}
                      </span>
                      <Badge tone={tone}>{label}</Badge>
                    </div>
                    {doc?.reason && doc.state === "REJECTED" && (
                      <p className="small notice error">{doc.reason}</p>
                    )}
                    {again && (
                      <form
                        action="/api/actions"
                        method="post"
                        encType="multipart/form-data"
                        className="doc-upload"
                      >
                        <input type="hidden" name="action" value="upload" />
                        <input type="hidden" name="next" value="/portal" />
                        <input
                          type="hidden"
                          name="propertyId"
                          value={application.propertyId}
                        />
                        <input
                          type="hidden"
                          name="applicationId"
                          value={application.id}
                        />
                        <input type="hidden" name="kind" value={kind} />
                        <label>
                          <span className="sr-only">{TITLE[kind]} file</span>
                          <input
                            type="file"
                            name="file"
                            accept=".pdf,.png,.jpg,.jpeg"
                            required
                          />
                        </label>
                        <button className="button secondary small-button">
                          Upload a new file
                        </button>
                      </form>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          <section className="panel">
            <div className="panel-head">
              <h2>What happens next</h2>
            </div>
            <ol className="await-next">
              <li>
                <strong>We confirm your application.</strong> You get an email
                and a notice here.
              </li>
              <li>
                <strong>You unlock your full portal.</strong> You verify your
                email, then pay your deposit by EcoCash, OneMoney, card or bank
                transfer.
              </li>
              <li>
                <strong>You sign your lease</strong> online or upload a signed
                paper copy, and collect your key on move-in day.
              </li>
            </ol>
            <p className="small muted">
              <Mail size={13} aria-hidden /> We will write to {user.email}.
            </p>
          </section>

          {!!notices.length && (
            <section className="panel">
              <div className="panel-head">
                <h2>Notices</h2>
              </div>
              <ul className="await-notices">
                {notices.map((n) => (
                  <li key={n.id}>
                    <strong>{n.title}</strong>
                    <p className="small muted">{n.body}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </main>
    </div>
  );
}
