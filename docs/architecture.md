# LifeOS architecture

## Runtime

```mermaid
flowchart LR
  B[Browser] --> R[TanStack routes and React UI]
  R --> F[Server functions]
  F --> D[LifeOS domain operations]
  D --> P[(PostgreSQL)]
  F --> I[Calendar and assistant integrations]
  H[Health endpoint] --> N[Nitro runtime]
```

The existing TanStack Start application remains a modular monolith. Its routes
own screen composition, shared components own the visual system, and the
LifeOS modules contain domain operations and integration adapters. This keeps
the deployment and transaction model simple while allowing multiple application
instances to share PostgreSQL. The embedded database is intended for previews.

## Read path

The workspace snapshot serves the existing screens. Independent reads run in
bounded batches of four to reduce sequential round trips without issuing every
query at once. The client ignores superseded refresh responses so an older
snapshot cannot overwrite a newer one. The snapshot still transfers data for
multiple domains on each refresh. Domain-specific cursor pagination and
incremental refresh are the next steps for larger workspaces.

## Scaling decisions

Run application instances behind the hosting platform's request routing and
use a persistent PostgreSQL service. Size connection pools against the database
connection budget and maximum instance count. Measure query latency, snapshot
size, memory and request duration before increasing concurrency.

Redis, replicas, sharding, CQRS and separate services are deferred until
measurements demonstrate a need. The current automation execution depends on
workspace activity. A durable job queue and independent scheduler remain
necessary for execution while users are offline.

## Operational limits

The health endpoint reports process liveness only. Database availability and
external provider health require separate monitoring. Production capacity,
failover and recovery objectives have not been established by load tests.
Database backups and restore exercises must be configured with the database
provider before production use.
