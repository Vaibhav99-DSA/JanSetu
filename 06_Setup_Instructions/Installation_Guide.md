# Installation Guide

## Prerequisites
- Node.js 20+ and npm
- PostgreSQL 14+ (optional; falls back to local JSON storage if `DATABASE_URL` is not set)

## Steps
1. Clone the repository:
   ```bash
   git clone https://github.com/barwalyash36-coder/JanSetu.git
   cd JanSetu
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Configure environment variables (see `Environment_Configuration.md`).
4. Run development server:
   ```bash
   npm run dev
   ```
5. Run lint, build, and automated tests:
   ```bash
   npm run lint
   npm run build
   npx tsx --test
   ```
