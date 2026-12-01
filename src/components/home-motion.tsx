"use client";
import { useEffect } from "react";
// Motion controller for the home page (design: Public Site v3).
//
// CSS owns every transition and keyframe; this component only (1) plays the
// intro timeline's counter and hands over to the hero, (2) turns scroll into a
// few CSS variables per pinned section, and (3) drives the pointer effects.
// Scroll is read by one rAF-throttled handler. With reduced motion, or on
// narrow screens, the pinned scenes become static layouts (class is-static).
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = (t: number) => 1 - Math.pow(1 - t, 3);
export function HomeMotion() {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>(".home");
    if (!root) return;
    const html = document.documentElement;
    const q = <T extends HTMLElement>(s: string) =>
      Array.from(root.querySelectorAll<T>(s));
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const narrow = window.matchMedia("(max-width: 760px)");
    const fine = window.matchMedia("(pointer: fine)");
    const timers: number[] = [];
    const later = (fn: () => void, ms: number) =>
      timers.push(window.setTimeout(fn, ms));
    const cleanups: (() => void)[] = [];
    root.classList.add("is-ready");

    /* ── Static or animated layout ─────────────────────────────── */
    const applyMode = () =>
      root.classList.toggle("is-static", reduce.matches || narrow.matches);
    applyMode();

    /* ── Intro, then hero entrance ─────────────────────────────── */
    const intro = root.querySelector<HTMLElement>("[data-intro]");
    const skipIntro = root.classList.contains("no-intro") || reduce.matches;
    const finishIntro = () => {
      if (intro) intro.hidden = true;
      html.classList.remove("h-lock");
    };
    if (skipIntro) {
      finishIntro();
      requestAnimationFrame(() => root.classList.add("hero-in"));
    } else {
      html.classList.add("h-lock");
      const count = root.querySelector<HTMLElement>("[data-intro-count]");
      const t0 = performance.now();
      let raf = 0;
      const tick = () => {
        const p = clamp((performance.now() - t0) / 1500);
        if (count)
          count.textContent = String(Math.round(ease(p) * 100)).padStart(
            3,
            "0",
          );
        if (p < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
      cleanups.push(() => cancelAnimationFrame(raf));
      // Curtain starts at 1.75s and takes 1.1s; the hero enters 350ms in.
      later(() => root.classList.add("hero-in"), 1750 + 350);
      later(finishIntro, 1750 + 1150);
      // A half-hour cookie keeps the intro from replaying on every visit.
      document.cookie = `lh_intro=1; path=/; max-age=1800; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
    }

    /* ── Hold clock (illustrative cards) ───────────────────────── */
    const start = Number(root.dataset.clockStart) || 29 * 60 + 41;
    let secs = start;
    const clocks = q("[data-clock]");
    const paint = () => {
      const t = `${String(Math.floor(secs / 60)).padStart(2, "0")}:${String(secs % 60).padStart(2, "0")}`;
      clocks.forEach((c) => (c.textContent = t));
    };
    const clockTimer = window.setInterval(() => {
      secs = secs <= 0 ? start : secs - 1;
      paint();
    }, 1000);
    cleanups.push(() => clearInterval(clockTimer));

    /* ── Reveal and count-up on intersect ──────────────────────── */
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
              const p = clamp((performance.now() - t0) / 1600);
              el.textContent = String(Math.round(ease(p) * to));
              if (p < 1) requestAnimationFrame(f);
            };
            requestAnimationFrame(f);
          }
        }),
      { threshold: 0.2 },
    );
    q("[data-reveal],[data-count]").forEach((el) => io.observe(el));
    cleanups.push(() => io.disconnect());

    /* ── Pointer: cursor, magnetic buttons, hero parallax ──────── */
    const hero = root.querySelector<HTMLElement>("[data-hero]");
    const cursor = root.querySelector<HTMLElement>("[data-cursor]");
    let cx = innerWidth / 2,
      cy = innerHeight / 2,
      tx = cx,
      ty = cy,
      cursorRaf = 0;
    const pointerFx = () => fine.matches && !reduce.matches;
    const onMove = (e: MouseEvent) => {
      if (!pointerFx()) return;
      tx = e.clientX;
      ty = e.clientY;
      if (hero) {
        const r = hero.getBoundingClientRect();
        hero.style.setProperty(
          "--mx",
          (e.clientX / innerWidth - 0.5).toFixed(3),
        );
        hero.style.setProperty(
          "--my",
          (e.clientY / innerHeight - 0.5).toFixed(3),
        );
        hero.style.setProperty("--sx", `${e.clientX - r.left}px`);
        hero.style.setProperty("--sy", `${e.clientY - r.top}px`);
      }
      if (cursor) {
        cursor.classList.add("on");
        const el = e.target as HTMLElement;
        cursor.classList.toggle(
          "big",
          !!el.closest?.("a,button,[data-magnetic]"),
        );
        cursor.classList.toggle(
          "text",
          !!el.closest?.("input,textarea,select"),
        );
      }
    };
    window.addEventListener("mousemove", onMove, { passive: true });
    cleanups.push(() => window.removeEventListener("mousemove", onMove));
    const loop = () => {
      cx += (tx - cx) * 0.18;
      cy += (ty - cy) * 0.18;
      if (cursor) cursor.style.transform = `translate3d(${cx}px,${cy}px,0)`;
      cursorRaf = requestAnimationFrame(loop);
    };
    if (fine.matches && !reduce.matches)
      cursorRaf = requestAnimationFrame(loop);
    cleanups.push(() => cancelAnimationFrame(cursorRaf));
    q("[data-magnetic]").forEach((el) => {
      const move = (e: MouseEvent) => {
        if (!pointerFx()) return;
        const r = el.getBoundingClientRect();
        el.style.transition = "transform .15s";
        el.style.transform = `translate(${(e.clientX - (r.left + r.width / 2)) * 0.28}px,${(e.clientY - (r.top + r.height / 2)) * 0.38}px)`;
      };
      const leave = () => {
        el.style.transition = "transform .7s cubic-bezier(.16,1,.3,1)";
        el.style.transform = "translate(0,0)";
      };
      el.addEventListener("mousemove", move);
      el.addEventListener("mouseleave", leave);
      cleanups.push(() => {
        el.removeEventListener("mousemove", move);
        el.removeEventListener("mouseleave", leave);
      });
    });

    /* ── Hero floats: hide any card that would sit on the headline ─ */
    const fitFloats = () => {
      const small = innerWidth < 1200;
      ["2", "3"].forEach((k) => {
        const el = root.querySelector<HTMLElement>(`[data-hero-float="${k}"]`);
        if (el) el.hidden = small;
      });
      const f1 = root.querySelector<HTMLElement>('[data-hero-float="1"]');
      const h1 = root.querySelector<HTMLElement>("[data-hero-text] h1");
      if (f1 && h1) {
        f1.hidden = false;
        const hb =
          h1.getBoundingClientRect().top -
          (hero?.getBoundingClientRect().top || 0);
        f1.hidden =
          innerWidth < 900 || hb < f1.offsetTop + f1.offsetHeight + 16;
      }
    };

    /* ── Scroll scenes ─────────────────────────────────────────── */
    const prog = root.querySelector<HTMLElement>("[data-progress]");
    const heroText = root.querySelector<HTMLElement>("[data-hero-text]");
    const scrubs = q("[data-scrub]");
    const words = q("[data-word]");
    const wordsSection = root.querySelector<HTMLElement>(
      '[data-scrub="words"]',
    );
    const track = root.querySelector<HTMLElement>("[data-track]");
    let trackDistance = 0;
    const measure = () => {
      if (track) trackDistance = Math.max(0, track.scrollWidth - innerWidth);
    };
    const update = () => {
      const vh = innerHeight,
        sy = scrollY;
      const max = document.documentElement.scrollHeight - vh;
      if (prog)
        prog.style.transform = `scaleX(${max > 0 ? clamp(sy / max) : 0})`;
      const animated = !root.classList.contains("is-static");
      if (heroText) {
        heroText.style.transform = animated ? `translateY(${sy * 0.35}px)` : "";
        heroText.style.opacity = animated
          ? String(clamp(1 - sy / (vh * 0.8)))
          : "";
      }
      if (!animated) return;
      for (const s of scrubs) {
        const r = s.getBoundingClientRect();
        if (r.bottom < -vh || r.top > vh * 2) continue;
        const kind = s.dataset.scrub;
        const p = clamp(-r.top / Math.max(1, r.height - vh));
        if (kind === "expand") {
          s.style.setProperty("--p", p.toFixed(4));
          s.style.setProperty("--e", ease(clamp(p * 1.7)).toFixed(4));
          s.style.setProperty("--q", clamp((p - 0.5) * 3.5).toFixed(4));
        } else if (kind === "words" && wordsSection) {
          const k = clamp((vh * 0.8 - r.top) / (r.height * 0.75));
          words.forEach((w, i) =>
            w.style.setProperty(
              "--k",
              clamp(k * words.length * 1.15 - i).toFixed(3),
            ),
          );
        } else if (kind === "stack") {
          s.style.setProperty("--p", p.toFixed(4));
          s.style.setProperty("--e", ease(clamp(p * 1.3)).toFixed(4));
          s.dataset.active = String(Math.min(3, Math.floor(p * 4.2)));
        } else if (kind === "steps") {
          s.dataset.active = String(Math.min(4, Math.floor(p * 5)));
          s.querySelectorAll<HTMLElement>("[data-stepbar]").forEach((b) =>
            b.style.setProperty(
              "--f",
              clamp(p * 5 - Number(b.dataset.stepbar)).toFixed(3),
            ),
          );
        } else if (kind === "hscroll" && track) {
          track.style.transform = `translate3d(${-p * trackDistance}px,0,0)`;
        }
      }
    };
    let ticking = false;
    const schedule = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        update();
        ticking = false;
      });
    };
    const onResize = () => {
      measure();
      fitFloats();
      schedule();
    };
    const onMode = () => {
      applyMode();
      if (track && root.classList.contains("is-static"))
        track.style.transform = "";
      words.forEach((w) => w.style.removeProperty("--k"));
      onResize();
    };
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", onResize);
    reduce.addEventListener("change", onMode);
    narrow.addEventListener("change", onMode);
    const ro = track ? new ResizeObserver(onResize) : null;
    if (track) ro?.observe(track);
    document.fonts?.ready.then(onResize).catch(() => undefined);
    cleanups.push(() => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", onResize);
      reduce.removeEventListener("change", onMode);
      narrow.removeEventListener("change", onMode);
      ro?.disconnect();
    });
    onResize();

    return () => {
      timers.forEach(clearTimeout);
      cleanups.forEach((f) => f());
      html.classList.remove("h-lock");
      root.classList.remove("is-ready", "hero-in", "is-static");
    };
  }, []);
  return null;
}
