# Environment variables

Every variable the platform reads, ready to copy into the server's `.env` file (next to `compose.yaml`). Never commit this file. Values marked _secret_ are passwords or keys.

Generate each of the three encryption keys separately, with `openssl rand -hex 32` (64 hexadecimal characters each). Keep a secure copy: files and backups encrypted with a lost key cannot be recovered.

```dotenv
# ── Core (required) ─────────────────────────────────────────────────────
NODE_ENV="production"
# The exact public HTTPS address students use. Paynow and secure cookies need HTTPS.
APP_URL="https://legacyheights.example"
# PostgreSQL. With Neon, use the DIRECT host (without "-pooler"): migrations run on start.
DATABASE_URL="postgresql://USER:PASSWORD@HOST/DATABASE?sslmode=require"   # secret
DATA_KEY=""      # secret · openssl rand -hex 32 · encrypts codes and stored credentials
FILE_KEY=""      # secret · openssl rand -hex 32 · encrypts uploaded documents
BACKUP_KEY=""    # secret · openssl rand -hex 32 · encrypts backups
# Required by compose.yaml even with an external database (any long random value then).
LOCAL_DB_PASSWORD=""   # secret
TENANCY_MODE="dedicated"
LOCAL_DEMO="false"
RETENTION_EXECUTION_ENABLED="false"
# Set by compose.yaml for the containers; only needed when running without Docker.
STORAGE_ROOT=".data/private"
CLAMAV_HOST="127.0.0.1"
CLAMAV_PORT="3310"

# ── Email (Resend) ──────────────────────────────────────────────────────
RESEND_API_KEY=""                                   # secret
EMAIL_FROM="Legacy Heights <noreply@your-verified-domain>"
EMAIL_MONTHLY_LIMIT="3000"
EMAIL_DAILY_LIMIT="100"
EMAIL_IDENTITY_RESERVE="10"

# ── SMS (SMS Pop) · optional ───────────────────────────────────────────
SMSPOP_API_KEY=""                                   # secret
SMSPOP_SENDER_ID=""

# ── WhatsApp Business Cloud API · optional ─────────────────────────────
WHATSAPP_ACCESS_TOKEN=""                            # secret
WHATSAPP_PHONE_NUMBER_ID=""
WHATSAPP_TEMPLATE=""
WHATSAPP_TEMPLATE_LANGUAGE="en"

# ── Paynow (EcoCash, OneMoney, card) · optional until the merchant is set up
PAYNOW_MODE="disabled"            # "live" once the Fund's merchant details are entered
PAYNOW_INTEGRATION_ID=""
PAYNOW_INTEGRATION_KEY=""                           # secret
PAYNOW_CURRENCY="USD"
PAYNOW_HOLD_GRACE_MINUTES="20"

# ── Operations and billing ─────────────────────────────────────────────
SLA_SENIOR_ESCALATION_HOURS="24"
PLATFORM_RATE_MINOR="199"         # US cents per active student per month
HOSTING_MONTHLY_MINOR="10000"     # US cents per month
```

## What each one does

| Variable                                                             | Needed                    | Purpose                                                                                                   |
| -------------------------------------------------------------------- | ------------------------- | --------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`                                                           | Yes                       | `production` turns on secure cookies and production behaviour                                             |
| `APP_URL`                                                            | Yes                       | Public HTTPS address; used for redirects, links in messages and Paynow return addresses                   |
| `DATABASE_URL`                                                       | Yes                       | PostgreSQL connection. With Neon use the direct host and `sslmode=require`                                |
| `DATA_KEY`, `FILE_KEY`, `BACKUP_KEY`                                 | Yes                       | Three independent 32-byte keys for data, documents and backups                                            |
| `LOCAL_DB_PASSWORD`                                                  | With Docker               | Password of the bundled database; any random value when the database is external                          |
| `TENANCY_MODE`                                                       | Yes                       | Keep `dedicated` (one client per deployment)                                                              |
| `LOCAL_DEMO`                                                         | Yes                       | Keep `false` on any shared server; only local development seeding uses `true`                             |
| `RETENTION_EXECUTION_ENABLED`                                        | Yes                       | Keep `false` until a retention policy is approved                                                         |
| `STORAGE_ROOT`, `CLAMAV_HOST`, `CLAMAV_PORT`                         | Without Docker            | Encrypted file folder and the virus scanner's address. Compose sets these itself                          |
| `RESEND_API_KEY`, `EMAIL_FROM`                                       | For email                 | Resend key and a sender on a domain verified in Resend                                                    |
| `EMAIL_MONTHLY_LIMIT`, `EMAIL_DAILY_LIMIT`, `EMAIL_IDENTITY_RESERVE` | Optional                  | Included allowance (Harare days and months) and the reserve kept for sign-in codes                        |
| `SMSPOP_API_KEY`, `SMSPOP_SENDER_ID`                                 | For SMS                   | The Fund's SMS Pop account and approved sender name                                                       |
| `WHATSAPP_*`                                                         | For WhatsApp              | The Fund's WhatsApp Business number ID, access token and a Meta-approved template with one body parameter |
| `PAYNOW_*`                                                           | For card and mobile money | The Fund's Paynow integration ID and key, `PAYNOW_MODE=live`, currency `USD`                              |
| `PAYNOW_HOLD_GRACE_MINUTES`                                          | Optional                  | Extra minutes a hold gets, once, when the student starts paying                                           |
| `SLA_SENIOR_ESCALATION_HOURS`                                        | Optional                  | Hours after the response deadline before a request escalates to administration                            |
| `PLATFORM_RATE_MINOR`, `HOSTING_MONTHLY_MINOR`                       | Optional                  | Proposal prices used by the billing report                                                                |

Only for one-off commands, not the `.env` file: `DEMO_DATA=true` and `DEMO_DATABASE_CONFIRM=<database name>` for `npm run demo:data`; `BACKUP_DOCKER_CONTAINER` for running backups through a database container.

## Building behind a corporate proxy

The image build needs no extra certificates by default (it uses `infra/no-extra-ca.pem`, an empty file, so it works on Mac, Windows and Linux). Only if a proxy re-signs HTTPS traffic, run the build with `NODE_EXTRA_CA_CERTS=/path/to/the/proxy-ca.pem` set in the shell.

## Running with an external database (Neon)

```sh
docker compose -f compose.yaml -f compose.external-db.yaml up -d --build scanner web worker
```

This starts the scanner, the web app (port 3001 on the server's loopback interface, behind an HTTPS reverse proxy such as `infra/Caddyfile`) and the worker. The web container applies database migrations when it starts.
