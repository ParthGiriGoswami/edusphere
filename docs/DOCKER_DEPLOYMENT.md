# EduSphere Docker & Production Setup

If your downloaded ZIP omitted extensionless `Dockerfile` or hidden `.dockerignore` files, restore them immediately with:

```bash
bash scripts/init-docker.sh
docker compose up --build -d
```

## Included Container Files
- `Dockerfile` and `docker/web.Dockerfile`: Multi-stage Node 22 Alpine image for the React SPA + Express API.
- `services/analytics/Dockerfile` and `docker/analytics.Dockerfile`: Python 3.12 FastAPI analytics and grading microservice.
- `docker-compose.yml`: PostgreSQL 16 (`db/migrations/001_initial_schema.sql`), Redis 7, Python analytics, Node web/API, and Nginx reverse proxy (`nginx/nginx.conf`).
