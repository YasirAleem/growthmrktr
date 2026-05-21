# GrowthMRKTR — Claude Context

## What This App Is

AI-powered digital marketing analytics platform for agencies managing paid media campaigns. Core tools: Budget Pacer (real-time budget tracking vs. monthly budgets) and Strategist (three parallel Claude agents analyzing creative, bidding/budget, and audience performance).

## Tech Stack

- **Frontend**: React 18 + TypeScript + Vite + Tailwind CSS (custom dark theme) + React Router
- **Backend**: Node.js + Express + TypeScript
- **AI**: Anthropic Claude (`claude-opus-4-6`) via `@anthropic-ai/sdk` with extended thinking enabled
- **External API**: Meta Graph API v21.0 (Facebook/Instagram Ads)
- **Storage**: File-based JSON (no database) — `data/budgets.json`, `data/integrations.json`
- **Monorepo**: npm workspaces (`frontend/`, `backend/`)

## How to Run

```bash
npm install          # installs all workspaces
cp .env.example .env # fill in ANTHROPIC_API_KEY, PORT=3001, ENCRYPTION_KEY
npm run dev          # starts both frontend (localhost:5173) and backend (localhost:3001)
npm run build        # compiles both workspaces
```

## Project Structure

```
frontend/src/
  pages/          # BudgetPacer, Strategist, Integrations, Dashboard, Placeholder
  components/
    layout/       # Header, Sidebar
    ui/           # Badge, ProgressBar, SyncModal
  api/client.ts   # Fetch wrapper (get, post, put, del)
  types/index.ts  # Shared TypeScript interfaces

backend/src/
  index.ts        # Express setup, CORS, route registration
  agents/         # orchestrator.ts + 3 analyst agents (run in parallel via Promise.all)
  routes/         # ai.ts, budget.ts, integrations.ts, meta.ts
  services/
    metaApi.ts    # Meta Graph API client, credential encryption, KPI calculations
  db/connection.ts # File-based JSON store with seed defaults
```

## Key Architecture Patterns

- **AI streaming**: `/api/ai/analyze` uses Server-Sent Events (SSE) — frontend reads recommendations in real-time as agents complete
- **Three parallel agents**: Creative Analyst, Bidding & Budget Analyst, Audience Analyst — all run concurrently in `orchestrator.ts`, results sorted by priority
- **Vite proxy**: Dev-only, proxies `/api/*` to `localhost:3001` (avoids CORS during dev)
- **Fallback data**: Meta API falls back to mock KPIs if credentials not connected; agents fall back to hardcoded recommendations if JSON parsing fails
- **Credential encryption**: XOR cipher (basic, not production-grade) using `ENCRYPTION_KEY` env var

## What's Complete vs. Placeholder

**Working:**
- Budget Pacer (full budget tracking, pacing, manual updates)
- Strategist (streaming AI analysis with 3 agents)
- Integrations (Meta Ads credential management)

**Coming Soon (placeholders):**
- Dashboard, Ad Insights, Media Planner, Note Taker, Funnel Tracker, Shared Links, Testing, Reports, Audit Log, Learnings

## Known Limitations / Technical Debt

- Hardcoded client ID `'cheeky-denver'` throughout — multi-tenant not yet supported
- No auth layer — all client data is accessible without login
- XOR encryption is not cryptographically secure
- No test files exist
- JSON file storage doesn't scale — SQLite/Postgres migration needed eventually
- Some `any` types in Meta API response parsing
