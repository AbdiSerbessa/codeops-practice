# SmartDesk

SmartDesk is a customer support ticketing platform built with **NestJS**, **TypeScript**, and **Next.js**. Customers submit support tickets, staff triage and resolve requests with AI assistance and internal/public comments, attachments are validated and processed with `sharp`, background jobs and scheduled tasks run through an in-memory queue and `@nestjs/schedule`, and live updates stream over **Socket.IO** WebSockets.

---

## Features

- **Authentication & Role-Based Access (`CUSTOMER`, `AGENT`, `ADMIN`)**: JWT access/refresh token authentication, Argon2id password hashing, `@Public()`, `@Roles()`, and `@CurrentUser()` guards/decorators, plus ticket ownership and internal-note visibility rules.
- **Tickets & Lifecycle Management**: Create, filter, search, paginate, sort, claim/assign (guarded by a mutex), and transition ticket statuses with validation.
- **Comments**: Public replies on ticket threads plus staff-only (`AGENT` / `ADMIN`) internal notes.
- **Attachments**: Multipart file uploads with size limits, real file-type validation, image processing via `sharp`, UUID storage under `uploads/`, download, and deletion.
- **AI Triage & Draft Replies**: Ticket analysis (category, priority, sentiment, summary) with fallback support and human-reviewed draft reply suggestions.
- **Background Queue, Schedulers & Real-Time WebSockets**: Event-driven queue handlers (`QueueService`), `@nestjs/schedule` background tasks, `/realtime` Socket.IO gateway, in-app notifications, and live UI synchronization in `smartdesk-web`.
- **Admin Operations**: User role management, system stats, and queue job inspection.
- **API Documentation**: Interactive Swagger UI served at `/docs`.

---

## Project Structure

- `smartdesk-api/`: NestJS backend API, WebSocket gateway (`/realtime`), queue/scheduler services, Swagger docs (`/docs`), and Vitest unit/E2E test suites.
- `smartdesk-web/`: Next.js App Router frontend with authentication context, ticket workspace, attachments, notifications, real-time hooks (`useRealtimeEvents`), and admin dashboard.

---

## Setup & Running Locally

### 1. Backend (`smartdesk-api`)

```bash
cd smartdesk-api
npm install
cp .env.example .env
npm run start:dev
```

- API server runs on `http://localhost:3000` (or your configured `PORT`).
- Swagger API documentation is available at `http://localhost:3000/docs`.

### 2. Frontend (`smartdesk-web`)

```bash
cd smartdesk-web
npm install
npm run dev
```

- Web dashboard runs on `http://localhost:3001` (or your configured Next.js port).

### 3. Tests & Linting (`smartdesk-api`)

```bash
npm test
npm run test:e2e
npm run lint
```

---

## Environment Variables (`.env.example`)

Create a `.env` file in `smartdesk-api` based on `.env.example` (never commit `.env` to Git):

```env
PORT=3000
CORS_ORIGIN=http://localhost:3001
JWT_ACCESS_SECRET=replace-with-a-strong-access-secret
JWT_ACCESS_EXPIRES_IN=15m
JWT_REFRESH_SECRET=replace-with-a-strong-refresh-secret
JWT_REFRESH_EXPIRES_IN=7d
AI_API_KEY=
UPLOAD_DIR=uploads
```

---

## Key Endpoints

### Auth
- `POST /auth/register` — Register a new user account
- `POST /auth/login` — Authenticate and receive access/refresh tokens
- `POST /auth/refresh` — Rotate refresh token for a new token pair
- `POST /auth/logout` — Revoke/remove refresh token
- `GET /auth/me` — Fetch the authenticated user's profile

### Tickets
- `POST /tickets` — Create a support ticket
- `GET /tickets` — List tickets (supports pagination, filtering, search, and sorting)
- `GET /tickets/:id` — Retrieve a single ticket (subject to ownership/role rules)
- `PATCH /tickets/:id` — Update ticket fields
- `PATCH /tickets/:id/assign` — Claim or assign a ticket
- `PATCH /tickets/:id/status` — Transition ticket status

### Comments
- `GET /tickets/:id/comments` — List comments on a ticket (internal notes restricted to staff)
- `POST /tickets/:id/comments` — Add a reply or staff internal note

### Attachments
- `POST /tickets/:id/attachments` — Upload an attachment (`multipart/form-data`)
- `GET /tickets/:ticketId/attachments/:attachmentId/download` — Download an attachment
- `DELETE /tickets/:ticketId/attachments/:attachmentId` — Delete an attachment

### AI
- `POST /ai/tickets/:id/analyze` — Analyze ticket category, priority, sentiment, and summary
- `POST /ai/tickets/:id/suggest-reply` — Generate a draft reply for staff review

### Notifications & Admin
- `GET /notifications` — List user notifications (`?unreadOnly=true` supported)
- `PATCH /notifications/:id/read` — Mark a notification as read
- `GET /users` — List users (`ADMIN`)
- `PATCH /users/:id/role` — Update a user's role (`ADMIN`)
- `GET /stats` — View system metrics (`ADMIN`)

---

## Security & Threat Mitigations

- **Broken Authentication & Token Replay**: Passwords are hashed with **Argon2id** (salted, never stored or returned in plain text). JWT secrets and lifetimes are loaded from environment variables, and refresh tokens are rotated/invalidated on use.
- **Unauthorized Access & Privilege Escalation**: A global JWT guard protects routes by default (`@Public()` opts specific routes out), `@Roles()` enforces role checks (`AGENT`, `ADMIN`), and service-level checks enforce ticket ownership and strip internal notes from customer responses.
- **Injection, Malformed Payloads & Over-Posting**: Global `ValidationPipe` (`whitelist: true`, `forbidNonWhitelisted: true`, `transform: true`) with `class-validator` DTOs rejects invalid or unexpected fields, and a global exception filter returns a consistent error format without leaking stack traces.
- **Brute-Force & Flood Traffic**: `@nestjs/throttler` rate-limits requests, `Helmet` sets HTTP security headers, and `CORS` restricts allowed browser origins.
- **Unsafe File Uploads & Path Traversal**: File uploads enforce size limits, validate MIME/file types, process images with `sharp`, and store files under randomized UUID filenames rather than trusting user-supplied paths.
- **Secrets & Sensitive Data Leakage**: `.env` is excluded via `.gitignore`, no secrets are hard-coded in source files, and sensitive fields are redacted from logs.

---

## Architecture & Defense Notes

- **Request Lifecycle**: Middleware runs first (request tracing/logging), followed by Guards (authentication and role authorization), Interceptors (execution timing/response wrapping/logging), Pipes (DTO validation and transformation), and Route Handlers, with Exception Filters catching errors cleanly.
- **Queue vs. Request Handler**: Background/event work is dispatched through `QueueService` so HTTP responses stay fast and decoupled from downstream notification/event handling.
- **Concurrency Control**: Ticket assignment uses a keyed mutex so concurrent claim requests do not race into inconsistent assignment state.
- **Moving to a Real Database**: In-memory `Map` stores in services would be replaced by transactional relational/ORM repositories (such as PostgreSQL with Prisma/TypeORM), persistent job queues (such as BullMQ/Redis), and durable object storage (such as S3) for uploaded files.