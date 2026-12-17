# Remaining work

This file distinguishes implemented code from services that are actually live.

| Work item | Status | External dependency |
| --- | --- | --- |
| SMTP password-reset email | Implemented; unit tests pass; live delivery verification pending | SMTP account and verified sender |
| SMS OTP | MSG91 adapter exists; live verification pending | MSG91 credentials and approved template |
| Jewellery order online payments | Payment, verification, capture and refund services implemented; provider verification pending | Razorpay test verification and live account for activation |
| Push and WhatsApp notifications | Delivery adapters implemented; live delivery verification pending | Push credentials, WhatsApp Business and approved template |
| One mobile app with customer/admin entry points | Expo native screens implemented; typecheck and lint pass; advanced admin workflows remain web-only (see mobile/README.md) | Android/iOS signing and device testing |
| Production deployment and backups | Compose, Caddy and backup script prepared. Database-level restore rehearsed locally on 2026-10-02 (see below); the Compose backup script itself and a hosted deployment are not yet exercised | Hosting, domain, DNS access, Docker host |
| Browser and device acceptance tests | Browser: 16 Playwright acceptance tests pass (customer at phone size, admin at desktop size). Native device tests pending | Native tooling / devices for native tests |

Do not reset or reseed the working database: it contains the owner's Super Admin account.

## Completed on 2026-10-02 (acceptance testing and fixes)

| Item | What was done |
| --- | --- |
| Browser acceptance tests | `frontend/e2e` Playwright suite (`npm run test:e2e`) on its own reseeded `gold_savings_e2e_test` database, API on 4100 and web on 5174. Covers the customer journeys (OTP, registration, enrollment and payment, ledger, receipts, redemption, shop to order, Family Gold invite/accept/contribute) and admin journeys (sign-in, customer 360, gold rate publishing, feature control, CSV export, staff permissions), plus an error sweep of all 19 customer screens and every admin route and sidebar link |
| Bug: page transition remounts | The customer layout animated `<Outlet />` inside `AnimatePresence mode="wait"`, so the outgoing page briefly rendered the next route and a second instance mounted when the animation ended. Input in the first ~250 ms was lost; for example, an order placed right after opening checkout redirected to an empty cart. Each animated page now freezes its outlet |
| Bug: shop category counts | The category chips added subcategory counts to the parent's count, which already includes them ("Gold Jewellery 14" with 7 pieces). The chips now show the server count, which matches the filtered list |
| Bug: checkout redirect race | The empty-cart redirect no longer fires while an order request is in flight |
| Family maturity job | Extracted `matureDue(now)` from the hourly cron so that it can be tested. A new test covers single completion, audit, member notifications and closed contributions |
| Scheme creation test | Admin API test for permission, rule validation, duplicate code, draft visibility, publishing, enrollment, audit and tenant isolation |
| Logging route warning | nestjs-pino now uses the Express 5 wildcard (`*path`). The legacy-route warning at startup is gone |
| `THROTTLE_DISABLED` | Development/test-only switch used by the browser tests; the API refuses to start with it in production |
| Restore rehearsal (database level) | `pg_dump -Fc` → `shasum -c` → `pg_restore --list` → `pg_restore --exit-on-error --no-owner --no-acl` into an empty database → `prisma migrate deploy` (nothing pending). Row counts, ledger totals, enrollment/ledger balances (0 mismatches) and all 24 triggers were identical, and append-only triggers still rejected ledger edits. Staff login and financial reconciliation (individual and family) passed on the restored copy. Run against the disposable e2e database with local PostgreSQL 16, because Docker was not running |

Verification on 2026-10-02: backend 166 tests in 18 suites, frontend 19 unit tests, 16 browser acceptance tests (three consecutive clean full runs), and TypeScript checks and production builds for backend and frontend all pass.

## Completed on 2026-10-01 (family savings, reporting and reconciliation)

