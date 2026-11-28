## Day 61 — JWT Authentication & Session Management

### Token & Authentication Flow
- **Registration (`POST /auth/register`, Public):** Validates `email` and `password` (`8–64` characters via `RegisterDto` and global `ValidationPipe`), rejects duplicate emails with `409 Conflict` and disallowed properties (such as `roles`) with `400 Bad Request`, hashes passwords with Argon2, assigns default `'user'` role, and returns safe user fields only (`id`, `email`, `roles`).
- **Login (`POST /auth/login`, Public):** Verifies credentials against the stored Argon2 password hash, returns a generic `401 Unauthorized` error for both unknown emails and invalid passwords, and issues a short-lived access token (`15m`, signed with `JWT_ACCESS_SECRET` using `HS256` containing `sub`, `email`, `roles`) plus a long-lived refresh token (`7d`, signed with `JWT_REFRESH_SECRET` using `HS256` containing `sub` and a unique `jti`). Only the Argon2 hash of the refresh token is stored on the user record.
- **Protected Routes (`GET /auth/me`, `POST /auth/logout`):** `JwtAuthGuard` is registered globally via `APP_GUARD` and enforces Bearer JWT verification (`JwtStrategy`) on all endpoints not decorated with `@Public()`.
- **Refresh Token Rotation (`POST /auth/refresh`, Public):** Verifies the presented refresh token signature/expiry with `JWT_REFRESH_SECRET`, compares it against the stored Argon2 `refreshHash`, issues a new access + refresh token pair, and overwrites `refreshHash`. Reusing an already-rotated, invalid, expired, or logged-out refresh token returns `401 Unauthorized`.
- **Logout (`POST /auth/logout`, Protected):** Identifies the user from `req.user.id` and clears the stored `refreshHash` (`null`).

### Environment Configuration
Configure separate secrets in `.env` (never commit `.env` to Git):

```env
JWT_ACCESS_SECRET=replace-with-strong-access-secret
JWT_REFRESH_SECRET=replace-with-strong-refresh-secret
JWT_ACCESS_EXPIRES_IN=15m
JWT_REFRESH_EXPIRES_IN=7d