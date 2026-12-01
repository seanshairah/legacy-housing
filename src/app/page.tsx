import Link from "next/link";
import {
  ArrowRight,
  BedSingle,
  FileText,
  GraduationCap,
  Heart,
  House,
  KeyRound,
  Leaf,
  PenLine,
  Play,
  Plus,
  ShieldCheck,
  Smartphone,
  Wallet,
} from "lucide-react";
import { db } from "../lib/db";
import { money } from "../domain/finance";
import { bedStatus, type BedStatus } from "../domain/occupancy";
import { HomeMotion } from "../components/home-motion";
import "./home.css";
export const dynamic = "force-dynamic";

const CATEGORIES = [
  [
    "SINGLE",
    "Single",
    "Your own room, a desk and a window onto the courtyard.",
  ],
  [
    "SHARED",
    "Shared",
    "Share with one other student — each bed booked and billed on its own.",
  ],
  ["PREMIUM", "Premium", "More room, a double bed and your own bathroom."],
  [
    "ACCESSIBLE",
    "Accessible",
    "Ground floor and step-free, with wide doors and grab rails.",
  ],
] as const;
const STEPS = [
  {
    short: "Choose",
    title: "Choose your bed",
    body: "Look floor by floor and pick the bed that feels right. Shared rooms are booked one bed at a time.",
    icon: BedSingle,
    tone: "sage",
    phone: "Pick a bed",
    rows: [
      ["Bed A", "Taken", "—", "muted"],
      ["Bed B", "Free for your dates", "Reserve", "sage"],
    ],
    cta: "Reserve Bed B",
  },
  {
    short: "Apply",
    title: "Apply & upload",
    body: "One short form, then your ID and CUT registration letter. Every file is scanned, encrypted and kept private.",
    icon: FileText,
    tone: "terracotta",
    phone: "Your documents",
    rows: [
      ["National ID", "national-id.pdf", "Approved", "sage"],
      ["CUT registration letter", "cut-letter.pdf", "Checking", "terracotta"],
      ["Emergency contact", "Added", "Done", "sage"],
    ],
    cta: "Send application",
  },
  {
    short: "Pay",
    title: "Pay your deposit",
    body: "Approve on your phone with EcoCash or OneMoney, or pay by card. Your receipt arrives straight away.",
    icon: Wallet,
    tone: "lilac",
    phone: "Pay deposit",
    rows: [
      ["EcoCash", "Approve on your phone", "Selected", "sage"],
      ["Deposit", "Secures your bed", "Due", "ink"],
      ["Bed held", "Until payment", "On hold", "terracotta"],
    ],
    cta: "Send prompt to my phone",
  },
  {
    short: "Sign",
    title: "Sign your lease",
    body: "Read it in the portal and sign online — or download it, sign on paper and upload a scan.",
    icon: PenLine,
    tone: "sand",
    phone: "Your lease",
    rows: [
      ["Lease agreement", "Your dates and room", "Ready", "terracotta"],
      ["Your copy", "PDF after signing", "—", "muted"],
    ],
    cta: "Sign lease",
  },
  {
    short: "Move in",
    title: "Move in",
    body: "Collect your key at check-in. Rent, repairs and notices all live in your portal from day one.",
    icon: KeyRound,
    tone: "sage",
    phone: "Welcome home",
    rows: [
      ["Check-in", "Confirmed by staff", "Booked", "sage"],
      ["Something broken?", "Report it in the portal", "—", "muted"],
      ["Notices", "Email, SMS and WhatsApp", "On", "sage"],
    ],
    cta: "Open my portal",
  },
];
const FAQS = (holdText: string) => [
  [
    "How long is a bed held for?",
    `When you reserve, the bed is held for ${holdText} while you complete your application and pay the deposit. If the hold ends first, the bed is released and you can reserve again if it is still free.`,
  ],
  [
    "What documents do I need?",
    "Your national ID or passport, your Chinhoyi University of Technology registration letter, proof of residence where it applies, and an emergency contact. A sponsorship letter or medical declaration is optional.",
  ],
  [
    "How do parents or sponsors pay?",
    "Through Paynow with EcoCash, OneMoney or a Visa/Mastercard card — from anywhere. Bank transfers work too: upload the proof of payment and our finance team will confirm it.",
  ],
  [
    "What if every bed is taken?",
    "Join the waiting list for your dates. If a bed frees up you’ll get an offer in your portal and by message. The place is yours once you accept it.",
  ],
  [
    "Can I sign the lease on paper?",
    "Yes. Sign online in the portal, or download the agreement, sign it and upload a clear scan of every page.",
  ],
];
const STATEMENT =
  "We built Legacy Heights so the paperwork disappears. Choose a bed, upload your documents, pay with EcoCash and sign your lease before you arrive in Chinhoyi. What’s left is *the *living *— *and *your *studies.";

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const q = await searchParams;
  const today = new Date(new Date().toISOString().slice(0, 10)),
    tomorrow = new Date(today.getTime() + 86400000),
    now = new Date();
  const properties = await db.property.findMany({
    where: { published: true },
    orderBy: { createdAt: "asc" },
    include: {
      buildings: {
        orderBy: { name: "asc" },
        include: {
          floors: {
            orderBy: { level: "asc" },
            include: {
              rooms: {
                orderBy: { name: "asc" },
                include: {
                  beds: {
                    orderBy: { label: "asc" },
                    include: {
                      reservations: {
                        where: {
                          state: {
                            in: ["HOLD", "CONFIRMED", "ACTIVE", "BLOCKED"],
                          },
                          endAt: { gt: today },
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
  const property = properties[0];
  const floors = (property?.buildings[0]?.floors || []).map((f) => {
    const statuses = f.rooms.flatMap((r) =>
      r.beds.map((b) => bedStatus(b, today, tomorrow, now)),
    );
    return {
      name: f.name,
      statuses,
      free: statuses.filter((s) => s === "AVAILABLE").length,
    };
  });
  const allRooms = properties.flatMap((p) =>
    p.buildings.flatMap((b) => b.floors.flatMap((f) => f.rooms)),
  );
  const categories = CATEGORIES.map(([key, name, desc]) => {
    const rooms = allRooms.filter((r) =>
      key === "ACCESSIBLE" ? r.accessible : r.category === key,
    );
    const free = rooms
      .flatMap((r) => r.beds)
      .filter((b) => bedStatus(b, today, tomorrow, now) === "AVAILABLE").length;
    const from = rooms.length
      ? rooms.reduce(
          (m, r) => (r.monthlyMinor < m ? r.monthlyMinor : m),
          rooms[0].monthlyMinor,
        )
      : null;
    return { key, name, desc, free, from, count: rooms.length };
  }).filter((c) => c.count > 0);
  const totalFree = floors.reduce((n, f) => n + f.free, 0);
  const totalBeds = floors.reduce((n, f) => n + f.statuses.length, 0);
  const heroBeds: BedStatus[] = floors.flatMap((f) => f.statuses).slice(0, 16);
  const currency = property?.currency || "USD";
  const holdMinutes = property?.holdMinutes ?? 15;
  const holdText =
    holdMinutes >= 120
      ? `${Math.round(holdMinutes / 60)} hours`
      : `${holdMinutes} minutes`;
  const words = STATEMENT.split(" ");
  const fmt = (m: bigint | null) =>
    m === null ? "—" : money(m, currency).replace(/\.00$/, "");

  return (
    <div className="home">
      <HomeMotion />
      <div className="h-progress" data-progress aria-hidden />
      <header className="h-nav" data-nav>
        <div className="h-nav-inner">
          <Link href="/" className="h-brand" aria-label="Legacy Heights home">
            <span className="h-brand-mark">
              <House size={15} />
            </span>
            <span>Legacy Heights</span>
          </Link>
          <nav aria-label="Main">
            <a href="#home">Our home</a>
            <a href="#building">Rooms</a>
            <a href="#journey">Moving in</a>
            <a href="#faq">Questions</a>
          </nav>
          <Link href="/auth" className="h-nav-link">
            Student portal
          </Link>
          <Link href="/rooms" className="h-btn h-btn-dark h-btn-sm">
            Find a room <ArrowRight size={15} />
          </Link>
        </div>
      </header>

      <main id="main">
        {(q.success || q.error) && (
          <p
            className={`h-flash${q.error ? " error" : ""}`}
            role={q.error ? "alert" : "status"}
          >
            {q.error
              ? q.error.replaceAll("_", " ").toLowerCase()
              : "Thank you — your message has been sent to the property team."}
          </p>
        )}

        {/* 01 Hero */}
        <section className="h-hero">
          <div className="h-orb a" aria-hidden />
          <div className="h-orb b" aria-hidden />
          <div className="h-hero-grid">
            <div className="h-hero-copy">
              <span className="h-pill" data-fade>
                <span className="h-pulse" />
                Applications open · {totalFree} of {totalBeds} beds free
              </span>
              <h1>
                <span className="h-line">
                  <span data-rise>Space to live.</span>
                </span>
                <span className="h-line">
                  <span data-rise>
                    Room to <em>grow.</em>
                  </span>
                </span>
              </h1>
              <p className="h-lead" data-fade>
                A warm, safe home in Chinhoyi for students of Chinhoyi
                University of Technology. Choose your bed, settle your deposit
                and sign your lease — all before you unpack.
              </p>
              <div className="h-actions" data-fade>
                <Link href="/rooms" className="h-btn h-btn-dark" data-magnetic>
                  See available rooms <ArrowRight size={17} />
                </Link>
                <a href="#journey" className="h-btn h-btn-light" data-magnetic>
                  <Play size={15} className="h-terracotta" />
                  How moving in works
                </a>
              </div>
              <ul className="h-trust" data-fade>
                <li>
                  <GraduationCap size={16} />
                  Made for CUT students
                </li>
                <li>
                  <ShieldCheck size={16} />
                  Secure, gated home
                </li>
                <li>
                  <Smartphone size={16} />
                  Pay with EcoCash
                </li>
              </ul>
            </div>
            <div className="h-hero-art">
              <div className="h-arch" data-arch>
                <img
                  src="/images/courtyard.png"
                  alt="The Legacy Heights courtyard, with four floors of rooms around a garden"
                />
              </div>
              <div className="h-float h-float-beds" data-float="0">
                <div className="h-float-head">
                  <span>
                    <span className="h-pulse" /> Free beds
                  </span>
                  <span className="h-muted">Today</span>
                </div>
                <div className="h-bedgrid" aria-hidden>
                  {heroBeds.map((s, i) => (
                    <span key={i} className={`b-${s.toLowerCase()}`} />
                  ))}
                </div>
                <span className="h-float-note">
                  <b>{totalFree}</b> beds still free
                </span>
              </div>
              <div className="h-float h-float-hold" data-float="1">
                <span className="h-key">
                  <KeyRound size={17} />
                </span>
                <span>
                  <span className="h-muted">Your bed is held for</span>
                  <strong>{holdText}</strong>
                </span>
              </div>
              <span className="h-float h-chip-sage" data-float="2">
                <Heart size={14} /> Courtyard garden
              </span>
            </div>
          </div>
        </section>

        {/* 02 Courtyard */}
        <section id="home" className="h-expand" data-scrub="expand">
          <div className="h-sticky">
            <div className="h-expand-img">
              <img src="/images/courtyard.png" alt="" />
              <span className="h-expand-shade" />
            </div>
            <span className="h-expand-label" aria-hidden>
              come inside
            </span>
            <div className="h-expand-text">
              <h2>
                {floors.length || 4} floors,
                <br />
                <em>one garden.</em>
              </h2>
              <p>
                Bright rooms on every floor look over a shared courtyard —
                lawns, shady umbrellas and long wooden tables for study sessions
                and Sunday lunches.
              </p>
            </div>
          </div>
        </section>

        {/* 03 Statement */}
        <section className="h-statement" data-scrub="words">
          <div className="h-wrap">
            <span className="h-kicker">Why students choose us</span>
            <p>
              {words.map((w, i) => (
                <span
                  key={i}
                  data-word
                  className={w.startsWith("*") ? "em" : undefined}
                >
                  {w.replace("*", "")}{" "}
                </span>
              ))}
            </p>
          </div>
        </section>
        <div className="h-marquee" aria-hidden>
          <div className="h-marquee-track">
            {[0, 1].map((k) =>
              [
                ["Single", ""],
                ["Shared", "em"],
                ["Premium", ""],
                ["Accessible", "em"],
                ["Close to CUT", "accent"],
                ["Courtyard garden", "em"],
              ].map(([t, c]) => (
                <span key={`${k}-${t}`}>
                  <span className={c}>{t}</span>
                  <Leaf size={36} />
                </span>
              )),
            )}
          </div>
        </div>

        {/* 04 Building */}
        <section id="building" className="h-building" data-scrub="stack">
          <div className="h-sticky h-two">
            <div className="h-building-copy">
              <span className="h-kicker on-dark">Every bed, live</span>
              <h2>
                Book your bed,
                <br />
                <em>not the whole room.</em>
              </h2>
              <p>
                In shared rooms each bed is booked on its own, so you only pay
                for your space. The floor plan updates the moment someone books.
              </p>
              <ul className="h-floor-list">
                {[...floors].reverse().map((f, i) => (
                  <li key={f.name} data-floor-row={floors.length - 1 - i}>
                    <span>{f.name}</span>
                    <span>
                      {f.free} {f.free === 1 ? "bed" : "beds"} free
                    </span>
                  </li>
                ))}
              </ul>
              <Link href="/rooms" className="h-btn h-btn-linen">
                Open the floor plan <ArrowRight size={16} />
              </Link>
            </div>
            <div className="h-stack-wrap" aria-hidden>
              <div className="h-stack">
                {floors.map((f, i) => (
                  <div
                    key={f.name}
                    className="h-plate"
                    style={{ ["--i" as string]: i }}
                  >
                    {f.statuses.slice(0, 16).map((s, j) => (
                      <span key={j} className={`b-${s.toLowerCase()}`} />
                    ))}
                  </div>
                ))}
              </div>
              <div className="h-stack-legend">
                <span>
                  <i className="b-available" />
                  Free
                </span>
                <span>
                  <i className="b-held" />
                  On hold
                </span>
                <span>
                  <i className="b-occupied" />
                  Taken
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* 05 Journey */}
        <section id="journey" className="h-journey" data-scrub="steps">
          <div className="h-sticky h-two">
            <div className="h-journey-copy">
              <span className="h-kicker">From first look to your own key</span>
              <ol className="h-steps">
                {STEPS.map((s, i) => (
                  <li key={s.title} data-step={i}>
                    <span className={`h-step-icon ${s.tone}`}>
                      <s.icon size={22} />
                    </span>
                    <h3>{s.title}</h3>
                    <p>{s.body}</p>
                  </li>
                ))}
              </ol>
              <div className="h-stepbars" aria-hidden>
                {STEPS.map((s, i) => (
                  <span key={s.short} data-stepbar={i}>
                    <i />
                    {s.short}
                  </span>
                ))}
              </div>
            </div>
            <div className="h-phone-wrap" aria-hidden>
              <div className="h-phone">
                <div className="h-phone-top">
                  <span>9:41</span>
                  <span className="h-notch" />
                  <span>●●●</span>
                </div>
                <div className="h-phone-screens">
                  {STEPS.map((s, i) => (
                    <div key={s.title} className="h-screen" data-screen={i}>
                      <div className="h-screen-head">
                        <span>Step {i + 1} of 5</span>
                        <strong>{s.phone}</strong>
                      </div>
                      {s.rows.map(([t, b, v, tone]) => (
                        <div key={t} className="h-row">
                          <span>
                            <span className="t">{t}</span>
                            <span className="b">{b}</span>
                          </span>
                          <span className={`v ${tone}`}>{v}</span>
                        </div>
                      ))}
                      <div className="h-phone-cta">{s.cta}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 06 Rooms */}
        <section className="h-rooms" data-scrub="hscroll">
          <div className="h-sticky h-rooms-inner">
            <div className="h-rooms-head">
              <div>
                <span className="h-kicker">
                  {categories.length === 4
                    ? "Four ways to stay"
                    : "Ways to stay"}
                </span>
                <h2>
                  Find your <em>kind of space.</em>
                </h2>
              </div>
              <span className="h-muted">Prices per bed, per month</span>
            </div>
            <div className="h-track" data-track>
              {categories.map((c) => (
                <Link
                  key={c.key}
                  href={`/rooms?category=${c.key}`}
                  className="h-room"
                >
                  <div className="h-room-photo">
                    <img src="/images/courtyard.png" alt="" />
                    <span className="h-room-avail">
                      <span className="h-pulse" />
                      {c.free} {c.free === 1 ? "bed" : "beds"} free
                    </span>
                  </div>
                  <div className="h-room-body">
                    <div>
                      <h3>{c.name}</h3>
                      <p>{c.desc}</p>
                    </div>
                    <div className="h-price">
                      <strong>{fmt(c.from)}</strong>
                      <span>from, a month</span>
                    </div>
                  </div>
                </Link>
              ))}
              <div className="h-room h-room-end">
                <span className="h-end-title">Not sure yet?</span>
                <div>
                  <p>
                    Walk through every floor and see which beds are free on the
                    live floor plan.
                  </p>
                  <Link href="/rooms" className="h-btn h-btn-linen">
                    Open floor plans <ArrowRight size={16} />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 07 Questions */}
        <section id="faq" className="h-faq">
          <div className="h-faq-intro" data-reveal>
            <span className="h-kicker">Good to know</span>
            <h2>
              Questions from <em>students & parents.</em>
            </h2>
            <p>
              Can’t find what you need? Send us a message and the property team
              will reply.
            </p>
            <form
              action="/api/actions"
              method="post"
              className="h-enquiry"
              id="contact"
            >
              <input name="action" value="enquiry" type="hidden" />
              <input name="next" value="/" type="hidden" />
              <label>
                Your name
                <input
                  name="name"
                  required
                  maxLength={120}
                  autoComplete="name"
                />
              </label>
              <label>
                Email
                <input
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                />
              </label>
              <label>
                How can we help?
                <textarea
                  name="message"
                  required
                  minLength={10}
                  maxLength={2000}
                />
              </label>
              <button className="h-btn h-btn-dark">
                Send message <ArrowRight size={16} />
              </button>
            </form>
          </div>
          <div className="h-faq-list">
            {FAQS(holdText).map(([question, answer], i) => (
              <details key={question} open={i === 0} data-reveal>
                <summary>
                  {question}
                  <span className="h-faq-icon">
                    <Plus size={16} />
                  </span>
                </summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </section>

        {/* 08 Welcome */}
        <section className="h-cta-wrap">
          <div className="h-cta">
            <div className="h-cta-copy">
              <h2 data-reveal>
                Your room
                <br />
                is <em>waiting.</em>
              </h2>
              <p data-reveal>
                Reserve a bed for the coming semester. We hold it for {holdText}{" "}
                while you complete your application.
              </p>
              <div className="h-actions" data-reveal>
                <Link href="/rooms" className="h-btn h-btn-linen" data-magnetic>
                  Reserve a bed <ArrowRight size={17} />
                </Link>
                <Link href="/auth" className="h-btn h-btn-ghost" data-magnetic>
                  I already live here
                </Link>
              </div>
            </div>
            <div className="h-cta-art">
              <div className="h-arch">
                <img src="/images/courtyard.png" alt="" />
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="h-footer">
        <div className="h-footer-top">
          <div>
            <strong>Legacy Heights Student Accommodation</strong>
            <span>
              Chinhoyi, Zimbabwe · a home for Chinhoyi University of Technology
              students.
            </span>
          </div>
          <nav aria-label="Footer">
            <div>
              <span className="h-kicker on-dark">Stay</span>
              <Link href="/rooms">Floor plans</Link>
              <Link href="/rooms">Apply online</Link>
            </div>
            <div>
              <span className="h-kicker on-dark">Students</span>
              <Link href="/auth">Student portal</Link>
              <Link href="/portal#account">Pay rent</Link>
              <Link href="/portal#support">Report an issue</Link>
            </div>
            <div>
              <span className="h-kicker on-dark">About</span>
              <Link href="/privacy">Privacy</Link>
              <Link href="/auth">Staff sign-in</Link>
            </div>
          </nav>
        </div>
        <div className="h-wordmark" aria-hidden>
          Legacy <em>Heights</em>
        </div>
      </footer>
    </div>
  );
}
