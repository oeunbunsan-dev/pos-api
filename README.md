# POS API

Point of Sale (POS) REST API built with **ElysiaJS**, **Bun**, **Drizzle ORM**, **PostgreSQL**, and **Docker**.

## Tech Stack

- **Runtime & Framework**: [Bun](https://bun.sh) + [ElysiaJS](https://elysiajs.com)
- **Database & ORM**: PostgreSQL 16 + [Drizzle ORM](https://orm.drizzle.team)
- **Auth & RBAC**: JWT (`@elysiajs/jwt`) + `Bun.password` (bcrypt) + Role-based access (`ADMIN`, `MANAGER`, `CASHIER`)
- **API Docs**: OpenAPI / Swagger UI at `/docs`
- **Containerization**: Multi-stage `Dockerfile` + `docker-compose.yml`

## Project Structure

```text
pos-api/
├── src/
│   ├── index.ts                     # Server entrypoint & graceful shutdown
│   ├── app.ts                       # Elysia app factory (plugins, middleware, routes)
│   ├── config/
│   │   └── env.ts                   # Environment configuration
│   ├── db/
│   │   ├── index.ts                 # PostgreSQL connection & Drizzle client
│   │   ├── seed.ts                  # Idempotent seed script (admin, cashier, sample catalog)
│   │   └── schema/                  # Modular Drizzle schemas & relations
│   │       ├── index.ts
│   │       ├── users.ts
│   │       ├── categories.ts
│   │       ├── products.ts
│   │       ├── inventory.ts
│   │       ├── customers.ts
│   │       └── orders.ts
│   ├── common/
│   │   ├── errors/app-error.ts      # Typed HTTP errors & global error handler
│   │   ├── plugins/auth.plugin.ts   # JWT verification & RBAC helpers
│   │   └── utils/response.ts        # Standardized response & pagination helpers
│   └── modules/
│       ├── health/                  # Liveness + DB health check
│       ├── auth/                    # Register, login, profile, staff list
│       ├── categories/              # Product categories CRUD
│       ├── products/                # Products CRUD + barcode lookup + search
│       ├── inventory/               # Stock adjustments, movement audit log, low-stock alerts
│       ├── customers/               # Customer CRUD & loyalty points
│       └── orders/                  # Transactional POS checkout, receipts, void/refund
├── tests/
│   └── app.test.ts                  # API tests (bun test)
├── drizzle.config.ts
├── Dockerfile
├── docker-compose.yml
└── .env.example
```

## Quick Start

### 1. Local Development

```bash
cp .env.example .env
bun install

# Start PostgreSQL (via Docker or local Postgres)
docker compose up -d postgres

# Push schema to PostgreSQL and seed sample data
bun run db:push
bun run db:seed

# Start dev server with watch mode
bun run dev
```

### 2. Full Docker Stack

```bash
docker compose up --build -d

# Push schema & seed inside the running API container (first time)
docker compose exec api bun run db:push
docker compose exec api bun run db:seed
```

API will be available at `http://localhost:3000` and Swagger docs at `http://localhost:3000/docs`.

## Seeded Accounts

| Role    | Email               | Password    |
| ------- | ------------------- | ----------- |
| ADMIN   | `admin@pos.local`   | `Admin123!` |
| CASHIER | `cashier@pos.local` | `Cashier123!` |

## API Endpoints (`/api/v1`)

| Module     | Endpoints |
| ---------- | --------- |
| Health     | `GET /health` |
| Auth       | `POST /auth/register`, `POST /auth/login`, `GET /auth/me`, `GET /auth/users` |
| Categories | `GET /categories`, `GET /categories/:id`, `POST /categories`, `PATCH /categories/:id`, `DELETE /categories/:id` |
| Products   | `GET /products`, `GET /products/:id`, `GET /products/barcode/:barcode`, `POST /products`, `PATCH /products/:id`, `DELETE /products/:id` |
| Inventory  | `POST /inventory/adjust`, `GET /inventory/movements`, `GET /inventory/low-stock` |
| Customers  | `GET /customers`, `GET /customers/:id`, `POST /customers`, `PATCH /customers/:id`, `DELETE /customers/:id` |
| Orders     | `POST /orders`, `GET /orders`, `GET /orders/:id`, `POST /orders/:id/cancel` |

## Useful Scripts

- `bun run dev` — Run in watch mode
- `bun run typecheck` — Run TypeScript type check
- `bun test` — Run test suite
- `bun run db:generate` — Generate SQL migrations
- `bun run db:migrate` — Apply SQL migrations
- `bun run db:push` — Push schema directly (dev)
- `bun run db:seed` — Seed initial users & catalog
