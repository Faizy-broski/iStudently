# Mobile release prep (human steps before the first store release)

Read together with `docs/mobile/07-RELEASE-CHECKLIST.md` (full list) and `docs/ops/RUNBOOK.md` (server).
Database files for the app are in `docs/ops/MIGRATIONS.md` (rows 17-21 at least: `account_deletion_requests`
and `mobile_push_tokens` are needed before release).

## 1. Config as it is in the repo (2026-12-03)

| Item | Value now | Needs a human? |
|------|-----------|----------------|
| iOS bundle id / Android package | `ly.istudent.app` (`mobile/app.json`) | Create the App Store Connect and Play Console records with exactly these ids |
| Name, slug, scheme | `Studently`, `studently`, `studently://` | Add `studently://**` to Supabase Auth Redirect URLs |
| Version | `1.0.0` (`expo.version`); no `ios.buildNumber` / `android.versionCode` | None: `eas.json` has `appVersionSource: "remote"` and `production.autoIncrement: true`, EAS counts builds |
| `runtimeVersion` | policy `appVersion` | Native change means a new version; JS-only fixes go by OTA |
| `eas.json` profiles | `development` (dev client, internal), `preview` (internal, APK, channel `preview`), `production` (channel `production`, autoIncrement), `preview-simulator` | Fine as is |
| `submit.production` | **empty `{}`** | Fill for `eas submit` (Apple id / ASC app id / team id; Play service-account key path and track), or upload builds by hand |
| `extra.eas.projectId` | **missing** in `app.json` | Run `npx eas init` in `mobile/` once and commit the result (or set `EAS_PROJECT_ID`). Without it: no OTA updates and **no phone push token** (`app.config.js` derives `updates.url` from it) |
| Icons / splash | `assets/images/*` referenced; splash colour from `src/global.css` via `app.config.js` | Confirm final artwork with the client |
| Permission texts | EN in `app.json`, EN/AR in `mobile/locales` | Legal/client read-through |
| Push credentials | Not in repo | Firebase `google-services.json` + FCM key to Expo; APNs key to Expo |

Required EAS environment `production` variables, enforced by `mobile/scripts/check-release-env.js`
(runs as `eas-build-post-install`, for `preview*` and `production*` profiles; `development` is not checked):
- `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY` (all required).
- `EXPO_PUBLIC_WEB_URL` (optional, defaults to `https://istudent.ly`).
- Production only: the three URLs must be `https://` and not local (`localhost`, `127.0.0.1`, `10.0.2.2`,
  `192.168.*`). The build fails if `SUPABASE_SERVICE_ROLE_KEY` or `EXPO_PUBLIC_SUPABASE_SERVICE_ROLE_KEY`
  is present.

Do not set `EXPO_PUBLIC_ALL_ROLES` in release builds (it is ignored there anyway).

## 2. Crash reporting gap

Today `mobile/src/lib/monitoring.ts` posts release-build JS errors (screen errors, uncaught JS errors,
unhandled rejections) to the backend `POST /client-errors`. That route
(`backend/src/routes/client-errors.routes.ts`) only rate-limits per IP and writes one
`[client-error] {...}` log line. Nothing is stored, nothing alerts, **native crashes are not captured**, and
a store reviewer or a user crash will go unnoticed unless someone greps the server log.

