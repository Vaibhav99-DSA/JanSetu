# JANSETU_AUDIT_REPORT.md

**Audit Date:** 2026-12-30  
**Repository:** `c:\Users\doifo\Downloads\JanSetu-main\JanSetu-main`  
**Scope:** Full-stack technical, security, privacy, and readiness audit (strict, evidence-based).

---

## Executive Verdict

**C. Not ready — critical issues remain.**

Reasons:
1. **CRITICAL — Credential exposure in `.env.example`:** Line 23 contains a Render PostgreSQL `DATABASE_URL` with embedded credentials (redacted here), and lines 38–39 contain a weak default officer admin email/password (`OFFICER_ADMIN_EMAIL`, `OFFICER_ADMIN_PASSWORD`). These must be rotated/removed before pushing to GitHub.
2. **BLOCKED — Runtime verification incomplete:** `node_modules` is not installed in this workspace, so TypeScript type checking (`tsc --noEmit`), Vite production build, and automated unit/HTTP integration tests could not be executed here.

---

## 1. Project Architecture Overview

- **Frontend:** React 19 + TypeScript + Vite 8 + Tailwind CSS 4 (`src/App.tsx`, `src/components/`, `src/core/`, `src/utils/`).
- **Backend:** Express 4 + TypeScript (`server.ts`, `server/store.ts`, `server/auth.ts`, `server/postgres.ts`, `server/gemini.ts`, `server/fallbackAnalyzer.ts`, `server/policyEngine.ts`, `server/policySnapshotLoader.ts`, `server/securityGuard.ts`, `server/escalationEngine.ts`, `server/evidenceVerifier.ts`, `server/hotspotAnalyzer.ts`, `server/taskOrchestrator.ts`).
- **Storage:** Dual backend — PostgreSQL via `DATABASE_URL` (`server/postgres.ts`) with local JSON fallback (`data/jansetu_db.json`) when PostgreSQL is unavailable.
- **Seed / Policy Data:** CSV datasets in `data/` (`department_directory.csv`, `grievance_category_master.csv`, `mock_grievance_history.csv`).
- **Build scripts (`package.json`):** `dev` (`tsx server.ts`), `build` (`vite build`), `start` (`node server.ts`), `lint` (`tsc --noEmit`). Note: `start` runs `node server.ts` directly rather than `dist-server/server.mjs`, which requires a Node version with native TypeScript stripping or running via `tsx`/compiled output.

---

## 2. Complete Feature Inventory

