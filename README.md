# GrowthMRKTR

AI-powered digital marketing analytics platform for agencies managing paid media campaigns. Built with a multi-agent Claude AI architecture that delivers real-time strategic recommendations across creative, bidding, and audience performance.

## Features

### Budget Pacer
Real-time budget tracking against monthly targets with pacing alerts, manual override support, and spend velocity calculations across all active campaigns.

### AI Strategist (Multi-Agent)
Three Claude AI agents run in parallel and stream results back in real-time via Server-Sent Events (SSE):
- **Creative Analyst** — evaluates ad creative performance and fatigue
- **Bidding & Budget Analyst** — identifies inefficiencies in spend allocation and bid strategy
- **Audience Analyst** — surfaces audience overlap, saturation, and expansion opportunities

Results are prioritized and ranked automatically by the orchestrator.

### Meta Ads Integration
Connects directly to Meta Graph API v21.0 (Facebook/Instagram) to pull live campaign KPIs — impressions, clicks, spend, ROAS, CTR, CPC, and more.

### Funnel Tracker (GoHighLevel)
Full CRM pipeline integration with GoHighLevel (GHL) that syncs all opportunities and maps them through a 7-stage conversion funnel (New Lead → Engaged → Intake Sent → Consult Sent → Deposit Paid → Scheduled → Won). Features include:
- Paginated opportunity sync with contact deduplication (matches GHL UI behaviour)
- Source attribution — win rate and revenue broken down by lead source
- Daily new lead trend chart
- Funnel KPI tracker — compare conversion rates across up to 3 custom date periods vs. targets
- CSV export of raw leads

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 18, TypeScript, Vite, Tailwind CSS, React Router |
| Backend | Node.js, Express, TypeScript |
| AI | Anthropic Claude (`claude-opus-4-6`) with extended thinking + streaming |
| External APIs | Meta Graph API v21.0, GoHighLevel (LeadConnector) API |
| Storage | File-based JSON (no database required) |
| Monorepo | npm workspaces |

## Architecture Highlights

- **Parallel AI agents** — `Promise.all` runs all three analysts concurrently, cutting response time by ~3x vs. sequential calls
- **SSE streaming** — frontend renders each agent's output the moment it's ready, no waiting for all three to finish
- **Fallback handling** — agents degrade gracefully to structured defaults if the API is unavailable
- **Encrypted credentials** — Meta API keys are encrypted at rest before being written to disk

## Getting Started

### Prerequisites
- Node.js 18+
- Anthropic API key
- (Optional) Meta Ads account for live data
- (Optional) GoHighLevel account for Funnel Tracker

### Setup

```bash
# Install all workspace dependencies
npm install

# Configure environment
cp .env.example .env
# Edit .env and add:
#   ANTHROPIC_API_KEY=your_key_here
#   ENCRYPTION_KEY=any_random_32_char_string
#   PORT=3001

# Start development servers (frontend + backend concurrently)
npm run dev
```

- Frontend: http://localhost:5173
- Backend API: http://localhost:3001

### Build for Production

```bash
npm run build
```

## Project Structure

```
growthmrktr/
├── frontend/src/
│   ├── pages/          # BudgetPacer, Strategist, Integrations, etc.
│   ├── components/     # Layout (Header, Sidebar) + UI (Badge, ProgressBar)
│   ├── api/client.ts   # Typed fetch wrapper
│   └── types/index.ts  # Shared TypeScript interfaces
│
└── backend/src/
    ├── agents/         # orchestrator.ts + 3 analyst agents
    ├── routes/         # ai.ts, budget.ts, integrations.ts, meta.ts
    ├── services/
    │   └── metaApi.ts  # Meta Graph API client + KPI calculations
    └── db/
        └── connection.ts  # File-based JSON store
```

## Roadmap

- [ ] Dashboard with cross-campaign overview
- [ ] Ad Insights deep-dive page
- [ ] Media Planner
- [ ] Reports & export
- [ ] Multi-tenant support
- [ ] Auth layer
