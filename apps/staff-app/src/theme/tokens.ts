export const colors = {
  primary: "#173B68", // Deep Navy
  primaryDark: "#102A4B",
  primaryLight: "#EEF2F7",
  secondary: "#2563EB", // Royal Blue
  secondaryLight: "#EFF6FF",
  accent: "#F59E0B", // Amber Orange
  accentLight: "#FEF3C7",
  background: "#F8FAFC",
  surface: "#FFFFFF",
  surfaceAlt: "#F1F5F9",
  border: "#E5E7EB",
  textPrimary: "#0F172A",
  textSecondary: "#475569",
  textMuted: "#64748B",
  success: "#16A34A",
  successLight: "#DCFCE7",
  error: "#DC2626",
  errorLight: "#FEE2E2",
  white: "#FFFFFF",
} as const;

export const darkColors = {
  primary: "#2563EB",
  primaryDark: "#1E3A8A",
  primaryLight: "#172554",
  secondary: "#60A5FA",
  secondaryLight: "#172554",
  accent: "#FBBF24",
  accentLight: "#451A03",
  background: "#090D16",
  surface: "#111827",
  surfaceAlt: "#1F2937",
  border: "#1F2937",
  textPrimary: "#F9FAFB",
  textSecondary: "#D1D5DB",
  textMuted: "#9CA3AF",
  success: "#4ADE80",
  successLight: "#052E16",
  error: "#F87171",
  errorLight: "#450A0A",
  white: "#FFFFFF",
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

export const radii = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  full: 999,
} as const;

export const shadows = {
  card: {
    shadowColor: "#0F172A",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  elevated: {
    shadowColor: "#0F172A",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.1,
    shadowRadius: 16,
    elevation: 5,
  },
} as const;
