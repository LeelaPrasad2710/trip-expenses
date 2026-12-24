# V2 JSON API

Production requires Firebase Bearer ID token on all protected routes, exact APP_ORIGIN for browser cross-origin requests. Same-origin recommended. Demo mode only loopback. Requests with bodies use application/json, max 12 MB. Error shape: {"error":"message"}.

| Method | Path | Purpose |
|---|---|---|
| GET | /api/health | Process liveness |
| GET | /api/ready | DB readiness |
| GET | /api/me | Current user uid/name and demo flag |
| GET | /api/trips | Authorized trip documents |
| GET | /api/trips/{id} | Authorized trip document |
| PUT | /api/trips/{id} | Save trip atomically: {"trip": {...},"op":"UUID"} |
| POST | /api/trips/{id}/invite | Owner creates one-time invitation: {"role":"viewer"|"contributor"|"admin"} |
| POST | /api/join | Consume one-time invitation: {"token":"..."} |
| GET | /api/trips/{id}/access | Owner reads ACL |
| POST | /api/trips/{id}/access | Owner updates/revokes known ACL member: {"uid":"...","role":null or role} |

PUT uses client-generated random UUID for offline creation (trip.rev = 0). Existing trip must send the latest rev. Server checks ownership, roles and exact totals and assigns revision + 1. Replayed operation ID returns the stored result; a changed stale revision gives HTTP 409. The server derives audit entries and authoritative expense creation UID/timestamp. Existing expenses cannot be removed from the document: set deleted=true. GET includes role field for clients; it is not accepted as authority. 401 unauthenticated, 403 forbidden, 404 hidden/not found, 409 conflict, 413 too large, 422 invalid data, 429 slow down, 500/503 temporary failure. Full definitions in shared/domain.d.mts and shared/domain.mjs.
