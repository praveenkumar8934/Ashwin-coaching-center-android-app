import { useAuthStore } from "@/store/authStore";
import { colors, darkColors } from "@/theme/tokens";

export function useThemeColors() {
  const themeMode = useAuthStore((s) => s.themeMode);
  return themeMode === "dark" ? darkColors : colors;
}
