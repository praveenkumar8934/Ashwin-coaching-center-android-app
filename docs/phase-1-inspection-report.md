# CoachingOS Mobile — Phase 1 Repository Inspection Report

> **Date:** 2026-12-22  
> **Workspace Inspected:** `c:\Users\pk595\Desktop\Ashwin Coaching Center`  
> **Phase:** Phase 1 — Repository Inspection & Architecture Planning

---

## 1. Repository & Existing System Findings

| Item | Expected by Prompt | Actual Finding on Disk | Status |
| :--- | :--- | :--- | :--- |
| CoachingOS Workspace Root | Existing monorepo (`apps/api`, `apps/web`, `packages/*`) | **Directory is completely empty** (prior files & dependencies were deleted as requested in the previous turn) | **BLOCKER / DECISION NEEDED** |
| FastAPI Backend (`/api/v1`) | Existing running API + OpenAPI JSON | **Not present in workspace** | **MISSING** |
| PostgreSQL 16 Database | Existing CoachingOS PostgreSQL schema | **Not present & `psql` not installed locally** | **MISSING** |
| Existing Web ERP | Existing Next.js ERP | **Not present in workspace** | **MISSING** |
| Mobile App (`apps/mobile`) | To be initialized in Phase 2 | Not initialized yet (by design) | Pending Phase 2 |

> **Rule Compliance Note:** Per strict rules #1–#4 (*inspect before writing code, do not rebuild unnecessarily, do not create a duplicate database, do not use mock data*), **Phase 2 code scaffolding is intentionally paused** until you confirm whether to connect to an external CoachingOS repository/API URL or initialize the canonical FastAPI + PostgreSQL 16 backend here.

---

## 2. Local Development Toolchain Audit (Windows ARM64)

| Tool / Service | Detected Version / Status | Impact on Development |
| :--- | :--- | :--- |
| **Node.js** | `v24.18.0` | Ready (note: verify Expo SDK peer compatibility; pin LTS if any native build plugin warns) |
| **npm** | `12.0.2` | Ready (can manage workspaces cleanly without requiring global `pnpm`) |
| **Python** | `3.14.5` | Ready for tooling (`uv` also installed) |
| **uv** | `0.12.13 (win_arm64)` | Ready — note `psycopg-binary` has **no `win_arm64` PyPI wheel**; run Postgres API inside Docker or use pure-Python/asyncpg/remote Postgres when needed |
| **Git** | `2.54.0.windows.1` | Ready |
| **Docker** | Installed previously, **daemon not currently running** | Start Docker Desktop to run PostgreSQL 16 + Redis 7 locally |
| **PostgreSQL (`psql`)** | Not installed | Use Docker (`postgres:16-alpine`) or hosted PostgreSQL (e.g., Neon Postgres) |
| **Java / JDK** | Not installed | Required only for **local** Android Gradle builds (`expo run:android`) |
| **Android SDK / `adb`** | Not installed | Required only for local Android emulator; physical phone + **Expo Go** or **EAS Build** works without it |
| **EAS CLI (`eas`)** | Not installed | Install via `npm i -g eas-cli` (or `npx eas-cli`) when building APK / AAB in Phase 12 |

---

## 3. Recommended Path Forward (Decision Gate Before Phase 2)

Please confirm one of the following options before Phase 2 starts:

1. **Option A — Connect to Existing CoachingOS Repo / Backend:**  
   Provide the local path, Git repository URL, or running staging OpenAPI URL (`https://.../openapi.json`). We will generate `packages/api-client` directly from that real OpenAPI spec and build only `apps/mobile` + missing backend endpoints.
2. **Option B — Initialize Fresh Monorepo in This Folder:**  
   Recreate the canonical **CoachingOS** backend (`apps/api` — FastAPI + SQLAlchemy 2 + Alembic + PostgreSQL 16 `/api/v1`) as the single source of truth alongside `apps/mobile` (Expo Router) and `packages/*`, proceeding strictly phase by phase.

### Additional Quick Confirmations for Mobile & Backend
1. **Authentication:** Confirm whether **mobile number + password** is primary for Phase 3, and whether **SMS/WhatsApp OTP** is enabled now or deferred behind a feature flag.
2. **Payment Gateway:** Confirm **Razorpay** (UPI Intent + Cards + NetBanking) as the online payment provider (or Cashfree / PhonePe PG).
3. **Android Testing Path:** Will you test on a physical Android phone via **Expo Go / EAS Development Build**, or install **Android Studio** for local emulator builds?
4. **Database Target:** Local **Docker PostgreSQL 16** (requires starting Docker Desktop) or **hosted PostgreSQL (e.g., Neon)** for instant dev + testing on Windows ARM64?
