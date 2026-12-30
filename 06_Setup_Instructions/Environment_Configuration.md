# Environment Configuration

Copy `.env.example` to `.env` and configure the following variables:

- `PORT`: Server port (default: `3000`)
- `DATABASE_URL`: PostgreSQL connection string (optional in local dev)
- `GEMINI_API_KEY`: Google Gemini API key for AI complaint classification and chatbot
- `VITE_API_BASE_URL`: Backend base URL for separated frontend/backend deployments (e.g. Vercel → Render)
- `OFFICER_PASSWORD_SALT` / `SESSION_SECRET`: Security secrets for authentication
