# Staff Profile API contract — approved

- **Status:** approved by the task owner before implementation.
- **Provider / consumer:** Staff Service / Staff Web (Staff role owner).
- **Version:** `/api/v1`, additive read-only endpoint.
- **Authentication:** existing Staff Bearer JWT. The service resolves the employee from the authenticated actor; the request never selects a user or employee.
- **Storage:** read-only access to the existing `users`, `employees`, `branches`, `employee_skills`, `skills`, and `certificates` tables. No migration or writes.

## Endpoint

`GET /api/v1/staff/me/profile`

No query or body is accepted. The employee must be active, linked to an active user with the Employee/Staff role, and verified. Missing employee and branch records return explicit errors. The response is private and has `Cache-Control: no-store`.

## Response

```json
{
  "data": {
    "fullName": "Tên nhân viên",
    "phone": "0900000000",
    "employee": {
      "status": "ACTIVE",
      "verificationStatus": "VERIFIED",
      "experienceYears": 2,
      "responseRate": "95.00"
    },
    "branch": {
      "id": "20",
      "name": "Chi nhánh",
      "addressText": "Địa chỉ chi nhánh"
    },
    "skills": [{ "name": "Vệ sinh nhà", "level": "ADVANCED" }],
    "certificates": [{
      "skillName": "Vệ sinh nhà",
      "issuedAt": "2024-01-02",
      "expiresAt": null,
      "verificationStatus": "VERIFIED"
    }]
  },
  "timezone": "Asia/Ho_Chi_Minh"
}
```

`responseRate` is the stored decimal string. Certificate dates use `YYYY-MM-DD`; no certificate is represented by an empty array, and a certificate without an expiry date uses `null`. Skill and certificate lists are limited to 100 each; exceeding the limit returns `503 PROFILE_TOO_LARGE`, never a partial profile.

The DTO is an allowlist. It does not expose password/hash, email (not present in the supplied schema), document URLs, account IDs for other users, or private certificate content. Unknown upstream fields are discarded by the BFF.

## Errors and BFF

The Staff Web uses only its same-origin `GET /api/staff/profile` BFF. It binds the displayed account ID to the server session, then forwards a server-owned Bearer token to the fixed Staff Service path. The browser cannot supply an upstream URL, `employeeId`, or `userId`. The BFF validates and whitelists the JSON response, uses `no-store`, and enforces a finite upstream timeout and 256 KiB response limit.

| HTTP | Code | Meaning |
| --- | --- | --- |
| 400 | `VALIDATION_ERROR` | Unsupported query or invalid session-account binding |
| 401 | `UNAUTHENTICATED` / `SESSION_EXPIRED` | Missing/expired authentication |
| 403 | `STAFF_INACTIVE` / `STAFF_VERIFICATION_REQUIRED` | Account or employee is inactive/unverified |
| 404 | `EMPLOYEE_PROFILE_NOT_FOUND` / `BRANCH_NOT_FOUND` | Required self profile relation is absent |
| 409 | `STAFF_SESSION_CHANGED` | Displayed account no longer matches the current server session |
| 502 | `STAFF_INVALID_RESPONSE` | Upstream response violates the DTO contract |
| 503 | `DATABASE_SCHEMA_INCOMPATIBLE` / `DATABASE_UNAVAILABLE` / `PROFILE_TOO_LARGE` | Storage unavailable or profile exceeds its explicit bound |

Backend contract tests cover JWT-derived ownership, verified employee checks, read-only SQL, DTO allowlisting, and the mounted route. BFF tests cover same-origin GET, account/session binding, fixed upstream path, response validation, and no-cache behavior. These tests use dependency doubles and do not claim a live DB/API deployment.
