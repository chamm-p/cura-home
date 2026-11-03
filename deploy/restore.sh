#!/usr/bin/env bash
# cura-home Restore — spielt ein Archiv aus backup.sh in diesen Stack ein.
#
#   ./restore.sh <backup.tar.gz>                   # mit Rückfrage
#   ./restore.sh -y <backup.tar.gz>                # ohne Rückfrage
#   ./restore.sh --use-backup-env <backup.tar.gz>  # .env aus dem Backup erzwingen
#
# Umzug auf einen neuen Rechner: Repo klonen, Backup-Archiv rüberkopieren,
# dann in deploy/ dieses Skript aufrufen. Fehlt deploy/.env, wird die .env aus
# dem Backup übernommen. ACHTUNG: ersetzt ALLE cura-home-Daten dieses Stacks.
set -euo pipefail

cd "$(dirname "$0")"

usage() {
  echo "Usage: $0 [-y] [--use-backup-env] <backup.tar.gz>" >&2
  exit 1
}
die() { echo "Fehler: $*" >&2; exit 1; }
envval() { grep -E "^$1=" "$2" | tail -1 | cut -d= -f2- || true; }

YES=0
USE_ENV=0
ARCHIVE=""
for arg in "$@"; do
  case "$arg" in
    -y | --yes) YES=1 ;;
    --use-backup-env) USE_ENV=1 ;;
    -h | --help) usage ;;
    -*) usage ;;
    *) ARCHIVE="$arg" ;;
  esac
done
[ -n "$ARCHIVE" ] || usage
[ -f "$ARCHIVE" ] || die "Archiv nicht gefunden: $ARCHIVE"

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
tar -C "$WORK" -xzf "$ARCHIVE"
SRC="$(find "$WORK" -mindepth 1 -maxdepth 1 -type d -name 'curahome-backup-*' | head -1)"
[ -n "$SRC" ] && [ -f "$SRC/db.sql" ] && [ -f "$SRC/uploads.tar.gz" ] && [ -f "$SRC/env" ] \
  || die "Kein gültiges cura-home-Backup."

echo "Backup-Inhalt:"
sed 's/^/  /' "$SRC/manifest.txt"
echo

# ─── .env ───
# Der ENCRYPTION_KEY muss zum Backup passen, sonst sind die gespeicherten
# API-Keys (LLM-Backends, Tavily) nicht mehr entschlüsselbar.
if [ ! -f .env ] || [ "$USE_ENV" = 1 ]; then
  if [ -f .env ]; then
    KEEP=".env.before-restore-$(date +%Y%m%d-%H%M%S)"
    cp .env "$KEEP"
    echo "→ Bisherige .env gesichert als deploy/$KEEP"
  fi
  (umask 077 && cp "$SRC/env" .env)
  echo "→ .env aus dem Backup übernommen."
elif [ "$(envval ENCRYPTION_KEY .env)" != "$(envval ENCRYPTION_KEY "$SRC/env")" ]; then
  die "ENCRYPTION_KEY in deploy/.env weicht vom Backup ab — gespeicherte API-Keys
  wären nicht mehr lesbar. Mit --use-backup-env die .env aus dem Backup übernehmen
  (die aktuelle wird vorher gesichert)."
else
  echo "→ Vorhandene .env wird beibehalten (ENCRYPTION_KEY passt)."
fi

if [ "$YES" != 1 ]; then
  printf "Alle cura-home-Daten in diesem Stack werden durch das Backup ersetzt. Fortfahren? [j/N] "
  read -r ans
  case "$ans" in j | J | y | Y) ;; *) echo "Abgebrochen."; exit 1 ;; esac
fi

echo "→ Images bauen (beim ersten Mal, v.a. auf einem NAS, gern 10–20 Minuten) …"
docker compose build

echo "→ Datenbank starten …"
docker compose up -d --wait db
docker compose stop backend frontend > /dev/null 2>&1 || true

echo "→ Datenbank einspielen …"
docker compose exec -T db sh -c \
  'psql -q -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "DROP SCHEMA public CASCADE; CREATE SCHEMA public;"'
docker compose exec -T db sh -c \
  'psql -q -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' \
  < "$SRC/db.sql" > /dev/null
# Passwort an die (ggf. neue) .env angleichen — ein bereits bestehendes
# DB-Volume behält sonst sein altes Passwort und das Backend käme nicht rein.
docker compose exec -T db sh -c \
  'echo "ALTER ROLE CURRENT_USER PASSWORD :'"'"'pw'"'"';" | psql -q -v ON_ERROR_STOP=1 -v pw="$POSTGRES_PASSWORD" -U "$POSTGRES_USER" -d "$POSTGRES_DB"'

echo "→ Fotos einspielen …"
docker compose run --rm --no-deps -T --entrypoint sh backend \
  -c 'find /app/uploads -mindepth 1 -delete && tar -C /app/uploads -xzf -' \
  < "$SRC/uploads.tar.gz"

echo "→ Stack starten (Migrationen laufen automatisch) …"
docker compose up -d --wait

PORT="${BACKEND_PORT:-$(envval BACKEND_PORT .env)}"
PORT="${PORT:-9615}"
# Backend braucht nach dem Start noch etwas (Migrationen, dann Uvicorn).
for _ in $(seq 1 45); do
  if curl -fsS "http://localhost:$PORT/api/health" > /dev/null 2>&1; then
    echo "✓ Restore abgeschlossen — Backend antwortet auf Port $PORT."
    exit 0
  fi
  sleep 2
done
echo "⚠ Restore eingespielt, aber /api/health antwortet nicht. Logs: docker compose logs backend" >&2
exit 1
