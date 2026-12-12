# Multi-Service On-Demand Platform - Backend

Production-quality Modular Monolith Backend supporting **Customer App**, **Partner App**, **Admin Panel**, **Home and Office Shifting**, **Vehicle & Driver Booking**, **Loading/Unloading Helpers**, and **On-Demand Home Services** (Electrician, Plumber, Carpenter, AC Repair, etc.).

---

## 1. Technology Stack

- **Runtime**: Node.js (v24.x)
- **Framework**: Express.js
- **Language**: TypeScript
- **Database**: PostgreSQL 18
- **ORM**: Prisma ORM (v5.22.0)
- **Cache**: Redis (Optional local development dependency)
- **Validation**: Zod
- **Logging**: Winston + Morgan
- **Security**: Helmet, CORS
- **Documentation**: Swagger UI & OpenAPI 3.0 (`/api-docs`)
- **Testing**: Jest + Supertest + ts-jest

---

## 2. Windows Local Development Setup

### 2.1. Prerequisites
- **Node.js**: v18+ (tested on v24.18.0)
- **PostgreSQL**: Version 18.x running locally on `127.0.0.1:5432` with database `service_platform_db`.
- **Redis (Optional)**: If local Redis is running on port 6379, the app will connect. If offline, the backend gracefully runs in Redis-degraded mode with clear warnings.

### 2.2. Environment Setup
1. Copy `.env.example` to `.env`:
   ```cmd
   copy .env.example .env
   ```
2. Open `.env` and verify your local PostgreSQL credentials:
   ```env
   DB_USER=postgres
   DB_PASSWORD=your_actual_password
   DATABASE_URL=postgresql://${DB_USER}:${DB_PASSWORD}@127.0.0.1:5432/service_platform_db?schema=public
   ```

### 2.3. Install Dependencies & Generate Prisma Client
```cmd
npm install
npm run prisma:generate
```

---

## 3. Running the Server

### Development Mode (with Live Hot-Reloading via `tsx`)
```cmd
npm run dev
```

### Production Build & Execution
```cmd
npm run build
npm start
```

### Docker Production Setup
```bash
docker compose up --build -d
```

### Load & Concurrency Smoke Probe
```cmd
node scripts/load_smoke_test.js
```

Once running:
- **Root URL**: [http://localhost:5000/](http://localhost:5000/)
- **Interactive Swagger Docs**: [http://localhost:5000/api-docs](http://localhost:5000/api-docs)
- **System Health API**: [http://localhost:5000/api/v1/health](http://localhost:5000/api/v1/health)
- **Live Database Health API**: [http://localhost:5000/api/v1/health/database](http://localhost:5000/api/v1/health/database)

---

## 4. Running Automated Tests

```cmd
npm test
```
All tests verify:
- System health response format and uptime.
- Real-time PostgreSQL database connectivity probe.
- Invalid environment variable schema rejection.
- Standardized 404 and centralized error responses.

---

## 5. Project Directory Structure

```
Backend/
├── .env.example            # Environment variables template
├── .gitignore              # Ignored files (node_modules, dist, .env)
├── package.json            # Scripts & dependencies
├── tsconfig.json           # TypeScript configuration
├── jest.config.js          # Automated testing configuration
├── prisma/
│   └── schema.prisma       # 41 Verified Models matching live PostgreSQL schema
├── backups/                # Disaster recovery SQL dumps
├── migrations/             # Version-controlled sequential SQL migrations (001 - 016)
├── docs/                   # Architecture manuals, ER diagrams & audit logs
├── tests/                  # Jest integration & unit test suites
└── src/
    ├── app.ts              # Express application setup, middlewares & routes
    ├── server.ts           # Server bootstrap, Prisma probe & graceful shutdown
    ├── config/             # Config files (Env Zod validation, Prisma, Redis, Logger)
    ├── common/
    │   ├── constants/      # Status and Role enums
    │   ├── errors/         # Custom AppError hierarchy (400, 401, 403, 404, 409, 422)
    │   ├── middlewares/    # Error handler, Zod request validator, HTTP logger
    │   └── utils/          # Standardized ApiResponse wrapper
    ├── docs/               # Swagger / OpenAPI specification
    ├── routes/             # Versioned API routes (/api/v1)
    └── modules/            # Domain-driven modular monolith modules
        ├── health/         # System and Database health checks
        ├── auth/           # Mobile OTP, JWT sessions & multi-role switching (Phase 5 & 6B)
        ├── users/          # User management & addresses
        ├── customers/      # Customer profiles
        ├── partners/       # Partner onboarding & KYC
        ├── vehicles/       # Fleet management & vehicle KYC (Phase 6C)
        ├── drivers/        # Driver onboarding, invitations, affiliations & shifts (Phase 6D)
        ├── workers/        # Worker onboarding, KYC policy, invitations, affiliations & availability (Phase 6E)
        ├── services/       # Service catalog, city rate cards, pricing rules & coupons (Phase 8)
        ├── locations/      # Multi-city & geofences
        ├── shifting/       # Inventory items, vehicle types & moving catalog (Phase 7 & 8)
        ├── bookings/       # Booking state machine & atomic dispatch engine (Phase 7 & 9)
        ├── payments/       # Gateways, idempotent capture, refunds & partner wallets (Phase 11)
        ├── tracking/       # Real-time availability, GPS telemetry & nearby search (Phase 10)
        ├── notifications/  # In-app notifications & two-way reviews/ratings (Phase 12)
        └── admin/          # Admin approvals, configurable KYC rules, queues & audit trail (Phase 6A & 6F)
```

---

## 6. Architecture Highlights

1. **Centralized Response Standard**:
   ```json
   {
     "success": true,
     "message": "Operation successful",
     "data": { ... },
     "meta": { ... },
     "timestamp": "2026-11-04T05:00:00.000Z"
   }
   ```
2. **Centralized Error Standard**:
   All uncaught exceptions, Zod validation errors, and operational errors return:
   ```json
   {
     "success": false,
     "message": "Descriptive error message",
     "data": [ ...validation details... ],
     "timestamp": "2026-11-04T05:00:00.000Z"
   }
   ```
3. **Resilient Local Redis**:
   The backend connects to Redis if available, but if Redis is offline during local development, it reports a warning and continues running smoothly without crashing.
