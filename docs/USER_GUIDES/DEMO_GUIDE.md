# Demo guide: every page, and how to show it

For demonstrating the platform to the Mining Industry Pension Fund. All people, rooms and amounts are fictional; no money moves and no agreement has legal effect.

## 1. Prepare the demo

Copy the variables from [ENVIRONMENT.md](../operations/ENVIRONMENT.md) into `.env`. To use an external database such as Neon, start the stack with `docker compose -f compose.yaml -f compose.external-db.yaml up -d --build scanner web worker`.

The platform runs as four services: the **web app**, the **worker** (sends messages, expires holds, bills rent, checks Paynow), the **ClamAV scanner** (every upload is scanned) and an encrypted **file store** on disk. `compose.yaml` runs all of them on one Docker host. Vercel on its own can host only the web app: it has no long-running worker, no scanner and no persistent disk, so uploads, document downloads and messages would not work there without further changes.

On the demo host, with `DATABASE_URL` pointing at an **empty** demonstration database:

```sh
npx prisma migrate deploy                     # create the schema
DEMO_DATA=true DEMO_DATABASE_CONFIRM=<database name> npm run demo:data
npm run worker                                # leave running during the demo
npm run demo:codes                            # staff sign-in codes, any time
```

- Run `demo:data` **within 24 hours of the demo**: holds last at most 24 hours, and applicants still on a hold show as expired after that.
- It needs the scanner running (`docker compose up -d scanner`) and must run on the host whose `STORAGE_ROOT` the web app reads, because the documents it uploads are stored there.
- It refuses to run unless `DEMO_DATABASE_CONFIRM` names the database, and refuses a database that already holds non-demo accounts.
- It prints one password used by every demo account. Staff also need a six-digit code: `npm run demo:codes` prints the current code for each staff account, or add the secrets in `.data/demo-credentials.json` to an authenticator app.
- Messages: without a configured email provider (`RESEND_API_KEY`, `EMAIL_FROM`), notices appear in the portal but are not emailed, and **Security → Delivery & worker exceptions** lists them as not delivered. Configure Resend before the demo if you want emails to arrive.
- Paynow: card, EcoCash and OneMoney payments need the Fund's Paynow merchant credentials. Without them, show the bank-transfer proof flow, which is fully working.

## 2. Demo accounts

All addresses end in `@demo.legacy.invalid`.

| Account                        | Who                                           | What it shows                                                        |
| ------------------------------ | --------------------------------------------- | -------------------------------------------------------------------- |
| `resident-01`                  | Tariro Chikore, room 101 (accessible)         | Paid in full; an urgent shower request that is overdue and escalated |
| `resident-02` to `resident-06` | Active residents                              | Paid in full, receipts, open and resolved requests                   |
| `resident-07`, `resident-08`   | Active residents                              | Part-paid: balance outstanding                                       |
| `resident-09`                  | Active resident                               | Rent proof waiting for Finance                                       |
| `resident-10`                  | Former resident                               | Checked out; bed in turnover                                         |
| `resident-11`                  | Anesu Chiweshe                                | In arrears; a rejected payment proof with the reason                 |
| `resident-12`                  | Vimbai Ndlovu                                 | In arrears with a late-payment penalty                               |
| `resident-03`                  | Kudzai Marufu                                 | Also has a medical declaration only the medical reviewer can open    |
| `applicant-draft`              | Chipo Madondo                                 | Mid-application: bed held, one document, nothing submitted yet       |
| `applicant-documents`          | Applicant                                     | Submitted: shows the Awaiting confirmation page                      |
| `applicant-review`             | Applicant                                     | Documents approved, waiting for an admissions decision               |
| `applicant-deposit`            | Applicant                                     | Approved; deposit due                                                |
| `applicant-proof`              | Applicant                                     | Deposit proof waiting for Finance                                    |
| `applicant-lease`              | Applicant                                     | Lease issued, waiting for signature                                  |
| `applicant-signed`             | Applicant                                     | Signed lease waiting for execution                                   |
| `applicant-declined`           | Applicant                                     | Declined, with the reason                                            |
| `waitlist`                     | Student on the waiting list                   | Receives an offer once the worker runs                               |
| `browsing`                     | New student                                   | No application yet: the starting point                               |
| `locked`                       | Locked account                                | Sign-in refused; appears in the unlock queue                         |
| `admin`                        | Rudo Mhlanga · System Administrator           | Every workspace section                                              |
| `accommodation`                | Tafadzwa Ncube · Accommodation Administration | Applications, documents, leases, requests                            |
| `finance`                      | Blessing Chari · Finance                      | Invoices, payments, proofs, debtors, reconciliation                  |
| `finance-approver`             | Ruvimbo Sithole · Finance approver            | Second person for maker-checker approvals                            |
| `property`                     | Tinashe Mutasa · Property Management          | Overview, rooms, leases, requests, reports                           |
| `caretaker`                    | Gift Dube · Caretaker                         | Requests and support only                                            |
| `medical`                      | Dr Memory Banda · Medical reviewer            | Medical declarations only                                            |
| `auditor`                      | Kudakwashe Moyo · Auditor (read only)         | Overview, finance (read), reports, audit                             |