| Feature | Frontend | Backend | Auth | Status |
|---|---|---|---|---|
| Citizen registration & login | `CitizenAuthModal.tsx`, `api.ts` | `POST /api/citizen/auth/register`, `/login`, `/logout`, `GET /me` | Public / Citizen session (cookie + Bearer) | PARTIAL |
| Citizen drafts (saved server-side) | `CitizenPortal.tsx`, `api.ts` | `GET/POST /api/citizen/drafts`, `DELETE /api/citizen/drafts/:draftId` | `requireCitizenAuth` | PARTIAL |
| Citizen notifications | `CitizenPortal.tsx`, `api.ts` | `GET /api/citizen/notifications`, `POST /:id/read`, `POST /read-all` | `requireCitizenAuth` | PARTIAL |
| Registered complaint submission | `CitizenPortal.tsx`, `api.ts` | `POST /api/tickets/confirm` | `requireCitizenAuth` | PARTIAL |
| Anonymous complaint submission | `CitizenPortal.tsx`, `api.ts` | `POST /api/tickets/anonymous` | None (rate-limited) | PARTIAL |
| Complaint tracking (ref + tracking code) | `CitizenPortal.tsx`, `api.ts` | `POST /api/tickets/track` | Tracking code hash check | PARTIAL |
| Citizen confirm / dispute action | `CitizenPortal.tsx`, `api.ts` | `POST /api/tickets/:ref/citizen-action` | Session owner OR tracking code | PARTIAL |
| Officer auth & session | `OfficerLoginPanel.tsx`, `api.ts` | `POST /api/auth/setup-officer`, `/login`, `/logout`, `GET /me` | Public / Officer Bearer token | PARTIAL |
| Officer queue & ticket actions | `OfficerQueue.tsx`, `api.ts` | `GET /api/state`, `GET /api/tickets/:ref`, `POST /:ref/officer-action`, `POST /:ref/work-status` | `requireOfficerAuth` | PARTIAL |
| Multi-dept tasks & handoff loop guard | `OfficerQueue.tsx`, `api.ts` | `GET/POST /api/tickets/:ref/tasks`, `POST /api/tasks/:taskId/transition`, `/handoff` | `requireOfficerAuth` | PARTIAL |
| Evidence upload & verification | `CitizenPortal.tsx`, `OfficerQueue.tsx`, `api.ts` | `GET/POST /api/tickets/:ref/evidence`, `POST /api/evidence/:evidenceId/review` | Officer OR citizen owner/code | PARTIAL |
| Recurring hotspot analytics | `IncidentGroupsView.tsx`, `api.ts` | `GET /api/analytics/hotspots`, `POST /:hotspotId/review` | `requireOfficerAuth` | PARTIAL |
| Policy / master data versioning | `MasterDataView.tsx`, `api.ts` | `GET /api/policies/active`, `/history`, `POST /import-snapshot`, `/:version/activate`, `/apply` | `requireOfficerAuth` (mutations) | PARTIAL |
| AI intake draft & voice transcription | `CitizenPortal.tsx`, `api.ts` | `POST /api/intake/draft`, `POST /api/intake/transcribe` | Public (rate-limited) | BLOCKED |
| Langfuse trace sync | `TracesAuditView.tsx`, `api.ts` | `POST /api/traces/:traceId/sync-langfuse` | `requireOfficerAuth` | BLOCKED |
| WhatsApp / Email live delivery | — | Simulated `NotificationEvent` records in `server/store.ts` | — | NOT IMPLEMENTED |
| Automated escalation checks | `server.ts` interval (15m) | `POST /api/escalations/check` | `requireOfficerAuth` | PARTIAL |

*(Statuses marked `PARTIAL` have complete code paths inspected statically but could not be runtime-tested because `node_modules` is not installed in this environment.)*

---

## 3. Registered & Anonymous Complaint Submission Audit

- **Registered endpoint (`POST /api/tickets/confirm`):** Protected by `requireCitizenAuth`. Links ticket to `res.locals.citizenId` and sets `submission_mode: 'registered'`. Appears in `GET /api/citizen/tickets`.
- **Anonymous endpoint (`POST /api/tickets/anonymous`):** No auth middleware, rate-limited with `confirmLimiter`. Explicitly strips `citizen_name`, `citizen_contact`, `citizen_id`, and `citizenId` before calling `store.insertTicketFromDraft(..., { citizenId: undefined, submissionMode: 'anonymous' })`. Never reads citizen cookies or Authorization headers.
- **Tracking PIN / code:** Generated with `crypto.randomBytes(8)` (`generateTrackingCode()` in `server/auth.ts`). Only its SHA-256 hash (`citizen_access_hash`) is stored. Raw tracking code is returned only in the initial submission response.
- **Officer-side privacy:** `sanitizeTicketForOfficer()` strips `citizen_id`, `citizen_access_hash`, and `embedding`, masks `citizen_display_name` (`'Anonymous Citizen'` or `masked_citizen_id`), and sets `citizen_contact_masked` to `'ANONYMOUS'` or `'HIDDEN-FOR-PRIVACY'`.
- **Audit logs & notifications:** `getAppState()` rewrites `CITIZEN` audit log `actor_name` values so raw names are not exposed, and masks non-email notification recipients as `'HIDDEN-FOR-PRIVACY'`.

---

## 4. Security & Privacy Findings

