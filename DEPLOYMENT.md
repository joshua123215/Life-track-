# LIFETRACK — Architecture & Deployment Guide

## 1. Architecture Overview
- **Frontend**: React 19 + TypeScript + Tailwind CSS v4 (`src/`)
- **Backend Server**: Express + Vite middleware (`server.ts`, port `3000`)
- **Authentication**: Firebase Authentication (Google Sign-In via `signInWithPopup`)
- **Database & Security Rules**: Cloud Firestore configured in `firebase-applet-config.json`, modeled in `firebase-blueprint.json`, and enforced by `firestore.rules`
- **AI Integration**: Server-side `@google/genai` (`gemini-4-hydrogen`) protected by Firebase ID Token verification (`firebase-admin/auth`)

## 2. Environment Variables
Set the following environment variables in your runtime / AI Studio Secrets panel (see `.env.example`):
- `GEMINI_API_KEY` — Server-side Gemini API key (never exposed to browser code).
- `VAPID_PUBLIC_KEY` & `VAPID_PRIVATE_KEY` — Generate with `npx web-push generate-vapid-keys` for persistent production Web Push delivery (auto-generated on first run in `.data/vapid-keys.json` if omitted in local preview).
- `VAPID_SUBJECT` — Contact URI such as `mailto:notifications@lifetrack.app`.
- `CRON_SECRET` — Optional shared secret protecting `POST /api/push/cron-tick`.
- `PORT` — Defaults to `3000`.

## 3. Database Schema & Security Rules
- Data model blueprint: `firebase-blueprint.json`
- Security specification & adversarial test cases: `security_spec.md`
- Production Firestore security rules: `firestore.rules` (linted via `@firebase/eslint-plugin-security-rules` using `eslint.config.mjs`)

To re-verify security rules locally:
```bash
npx eslint firestore.rules
```

## 4. PWA & Daily Scheduled Web Push Delivery
- **Installable PWA**: Configured in `vite.config.ts` (`vite-plugin-pwa` with `injectManifest` strategy) and `src/sw.ts` (Workbox precaching + `push` and `notificationclick` listeners).
- **Scheduled Backend Job**: `src/server/pushScheduler.ts` evaluates each user's timezone (`Intl.DateTimeFormat`), default `07:00` morning summary, customizable category schedules, custom reminders, and deduplication keys every 30 seconds while running, and also exposes `POST /api/push/cron-tick` for external Cloud Scheduler triggers if your instance scales to zero.

## 5. Local Development & Production Build
```bash
npm install
npm run lint      # TypeScript type-checking (tsc --noEmit)
npm run dev       # Starts Express + Vite dev server on port 3000
npm run build     # Builds production frontend bundle & service worker into dist/
NODE_ENV=production npm start
```

## 6. Deploying on Render
1. Push this repository to GitHub (or GitLab/Bitbucket).
2. In the **Render Dashboard**, choose **New + → Blueprint** and select your repository (Render reads `render.yaml` automatically), **or** create a **New Web Service** with:
   - **Runtime**: `Node` (Node `>= 22.18.0`, configured in `package.json` `engines`)
   - **Build Command**: `npm install --include=dev && npm run build`
   - **Start Command**: `npm start`
   - **Health Check Path**: `/api/health`
3. Set these **Environment Variables** in Render:
   - `NODE_ENV=production`
   - `GEMINI_API_KEY` — your Gemini API key
   - `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` — generate once with `npx web-push generate-vapid-keys` so browser push subscriptions stay valid across deploys
   - `VAPID_SUBJECT=mailto:notifications@lifetrack.app`
   - `CRON_SECRET` — strong random secret for scheduled push triggers
   - `DATA_DIR` — defaults to `.data` (if you attach a Render Persistent Disk at `/var/data`, set `DATA_DIR=/var/data` so push subscriptions survive redeploys)
4. **Authorize your Render domain in Firebase Auth**:
   - Open **Firebase Console → Authentication → Settings → Authorized domains** and add `<your-service-name>.onrender.com` so Google Sign-In works in production.
5. **Morning Push on Render Free Tier**:
   - Free Render Web Services spin down after 15 minutes of inactivity. To ensure 7:00 AM daily push notifications deliver reliably while idle, schedule a free external cron job (or Render Cron Job) every minute or before your scheduled times calling `POST https://<your-service-name>.onrender.com/api/push/cron-tick` with header `x-cron-secret: <CRON_SECRET>`.


