# Hosting cost model

Planning estimate first dated 29 October 2026, corrected 30 November 2026, in US dollars. These are transparent budgeting assumptions, not supplier quotations, selected vendors or agreed regions.

**Correction (30 November 2026).** The earlier version of this model treated the hosting quote as US$100 a _year_ (about US$8.33 a month) and reported a large shortfall. Master proposal PR/MIPF/2026-03, sections 3 and 8, prices hosting at **US$100 a month** (US$600 a semester, US$1,200 a year), billed each semester. It also has the Fund pay its own SMS and WhatsApp providers directly and includes 3,000 emails a month. The tables below use those terms. The platform fee of US$1.99 per active student per month (US$11.94 a semester) is separate and covers licence, updates, maintenance, training and support.

## Assumptions

One dedicated client deployment; Next web and worker; PostgreSQL; ClamAV; encrypted private files and offsite backups; basic monitoring; monthly email allowance; two paid SMS messages per resident per month. Synthetic workload assumptions are 10% peak concurrent users, roughly 20 MB of retained source files per resident before versions/backups, and three retained encrypted file copies for budgeting. These are capacity inputs to test, not measured production demand or approved legal retention.

SMS is estimated at US$0.05/message solely for sensitivity analysis. Replace with the actual contracted Zimbabwe route/sender/tax tariff. Compute/database/storage/email amounts below are assumed monthly budget allowances. Geography, exchange rates, provider minimums, VAT/tax, storage versions, retention, traffic and availability requirements can change every amount. No free tier is assumed as a permanent production entitlement.

| Monthly direct cost assumption                 | 100 residents | 250 residents | 500 residents | 1,000 residents |
| ---------------------------------------------- | ------------: | ------------: | ------------: | --------------: |
| Web/worker/scanner compute                     |         20.00 |         30.00 |         50.00 |           80.00 |
| PostgreSQL compute/storage                     |         15.00 |         25.00 |         40.00 |           70.00 |
| Private files and offsite backup allowance     |          5.00 |          8.00 |         12.00 |           20.00 |
| Monitoring/log allowance                       |          5.00 |          8.00 |         12.00 |           20.00 |
| Email allowance (3,000 a month included)       |          5.00 |          5.00 |          8.00 |           12.00 |
| Subtotal                                       |         50.00 |         76.00 |        122.00 |          202.00 |
| Planning contingency: subtotal × 20%           |         10.00 |         15.20 |         24.40 |           40.40 |
| **Estimated direct monthly cost**              |     **60.00** |     **91.20** |    **146.40** |      **242.40** |
| Hosting fee (proposal: US$100 a month)         |        100.00 |        100.00 |        100.00 |          100.00 |
| **Hosting fee less direct cost, monthly**      |     **40.00** |      **8.80** |    **−46.40** |     **−142.40** |
| Platform fee: residents × US$1.99              |        199.00 |        497.50 |        995.00 |        1,990.00 |
| **Hosting and platform fees less direct cost** |    **239.00** |    **506.30** |    **948.60** |    **1,847.60** |

SMS and WhatsApp are not in the table: under the proposal the Fund opens, tops up and pays for those accounts itself, and Corelith marks nothing up. Emails above 3,000 a month are charged to the Fund at cost (from US$20 a month for up to 50,000). The platform enforces the included allowance (3,000 a month, 100 a day, Harare time) and holds a small daily reserve for sign-in and recovery codes.

Hosting alone stops covering direct cost somewhere between 250 and 500 residents. Together with the platform fee, every modelled size has a positive margin before staff time. This is a planning check, not a reason to change the client's price; the proposal holds both fees for the initial two-year term.

## Operational effort and exclusions

Assume 2/3/4/6 staff hours per month for 100/250/500/1,000 residents at an illustrative internal US$25/hour. This adds US$50/75/100/150 monthly, making total planning operations US$110/166.20/246.40/392.40 monthly against hosting and platform fees of US$299/597.50/1,095/2,090 monthly. Staff rates and service levels require agreement; this is not a support quote.

The model excludes development, independent penetration/accessibility testing, legal/DPO work, merchant transaction fees, external signature/KYC providers, payment disputes, premium support, dedicated disaster-recovery standby, cross-region replication, network egress over allowance, domain renewal and tax. Merchant fees should be modeled separately as verified transaction volume × contracted rate plus fixed per-transaction fees.

## Capacity and sensitivity checks

Initial sizing hypotheses are 2 vCPU/4 GB, 2 vCPU/8 GB, 4 vCPU/8–16 GB and 4–8 vCPU/16 GB across the four resident counts, shared among application/worker/scanner as approved by load tests. PostgreSQL/backup resources need their own budget. ClamAV and scrypt create real memory/CPU pressure; do not choose a tiny host from student count alone. Validate scanner peaks, concurrent authentication, database connection limits, monthly billing batches and export duration.

Raw file storage under the 20 MB assumption is approximately 2/5/10/20 GB; three copies total approximately 6/15/30/60 GB before extra versions, snapshots, databases and logs. If average files double, the variable storage component doubles. SMS volume affects the Fund's own provider bill, not this model. High availability and a tested shorter RPO/RTO need additional priced resources.

Before approval, obtain actual quotes in approved regions, measure representative peak/large-data load, confirm service/support objectives and compute total annual cost including contingency. Record the chosen design and any commercial decision in writing; the proposal's US$100 a month hosting and US$1.99 per active student per month remain the contracted prices.
