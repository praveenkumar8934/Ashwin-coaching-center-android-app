# Ashwin Coaching Center — Mobile Application Architecture

> **Platform:** Android-first (iOS-ready architecture via Expo & standard React Native APIs)  
> **App Name:** Ashwin Coaching Center (powered by CoachingOS)  
> **Backend Integration:** Shared FastAPI `/api/v1` + PostgreSQL 16 (Single Source of Truth)  
> **Languages:** English (`en`) & Hindi (`hi`)

---

## 1. High-Level System Architecture

```mermaid
flowchart LR
    subgraph Mobile["apps/mobile (React Native + Expo Router)"]
        UI["Role UI Groups<br/>(admin) • (teacher) • (student) • (parent)"]
        STATE["State Layer<br/>Zustand (auth/ui) + TanStack Query (server)"]
        OFFLINE["Offline Cache & Sync Queue<br/>expo-sqlite"]
        SECURE["Secure Storage<br/>expo-secure-store (Android Keystore / iOS Keychain)"]
        PUSH["Push & Deep Links<br/>expo-notifications"]
        CLIENT["Axios + Generated OpenAPI Client<br/>packages/api-client"]
    end

    subgraph Shared["Shared Monorepo Packages"]
        TYPES["packages/shared-types"]
        UTILS["packages/shared-utils<br/>(INR paise, IST dates, validation)"]
    end

    subgraph Backend["Existing CoachingOS Backend (Single Source of Truth)"]
        API["FastAPI (/api/v1)<br/>RBAC • Validation • Business Logic"]
        PG[("PostgreSQL 16")]
        REDIS[("Redis + Celery + Outbox")]
        S3[("Private Object Storage<br/>(Presigned URLs)")]
        PGW["Payment Gateway<br/>(Razorpay / UPI Intent)"]
        EXPO_PUSH["Expo Push Service (FCM v1 / APNs)"]
    end

    UI --> STATE
    UI --> PUSH
    STATE --> CLIENT
    STATE --> OFFLINE
    CLIENT --> SECURE
    CLIENT --> TYPES
    UI --> UTILS
    CLIENT -->|"HTTPS + Bearer JWT + Idempotency-Key"| API
    API --> PG
    API --> REDIS
    API -->|"Short-lived Signed URLs"| S3
    API -->|"Order Create + HMAC Webhook"| PGW
    REDIS --> EXPO_PUSH
    EXPO_PUSH --> PUSH
```

### Non-Negotiable Architecture Rules
- **No duplicate database or business logic:** Fee totals, late fees, discounts, attendance lock rules, ranks, and receipt numbers are calculated **only** in FastAPI.
- **Role enforcement lives on the server:** Frontend route guards only improve UX; every `/api/v1` endpoint validates JWT, role permission, and data scope (`ALL`, `ASSIGNED_BATCH`, `SELF`, `LINKED_CHILDREN`).
- **Contract-first typing:** `packages/api-client` types are generated from FastAPI `openapi.json` (via `openapi-typescript`).
- **iOS-ready from day one:** Avoid Android-only APIs without clean `Platform.OS` abstraction; configure both `android` and `ios` bundle IDs, permissions, and universal link schemes inside `app.config.ts`.

---

## 2. Monorepo & Mobile Folder Structure

