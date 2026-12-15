# Studently operations runbook

One Ubuntu VPS, nginx in front, deployed by hand. `backend/` and `frontend/` are separate (own lockfile, own `node_modules`). Migrations: see [MIGRATIONS.md](./MIGRATIONS.md) (run by the user, in the documented order; never from this runbook).

## 1. Server layout (assumptions)

| Thing | Path / value |
|---|---|
| Repo checkout | `/var/www/istudent` (so `/var/www/istudent/backend`, `/var/www/istudent/frontend`) |
| Backend | `node app.js` in `backend/` (loads `.env` with dotenv, requires `./dist/app.js`), port 5000 |
| Web | `node server.js` in `frontend/` (custom Next server, needs `NODE_ENV=production`), port 3000 on 127.0.0.1 |
| Process manager | pm2, file `ecosystem.config.js` at the repo root (`studently-backend`, `studently-web`) |
| pm2 logs | `/var/log/studently/` (create once: `sudo mkdir -p /var/log/studently && sudo chown $USER /var/log/studently`) |
| Lab files | `/var/www/jahbadh-lab` on `https://lab.istudent.ly` (see section 11) |
| Backups | `/var/backups/studently/` (db dumps, env copies) |
| Env files | `backend/.env`, `frontend/.env.production` (templates: `backend/.env.example`, `frontend/.env.example`) |

Adjust the paths if your server differs (`STUDENTLY_ROOT=/other/path` is honoured by `ecosystem.config.js`). `backend/app.js` and `frontend/server.js` still carry cPanel/Passenger comments; on the VPS they run as plain Node processes under pm2.

## 2. Hard rules

1. Run **exactly ONE backend instance**. The process runs the job runners itself (fina, bulk-send, hifzi jobs + absence alerts + nightly assignment, miqat nightly, weather, payroll/monthly-report/retention/audit crons). A second instance (pm2 cluster, a second server, a blue/green overlap) runs every job twice. Never `pm2 scale`.
2. An uncaught exception **exits the process with code 1** (after 500 ms). The supervisor must restart it (pm2 `autorestart`). Do not run the backend with a supervisor that gives up.
3. Graceful shutdown: SIGTERM/SIGINT stop the jobs, close the server and exit 0, with a 10 s hard limit. pm2 `kill_timeout` is 12000 so it does not SIGKILL first.
4. Behind nginx the app uses `trust proxy = 1`: exactly one proxy hop. Do not add a second proxy (or Cloudflare) without changing it, or rate limits and IP logs see the wrong address.
5. `NEXT_PUBLIC_*` values are baked into the web at build time: change them only with a rebuild.

## 3. First production deploy checklist

