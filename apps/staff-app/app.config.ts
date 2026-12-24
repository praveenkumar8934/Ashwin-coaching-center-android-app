import type { ExpoConfig } from "expo/config";

const config: ExpoConfig = {
  name: "Ashwin Coaching — Staff & Admin",
  slug: "ashwin-coaching-staff",
  version: "1.0.0",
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
      foregroundImage: "./assets/images/logo.jpg",
      backgroundColor: "#FFFFFF",
    },
    permissions: ["CAMERA", "POST_NOTIFICATIONS", "READ_MEDIA_IMAGES"],
  },
  plugins: [
    "expo-router",
    "expo-secure-store",
    "expo-sqlite",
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
  ],
  extra: {
    apiUrl: process.env.EXPO_PUBLIC_API_URL ?? "http://10.38.123.150:8000",
    appEnv: process.env.EXPO_PUBLIC_APP_ENV ?? "development",
    appVariant: "staff",
  },
};

export default config;
