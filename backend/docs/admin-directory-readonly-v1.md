> Historical read-only acceptance baseline. The guarded write implementation and current limitations are documented in [admin-directory-write-v1.md](admin-directory-write-v1.md). No write/DDL acceptance is implied by the historical read tests.

# Admin directories: read-only v1

Scope: the project owner authorized completing Admin integration in `CleanHome_Unified_Integration`. These additive GET endpoints use the existing User, Catalog and Review providers; no schema, Auth policy, domain write flow or feature flag is changed. Source inspection found no equivalent Admin endpoints to reuse. The Customer public catalog and product Admin APIs stay unchanged.

| Endpoint | Provider / data | Query filters | Sort allowlist |
| --- | --- | --- | --- |
| GET /api/v1/admin/accounts | User; users; Customer/Employee only | q, role=customer/staff, status=active/locked | created-desc (default), created-asc, name-asc, name-desc |
| GET /api/v1/admin/services | Catalog; services and existing category relation; includes inactive services/categories | q, status=active/inactive, categoryId | name-asc (default), name-desc, price-asc, price-desc |
| GET /api/v1/admin/reviews | Review; reviews | q (comment or booking ID), rating=1..5, bookingId, employeeId | created-desc (default), created-asc, rating-desc, rating-asc |

Common query: page=1..100000 (default1), limit=1..50 (default8); q trimmed, max120. IDs are canonical positive signed-BIGINT strings. Duplicate or unknown query keys fail400. Status and role retain the lowercase frontend contract. All query values are bound; literal search escapes !/%/_ with ESCAPE '!'. Sort SQL uses constant maps and an ID tiebreaker.

Response envelope uses the existing `{data: ...}` HTTP contract. Data is `{items,total,page,limit,capabilities:{write:false,moderation:false}}`.
- Account fields reuse canonical userDto: id, code, name, phone, email (empty if absent), role, status, createdAt; no password_hash/token/key. The existing canonical DTO maps every non-ACTIVE user to locked; locked filter therefore uses status<>ACTIVE. Admin accounts are excluded from this managed list. Address is not displayed/invented by the new view.
- Services reuse canonical Catalog serviceDto, including unknown pricing/minimum flags; categoryActive is explicit and independent of service.status. A service with an inactive category is not presented as bookable. No policy is inferred from quantity.
- Reviews expose id, bookingId, employeeId, rating, comment, createdAt. employeeId means employees.id, never users.id. Schema stores one rating: no second service/staff score or customer/staff name is synthesized. There is no persisted moderation state in the current schema.
- Timestamp output is ISO from the existing provider conventions; frontend displays Asia/Ho_Chi_Minh.

Security: every provider route uses the existing auth=admin authenticator, live JWT/JWKS+introspection and existing Admin-origin CORS checks. Gateway has only these three additive GET declarations; no write handler, internal API exposure, bypass or new credential. Existing 401/403/error envelopes and no-store semantics remain. Authentication errors and invalid data never fall back to local demo rows.

Frontend: each existing exported Admin page selects AdminDirectory in PORTAL_API_ENABLED mode, before reading any local state. When API is explicitly disabled, the original local implementation is retained. Server search/filter/sort/page, loading/error/empty, abort, stale-response and account-switch protections are implemented. API mode disables all unsupported mutation controls and states that only viewing/search/filtering is supported. No local success toast or fake persistence.

## Remaining write contracts (not implemented; no migration/fixture permission implied)
1. Account create/edit/lock: Auth-owned credential issuance, Employee bootstrap consistency, duplicate identity handling, role allowlist, self/last-Admin protections, existing-session invalidation, operation IDs, audit and concurrency/versioning must be specified. Never create default credentials, infer positions or edit password hashes directly.
2. Service create/edit/status: finalize canonical customer_config v1 mapping and actual category IDs; validate pricing/minimum/duration/image data; preserve existing booking price/description snapshots. Prefer disable over destructive deletion with history. Define version/idempotency/audit behavior and approve isolated fixture tests before DB writes.
3. Review moderation: current reviews table has no hidden/status/reason/version/actor audit. Need separately reviewed migration and contract for moderation state, reason, actor/time/version, retention, idempotency, and consistent exclusion from Customer summary/list. Never invent hidden=false or reuse localStorage as server persistence.

## Other inspected blockers
- Product order complete/cancel: app.js still returns409 PRODUCT_FULFILLMENT_POLICY_REQUIRED. Stock reserve/release and transaction recovery exist; fulfillment/shipping/partial-cancel/return accounting policy and safe real fixtures remain missing. No guard was lifted.
- Service cancellation/reschedule: prior QA acceptance retained; flags unchanged (QA reschedule was already true, cancellation false). Paid/benefit/financial branches stay guarded; no new cancellation run.
- Refund: ledger obligations are distinct from executed refunds. There is no authorized real money movement or payout integration. Keep these guards and do not create financial policy.
- Staff income: DEMO_INCOME_POLICY illustrates estimates from own DONE assignments and verified times only. Configured-policy adapter is not wired. Missing approved rates/effective dates/allocation for teams, approval ledger, payable/paid events, tax/deductions and payout contract. No production earnings implied.
- Session: keep the two accepted scrypt formats and existing JWT/role/cookie lifetimes. Refresh remains disabled; no30-day persistent session is claimed; portal in-memory session state does not survive Auth restart. No token/security policy change here.

Test classification and current evidence: see qa/unified/admin-directory-acceptance-20261126.json and the private task report on D. A genuine read of an empty reviews list is not evidence for nonempty rendering or moderation writes. New database fixture writes need separate owner approval. No FULLFLOW/Cash replay is necessary for these additive directories unless regression identifies an affected path.
