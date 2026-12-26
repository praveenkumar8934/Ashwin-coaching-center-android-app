import fs from "node:fs";
import path from "node:path";
import type { ExpoConfig } from "expo/config";

const hasGoogleServices = fs.existsSync(path.join(__dirname, "google-services.json"));
const oneSignalAppId = process.env.EXPO_PUBLIC_ONESIGNAL_APP_ID ?? "";

const STUDENT_EAS_PROJECT_ID =
  process.env.EXPO_PUBLIC_EAS_PROJECT_ID ?? "bcc1ed83-ac77-474e-8d48-9d156e2a32bf";

const config: ExpoConfig = {
  name: "Ashwin Coaching — Student",
  slug: "ashwin-coaching-student",
  owner: "praveen_kumar_89",
  version: "1.0.0",
  runtimeVersion: { policy: "appVersion" },
  updates: {
    checkAutomatically: "ON_LOAD",
    fallbackToCacheTimeout: 0,
    url: `https://u.expo.dev/${STUDENT_EAS_PROJECT_ID}`,
  },
  orientation: "portrait",
  scheme: "ashwinstudent",
  icon: "./assets/images/logo.jpg",
  userInterfaceStyle: "light",
  ios: {
    supportsTablet: true,
    bundleIdentifier: "in.ashwincoaching.student",
    infoPlist: {
      NSCameraUsageDescription: "Used to upload homework photos and profile pictures.",
      NSPhotoLibraryUsageDescription: "Used to select homework attachments.",
    },
  },
  android: {
    package: "in.ashwincoaching.student",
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
    ...(oneSignalAppId
      ? ([["onesignal-expo-plugin", { mode: "production" }]] as Array<[string, { mode: string }]>)
      : []),
  ],
  extra: {
    apiUrl: process.env.EXPO_PUBLIC_API_URL ?? "https://ashwin-coaching-api.vercel.app",
    appEnv: process.env.EXPO_PUBLIC_APP_ENV ?? "development",
    appVariant: "student",
    oneSignalAppId,
    eas: { projectId: STUDENT_EAS_PROJECT_ID },
  },
};

export default config;
