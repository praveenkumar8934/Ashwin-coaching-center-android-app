import type { ExpoConfig } from "expo/config";

const config: ExpoConfig = {
  name: "Ashwin Coaching Center",
  slug: "ashwin-coaching-center",
  version: "1.0.0",
  orientation: "portrait",
  scheme: "ashwincoaching",
  userInterfaceStyle: "light",
  ios: {
    supportsTablet: true,
    bundleIdentifier: "in.ashwincoaching.mobile",
    infoPlist: {
      NSCameraUsageDescription: "Used to upload student documents, homework photos, and profile pictures.",
      NSPhotoLibraryUsageDescription: "Used to select study materials and homework attachments.",
    },
  },
  android: {
    package: "in.ashwincoaching.mobile",
    adaptiveIcon: {
      backgroundColor: "#173B68",
    },
    permissions: [
      "CAMERA",
      "POST_NOTIFICATIONS",
      "READ_MEDIA_IMAGES",
    ],
  },
  plugins: [
    "expo-router",
    "expo-secure-store",
    "expo-sqlite",
    [
      "expo-splash-screen",
      {
        backgroundColor: "#173B68",
      },
    ],
    "expo-status-bar",
    [
      "expo-notifications",
      {
        color: "#173B68",
      },
    ],
  ],
  extra: {
    apiUrl: process.env.EXPO_PUBLIC_API_URL ?? "http://192.168.1.100:8000",
    appEnv: process.env.EXPO_PUBLIC_APP_ENV ?? "development",
  },
};

export default config;
