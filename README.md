# ShipGate — Automated DevOps Pipeline Mini-Project

End-to-end reference project demonstrating an automated path from a Git commit to a containerized, deployed, and monitored Node.js/Express microservice with no manual build or deployment steps.

## Repository Structure

```text
.
├─ .github/
│  └─ workflows/
│     └─ ci-cd.yml                          # Build, lint, test, push SHA-tagged image, deploy & smoke test
├─ app/
│  ├─ src/
│  │  ├─ app.mjs                            # Express Task API, health endpoint, fault injection
│  │  ├─ metrics.mjs                        # Prometheus exposition store, rolling series, alert rules
│  │  └─ server.mjs                         # Standalone container entrypoint
│  └─ tests/
│     └─ app.test.mjs                       # Unit and HTTP integration tests (node:test)
├─ monitoring/
│  ├─ prometheus.yml                        # Scrapes app:3000/metrics every 5s
│  ├─ alert_rules.yml                       # ServiceDown, HighErrorRate, HighLatencyP95 rules
│  └─ grafana/
│     ├─ provisioning/                      # Auto-wired Prometheus datasource & dashboard provider
│     └─ dashboards/
│        └─ app-dashboard.json              # Pre-built service health & metrics dashboard
├─ Dockerfile                               # Multi-stage non-root Node 22 Alpine image with HEALTHCHECK
├─ docker-compose.yml                       # Runs app + Prometheus + Grafana together locally
├─ server.ts                                # Full-stack entrypoint serving the API + live control UI
└─ README.md
```

## Quick Start

### 1. Run Locally (API + Interactive Control & Demo Console)
```bash
npm install
npm run dev
```
Open `http://localhost:3000`.

### 2. Run the Unit & Integration Test Suite
```bash
npm test
```
Simulate a failing test to verify CI catches regressions:
```bash
SIMULATE_TEST_FAILURE=1 npm test
```

### 3. Run the Full Container + Monitoring Stack
```bash
GRAFANA_ADMIN_PASSWORD=your-local-password docker compose up --build
```
- **Task API**: `http://localhost:3000/api/health` and `http://localhost:3000/metrics`
- **Prometheus**: `http://localhost:9090` (check *Status → Targets* and *Alerts*)
- **Grafana**: `http://localhost:3001` (dashboard auto-provisioned under *DevOps Mini-Project*)

## Required GitHub Actions Secrets (for CD)

Configure these under **Repository → Settings → Secrets and variables → Actions**:
- `DOCKERHUB_USERNAME` — Docker Hub account username
- `DOCKERHUB_TOKEN` — Docker Hub access token with write scope
- `DEPLOY_HOOK_URL` — Render or Railway deploy webhook URL
- `DEPLOY_HEALTH_URL` — Public health endpoint URL (e.g. `https://your-service.onrender.com/api/health`)

## Key Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Readiness probe (`200 ok` or `503 unhealthy`) |
| `GET` | `/api/info` | Service metadata, version, and commit SHA |
| `GET` | `/api/tasks` | List tasks (optional `?status=todo\|in_progress\|done`) |
| `POST` | `/api/tasks` | Create a validated task |
| `PATCH` | `/api/tasks/:id` | Update task title, status, or priority |
| `DELETE` | `/api/tasks/:id` | Delete a task |
| `GET` | `/metrics` | Prometheus text exposition format metrics |
