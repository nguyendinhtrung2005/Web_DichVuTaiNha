> Historical implementation snapshot before the owner decisions of 2026-11-27. Current policy, API and SQL are defined in [admin-crud-contract-20261127.md](admin-crud-contract-20261127.md). In particular legacy reviews are PRIVATE, visibility mode is unsupported, and Staff first activation requires provenance. Old counts below are baseline evidence, not current acceptance.

# Admin CRUD and review moderation — guarded QA contract v1

Date: 2026-11-27. Worktree: CleanHome_Unified_Integration, branch fix/cleanhome-unified-integration.
This extends the accepted read-only directory contract. No DDL, fixture or MySQL business write has been executed for this iteration. CASH_FULL_E2E_REAL_PASS and FULLFLOW_E2E_REAL_PASS are retained historical evidence; they do not validate these new writes.

## Current readiness and activation

- Account and service create/edit/disable, Admin review decisions, frontend forms and operation recovery are implemented behind server capabilities. API mode has no local write fallback.
- Default ADMIN_CRUD_ENABLED is OFF. NODE_ENV=production is explicitly disabled. A missing schema or private HMAC key refuses writes before obtaining a business connection.
- Proposed SQL is databases/proposals/009_admin_crud_review_moderation.DRAFT.sql, not an applied/automatically discovered migration. Owner DDL approval and an independent clone rehearsal are still required. SHA-256: a979d53dca3a86753ca7753bf712132a8db987ab14915d2d73962910c6b92881.
- The two unanswered policy choices remain guarded: Staff provisioning blocked by default; new-review moderation mode off by default. No configuration has been enabled or changed.
- loadAdminWriteSettings reads server-only ADMIN_CRUD_ENABLED, ADMIN_CRUD_HMAC_KEY_FILE, ADMIN_STAFF_CREATE_MODE, REVIEW_MODERATION_MODE and NODE_ENV. No NEXT_PUBLIC_* secret, generated credential or credential file is included in Git.
- ADMIN_CRUD_HMAC_KEY_FILE must name an absolute local regular file containing exactly 32 random bytes; only a separately approved QA setup should provision it, outside source/runtime/cache. Do not print its value. The same QA key must survive retry/restart; changing it invalidates comparison of old operation payloads. Rotate only with an explicit recovery plan.
- The optional Staff mode is pending: users INACTIVE plus employees PENDING/INACTIVE in one transaction. It is a proposal pending owner decision, not automatic verification/activation.
- The optional review modes are preapproval (new PENDING) or visibility (new APPROVED). Legacy reviews without a moderation row retain visibility. After the new table exists, mode off blocks new Customer reviews with REVIEW_MODERATION_POLICY_REQUIRED; select and test the policy before deploying that schema. Admin CRUD OFF must never make rejected reviews public.

## API, authentication and request contract

All routes below require the existing Admin JWT/JWKS, live introspection, Admin CORS origin and no-store response handling. Gateway forwards only declared method/path pairs. There is no DELETE endpoint or public/internal bypass. Non-Admin or inactive actors are rejected again under a users row lock inside the write transaction.

| Method | Path | Provider | Behavior |
| --- | --- | --- | --- |
| GET | /api/v1/admin/{accounts,services,reviews} | User / Catalog / Review | Existing bounded search, sort, filters and pagination retained |
| GET | /api/v1/admin/{kind}/capabilities | Same provider | enabled/reason/create/update/disable/staffCreate/moderation; schema/config guards |
| GET | /api/v1/admin/{accounts,services}/options | Same provider | Real active branches or real categories; no invented identifiers |
| GET | /api/v1/admin/{kind}/{id} | Same provider | Detail and opaque expectedVersion; Admin accounts protected |
| GET | /api/v1/admin/{kind}/operations/{operationId} | Same provider | Only the authenticated actor's committed receipt; otherwise UNKNOWN |
| POST | /api/v1/admin/{accounts,services} | User / Catalog | Create, HTTP 201; explicit operationId and reason |
| PUT | /api/v1/admin/{accounts,services}/{id} | Same provider | Edit with expectedVersion; no implicit upsert |
| PATCH | /api/v1/admin/{accounts,services}/{id}/status | Same provider | Account disable only; service hide/show |
| PATCH | /api/v1/admin/reviews/{id}/moderation | Review | APPROVED or REJECTED, policy/schema gated |

Common write body: operationId UUID, reason 3–500 characters; updates also require expectedVersion (64 lowercase hex). Unknown body fields are rejected. IDs are canonical positive signed-BIGINT strings. JSON content type is mandatory. Response envelope remains {data:...}; successful data is {id,version,status?,operationId,replayed}. No password, password hash or arbitrary submitted body is copied into a response/receipt.

