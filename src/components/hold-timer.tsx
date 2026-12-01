"use client";
import { useEffect, useState } from "react";
// Counts down to a reservation hold's expiry. The server remains the source of
// truth: when the hold lapses the worker releases the bed whatever this shows.
export function HoldTimer({ expiresAt }: { expiresAt: string }) {
  const end = new Date(expiresAt).getTime();
  const [left, setLeft] = useState(() => Math.max(0, end - Date.now()));
  useEffect(() => {
    const id = setInterval(() => setLeft(Math.max(0, end - Date.now())), 1000);
    return () => clearInterval(id);
  }, [end]);
  if (left <= 0) return <span>Hold expired</span>;
  const s = Math.floor(left / 1000),
    h = Math.floor(s / 3600),
    m = Math.floor((s % 3600) / 60),
    sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    <span className="mono" suppressHydrationWarning>
      {h ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`}
    </span>
  );
}
