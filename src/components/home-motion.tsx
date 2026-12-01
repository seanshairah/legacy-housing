"use client";
import { useEffect } from "react";
// Scroll and pointer motion for the home page. One rAF-throttled scroll handler
// reads every [data-scrub] section's progress p = clamp(-top / (height - vh))
// and exposes it as --p; CSS does the rest. With reduced motion, or on narrow
// screens, the sections render as static stacked layouts instead.
const clamp = (n: number, a = 0, b = 1) => Math.min(b, Math.max(a, n));
export function HomeMotion() {
  useEffect(() => {
    const body = document.body;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const narrow = window.matchMedia("(max-width: 760px)");
    const finePointer = window.matchMedia("(pointer: fine)");
    body.classList.add("home-js");
    const setStatic = () =>
      body.classList.toggle("home-static", reduce.matches || narrow.matches);
    setStatic();

    const io = new IntersectionObserver(
      (entries) =>
        entries.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add("in");
            io.unobserve(e.target);
          }
        }),
      { threshold: 0.12 },
    );
    document
      .querySelectorAll("[data-reveal],[data-fade],[data-rise],[data-arch]")
      .forEach((el) => io.observe(el));

    const nav = document.querySelector<HTMLElement>("[data-nav]");
    const bar = document.querySelector<HTMLElement>("[data-progress]");
    const scrubs = Array.from(
      document.querySelectorAll<HTMLElement>("[data-scrub]"),
    );
    const words = Array.from(
      document.querySelectorAll<HTMLElement>("[data-word]"),
    );
    let lastY = window.scrollY,
      frame = 0;
    const update = () => {
      frame = 0;
      const y = window.scrollY,
        vh = window.innerHeight;
      const max = document.documentElement.scrollHeight - vh;
      if (bar) bar.style.transform = `scaleX(${max > 0 ? y / max : 0})`;
      if (nav) nav.classList.toggle("hidden", y > lastY && y > 240);
      lastY = y;
      if (body.classList.contains("home-static")) return;
      for (const s of scrubs) {
        const r = s.getBoundingClientRect();
        if (r.bottom < -vh || r.top > vh * 2) continue;
        const p = clamp(-r.top / Math.max(1, r.height - vh));
        s.style.setProperty("--p", p.toFixed(4));
        const kind = s.dataset.scrub;
        if (kind === "words") {
          const start = clamp((vh - r.top) / (r.height + vh * 0.2));
          const lit = Math.floor(start * 1.35 * words.length);
          words.forEach((w, i) => w.classList.toggle("lit", i < lit));
        } else if (kind === "steps") {
          const active = Math.min(4, Math.floor(p * 5));
          s.dataset.active = String(active);
          s.querySelectorAll<HTMLElement>("[data-stepbar]").forEach((b, i) =>
            b.style.setProperty("--fill", String(clamp(p * 5 - i))),
          );
        } else if (kind === "stack") {
          const active = Math.min(3, Math.floor(p * 4));
          s.dataset.active = String(active);
        } else if (kind === "hscroll") {
          const track = s.querySelector<HTMLElement>("[data-track]");
          if (track) {
            const distance = Math.max(0, track.scrollWidth - window.innerWidth);
            track.style.transform = `translateX(${-distance * p}px)`;
          }
        }
      }
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    const onChange = () => {
      setStatic();
      document
        .querySelectorAll<HTMLElement>("[data-track]")
        .forEach((t) => (t.style.transform = ""));
      update();
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    reduce.addEventListener("change", onChange);
    narrow.addEventListener("change", onChange);
    update();

    // Hero parallax and magnetic buttons for mouse users only.
    const hero = document.querySelector<HTMLElement>(".h-hero");
    const onMove = (e: PointerEvent) => {
      if (!hero || reduce.matches) return;
      hero.style.setProperty(
        "--mx",
        String(e.clientX / window.innerWidth - 0.5),
      );
      hero.style.setProperty(
        "--my",
        String(e.clientY / window.innerHeight - 0.5),
      );
    };
    const magnets = Array.from(
      document.querySelectorAll<HTMLElement>("[data-magnetic]"),
    );
    const pull = (e: PointerEvent) => {
      const el = e.currentTarget as HTMLElement;
      const r = el.getBoundingClientRect();
      el.style.transform = `translate(${(e.clientX - r.left - r.width / 2) * 0.22}px, ${(e.clientY - r.top - r.height / 2) * 0.3}px)`;
    };
    const release = (e: PointerEvent) => {
      (e.currentTarget as HTMLElement).style.transform = "";
    };
    if (finePointer.matches && !reduce.matches) {
      window.addEventListener("pointermove", onMove, { passive: true });
      magnets.forEach((m) => {
        m.addEventListener("pointermove", pull);
        m.addEventListener("pointerleave", release);
      });
    }
    return () => {
      io.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      window.removeEventListener("pointermove", onMove);
      reduce.removeEventListener("change", onChange);
      narrow.removeEventListener("change", onChange);
      magnets.forEach((m) => {
        m.removeEventListener("pointermove", pull);
        m.removeEventListener("pointerleave", release);
      });
      if (frame) cancelAnimationFrame(frame);
      body.classList.remove("home-js", "home-static");
    };
  }, []);
  return null;
}
