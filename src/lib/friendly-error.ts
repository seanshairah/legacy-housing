// The server answers with stable error codes. Pages show them as sentences.
const MESSAGES: Record<string, string> = {
  EXISTING_APPLICATION:
    "You already have an application. Continue it from your portal.",
  BED_UNAVAILABLE: "That bed was just taken. Please choose another one.",
  PRICE_CHANGED_REVIEW_AND_RETRY:
    "The price changed while you were looking. Check it and try again.",
  START_DATE_IN_PAST: "The move-in date has already passed.",
  POLICY_VERSION_MISMATCH:
    "The application policy was updated. Reload the page and try again.",
  HOLD_EXPIRED_RESELECT_BED:
    "Your bed hold ended. Choose a bed again to continue.",
  EMERGENCY_CONTACT_REQUIRED: "Add your emergency contact before you submit.",
  DOCUMENTS_REQUIRED:
    "Upload every required document, and wait for each one to finish scanning, before you submit.",
  APPLICATION_ALREADY_SUBMITTED:
    "Your application was already submitted. We are reviewing it.",
  KYC_INCOMPLETE: "The required documents are not all approved yet.",
  EXPLICIT_MEDICAL_CONSENT_REQUIRED:
    "Tick the box to confirm the medical reviewer may see that file.",
  VERIFIED_CONTACTS_AND_AUTHENTICATOR_REQUIRED:
    "Verify your email, and set up an authenticator app, before signing online. You can upload a signed paper copy instead.",
  RATE_LIMITED: "Too many attempts. Wait a few minutes and try again.",
  UNAUTHENTICATED: "Please sign in again.",
  FORBIDDEN: "You do not have access to that.",
  REQUEST_FAILED: "Something went wrong. Please try again.",
};
export function friendlyError(code: string | undefined) {
  if (!code) return "";
  return (
    MESSAGES[code] ||
    (/^[A-Z][A-Z0-9_]+$/.test(code)
      ? code
          .replaceAll("_", " ")
          .toLowerCase()
          .replace(/^./, (c) => c.toUpperCase()) + "."
      : code)
  );
}