```text
Ashwin Coaching Center/
├── apps/
│   └── mobile/
│       ├── app/                            # Expo Router file-based navigation
│       │   ├── _layout.tsx                 # Root providers (Query, Theme, i18n, Auth, Push listener)
│       │   ├── index.tsx                   # Splash / auth redirect gate
│       │   ├── onboarding.tsx              # First-launch onboarding slides
│       │   ├── (auth)/
│       │   │   ├── login.tsx               # Mobile + password (and OTP toggle when backend supports)
│       │   │   ├── otp-verify.tsx          # OTP verification screen
│       │   │   └── forgot-password.tsx     # Reset password request & verify
│       │   ├── (admin)/                    # Owner & Admin tab layout + nested stacks
│       │   │   ├── _layout.tsx
│       │   │   ├── index.tsx               # Executive KPI dashboard
│       │   │   ├── students/               # List, add, edit, profile, ID card, docs
│       │   │   ├── teachers/               # List, profile, timetable, attendance
│       │   │   ├── fees/                   # Records, collect cash, receipts, reports, refunds
│       │   │   ├── attendance/             # Daily/batch overview, absentees, corrections
│       │   │   ├── exams/                  # Schedule, marks, publish, analytics
│       │   │   ├── operations/             # Enquiries, timetable, notices, expenses, settings
│       │   │   └── more.tsx
│       │   ├── (teacher)/                  # Teacher tab layout
│       │   │   ├── _layout.tsx
│       │   │   ├── index.tsx               # Today's classes & quick actions
│       │   │   ├── attendance/             # 1-tap batch attendance + offline sync badge
│       │   │   ├── homework/               # Create, review submissions
│       │   │   ├── materials/              # Upload & manage batch materials
│       │   │   ├── marks/                  # Enter exam marks & syllabus progress
│       │   │   └── leave.tsx               # Teacher attendance & leave request
│       │   ├── (student)/                  # Student tab layout
│       │   │   ├── _layout.tsx
│       │   │   ├── index.tsx               # Student dashboard
│       │   │   ├── timetable.tsx
│       │   │   ├── attendance.tsx          # History & %
│       │   │   ├── homework/               # List & submit
│       │   │   ├── materials.tsx           # Download & offline viewer
│       │   │   ├── exams/                  # Schedule, results, report card PDF
│       │   │   └── fees/                   # Dues, UPI payment, receipts
│       │   ├── (parent)/                   # Parent tab layout (multi-child aware)
│       │   │   ├── _layout.tsx
│       │   │   ├── index.tsx               # Active child dashboard + switcher
│       │   │   ├── attendance.tsx          # Child daily status, alerts, %
│       │   │   ├── academics.tsx           # Homework, exams, remarks, timetable
│       │   │   ├── fees/                   # Balance, online pay, receipts
│       │   │   └── leave.tsx               # Child leave request & contact admin
│       │   ├── notifications/
│       │   │   └── index.tsx               # Notification center + deep-link dispatch
│       │   ├── profile/
│       │   │   └── index.tsx               # Profile, active devices, logout
│       │   └── settings/
│       │       └── index.tsx               # Language (EN/HI), offline cache, app info
│       ├── components/                     # Design system primitives & shared widgets
│       │   ├── ui/                         # Button, Card, Input, Badge, Avatar, Modal, Sheet
│       │   ├── feedback/                   # Skeleton, EmptyState, ErrorState, OfflineBanner, SyncBadge
│       │   ├── charts/                     # SVG-backed AttendanceRing, CollectionBarChart, TrendLine
│       │   └── navigation/                 # CustomHeader, ChildSwitcher, RoleGuard
│       ├── features/                       # Domain hooks, schemas, API adapters, subcomponents
│       │   ├── authentication/
│       │   ├── dashboard/
│       │   ├── students/
│       │   ├── teachers/
│       │   ├── attendance/
│       │   ├── fees/
│       │   ├── examinations/
│       │   ├── homework/
│       │   ├── materials/
│       │   └── notifications/
│       ├── hooks/                          # useAuth, useNetworkStatus, useDebounce, useLocale
│       ├── services/
│       │   ├── api.ts                      # Configured Axios instance + refresh interceptor
│       │   ├── storage/
│       │   │   ├── secure-store.ts         # Tokens & active role/device metadata
│       │   │   └── sqlite.ts               # Offline cache & sync queue DB
│       │   ├── sync/                       # Attendance draft uploader & retry engine
│       │   └── notifications/              # Expo Push token registration & deep-link map
│       ├── store/                          # Zustand stores (authStore, parentChildStore, uiStore, syncStore)
│       ├── theme/                          # Color tokens, typography, spacing, shadows
│       ├── i18n/                           # en.json, hi.json translation dictionaries
│       ├── constants/                      # Config, routes, storage keys, role labels
│       ├── utils/                          # Safe error formatter, file download helpers
│       ├── types/
│       ├── assets/                         # Icon, splash, onboarding art, fonts
│       ├── app.config.ts
│       ├── eas.json
│       ├── tailwind.config.js
│       ├── tsconfig.json
│       └── package.json
├── packages/
│   ├── api-client/                         # Generated OpenAPI types + typed REST helpers
│   ├── shared-types/                       # Role enums, status unions, API envelope types
│   └── shared-utils/                       # formatINR(paise), IST formatters, phone validation
└── docs/
    ├── phase-1-inspection-report.md
    ├── mobile-architecture.md
    ├── api-contract.md
    └── mobile-implementation-plan.md
```

---

## 3. Authentication & Session Security Architecture

- **Token Storage:**
  - `access_token` (15-min TTL): Stored in **Zustand in-memory state** (never unencrypted storage).
  - `refresh_token` (14-day rotating opaque token): Stored exclusively in **`expo-secure-store`** (Android Keystore / iOS Keychain).
  - `device_id` (generated UUID): Stored in `expo-secure-store` for per-device session tracking and revocation.
- **Axios Single-Flight Refresh Interceptor:**
  1. Attach `Authorization: Bearer <access_token>` and `X-Client-Type: mobile` on every request.
  2. On `401 TOKEN_EXPIRED`, pause concurrent failed calls behind a single `refreshPromise`.
  3. Call `POST /api/v1/auth/refresh` with `{ refresh_token, device_id }`.
  4. On success: rotate and persist new tokens in `expo-secure-store`, replay queued requests.
  5. On failure (`401`/`SESSION_COMPROMISED`/`SESSION_EXPIRED`): wipe SecureStore + sensitive SQLite caches, clear TanStack Query cache, and redirect to `/(auth)/login?reason=session_expired`.
- **Login Flow:**
  - Mobile number (`+91` normalized) + password (primary).
  - Optional OTP flow (`/(auth)/otp-verify`) dynamically enabled only if `GET /api/v1/app/config` reports `otp_login_enabled: true`.
  - After login, fetch `GET /api/v1/auth/me` to confirm authoritative role, permissions, and linked children (for Parents) → redirect to `(admin)`, `(teacher)`, `(student)`, or `(parent)`.
