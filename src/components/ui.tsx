import Link from "next/link";
import {
  Building2,
  ArrowUpRight,
  LayoutDashboard,
  Users,
  Wallet,
  ClipboardCheck,
  Settings,
  House,
  Wrench,
  FileText,
  ShieldCheck,
  Plug,
  BarChart3,
} from "lucide-react";
import type { ReactNode } from "react";
export function Brand({
  displayName,
  sub = "Student accommodation",
  href = "/",
}: { displayName?: string; sub?: string; href?: string } = {}) {
  return (
    <Link href={href} className="brand">
      <span className="brand-mark">
        <Building2 size={17} />
      </span>
      <span>
        {displayName || "Legacy Heights"}
        <span className="brand-sub" aria-hidden>
          {sub}
        </span>
      </span>
    </Link>
  );
}
export function Badge({
  children,
  tone = "",
}: {
  children: ReactNode;
  tone?: string;
}) {
  return <span className={`badge ${tone}`}>{children}</span>;
}
export function Empty({ title, body }: { title: string; body: string }) {
  return (
    <div className="empty">
      <House size={28} />
      <h3>{title}</h3>
      <p>{body}</p>
    </div>
  );
}
export function PageHead({
  eyebrow,
  title,
  accent,
  description,
  action,
  greeting = false,
}: {
  eyebrow?: string;
  title: string;
  accent?: string;
  description?: string;
  action?: ReactNode;
  greeting?: boolean;
}) {
  return (
    <div className="page-head">
      <div>
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1 className={greeting ? "greeting" : undefined}>
          {title}
          {accent && <span className="accent-serif"> {accent}</span>}
        </h1>
        {description && <p className="muted">{description}</p>}
      </div>
      {action}
    </div>
  );
}
export function Stat({
  label,
  value,
  note,
  icon,
}: {
  label: string;
  value: ReactNode;
  note: string;
  icon?: ReactNode;
}) {
  return (
    <div className="stat">
      <div className="stat-label">
        {label}
        {icon || <ArrowUpRight size={17} />}
      </div>
      <div className="stat-value">{value}</div>
      <div className="stat-note">{note}</div>
    </div>
  );
}
export function ActionForm({
  action,
  next,
  children,
  ...fields
}: {
  action: string;
  next?: string;
  children: ReactNode;
  [key: string]: ReactNode;
}) {
  return (
    <form action="/api/actions" method="post" className="action-form">
      <input type="hidden" name="action" value={action} />
      <input type="hidden" name="next" value={next || "/portal"} />
      {Object.entries(fields).map(([key, value]) => (
        <input key={key} type="hidden" name={key} value={String(value)} />
      ))}
      {children}
    </form>
  );
}
export const navItems = [
  {
    key: "medical",
    label: "Sensitive reviews",
    icon: ShieldCheck,
    cap: "medical",
  },
  { key: "overview", label: "Overview", icon: LayoutDashboard, cap: "reports" },
  { key: "admissions", label: "Applications", icon: Users, cap: "admissions" },
  {
    key: "inventory",
    label: "Properties & rooms",
    icon: Building2,
    cap: "inventory",
  },
  { key: "kyc", label: "Document review", icon: ClipboardCheck, cap: "kyc" },
  {
    key: "finance",
    label: "Finance & payments",
    icon: Wallet,
    cap: "finance.read",
  },
  { key: "leases", label: "Leases & occupancy", icon: FileText, cap: "leases" },
  {
    key: "operations",
    label: "Requests & support",
    icon: Wrench,
    cap: "operations",
  },
  { key: "integrations", label: "Integrations", icon: Plug, cap: "settings" },
  { key: "reports", label: "Reports", icon: BarChart3, cap: "reports" },
  {
    key: "security",
    label: "Security & audit",
    icon: ShieldCheck,
    cap: "audit",
  },
  { key: "settings", label: "Settings", icon: Settings, cap: "settings" },
];
export function PublicNav({ current }: { current?: string } = {}) {
  const links = [
    ["/", "Home"],
    ["/rooms", "Rooms"],
    ["/rooms#apply", "Apply"],
    ["/privacy", "Policies"],
  ];
  return (
    <header className="public-nav">
      <Brand />
      <nav aria-label="Main">
        {links.map(([href, label]) => (
          <Link
            key={href}
            href={href}
            aria-current={current === href ? "page" : undefined}
          >
            {label}
          </Link>
        ))}
      </nav>
      <Link className="text-link" href="/auth">
        Student portal
      </Link>
      <Link className="button small-button" href="/rooms">
        Find a room <ArrowUpRight size={15} />
      </Link>
    </header>
  );
}
export function PublicFooter() {
  return (
    <footer className="public-footer">
      <span>Legacy Heights Student Accommodation · Chinhoyi, Zimbabwe</span>
      <nav aria-label="Footer">
        <Link href="/rooms">Floor plans</Link>
        <Link href="/auth">Student portal</Link>
        <Link href="/privacy">Privacy</Link>
        <Link href="/auth">Staff sign-in</Link>
      </nav>
    </footer>
  );
}
