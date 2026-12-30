# cura-home

Web-App zur Erfassung des Haushaltsinventars: Hausbereiche anlegen, Objekte per
Smartphone-Kamera fotografieren, via Vision-LLM erkennen & benennen, Neupreis
(manuell oder per LLM/Websuche) erfassen, Inventarlisten drucken (PDF/Print) und
QR-Etiketten für Boxen/Schränke generieren & scannen.

Eigenständiger Stack, der bewährte Muster aus `../curai` wiederverwendet
(OIDC/Auth, OpenAI-kompatible LLM-Backends mit Vision, Settings, UI, Docker).

## Stack

- **Backend:** FastAPI · SQLAlchemy 2 async · PostgreSQL · Alembic · Authlib (OIDC) ·
  WeasyPrint (PDF) · qrcode
- **Frontend:** React 19 · Vite · TypeScript · Tailwind v4 · Radix UI · Zustand
- **Deploy:** Docker Compose (`db`, `backend`, `frontend`)

## Schnellstart

```bash
cd deploy
cp .env.example .env        # Secrets + OIDC ausfüllen (siehe unten)
docker compose up -d --build
```

- Frontend: http://localhost:9611
- Backend-API: http://localhost:9615/api/health
- Migrationen (`alembic upgrade head`) laufen beim Backend-Start automatisch.

### Secrets erzeugen

```bash
python3 -c "import secrets; print(secrets.token_hex(32))"                            # SECRET_KEY
python3 -c "import os,base64; print(base64.urlsafe_b64encode(os.urandom(32)).decode())"  # ENCRYPTION_KEY
```

### Backup, Restore & Umzug

`deploy/backup.sh` sichert Datenbank, Fotos und `.env` in **ein** Archiv
(`deploy/backups/curahome-backup-<zeit>.tar.gz`). Das Archiv enthält alle
Secrets — insbesondere den `ENCRYPTION_KEY`, ohne den gespeicherte API-Keys
nicht mehr lesbar sind — also sicher aufbewahren.

Umzug auf einen neuen Rechner:

```bash
# alter Rechner
cd deploy && ./backup.sh
# neuer Rechner (Docker installiert, Archiv rüberkopiert)
git clone git@github.com:chamm-p/cura-home.git && cd cura-home/deploy
./restore.sh /pfad/curahome-backup-<zeit>.tar.gz
```

Fehlt `deploy/.env`, übernimmt `restore.sh` die aus dem Backup. Existiert
schon eine mit anderem `ENCRYPTION_KEY`, bricht es ab (`--use-backup-env`
übernimmt dann die aus dem Backup und sichert die bisherige). Der Restore
ersetzt alle cura-home-Daten des Stacks; neuere Code-Versionen migrieren die
Datenbank beim Start automatisch. Ändert sich die Adresse, `PUBLIC_BASE_URL`,
`OIDC_REDIRECT_URI` (und die Redirect-URI im Keycloak-Client) anpassen.

### Keycloak-Client

Im Realm einen OIDC-Client anlegen (z.B. `cura-home`):

- **Access Type:** confidential (Client-Secret in `.env` → `OIDC_CLIENT_SECRET`)
- **Valid Redirect URIs:** `http://localhost:9611/login` (muss `OIDC_REDIRECT_URI` entsprechen)
- **Discovery-URL:** `https://<keycloak>/realms/<realm>` → `OIDC_DISCOVERY_URL`
- Optional Gruppen-Claim `groups` ins Token mappen; Admin-Gruppen in
  `OIDC_ADMIN_GROUPS` eintragen. Alternativ Bootstrap über `ADMIN_EMAILS`.

### Passwort-Login nur im lokalen Netz

Der `.env`-Login (`DEV_LOGIN_ENABLED=true`) funktioniert nur lokal, von außen ist
ausschließlich SSO möglich. Als lokal gilt:

- **Direktzugriff** auf den Stack (`http://<host>:9611`), also ohne Reverse-Proxy.
- Zugriff über den Reverse-Proxy von einer IP aus `LOCAL_LOGIN_NETWORKS` in
  `deploy/.env` (kommasepariert, IPs oder CIDR). Bei NAT-Hairpin gehört hier die
  eigene öffentliche IP hinein, z.B. `LOCAL_LOGIN_NETWORKS=203.0.113.10`.

Der Reverse-Proxy muss die echte Client-IP an `X-Forwarded-For` anhängen. Sieht er
selbst nur ein Docker-Gateway (z.B. `192.168.x.1`), darf dessen Netz nicht in die
Liste, sonst gelten alle Besucher als lokal. Die Ports 9611/9615 dürfen nicht aus
dem Internet erreichbar sein.

## Status / Roadmap

- **Phase 1 (fertig):** Docker-Stack, OIDC- + Dev-Login mit animiertem
  Loginscreen, Datenmodell + Migration, `/api/users/me`.
- **Phase 2 (fertig):** Bereiche-CRUD, Foto-Capture mit Vision-Erkennung,
  gefilterte Inventarliste (Bereich/unkatalogisiert/ohne Preis) mit Summen je
  Bereich + Total, LLM-Backend-Verwaltung (Admin-Settings).
- **Häuser/Sharing (fertig):** Bereiche & Objekte gehören zu einem Haus/Wohnung
  (`X-House-Id`-Scoping wie curai-Workspaces). Owner legt Häuser an und teilt sie
  per E-Mail mit bestehenden Usern (gleiche Inventar-Rechte; nur Owner verwaltet
  Mitglieder/löscht). Beim ersten Login wird „Mein Zuhause" auto-angelegt.
- **Phase 3 (offen):** Preis-Indikation (LLM/Websuche), PDF/Print-Export,
  QR-Etiketten + Scan, Custom Fields.

## Entwicklung (ohne Docker)

```bash
# Backend
cd backend && python3 -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt
export $(grep -v '^#' ../deploy/.env | xargs)   # oder Vars manuell setzen
alembic upgrade head
uvicorn app.main:app --reload --port 9615

# Frontend (Proxy zeigt auf :9615)
cd frontend && npm install && npm run dev
```

## Lizenz

MIT — siehe [LICENSE](LICENSE). Verwendete Open-Source-Abhängigkeiten und deren
Lizenzen sind in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) aufgeführt
(alle permissiv, MIT-kompatibel).
