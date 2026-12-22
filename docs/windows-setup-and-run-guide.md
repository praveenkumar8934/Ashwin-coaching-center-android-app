# Windows Installation & Run Guide — Ashwin Coaching Center (CoachingOS)

> **Verified for:** Windows 11 ARM64 (Node 24, Python 3.14, `uv`, Neon PostgreSQL 16)

---

## 1. Run the FastAPI Backend (Connected to Neon PostgreSQL 16)

```powershell
cd "c:\Users\pk595\Desktop\Ashwin Coaching Center\apps\api"
uv sync
uv run uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

- OpenAPI Swagger UI: `http://localhost:8000/docs`
- Health Probe: `http://localhost:8000/api/v1/health`
- Config Endpoint: `http://localhost:8000/api/v1/app/config`
- Note: `--host 0.0.0.0` lets your physical Android phone on the same Wi-Fi reach your PC!

### Registered Dev Test Mobile Numbers (OTP Mode)
When `APP_ENV=development` and `SEED_DEV_DATA=true`, the login screen displays a **Dev Mode OTP** hint returned by Neon API (until an SMS/WhatsApp provider like MSG91/Meta Cloud API is connected):

| Role | Mobile Number | Access Scope |
| :--- | :--- | :--- |
| Owner | `9820010001` | `ALL` |
| Admin | `9820010002` | `ALL` |
| Teacher | `9820010005` | `ASSIGNED_BATCH` |
| Student | `9820010006` | `SELF` |
| Parent | `9820010007` | `LINKED_CHILDREN` (Aarav + Diya) |

---

## 2. Run the Expo Mobile App (Physical Android Phone — Recommended)

Because Java/JDK and Android Studio are **not** required for Expo Go or EAS Cloud Builds:

1. Find your Windows PC's Wi-Fi IPv4 address:
   ```powershell
   ipconfig
   ```
2. Set `apps/mobile/.env`:
   ```env
   EXPO_PUBLIC_API_URL=http://<YOUR_LAN_IP>:8000
   EXPO_PUBLIC_APP_ENV=development
   ```
3. Start Expo:
   ```powershell
   cd "c:\Users\pk595\Desktop\Ashwin Coaching Center"
   npm --workspace @coachingos/mobile run start
   ```
4. Scan the QR code using the **Expo Go** app on your Android phone (same Wi-Fi network).

---

## 3. Generate Android APK / AAB (Cloud Build via EAS)

```powershell
cd "c:\Users\pk595\Desktop\Ashwin Coaching Center\apps\mobile"
npx eas-cli login
npx eas-cli build --platform android --profile preview      # Testing APK
npx eas-cli build --platform android --profile production   # Play Store AAB
```

---

## 4. Environment & Security Checklist Before Production
- Replace `JWT_SECRET_KEY` with a 64-byte cryptographic random secret.
- Set `APP_ENV=production` and `SEED_DEV_DATA=false` (stops `dev_otp_code` from ever being returned!).
- Configure SMS/WhatsApp OTP provider (`MSG91` / `Meta Cloud API`) in `apps/api/app/routers/auth.py`.
- Supply `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET`.
- Rotate the Neon database password periodically and keep `.env` out of Git.
