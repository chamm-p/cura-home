#!/usr/bin/env bash
# cura-home Backup — sichert Datenbank, Fotos und .env in EIN Archiv.
#
#   ./backup.sh                 # → deploy/backups/curahome-backup-<zeit>.tar.gz
#   ./backup.sh /pfad/zum/ziel  # anderes Zielverzeichnis
#
# Das Archiv enthält die .env mit allen Secrets (u.a. ENCRYPTION_KEY, ohne den
# gespeicherte API-Keys nicht mehr lesbar sind) — sicher aufbewahren.
# Wiederherstellen: ./restore.sh <archiv>
set -euo pipefail

cd "$(dirname "$0")"

OUT_DIR="${1:-./backups}"
TS="$(date +%Y%m%d-%H%M%S)"
NAME="curahome-backup-$TS"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
DIR="$WORK/$NAME"
mkdir -p "$DIR" "$OUT_DIR"

die() { echo "Fehler: $*" >&2; exit 1; }
psql_q() {
  docker compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tAc "$0"' "$1"
}

[ -f .env ] || die "deploy/.env fehlt."
docker compose ps --status running --services | grep -qx db \
  || die "DB-Container läuft nicht (vorher: docker compose up -d db)."

echo "→ Datenbank sichern …"
docker compose exec -T db sh -c \
  'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner --no-privileges' \
  > "$DIR/db.sql"
grep -q "CREATE TABLE" "$DIR/db.sql" || die "Datenbank-Dump ist leer."

echo "→ Fotos sichern …"
docker compose run --rm --no-deps -T --entrypoint sh backend \
  -c 'tar -C /app/uploads -czf - .' > "$DIR/uploads.tar.gz"
tar -tzf "$DIR/uploads.tar.gz" > /dev/null || die "Foto-Archiv ist defekt."

cp .env "$DIR/env"

{
  echo "created=$TS"
  echo "git_commit=$(git rev-parse --short HEAD 2>/dev/null || echo '?')"
  echo "alembic_revision=$(psql_q 'select version_num from alembic_version')"
  echo "users=$(psql_q 'select count(*) from users')"
  echo "houses=$(psql_q 'select count(*) from houses')"
  echo "areas=$(psql_q 'select count(*) from areas')"
  echo "items=$(psql_q 'select count(*) from items')"
  echo "photos=$(psql_q 'select count(*) from item_photos')"
  echo "upload_files=$(tar -tzf "$DIR/uploads.tar.gz" | grep -vc '/$' || true)"
} > "$DIR/manifest.txt"

ARCHIVE="$OUT_DIR/$NAME.tar.gz"
(umask 077 && tar -C "$WORK" -czf "$ARCHIVE" "$NAME")

echo
cat "$DIR/manifest.txt"
echo
echo "✓ Backup: $ARCHIVE ($(du -h "$ARCHIVE" | cut -f1))"
echo "  Enthält die .env mit allen Secrets — sicher aufbewahren."
