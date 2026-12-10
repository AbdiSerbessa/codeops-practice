# SmartDesk API

AI-powered customer support ticketing API built with **NestJS**, **TypeScript**, **JWT**, **Argon2**, **Socket.IO**, **Vitest**, and **Swagger**.

## Overview

SmartDesk is a lightweight customer support ticketing backend using in-memory `Map` storage. Customers submit support requests, an AI service categorizes and prioritizes tickets and drafts suggested replies, and agents resolve tickets with live updates pushed over WebSockets and background email notifications.

## Tech Stack

- **Runtime & Framework:** Node.js, NestJS, TypeScript
- **Storage:** In-memory `Map` collections
- **Authentication & Security:** JWT (short-lived access + rotating refresh tokens), Argon2id password hashing, Helmet, CORS, Rate Limiting (`@nestjs/throttler`)
- **Real-Time & Background Jobs:** Socket.IO (`@nestjs/websockets`), in-memory concurrent job queue, `@nestjs/schedule`, Mutex concurrency lock
- **File Uploads:** Multer (`5 MB` limit, max `3` files per ticket, UUID filenames)
- **Testing & Docs:** Vitest (`unplugin-swc`), Supertest, Swagger UI (`/docs`), Postman

## Roles

- **Customer:** Creates tickets, adds comments, uploads attachments, and views only their own tickets.
- **Agent:** Views all tickets, claims and assigns tickets, updates status, posts public replies and internal notes, and generates AI reply drafts.
- **Admin:** Full agent capabilities plus user/role management and system statistics.

## Quick Start

```bash
npm install
cp .env.example .env
npm run start:dev