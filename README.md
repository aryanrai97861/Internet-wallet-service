# 💰 Internal Wallet Service

A production-grade internal wallet service for a gaming/loyalty platform, built with a **double-entry ledger architecture** ensuring complete auditability, concurrency safety, and idempotent transaction processing.

> 🌐 **Live Demo:** [https://internet-wallet-service.onrender.com](https://internet-wallet-service.onrender.com)

## 🏗️ Tech Stack

| Layer | Technology | Rationale |
|-------|-----------|-----------|
| **Runtime** | Node.js 20 + TypeScript | Type safety with fast async I/O — ideal for high-traffic services |
| **Framework** | Express.js | Lightweight, battle-tested HTTP framework |
| **Database** | Neon (Serverless PostgreSQL) | Cloud-hosted PostgreSQL with full ACID compliance, zero server management |
| **Query Builder** | Knex.js | Clean migrations, raw SQL when needed, first-class transaction support |
| **Containerization** | Docker + docker-compose | One-command deployment |

## 📁 Project Structure

```
├── docker-compose.yml        # Container orchestration
├── Dockerfile                # Multi-stage build
├── knexfile.ts               # Database configuration
├── seed.sql                  # Standalone SQL seed script
├── .env.example              # Environment variable template
├── src/
│   ├── index.ts              # Express app entrypoint
│   ├── config/db.ts          # Knex database connection
│   ├── migrations/
│   │   └── 001_initial.ts    # Schema: 5 tables with constraints
│   ├── seeds/
│   │   └── seed.ts           # Data seeding via Knex
│   ├── middleware/
│   │   └── errorHandler.ts   # Centralized error handling
│   ├── routes/
│   │   ├── index.ts          # Router aggregation
│   │   └── walletRoutes.ts   # Wallet endpoint definitions
│   ├── controllers/
│   │   └── walletController.ts  # Request validation & response
│   └── services/
│       └── walletService.ts  # Core business logic
```

## 🚀 Quick Start

### Prerequisites
- **Node.js 20+** and **npm**
- A **Neon** database (or any PostgreSQL instance)
- **Docker** (optional, for containerized deployment)

### 1. Clone & Install

```bash
git clone <repository-url>
cd wallet-service
npm install
```

### 2. Configure Environment

```bash
cp .env.example .env
# Edit .env with your Neon database connection string:
# DATABASE_URL=postgresql://user:password@ep-xxx.us-east-2.aws.neon.tech/dbname?sslmode=require
```

### 3. Run Migrations & Seed

```bash
npm run setup    # Runs migrations + seed data
```

Or use the standalone SQL seed file:
```bash
psql $DATABASE_URL -f seed.sql
```

### 4. Start the Server

```bash
# Development (with ts-node)
npm run dev

# Production
npm run build
npm start
```

### 5. Docker (Alternative)

```bash
docker-compose up --build
```

## 📬 API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/health` | Health check |
| `POST` | `/api/wallets/topup` | Credit wallet (purchase credits) |
| `POST` | `/api/wallets/bonus` | Issue free credits (bonus/incentive) |
| `POST` | `/api/wallets/spend` | Spend credits (in-app purchase) |
| `GET` | `/api/wallets/:userId/balance` | Get all balances for a user |
| `GET` | `/api/wallets/:userId/transactions` | Get transaction history (paginated) |

### Request Examples

**Top-up 100 Gold Coins:**
```bash
curl -X POST https://internet-wallet-service.onrender.com/api/wallets/topup \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: unique-key-001" \
  -d '{
    "userId": "user_1",
    "assetTypeId": 1,
    "amount": 100,
    "description": "Purchased 100 Gold Coins"
  }'
```

**Issue Bonus:**
```bash
curl -X POST https://internet-wallet-service.onrender.com/api/wallets/bonus \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: unique-key-002" \
  -d '{
    "userId": "user_2",
    "assetTypeId": 1,
    "amount": 50,
    "description": "Referral bonus"
  }'
```

**Spend Credits:**
```bash
curl -X POST https://internet-wallet-service.onrender.com/api/wallets/spend \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: unique-key-003" \
  -d '{
    "userId": "user_1",
    "assetTypeId": 1,
    "amount": 30,
    "description": "Buy rare sword"
  }'
```

**Check Balance:**
```bash
curl https://internet-wallet-service.onrender.com/api/wallets/user_1/balance
```

**Transaction History:**
```bash
curl "https://internet-wallet-service.onrender.com/api/wallets/user_1/transactions?limit=10&offset=0"
```

**Idempotency Test (repeat the top-up with the same key):**
```bash
curl -X POST https://internet-wallet-service.onrender.com/api/wallets/topup \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: unique-key-001" \
  -d '{
    "userId": "user_1",
    "assetTypeId": 1,
    "amount": 100,
    "description": "Purchased 100 Gold Coins"
  }'
# Returns cached response with "idempotent": true — no duplicate side effects
```

## 🔒 Concurrency Strategy

Race conditions are the hardest part of a wallet service. Here's how we handle them:

### 1. Row-Level Locking (`SELECT ... FOR UPDATE`)
Every mutation (top-up, bonus, spend) acquires exclusive row-level locks on the affected account rows **within a database transaction**. This prevents two concurrent requests from reading a stale balance.

### 2. Ordered Lock Acquisition (Deadlock Prevention)
When a transaction touches two accounts (e.g., system → user), we **always lock accounts in ascending ID order**. This guarantees that no two transactions can form a circular wait, eliminating deadlocks entirely.

```
Transaction A: Lock Account #1, then Lock Account #4 ✅
Transaction B: Lock Account #1, then Lock Account #7 ✅
// Both acquire Account #1 first — one waits, no deadlock
```

### 3. Database-Level CHECK Constraints
A `CHECK (balance >= 0)` constraint on the `accounts` table acts as a last line of defense — even if application logic has a bug, the database will reject any update that would make a balance negative.

### 4. Atomic Balance Updates
Balance updates are performed within the same transaction as the ledger entry creation, ensuring the denormalized `balance` column is always in sync with the sum of ledger entries.

## 🔁 Idempotency Strategy

All mutation endpoints accept an `Idempotency-Key` header. The flow is:

1. **Check**: Before processing, query the `idempotency_keys` table for the given key.
2. **If found**: Return the cached response (same status code and body as the original) — no duplicate side effects.
3. **If not found**: Process the transaction, then store the key + response body in `idempotency_keys` **within the same DB transaction**.

This ensures that even if a client retries due to a network timeout, the operation is only executed once.

## 📒 Double-Entry Ledger Architecture

Instead of simply incrementing/decrementing a `balance` column, every transaction creates **two ledger entries** (debit + credit), forming an auditable, tamper-evident financial log:

| Entry | Account | Type | Amount |
|-------|---------|------|--------|
| 1 | System (Treasury) | DEBIT | 100 |
| 2 | User (Alice) | CREDIT | 100 |

**Benefits:**
- **Full auditability** — every credit earned or spent is traceable to a specific event
- **Reconciliation** — the sum of all debits must equal the sum of all credits (invariant)
- **Debugging** — `balance_after` field on each entry makes it easy to pinpoint discrepancies

## 🌱 Seeded Data

The seed script creates:

| Entity | Details |
|--------|---------|
| **Asset Types** | Gold Coins (GC), Diamonds (DM), Loyalty Points (LP) |
| **System Accounts** | 1 Treasury account per asset type |
| **User: Alice** (`user_1`) | 500 GC, 50 DM |
| **User: Bob** (`user_2`) | 300 GC, 100 LP |

All initial balances are recorded through proper ledger entries for full traceability.