Recommendation (follow-up, **not done**, not installed): add `@sentry/react-native` behind an optional DSN
env (e.g. `EXPO_PUBLIC_SENTRY_DSN`; when unset, keep today's behaviour), replace `send` in `monitoring.ts`,
and add its Expo plugin. It changes native code, so it needs a **new native build** (not OTA) and a new
app version. The client must pick the provider and approve the privacy wording ("crash reports, third party")
in the store privacy forms. Until then, state "crash reports: our own server" in the privacy forms.

## 3. Store assets, URLs and server config (client)

- Listing in EN and AR, phone screenshots, icon, Android feature graphic.
- App Privacy (iOS) / Data safety (Android): account data, photos and voice notes uploaded by users,
  approximate location (Miqat check-in), crash reports.
- Server `.env` (see RUNBOOK and `docs/mobile/07-RELEASE-CHECKLIST.md` section 3; read by
  `backend/src/services/app-config.service.ts`, served at `GET /api/public/app-config`):
  `MOBILE_MIN_VERSION_IOS/ANDROID`, `MOBILE_LATEST_VERSION_IOS/ANDROID`, `MOBILE_STORE_URL_IOS/ANDROID`
  (real store links only exist after the first listing is created), `MOBILE_PRIVACY_URL`, `MOBILE_TERMS_URL`,
  `MOBILE_ACCOUNT_DELETION_URL`, `MOBILE_SUPPORT_EMAIL`, `MOBILE_MAINTENANCE` (+ `_MESSAGE_EN/AR`),
  `MOBILE_FLAGS`. Privacy/terms/deletion URLs default to the website pages `/privacy`, `/terms`,
  `/delete-account` when `FRONTEND_URL` is https; have the client's legal side review those texts.
  Set `CRON_SECRET` (fee crons fail closed without it).
- Decide who erases data from `account_deletion_requests` and within how many days, and state it on the
  website and in the listing.
- Supabase: custom SMTP for auth emails; redirect URL `studently://**`.

## 4. Jahbadh Lab is web-only

The Lab (lab.istudent.ly experiments) is **not in the app**: `mobile/src/features/portal/web-only-plugins.ts`
removes `jahbadh_lab` from every app menu. Do not mention it in app screenshots or the store description.
Also, `VLaby` opens in the app through the web page.

## 5. Roles and reviewer accounts

`RELEASED_ROLES` (`mobile/src/features/auth/release.ts`) now lists super_admin, admin, staff, student,
teacher, parent, librarian, inspector, media_officer, fina_supervisor, counselor, financial_admin. Counselor
and financial admin land on `/web-only`. Note: `docs/mobile/07-RELEASE-CHECKLIST.md` still describes wave
releases; it is out of date on that point.

Create (through the app/web, on a demo school, never with the `*_faizanhashmi603` seed scripts) one login per
role the reviewers may need, and write the credentials into the store review notes only:

| Role | Account | Notes |
|------|---------|-------|
| super_admin | demo platform account | Needed because super admins onboard schools and can see school admin credentials |
| admin | school admin of the demo school (also a school with 2 campuses) | Campus switcher |
| staff | one staff user | Limited by permissions |
| teacher | with own classes and students | |
| student | linked to the teacher's class | |
| parent | linked to that student | |
| librarian | with a few books/loans | |
| inspector | with an assigned school | No inspection visits exist in the DB yet: create one |
| media_officer, fina_supervisor | only if reviewers can reach those flows | |

Demo data must be read-only-safe (no real people). Forced password change, 2FA and agreement gates must be
turned off or already passed for these accounts, or explained in the review notes. Apple/Google reviewers
also test in-app account deletion: provide a throwaway account for it.

## 6. Go / no-go checklist

No-go if any box is open.

- [ ] Database: `docs/ops/MIGRATIONS.md` rows 17-21 (plus any Jahbadh/lab rows used) are `done`;
      schema dump in `backend/migrations/baseline/` committed and PITR on (MIGRATIONS section 3).
- [ ] Backend deployed with the matching code and `.env` (MOBILE_*, `CRON_SECRET`, `FRONTEND_URL`) per RUNBOOK.
- [ ] `scripts/smoke.sh` passes against the production API (written by the ops worker; run it as the RUNBOOK says).
- [ ] CI is green on the release commit (`.github/workflows/ci.yml`): "App + shared packages (typecheck, tests,
      lint)" (`npm run typecheck`, `npm test`, `eslint` in `mobile`), "Backend (typecheck, tests)"
      (`tsc`, `typecheck:tests`, `jest --ci --coverage`), "Website (typecheck, build)" (note: that job runs
      `tsc --noEmit` and `npm test`; it does not run `next build` despite its name).
- [ ] `npx eas init` done and `extra.eas.projectId` committed; push credentials uploaded.
- [ ] EAS `production` environment variables set; build passes `check-release-env.js`.
- [ ] `submit.production` filled (or manual upload planned).
- [ ] Preview build tested on real iOS and Android phones with the device test in
      `docs/mobile/07-RELEASE-CHECKLIST.md` section 7 (every role, AR/EN, offline, deletion, push, reset link).
- [ ] Crash reporting decision recorded (own log now, Sentry later) and privacy forms match.
- [ ] Store listing, privacy URLs reachable over https, reviewer accounts written in review notes.
- [ ] Rollback known: `eas update --channel production` for JS fixes; `MOBILE_MAINTENANCE=true` and
      `MOBILE_MIN_VERSION_*` for incidents (checklist section 9).
