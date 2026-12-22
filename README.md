# Ashwin Coaching Center — CoachingOS

A production-ready **Coaching Institute Management ERP & Mobile Application** (Android-first, iOS-ready) powered by **Expo / React Native**, **FastAPI**, and **Neon PostgreSQL 16**.

## Architecture & Stack

- **Mobile (`apps/mobile`):** React Native, Expo SDK 58, Expo Router, TypeScript, Zustand, TanStack Query, Axios, `expo-secure-store`, `expo-sqlite` (offline cache & attendance draft queue), `expo-notifications`, Lucide Icons.
- **Backend (`apps/api`):** FastAPI (`/api/v1`), SQLAlchemy 2.0, Alembic, Neon PostgreSQL 16 (`pg8000` TLS driver), Argon2id / HMAC OTP authentication, rotating opaque refresh tokens with reuse detection, RBAC + scope enforcement.
- **Shared Packages (`packages/*`):**
  - `@coachingos/shared-types` — Shared TypeScript domain & API envelope types
  - `@coachingos/shared-utils` — Indian phone normalization (`+91`), INR paise formatting, IST date helpers
  - `@coachingos/api-client` — Centralized Axios client with single-flight token refresh & `openapi.json` contract

## Implemented Features

- **Mobile + OTP Authentication:** 6-digit HMAC-hashed OTP login, rate limiting, rotating refresh tokens in `expo-secure-store`, active device session management, and remote logout.
- **Role-Based Dashboards & Scopes:**
  - **Owner / Admin (`ALL`):** Executive KPIs, Student CRUD + Digital ID Card + QR payload, Teacher & Batch management, Enquiries CRM + 1-tap conversion, Broadcast Announcements, Leave Approvals, and Online vs Offline Collection Reports.
  - **Teacher (`ASSIGNED_BATCH`):** Today's timetable, assigned batches, **1-tap Attendance Marking** (`P`/`A`/`L`), SQLite offline draft queue & `409` conflict detection, parent absent alerts, and leave requests.
  - **Student (`SELF`):** Dashboard, weekly timetable, attendance %, upcoming exams, published results, leave requests, Razorpay UPI fee payment, and digital receipts.
  - **Parent (`LINKED_CHILDREN`):** Multi-child switcher, child attendance & absent alerts, timetable, results, leave requests, online UPI fee payment, and receipt sharing.
- **Payments (Razorpay + Offline Cash):** Server-side HMAC signature verification, raw-body webhook handler (`/webhooks/v1/payments/razorpay`), idempotent cash/manual UPI collection, and immutable `RCP-YYYY-XXXX` digital receipts.
- **Localization:** English (`en`) and Hindi (`hi`).

## Quick Start

### 1. Backend (FastAPI + Neon PostgreSQL 16)
```powershell
cd apps/api
cp .env.example .env   # Fill in DATABASE_URL (Neon) & JWT_SECRET_KEY
uv sync
uv run uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

### 2. Mobile App (Expo Go / EAS)
```powershell
npm install --legacy-peer-deps
cd apps/mobile
cp .env.example .env   # Set EXPO_PUBLIC_API_URL=http://<YOUR_LAN_IP>:8000
npm run start
```

### 3. Run Automated Tests
```powershell
# Backend API, RBAC, IDOR, Offline Conflict & Payment tests
cd apps/api
uv run pytest -v

# Mobile TypeScript check
npm --workspace @coachingos/mobile run typecheck
```

## Documentation
- [Mobile Architecture](docs/mobile-architecture.md)
- [API Contract & Endpoints](docs/api-contract.md)
- [12-Phase Implementation Plan](docs/mobile-implementation-plan.md)
- [Windows Setup & Run Guide](docs/windows-setup-and-run-guide.md)