### Showing the complaint flow

1. Sign in as `resident-01` (or any resident), open **Support**, and log a complaint.
2. Sign in as `accommodation` and as `property`: each has an alert titled "Student complaint", and the request is under **Service requests → Complaints**.
3. Reply and set a status from either account. The student sees the response on their own request.
4. Sign in as `finance`: there is no Service requests section and no alert, because complaints are not Finance's work.

### The student journey, start to finish

1. **Browse:** `/rooms` is public. No account is needed to look at floors, beds and prices.
2. **Start application:** on a bed, choose **Start application**. A short sign-up (name, mobile, college, email, password) signs the student in at once. There are no codes to enter. They land back on the rooms.
3. **Reserve:** accept the application policy and reserve the bed. This starts a private draft; staff cannot see it yet.
4. **Four steps** at `/onboarding`: bed, emergency contact, documents (ID or passport, registration letter, proof of residence), then **Submit for review**.
5. **Awaiting confirmation:** after submitting, the student sees a short page with a progress line, the held bed, document status and what happens next. It refreshes by itself. The bed stays held for 72 hours while staff review.
6. **Confirmed:** when Accommodation Administration approves, the full portal opens. The student verifies their email (a code by email; a mobile code only when an SMS provider is configured), pays the deposit and signs the lease.

To show it live, register a new student, or sign in as `applicant-draft` (steps 3 to 4) or `applicant-documents` (step 5). Staff confirm from **Applications** as `accommodation`.

## 3. Every page and how it works

### Public pages (no sign-in)

