# JANSETU_EXTENSION_AUDIT.md

**Project:** JanSetu — Agentic AI Grievance Redressal Ecosystem (`JanSetu1/`)  
**Audit Date:** December 30, 2026  
**Audit Mode:** Read-Only (No source files, database schemas, or dependencies modified)

---

## 1. Current Project Architecture

- **Frontend:** React 19 + Vite 8 + Tailwind CSS v4 (`src/App.tsx`, `src/components/CitizenPortal.tsx`, `CitizenAuthModal.tsx`, `OfficerLoginPanel.tsx`, `OfficerQueue.tsx`, `IncidentGroupsView.tsx`, `TracesAuditView.tsx`, `MasterDataView.tsx`).
- **Backend:** Express 4 + TypeScript (`server.ts`, `server/auth.ts`, `server/store.ts`, `server/postgres.ts`, `server/gemini.ts`, `server/policyEngine.ts`, `server/securityGuard.ts`).
- **Core Domain Logic:** `src/core/grievanceLogic.ts`, `src/core/csvSeed.ts`, `src/core/types.ts`, `src/core/i18n.ts`.
- **Persistence:** PostgreSQL (`pg`) with automatic fallback to `data/jansetu_db.json`.

---

## 2. Existing Features That Must Be Preserved

1. **AI Intake & Multilingual Support:** `runIntakeAgent()` and `transcribeVoiceAudio()` in `server/gemini.ts` (English, Hindi, Marathi).
2. **Description Editing & Re-Analysis:** "Edit Description" (Save/Cancel) and "Re-run Review Details" in `CitizenPortal.tsx`.
3. **Category Correction & Audit:** "Edit Category" in `CitizenPortal.tsx`, `CITIZEN_CATEGORY_OVERRIDE` in `server/store.ts`, preserving `ai_recommended_category_id`.
4. **Citizen Authentication & Ownership:** `registerCitizen`, `loginCitizen`, HttpOnly cookie sessions (`server/auth.ts`), `requireCitizenAuth` on `POST /api/tickets/confirm`, and `GET /api/citizen/tickets`.
5. **Real-Time In-App Notifications:** `citizen_notifications` table, `createCitizenNotification` (deduplicated by `event_key`), Notification Bell in `CitizenPortal.tsx`.
6. **Extension 01 (Live Policy & Schema Changes):** `server/policyEngine.ts`, `policy_versions` table, `POST /api/policies/apply`, live SLA recalculation, and dynamic required fields (including image upload).
7. **Extension 02 (Adversarial Inputs & Prompt Injection):** `server/securityGuard.ts`, `<untrusted_citizen_input>` delimiters, `SECURITY_BLOCKED` audit logging, and PII redaction.
8. **Officer/Admin Workflows & RAG:** `OfficerQueue.tsx`, `retrieveSimilarCases()`, `detectDuplicateGroup()`, `predictSlaRisk()`, `transitionTicketStatus()`.

---

## 3. Extension-Wise Implementation Status (1–7)