| Severity | Finding | Location | Recommended Fix |
|---|---|---|---|
| **Critical** | Real-looking PostgreSQL `DATABASE_URL` with embedded credentials committed in template file. | `.env.example:23` | Rotate DB password on Render immediately; replace value with a placeholder (`postgresql://USER:PASSWORD@HOST/DB`). |
| **Critical** | Default officer admin email and weak password (`12345678`) present in template file. | `.env.example:38-39` | Remove hardcoded credentials from `.env.example`; set strong values only in runtime secrets. |
| **Medium** | Officer sessions (`sessions`) and citizen sessions (`citizenSessions`) are stored in-memory (`Map`). Server restarts invalidate all active sessions and horizontal scaling is not supported. | `server/auth.ts:16,117` | Document as a known limitation for hackathon demo, or persist sessions in PostgreSQL for production. |
| **Medium** | `package.json` `start` script runs `node server.ts` instead of compiled `dist-server/server.mjs` or `tsx`. | `package.json:9` | Verify Node version in deployment target supports TypeScript stripping, or change to run compiled output. |
| **Low** | No CSRF token middleware on cookie-authenticated citizen endpoints (`SameSite=Lax` provides partial protection). | `server.ts` | Acceptable for same-site demo; consider CSRF tokens if cross-origin cookie usage is expanded. |

No hardcoded `AIza...`, `sk-...`, or private keys were found in `server.ts`, `server/*.ts`, or `src/**/*.{ts,tsx}`.

---

## 5. Bugs Fixed During Audit

Earlier in this session, the following privacy and anonymous-submission defects were fixed directly in the codebase:
1. `sanitizeTicketForOfficer()` in [store.ts](file:///c:/Users/doifo/Downloads/JanSetu-main/JanSetu-main/server/store.ts) previously returned `citizen_id` to officers — now stripped along with real citizen names and masked phone numbers.
2. `getAppState()` in [store.ts](file:///c:/Users/doifo/Downloads/JanSetu-main/JanSetu-main/server/store.ts) previously returned raw `CITIZEN` audit log `actor_name` and `whatsapp` notification recipients — now masked.
3. Added dedicated unauthenticated `POST /api/tickets/anonymous` route in [server.ts](file:///c:/Users/doifo/Downloads/JanSetu-main/JanSetu-main/server.ts) and frontend mode selector in [CitizenPortal.tsx](file:///c:/Users/doifo/Downloads/JanSetu-main/JanSetu-main/src/components/CitizenPortal.tsx).
4. Added `Anonymous` / `Registered` badge in [OfficerQueue.tsx](file:///c:/Users/doifo/Downloads/JanSetu-main/JanSetu-main/src/components/OfficerQueue.tsx).
5. Added [anonymousSubmission.test.ts](file:///c:/Users/doifo/Downloads/JanSetu-main/JanSetu-main/server/anonymousSubmission.test.ts).

---

## 6. Files Modified (Full Session)

- `src/core/types.ts`
- `server/store.ts`
- `server.ts`
- `src/utils/api.ts`
- `src/components/CitizenPortal.tsx`
- `src/components/OfficerQueue.tsx`
- `server/anonymousSubmission.test.ts` (added)
- `JANSETU_AUDIT_REPORT.md` (added)

---

## 7. Automated Tests & Build Verification

- **Executed:** Static secret scan, API route inventory, code audit.
- **Not executed (BLOCKED):** `node_modules` is not installed in this environment.
  - `npm.cmd run lint` (`tsc --noEmit`) — **BLOCKED** (`tsc` not found).
  - `npx.cmd tsx --test server/anonymousSubmission.test.ts server/citizenAuthNotifications.test.ts` — **BLOCKED** (dependencies not installed).
  - `npm.cmd run build` (`vite build`) — **NOT TESTED**.

**To complete verification locally:**
```powershell
cd c:\Users\doifo\Downloads\JanSetu-main\JanSetu-main
npm.cmd install
npm.cmd run lint
npm.cmd run build
npx.cmd tsx --test server/*.test.ts src/core/*.test.ts
```

---

## 8. Remaining Manual Verification

1. Rotate the PostgreSQL password on Render and sanitize `.env.example` before pushing to GitHub.
2. Run `npm install`, `tsc --noEmit`, `vite build`, and the full test suite locally.
3. Verify Gemini API (`GEMINI_API_KEY`) and Langfuse (`LANGFUSE_*`) live integrations only when real credentials are configured.
4. Exercise the citizen registered/anonymous submission flow, tracking PIN lookup, and officer queue privacy badge in a live browser.
