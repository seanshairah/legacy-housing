"use client";
import { useState } from "react";
const modes: Record<string, { tab: string; title: string; submit: string }> = {
  login: { tab: "Sign in", title: "Welcome home.", submit: "Sign in" },
  register: {
    tab: "Register",
    title: "Make room for more.",
    submit: "Create account",
  },
  verify: {
    tab: "Verify",
    title: "Verify your account.",
    submit: "Verify code",
  },
  forgot: {
    tab: "Recover",
    title: "Recover access.",
    submit: "Request recovery",
  },
  enroll: {
    tab: "MFA",
    title: "Secure your account.",
    submit: "Set up authenticator",
  },
  "mfa-recover": {
    tab: "Lost authenticator",
    title: "Recover your authenticator.",
    submit: "Recover authenticator",
  },
  "recovery-codes": {
    tab: "Recovery codes",
    title: "Replace recovery codes.",
    submit: "Replace recovery codes",
  },
  "invitation.accept": {
    tab: "Accept invitation",
    title: "Join your property team.",
    submit: "Accept staff invitation",
  },
};
// The API answers with stable codes; people read sentences.
const ERRORS: Record<string, string> = {
  INVALID_CREDENTIALS:
    "That email and password do not match. Check them and try again.",
  MFA_CODE_REQUIRED:
    "Enter the six-digit code from your authenticator app to sign in.",
  MFA_VERIFICATION_FAILED:
    "That authenticator code was not accepted. Wait for the next code and try again.",
  RATE_LIMITED: "Too many attempts. Wait a few minutes and try again.",
  ACCOUNT_LOCKED_RESET_OR_CONTACT_ADMIN:
    "This account is locked. Reset your password or ask an administrator to unlock it.",
  INVALID_OR_EXPIRED_CODE:
    "That code is wrong or has expired. Request a new one.",
  INVALID_OR_EXPIRED_TOKEN:
    "That link is wrong or has expired. Request a new one.",
  SMS_CODE_INVALID_OR_EXPIRED:
    "That text-message code is wrong or has expired. Request a new one.",
  SMS_CODE_SENT: "We sent a code to your mobile number. Enter it to continue.",
  VERIFY_MOBILE_BEFORE_SMS_MFA:
    "Verify your mobile number before using text-message sign-in.",
  STAFF_MFA_ENROLLMENT_REQUIRED:
    "Staff accounts need an authenticator. Use the MFA tab to set one up first.",
  IDENTITY_CHANGED_SIGN_IN_AGAIN: "Your details changed. Sign in again.",
  INVITATION_INVALID_OR_EXPIRED:
    "That invitation is invalid or has expired. Ask for a new one.",
  PASSWORD_CONFIRMATION_FAILED: "The two passwords do not match.",
  REQUEST_SIZE_LIMIT: "That request was too large.",
  REQUEST_FAILED: "Something went wrong. Please try again.",
};
function plainError(code: string) {
  return (
    ERRORS[code] ||
    (/^[A-Z][A-Z0-9_]+$/.test(code)
      ? "Something went wrong. Please try again."
      : code)
  );
}
export function AuthForm() {
  const [mode, setMode] = useState("login"),
    [message, setMessage] = useState(""),
    [secret, setSecret] = useState(""),
    [recoveryCodes, setRecoveryCodes] = useState<string[]>([]),
    [busy, setBusy] = useState(false),
    // A new registration continues into verification and then onboarding.
    [email, setEmail] = useState(""),
    [continueTo, setContinueTo] = useState("");
  return (
    <div className="auth-panel">
      <div className="eyebrow">Legacy Heights · Student portal</div>
      <h1>{modes[mode].title}</h1>
      <p className="muted">
        One account for your application, home, and everything in between.
      </p>
      {[
        ["tabs", ["login", "register"]],
        [
          "chips",
          Object.keys(modes).filter((m) => !["login", "register"].includes(m)),
        ],
      ].map(([kind, keys]) => (
        <div
          key={kind as string}
          className={kind as string}
          role="group"
          aria-label={kind === "tabs" ? "Account" : "More options"}
        >
          {kind === "chips" && (
            <span className="chips-label">More options</span>
          )}
          {(keys as string[]).map((value) => (
            <button
              type="button"
              key={value}
              className={value === mode ? "active" : ""}
              aria-pressed={value === mode}
              disabled={busy}
              onClick={() => {
                setMode(value);
                setMessage("");
                setSecret("");
                setRecoveryCodes([]);
              }}
            >
              {modes[value].tab}
            </button>
          ))}
        </div>
      ))}
      {mode === "mfa-recover" && (
        <p className="notice">
          Use your password and one saved recovery code. This ends every session
          and removes the lost authenticator. Staff must enroll a new
          authenticator before signing in.
        </p>
      )}
      {mode === "recovery-codes" && (
        <p className="notice">
          Enter your password and current authenticator code. Replacing recovery
          codes invalidates all previous codes and ends every session.
        </p>
      )}
      {mode === "invitation.accept" && (
        <p className="notice">
          Register your own account, verify both contacts and set up MFA first.
          Use the invitation supplied by your property administrator. Acceptance
          requires your password and current authenticator code.
        </p>
      )}
      <form
        method="post"
        action="/api/auth"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setMessage("");
          const data = Object.fromEntries(new FormData(e.currentTarget));
          try {
            const response = await fetch("/api/auth", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                ...data,
                action: mode === "enroll" && secret ? "confirm" : mode,
                ...(mode === "login" && continueTo ? { next: continueTo } : {}),
              }),
            });
            const result = await response.json();
            if (result.redirect) window.location.assign(result.redirect);
            else if (result.secret) {
              setSecret(result.secret);
              setMessage(
                "Add this secret to your authenticator, then enter its six-digit code.",
              );
            } else if (Array.isArray(result.recoveryCodes)) {
              setRecoveryCodes(result.recoveryCodes);
              setSecret("");
              setMode("login");
              setMessage(result.message);
            } else if (mode === "register" && result.ok) {
              setEmail(String(data.email || ""));
              setContinueTo("/onboarding");
              setMode("verify");
              setMessage(
                "Account created. Next, enter the six-digit codes we sent to your email and mobile.",
              );
            } else if (
              mode === "verify" &&
              result.ok &&
              continueTo &&
              /Email and mobile verified/.test(result.message || "")
            ) {
              setMode("login");
              setMessage(
                `${result.message} Sign in to continue setting up your account.`,
              );
            } else
              setMessage(
                (result.error && plainError(result.error)) ||
                  result.message ||
                  "Request complete.",
              );
          } catch {
            setMessage("Connection failed. Please try again.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <input
          type="hidden"
          name="action"
          value={mode === "enroll" && secret ? "confirm" : mode}
        />
        {mode === "register" && (
          <>
            <label>
              Full name
              <input name="name" required maxLength={120} autoComplete="name" />
            </label>
            <label>
              Mobile number
              <input
                name="phone"
                required
                placeholder="+263…"
                autoComplete="tel"
              />
            </label>
            <label>
              Resident type
              <select name="residentType">
                <option value="PRIVATE">Private tenant</option>
                <option value="STUDENT">Student</option>
              </select>
            </label>
            <label>
              Institution <span className="muted">(students only)</span>
              <input name="institution" />
            </label>
          </>
        )}
        {mode === "forgot" && (
          <label>
            Send the recovery code by
            <select name="channel" defaultValue="EMAIL">
              <option value="EMAIL">Email</option>
              <option value="SMS">SMS to my verified mobile number</option>
            </select>
          </label>
        )}
        <label>
          Email address
          <input
            key={email}
            name="email"
            type="email"
            required
            autoComplete="email"
            defaultValue={email}
          />
        </label>
        {!["forgot", "verify"].includes(mode) && (
          <label>
            Password
            <input
              name="password"
              type="password"
              required
              minLength={mode === "register" ? 12 : 1}
              maxLength={128}
              autoComplete={
                mode === "register" ? "new-password" : "current-password"
              }
            />
          </label>
        )}
        {mode === "verify" && (
          <>
            <label>
              Six-digit code from your email or SMS
              <input
                name="token"
                required
                inputMode="numeric"
                maxLength={100}
                autoComplete="one-time-code"
              />
            </label>
            <label>
              New password <span className="muted">(recovery only)</span>
              <input
                name="password"
                type="password"
                minLength={12}
                autoComplete="new-password"
              />
            </label>
          </>
        )}
        {mode === "invitation.accept" && (
          <label>
            Staff invitation code
            <input
              name="token"
              required
              minLength={30}
              maxLength={100}
              autoComplete="off"
            />
          </label>
        )}
        {mode === "mfa-recover" && (
          <label>
            Saved authenticator recovery code
            <input
              name="recoveryCode"
              required
              maxLength={40}
              placeholder="xxxxxxxx-xxxxxxxx-xxxxxxxx-xxxxxxxx"
              autoComplete="off"
            />
          </label>
        )}
        {secret && (
          <div className="notice">
            Authenticator secret <code className="secret">{secret}</code>Store
            it only in your authenticator.
          </div>
        )}
        {(mode === "login" ||
          mode === "recovery-codes" ||
          mode === "invitation.accept" ||
          !!secret) && (
          <label>
            Authenticator code{" "}
            <span className="muted">
              {mode === "login"
                ? "(if enabled; required for staff. If you use SMS codes, leave this empty and one will be sent.)"
                : ""}
            </span>
            <input
              name="code"
              inputMode="numeric"
              pattern="[0-9]{6}"
              autoComplete="one-time-code"
              required={
                mode === "recovery-codes" ||
                mode === "invitation.accept" ||
                !!secret
              }
            />
          </label>
        )}
        {message && (
          <p role="status" className="notice">
            {message}
          </p>
        )}
        {recoveryCodes.length > 0 && (
          <div className="notice" aria-label="New authenticator recovery codes">
            <strong>Save these recovery codes now.</strong>
            <p>
              They are shown only once. Keep them in a secure password manager
              or offline. Each code expires after one year and can be used once.
              Leaving this tab hides them.
            </p>
            <ul>
              {recoveryCodes.map((code) => (
                <li key={code}>
                  <code>{code}</code>
                </li>
              ))}
            </ul>
          </div>
        )}
        {mode === "verify" && (
          <button
            type="button"
            className="text-button"
            disabled={busy}
            onClick={async (e) => {
              const form = e.currentTarget.form;
              const email = form
                ? String(new FormData(form).get("email") || "")
                : "";
              if (!email) {
                setMessage("Enter your email address to receive new codes.");
                return;
              }
              setBusy(true);
              try {
                const response = await fetch("/api/auth", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ action: "resend", email }),
                });
                const result = await response.json();
                setMessage(
                  (result.error && plainError(result.error)) || result.message,
                );
              } catch {
                setMessage("Connection failed. Please try again.");
              } finally {
                setBusy(false);
              }
            }}
          >
            Send new verification codes
          </button>
        )}
        <button disabled={busy} className="button full">
          {busy
            ? "Please wait…"
            : mode === "enroll" && secret
              ? "Confirm authenticator"
              : modes[mode].submit}{" "}
          <span>↗</span>
        </button>
      </form>
      <p className="small muted">
        Staff accounts require an authenticator. Email and mobile verification
        require configured delivery providers; messages are never simulated as
        sent.
      </p>
    </div>
  );
}