- **Security Hardening:**
  - No hardcoded secrets or gateway keys in app bundle.
  - Sensitive files (documents, receipts, report cards, study PDFs) fetched using short-lived presigned URLs (≤ 5 min TTL).
  - Logout revokes server session (`POST /api/v1/auth/logout`), unregisters Expo push token, wipes `expo-secure-store`, and purges personal SQLite cache.

---

## 4. Offline Cache & Teacher Sync Engine (`expo-sqlite`)

### Local SQLite Tables (Non-Authoritative Read Cache + Draft Queue)
| Table | Purpose | Sync Policy |
| :--- | :--- | :--- |
| `cache_entries` | Keyed JSON snapshots (`timetable`, `profile`, `attendance_summary`, `notices`, `children`) with `etag` & `updated_at` | Read-through fallback when offline; refreshed on reconnect; purged on logout |
| `downloaded_files` | Local URI metadata for user-downloaded study materials & receipts | Verified on open; cleared on logout if sensitive |
| `pending_attendance_sync` | Teacher attendance drafts (`id`, `client_mutation_id`, `batch_id`, `session_id`, `date`, `records_json`, `base_version`, `status`, `attempts`, `last_error`) | Submitted with `Idempotency-Key = client_mutation_id` |

### Strict Offline Rules
1. **Conflict Safety:** Server returns `409 VERSION_CONFLICT` if another staff member modified that session's attendance meanwhile. The app surfaces a clear conflict banner asking the teacher to review server data vs their draft — **never silently overwrites newer server data**.
2. **Payment Safety:** Online UPI/gateway payments are **strictly blocked while offline**. Pending verification shows "Verifying with server" — **never claims a payment succeeded offline**.
3. **Sync Indicator:** Persistent subtle badge in Teacher attendance header (`Synced`, `2 Pending`, `Syncing…`, `Conflict — Review Required`).

---

## 5. Payment Architecture (Online UPI + Offline Cash)

- **Online (Student / Parent):**
  1. App sends `POST /api/v1/fees/payments/online-orders` with `Idempotency-Key` and selected `invoice_ids`.
  2. Backend creates gateway order and returns public checkout metadata (`provider_order_id`, `amount_paise`, `public_key_id`).
  3. App opens hosted checkout / UPI Intent flow.
  4. App sends callback payload to `POST /api/v1/fees/payments/online-orders/verify` and polls/refreshes server status.
  5. **Authoritative settlement** occurs only after backend verifies HMAC signature & webhook from the payment gateway.
- **Offline (Admin / Authorized Staff):**
  1. Collect Cash / Manual UPI / Cheque via `POST /api/v1/fees/payments/offline` with `Idempotency-Key`.
  2. Backend validates open cash drawer / balances, generates gap-free `receipt_number`, posts append-only ledger entry, and queues receipt PDF generation.
- **Receipts:** Viewed/shared via presigned PDF URL from backend; never composed purely as authoritative receipts on client.

---

## 6. Push Notifications & Deep Linking

- Registered on authenticated startup via `expo-notifications` (`POST /api/v1/users/me/push-tokens`).
- Token unregistered on logout (`DELETE /api/v1/users/me/push-tokens/{token}`).
- Deep-link routing payload format:
  `{ type: "attendance_absent" | "fee_reminder" | "payment_confirmed" | "homework_new" | "homework_due" | "exam_schedule" | "result_published" | "material_new" | "announcement" | "leave_status" | "holiday", entity_id: string, student_id?: string }`
- Tapping a notification switches active child (for Parents when `student_id` differs) and navigates directly to the target screen.

---

## 7. Design System & Localization

### Color Tokens (`theme/tokens.ts` & `tailwind.config.js`)
| Token | Value | Usage |
| :--- | :--- | :--- |
| `primary` | `#173B68` | Deep Navy — primary buttons, active tabs, headers, brand mark |
| `secondary` | `#2563EB` | Royal Blue — interactive links, charts, selected states |
| `accent` | `#F59E0B` | Amber Orange — alerts, pending fees, highlights, streaks |
| `background` | `#F7F9FC` | Clean off-white app canvas |
| `surface` | `#FFFFFF` | Rounded cards (`borderRadius: 16`), sheets, tab bar |
| `border` | `#E2E8F0` | Crisp 1px hairlines |
| `text.primary` | `#0F172A` | Headings & primary values |
| `text.secondary` | `#475569` | Labels & metadata |
| `success` | `#16A34A` | Present, paid, verified, synced |
| `error` | `#DC2626` | Absent, overdue, failed, conflict |

### Typography, Spacing & Craft
- Font pairing: `Plus Jakarta Sans` (display/headings), `Inter` or `DM Sans` (body), tabular numerals for ₹ amounts, attendance %, and roll numbers.
- 4pt spacing scale, generous touch targets (≥ 44–48dp for 1-tap attendance buttons!).
- Subtle Reanimated transitions (tab indicator, child switcher sheet, skeleton shimmer, pull-to-refresh).
- Localization: `i18n` dictionary (`en.json`, `hi.json`) with language switcher in Settings and persisted preference.
