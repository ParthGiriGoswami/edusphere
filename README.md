# EduSphere — Learning Management, Course Authoring & Assessment Platform

EduSphere is a full-stack, production-ready Learning Management System featuring role-based access control, sequential lesson unlocking, deterministic MCQ & rubric grading, a bounded Python FastAPI analytics microservice, dual Light/Dark theme switching, and full Docker Compose containerization.

## Architecture Overview

```
Browser (React + TypeScript + Tailwind v4 Light/Dark)
   │
   ▼  HTTP / Bearer Session Token / Idempotency-Key
Nginx Reverse Proxy (docker-compose)
   │
   ├──► Express API Server (server.ts, Node 22 + Zod + SQLite/Postgres)
   │       ├── Auth & RBAC (scrypt + HMAC session tokens + revocation)
   │       ├── Sequential Unlock & Prerequisite Engine
   │       ├── Atomic Assessment Attempts & Certificate Eligibility
   │       └── Sandbox Payment Webhook (HMAC-SHA256) & Object Storage
   │
   └──► Python FastAPI Analytics Service (services/analytics/main.py)
           ├── Deterministic MCQ & Rubric Scoring
           ├── CSV Question Bulk Validator
           └── Transparent Cohort & At-Risk Indicators
```

## Quick Start (Local Development)

1. Copy environment template:
   ```bash
   cp .env.example .env
   ```
2. Install dependencies and run the full-stack server on port 3000:
   ```bash
   npm install
   npm run dev
   ```
3. Run automated verification:
   ```bash
   npm run lint
   npm test
   ```

## Docker & Production Deployment

Run the full containerized stack (Nginx reverse proxy, Node.js web/API server, Python FastAPI analytics service, PostgreSQL 16, and Redis 7):

```bash
# Optional: restores root Dockerfile, services/analytics/Dockerfile, and .dockerignore if stripped by archive export
bash scripts/init-docker.sh

docker compose up --build -d
```

- Web & API entrypoint: `http://localhost` (proxied to `web:3000`)
- Health & readiness endpoints: `GET /api/health` and `GET /api/ready`
- PostgreSQL initial migration: `db/migrations/001_initial_schema.sql`

### Production Safeguards
- Non-root container execution (`USER node` and `USER appuser`) with Docker healthchecks.
- Private internal network (`edusphere_internal`) isolating PostgreSQL, Redis, and the Python analytics service from public exposure.
- Transactional `BEGIN IMMEDIATE` locks and composite `UNIQUE` database constraints preventing duplicate enrollments, duplicate submissions, or attempt limit bypasses.
- Server-authoritative certificate eligibility checks and constant-time HMAC signature verification.

## API Documentation & Incident RCA
- OpenAPI 3.1 Specification: `docs/openapi.yaml`
- Postman Collection: `docs/postman_collection.json`
- Python Service Tests: `pytest services/analytics/tests -v`
