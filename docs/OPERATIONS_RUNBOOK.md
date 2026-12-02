# CertiShield — Operations, Backup & Release Runbook

## 1. Environment Configuration
Copy `.env.example` to `.env` (or configure secrets in your hosting environment):
- `MONGODB_URI`: MongoDB Atlas or self-hosted MongoDB replica set URI. When omitted in local development/preview, CertiShield boots an embedded MongoDB instance automatically.
- `JWT_SECRET`: High-entropy signing secret for bearer session tokens.
- `SYSTEM_ADMIN_PASSCODE`: Optional bootstrap passcode protecting first-run System Administrator claim.
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`: Nodemailer SMTP relay credentials for live OTP and transactional email delivery.
- `APP_URL`: Canonical HTTPS origin used to generate QR verification URLs.

## 2. Database Backup & Restore Checklist (NFR-14)
1. **Scheduled Snapshots:** Enable continuous point-in-time cloud snapshots on MongoDB Atlas (or run `mongodump --uri="$MONGODB_URI" --archive=certishield-$(date +%F).gz --gzip`).
2. **Integrity Verification:** Restore snapshots monthly into an isolated staging database using `mongorestore --archive=... --gzip` and confirm `Organization`, `Certificate`, and `AuditLog` document counts match source metrics.
3. **Append-Only Audit Retention:** Never truncate `AuditLog` or `VerificationEvent` collections during routine maintenance.

## 3. Deployment & Rollback Runbook (NFR-15)
1. **Build & Typecheck:**
   - `npm run lint` (`tsc --noEmit`)
   - `npm run build` (`vite build`)
2. **Start Production Server:**
   - `NODE_ENV=production npm start` (`node server.ts`)
3. **Health Verification:**
   - Confirm `GET /api/health` returns `200 OK` with `database.connected: true`.
4. **Rollback Procedure:**
   - Revert to the previous container image / release tag, verify `GET /api/health`, and inspect `AuditLog` for any partial migrations.

## 4. Known Limitations & Disclosures (SRS 10.1)
- **SMTP Fallback in Preview:** When `SMTP_HOST` is unset, OTP codes and transactional emails are recorded in `NotificationLog` with status `Simulated (Dev)` and returned in the sandbox preview banner for end-to-end testing.
- **In-Memory Session Tokens:** Bearer tokens are retained in React application memory (not `localStorage`) to protect against XSS token exfiltration; refreshing the browser tab requires signing back in.
- **Embedded MongoDB Mode:** When `MONGODB_URI` is unset, data resides in an embedded in-memory MongoDB server and resets on server restart; configure `MONGODB_URI` for durable persistence across restarts.