1. Install: Node 20+, nginx, certbot, pm2 (`sudo npm i -g pm2`), `postgresql-client` (for `pg_dump`), Chromium if PDFs use system Chrome (`PUPPETEER_EXECUTABLE_PATH`).
2. `git clone` the repo to `/var/www/istudent`.
3. `cp backend/.env.example backend/.env && chmod 600 backend/.env`, fill it in:
   - **Required** (startup fails in production without them): `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `CREDENTIALS_ENCRYPTION_KEY`.
   - **Staged secrets** (production warns, `ENV_STRICT=true` refuses to start). Use the **compatibility values** the first time so existing data stays valid: `SIGNUP_ENCRYPTION_KEY=studently_signup_key_32chars_xx!`, `QAIDA_TOKEN_SECRET=qaida-dev-secret-do-not-use-in-prod`, `JC_QR_SECRET` = the current `CREDENTIALS_ENCRYPTION_KEY`, `QUIZ_SHUFFLE_SECRET` and `ICAL_SECRET` = the current `SUPABASE_SERVICE_ROLE_KEY`. Rotating any of them later invalidates old encrypted signup passwords, Qaida tokens, printed exam QR codes, quiz shuffles or calendar subscriptions respectively.
   - **Deploy settings** (staged): `CORS_ORIGINS` (comma list of web origins), `FRONTEND_URL`.
   - **Recommended**: `CRON_SECRET` (fee crons answer 403 without it), `JAHBADH_LAB_LINK_SECRET` (same value as nginx `$lab_secret`), `JAHBADH_LAB_BETA_ROLES`.
   - Optional by feature: `SMTP_*`, `VAPID_*`, `EXPO_ACCESS_TOKEN`, `MIQAT_*`, `WEATHER_API_KEY`, `ANTHROPIC_API_KEY`, `TOTP_ENCRYPTION_KEY_V1`, `MOBILE_*`, `RL_*`.
   - Set `ENV_STRICT=true` only once no staged warning remains in the startup log.
4. `cp frontend/.env.example frontend/.env.production`, set `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (and optional ones) **before building**.
5. Run pending migrations per [MIGRATIONS.md](./MIGRATIONS.md) (after a `pg_dump`).
6. Build and start (section 4 steps 3-8), then `pm2 save` and `pm2 startup` (run the command it prints) so both survive a reboot.
7. nginx portal block (section 9), `sudo certbot --nginx -d istudent.ly`, then lab host (section 11).
8. Install the crontab (section 8) and logrotate/pm2-logrotate (section 7).
9. Back up the secrets off the server (section 6).
10. `scripts/smoke.sh https://istudent.ly https://lab.istudent.ly https://istudent.ly` must end with `ALL CHECKS PASSED`.
11. Check `pm2 logs studently-backend --lines 100`: no `Environment check` warnings you did not expect.

## 4. Release procedure

Run on the server as the deploy user. Stop at the first error; use section 5 to roll back.

```sh
cd /var/www/istudent
STAMP=$(date +%Y%m%d-%H%M%S)

# 1. Backup: database dump + env copies (needs DATABASE_URL in your shell: Supabase > Project Settings > Database)
mkdir -p /var/backups/studently
pg_dump "$DATABASE_URL" --no-owner -Fc -f /var/backups/studently/db-$STAMP.dump
cp backend/.env /var/backups/studently/backend.env-$STAMP && chmod 600 /var/backups/studently/backend.env-$STAMP

# 2. Keep the previous build as the rollback copy, remember the commit
git rev-parse HEAD > /var/backups/studently/last-good-commit
rm -rf backend/dist.prev frontend/.next.prev
cp -a backend/dist backend/dist.prev
cp -a frontend/.next frontend/.next.prev

# 3. Pull
git pull --ff-only

# 4. Backend: install + build (typecheck happens in tsc)
cd backend && npm ci && npm run build && cd ..
# 4b. Chrome for PDF printing (puppeteer). Skip if PUPPETEER_EXECUTABLE_PATH points to a system Chrome.
#     Needed after every puppeteer upgrade; without it report printing fails with "Could not find Chrome (ver. …)".
cd backend && npx puppeteer browsers install chrome && cd ..

# 5. Migrations: follow docs/ops/MIGRATIONS.md (the user runs the SQL, in order). Skip if none are pending.

# 6. Restart backend (drains for up to 10 s)
pm2 startOrReload ecosystem.config.js --only studently-backend --env production
curl -fsS localhost:5000/health/ready

# 7. Web: install + build + restart
cd frontend && npm ci && npm run build && cd ..
pm2 startOrReload ecosystem.config.js --only studently-web --env production

# 8. Smoke test
scripts/smoke.sh https://istudent.ly https://lab.istudent.ly https://istudent.ly
```

Notes:
- `npm run build` for the web replaces `.next` in place, so the web is briefly inconsistent until the restart in step 7; do it back to back.
- `startOrReload` on a fork-mode app restarts it; that is fine, there is no zero-downtime guarantee with one instance (a few seconds).
- Env change only: edit `.env`, then `pm2 restart studently-backend --update-env`. A `NEXT_PUBLIC_*` change needs the web rebuild.
- The first time, use `pm2 start ecosystem.config.js --env production` instead.

