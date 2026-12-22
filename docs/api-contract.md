# CoachingOS Mobile — `/api/v1` API Contract & Gap Matrix

> **Inspection Result:** No existing FastAPI server or `openapi.json` is currently present in `c:\Users\pk595\Desktop\Ashwin Coaching Center`.  
> Every endpoint below is documented in the canonical CoachingOS `/api/v1` contract so `apps/api` and `packages/api-client` stay 100% aligned once the backend source is connected or initialized.

---

## Standard Envelopes & Headers

- **Base URL:** `${EXPO_PUBLIC_API_URL}/api/v1`
- **Auth Header:** `Authorization: Bearer <access_token>`
- **Client Header:** `X-Client-Type: mobile`, `X-Device-Id: <uuid>`, `X-App-Version: <semver>`
- **Idempotency:** Required `Idempotency-Key: <uuid>` on `POST` mutations for payments, refunds, offline cash collection, and attendance submission/sync.
- **Money Format:** `BIGINT` paise (`150000` = ₹1,500.00).
- **Success Envelope:** `{ success: true, data: T, pagination?: {...}, meta: { request_id, timestamp } }`
- **Error Envelope:** `{ success: false, error: { code, message, details? }, meta: { request_id, timestamp } }`

---

## 1. App Config, Auth & Sessions

| Method | Endpoint | Roles | Notes / Mobile Change | Current Status |
| :--- | :--- | :--- | :--- | :---: |
| `GET` | `/api/v1/app/config` | Public | Returns `{ min_supported_version, latest_version, force_update, otp_login_enabled, payment_provider }` | MISSING |
| `POST` | `/api/v1/auth/login` | Public | Accepts `phone` (or `email`) + `password` + `client_type="mobile"` + `device_name` + `device_id`. Returns `access_token`, `refresh_token`, `user` | MISSING |
| `POST` | `/api/v1/auth/otp/request` | Public | Optional SMS/WhatsApp OTP request (rate-limited) | MISSING |
| `POST` | `/api/v1/auth/otp/verify` | Public | Verifies OTP and opens mobile session | MISSING |
| `POST` | `/api/v1/auth/refresh` | Public | Body `{ refresh_token, device_id }` (for mobile) or HttpOnly cookie (web). Rotates token + reuse detection | MISSING |
| `POST` | `/api/v1/auth/logout` | Any | Revokes current session & optionally removes push token | MISSING |
| `POST` | `/api/v1/auth/forgot-password` | Public | Sends reset link/OTP | MISSING |
| `POST` | `/api/v1/auth/reset-password` | Public | Completes password reset & revokes sessions | MISSING |
| `GET` | `/api/v1/auth/me` | Any | Profile, role, scope, permissions, linked children summary (for Parent) | MISSING |
| `GET/DELETE` | `/api/v1/auth/sessions` / `/{id}` | Any | Active device list & remote logout | MISSING |
| `POST/DELETE` | `/api/v1/users/me/push-tokens` | Any | Register/unregister Expo Push token | MISSING |

## 2. Role Dashboards

