# Deployment

## Build verification

Run `npm ci`, `npm run typecheck`, and `npm run build`. The verification
workflow runs these checks and the focused domain and read-batching tests.
The default build targets Vercel. The build also invokes the existing migration
runner when `DATABASE_URL` is provided.

## Container

The Dockerfile builds the Nitro Node server and runs it on port 8080.
Compose expects a persistent PostgreSQL connection in `DATABASE_URL`.
The Node preset can also be selected with
`LIFEOS_NITRO_PRESET=node-server` during a build.

Run migrations as a separate deployment step using `npm run db:migrate`
from the source checkout with the intended database configuration. Review
pending migrations and take a database backup before deploying. Roll back
application releases to a compatible version. Database rollback may require a
separate recovery procedure.

## Configuration

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Persistent PostgreSQL connection |
| `LIFEOS_NITRO_PRESET` | Optional build target, `node-server` for containers |
| `HOST`, `PORT` | Node server listener |
| `GEMINI_API_KEY`, `XAI_API_KEY` | Optional assistant providers |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Optional Google integration |
| `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET` | Optional Microsoft integration |
| `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS` | Optional mail delivery |

Supply deployment values through the hosting environment. The liveness
endpoint is `GET /api/health`. It does not check downstream dependencies.
Container execution and hosted deployment require verification in their
respective environments.
