"use client";
import { useEffect } from "react";
// Deliberately light. The page scrolls normally; this only (1) reveals each
// block with a short fade as it comes into view, (2) counts the figures up once,
// and (3) runs the illustrative hold clock. No scroll-jacking, no custom cursor.
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = (t: number) => 1 - Math.pow(1 - t, 3);
export function HomeMotion() {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>(".home");
    if (!root) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const q = <T extends HTMLElement>(s: string) =>
      Array.from(root.querySelectorAll<T>(s));
    root.classList.add("is-ready");
    requestAnimationFrame(() => root.classList.add("hero-in"));

    const start = Number(root.dataset.clockStart) || 29 * 60 + 41;
    let secs = start;
    const clocks = q("[data-clock]");
    const paint = () => {
      const t = `${String(Math.floor(secs / 60)).padStart(2, "0")}:${String(secs % 60).padStart(2, "0")}`;
      clocks.forEach((c) => (c.textContent = t));
    };
    const timer = window.setInterval(() => {
      secs = secs <= 0 ? start : secs - 1;
      paint();
    }, 1000);

    const io = new IntersectionObserver(
      (entries) =>
        entries.forEach((en) => {
          if (!en.isIntersecting) return;
          const el = en.target as HTMLElement;
          io.unobserve(el);
          if (el.hasAttribute("data-reveal")) el.classList.add("in");
          if (el.hasAttribute("data-count")) {
            const to = Number(el.dataset.count) || 0;
            if (reduce.matches) {
              el.textContent = String(to);
              return;
            }
            const t0 = performance.now();
            const f = () => {
              const p = clamp((performance.now() - t0) / 900);
              el.textContent = String(Math.round(ease(p) * to));
              if (p < 1) requestAnimationFrame(f);
            };
            requestAnimationFrame(f);
          }
        }),
      { threshold: 0.15 },
    );
    q("[data-reveal],[data-count]").forEach((el) => io.observe(el));
    return () => {
      clearInterval(timer);
      io.disconnect();
      root.classList.remove("is-ready", "hero-in");
    };
  }, []);
  return null;
}