| Extension | Title | Status | Existing Files & Modules | Missing Functionality |
|---|---|---|---|---|
| **01** | Live Policy and Schema Changes | **FULLY IMPLEMENTED** | `server/policyEngine.ts`, `server/postgres.ts`, `server/store.ts`, `server.ts`, `MasterDataView.tsx`, `CitizenPortal.tsx` | None (all V2/V3/V4 sequential validation, SLA recalculation, and dynamic fields implemented). |
| **02** | Adversarial Inputs and Prompt Injection | **FULLY IMPLEMENTED** | `server/securityGuard.ts`, `server/gemini.ts`, `server/store.ts` | None (`SECURITY_BLOCKED` logging, PII redaction, and auto-resolve blocking implemented). |
| **03** | Department Dependencies and Hand-off Loops | **NOT IMPLEMENTED** | `src/core/types.ts`, `server/store.ts`, `OfficerQueue.tsx` | `grievance_tasks` & `task_handoffs` tables, dependency blocking, A→B→A loop detection, senior officer alert, parent-open enforcement. |
| **04** | Field Verification and Anti-Spoofing | **NOT IMPLEMENTED** | `CitizenPortal.tsx` (has policy image upload), `OfficerQueue.tsx` | `evidence_items` table, before/after photo comparison, SHA-256 & pHash reuse detection, EXIF inspection, human review queue. |
| **05** | Silent Citizens and Poor Connectivity | **PARTIALLY IMPLEMENTED** | `grievanceLogic.ts` (silence never auto-confirms) | `localStorage` draft saving/resumption, offline submission retry queue, `idempotency_key` on `POST /api/tickets/confirm`, silent-citizen reminder & urgent-unanswered cron. |
| **06** | Recurring Hotspots and Possible Root Causes | **NOT IMPLEMENTED** | `grievanceLogic.ts` (`detectDuplicateGroup` 48h only), `IncidentGroupsView.tsx` | Long-term geographic hotspot clustering (30–90d), distinguishing 1-incident duplicates vs. recurring incidents, root-cause synthesis with uncertainty, officer inspection approval. |
| **07** | Reopening and Escalating Missed Deadlines | **PARTIALLY IMPLEMENTED** | `grievanceLogic.ts` (`dispute` reopens same ticket), `OfficerQueue.tsx` | `escalation_events` table (one-time triggers), 3-tier hierarchy (Duty → Supervisor → Senior), automated SLA-miss scheduler, `requires_human_intervention` flag on Senior miss. |

---

## 4. Recommended Implementation Order

1. **Extension 05 (Silent Citizens & Poor Connectivity):** Add `idempotency_key` to `tickets` + `localStorage` drafts/offline outbox + reminder/escalation background check.
2. **Extension 07 (Reopening & Escalating Missed Deadlines):** Add `escalation_events` + 3-tier escalation + SLA-miss scheduler + human-intervention flag.
3. **Extension 03 (Department Dependencies & Hand-off Loops):** Add `grievance_tasks` & `task_handoffs` + dependency blocking + A→B→A loop detection.
4. **Extension 04 (Field Verification & Anti-Spoofing):** Add `evidence_items` + before/after image comparison + EXIF/pHash reuse detection + human review.
5. **Extension 06 (Recurring Hotspots & Root Causes):** Add `server/hotspotAnalyzer.ts` + `IncidentGroupsView.tsx` hotspot tab + officer inspection approval.

---

## 5. Potential Conflicts and Risks

- **Citizen Auth + Offline Queue (Ext 05):** Offline submissions queued in `localStorage` must only auto-retry when the citizen has an active authenticated session (`401` must pause retry and prompt sign-in without losing the draft).
- **Task Completion vs. Citizen Dispute (Ext 03 & Ext 07):** Reopening a ticket via `dispute` must also reopen or create a follow-up task if all linked tasks were previously marked `completed`.
- **In-Memory State (`server/store.ts`):** All new tables (`grievance_tasks`, `task_handoffs`, `evidence_items`, `escalation_events`) must be persisted in both PostgreSQL (`server/postgres.ts`) and `data/jansetu_db.json`.

---

## 6. Testing Requirements

- Maintain 100% pass rate on all 19 existing tests (`citizenAuthNotifications.test.ts`, `policyEngine.test.ts`, `securityGuard.test.ts`, `grievanceLogic.test.ts`).
- Add dedicated unit/integration tests for Extensions 03, 04, 05, 06, and 07 before marking each complete.
- Run `npm run lint` (`tsc --noEmit`) after every phase.

---

## 7. Safe Implementation Plan

Implement one extension at a time in the order above (05 → 07 → 03 → 04 → 06), adding modular `server/*.ts` services, extending `server/postgres.ts` and `server/store.ts` without breaking existing tables, and verifying with `npm run lint` and `npx tsx --test` after each step.
