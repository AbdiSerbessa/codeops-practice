# Addis Eats — Day 65: Order Confirmations That Survive an Outage

## Overview
Day 65 adds non-blocking order confirmation notifications to **Addis Eats** so placing an order (`POST /orders`) remains resilient when the mail provider fails, masks email addresses in logs, and avoids duplicate sends using idempotency keys.

## Architecture & Key Components
- **Mailer Abstraction (`src/mail/`):**
  - `MailerService` interface (`MAILER_SERVICE`) defining `send(message)`.
  - `ConsoleMailerService` writes rendered HTML previews to `./tmp/mail/` and logs masked recipients (e.g., `cu***@addiseats.et`).
  - `BrokenMailerService` simulates a provider outage by throwing an error and logging `mail.broken_attempt` without writing a file.
  - `MailModule` selects the mailer implementation based on `MAIL_PROVIDER`.
- **Notifications & Template (`src/notifications/`):**
  - `NotificationsService.orderPlaced(...)` resolves the customer's email from the order owner, enforces idempotency via `order-confirmed:<orderId>`, renders the confirmation email, and calls the mailer.
  - `order-confirmed.template.ts` formats ETB totals (`formatEtb`), builds a lock-screen-friendly subject with restaurant name and total, provides matching HTML and plain-text bodies, and includes a single link back to the app (`APP_URL`).
- **Orders Integration (`src/orders/`):**
  - `OrdersService` triggers the confirmation notification off the request path and catches failures so `POST /orders` still returns `201 Created` during mailer outages.

## Running & Testing Modes

### Normal Mode (HTML preview written to `./tmp/mail/`)
```bash
npm run start:dev