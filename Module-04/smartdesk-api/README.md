# SmartDesk API

Production-ready, security-hardened NestJS backend for the **SmartDesk** support ticketing platform. Built with modular architecture, Role-Based Access Control (RBAC), magic-byte verified file uploads with `sharp` image normalization, Socket.IO realtime updates, event-driven notifications, AI-assisted ticket triage with SHA-256 caching, OpenAPI/Swagger documentation, and automated Vitest unit and integration testing.

---

## Table of Contents

1. [Architecture & Core Modules](#architecture--core-modules)
2. [Prerequisites](#prerequisites)
3. [Quick Start & Setup](#quick-start--setup)
4. [Environment Variables](#environment-variables)
5. [Default Seed Accounts](#default-seed-accounts)
6. [API Documentation & Key Endpoints](#api-documentation--key-endpoints)
7. [Testing](#testing)
8. [Security Threats & Mitigations](#security-threats--mitigations)

---

## Architecture & Core Modules

SmartDesk follows a modular NestJS design (`"type": "module"` ESM) with global middleware, guards, interceptors, and exception filters registered across the application lifecycle:

* **`AuthModule`**: JWT authentication (`JwtAuthGuard`), Argon2 password hashing, and role-based authorization (`RolesGuard` supporting `ADMIN`, `AGENT`, and `CUSTOMER`).
* **`TicketsModule`**: Full ticket CRUD lifecycle, status/priority/category management, and concurrency-safe assignment locking.
* **`CommentsModule`**: Threaded internal and customer ticket comments with ownership and role checks.
* **`AttachmentsModule`**: Multipart file uploads via `multer` with real magic-byte/content inspection, `sharp` image re-encoding and resizing, UUID storage naming, and safe download/deletion.
* **`AiModule`**: Automated ticket classification, priority recommendation, summarization, and non-sending draft reply generation powered by Anthropic Claude with deterministic mock fallbacks and SHA-256 content-hash caching.
* **`RealtimeModule`**: Socket.IO gateway and internal event queue (`ATTACHMENT_ADDED`, ticket updates, AI analysis events).
* **`NotificationsModule`**: Event-driven in-app user notifications with read/unread state management.
* **`AdminModule`**: System metrics, user role administration, and operational oversight.
* **`Common` Cross-Cutting Layer**:
  * `RequestIdMiddleware` (`X-Request-Id` correlation header on every request/response)
  * `HttpLoggerMiddleware` & `LoggingInterceptor`
  * `GlobalExceptionFilter` (standardized JSON error envelopes without stack trace leakage)
  * Global `ValidationPipe` (`whitelist: true`, `transform: true`)

---

## Prerequisites

* **Node.js**: v22+ or v24+ (ESM-compatible)
* **npm**: v10+

---

## Quick Start & Setup

1. **Install dependencies:**

   ```bash
   npm install
   ```

2. **Configure environment variables:**

   ```bash
   cp .env.example .env
   ```

   Update `JWT_SECRET` in `.env` with a strong random value before running in non-local environments.

3. **Start the development server:**

   ```bash
   npm run start:dev
   ```

4. **Build and run in production mode:**

   ```bash
   npm run build
   npm run start:prod
   ```

5. **Open interactive Swagger API documentation:**

   Visit `http://localhost:3000/api/docs` in your browser while the server is running.

---

## Environment Variables

Copy `.env.example` to `.env` and configure the following variables:

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` | `3000` | HTTP server listening port. |
| `CORS_ORIGINS` | `http://localhost:3000,http://localhost:5173` | Comma-separated list of allowed CORS origins. |
| `THROTTLE_TTL_MS` | `60000` | Rate-limiter time window in milliseconds. |
| `THROTTLE_LIMIT` | `100` | Maximum requests allowed per IP within `THROTTLE_TTL_MS`. |
| `JWT_SECRET` | *(required in prod)* | Secret key used to sign and verify Bearer JWTs. |
| `JWT_EXPIRES_IN` | `1d` | JWT expiration duration (e.g., `15m`, `1d`). |
| `UPLOAD_DIR` | `uploads` | Directory path (relative to project root) for stored attachments. |
| `MAX_UPLOAD_BYTES` | `5242880` | Maximum allowed attachment size in bytes (`5 MB` default). |
| `ANTHROPIC_API_KEY` | *(empty)* | Optional Anthropic API key. When omitted, `AiService` uses a deterministic local fallback. |
| `ANTHROPIC_MODEL` | `claude-3-5-sonnet-latest` | Anthropic model identifier used when `ANTHROPIC_API_KEY` is configured. |

---

## Default Seed Accounts

For local testing and evaluation, the following seeded accounts are available out of the box:

| Role | Email | Password |
| :--- | :--- | :--- |
| `ADMIN` | `admin@smartdesk.local` | `AdminPassword123!` |
| `AGENT` | `agent@smartdesk.local` | `AgentPassword123!` |
| `CUSTOMER` | `customer@smartdesk.local` | `CustomerPassword123!` |

---

## API Documentation & Key Endpoints

Full request/response schemas and interactive testing are available at **`GET /api/docs`** (Swagger UI). All routes except `POST /auth/login` and `POST /auth/register` require `Authorization: Bearer <accessToken>`.

### Authentication (`/auth`)
* `POST /auth/register` — Register a new customer account.
* `POST /auth/login` — Authenticate and receive a signed JWT `accessToken`.
* `GET /auth/me` — Retrieve the authenticated user's profile and role.

### Tickets (`/tickets`)
* `POST /tickets` — Create a new support ticket.
* `GET /tickets` — List tickets (customers see their own; `AGENT`/`ADMIN` see all).
* `GET /tickets/:id` — Retrieve ticket details (enforces ownership or staff role).
* `PATCH /tickets/:id` — Update ticket status, priority, category, or assignment.
* `DELETE /tickets/:id` — Delete a ticket (`ADMIN` / authorized staff).

### Comments (`/tickets/:ticketId/comments`)
* `POST /tickets/:ticketId/comments` — Add a comment to a ticket.
* `GET /tickets/:ticketId/comments` — List comments on a ticket.

### Attachments (`/tickets/:ticketId/attachments`)
* `POST /tickets/:ticketId/attachments` — Upload a multipart file (`field: file`, max `5 MB`). Validates magic bytes and processes raster images via `sharp`.
* `GET /tickets/:ticketId/attachments` — List sanitized attachment metadata for a ticket.
* `GET /tickets/:ticketId/attachments/:attachmentId/download` — Download a stored attachment.
* `DELETE /tickets/:ticketId/attachments/:attachmentId` — Delete an attachment (uploader or staff).

### AI Triage & Draft Replies (`/ai`)
* `POST /ai/tickets/:ticketId/analyze` — Analyze ticket content, infer category/priority/summary, cache result by SHA-256 content hash, and broadcast realtime updates (`AGENT`/`ADMIN`).
* `POST /ai/tickets/:ticketId/suggest-reply` — Generate a draft customer response with `autoSend: false` (`AGENT`/`ADMIN`).

### Notifications & Admin
* `GET /notifications` — List notifications for the authenticated user.
* `PATCH /notifications/:id/read` — Mark a notification as read.
* `GET /admin/stats` — Retrieve system-wide ticket and user statistics (`ADMIN`).
* `PATCH /admin/users/:id/role` — Update a user's role (`ADMIN`).

---

## Testing

Automated tests are powered by **Vitest** with `unplugin-swc` for NestJS metadata compilation, separated into dedicated `unit` and `integration` directories:

```text
test/
├── unit/
│   ├── ai.service.spec.ts
│   └── attachments.service.spec.ts
└── integration/
    └── smartdesk.e2e-spec.ts
```

* **Run unit tests:**

  ```bash
  npm test
  ```

* **Run integration / end-to-end tests:**

  ```bash
  npm run test:e2e
  ```

* **Run unit tests with coverage:**

  ```bash
  npm run test:cov
  ```

---

## Security Threats & Mitigations

| Threat | Attack Vector | Mitigation Implemented |
| :--- | :--- | :--- |
| **MIME Spoofing & Malicious Uploads** | Attacker renames an executable or script to `.png` or `.pdf` and sets a forged `Content-Type` header. | `AttachmentsService` inspects raw file magic bytes (`PNG`, `JPEG`, `GIF`, `WebP`, `%PDF-`) and validates strict UTF-8/JSON structure for text formats before persisting anything to disk. |
| **Image Decompression Bombs & Metadata Exploits** | Crafted high-dimension images exhaust server memory or embed malicious EXIF payloads. | Raster images are decoded and re-encoded through `sharp` with `failOn: 'error'`, `limitInputPixels: 40_000_000`, and bounding-box resizing (`2048x2048`, `withoutEnlargement: true`), stripping unsafe metadata. |
| **Path Traversal & Storage Disclosure** | Crafted `originalname` (e.g., `../../.env`) overwrites server files or exposes internal server paths. | Uploaded files are saved under generated `randomUUID()` filenames inside `UPLOAD_DIR`, original names are sanitized via `path.basename()`, and API responses strip full filesystem paths. |
| **Broken Access Control / IDOR** | Customer accesses another customer's ticket, downloads private attachments, or invokes staff AI/Admin routes. | Global `JwtAuthGuard` denies unauthenticated requests (`401`), `RolesGuard` restricts staff/admin routes (`403`), and `TicketsService.findOne` enforces requester ownership checks on every nested resource. |
| **Mass Assignment & Injection** | Client sends unexpected properties (e.g., `role: "ADMIN"`) in request payloads. | Global `ValidationPipe` runs with `whitelist: true` and `transform: true`, stripping undeclared properties before controller execution. |
| **Credential Compromise** | Plaintext or weak password hashing in storage. | Passwords are hashed using `argon2` prior to storage and never returned in API responses. |
| **Brute-Force & Denial of Service** | Automated login stuffing or API flooding. | `ThrottlerModule` enforces configurable per-IP rate limits (`THROTTLE_LIMIT` per `THROTTLE_TTL_MS`), and `multer` enforces a hard `5 MB` upload cap. |
| **Clickjacking, XSS & Cross-Origin Abuse** | Missing HTTP security headers or overly permissive cross-origin access. | `helmet()` sets strict CSP, `X-Content-Type-Options: nosniff`, `X-Frame-Options`, and HSTS headers; CORS restricts origins via `CORS_ORIGINS`. |
| **Unintended AI Auto-Replies & Cost Spikes** | AI hallucination sent directly to customers or repeated identical triage calls draining API credits. | `suggestReply` strictly returns `autoSend: false` requiring human review, and `analyzeTicket` caches results keyed by a SHA-256 hash of ticket subject and description. |