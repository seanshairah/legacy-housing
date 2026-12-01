import Link from "next/link";
import { cookies } from "next/headers";
import {
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  BatteryFull,
  BedSingle,
  FileSignature,
  FileText,
  GraduationCap,
  House,
  IdCard,
  KeyRound,
  Megaphone,
  ShieldCheck,
  Signal,
  Smartphone,
  Timer,
  Wallet,
  Wrench,
} from "lucide-react";
import { db } from "../lib/db";
import { money } from "../domain/finance";
import { bedStatus, type BedStatus } from "../domain/occupancy";
import { HomeMotion } from "../components/home-motion";
import { HomeNav } from "../components/home-nav";
import "./home.css";
export const dynamic = "force-dynamic";

type Dot = "a" | "h" | "r";
const dot = (s: BedStatus): Dot =>
  s === "AVAILABLE" ? "a" : s === "HELD" ? "h" : "r";
const WORDS = [
  "Zero",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
];
const CATEGORIES = [
  [
    "SINGLE",
    "Single",
    "Your own room, a desk and a window onto the courtyard.",
  ],
  [
    "SHARED",
    "Shared",
    "Two students, two desks — each bed booked and billed on its own.",
  ],
  ["PREMIUM", "Premium", "More space, a double bed and your own bathroom."],
  [
    "ACCESSIBLE",
    "Accessible",
    "Ground floor, step-free, wide doors and grab rails.",
  ],
] as const;
const CROPS = ["50% 20%", "20% 50%", "80% 60%", "50% 90%"];
// Illustrative journey shown on the phone. Rows are samples, not live records.
const STEPS: {
  n: string;
  title: string;
  body: string;
  short: string;
  phone: string;
  rows: [typeof IdCard, string, string, string, string, string][];
  cta: string;
}[] = [
  {
    n: "01",
    title: "Pick your bed",
    body: "Browse floor by floor and see which beds are free for your dates, live.",
    short: "Choose",
    phone: "Room 102",
    rows: [
      [BedSingle, "Bed A", "Taken", "—", "#F1F0EA", "#5f6661"],
      [BedSingle, "Bed B", "Free for your dates", "$720", "#E1F1E3", "#2F6A2A"],
    ],
    cta: "Reserve Bed B",
  },
  {
    n: "02",
    title: "Apply & upload",
    body: "One short form, then your ID and registration letter. Every file is encrypted and virus-scanned.",
    short: "Bed",
    phone: "Your documents",
    rows: [
      [
        IdCard,
        "National ID",
        "national-id.pdf",
        "Approved",
        "#E1F1E3",
        "#2F6A2A",
      ],
      [
        GraduationCap,
        "Registration letter",
        "cut-letter.pdf",
        "Scanning",
        "#F4E1D3",
        "#8A4524",
      ],
      [
        House,
        "Proof of residence",
        "utility.pdf",
        "Approved",
        "#E1F1E3",
        "#2F6A2A",
      ],
    ],
    cta: "Submit application",
  },
  {
    n: "03",
    title: "Pay the deposit",
    body: "Approve on your phone with EcoCash or OneMoney, or pay by card. Your receipt lands instantly.",
    short: "Pay",
    phone: "Pay deposit",
    rows: [
      [Smartphone, "EcoCash", "077 300 1122", "Selected", "#E1F1E3", "#2F6A2A"],
      [Wallet, "Deposit", "INV-0042", "$150.00", "#F1F0EA", "#0A0F0C"],
      [Timer, "Bed held", "Released if unpaid", "@clock", "#F4E1D3", "#8A4524"],
    ],
    cta: "Send prompt to phone",
  },
  {
    n: "04",
    title: "Sign your lease",
    body: "Read it, sign with your authenticator, download your copy. Prefer paper? Upload a signed scan.",
    short: "Sign",
    phone: "Your lease",
    rows: [
      [
        FileText,
        "Lease agreement v3",
        "12 Jan – 12 May",
        "Ready",
        "#F4E1D3",
        "#8A4524",
      ],
      [
        ShieldCheck,
        "Authenticator",
        "Six-digit code",
        "On",
        "#E1F1E3",
        "#2F6A2A",
      ],
    ],
    cta: "Sign lease",
  },
  {
    n: "05",
    title: "Move in",
    body: "Collect your key at check-in. Rent, requests and notices all live in your portal from day one.",
    short: "Move",
    phone: "Welcome home",
    rows: [
      [
        KeyRound,
        "Check-in",
        "12 Jan · 08:00–17:00",
        "Booked",
        "#E1F1E3",
        "#2F6A2A",
      ],
      [
        Wrench,
        "Requests",
        "Report anything, track it",
        "—",
        "#F1F0EA",
        "#5f6661",
      ],
      [Megaphone, "Notices", "By SMS and WhatsApp", "On", "#E1F1E3", "#2F6A2A"],
    ],
    cta: "Open my portal",
  },
];
const GLOWS = [
  "rgba(76,160,90,0.45)",
  "rgba(110,140,200,0.35)",
  "rgba(212,140,92,0.45)",
  "rgba(170,140,220,0.35)",
  "rgba(155,227,168,0.5)",
];
const STATEMENT =
  "We built Legacy Heights so the admin disappears. Choose a bed, upload your documents, pay with Paynow and sign your lease — before you arrive. What’s left is *the* *living.*";
