#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "$0")"
backup_root="${1:?Usage: ./backup.sh /absolute/private/backup-directory}"
[[ "$backup_root" = /* ]] || { echo 'Use an absolute backup directory' >&2; exit 1; }
mkdir -p "$backup_root"
backup_dir="$(mktemp -d "$backup_root/backup-$(date -u +%Y%m%dT%H%M%SZ)-XXXXXX")"
compose=(docker compose --env-file .env.production -f compose.yml)
# Keep the API stopped while the database and uploaded files are captured together.
# Run during an announced maintenance window. The trap restarts it on failure too.
api_running="$("${compose[@]}" ps --status running -q api)"
[[ -n "$api_running" ]] || { echo 'API is not running; refusing to change its state' >&2; exit 1; }
trap '"${compose[@]}" start api >/dev/null' EXIT
"${compose[@]}" stop api
"${compose[@]}" exec -T db pg_dump -U gold -d gold_savings -Fc > "$backup_dir/database.dump.partial"
"${compose[@]}" run --rm --no-deps -T --entrypoint tar api -C /app -czf - uploads storage/exports > "$backup_dir/files.tar.gz.partial"
"${compose[@]}" exec -T db pg_restore --list < "$backup_dir/database.dump.partial" >/dev/null
tar -tzf "$backup_dir/files.tar.gz.partial" >/dev/null
mv "$backup_dir/database.dump.partial" "$backup_dir/database.dump"
mv "$backup_dir/files.tar.gz.partial" "$backup_dir/files.tar.gz"
(cd "$backup_dir" && shasum -a 256 database.dump files.tar.gz > SHA256SUMS)
echo "Backup completed: $backup_dir"