| Method | Endpoint | Roles / Scope | Key Response Data |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/dashboard/admin` | Owner, Admin (`ALL`) | Total/active students, teachers, today attendance, present/absent, monthly collection, pending fees, upcoming exams, recent admissions |
| `GET` | `/api/v1/dashboard/teacher` | Teacher (`ASSIGNED_BATCH`) | Today's timetable, assigned batches, pending homework reviews, upcoming exams |
| `GET` | `/api/v1/dashboard/student` | Student (`SELF`) | Today's timetable, attendance %, pending homework, upcoming exams, recent results, fee status, latest notices |
| `GET` | `/api/v1/dashboard/parent?student_id=` | Parent (`LINKED_CHILDREN`) | Linked children list + selected child summary (attendance %, homework, fee balance, latest notices, results) |

## 3. Core Domain Endpoints

| Domain | Endpoints | Roles / Access Rules |
| :--- | :--- | :--- |
| **Students** | `GET/POST /students`, `GET/PATCH /students/{id}`, `GET /students/{id}/id-card`, `POST /students/{id}/documents`, `PATCH /students/{id}/status`, `POST /students/{id}/enrollments` | Admin/Owner (`ALL`); Teacher (`READ`, `ASSIGNED_BATCH`); Student (`SELF`); Parent (`LINKED_CHILDREN`) |
| **Teachers & Staff** | `GET/POST /staff`, `GET/PATCH /staff/{id}`, `GET /staff/{id}/timetable`, `GET /staff/{id}/attendance`, `POST /staff/{id}/assignments` | Admin/Owner (`ALL`); Teacher (`SELF`) |
| **Academics** | `GET/POST /batches`, `GET /batches/{id}/students`, `GET /timetable`, `GET/POST /syllabus-topics` | Scoped per role |
| **Enquiries** | `GET/POST /enquiries`, `POST /enquiries/{id}/followups`, `POST /enquiries/{id}/convert` | Owner, Admin, Receptionist |
| **Attendance** | `GET /attendance/daily`, `POST /attendance/sessions/{id}/mark` (idempotent + `base_version`), `POST /attendance/sync` (batch offline draft sync), `GET /attendance/students/{id}`, `GET/POST /attendance/corrections`, `PATCH /attendance/corrections/{id}` | Teacher marks `ASSIGNED_BATCH` only; Admin approves corrections; Student/Parent read-only scoped |
| **Leave Requests** | `GET/POST /leaves`, `PATCH /leaves/{id}/review` | Student/Parent/Teacher create; Admin/Owner/Teacher review scoped |
| **Fees & Payments** | `GET /fees/plans`, `GET /fees/students/{id}/summary`, `GET /fees/invoices`, `POST /fees/payments/online-orders`, `POST /fees/payments/online-orders/verify`, `POST /fees/payments/offline`, `POST /fees/payments/{id}/refunds`, `GET /fees/receipts/{id}/download-url`, `GET /fees/reports/collection`, `POST /webhooks/v1/payments/{provider}` | **Server-verified only.** Parents pay only `LINKED_CHILDREN`. Offline cash restricted to Owner/Accountant/Receptionist |
| **Assessments** | `GET/POST /exams`, `GET /exams/{id}/schedule`, `PUT /exams/{id}/subjects/{sid}/marks`, `POST /exams/{id}/publish`, `GET /students/{id}/results`, `GET /students/{id}/report-cards/{exam_id}/download-url` | Unpublished marks hidden from Student/Parent (`403/404`) |
| **Homework & Materials** | `GET/POST /homework`, `POST /homework/{id}/submissions`, `PATCH /homework/submissions/{id}/review`, `GET/POST /materials`, `GET /materials/{id}/download-url` | Files via short-lived presigned URLs only |
| **Comms & Notifications** | `GET/POST /announcements`, `GET /notifications`, `PATCH /notifications/{id}/read`, `POST /notifications/mark-all-read` | Targeted delivery via Transactional Outbox + Expo Push |
| **Institute & Reports** | `GET/PATCH /institute`, `GET/POST /expenses`, `GET /reports/summary`, `GET /audit-logs` | Admin/Owner scoped |
| **Files** | `POST /files/presign-upload` | Validated MIME/size/extension; private bucket |

---

## Mobile-Specific Backend Requirements (Note for Integration)
1. **Mobile token delivery:** `POST /api/v1/auth/login` and `/refresh` must accept `client_type="mobile"` and return `refresh_token` in the JSON body (since React Native stores it in `expo-secure-store`, unlike browsers using `HttpOnly` cookies).
2. **Phone-number login:** Ensure `POST /api/v1/auth/login` accepts normalized E.164 `phone` (`+91...`) alongside `email`.
3. **Attendance conflict detection:** `POST /attendance/sessions/{id}/mark` and `/attendance/sync` must accept `version` / `updated_at` and return `409 Conflict` with latest server state rather than silently overwriting.
4. **File downloads:** Always expose signed temporary download URLs (`expires_in <= 300s`) for ID cards, study PDFs, receipts, and report cards.
