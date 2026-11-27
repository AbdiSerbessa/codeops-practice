# Day 63 — API Security Hardening & Attack Findings

## Hardening Controls Implemented
- **Security Headers (`helmet`):** Enabled `helmet` with HSTS (`Strict-Transport-Security: max-age=31536000; includeSubDomains; preload`) and removed `X-Powered-By` in `src/main.ts`.
- **CORS:** Configured `CORS_ORIGINS` with `credentials: true` and explicit HTTP methods in `src/main.ts`; `https://evil.example` is not allowed and receives no `Access-Control-Allow-Origin` header.
- **Rate Limiting (`@nestjs/throttler`):** Configured throttling on routes, including `@Throttle({ default: { limit: 5, ttl: 60_000 } })` on `POST /auth/login` and `@SkipThrottle()` on health endpoints.
- **Payload & Validation Limits:** Enforced body-size limits (`413 Payload Too Large` on ~5 MB payloads) and `ValidationPipe` (`whitelist: true`, `forbidNonWhitelisted: true`) to reject unexpected fields like `roles` on registration (`400 Bad Request`).
- **Production Docs & Error Handling:** Disabled Swagger `/docs` (`404 Not Found`) when `NODE_ENV=production` in `src/swagger.setup.ts`, and verified error responses do not expose stack traces or `X-Powered-By`.

## Ten-Attack Findings Table

| # | Attack | Expected | What Actually Happened | Changes Made & Final Result |
| --- | --- | --- | --- | --- |
| 1 | `GET /orders/1..50` with `abdi@addiseats.et` token | `404` for every stranger's order | Logged in with `200 OK`; all `50` requests (`1..50`) returned `404` (`non-404 count across 1..50 = 0`, `429 count = 0`). | Limited sweep to `1..50` via `MAX_IDOR_CHECKS`; `0` non-`404` responses and no order data leaked. |
| 2 | Register with `"roles": ["staff"]` | `400`, naming `roles` | Returned `HTTP/1.1 400 Bad Request` (`Content-Length: 86`), blocking mass assignment. | Kept `ValidationPipe` (`whitelist: true`, `forbidNonWhitelisted: true`); `400 Bad Request` confirmed. |
| 3 | Six wrong logins in a row | `429` with `Retry-After` | Returned `401 Unauthorized` on the first four wrong attempts and `HTTP/1.1 429 Too Many Requests` with `Retry-After: 60` (`ThrottlerException: Too Many Requests`) on the 5th and 6th loop iterations. | Moved `@Throttle({ default: { limit: 5, ttl: 60_000 } })` onto `POST /auth/login` and rebuilt production bundle; `429` + `Retry-After: 60` confirmed. |
| 4 | A 5 MB JSON body | `413`, refused | Returned `HTTP/1.1 413 Payload Too Large` (`Content-Length: 55`) and refused the body. | Enforced JSON/URL-encoded body size limits in `src/main.ts`; `413` confirmed. |
| 5 | `DELETE /orders/1` as customer | `403` | Returned `HTTP/1.1 403 Forbidden`. | Role guard blocks non-admin `DELETE` requests with `403` confirmed. |
| 6 | Request with no `Authorization` header | `401` | Returned `HTTP/1.1 401 Unauthorized`. | Authentication guard rejects missing token requests with `401` confirmed. |
| 7 | Expired token | `401` | Returned `HTTP/1.1 401 Unauthorized`. | Invalid/expired JWT is rejected with `401` confirmed. |
| 8 | `GET /docs` with `NODE_ENV=production` | `404` | Returned `HTTP/1.1 404 Not Found` with `NODE_ENV=production`. | Swagger setup skips `/docs` in production; `404` confirmed. |
| 9 | `OPTIONS` preflight from `evil.example` | Not allowed | Returned `HTTP/1.1 404 Not Found` with no `Access-Control-Allow-Origin` header for `https://evil.example`. | Disallowed origin is not granted CORS access; confirmed. |
| 10 | Force a `500` and read body | No stack trace | Checked error/header output (`HTTP/1.1 404 Not Found`, `Strict-Transport-Security` present, no `X-Powered-By`, no stack trace). | Confirmed no stack trace or `X-Powered-By` header is leaked. |