## 5. Rollback

Code only (migrations are not rolled back by this; restore the dump only if a migration broke data, and ask before doing it):

```sh
cd /var/www/istudent
# Backend: swap back the previous dist (the dist.prev made in step 2 of the release)
rm -rf backend/dist.bad && mv backend/dist backend/dist.bad && mv backend/dist.prev backend/dist
pm2 restart studently-backend

# Web: swap back the previous .next
rm -rf frontend/.next.bad && mv frontend/.next frontend/.next.bad && mv frontend/.next.prev frontend/.next
pm2 restart studently-web

# Source tree: put the checkout back so the next build matches what runs
git checkout "$(cat /var/backups/studently/last-good-commit)"   # detached HEAD; `git checkout main` when fixed
# If dependencies changed between the two commits, also run `npm ci` in the affected folder.

scripts/smoke.sh https://istudent.ly https://lab.istudent.ly https://istudent.ly
```

Restoring a database dump (last resort, stop the backend first, takes the whole DB back to the dump time): `pm2 stop studently-backend && pg_restore --clean --if-exists --no-owner -d "$DATABASE_URL" /var/backups/studently/db-<STAMP>.dump`. Prefer a Supabase point-in-time restore from the dashboard when it is enabled.

## 6. Health, readiness and backups

- Liveness: `GET /health` (also `/api/health`), always 200 while the process is up. Readiness: `GET /health/ready` (also `/api/health/ready`): queries Supabase with a 3 s timeout, 200 `{"status":"ready"}` or 503 `{"status":"unavailable"}`. Use readiness for uptime monitors; alert on 503 for more than 2 minutes.
- Database: enable Supabase daily backups and PITR (Project Settings > Database > Backups). In addition `pg_dump -Fc` before every migration and release (section 4). Test a restore into a scratch project at least once.
- Off-server copy (password manager or encrypted storage, NOT only on the VPS): `backend/.env` (whole file), `CREDENTIALS_ENCRYPTION_KEY`, `MIQAT_MASTER_KEY`, `MIQAT_AUTHORITY_PRIVATE_KEY`, `TOTP_ENCRYPTION_KEY_*`, `JAHBADH_LAB_LINK_SECRET`, `frontend/.env.production`. **Losing `CREDENTIALS_ENCRYPTION_KEY` strands every stored login password** (credentials cards) with no recovery. Losing `MIQAT_MASTER_KEY` strands the Miqat card-signing keys; losing a TOTP key locks 2FA users out.
- Redo the off-server copy after any rotation of those values.

## 7. Log rotation

Preferred (pm2 handles its own files):

```sh
pm2 install pm2-logrotate
pm2 set pm2-logrotate:max_size 50M
pm2 set pm2-logrotate:retain 14
pm2 set pm2-logrotate:compress true
```

pm2-logrotate rotates `~/.pm2/logs`. Our logs are written to `/var/log/studently/*.log`, so use logrotate for those instead (`/etc/logrotate.d/studently`):

```
/var/log/studently/*.log {
    daily
    rotate 14
    compress
    delaycompress
    missingok
    notifempty
    copytruncate
}
```

`copytruncate` is required (pm2 keeps the file open). Also let nginx logs rotate with the stock `/etc/logrotate.d/nginx`.

## 8. Cron (fees) and background jobs

The fee jobs are plain HTTP endpoints called from the server crontab. They are gated by the header **`x-cron-secret`**, compared with `CRON_SECRET` (constant time). Unset `CRON_SECRET` means always 403.

