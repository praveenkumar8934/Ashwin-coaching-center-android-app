import { useWindowDimensions } from "react-native";

export function useResponsiveLayout() {
  const { width } = useWindowDimensions();
  const isTablet = width >= 768;
  return {
    width,
    isTablet,
    numColumns: isTablet ? 2 : 1,
    containerStyle: isTablet
      ? ({ maxWidth: 960, width: "100%", alignSelf: "center" } as const)
      : undefined,
  };
}
