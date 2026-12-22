# Android APK & Cloud Backend Deployment Guide

Follow these steps to make **Ashwin Coaching Center** work on **any Android phone over 4G/5G anywhere** (not just local Wi-Fi).

---

## Step 1: Deploy FastAPI Backend (Free on Render + Neon PostgreSQL 16)

1. Go to [render.com](https://render.com) → **New** → **Blueprint** (or **Web Service**).
2. Connect your GitHub repo: `praveenkumar8934/Ashwin-coaching-center-android-app`.
3. Render automatically detects `render.yaml` (`apps/api/Dockerfile`, Singapore region, `/api/v1/health`).
4. Paste your **Neon `DATABASE_URL`** when prompted:
   ```text
   postgresql+pg8000://USER:PASSWORD@HOST/neondb
   ```
5. Once deployed, copy your live HTTPS URL, e.g.:
   ```text
   https://ashwin-coaching-api.onrender.com
   ```
   Verify it in your browser: `https://ashwin-coaching-api.onrender.com/api/v1/health`

*(Note: Set `APP_ENV=production` and `SEED_DEV_DATA=false` when going live with real institute students and SMS OTP provider.)*

---

## Step 2: Point Mobile Preview Build to Your Live API

Update `apps/mobile/eas.json` under `build.preview.env`:

```json
"preview": {
  "distribution": "internal",
  "android": {
    "buildType": "apk"
  },
  "env": {
    "EXPO_PUBLIC_APP_ENV": "staging",
    "EXPO_PUBLIC_API_URL": "https://ashwin-coaching-api.onrender.com"
  }
}
```

---

## Step 3: Build & Install the Android `.apk` via EAS Cloud Build

```powershell
cd "c:\Users\pk595\Desktop\Ashwin Coaching Center\apps\mobile"

# 1. Log in to your free Expo account
npx eas-cli login

# 2. Link/initialize EAS project (first time only)
npx eas-cli init

# 3. Build standalone Android APK
npx eas-cli build --platform android --profile preview
```

When EAS finishes:
1. Scan the **QR code** (or open the build URL) on your Android phone.
2. Download the `.apk` file and tap **Install**.
3. Open **Ashwin Coaching Center** — it now works on any Wi-Fi or 4G/5G connection!

---

## Step 4: Play Store Release (`.aab`)

```powershell
npx eas-cli build --platform android --profile production
```
Upload the generated `.aab` to Google Play Console (Internal Testing → Production).
