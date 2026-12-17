# Gold Savings — Jewellery Savings Scheme Platform

A multi-tenant platform for jewellery houses to run **gold savings schemes**: customers join a plan, pay monthly installments online, track a digital ledger and redeem their savings towards jewellery. Staff run everything from an admin console: customers, schemes, collections, gold rates, redemptions, reports and audit.

| Part | Stack |
|---|---|
| `backend/` | NestJS 11 · TypeScript · Prisma 6 · PostgreSQL 16 · JWT + rotating refresh tokens · Swagger |
| `frontend/` | React 19 · Vite 7 · TypeScript · Tailwind CSS 4 · shadcn-style Radix components · TanStack Query · React Hook Form + Zod · Recharts · Framer Motion |

The customer app (`/`) and the admin console (`/admin`) ship from one Vite project with separate layouts, sessions and lazily loaded route chunks. They share one design system.

---

## Contents

1. [Quick start](#quick-start)
2. [Architecture](#architecture)
3. [Environment variables](#environment-variables)
4. [Database, migrations & seed](#database-migrations--seed)
5. [Authentication flow](#authentication-flow)
6. [Payment flow](#payment-flow)
7. [Financial integrity rules](#financial-integrity-rules)
   - [Family savings](#family-savings)
   - [Reports, daily snapshots & reconciliation](#reports-daily-snapshots--reconciliation)
   - [Schemes, coupons and app control](#schemes-coupons-and-app-control)
8. [Multi-tenancy & RBAC](#multi-tenancy--rbac)
9. [White-label branding](#white-label-branding)
10. [API](#api)
11. [Testing](#testing)
12. [Production build & deployment](#production-build--deployment)
13. [Project structure](#project-structure)

---

## Quick start

Prerequisites: Node 20+, PostgreSQL 14+ (or Docker).

```bash
# 1. Install
npm run install:all

# 2. Configure
cp backend/.env.example backend/.env      # set DATABASE_URL and the four secrets
cp frontend/.env.example frontend/.env

# 3. Create the databases (dev + integration tests)
createdb gold_savings && createdb gold_savings_test

# 4. Migrate + seed demo data
npm run db:setup

# 5. Run (two terminals)
npm run dev:api      # http://localhost:4000  · Swagger at /api/docs
npm run dev:web      # http://localhost:5173  · admin at /admin
```

Or run everything with Docker: `docker compose up --build` (web on :8080, API on :4000).

### Demo logins (seed data, all fictional)

Sign-in is passwordless OTP. In development (`OTP_PROVIDER=console`) the code is printed in the API log **and** shown on the OTP screen, labelled "Development mode". The local `backend/.env` sets `OTP_DEV_FIXED_CODE=235689`, so **every development login uses `235689`**. The API refuses to start with this setting in production, and it is ignored by any real SMS provider.

| App | Mobile | Who |
|---|---|---|
| Customer `/login` | `9876543210` | Ananya Rao: one active plan (5/11 paid), one matured plan ready to redeem |
| Admin `/admin/login` | `rajesh@premiumjewellers.example` / `Gold@2026dev` | Tenant admin (full access), email + password |
| | `9000000002` | Tenant admin via mobile OTP |
| | `9000000003` | Branch admin, restricted to the Bangalore branch |
| | `9000000004` | Manager (refunds, gold rates, approvals) |
| | `9000000005` | Staff, restricted to Hosur (counter payments, no approvals) |
| | `9000000001` | Platform super admin |

Any other valid mobile number on the customer login goes through **Join Us** registration.

Every seeded console user also has a password (`Gold@2026dev`), signing in with `<firstname>@premiumjewellers.example` or the username `<firstname>` (`sunita`, `farhan`, `deepak`, `platform`). The seed disables **Shop** for customers of the Hosur branch to demonstrate a branch-level feature rule.

---

## Architecture

```
Browser ──► React SPA ──(/api, X-Store-Id)──► NestJS API ──► PostgreSQL
               │                                   │
               └── gateway checkout (Razorpay) ────┴──◄ signed webhooks
```

**Backend layering.** Controllers are thin. They validate DTOs and resolve the actor. Services hold the business logic. Prisma is the data-access layer. Every financial workflow runs inside a DB transaction with row locks. Cross-cutting pieces:

| Concern | Implementation |
|---|---|
| Auth / tenant / RBAC | Global `AuthGuard` resolves `Actor` (customer or staff + effective tenant + branch + permissions) |
| Response envelope | `ResponseInterceptor` → `{ success, data, message }` |
| Errors | `AllExceptionsFilter` → `{ success:false, message, code, errors, requestId }`; no stack traces or SQL leak to clients |
| Validation | Global `ValidationPipe` (whitelist + forbid unknown fields) → `VALIDATION_ERROR` with per-field messages |
| Logging | `nestjs-pino`: structured JSON with a request ID; auth headers, cookies, OTPs and tokens are redacted |
| Audit | `AuditService.record(tx, …)` writes in the same transaction as the change |
| Rate limiting | `@nestjs/throttler` globally, with stricter limits on OTP endpoints |
| Security headers | Helmet, strict CORS allow-list, `trust proxy`, cookie-parser |
| Jobs | `@nestjs/schedule`: payment reconciliation (5 min), maturity processing, payment reminders. All idempotent |

**Modules:** Auth, Users (and roles), Tenants, Branches, Customers (and `/me`), Schemes, Enrollments, Installments, Payments (gateways, settlement, webhooks, receipts), Transactions, Ledger (and adjustments, statements), GoldRates, Redemptions (and maturity), Notifications, Offers, Reports (and dashboard), AuditLogs, Settings (public config, policies, support), Jobs, Health.

**Frontend.** `src/features/*` holds one folder per domain (API hooks + pages). `src/components/ui` has the Radix-based primitives. `src/components/common` has the design system (AmountDisplay, GoldCard, StatCard, StatusBadge, ProgressRing, Timeline, OTPInput, FormField, SearchBar, FilterChips, Pagination, DataTable, EmptyState, ErrorState, skeletons, ConfirmationDialog…). `src/components/domain` has SchemeCard, GoldRateCard, TransactionCard, LedgerTable, InstallmentTimeline and PaymentMethodPicker. All colours are CSS-variable tokens (`src/index.css`).

---

## Environment variables

### Backend (`backend/.env`)

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string |
| `TEST_DATABASE_URL` | Integration-test database; its name **must end in `_test`** |
| `JWT_SECRET`, `JWT_REFRESH_SECRET` | Access / refresh token signing keys (≥ 32 chars in production) |
| `JWT_ACCESS_TTL`, `JWT_REFRESH_TTL_DAYS` | Defaults `15m` / `30` |
| `OTP_SECRET` | HMAC key used to hash OTPs at rest |
| `OTP_PROVIDER` | `console` (dev only) or `msg91` (+ `MSG91_AUTH_KEY`, `MSG91_TEMPLATE_ID`) |
| `OTP_TTL_SECONDS`, `OTP_MAX_ATTEMPTS`, `OTP_RESEND_COOLDOWN_SECONDS`, `OTP_MAX_SENDS_PER_HOUR` | OTP policy |
| `OTP_DEV_ECHO` | Echo the OTP in the API response (forced off unless `console` and not production) |
| `OTP_DEV_FIXED_CODE` | Development only: fixed 6-digit OTP for every login (e.g. `235689`). Honoured only with `OTP_PROVIDER=console`; startup fails if set in production |
| `PAYMENT_PROVIDER` | `sandbox` (dev only) or `razorpay` |
| `PAYMENT_GATEWAY_KEY`, `PAYMENT_GATEWAY_SECRET` | Gateway credentials (server-side only) |
| `PAYMENT_WEBHOOK_SECRET` | Webhook HMAC secret |
| `PAYMENT_ORDER_TTL_MINUTES` | Unpaid checkouts are reconciled and expired after this |
| `CORS_ORIGINS`, `APP_PUBLIC_URL`, `COOKIE_SAMESITE` | Web origin settings |
| `PORT`, `LOG_LEVEL`, `TZ_BUSINESS` | Runtime (business dates use `Asia/Kolkata`) |
| `THROTTLE_TTL_SECONDS`, `THROTTLE_LIMIT` | Global rate limit per IP (auth endpoints have stricter fixed limits) |
| `THROTTLE_DISABLED` | Development/test only: turns rate limiting off for the browser acceptance tests. Startup fails if set in production |

With `NODE_ENV=production` the API **refuses to start** if any secret is weak or a default, or if `PAYMENT_PROVIDER=sandbox` or `OTP_PROVIDER=console`.

### Frontend (`frontend/.env`), all public and never secret

| Variable | Purpose |
|---|---|
| `VITE_API_URL` | API base (`/api` uses the Vite proxy / same-origin nginx) |
| `VITE_STORE_ID` | Tenant slug sent as `X-Store-Id` |
| `VITE_BRANCH_ID` | Optional branch code for new registrations |
| `VITE_THEME_ID` | `ivory` · `rose` · `noir` |
| `VITE_STORE_NAME`, `VITE_LOGO_URL`, `VITE_LOGO_LIGHT_URL`, `VITE_PRIMARY_COLOR`, `VITE_SECONDARY_COLOR`, `VITE_SUPPORT_PHONE`, `VITE_WHATSAPP_NUMBER`, `VITE_WEBSITE_URL` | Fallback branding shown before `/public/config` loads |

`.env` files are git-ignored. Only `.env.example` is committed.

---

## Database, migrations & seed

53 tables (`backend/prisma/schema.prisma`). The admin control centre added products, product_images, product_categories, product_collections, product_variants, inventory, inventory_movements, carts, cart_items, wishlist_items, orders, order_items, order_addresses, order_status_history, banners, homepage_sections, app_features, app_feature_overrides, notification_campaigns and report_exports; staff sign-in, custom roles and offer discounts extend users, roles and offers. The original 33: tenants, branches, users, roles, permissions, role_permissions, user_roles, sessions, otp_challenges, customers, customer_addresses, schemes, scheme_benefits, scheme_terms, scheme_faqs, enrollments, installments, payments, payment_orders, payment_transactions, payment_webhooks, ledger_entries, ledger_adjustments, gold_rates, redemption_requests, offers, notifications, notification_preferences, support_requests, documents, audit_logs, app_settings, number_sequences.

```bash
cd backend
npm run prisma:migrate     # create/apply migrations in development
npm run prisma:deploy      # apply migrations (CI / production)
npm run db:seed            # reset & load demo data (development only; truncates seed tables)
npm run prisma:studio
```

Migration `20260929093900_integrity_guards` adds database-level protections (see below). `20261001070000_family_savings`, `…080000_family_refunds`, `…090000_flexible_contributions`, `…100000_daily_snapshots_reward_member`, `…110000_gift_availability`, `…120000_scheme_availability`, `…130000_individual_gold_accounting`, `…140000_coupons` and `…150000_notifications_family_terms` add family savings, flexible contributions, stored daily reports, gift availability, scheme branch/visibility, gold-weight accounting for individual schemes, checkout coupons and new notification/document types. Every one of these is **additive** (new tables, nullable or defaulted columns, constraints on new tables only), so `prisma migrate deploy` is safe on a database with live data. Never run `db:seed` or `db:reset` against a database you want to keep. The seed creates **Premium Jewellers** (Bangalore, Hosur, Kanakapura), four schemes (one draft), 47 fictional customers, about 330 payments with consistent ledgers, 90 days of sample gold rates, offers, policies, redemptions and a pending adjustment. It also creates a second tenant, **Heritage Gold House**, to demonstrate isolation.

---

## Authentication flow

```
POST /auth/send-otp    { mobile, audience: CUSTOMER|STAFF }   (X-Store-Id: <tenant slug>)
POST /auth/verify-otp  { mobile, otp, audience }
   ├─ registered   → { status: AUTHENTICATED, accessToken, profile } + httpOnly refresh cookie
   └─ new customer → { status: REGISTRATION_REQUIRED, registrationToken }
POST /auth/register    { registrationToken, fullName, email?, pincode? }  → AUTHENTICATED
POST /auth/refresh     { audience }   (cookie, or refreshToken in body for native apps)
POST /auth/logout      { audience }
```

- OTPs are 6 digits, HMAC-hashed at rest, valid for 5 minutes, limited to 5 attempts, single-use (atomic consume), with a 30 s resend cooldown and 5 sends per hour. Errors: `OTP_INVALID` (with remaining attempts), `OTP_EXPIRED`, `OTP_TOO_MANY_ATTEMPTS`, `OTP_RESEND_COOLDOWN` (with `retryAfter`), `CUSTOMER_BLOCKED`.
- Access tokens are 15-minute JWTs kept **in memory** only. Refresh tokens are JWTs bound to a `sessions` row (hash only), stored in an **httpOnly, path-scoped cookie** and **rotated on every use**. Replaying an old refresh token revokes the whole session family (theft detection).
- Staff logins never reveal whether a mobile number belongs to a user.
- Customer and staff sessions are independent (`gs_rt_customer` / `gs_rt_staff`).

---

## Payment flow

Business logic depends only on `PaymentGatewayService` (`backend/src/modules/payments/gateways/payment-gateway.ts`). Implementations: **`RazorpayGateway`** (Orders API, Checkout, webhooks, refunds) and **`SandboxGateway`** (development). Adding a provider means implementing the interface and registering it in `payments.module.ts`.

```
1. POST /installments/:id/pay   (Idempotency-Key header)
      → Payment (PaymentIntent) INITIATED → gateway order (PaymentOrder) → PENDING
      → returns public checkout params only (never secrets)
2. Customer pays in the gateway checkout (UPI / Card / Net Banking / Wallet)
3. Confirmation — any of these, all idempotent:
      a. Webhook  POST /payments/webhook      raw-body HMAC verified → PaymentWebhook stored once per event id
      b. Callback POST /payments/:id/verify   checkout signature verified AND payment re-fetched server-to-server
      c. Reconciliation job / status polling  asks the gateway for the order's payments
4. Settlement (one DB transaction, row-locked):
      verify amount & currency → PaymentTransaction (unique per gateway payment id)
      → Payment SUCCESS + receipt number → Installment PAID → LedgerEntry CREDIT (running balance)
      → Enrollment totals/status → notification → audit (PAYMENT_SUCCEEDED, INSTALLMENT_MARKED_PAID)
```

- **The frontend can never mark anything paid.** The status page only displays what the backend has verified, polling while pending.
- Statuses: `INITIATED → PENDING → SUCCESS | FAILED | CANCELLED`, then `REFUNDED`.
- Only one in-flight payment per installment (partial unique index), and installments are paid in order.
- Duplicate captures, amount mismatches or captures on already-settled installments are recorded and flagged `requiresAttention` for refund. The ledger is not touched.
- Refunds (`payments.refund`) go through the gateway and post a ledger **DEBIT** that reverses the installment.
- Counter payments (`POST /payments/counter`, `payments.record`) cover cash, POS, UPI QR or bank transfer at the showroom. They use the same settlement path and are audited under the staff member's name.
- **Sandbox:** the `/pay/:id` screen simulates checkout. The API then emits an HMAC-signed webhook that goes through exactly the production verification path. The API refuses to start with the sandbox in production.

### Going live with Razorpay

Set `PAYMENT_PROVIDER=razorpay`, `PAYMENT_GATEWAY_KEY`, `PAYMENT_GATEWAY_SECRET`, `PAYMENT_WEBHOOK_SECRET`. In the Razorpay dashboard, point a webhook at `https://<api-host>/api/payments/webhook` for `payment.captured`, `payment.failed`, `refund.processed` and `refund.failed`. The customer app loads Razorpay Checkout automatically when the API reports the razorpay provider.

---

## Financial integrity rules

- Money is `NUMERIC(14,2)` (gold rates `NUMERIC(12,2)`), handled with `Prisma.Decimal` and serialised as **strings**. Gateway amounts are converted to integer paise without floating point. The frontend only formats values; totals, benefits, schedules, progress and redemption amounts all come from the API.
- Every financial mutation runs in a transaction and locks the rows it depends on (`SELECT … FOR UPDATE`).
- **Database-enforced:** `ledger_entries`, `audit_logs` and `gold_rates` are append-only (UPDATE/DELETE raise errors). Webhook payloads are immutable. Payments, installments and enrollments cannot be deleted. CHECK constraints forbid negative money and balances. A partial unique index allows only one open redemption per enrollment.
- Corrections use a **maker-checker** adjustment workflow: a new ledger entry, approved by a *different* user.
- Gold-rate edits never overwrite history. A correction is a new row that supersedes the old one.
- Enrollments snapshot the scheme terms and benefits the customer accepted (with the terms version). Later scheme edits apply only to new enrollments.
- Gap-free, per-tenant document numbers (`CUS-`, `ENR-`, `RCP-`, `LED-`, `RDM-`) come from `number_sequences`.

---

## Family savings

A family group is a **separate savings account** shared by several customers. It never mixes with a member's individual enrollments: the home screen shows *Individual*, *Family* and a display-only *Combined* total, but the ledgers stay apart.

**Plans and rules.** Staff publish *family plans* (Admin → Family Gold → Family plans) on top of a scheme: minimum/maximum members, minimum/maximum amount per contribution, duration, optional target and milestones, accounting mode, redemption authorization and branch availability. Nothing is hard-coded. When a family is created the plan is **snapshotted** onto the group (`rules_snapshot`); later plan edits only affect new groups.

**Creating a family.** Customer → Family Gold → *Start a family savings plan*: family type (Joint / Immediate, a display category with no legal meaning) → family name → plan and showroom → review and accept terms. The group gets a code like `FAM-2026-4CECD9177BF0`; the creator becomes `OWNER`.

**Invitations.** Only the owner can invite. Each invitation is a 32-byte random token stored as a SHA-256 hash, single use, revocable and valid for 72 hours. It can be shared as a link or QR code (which contains only the token). If a mobile number is given, only the customer with that OTP-verified mobile *in the same store* can accept, and the invitation also appears in their Family Gold page (`GET /family/invitations/pending`). Accepting attaches the existing customer account; it never creates a duplicate. A family ID alone is never enough to join. Member limits are re-checked under the group lock.

**Roles and privacy.** `OWNER` invites, renames, removes members and requests redemption; `MEMBER` contributes, sees the family ledger, their own history and rewards. Nobody can remove the owner. Members see each other's **name, amount, date and status only**, never mobile, email, address or payment details. A member who leaves (`LEFT`) or is removed (`REMOVED`) keeps read access to their own contributions; their past contributions stay in the family balance and are never deleted.

**Contributions.** Any active member can contribute any amount within the plan limits, any number of times (`FAMILY_SHARED` flexible model). Contributions open once the plan's minimum number of members is active. The flow is the same as individual payments: create gateway order → customer pays → signed webhook / verified checkout signature → idempotency check → one DB transaction that locks the group, records the capture, creates the immutable `family_contribution` (with the contributor), appends a `family_ledger_entries` row, updates the cached balance, evaluates rewards and notifies. The payer gets *Contribution successful*; the other members get *<name> contributed ₹…*. The frontend's success state is never trusted.

**Idempotency and concurrency.** Unique gateway order ID, unique provider payment ID per capture, unique `(member, idempotency key)` and unique webhook event ID. A second delivery of the same event is a no-op; a duplicate or late capture is stored as *requires attention* and refunded by staff, never credited twice. All settlement serialises on `SELECT … FOR UPDATE` of the group row, so simultaneous payments by several members are all applied exactly once (covered by tests).

**Money vs gold.** `MONEY_SAVINGS` records rupees only. `GOLD_WEIGHT_ACCUMULATION` quotes the latest published rate for the plan's purity **when the order is created** and stores amount, rate, purity, weight (6 decimals, rounded down) and rate timestamp on the contribution. Historical contributions are never revalued at today's rate.

**Balances.** `family_ledger_entries` (contribution, refund, redemption) is the source of truth; `family_groups.balance` / `gold_balance` are caches written in the same transaction. Contributions, captures, ledger entries and fulfillment records are protected by database triggers (no UPDATE/DELETE).

**Roles.** `OWNER` can promote a member to `MANAGER` (and back). A manager may invite members and manage invitations, but cannot rename the family, remove members or request redemption.

**Rewards.** Staff manage a gift inventory (type, value, SKU, image, stock, back-order switch, optional branch and availability dates) and reward rules per plan: `CONTRIBUTION` (per qualifying payment, attributed to the contributing member), `MILESTONE`, `MONTHLY` (minimum amount, number of contributions, active members, consecutive months, evaluated in IST months), `MATURITY`, `FESTIVAL` (date window) and `ANNIVERSARY`. Every verified contribution (and maturity) is evaluated; a `(group, rule, period)` unique key prevents duplicates, and stock is decremented under a row lock so rewards are not earned beyond stock unless back-order is allowed. A gift limited to one branch, or outside its own date window, is never awarded. Fulfilment moves `EARNED → PENDING → APPROVED → PREPARED → DELIVERED (delivered or collected) → FULFILLED` (or `CANCELLED`/`EXPIRED`), recording staff, branch and notes, with a proof reference required at delivery and fulfilment (Admin → Family rewards).

**Milestones.** The family dashboard shows progress to the next milestone and the gift a milestone rule unlocks there; reaching a milestone shows a one-time celebration on that device.

**Maturity and redemption.** Seven days before maturity every member gets a reminder; at maturity the group becomes `COMPLETED` and maturity rewards are evaluated. The owner requests redemption; required consent follows the snapshotted mode: `OWNER_ONLY`, `ALL_MEMBERS`, `CONFIGURABLE` (a percentage of active members) or `ADMIN_APPROVAL`. Staff then approve and complete with a showroom invoice reference, which posts a redemption ledger entry. Members cannot leave or be removed while a redemption is open.

**Feature switch.** With the `FAMILY_SAVINGS` feature disabled (globally or per branch), the menu, home section and routes disappear and every customer `/family` API returns 403. Staff access is unaffected.

---

## Reports, daily snapshots & reconciliation

- **Report centre** (Admin → Reports → Report center) covers collections, payments, pending payments, installments, individual savings, ledger, monthly, customers, schemes, redemptions, branches, gold rates, family savings, family contributions, family members, family rewards, gold accumulation (individual and family conversions with the historical rate), orders, products, inventory and audit. Every report has date, branch, scheme and search filters (and status where it applies) and CSV / background Excel / PDF export. Family and ledger reports also need `family.read` / `ledger.read`; staff only see report types they may run.

- **Daily / period reports** (Admin → Reports) split collection into individual and family, and list family groups created, members joined, family contributions and refunds, rewards earned/fulfilled and family redemptions. Family payments have no payment method, so a method filter excludes them (the response flags this).
- **Stored daily reports.** At 00:45 IST a job stores an immutable summary of each completed business day per store (`daily_report_snapshots`), backfilling up to 7 missed days. A stored report is never recalculated, so later refunds or corrections cannot change a report already issued. Staff with tenant-wide access can view, export (PDF/Excel/CSV), print, or store a missing past day; an existing snapshot is never replaced.
- **Financial reconciliation** (Admin → Finance → Financial reconciliation, `GET /admin/reconciliation`) compares applied payments vs ledger contributions vs enrollment `total_paid`, ledger net vs cached balance per enrollment (discrepancies first), unapplied receipts, and family captures vs contributions vs family ledger vs cached balances. Per-family detail is under Family Gold → Reconciliation. Reconciliation is read-only; differences are corrected with maker-checker adjustments or refunds.

---

## Schemes, coupons and app control

- **Scheme availability.** A scheme can be limited to chosen branches and hidden from the customer app (counter enrollment only). Customers only see schemes offered at their branch, and enrollment at any other branch is refused.
- **Gold-weight accounting for individual schemes.** A scheme is `MONEY_SAVINGS` or `GOLD_WEIGHT_ACCUMULATION` with a purity; the choice is snapshotted on each enrollment. Every payment quotes the published rate when it is created (no published rate → payment refused); settlement credits `amount ÷ rate` grams (6 decimals, rounded down) on the payment and ledger entry, refunds reverse it, and redemption clears it. Monetary benefits and adjustments stay in rupees. Receipts print the rate, its time and the grams; reconciliation checks ledger gold against cached gold balances.
- **Gift benefits.** A `GIFT` scheme benefit describes a gift and its value; it is shown to customers and never credited as money.
- **Coupons** (Admin → Ecommerce → Coupons). Code, percent or flat discount, optional maximum, minimum order, validity window, total and per-customer limits. A coupon applies after automatic offers, in whole rupees. Checkout locks the coupon row and counts non-cancelled orders, so concurrent orders cannot exceed the limits and a cancelled order frees its use. Customers preview a code on the checkout page.
- **Homepage.** New sections: *Family rewards* (hidden until a reward is earned) and *Testimonials*, managed under App control → Content & Policies.
- **Admin sidebar** (App control → Admin Sidebar). Reorder groups and hide pages for the whole store. Pages remain permission-protected and reachable by link; the sidebar page itself cannot be hidden.
- **Notifications.** Customers who opt in get one gold-rate notice per day when rates are published; individual savers get a reminder in the week before maturity (family groups already had one). *Family scheme terms* can be published as a customer document.

---

## Multi-tenancy & RBAC

- Every tenant-owned row has `tenant_id`, and every query is scoped by `scopeOf(actor)` → `{ tenantId, branchId?, customerId? }`. Customers only see their own data. Branch-level staff only see their branch.
- Authenticated requests take the tenant from the verified token. The `X-Store-Id` header only identifies the store for anonymous calls (login, public catalogue). A spoofed header cannot cross tenants, and this is covered by tests.
- Platform `SUPER_ADMIN` users choose a tenant per request with `X-Tenant-ID`.
- Roles are `SUPER_ADMIN`, `TENANT_ADMIN`, `BRANCH_ADMIN`, `MANAGER`, `STAFF` and `CUSTOMER`. There are 39 permissions (`customers.read`, `payments.refund`, `gold_rates.manage`, `redemptions.approve`, `reports.export`, …) defined in `backend/src/common/rbac.ts` and enforced with `@RequirePermissions()`. Ordinary staff creation only assigns roles ranked below the caller; the dedicated Create admin flow allows an unrestricted store admin to add another admin to the same store.

---

## White-label branding

Nothing in the UI hard-codes the jeweller's name. `APP_CONFIG` (`frontend/src/config/app.config.ts`) provides `STORE_NAME`, `STORE_ID`, `BRANCH_ID`, `THEME_ID`, `LOGO_URL`, `PRIMARY_COLOR`, `SECONDARY_COLOR`, `SUPPORT_PHONE`, `WHATSAPP_NUMBER` and `WEBSITE_URL` at build time. At runtime `GET /public/config` overlays the tenant's settings (edited in **Admin → Settings**): name, logo, an optional light logo for dark backgrounds (hero photos, the admin sidebar), brand colour, theme, contacts, social links, branches and policies. The brand colour and theme are applied through CSS variables. For a deep brand colour (relative luminance below 0.18, such as maroon) the theme switches text on brand buttons to white and uses a warm gold (`--brand-on-night`) for accents on dark surfaces.

The current store is **Rajesh Jewellery Mart** (tenant slug `premium-jewellers`, kept so existing clients and `X-Store-Id` values keep working). Its assets live in `frontend/public/brand/`: `rajesh-logo.png` (full lockup), `rajesh-mark.png` (RJ monogram), `-light` variants for dark backgrounds, `favicon-64.png` and `apple-touch-icon.png`. The Expo app's icon, adaptive icon, splash and welcome-screen logo in `mobile/assets/` come from the same artwork.

Photography in `frontend/public/images` is from Unsplash (see `CREDITS.md`). Replace it with the jeweller's own product shots before launch.

---

## API

- Swagger UI: `http://localhost:4000/api/docs` (disabled in production), JSON at `/api/docs-json`.
- Every response uses `{ success, data, message }`. Lists return `data: { items, meta: { page, limit, total, totalPages } }` and accept `page`, `limit` (≤ 100), `search`, `order` plus resource filters.
- Key endpoints: `/auth/*`, `/me`, `/me/dashboard`, `/schemes` (+ `/:id/quote`), `/enrollments`, `/installments` (+ `/:id/pay`), `/payments` (`/create`, `/webhook`, `/counter`, `/:id/verify`, `/:id/refund`, `/:id/receipt`, `/:id/receipt.pdf`), `/transactions`, `/ledger` (+ `/statement`, `/adjustments`), `/gold-rates` (+ `/current`), `/redemptions` (+ `/quote/:enrollmentId`), `/notifications`, `/offers`, `/branches`, `/customers`, `/users`, `/roles`, `/tenants`, `/settings`, `/public/config`, `/public/documents/:kind`, `/support-requests`, `/audit-logs`, `/admin/dashboard`, `/admin/reports/:type` (+ `/export` CSV), `/health`.

---

## Admin control centre

The console (`/admin`) is the control room for the whole business. Its sidebar follows the permissions of the signed-in user.

### Multiple admins in one store

- From **Dashboard → Create admin** or **Admins & Staff → Create admin**, enter the person's name, mobile number and email (all required). Each person receives a separate store-admin account; no password is needed for OTP access.
- `/admin/login` opens mobile OTP sign-in by default. A registered admin verifies their mobile OTP to enter the dashboard. Email/password sign-in remains available for accounts with a password. The development console OTP provider displays the code; live SMS requires the configured SMS provider.
- Only an unrestricted tenant admin or platform super admin can use `POST /users/admins`. The server fixes the role to `TENANT_ADMIN` and the tenant to the caller's effective store. Mobile numbers and emails must be unique within the store. The ordinary staff creation route retains its lower-rank restriction.
- **Recent admin activity** on the dashboard refreshes every 15 seconds. **Admin Activity** provides admin, entity, activity-type and date filters. Records show the actor name and unique ID, action, timestamp in IST (including seconds), and before/after values where recorded. Existing audit history is preserved; support status changes and media uploads are also audited.
- Integration coverage in `admin-team.e2e-spec.ts` verifies five admins in one store, OTP dashboard access, validation, duplicate contacts, permission boundaries, individual attribution, support updates, and tenant isolation.

| Area | What it does |
|---|---|
| **Sign-in** | Email/username + password (scrypt, 5-attempt lockout for 15 min, "remember me" = 30-day cookie, otherwise browser-session), forgot/reset password (single-use 30-min link), or mobile OTP. Auto sign-out after `admin_idle_timeout_minutes` of inactivity (default 30), enforced in the browser and again when the token is refreshed. |
| **Dashboard** | KPI tiles, daily collection chart (today / yesterday / 7 / 30 days), failed payments, catalogue and promotion health, which app features are on. Polls every 30–60 s. |
| **Global search** | Ctrl/⌘ K: customer name, mobile, customer ID, enrollment, receipt / gateway transaction / payment ID, order number, product SKU. |
| **Alerts** | Bell menu derived live from the data: failed-payment spikes, payments needing refunds, overdue installments, new redemptions and orders, returns, low / out of stock, open support requests, webhook / export / campaign failures. |
| **Customers** | List, Customer 360° (overview, schemes, installments, payments, ledger, orders, redemptions, notifications, activity), customer activity feed. |
| **Ecommerce** | Products (rate-linked or fixed pricing, images with drag-to-reorder and main image, video, sizes/variants, flags, visibility), admin-defined categories (two levels) and collections, inventory with an append-only stock history, orders with an enforced status workflow, offers with automatic discounts per category. |
| **Marketing** | Banners (scheduled, prioritised, mobile/desktop images) and notification campaigns targeted at all / selected customers / a branch / a scheme / overdue / upcoming installments, sent now or scheduled, with image and deep link. |
| **Reports** | Daily business report (PDF, Excel, CSV, print), daily/weekly/monthly/yearly comparison, report center (13 reports with filters, search and pagination), background exports under **Downloads** (CSV / XLSX / PDF, kept 7 days). |
| **App control** | Feature visibility (Visible / Hidden / Disabled, per tenant and per branch), navigation (bottom bar vs "More", labels, order), homepage sections (on/off, drag to reorder), app configuration (branding, logo, shop label, default branch, payment methods, idle timeout), content and policies (versioned). |
| **System** | Branches, users (password, username, unlock), roles & permissions (custom tenant roles built from permissions you hold), audit logs. |

### Customer app features are enforced on the server

`GET /app-config` returns the store, the feature map (`{ "home": true, "shop": false, … }`), navigation, homepage sections and live banners; the customer app builds its menu, routes and home screen from it and refreshes it in the background, so admin changes need no new build. Routes of a disabled feature show "not available", and every customer-facing API behind that feature (for example `GET /shop/products`) answers `403 FEATURE_DISABLED` via a global `FeatureGuard` (`@RequireFeature('SHOP')`). Staff are never blocked. Core features (Home, Profile) cannot be disabled.

### Ecommerce rules

- Customers see a product only when it is **Active** and **visible**. The last unit selling flips it to *Out of stock*; restocking flips it back.
- Prices are always computed on the server. Rate-linked gold jewellery = net weight × latest gold rate + wastage % + making + stones + other, plus GST, in whole rupees; publishing a gold rate reprices them. Offer discounts (percentage or flat, by category or product) are applied automatically and rounded to whole rupees.
- Checkout locks the cart row (a double submit cannot create two orders), re-prices every line, decrements stock under row locks (two buyers cannot get the last piece), empties the cart and notifies the customer. Payment is collected at the showroom and recorded by staff (`orders.update` + `payments.record`); an order cannot be marked delivered before it is paid. Cancelling or receiving a return puts stock back.
- `order_status_history` and `inventory_movements` are append-only (DB triggers); orders cannot be deleted.

### New permissions

`dashboard.view`, `products.read|create|update|delete`, `inventory.manage`, `orders.read|update`, `banners.manage`, `content.manage`, `app_features.read|update`, `roles.manage`. Existing databases receive them on startup (`RbacSyncService`, additive only).

## Testing

```bash
npm test                                  # everything
cd backend && npm run test:unit           # unit/controller tests
cd backend && npm run test:integration    # integration tests against gold_savings_test
cd frontend && npm test                   # component/utility tests (Vitest + Testing Library)
cd frontend && npm run test:e2e           # browser acceptance tests (Playwright)
```

As of 2026-10-02: 166 backend tests in 18 suites, 19 frontend unit tests and 16 browser acceptance tests. `completion.e2e-spec.ts` covers the report centre and its permissions, gift availability, the delivered step, the family manager role, scheme branch availability and visibility, gift benefits, individual gold accounting (quote, historical rate, refund, reconciliation), testimonials, homepage sections, the admin sidebar, coupons (limits, cancellation, concurrent checkouts), family terms, gold-rate notices and maturity reminders. `family.e2e-spec.ts` covers plan permissions, tenant isolation, single-use invitations, concurrent member payments, duplicate webhooks, monthly rewards and stock, refunds, gold-rate retention, departed members and consent-based redemption. `family-operations.e2e-spec.ts` covers in-app mobile invitations across tenants, per-member reward attribution, payer/family notifications, admin cross-family lists and audit trail, family figures in the daily/period reports, dashboard and customer home, immutable daily snapshots, reconciliation discrepancy detection and maturity reminders. `flexible.e2e-spec.ts` covers flexible individual contributions.

`commerce.e2e-spec.ts` covers server-side pricing, drafts and visibility, variants and stock movements, checkout, a concurrent race for the last piece, the order workflow and its immutable history, and tenant isolation of the catalogue. `admin-control.e2e-spec.ts` covers password sign-in, lockout and reset, feature disabling (menu and API), hidden features, branch overrides, homepage/navigation rules, custom roles and global search.

`security.e2e-spec.ts` also covers admin scheme creation (permission, rule validation, duplicate code, draft hidden until published, enrollment, audit, tenant isolation). `family-operations.e2e-spec.ts` also covers the family maturity job (completes once, audited, members notified, contributions closed).

Integration suites boot the real Nest app against PostgreSQL. They cover OTP login and registration (invalid, expired, locked and reused codes, blocked customers), refresh rotation and theft detection, enrollment schedules and terms snapshots, payment success and failure, forged and amount-mismatched webhooks, webhook idempotency including concurrent delivery, idempotency keys, refunds, maker-checker adjustments, maturity benefit credit and the full redemption workflow, RBAC and privilege escalation, branch scoping, tenant isolation, and the database immutability triggers.

### Browser acceptance tests

`frontend/e2e` drives Chromium through the real API with Playwright. `npm run test:e2e` starts its own stack, so a running development stack is not affected:

- `e2e/start-api.mjs` migrates and **reseeds** `gold_savings_e2e_test` (override with `E2E_DATABASE_URL`; the script refuses any database whose name does not end in `_test`), builds the API and serves it on port 4100 with development OTP, the sandbox gateway and `THROTTLE_DISABLED=true`.
- Vite serves the SPA on port 5174 and proxies `/api` to it.
- Customer tests run at phone size (Pixel 7) and cover OTP login, Join Us registration, scheme enrollment with first payment, ledger and transactions, paying the next installment and its receipt, redemption requests, product → cart → checkout → order, Family Gold (create a group, invite by mobile, in-app acceptance, member contribution, shared balance), and an error sweep of every customer screen.
- Admin tests run at 1440×900 and cover password sign-in and rejection, an error sweep of every admin route and sidebar link, customer search and the 360° view, publishing a gold rate, disabling and restoring a customer feature (the API returns `FEATURE_DISABLED`), the daily report CSV export, and branch staff permissions.

Prerequisites: PostgreSQL reachable as in `backend/.env`, and a Chromium for Playwright (`npx playwright install chromium` once). `E2E_REUSE=1` reuses servers already running on 4100/5174 (no reseed), which is useful while writing tests. Failure screenshots and traces go to `frontend/test-results/`.

---

## Production build & deployment

```bash
npm run build                        # backend → backend/dist, frontend → frontend/dist
cd backend && npm run prisma:deploy  # apply migrations
node backend/dist/main.js
```

**Containers:** `backend/Dockerfile` runs `prisma migrate deploy` before starting. `frontend/Dockerfile` builds the SPA into nginx (`frontend/nginx.conf` serves it with SPA fallback, long-cache assets and an `/api` reverse proxy).

Production checklist:

1. Serve the SPA and `/api` from the **same site** (nginx proxy as provided). If they must be on different sites, set `COOKIE_SAMESITE=none` (HTTPS required) and `CORS_ORIGINS`.
2. Generate strong secrets (`node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`) and keep them in a secret manager. Never ship them to the frontend.
3. `PAYMENT_PROVIDER=razorpay`, `OTP_PROVIDER=msg91` (DLT-approved template), `NODE_ENV=production`.
4. Run PostgreSQL with automated backups and point-in-time recovery. Give the app role no `TRUNCATE`/`ALTER` rights, so the append-only triggers cannot be bypassed.
5. Put the `uploads/` directory on persistent storage (or swap in object storage).
6. Run a single scheduler instance, or keep the default. All jobs are idempotent, so multiple instances are safe but redundant.
7. Replace the template policy documents in **Admin → Settings → Policies** with legally reviewed versions.

---

## Project structure

```
backend/
  prisma/            schema.prisma · migrations/ · seed.ts
  src/
    common/          actor & request context · guards · decorators · filters · interceptors · rbac · utils (money, dates, csv)
    config/          validated configuration
    prisma/          PrismaService · SequenceService
    modules/         auth · customers · schemes · enrollments · installments · payments · ledger · transactions
                     gold-rates · redemptions · notifications · offers · branches · users · tenants · reports
                     audit-logs · settings · jobs · health
  test/              integration suites + fixtures
frontend/
  src/
    api/             axios clients (customer / staff / public) · errors · query client
    components/      ui/ (primitives) · common/ (design system) · domain/ (jewellery-savings components)
    config/          APP_CONFIG · theming
    features/        auth · dashboard · schemes · savings · payments · transactions · ledger · gold-rates
                     notifications · profile · redemption · offers · admin/
    hooks/ layouts/ routes/ schemas/ store/ types/ utils/ constants/
```
