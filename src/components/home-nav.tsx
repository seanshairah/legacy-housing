"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Building2, Menu, X } from "lucide-react";
const LINKS = [
  ["#courtyard", "[01] Place"],
  ["#building", "[02] Beds"],
  ["#journey", "[03] Journey"],
  ["#rooms", "[04] Rooms"],
] as const;
// Fixed header (white, blended with the page behind it) and the full-screen
// menu that replaces the link row on narrow screens.
export function HomeNav() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    document.documentElement.classList.toggle("h-menu-open", open);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.documentElement.classList.remove("h-menu-open");
    };
  }, [open]);
  return (
    <>
      <header className="h-nav">
        <a href="#main" className="h-nav-brand" onClick={() => setOpen(false)}>
          <span className="h-nav-mark">
            <Building2 size={16} />
          </span>
          <span>Legacy Heights</span>
        </a>
        <nav className="h-nav-links mono" aria-label="Main">
          {LINKS.map(([href, label]) => (
            <a key={href} href={href} data-magnetic>
              {label}
            </a>
          ))}
        </nav>
        <Link href="/auth" className="h-nav-pill" data-magnetic>
          Student portal <ArrowUpRight size={15} />
        </Link>
        <button
          type="button"
          className="h-nav-burger"
          aria-expanded={open}
          aria-controls="h-menu"
          aria-label={open ? "Close menu" : "Open menu"}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? <X size={20} /> : <Menu size={20} />}
        </button>
      </header>
      <div
        id="h-menu"
        className={`h-menu${open ? " open" : ""}`}
        hidden={!open}
      >
        <nav aria-label="Mobile">
          {LINKS.map(([href, label], i) => (
            <a
              key={href}
              href={href}
              onClick={() => setOpen(false)}
              style={{ ["--i" as string]: i }}
            >
              <span className="mono">{label.slice(0, 4)}</span>
              {label.slice(5)}
            </a>
          ))}
          <Link
            href="/rooms"
            onClick={() => setOpen(false)}
            style={{ ["--i" as string]: 4 }}
          >
            <span className="mono">[05]</span>Floor plans
          </Link>
        </nav>
        <Link
          href="/auth"
          className="h-btn h-btn-mint"
          onClick={() => setOpen(false)}
        >
          Student portal <ArrowUpRight size={16} />
        </Link>
      </div>
    </>
  );
}