Accounts:
- POST name, phone, email optional, password using the unchanged shared password rules (8–128 characters, <=256 bytes), role customer or separately approved staff; Staff also needs an existing active branchId.
- PUT name, phone, email optional. Omitted email is preserved; explicit blank clears it. No role, password, employee identity or account status update is accepted through this endpoint.
- PATCH status=locked only. Self/Admin edits and disabling Admin are prohibited. Staff with any nonfinal assignment cannot be disabled; assignments/bookings are never silently cancelled. Reactivation returns 409 ACCOUNT_REACTIVATION_POLICY_REQUIRED until session revocation semantics are specified and tested.
- Existing Auth hashing, both scrypt formats, JWT/refresh/role/cookie semantics are unchanged. No account is physically removed.

Services:
- POST/PUT categoryId, name(2–150), description(1–5000), unit(1–20), price(DECIMAL(12,2) bounds), integer durationMinutes>=1. Creating requires customerConfig v1 with explicit group, pricingMode, quantityLabel, minimum/default quantity, baseMinutes; no policy is inferred from quantity.
- PUT can omit customerConfig to preserve existing canonical fields, included/excluded/scope/images. If explicitly edited, known fields merge; stale cleaningType is removed when leaving the cleaning group.
- Only active categories can receive new/reclassified/activated services. PATCH status active/inactive changes visibility, retaining the service row and all booking snapshots. No price, stock, booking or payment history is rewritten.

Reviews:
- Existing single rating remains single; employeeId means employees.id, not users.id. Customer review creation still requires an owned completed booking with a representative employee.
- Proposed moderation uses a separate state/revision/actor/reason row and receipt. Customer review + initial moderation row commit atomically; partial table definitions fail closed.
- Public service-rating aggregates exclude PENDING/REJECTED; own Customer history preserves the review and its state, with no internal moderation reason. Legacy rows without moderation remain visible. Admin decisions alter visibility, never the rating/comment.
- New Admin list filter moderation=PENDING/APPROVED/REJECTED is enabled only when the actual schema is readable. Existing read-list capabilities.write/moderation=false are retained for backward compatibility; new controls use the separate capabilities endpoint.

## Transaction, retry and audit

1. Validate and gate config/schema, then connect. Acquire actor row lock, then receipt operation lock; serialize duplicate commands without trusting client button state.
2. HMAC-SHA256 signs the canonical actor/resource/action/target/body with the private QA key. Password inputs are never kept as a reusable plaintext receipt or unkeyed audit hash.
3. A PENDING receipt, business mutation and COMMITTED receipt/result share one InnoDB transaction. Updates lock their resource and compare expectedVersion to refuse stale overwrite.
4. A completed identical command replays the original result. Different payload/actor/resource/action with the same operationId is 409 ADMIN_OPERATION_CONFLICT. Duplicate unique identity cannot create a second account.
5. Lost commit acknowledgement destroys the connection and returns ADMIN_COMMIT_OUTCOME_UNKNOWN. Rollback failure destroys it and returns ADMIN_ROLLBACK_UNCONFIRMED. Fatal transport sessions never re-enter the pool. Retry with the same operation and original body; no automatic new operation ID.
6. Deadlock/lock timeout is a controlled 409 ADMIN_RETRY_SAME_OPERATION; no server auto retry. Actor/resource locks and receipt PK are required even with concurrent Admins.
7. Frontend keeps an uncertain body's sensitive fields only in memory. sessionStorage stores only actor/kind/action/target/operationId, not form/password/contact data. F5 recovers a metadata-only pending command and blocks new writes until receipt/audit is resolved. UNKNOWN is not proof that no change occurred. There is intentionally no blind abandon/new-ID action.
8. Success is shown only after a validated server receipt or committed-operation lookup, then a server reload. Malformed responses remain uncertain. Abort on read/account switch prevents stale directory data; logged-out users render no mutation controls.

Important errors: 400 validation, 401/403 RBAC, 409 stale/duplicate/conflicting operation/policy/unfinished Staff work, 415 media type, 503 disabled/missing key/missing schema/partial moderation/uncertain transaction. No raw SQL, key or submitted credential is returned.

## Evidence and next approval boundary

- Backend: 109/109 MOCK_PASS (including loopback HTTP/JWT and SQL/transaction doubles, not MySQL writes).
- Frontend: 68/68 MOCK_PASS. Four additional form/recovery cases are prepared but NOT_RUN because RAM guard failed before execution.
- Typecheck Admin: BLOCKED_RAM_BELOW_3_GIB; Customer/Staff: NOT_RUN after the guard stopped the sequence. No fresh build or Chrome/WRITE_REAL_TEST evidence exists.
- Current DDL/schema comparison uses previously attested 49-table/337-row QA metadata. MySQL 3309 remains OFF; no fresh read/write claim is made. DDL proposal adds two InnoDB tables, three FKs and five CHECKs; no ALTER/backfill or financial data change.
- See qa/unified/admin-crud-acceptance-20261127.json, databases/proposals/009_admin_crud_review_moderation.PLAN.txt and private ADMIN_WRITE_QA_APPROVAL_SCOPE.txt. Before real writes: owner policy choices, DDL clone/apply approval, private QA HMAC setup, exact fixture approval and stable resources/build are all required.
