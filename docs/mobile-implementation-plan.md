# CoachingOS Mobile — 12-Phase Implementation Plan

> **Current Stage:** Phase 1 Complete (Inspection & Architecture Planning)  
> **Gate Before Phase 2:** Confirm existing backend location/URL **or** approve initializing the canonical FastAPI + PostgreSQL 16 backend inside this monorepo.

---

## Phased Delivery Roadmap

| Phase | Scope | Key Deliverables | Exit Criteria |
| :---: | :--- | :--- | :--- |
| **1** | **Inspection & Architecture** *(Done)* | Inspection report, mobile architecture, API contract & gap matrix, roadmap | Stakeholder confirms Repo/Backend Option A or B |
| **2** | **Expo Init & Design System** | Monorepo `apps/mobile`, `packages/api-client`, `shared-types`, `shared-utils`, Expo Router, NativeWind, `#173B68`/`#2563EB`/`#F59E0B` tokens, EN/HI i18n, UI primitives, splash & onboarding | App boots cleanly on Android; TypeScript strict & ESLint pass; OpenAPI codegen script verified |
| **3** | **Auth & Role Navigation** | Mobile+password login, optional OTP screen, forgot password, SecureStore + Axios single-flight refresh rotation, logout/device revoke, `(admin)` / `(teacher)` / `(student)` / `(parent)` route guards | Real login for all roles redirects properly; expired access token refreshes silently; reused/revoked refresh forces logout; unit tests green |
| **4** | **Admin / Owner Dashboard** | Real KPI overview, student CRUD + profile + docs + ID card, teacher mgmt, enquiries, timetable, notices, expenses, reports, institute settings | Zero hardcoded stats; Admin/Owner workflows verified against live PostgreSQL API |
| **5** | **Teacher Dashboard & Attendance** | Today's timetable, assigned batches, 1-tap Present/Absent/Late marking, submission lock, teacher attendance & leave requests, class announcements | Teacher blocked from unassigned batches (`403`); attendance persists atomically & emits outbox event |
| **6** | **Student Dashboard** | Welcome summary, timetable, attendance % & history, fee status, notices, leave request, contact admin, personal profile | Student sees only `SELF` data; all states (loading/empty/error) handled |
| **7** | **Parent Dashboard** | Multi-child switcher, child profile, daily attendance & absent alerts, remarks, timetable, leave requests, contact admin | Parent blocked from unlinked children (`403/404`); switching child updates all queries cleanly |
| **8** | **Fees & Payments** | Fee structures, pending dues, online UPI intent/gateway checkout + server verification, offline cash collection, partial payments, discounts, late fee, digital PDF receipts, refunds, collection reports | Duplicate webhook/retry idempotency verified; offline payment strictly blocked; receipt numbers gap-free |
| **9** | **Homework, Exams & Materials** | Create/submit/review homework, upload/download private study materials, exam schedule, marks entry, publish flow, report card PDFs, performance charts | Unpublished results hidden from Student/Parent; presigned file access works |
| **10** | **Push & Offline Sync** | Expo Notifications + FCM v1 setup, deep links for all 11 event types, SQLite read caches, teacher offline attendance draft queue + conflict resolution UI | Tapping push opens target screen (& switches child if Parent); offline draft syncs cleanly without silent overwrite |
| **11** | **Testing, Perf & Security** | Jest + RNTL suite, API integration/RBAC/payment/offline tests, list virtualization, startup & memory profiling, SecureStore & network error audit | All test suites passing; no secrets in bundle; tested across small/large Android screens |
| **12** | **APK / AAB & Release Docs** | `eas.json` profiles (`development`, `preview` APK, `production` AAB), iOS config readiness, Windows setup guide, env guide, Play Store release checklist | Verified preview APK installed & tested; production AAB generated; complete docs delivered |

---

## Testing Strategy
- **Unit & Component Tests:** Jest + React Native Testing Library (forms, Zod validation, `RoleGuard`, `ChildSwitcher`, `AttendanceMarker`, formatters).
- **Auth & Security Tests:** Token refresh single-flight race test, SecureStore wipe on logout/expiry, cross-role/cross-child authorization checks against backend.
- **Payment Workflow Tests:** Online order creation idempotency, server verification failure state, offline mode block, receipt download.
- **Offline Sync Tests:** Save draft offline → reconnect → verify idempotent sync → simulate `409` server version conflict and verify prompt.
- **Device Matrix:** Small Android phone (360dp width), standard Android phone (412dp), tablet width (768dp+), and iOS simulator readiness check.

## Windows Setup Highlights (Verified for Your Machine)
- Local **Expo Go** on a physical Android phone + **EAS Cloud Build** (for APK/AAB) avoids requiring local Java/JDK or Android Studio installation initially.
- For local **PostgreSQL 16** on Windows ARM64, use **Docker Desktop (`postgres:16-alpine`)** or a managed PostgreSQL instance (e.g., Neon Postgres) because `psycopg-binary` has no native `win_arm64` wheel.
- Keep `EXPO_PUBLIC_API_URL` pointed at your machine's LAN IP (e.g., `http://192.168.x.x:8000`) when testing on a physical phone over Wi-Fi, never `localhost`.
