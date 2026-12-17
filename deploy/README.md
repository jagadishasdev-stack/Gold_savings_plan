# Production deployment

Prepared configuration, not a deployed service. Use a Linux host with Docker Compose, a domain pointing to it, and ports 80/443 open. The database and API ports are private to the Compose network. Caddy obtains TLS certificates automatically. See [Caddy reverse proxy documentation](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy).

1. Copy `.env.example` to `.env.production`, chmod 600, and populate the provider credentials. Generate each secret independently with `openssl rand -hex 48`. Use a hex DB password so the database URL needs no escaping. Set the domain without a URL scheme.
2. Validate without printing secrets: `docker compose --env-file .env.production -f compose.yml config --quiet`.
3. Back up an existing database before applying updates. Do not run the development seed or reset against production. For a new deployment, import the existing store database (including roles and the owner's global Super Admin account) using a protected transfer and a restore rehearsal first; the image applies migrations but does not create store data.
4. Build/start: `docker compose --env-file .env.production -f compose.yml up -d --build`. Check `/api/health`, login, tenant isolation, uploads and admin audit events.
5. Register the payment webhook URL from the API documentation with Razorpay and match the webhook secret. Verify signed payment and refund events with provider test credentials before enabling live payments. Verify MSG91 and SMTP with owner-approved recipients.
6. Set the mobile HTTPS API URL and EAS project/signing credentials before building the apps.

## Backups and restore

`./backup.sh /absolute/private/backups` makes a Postgres custom-format dump and uploads/export archive with checksums. It briefly stops the API to keep files and database consistent and restarts it even on failure. It never deletes old backups. Schedule it only after choosing an acceptable maintenance window. Protect backups as customer data; configure encrypted off-host copies, retention and failure alerts for the chosen hosting provider. Those external services are not yet configured.

Before relying on backups, restore into a separate isolated Compose project with outbound notifications disabled. Verify `shasum -a 256 -c SHA256SUMS`; inspect the dump with `pg_restore --list`; restore with `pg_restore --exit-on-error --no-owner --no-acl` into an empty database; extract files into the matching volumes and ensure node owns them. Run migrations, then verify customer/order/ledger counts, login and uploaded images. Never restore over the live database without a reviewed maintenance and rollback plan. No production restore has been performed by this work. The database part of this procedure (dump, checksum, list, restore into an empty database, migrate, verify counts, login and reconciliation) was rehearsed locally on 2026-10-02 with PostgreSQL 16. `backup.sh` itself has not been run against a Compose deployment.

No host, DNS changes, external messages, real charges, or app-store submissions have been made.