const MARQUEE: [string, "solid" | "outline" | "serif"][] = [
  ["Single", "solid"],
  ["Shared", "outline"],
  ["Premium", "serif"],
  ["Accessible", "outline"],
  ["Your bed", "serif"],
];

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const q = await searchParams;
  // The intro plays once per half hour so returning visitors go straight in.
  const seen = !!(await cookies()).get("lh_intro");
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
  const building = property?.buildings[0];
  const floors = (building?.floors || []).slice(0, 6).map((f, i) => {
    const rooms = f.rooms
      .slice(0, 8)
      .map((r) =>
        r.beds.slice(0, 2).map((b) => dot(bedStatus(b, today, tomorrow, now))),
      );
    const all = f.rooms.flatMap((r) =>
      r.beds.map((b) => bedStatus(b, today, tomorrow, now)),
    );
    return {
      i,
      code: `L${f.level}`,
      name: f.name,
      rooms,
      free: all.filter((s) => s === "AVAILABLE").length,
    };
  });
  const allRooms = properties.flatMap((p) =>
    p.buildings.flatMap((b) => b.floors.flatMap((f) => f.rooms)),
  );
  const allBeds = allRooms.flatMap((r) => r.beds);
  const totalBeds = allBeds.length;
  const totalFree = allBeds.filter(
    (b) => bedStatus(b, today, tomorrow, now) === "AVAILABLE",
  ).length;
  const heroBeds: Dot[] = (building?.floors || [])
    .flatMap((f) => f.rooms.flatMap((r) => r.beds))
    .slice(0, 24)
    .map((b) => dot(bedStatus(b, today, tomorrow, now)));
  const currency = property?.currency || "USD";
  const categories = CATEGORIES.map(([key, name, desc], i) => {
    const rooms = allRooms.filter((r) =>
      key === "ACCESSIBLE" ? r.accessible : r.category === key,
    );
    const prices = rooms.map((r) => r.monthlyMinor);
    const from = prices.length
      ? prices.reduce((m, p) => (p < m ? p : m), prices[0])
      : null;
    const varied = prices.some((p) => p !== from);
    const free = rooms
      .flatMap((r) => r.beds)
      .filter((b) => bedStatus(b, today, tomorrow, now) === "AVAILABLE").length;
    return {
      key,
      name,
      desc,
      free,
      from,
      varied,
      rooms: rooms.length,
      crop: CROPS[i],
    };
  }).filter((c) => c.rooms > 0);
  const holdMinutes = property?.holdMinutes ?? 30;
  const hold =
    holdMinutes >= 120
      ? { value: Math.round(holdMinutes / 60), unit: "hr bed hold" }
      : { value: holdMinutes, unit: "min bed hold" };
  const clockStart = Math.min(holdMinutes, 30) * 60 - 19;
  const fmt = (m: bigint | null) =>
    m === null ? "—" : money(m, currency).replace(/\.00$/, "");
  const floorCount = floors.length || 4;
  const statement = STATEMENT.split(" ").map((t) => ({
    t: t.replaceAll("*", ""),
    em: t.startsWith("*"),
  }));
  const clock = `${String(Math.floor(clockStart / 60)).padStart(2, "0")}:${String(clockStart % 60).padStart(2, "0")}`;

  return (
    <div
      className={`home${seen ? " no-intro" : ""}`}
      data-clock-start={clockStart}
    >
      <HomeMotion />

      {/* Intro loader */}
      <div className="h-intro" data-intro aria-hidden>
        <div className="h-intro-inner">
          <div className="h-intro-word">
            {"Legacy Heights".split("").map((l, i) => (
              <span key={i} style={{ ["--i" as string]: i }}>
                {l}
              </span>
            ))}
          </div>
          <div className="h-intro-meta">
            <span>CHINHOYI</span>
            <span data-intro-count>000</span>
          </div>
          <div className="h-intro-track">
            <span />
          </div>
        </div>
      </div>
      <div className="h-cursor" data-cursor aria-hidden />
      <div className="h-grain" aria-hidden />
      <div className="h-progress" data-progress aria-hidden />

      <HomeNav />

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
        <section className="h-hero" data-hero>
          <div className="h-orb a" data-orb="0" aria-hidden />
          <div className="h-orb b" data-orb="1" aria-hidden />
          <div className="h-spot" aria-hidden />
          <div className="h-grid" aria-hidden />
          <div className="h-hero-meta" aria-hidden>
            <span>17.36° S · 30.20° E</span>
            <span>
              <i className="h-pulse" />
              APPLICATIONS OPEN · SEM 1 · 2027
            </span>
          </div>

          <div className="h-float h-float-1" data-hero-float="1" aria-hidden>
            <div className="h-float-top">
              <span>
                <i className="h-pulse" />
                Live beds
              </span>
              <span className="mono">
                {(building?.name || "Block A").toUpperCase()}
              </span>
            </div>
            <div className="h-bedgrid">
              {heroBeds.map((s, i) => (
                <span key={i} data-bed={s} className={`bed-${s}`} />
              ))}
            </div>
            <div className="h-float-foot">
              <span className="mono big">{totalFree}</span>
              <span>beds free today</span>
            </div>
          </div>
          <div className="h-float h-float-2" data-hero-float="2" aria-hidden>
            <span className="h-float-icon">
              <Timer size={18} />
            </span>
            <span>
              <small>Bed B · held for you</small>
              <span className="mono" data-clock>
                {clock}
              </span>
            </span>
          </div>
          <div className="h-float h-float-3" data-hero-float="3" aria-hidden>
            <BadgeCheck size={15} />
            Paid via EcoCash · receipt ready
          </div>

          <div className="h-hero-text" data-hero-text>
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
            <div className="h-hero-row">
              <p data-fade>
                Student accommodation in Chinhoyi. Pick your own bed, pay with
                Paynow and sign your lease — before you’ve even packed.
              </p>
              <div className="h-hero-actions" data-fade>
                <Link href="/rooms" className="h-btn h-btn-mint" data-magnetic>
                  Find your bed <ArrowRight size={18} />
                </Link>
                <a href="#journey" className="h-btn h-btn-line" data-magnetic>
                  How it works
                </a>
              </div>
              <div className="h-cue mono" data-fade aria-hidden>
                <span>
                  <i data-scrollcue />
                </span>
                SCROLL TO STEP INSIDE
              </div>
            </div>
          </div>
        </section>

        {/* 02 Courtyard */}
        <section id="courtyard" className="h-expand" data-scrub="expand">
          <div className="h-sticky">
            <div className="h-expand-img" data-expand-img>
              <div className="h-expand-inner" data-expand-inner>
                {/* Client courtyard photograph */}
                <img src="/images/courtyard.png" alt="" />
              </div>
              <span className="h-expand-shade" />
            </div>
            <div className="h-expand-label mono" aria-hidden>
              [01] THE PLACE
            </div>
            <div className="h-expand-text" data-expand-text>
              <h2>
                {WORDS[floorCount] || floorCount} floors.
                <br />
                <em>One garden.</em>
              </h2>
              <dl className="h-stats">
                <div>
                  <dt className="mono" data-count={totalBeds}>
                    {totalBeds}
                  </dt>
                  <dd>beds</dd>
                </div>
                <div>
                  <dt className="mono" data-count={categories.length}>
                    {categories.length}
                  </dt>
                  <dd>room types</dd>
                </div>
                <div>
                  <dt className="mono" data-count={hold.value}>
                    {hold.value}
                  </dt>
                  <dd>{hold.unit}</dd>
                </div>
              </dl>
            </div>
          </div>
        </section>

        {/* 03 Statement */}
        <section className="h-statement" data-scrub="words">
          <div className="h-wrap">
            <span className="h-label mono">[ WHY LEGACY HEIGHTS ]</span>
            <p>
              {statement.map((w, i) => (
                <span key={i} data-word className={w.em ? "em" : undefined}>
                  {w.t}
                </span>
              ))}
            </p>
          </div>
        </section>
        <div className="h-marquee" aria-hidden>
          <div className="h-marquee-track" data-marquee>
            {[0, 1].map((k) =>
              MARQUEE.map(([t, kind]) => (
                <span key={`${k}-${t}`}>
                  <span className={`m-${kind}`}>{t}</span>
                  <i />
                </span>
              )),
            )}
          </div>
        </div>

        {/* 04 Building */}
        <section id="building" className="h-building" data-scrub="stack">
          <div className="h-sticky h-cols">
            <div className="h-building-copy">
              <span className="h-label mono on-dark">[02] EVERY BED, LIVE</span>
              <h2>
                Book the bed,
                <br />
                <em>not the room.</em>
              </h2>
              <p>
                Shared rooms are split bed by bed, so you only reserve — and pay
                for — your own space. Availability updates the second someone
                books.
              </p>
              <ul className="h-legend">
                {[...floors].reverse().map((f) => (
                  <li key={f.code} data-floor-row={f.i}>
                    <span className="mono">{f.code}</span>
                    <span>{f.name}</span>
                    <span className="mono free">{f.free} free</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="h-stack-wrap" aria-hidden>
              <div className="h-stack-glow" />
              <div className="h-stack" data-stack>
                {floors.map((f) => (
                  <div
                    key={f.code}
                    className="h-plate"
                    data-floor={f.i}
                    style={{ ["--i" as string]: f.i }}
                  >
                    {[0, 1].map((half) => (
                      <div className="h-plate-half" key={half}>
                        {Array.from({ length: 4 }, (_, c) => {
                          const room = f.rooms[half * 4 + c];
                          return (
                            <div
                              className={`h-room-cell${room ? "" : " empty"}`}
                              key={c}
                            >
                              {room?.map((s, k) => (
                                <span
                                  key={k}
                                  data-bed3d={s}
                                  className={`bed-${s}`}
                                />
                              ))}
                            </div>
                          );
                        })}
                      </div>
                    ))}
                    <span className="h-plate-corridor" />
                    <span className="h-plate-code mono">{f.code}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* 05 Journey */}
        <section id="journey" className="h-journey" data-scrub="steps">
          <div className="h-sticky h-cols">
            <div className="h-journey-copy">
              <span className="h-label mono on-dark">
                [03] FROM FIRST CLICK TO YOUR OWN KEY
              </span>
              <ol className="h-steps">
                {STEPS.map((s, i) => (
                  <li key={s.n} data-step={i}>
                    <span className="h-step-n">{s.n}</span>
                    <h3>{s.title}</h3>
                    <p>{s.body}</p>
                  </li>
                ))}
              </ol>
              <div className="h-stepbars mono" aria-hidden>
                {STEPS.map((s, i) => (
                  <span key={s.n} data-stepbar-wrap={i}>
                    <i>
                      <b data-stepbar={i} />
                    </i>
                    <em>{s.short.toUpperCase()}</em>
                  </span>
                ))}
              </div>
            </div>
            <div className="h-phone-wrap" aria-hidden>
              {GLOWS.map((c, i) => (
                <span
                  key={i}
                  className="h-glow"
                  data-glow={i}
                  style={{ ["--c" as string]: c }}
                />
              ))}
              <div className="h-phone">
                <div className="h-phone-top mono">
                  <span>09:41</span>
                  <span className="h-notch" />
                  <span>
                    <Signal size={12} />
                    <BatteryFull size={12} />
                  </span>
                </div>
                <div className="h-phone-screens">
                  {STEPS.map((s, i) => (
                    <div className="h-screen" data-screen={i} key={s.n}>
                      <div className="h-screen-head">
                        <small>Step {s.n} of 05</small>
                        <strong>{s.phone}</strong>
                      </div>
                      {s.rows.map(([Icon, t, b, v, tint, vc]) => (
                        <div className="h-row" key={t}>
                          <span>
                            <span
                              className="h-row-icon"
                              style={{ background: tint }}
                            >
                              <Icon size={16} />
                            </span>
                            <span>
                              <span className="t">{t}</span>
                              <span className="b">{b}</span>
                            </span>
                          </span>
                          <span
                            className="mono v"
                            style={{ color: vc }}
                            {...(v === "@clock" ? { "data-clock": "" } : {})}
                          >
                            {v === "@clock" ? clock : v}
                          </span>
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
        <section id="rooms" className="h-rooms" data-scrub="hscroll">
          <div className="h-sticky h-rooms-inner">
            <div className="h-rooms-head">
              <div>
                <span className="h-label mono">
                  [04] {categories.length === 4 ? "FOUR" : "OUR"} WAYS TO STAY
                </span>
                <h2>
                  Pick your <em>kind of space.</em>
                </h2>
              </div>
              <span className="h-label mono h-per">
                PER BED · PER MONTH <ArrowRight size={14} />
              </span>
            </div>
            <div className="h-track" data-track>
              {categories.map((c, i) => (
                <Link
                  key={c.key}
                  href={`/rooms?category=${c.key}`}
                  className="h-card"
                >
                  <div className="h-card-photo">
                    <img
                      src="/images/courtyard.png"
                      alt=""
                      style={{ objectPosition: c.crop }}
                    />
                    <span className="h-chip-n mono">
                      {String(i + 1).padStart(2, "0")} /{" "}
                      {String(categories.length).padStart(2, "0")}
                    </span>
                    <span className="h-chip-free">
                      <i />
                      {c.free} free
                    </span>
                  </div>
                  <div className="h-card-body">
                    <div>
                      <h3>{c.name}</h3>
                      <p>{c.desc}</p>
                    </div>
                    <div className="h-price">
                      <span className="mono">{fmt(c.from)}</span>
                      <small>{c.varied ? "from / month" : "/ month"}</small>
                    </div>
                  </div>
                </Link>
              ))}
              <div className="h-card h-card-end">
                <span className="h-end-title">Still deciding?</span>
                <div>
                  <p>
                    See every floor, every room and every free bed on the live
                    floor plan.
                  </p>
                  <Link
                    href="/rooms"
                    className="h-btn h-btn-mint"
                    data-magnetic
                  >
                    Open floor plans <ArrowUpRight size={16} />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 07 CTA */}
        <section className="h-cta">
          <div className="h-orb c" data-orb="2" aria-hidden />
          <div className="h-cta-inner">
            <span className="h-label mono" data-reveal>
              [05] SEMESTER 1 · 2027
            </span>
            <h2 data-reveal>
              Your bed
              <br />
              is <em>waiting.</em>
            </h2>
            <div className="h-cta-actions" data-reveal>
              <Link
                href="/rooms"
                className="h-btn h-btn-mint h-btn-lg"
                data-magnetic
              >
                Reserve a bed <ArrowRight size={18} />
              </Link>
              <Link
                href="/auth"
                className="h-btn h-btn-line h-btn-lg"
                data-magnetic
              >
                I already live here
              </Link>
            </div>
            <ul className="h-trust" data-reveal>
              <li>
                <ShieldCheck size={16} /> Encrypted documents
              </li>
              <li>
                <Smartphone size={16} /> EcoCash · OneMoney · Card
              </li>
              <li>
                <FileSignature size={16} /> Sign online
              </li>
            </ul>
          </div>
        </section>
      </main>

      <footer className="h-footer">
        <div className="h-footer-top">
          <div className="h-footer-id">
            <strong>Legacy Heights Student Accommodation</strong>
            <span>Chinhoyi, Zimbabwe</span>
            <form
              action="/api/actions"
              method="post"
              className="h-enquiry"
              id="contact"
            >
              <input name="action" value="enquiry" type="hidden" />
              <input name="next" value="/" type="hidden" />
              <span className="mono h-foot-label">QUESTIONS? WRITE TO US</span>
              <label>
                <span className="sr-only">Your name</span>
                <input
                  name="name"
                  placeholder="Your name"
                  required
                  maxLength={120}
                  autoComplete="name"
                />
              </label>
              <label>
                <span className="sr-only">Email</span>
                <input
                  name="email"
                  type="email"
                  placeholder="Email"
                  required
                  autoComplete="email"
                />
              </label>
              <label>
                <span className="sr-only">How can we help?</span>
                <textarea
                  name="message"
                  placeholder="How can we help?"
                  required
                  minLength={10}
                  maxLength={2000}
                  rows={3}
                />
              </label>
              <button className="h-btn h-btn-mint h-btn-sm">
                Send message <ArrowRight size={15} />
              </button>
            </form>
          </div>
          <nav className="h-footer-cols" aria-label="Footer">
            <div>
              <span className="mono h-foot-label">STAY</span>
              <Link href="/rooms">Floor plans</Link>
              <Link href="/rooms#apply">Apply online</Link>
            </div>
            <div>
              <span className="mono h-foot-label">STUDENTS</span>
              <Link href="/auth">Student portal</Link>
              <Link href="/portal#account">Pay rent</Link>
              <Link href="/portal#support">Report an issue</Link>
            </div>
            <div>
              <span className="mono h-foot-label">LEGAL</span>
              <Link href="/privacy">Privacy</Link>
              <Link href="/auth">Staff sign-in</Link>
            </div>
          </nav>
        </div>
        <div className="h-wordmark" data-wordmark aria-hidden>
          Legacy <em>Heights</em>
        </div>
      </footer>
    </div>
  );
}
