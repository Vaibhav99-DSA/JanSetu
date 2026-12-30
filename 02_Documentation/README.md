# JanSetu (Crisis Guardian) — Citizen Grievance Redressal Platform

JanSetu is an AI-powered, multi-department civic grievance management platform designed to bridge the gap between citizens and government departments, turning public complaints into verified resolutions.

## Key Features
- **Citizen Portal**: Registered & anonymous complaint submission, voice/text intake, interactive Leaflet location picker, evidence upload, and private tracking-code lookup.
- **AI Complaint Intelligence**: Gemini API-powered classification, department routing, severity/urgency detection, and bilingual/multilingual AI chatbot.
- **Multi-Role RBAC**: Five-role hierarchy (Super Admin, Central Admin, Department Admin, Department Officer, Citizen) with strict department & ticket isolation.
- **SLA & Auto-Escalation**: Configurable priority-based SLA deadlines (4h/24h/72h/7d) and automatic Tier 1 → Tier 2 → Tier 3 escalation.
- **Smart Notifications**: Persistent PostgreSQL-backed SMS & Email delivery queue with exponential backoff retries.
- **Grievance Map & Hotspots**: Interactive Leaflet map with marker clustering and recurring-hotspot detection.

## Technologies Used
- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, Leaflet, IBM Plex Sans
- **Backend**: Node.js, Express, TypeScript (`tsx`), Zod, Gemini API (`@google/genai`)
- **Database**: PostgreSQL (with automatic local JSON fallback for development)

## Architecture
- `01_Source_Code/Frontend/` — React SPA, components, Leaflet maps, and Material Grey + Blue Grey theme.
- `01_Source_Code/Backend/` — Express API server, RBAC, Gemini AI router, escalation engine, and notification worker.
- `01_Source_Code/Database/` — Policy fixtures, grievance archive, and database seeds.
- `06_Setup_Instructions/` — Installation guide, dependencies, and environment configuration.

## Setup Instructions
See [06_Setup_Instructions/Installation_Guide.md](../06_Setup_Instructions/Installation_Guide.md) and [06_Setup_Instructions/Environment_Configuration.md](../06_Setup_Instructions/Environment_Configuration.md).
