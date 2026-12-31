import fs from "node:fs";
import path from "node:path";
import type { ExpoConfig } from "expo/config";

const hasGoogleServices = fs.existsSync(path.join(__dirname, "google-services.json"));

const STAFF_EAS_PROJECT_ID =
  process.env.EXPO_PUBLIC_EAS_PROJECT_ID ?? "634bbeb0-94e1-402f-b8c5-4634e73596ca";

const config: ExpoConfig = {
  name: "Ashwin Coaching — Staff & Admin",
  slug: "ashwin-coaching-staff",
  owner: "praveen_kumar_89",
  version: "1.0.0",
  runtimeVersion: { policy: "appVersion" },
  updates: {
    checkAutomatically: "ON_LOAD",
    fallbackToCacheTimeout: 0,
    url: `https://u.expo.dev/${STAFF_EAS_PROJECT_ID}`,
  },
  orientation: "portrait",
  scheme: "ashwinstaff",
  icon: "./assets/images/logo.jpg",
  userInterfaceStyle: "light",
  ios: {
    supportsTablet: true,
    bundleIdentifier: "in.ashwincoaching.staff",
    infoPlist: {
      NSCameraUsageDescription: "Used to capture student documents and ID photos.",
      NSPhotoLibraryUsageDescription: "Used to select study materials and student photos.",
    },
  },
  android: {
    package: "in.ashwincoaching.staff",
    adaptiveIcon: {
      foregroundImage: "./assets/images/adaptive-icon.png",
      backgroundColor: "#FFFFFF",
    },
    ...(hasGoogleServices ? { googleServicesFile: "./google-services.json" } : {}),
    permissions: ["CAMERA", "POST_NOTIFICATIONS", "READ_MEDIA_IMAGES"],
  },
  plugins: [
    "expo-router",
    "expo-secure-store",
    "expo-sqlite",
    "expo-web-browser",
    [
      "expo-splash-screen",
      {
        image: "./assets/images/logo.jpg",
        imageWidth: 200,
        backgroundColor: "#FFFFFF",
      },
    ],
    "expo-status-bar",
    [
      "expo-notifications",
      {
        color: "#173B68",
      },
    ],
    [
      "expo-camera",
      {
        cameraPermission: "Allow Ashwin Coaching to scan student QR codes for attendance.",
      },
    ],
    "expo-image",
    [
      "expo-local-authentication",
      {
        faceIDPermission: "Allow Ashwin Coaching Staff to unlock the app with biometrics.",
      },
    ],
  ],
  extra: {
    apiUrl: process.env.EXPO_PUBLIC_API_URL ?? "https://ashwin-coaching-api.vercel.app",
    appEnv: process.env.EXPO_PUBLIC_APP_ENV ?? "development",
    appVariant: "staff",
    eas: { projectId: STAFF_EAS_PROJECT_ID },
  },
};

export default config;
