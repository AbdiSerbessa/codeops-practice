# SmartDesk Web

Frontend client for the **SmartDesk** IT Helpdesk & Ticketing platform, built with **Next.js (App Router)**, **TypeScript**, and **Tailwind CSS** on top of the SmartDesk NestJS REST API.

---

## Tech Stack

- **Framework:** Next.js (App Router)
- **Language:** TypeScript
- **Styling:** Tailwind CSS
- **API Integration:** Typed native `fetch` wrapper (`apiFetch`) with JWT Bearer authentication and structured `ApiError` handling

---

## Project Structure

    smartdesk-web/
    ├── .env.local
    └── src/
        ├── app/
        │   ├── layout.tsx                  # Root layout + AuthProvider
        │   ├── page.tsx                    # Entry redirect (/tickets or /login)
        │   ├── (auth)/
        │   │   └── login/
        │   │       └── page.tsx            # Authentication screen
        │   └── (dashboard)/
        │       ├── layout.tsx              # Protected role-aware workspace shell
        │       ├── tickets/
        │       │   ├── page.tsx            # Ticket queue & creation flow
        │       │   └── [id]/
        │       │       └── page.tsx        # Ticket details, comments, attachments & AI triage
        │       ├── notifications/
        │       │   └── page.tsx            # User notifications & mark-as-read
        │       └── admin/
        │           └── page.tsx            # Admin system stats & user role management
        ├── components/
        │   ├── layout/                     # Navigation & route protection guards
        │   └── ui/                         # Reusable status badges & error alerts
        ├── context/
        │   └── AuthContext.tsx             # Session state, role decoding, login/logout
        ├── lib/
        │   ├── api-client.ts               # Central HTTP client (JSON, FormData, ApiError)
        │   └── endpoints/                  # Domain-specific API service modules
        └── types/
            └── api.types.ts                # Shared DTOs & role/status types

---

## Prerequisites

- **Node.js** `20+`
- **SmartDesk Backend (`smartdesk-api`)** running locally on `http://localhost:3000` with CORS enabled for the frontend origin.

---

## Getting Started

1. **Install dependencies:**

       npm install

2. **Configure environment variables:**

   Create a `.env.local` file in the root of `smartdesk-web/`:

       NEXT_PUBLIC_API_URL=http://localhost:3000

3. **Start the development server:**

       npm run dev

   If `smartdesk-api` is occupying port `3000`, start the frontend on port `3001`:

       npm run dev -- -p 3001

---

## Role-Based Capabilities

| Role | Access Scope |
| :--- | :--- |
| **`CUSTOMER`** | Create tickets, view own tickets, post comments, upload/download attachments, view notifications |
| **`AGENT`** | Manage ticket queue, run AI ticket triage & draft reply suggestions, collaborate on comments/attachments |
| **`ADMIN`** | Full access including system statistics (`GET /stats`) and user role administration |

---

## Development Roadmap

- [x] Next.js + TypeScript + Tailwind CSS project scaffold
- [x] Shared domain types (`src/types/api.types.ts`) and typed HTTP client (`src/lib/api-client.ts`)
- [ ] Authentication context, JWT session persistence, and `/login` page
- [ ] Ticket list, ticket creation, and ticket detail workspace
- [ ] Comments thread and `multipart/form-data` file attachments
- [ ] AI triage and draft reply review panel (`AGENT` / `ADMIN`)
- [ ] Notifications feed and Admin dashboard (`GET /stats`)