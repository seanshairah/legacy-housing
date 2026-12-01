import { APPLICATION_POLICY } from "../../domain/policies";
import { PublicNav, PublicFooter } from "../../components/ui";
export const metadata = { title: "Privacy and policies" };
const SECTIONS: { id: string; title: string; body: string[] }[] = [
  {
    id: "application",
    title: "Application policy",
    body: [APPLICATION_POLICY],
  },
  {
    id: "documents",
    title: "Private documents",
    body: [
      "Identity and supporting files are encrypted and remain quarantined until scanning succeeds. Authorised reviewers access documents by property and job role. Medical declarations are restricted separately. Only upload information requested for your application.",
    ],
  },
  {
    id: "security",
    title: "Account security",
    body: [
      "Verify your email and mobile number, choose a unique password, and consider enabling an authenticator or SMS sign-in codes. Staff accounts require an authenticator. You can sign out of every session from your portal.",
    ],
  },
  {
    id: "consent",
    title: "Application consent",
    body: [
      "By selecting the application policy checkbox you consent to processing the submitted details for this application under policy version application-policy-v1. Separate optional marketing and medical consent must not be assumed.",
    ],
  },
  {
    id: "status",
    title: "Launch status",
    body: [
      "The Fund’s approved privacy notice, legal entity and contact, lawful bases, retention periods, data access request route, operative lease terms and Zimbabwe legal review must be supplied before real personal data is processed. This text is an application disclosure, not a legal compliance certification.",
    ],
  },
];
export default function Privacy() {
  return (
    <>
      <PublicNav current="/privacy" />
      <main id="main">
        <div className="page-hero">
          <span className="pill-label">Policies · application policy v1</span>
          <h1>
            Your information,{" "}
            <span className="accent-serif">treated with care.</span>
          </h1>
          <p>
            What we collect, why we need it, and how documents and medical
            declarations are protected.
          </p>
        </div>
        <div className="doc-layout">
          <nav className="doc-toc" aria-label="On this page">
            {SECTIONS.map((s, i) => (
              <a key={s.id} href={`#${s.id}`}>
                <span>{String(i + 1).padStart(2, "0")}</span>
                {s.title}
              </a>
            ))}
          </nav>
          <div className="doc-sections">
            {SECTIONS.map((s, i) => (
              <section key={s.id} id={s.id} className="doc-section">
                <span className="num">{String(i + 1).padStart(2, "0")}</span>
                <h2>{s.title}</h2>
                {s.body.map((p) => (
                  <p key={p.slice(0, 24)}>{p}</p>
                ))}
              </section>
            ))}
          </div>
        </div>
      </main>
      <PublicFooter />
    </>
  );
}