| Page                        | How it works                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/` Home                    | Introduction to Legacy Heights, room types and an enquiry form; enquiries are stored for staff and rate-limited                                                                                                                                                                                                                                                                                                                                                                   |
| `/rooms` Find your room     | Pick property, move-in and move-out dates and a category. The floor plan shows every room on every floor as available, held, reserved, occupied or under maintenance **for those dates**. Room cards show the price for the exact stay (prorated by calendar day) and let a signed-in, verified student read the tenancy conditions, accept them and reserve one bed. If nothing suits, join the waiting list                                                                     |
| `/auth` Sign in and account | One page with tabs: **Sign in** (password, then an authenticator or SMS code where set up), **Register** (name, mobile, student or private tenant, institution), **Verify** (six-digit codes from email and SMS; both are needed before booking), **Recover** (reset code by email or SMS), **MFA** (set up an authenticator app and get recovery codes), **Lost authenticator**, **Recovery codes**, and **Accept invitation** (for staff). Ten wrong passwords lock the account |
| `/privacy` Privacy          | What is collected, why, how documents and medical declarations are protected, and the launch status                                                                                                                                                                                                                                                                                                                                                                               |

### Onboarding: `/onboarding`

A new student lands here after registering, verifying and signing in, and the portal's "Finish setting up" card returns here until every step is done. Six steps, each showing its real state: account created; verify email and mobile (six-digit codes, resend); emergency contact; choose and reserve a bed (opens the floor plan); upload documents (ID or passport, CUT registration letter for students, proof of residence, plus optional sponsor letter or medical declaration with consent, each showing scanning, waiting for review, approved, or the reason it was rejected); then review, deposit and lease, with buttons to pay or sign. Try it by registering a new account, or sign in as `browsing` to start from step 4.

### Resident portal: `/portal`

A student's single page, refreshed automatically.

| Section                       | How it works                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| My home                       | Room and bed, outstanding balance, documents and open requests at a glance                                                                                                                                                                                                                                                                                                                                                      |
| Your next chapter             | The four steps (application, documents, deposit, lease and move-in) with the current one highlighted, review notes, the full application history, waiting-list offers to accept or decline, and withdrawal                                                                                                                                                                                                                      |
| Updates for you               | Plain-language notices for every change: document scanned or approved, invoice issued, payment confirmed or rejected, lease ready, request updated                                                                                                                                                                                                                                                                              |
| Your account                  | Every invoice (deposit, rent, utilities, penalties, other) with what is still owed, PDF invoices, statement and receipts. **Pay**: bank transfer with a scanned proof and reference, EcoCash or OneMoney (approve on your phone), or Paynow checkout (card, EcoCash, OneMoney). A proof is not a payment until Finance verifies it                                                                                              |
| Documents & agreements        | Upload ID or passport, registration letter, proof of residence, sponsor letter, medical declaration (with explicit consent) and payment proofs. Every file is type-checked, virus-scanned and encrypted, and shows its status and review reason. Read the issued agreement online, sign it electronically with your authenticator or upload a signed copy, then download the executed copy. Request a renewal, transfer or exit |
| A little help goes a long way | Log a maintenance request, complaint, compliment or support request with a photo. Each gets a reference, replies and status history; confirm a resolution or reopen it                                                                                                                                                                                                                                                          |
| Profile & security            | Contact verification status, emergency contact, data export and privacy requests, notification choices (email, SMS, WhatsApp), SMS sign-in codes, and sign out everywhere                                                                                                                                                                                                                                                       |

### Staff workspace: `/workspace/<section>`

Staff sign in with an authenticator code and see only the sections and properties their role allows; a property selector switches between properties.

| Section                    | Who                                       | How it works                                                                                                                                                                                                                                                                                 |
| -------------------------- | ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Overview                   | Admin, Property, Auditor                  | Occupancy, applications to review, open requests and capacity, a priorities list and the latest audited activity, named by person                                                                                                                                                            |
| Applications               | Admin, Accommodation                      | Queue with filters and search; assign a reviewer, set the stage, keep internal notes students never see; approve (needs approved documents and a live hold, then issues the deposit) or decline with a reason; waiting-list priority                                                         |
| Properties & rooms         | Admin, Property                           | Today's floor plan; buildings, floors, rooms and beds with status; block a bed for maintenance with a reason; add rooms; dated pricing rules by room, bed or term; publish a property                                                                                                        |
| Document review            | Admin, Accommodation, document reviewer   | Every upload with its scan result and version; open securely, approve or reject with a reason; retry a scan after a scanner outage. Medical declarations appear only in **Sensitive reviews** for the medical reviewer                                                                       |
| Finance & payments         | Admin, Finance, Auditor (read)            | Resident balances; issue invoices; record cash for independent verification; review bank proofs beside their reference (maker-checker: the person who records cannot approve); payment evidence and disputes; credits and refunds; collections, debtors and reconciliation with CSV export   |
| Leases & occupancy         | Admin, Accommodation, Property            | Issue the agreement from the approved template, review signed copies and execute or return them, check in (needs an executed lease, paid deposit and emergency contact), check out with an inspection note (bed goes to turnover), renewals and transfers, and approve new template versions |
| Requests & support         | Admin, Accommodation, Property, Caretaker | All requests with type, priority and due time; assign, reply, add staff-only notes and attachments, resolve. Overdue requests show their escalation: property manager first, then administration after 24 hours                                                                              |
| Integrations               | Admin                                     | Status and what each needs for Paynow, accounting/ERP, student information, property management, email, SMS, WhatsApp, e-signature and private storage; test the CSV exchange adapters; scoped, expiring API keys                                                                            |
| Reports                    | Admin, Property, Auditor                  | Occupancy and utilisation, revenue collected, outstanding rent, lease renewals, complaint trends, maintenance response times and collection performance, filtered by building, floor, room and period, with CSV export                                                                       |
| Security & audit           | Admin, Auditor                            | Security alerts to acknowledge and resolve; the **Locked accounts** queue with unlock and a recorded reason; the append-only audit record; undelivered messages with retry                                                                                                                   |
| Settings                   | Admin                                     | Property and organisation settings, staff invitations, document retention and legal holds, privacy requests, and **Active students for platform billing**: the count, amounts and CSV behind each semester invoice                                                                           |
| `/workspace/organisations` | Platform operator, organisation admin     | Organisation details, branding, Paynow merchant credentials, properties and staff grants                                                                                                                                                                                                     |

### Downloads and interfaces

PDF invoices, receipts and statements (`/api/financial/…`), private document downloads with an audit entry (`/api/documents/…`), CSV exports, the versioned API (`/api/v1/…`, OpenAPI description at `/api/v1/openapi`), the Paynow result address and a health check (`/api/health`).

## 4. A 20-minute walkthrough

1. **Public** (2 min): `/rooms`, change dates and category, show the floor plan and per-stay prices.
2. **Student journey** (5 min): sign in as `applicant-deposit` and show the steps, the deposit invoice and the payment choices. Sign in as `resident-01` and show the account, receipts, signed agreement and the escalated request.
3. **Admissions** (3 min): `accommodation` opens Applications and approves `applicant-review`, then opens Document review and approves or rejects one of `applicant-documents`' files.
4. **Finance** (4 min): `finance` approves `applicant-proof`'s deposit proof and `resident-09`'s rent proof, and shows debtors (`resident-11`, `resident-12`) and the reconciliation export.
5. **Leases and move-in** (2 min): `admin` executes `applicant-signed`'s lease and checks a resident in.
6. **Operations** (2 min): `caretaker` replies to and resolves a request; show the escalation on `resident-01`'s request.
7. **Oversight** (2 min): `admin` shows Reports, Security & audit (unlock `locked`), and the billing count in Settings. `medical` shows that only that role sees medical declarations.
