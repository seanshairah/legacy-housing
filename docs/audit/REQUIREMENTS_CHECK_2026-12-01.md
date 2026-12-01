# Requirements check against the client Scope of Works

Date: 2026-12-01. Source: `docs/reference/client/SCOPE_OF_WORK.txt` (sections A–J,
3–7). This is a fresh check of the code, not a copy of the earlier completeness
files. "Built" means the behaviour exists in the code and a test or the browser
journeys exercise it. Items that depend on where and how the system is hosted are
listed separately at the end; they cannot be proven from the repository.

## A. Registration and user management: built

| Requirement                                                                                                     | Where                                               | Evidence                                                  |
| --------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- | --------------------------------------------------------- |
| Secure registration                                                                                             | `src/domain/identity.ts`, `/auth`                   | vitest `identity-hardening`, browser F03                  |
| Email and mobile verification (six-digit codes)                                                                 | `identity.ts`, `src/components/verify-contacts.tsx` | `verification-codes.test.ts`, F03                         |
| Password reset, account recovery, admin unlock                                                                  | `identity.ts`                                       | `identity-hardening.test.ts`, `identity-extended.spec.ts` |
| MFA (authenticator, SMS code, recovery codes); required for all staff                                           | `identity.ts`                                       | `identity-extended.spec.ts`                               |
| Roles: Student, Accommodation Administration (`ADMISSIONS`), Finance, Property Management, System Administrator | `src/domain/access.ts`                              | F07 checks every role against every collection            |

## B. Room selection and booking: built

Floor-by-floor view and five live room statuses (`/rooms`, `floor-plan.tsx`);
categories single, shared, premium, accessible; per-bed pricing; reservation with
an automatic hold that survives payment processing (hold grace); waiting list with
priority, offers and expiry (F05). Occupancy tests: `occupancy.test.ts`,
`booking-idempotency.test.ts`.

## C. Online lease application: built

**Updated flow (December 2026).** A student browses rooms without an account,
signs up with no verification codes, reserves a bed (a private draft), completes
four steps (bed, emergency contact, documents, submit) and then waits on an
"Awaiting confirmation" page. Staff only see an application once it is submitted.
The bed is held through review (72 hours), and again on approval for the deposit.
Once confirmed, the student verifies their email, pays the deposit and signs the
lease. A mobile code is required only when an SMS provider is configured.
Tests: `tests/application-submit.test.ts`, `tests/verification-codes.test.ts`,
browser journeys F01, F03 and A01.

Application form, tenancy conditions and terms acceptance, status tracking.
Onboarding now walks a new student through contact verification, emergency
contact, documents, application and payment (`/onboarding`, F03).

## D. KYC and document management: built

Document kinds for national ID/passport, student registration letter, proof of
residence, sponsorship letters, medical declaration and support files. AES-256-GCM
encrypted storage, type validation, ClamAV scanning before a file is usable,
versioned documents, review and approval workflow including a medical reviewer
(`documents.ts`, `retention.ts`; F09 covers hostile uploads).

## E. Payments (Paynow): built, live gateway not exercised

Deposit, rent, utilities, penalty and other invoices; hosted Paynow checkout and
express EcoCash/OneMoney; signed result callbacks; background polling of pending
payments; automatic receipts, downloadable PDFs, history, failed-payment notices
(`finance.ts`, `paynow-*.test.ts`, F02). Tested against a signed fixture provider.
It has never been run against live Paynow credentials from this environment.

## F. Proof of payment: built

Upload, reference, verification status, staff approve/reject, reconciliation
reports (`payment-evidence.test.ts`, `financial-report.tsx`).

## G. Digital lease: built

Lease generation, in-app electronic signing, upload of a manually signed copy,
sealed storage with hash check, renewal and transfer requests with independent
review, expiry reminders at milestones (`scheduler.ts`, F08).

## H. Feedback and service requests: built, extended in this pass

Compliments, complaints, maintenance and support tickets with case tracking,
response management, SLA due times and two-tier escalation (property manager,
then administrator), automated notifications, response-time and trend reports,
repeat-category flags for recurring issues (`report-panel.tsx`).

New in this pass:

- A complaint is routed on creation: the Accommodation Administrator and Property
  Manager each get an in-system alert (`operations.ts`). Maintenance goes to the
  Property Manager, Caretaker and Maintenance Officer; support to the
  Accommodation Administrator. Finance and Audit are not alerted.
- Service requests can be filtered by type, with open counts per type.
- Tests: `tests/ticket-routing.test.ts`, browser journey F12.

## I. Student dashboard: built

Room, lease status, balance, payments, documents, requests, notices and feedback
status in `/portal`, with a "Finish setting up" card until onboarding is done.

## J. Administration portal: built

Occupancy and allocation, vacancies, check-in/out, lease approval/renewal/expiry,
invoicing, payment tracking, debtors, and the five report families. Each role sees
only its own sections (verified by logging in as every demo staff role and by
requesting every section directly: no role could open a section outside its
remit).

## 3. Security

Built and tested: role-based access, MFA, password policy (minimum 12 characters), encrypted storage,
upload malware scanning, exact-origin CSRF, per-route CSP with nonce, rate
limiting, full audit trail, in-app security alert monitoring and triage (F09),
backup and restore scripts with an encrypted backup and a recovery drill in CI.
Deployment-dependent: see below.

## 4. Notifications: built

In-system, email (Resend, with daily/monthly quota guard), SMS (SMSPop) and
WhatsApp (Cloud API template) per user channel preference. Covers application
updates, payment confirmations, lease approvals and expiry reminders, ticket and
feedback updates (`notification-templates.ts`, `channels.test.ts`).

## 5. Integrations: partly generic

Paynow, email and SMS/WhatsApp gateways are integrated. Accounting/ERP, Student
Information System and Property Management System are covered by scoped API keys,
a versioned REST API with an OpenAPI description, and CSV/JSON exports
(`/workspace/integrations`). There is no vendor-specific connector (for example to
a named ERP); one would be a separate piece of work once the client names the
system.

## 6. Reporting and analytics: built

Occupancy, room utilisation, revenue collection, outstanding rentals, lease
renewal rate (approved renewals over agreements ending in the cohort), complaint
trends by month, maintenance response times, payment collection performance.

## 7. Deliverables

Website, student portal, administration portal, Paynow integration, digital lease
module, KYC module and ticketing: built. User manuals and training:
`docs/USER_GUIDES/`. Source and documentation: this repository. Post-
implementation support is a service, not code.

## Depends on hosting, not provable from the repository

- TLS/SSL: provided by the host. The session cookie is `Secure` in production and
  an HSTS header is sent, but certificates and any HTTP-to-HTTPS redirect come from
  the platform in front of the app.
- Daily automated backups and disaster recovery: scripts and a CI recovery drill
  exist; someone must schedule them and keep the keys. Not scheduled by default.
- Intrusion detection: the app detects and records suspicious application events.
  It is not a network IDS or WAF; that belongs to the host.
- Regular security auditing: a process, not a feature. A threat model and
  security test results are in `docs/security/`.
- The background worker, ClamAV scanner and private file store need a host that
  can run long-lived containers. A serverless-only deployment (for example Vercel
  alone) can serve the pages but cannot scan uploads, send queued notifications or
  store files, so those features would not work there.
- Live Paynow, Resend, SMSPop and WhatsApp use real credentials and, for WhatsApp,
  a Meta-approved template; none of these can be verified without them.
- Demo accounts and demo data must never be loaded into production.
