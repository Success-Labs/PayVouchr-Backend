# PayVouchr Backend

[![Node.js](https://img.shields.io/badge/Node.js-20+-green)](https://nodejs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.5-blue)](https://www.typescriptlang.org)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-15+-blue)](https://www.postgresql.org)
[![Stellar](https://img.shields.io/badge/Stellar-Soroban-black)](https://stellar.org)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

REST API backend for **Vouchr** — an offline-friendly payment voucher system built on the Stellar Soroban smart contract platform.

> The Vouchr smart contract is the source of truth. This backend is an **optional enhancement layer** that adds voucher indexing, recipient notifications (SMS/email), and a queryable REST API on top of the on-chain state.

---

## Table of Contents

- [Why a Backend?](#why-a-backend)
- [Architecture](#architecture)
- [API Reference](#api-reference)
- [Authentication](#authentication)
- [Getting Started](#getting-started)
- [Environment Variables](#environment-variables)
- [Database](#database)
- [Chain Event Poller](#chain-event-poller)
- [Notifications](#notifications)
- [Running Tests](#running-tests)
- [Project Structure](#project-structure)
- [Contributing](#contributing)

---

## Why a Backend?

The Vouchr MVP is intentionally frontend-only. The backend becomes useful when you need:

| Need | How the backend helps |
|---|---|
| Notify a recipient by SMS or email | Twilio + Nodemailer integration |
| Query vouchers by creator address | Indexed PostgreSQL table |
| Sync on-chain state without a wallet | Soroban RPC event poller |
| Rate-limit public endpoints | express-rate-limit middleware |
| Audit trail of notifications | `notifications` table |

---

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                        Clients                              │
│          (Vouchr UI  /  Mobile  /  Third-party)             │
└────────────────────────┬────────────────────────────────────┘
                         │ HTTPS REST
┌────────────────────────▼────────────────────────────────────┐
│                   Express API (this repo)                   │
│                                                             │
│  POST /api/v1/vouchers        ← register after on-chain tx  │
│  GET  /api/v1/vouchers/:code  ← fetch voucher record        │
│  GET  /api/v1/vouchers/:code/status ← DB + on-chain status  │
│  GET  /api/v1/vouchers        ← list creator's vouchers     │
│  PATCH /api/v1/vouchers/:code/cancel ← mark cancelled       │
│                                                             │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────────┐  │
│  │ Voucher Svc  │  │ Stellar Svc  │  │ Notification Svc │  │
│  │  (Postgres)  │  │ (Soroban RPC)│  │ (Twilio/SMTP)    │  │
│  └──────────────┘  └──────────────┘  └──────────────────┘  │
│                                                             │
│  ┌──────────────────────────────────────────────────────┐   │
│  │              Chain Event Poller                      │   │
│  │  Polls Soroban RPC every N seconds for contract      │   │
│  │  events → syncs voucher status in Postgres           │   │
│  └──────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────┘
                         │
┌────────────────────────▼────────────────────────────────────┐
│                    PostgreSQL                                │
│   vouchers  |  notifications  |  chain_events               │
└─────────────────────────────────────────────────────────────┘
```

**Key design decisions:**

- The backend **never signs transactions**. All on-chain mutations (create, redeem, cancel) happen in the user's wallet via the frontend.
- The Soroban contract is the **single source of truth**. The DB is a read-optimised cache.
- The chain poller is **idempotent** — it deduplicates by `tx_hash` so restarts are safe.
- Notification failures are **non-fatal** — a failed SMS/email does not roll back voucher creation.

---

## API Reference

All endpoints are prefixed with `/api/v1`.

### Health

```
GET /health
```

Returns `200 { status: "ok", db: "connected" }` or `503` if the DB is unreachable.

---

### Vouchers

#### Register a voucher

```
POST /api/v1/vouchers
Authorization: Stellar <base64-payload>
Content-Type: application/json
```

Call this **after** the on-chain `create_voucher` transaction is confirmed. The backend indexes the voucher and optionally notifies the recipient.

**Request body:**

```json
{
  "code": "VOUCHR-ABC123",
  "token_address": "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC",
  "amount": "50.0000000",
  "expires_at": 1800000000,
  "tx_hash": "a1b2c3...",
  "notify": {
    "channel": "sms",
    "recipient": "+2348012345678"
  }
}
```

| Field | Type | Required | Description |
|---|---|---|---|
| `code` | string | ✓ | The voucher code (plaintext or hashed — match your contract) |
| `token_address` | string | ✓ | SAC contract address of the token |
| `amount` | numeric string | ✓ | Token amount (7 decimal places) |
| `expires_at` | integer | | Unix timestamp. Omit or `0` for no expiry |
| `tx_hash` | string | | On-chain creation transaction hash |
| `notify.channel` | `"sms"` \| `"email"` | | Notification channel |
| `notify.recipient` | string | | Phone number or email address |

**Response `201`:**

```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "code": "VOUCHR-ABC123",
    "creator_address": "G...",
    "token_address": "C...",
    "amount": "50.0000000",
    "expires_at": 1800000000,
    "status": "active",
    "tx_hash": "a1b2c3...",
    "created_at": "2026-05-13T14:00:00.000Z"
  }
}
```

---

#### Get a voucher

```
GET /api/v1/vouchers/:code
```

Public endpoint. Returns the DB record for a voucher code.

**Response `200`:** Full voucher object (see above).  
**Response `404`:** `{ "success": false, "error": "Voucher not found" }`

---

#### Get voucher status (DB + on-chain)

```
GET /api/v1/vouchers/:code/status
```

Returns both the DB record and the live on-chain state from Soroban RPC. Useful for verifying consistency.

**Response `200`:**

```json
{
  "success": true,
  "data": {
    "db": { "status": "active", ... },
    "onChain": { "redeemed": false, "cancelled": false, ... }
  }
}
```

---

#### List my vouchers

```
GET /api/v1/vouchers
Authorization: Stellar <base64-payload>
```

Returns all vouchers created by the authenticated Stellar address, ordered by `created_at DESC`.

---

#### Cancel a voucher

```
PATCH /api/v1/vouchers/:code/cancel
Authorization: Stellar <base64-payload>
```

Marks the voucher as `cancelled` in the DB. You must also call `cancel` on the smart contract from your wallet to release the on-chain funds — this endpoint only updates the backend index.

**Response `200`:** Updated voucher object.  
**Response `400`:** If the voucher is not in `active` status.  
**Response `403`:** If the caller is not the creator.

---

## Authentication

The API uses **Stellar keypair-based authentication** — no passwords, no JWTs to manage. The client signs a short challenge message with their Stellar private key and sends the signature in the `Authorization` header.

### Header format

```
Authorization: Stellar <base64(JSON)>
```

Where the JSON payload is:

```json
{
  "publicKey": "G...",
  "message": "vouchr:<publicKey>:<ISO-8601-timestamp>",
  "signature": "<hex-encoded Ed25519 signature of message>"
}
```

### Rules

- The `message` must follow the exact format `vouchr:<publicKey>:<timestamp>`.
- The timestamp must be within **5 minutes** of the server time (replay protection).
- The signature must be a valid Ed25519 signature of the raw message bytes, produced by the private key corresponding to `publicKey`.

### Example (using Stellar SDK)

```typescript
import { Keypair } from '@stellar/stellar-sdk';

const keypair = Keypair.fromSecret('S...');
const message = `vouchr:${keypair.publicKey()}:${new Date().toISOString()}`;
const signature = keypair.sign(Buffer.from(message)).toString('hex');

const payload = Buffer.from(JSON.stringify({
  publicKey: keypair.publicKey(),
  message,
  signature,
})).toString('base64');

// Use in requests:
// Authorization: Stellar <payload>
```

---

## Getting Started

### Prerequisites

- Node.js 20+
- PostgreSQL 15+
- A deployed Vouchr Soroban contract (see the [main repo](https://github.com/Success-Labs/PayVouchr))

### 1. Clone and install

```bash
git clone https://github.com/Success-Labs/PayVouchr-Backend.git
cd PayVouchr-Backend
npm install
```

### 2. Configure environment

```bash
cp .env.example .env
# Edit .env with your values
```

At minimum you need:

```env
DATABASE_URL=postgresql://user:password@localhost:5432/vouchr
VOUCHR_CONTRACT_ID=<your deployed contract ID>
JWT_SECRET=<long random string>
```

### 3. Run database migrations

```bash
npm run migrate
```

This creates the `vouchers`, `notifications`, and `chain_events` tables.

### 4. Start the server

```bash
# Development (hot reload)
npm run dev

# Production
npm run build
npm start
```

The API will be available at `http://localhost:3000`.

---

## Environment Variables

| Variable | Required | Default | Description |
|---|---|---|---|
| `PORT` | | `3000` | HTTP port |
| `NODE_ENV` | | `development` | `development` or `production` |
| `DATABASE_URL` | ✓ | — | PostgreSQL connection string |
| `STELLAR_RPC_URL` | | Testnet RPC | Soroban RPC endpoint |
| `STELLAR_NETWORK_PASSPHRASE` | | Testnet passphrase | Network passphrase |
| `VOUCHR_CONTRACT_ID` | ✓ | — | Deployed Vouchr contract address |
| `JWT_SECRET` | ✓ | — | Secret for internal token signing |
| `TWILIO_ACCOUNT_SID` | | — | Twilio account SID (SMS) |
| `TWILIO_AUTH_TOKEN` | | — | Twilio auth token |
| `TWILIO_PHONE_NUMBER` | | — | Twilio sender number |
| `SMTP_HOST` | | — | SMTP server host (email) |
| `SMTP_PORT` | | `587` | SMTP port |
| `SMTP_USER` | | — | SMTP username |
| `SMTP_PASS` | | — | SMTP password |
| `EMAIL_FROM` | | `noreply@vouchr.app` | Sender email address |
| `RATE_LIMIT_WINDOW_MS` | | `900000` | Rate limit window (15 min) |
| `RATE_LIMIT_MAX` | | `100` | Max requests per window |
| `CHAIN_POLL_INTERVAL_MS` | | `15000` | Chain poller interval (ms) |

Twilio and SMTP variables are optional. If not set, notifications are skipped with a warning log.

---

## Database

### Schema

**`vouchers`** — Indexed mirror of on-chain voucher state.

| Column | Type | Description |
|---|---|---|
| `id` | UUID | Primary key |
| `code` | TEXT | Voucher code (unique) |
| `creator_address` | TEXT | Stellar public key of creator |
| `token_address` | TEXT | SAC contract address |
| `amount` | NUMERIC(38,7) | Token amount |
| `expires_at` | BIGINT | Unix expiry timestamp (NULL = no expiry) |
| `status` | TEXT | `active` \| `redeemed` \| `cancelled` \| `expired` |
| `redeemer_address` | TEXT | Set on redemption |
| `tx_hash` | TEXT | Creation transaction hash |
| `redeem_tx_hash` | TEXT | Redemption transaction hash |
| `created_at` | TIMESTAMPTZ | |
| `updated_at` | TIMESTAMPTZ | |

**`notifications`** — Audit log of all SMS/email sends.

| Column | Type | Description |
|---|---|---|
| `id` | UUID | Primary key |
| `voucher_id` | UUID | FK → vouchers |
| `channel` | TEXT | `sms` \| `email` |
| `recipient` | TEXT | Phone or email |
| `status` | TEXT | `pending` \| `sent` \| `failed` |
| `error` | TEXT | Error message if failed |
| `sent_at` | TIMESTAMPTZ | |

**`chain_events`** — Raw on-chain events for idempotent processing.

| Column | Type | Description |
|---|---|---|
| `id` | UUID | Primary key |
| `event_type` | TEXT | `VoucherCreated` \| `VoucherRedeemed` \| `VoucherCancelled` |
| `tx_hash` | TEXT | Unique transaction hash |
| `ledger` | BIGINT | Ledger sequence number |
| `payload` | JSONB | Raw event topics and value |
| `processed` | BOOLEAN | Whether the event has been applied |

### Migrations

Migrations live in `src/db/migrations/` as numbered SQL files. Run them with:

```bash
npm run migrate
```

The runner tracks applied migrations in a `_migrations` table and is safe to run multiple times.

---

## Chain Event Poller

The poller (`src/services/chainPoller.ts`) runs on startup and polls the Soroban RPC for contract events on a configurable interval (`CHAIN_POLL_INTERVAL_MS`, default 15 seconds).

**Event handling:**

| Event | Action |
|---|---|
| `VoucherCreated` | Logged (voucher should already be registered via API) |
| `VoucherRedeemed` | Updates DB status to `redeemed`, records redeemer address and tx hash |
| `VoucherCancelled` | Updates DB status to `cancelled` |

The poller is **idempotent** — each event is keyed by `tx_hash` in the `chain_events` table. Restarting the server will not double-process events.

---

## Notifications

When registering a voucher, pass a `notify` object to trigger a notification to the recipient:

```json
{
  "notify": {
    "channel": "sms",
    "recipient": "+2348012345678"
  }
}
```

Or for email:

```json
{
  "notify": {
    "channel": "email",
    "recipient": "recipient@example.com"
  }
}
```

The notification includes the voucher code and a deep link to the Vouchr redemption page. Failures are logged and recorded in the `notifications` table but do **not** fail the voucher registration request.

---

## Running Tests

```bash
# Run all tests
npm test

# With coverage report
npm run test:coverage
```

Tests use `supertest` against the Express app with mocked DB and external services (no real DB or Twilio/SMTP calls).

**Test coverage:**

| Suite | Tests |
|---|---|
| `GET /health` | DB connected, DB down |
| `POST /api/v1/vouchers` | Create success, duplicate code, missing fields |
| `GET /api/v1/vouchers/:code` | Found, not found |
| `PATCH /api/v1/vouchers/:code/cancel` | Cancel active, reject redeemed |

---

## Project Structure

```
PayVouchr-Backend/
├── src/
│   ├── config/
│   │   └── env.ts                  # Env var loader with validation
│   ├── controllers/
│   │   └── voucher.controller.ts   # Route handler logic
│   ├── db/
│   │   ├── migrations/
│   │   │   └── 001_initial_schema.sql
│   │   ├── migrate.ts              # Migration runner
│   │   └── pool.ts                 # PostgreSQL connection pool
│   ├── middleware/
│   │   ├── auth.ts                 # Stellar keypair auth
│   │   ├── errorHandler.ts         # Centralised error handling
│   │   ├── rateLimiter.ts          # express-rate-limit config
│   │   └── validate.ts             # express-validator result handler
│   ├── routes/
│   │   ├── health.routes.ts
│   │   └── voucher.routes.ts
│   ├── services/
│   │   ├── chainPoller.ts          # Soroban RPC event poller
│   │   ├── notification.service.ts # SMS (Twilio) + email (Nodemailer)
│   │   ├── stellar.service.ts      # Read-only Soroban RPC queries
│   │   └── voucher.service.ts      # DB CRUD for vouchers
│   ├── types/
│   │   └── index.ts                # Shared TypeScript interfaces
│   ├── utils/
│   │   └── logger.ts               # Winston logger
│   ├── app.ts                      # Express app setup
│   └── index.ts                    # Server entry point
├── tests/
│   ├── setup.ts                    # Jest env setup
│   └── voucher.test.ts             # Integration tests
├── .env.example
├── .eslintrc.json
├── .gitignore
├── jest.config.ts
├── package.json
├── README.md
└── tsconfig.json
```

---

## Contributing

Vouchr is part of the **Stellar Drips Wave** open-source initiative. Contributions are welcome!

1. Fork the repository
2. Create a feature branch: `git checkout -b feat/your-feature`
3. Make your changes and add tests
4. Ensure all tests pass: `npm test`
5. Ensure TypeScript compiles: `npx tsc --noEmit`
6. Open a pull request against `main`

Please read [CONTRIBUTING.md](../CONTRIBUTING.md) in the main repo for code style and PR guidelines.

---

## License

MIT — see [LICENSE](LICENSE).