```cron
# crontab -e   (secret lives in /etc/studently-cron.env: CRON_SECRET=..., chmod 600)
# Late fees: daily 01:10 server time
10 1 * * *  . /etc/studently-cron.env; curl -fsS -m 120 -X POST -H "x-cron-secret: $CRON_SECRET" http://127.0.0.1:5000/api/fees/cron/apply-late-fees >> /var/log/studently/cron.log 2>&1
# Monthly fees: 1st of the month 02:00
0 2 1 * *   . /etc/studently-cron.env; curl -fsS -m 300 -X POST -H "x-cron-secret: $CRON_SECRET" http://127.0.0.1:5000/api/fees/cron/generate-monthly >> /var/log/studently/cron.log 2>&1
```

Call the backend on localhost (port 5000), not through nginx. These jobs are not idempotency-guarded by this runbook: do not run them twice by hand for the same period without checking the fees module first. Everything else (fina jobs, bulk send, hifzi, miqat, weather, payroll, retention) runs inside the backend process on its own timers (`*_POLL_INTERVAL_MS` envs), which is why there must be one instance, and why a backend that is down also stops those jobs.

## 9. nginx (portal)

`/etc/nginx/sites-available/istudent.ly` (certbot adds the 443 block):

```nginx
upstream studently_api { server 127.0.0.1:5000; keepalive 16; }
upstream studently_web { server 127.0.0.1:3000; keepalive 16; }

server {
    listen 80;
    server_name istudent.ly www.istudent.ly;

    client_max_body_size 30m;            # school data import accepts 25 MB files
    gzip on;
    gzip_types text/plain text/css application/json application/javascript text/xml image/svg+xml;
    gzip_min_length 1024;

    proxy_http_version 1.1;
    proxy_set_header Connection "";
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-Host $host;
    proxy_connect_timeout 5s;
    proxy_send_timeout 60s;
    proxy_read_timeout 60s;              # the API itself answers 504 after 30 s

    location /api/ { proxy_pass http://studently_api; }
    location = /health       { proxy_pass http://studently_api; }
    location = /health/ready { proxy_pass http://studently_api; }

    location / { proxy_pass http://studently_web; }
}
```

Check the API route layout first: the backend mounts `/api/*` and `/health`; if the web calls the API on another host, point `NEXT_PUBLIC_API_URL` there instead of proxying `/api/`. Apply: `sudo ln -s /etc/nginx/sites-available/istudent.ly /etc/nginx/sites-enabled/ && sudo nginx -t && sudo systemctl reload nginx`. Never serve the lab files from this host.

## 10. Incident checklist

First: `pm2 status`, `pm2 logs studently-backend --lines 200`, `curl -s localhost:5000/health/ready`, `scripts/smoke.sh ...`.

- **Backend restarting in a loop**: log shows `Invalid environment configuration` = missing required env or `ENV_STRICT=true` with staged vars unset; fix `.env`, `pm2 restart studently-backend --update-env`. A single restart after `Uncaught Exception` is expected behaviour; repeated ones: roll back (section 5) and read the stack.
- **Browser "CORS blocked"**: the page origin is not in `CORS_ORIGINS` (exact match, scheme included, no trailing slash, `www.` is a different origin). Test with `curl -sI -H 'Origin: https://x' https://istudent.ly/api/status | grep -i access-control`. Fix env, restart backend. Unlisted origins intentionally get no CORS headers.
- **503 from `/health/ready`**: Supabase unreachable or the service-role key/URL wrong. Check status.supabase.com, `SUPABASE_URL`, the key, outbound DNS/firewall. `/health` still 200 means the process is fine.
- **502 from nginx**: backend/web not running or wrong port: `pm2 status`, `ss -ltnp | grep -E '5000|3000'`.
- **429 rate limited** (`{"code":"RATE_LIMITED"}`): per profile (signed in) or per IP. If every user shares one IP, the proxy chain is wrong (`trust proxy = 1`, check `X-Forwarded-For` is set by nginx and no other proxy is in front). Tune with `RL_<NAME>_MAX` / `_WINDOW_MS` (see `backend/.env.example`), restart.
- **504 from the API**: request exceeded 30 s; look for slow queries/imports in the log.
- **413 on import**: nginx `client_max_body_size` is below 25 MB.
- **Fee cron 403**: `CRON_SECRET` unset, or the header is not named `x-cron-secret`, or the value differs.
- **Lab 403 `LAB_BETA` (API)**: role or school is not enabled: `JAHBADH_LAB_BETA_ROLES` or super admin > school directory > "Jahbadh Lab access".
- **Lab file 403 (nginx)**: link expired (5 minutes), `JAHBADH_LAB_LINK_SECRET` differs from nginx `$lab_secret`, opened outside an iframe (`Sec-Fetch-Dest`), or clocks differ. **410** = expired link. **409** device limit (`VLABY_DEVICE_LIMIT` style notice): user releases a device. `/index.html` and `/` are 404 on purpose.
- **Disk full**: `du -sh /var/log/studently /var/backups/studently ~/.pm2/logs`; rotate/prune old dumps.