| Spec item | What was added |
| --- | --- |
| §13 mobile invitations | Invitees see mobile-targeted invitations in Family Gold and accept/decline in-app (`GET /family/invitations/pending`, `POST /family/invitations/:id/respond`), tenant-isolated |
| §18–19, §58–61 family UX | Stepwise family creation, richer family dashboard (KPIs, recent contributions, members), contribution screen with plan-derived quick amounts, milestone progress with the unlockable gift, one-time milestone celebration, post-creation invite prompt, share/QR download |
| §25, §49 reward attribution | `family_rewards.member_id`: per-contribution rewards name the contributing member |
| §27, §36–37 admin family | Cross-family Rewards (with fulfilment), Redemptions and Contributions pages; group detail summary, Notifications and Audit tabs |
| §35 combined savings | Customer home shows Individual / Family / Combined (`/me/dashboard` → `savings`); ledgers remain separate |
| §44 dashboard | Family KPIs: active groups, today/month family collection, pending rewards and redemptions, captures needing review |
| §45 daily / period reports | Individual vs family collection and family activity in daily summary, period reports and exports |
| §46 stored daily reports | Immutable `daily_report_snapshots`, nightly job with 7-day backfill, history/view/export/print UI |
| §52 reconciliation | Read-only `/admin/reconciliation` for individual enrollments (payments vs ledger vs cached totals) plus family totals; Finance → Financial reconciliation page |
| §56 notifications | Separate "Contribution successful" (payer) and "Contribution received" (other members); maturity-approaching reminder |

## Completed on 2026-10-01 (second pass)

| Spec item | What was added |
| --- | --- |
| §38, §64 reports | Individual savings, ledger, monthly, gold accumulation, family savings, family contributions, family members and family rewards reports, with status filters and permission-aware lists; family report adds new groups, reward cost and top contributing families |
| §24, §62 gifts | Gift branch and availability window, enforced when rewards are earned |
| §63 fulfilment | Delivered / collected step with required proof before fulfilment |
| §12 family roles | Owner can appoint managers who can invite |
| §6 schemes | Branch availability, customer visibility, gift benefits |
| §33–34 individual gold | Gold-weight accounting for individual schemes with historical rates on payments, ledger and receipts |
| §41 coupons | Checkout coupon codes with usage limits and concurrency-safe redemption |
| §42 homepage | Rewards and Testimonials sections; testimonials editor |
| §43 content | Family scheme terms document |
| §56 notifications | Opt-in daily gold-rate notice; individual maturity-approaching reminder |
| §77 admin sidebar | Store-level sidebar order and visibility |
| Mobile | Family Gold screens (list, invitations, create, detail with contribute/invite/redeem, rewards) and combined savings on home |

Not done: referral (§40) remains architecture-only by design. The mobile family screens pass TypeScript and Expo lint but have not been run on a device or simulator.

Known test flakiness: across the final full runs, two out of six had one unrelated failure each (a 400 on a feature toggle in `admin-control.e2e-spec.ts`, and a 60 s setup timeout in `family.e2e-spec.ts`). Neither reproduced in four further monitored runs; no lock waits or idle transactions were observed.

## Local verification — 2026-10-01 (after the work above)

- Backend: 164 tests in 18 suites (unit + PostgreSQL integration on `gold_savings_test`); see the flakiness note above.
- Frontend: 19 tests pass; TypeScript checks and production builds pass for backend and frontend. Mobile TypeScript and Expo lint pass.
- Migrations: all nine new migrations are additive and were applied to the local dev database with `prisma migrate deploy` (no reset, no reseed).
- New customer and admin screens were checked in a browser against a seeded copy of the test database.

## Earlier local verification — 2026-10-01

- Backend and frontend TypeScript checks passed.
- Backend and frontend production builds passed.
- Backend unit tests: 45 passed across 6 suites.
- Frontend tests: 15 passed across 4 files.
- Mobile TypeScript and Expo lint checks passed.
- These checks do not establish live provider delivery, database integration correctness, browser acceptance, or native device behavior.
