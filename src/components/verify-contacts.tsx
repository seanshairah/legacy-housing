"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
// Six single-digit boxes with auto-advance and paste support, posting to the
// same /api/auth "verify" endpoint as the sign-in page.
function CodeBoxes({
  label,
  disabled,
  onComplete,
}: {
  label: string;
  disabled: boolean;
  onComplete: (code: string) => void;
}) {
  const [digits, setDigits] = useState(["", "", "", "", "", ""]);
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const set = (next: string[]) => {
    setDigits(next);
    if (next.every((d) => d)) onComplete(next.join(""));
  };
  return (
    <div className="otp" role="group" aria-label={label}>
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          value={d}
          disabled={disabled}
          inputMode="numeric"
          autoComplete={i === 0 ? "one-time-code" : "off"}
          maxLength={1}
          aria-label={`${label}, digit ${i + 1} of 6`}
          onChange={(e) => {
            const v = e.target.value.replace(/\D/g, "").slice(-1);
            const next = [...digits];
            next[i] = v;
            set(next);
            if (v && i < 5) refs.current[i + 1]?.focus();
          }}
          onKeyDown={(e) => {
            if (e.key === "Backspace" && !digits[i] && i > 0)
              refs.current[i - 1]?.focus();
          }}
          onPaste={(e) => {
            const text = e.clipboardData.getData("text").replace(/\D/g, "");
            if (text.length >= 6) {
              e.preventDefault();
              set(text.slice(0, 6).split(""));
              refs.current[5]?.focus();
            }
          }}
        />
      ))}
    </div>
  );
}
export function VerifyContacts({
  email,
  emailVerified,
  phoneVerified,
  phone,
}: {
  email: string;
  emailVerified: boolean;
  phoneVerified: boolean;
  phone: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [round, setRound] = useState(0);
  async function post(body: Record<string, string>) {
    setBusy(true);
    setMessage("");
    try {
      const r = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const j = await r.json();
      setMessage(
        j.ok
          ? j.message
          : (j.error || "REQUEST_FAILED").replaceAll("_", " ").toLowerCase(),
      );
      if (j.ok && body.action === "verify") router.refresh();
      if (!j.ok) setRound((n) => n + 1);
    } catch {
      setMessage("Connection failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="verify-grid">
      {[
        ["Email", email, emailVerified],
        ["Mobile", phone, phoneVerified],
      ].map(([kind, address, done]) => (
        <div
          key={kind as string}
          className={`verify-card${done ? " done" : ""}`}
        >
          <div className="panel-head">
            <strong>
              {kind === "Email" ? "Email address" : "Mobile number"}
            </strong>
            <span className={`badge ${done ? "green" : "amber"}`}>
              {done ? "Verified" : "Code sent"}
            </span>
          </div>
          <p className="small muted">{address as string}</p>
          {!done && (
            <CodeBoxes
              key={`${kind}-${round}`}
              label={`${kind === "Email" ? "Email" : "SMS"} code`}
              disabled={busy}
              onComplete={(code) =>
                post({ action: "verify", email, token: code })
              }
            />
          )}
        </div>
      ))}
      {message && (
        <p role="status" className="notice">
          {message}
        </p>
      )}
      {!(emailVerified && phoneVerified) && (
        <button
          type="button"
          className="text-button"
          disabled={busy}
          onClick={() => post({ action: "resend", email })}
        >
          Didn’t get a code? Send new codes
        </button>
      )}
    </div>
  );
}