## 11. Lab hosting

Static files on their own domain; setup, nginx block with `secure_link`, certificate and refresh steps: [docs/jahbadh/lab-hosting.md](../jahbadh/lab-hosting.md). The backend must have `JAHBADH_LAB_LINK_SECRET` equal to nginx `$lab_secret`. `scripts/smoke.sh` checks that an unsigned file is 403 and `/index.html` is 404.

## 12. Smoke test

`scripts/smoke.sh BASE_URL [LAB_URL] [ALLOWED_ORIGIN]`: read-only (GET/HEAD), prints PASS/FAIL per check and exits non-zero on any FAIL. It checks health/readiness, 404 JSON, CORS for a foreign and the allowed origin, a protected route without a token (401), security headers, the public verify route, and the lab host.

## 13. Speed settings and kill switches (2026-12-15)
- **Web must run in production mode.** `frontend/server.js` now runs production unless `NODE_ENV=development`; it logs the mode at start (`> Ready on … (production mode)`). Serve the output of `next build`.
- **Backend caches** (in-process; the API runs as a single pm2 instance). Every backend write to a table a cache is built from clears it at once (`backend/src/utils/write-invalidation.ts`: profiles, staff, students, parents, schools, school_settings, user_profiles, permissions, 2FA sessions, Supabase Auth admin calls and rollover RPCs). The TTLs below only cover edits made outside the API (SQL editor, Supabase dashboard): after such an edit, restart the API or wait the TTL.
  - `AUTH_CACHE_TTL_MS` (default 120000, max 600000): signed-in user context (profile, campus, suspension, 2FA requirement).
  - `TOKEN_CACHE_TTL_MS` (default 60000, max 300000): verified access tokens, never past a token's own expiry.
  - Fixed: school status 60 s, school parent/root 10 min, 2FA config 5 min, `/school-settings` 60 s, module gates 60 s, permissions 30 s.
  - **Kill switch:** `PERF_CACHES=off` restores the previous short lifetimes (auth 20 s, tokens 15 s, no sharing). Restart the API after changing env vars.
- **Timing:** `PERF_LOG=1` adds a `Server-Timing` header (database calls and time per request, visible in the browser devtools → Network → Timing) and logs requests over 1 s or with more than 10 database calls. Off by default; it never logs bodies or tokens.
- **Before every backend deploy:** `cd backend && npm run verify:start`. It compiles and loads the whole app without listening (no jobs, no writes) and prints `startup OK`. Jest does not catch import-order crashes in the compiled CommonJS (2026-12-15: an import placed below its first use stopped the API at start).
- **Passenger (cPanel) runs the API:** keep it to **one process** (cPanel → Node.js app / Passenger: max instances per app = 1). The caches are cleared inside the process that made the change; with several processes another one could keep a changed role or a suspension for up to `AUTH_CACHE_TTL_MS` (2 min). The in-process job runners also expect a single process. If more processes are ever needed, set `PERF_CACHES=off`.
