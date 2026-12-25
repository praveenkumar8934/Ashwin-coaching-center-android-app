import React, { useEffect } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type ViewStyle,
} from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { AlertCircle, Inbox, RefreshCw } from "lucide-react-native";
import { useThemeColors } from "@/hooks/useThemeColors";
import { ButtonProgressFill, MagneticButton } from "@/components/ui/Motion";
import { colors, radii, shadows, spacing } from "@/theme/tokens";

export function Card({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  const palette = useThemeColors();
  return (
    <View
      style={[
        styles.card,
        { backgroundColor: palette.surface, borderColor: palette.border },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function PrimaryButton({
  title,
  onPress,
  loading,
  disabled,
  variant = "primary",
  style,
}: {
  title: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  variant?: "primary" | "secondary" | "outline" | "danger";
  style?: ViewStyle;
}) {
  const palette = useThemeColors();
  const isDisabled = disabled || loading;
  const bg =
    variant === "primary"
      ? palette.primary
      : variant === "secondary"
        ? palette.secondary
        : variant === "danger"
          ? palette.error
          : "transparent";
  const fg = variant === "outline" ? palette.primary : palette.white;
  return (
    <MagneticButton
      onPress={onPress}
      disabled={isDisabled}
      style={[
        styles.btn,
        { backgroundColor: bg, overflow: "hidden" },
        variant === "outline" && [styles.btnOutline, { borderColor: palette.primary }],
        isDisabled && styles.btnDisabled,
        style,
      ]}
    >
      <ButtonProgressFill active={Boolean(loading)} color={variant === "outline" ? palette.primaryLight : "rgba(255,255,255,0.28)"} />
      {loading ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <ActivityIndicator color={fg} size="small" />
          <Text style={[styles.btnText, { color: fg }]}>Working...</Text>
        </View>
      ) : (
        <Text style={[styles.btnText, { color: fg }]}>{title}</Text>
      )}
    </MagneticButton>
  );
}

export function Badge({
  label,
  tone = "navy",
}: {
  label: string;
  tone?: "navy" | "blue" | "amber" | "green" | "red" | "slate";
}) {
  const palette = useThemeColors();
  const isDark = palette.background !== colors.background;
  const map = {
    navy: { bg: palette.primaryLight, fg: isDark ? "#93C5FD" : palette.primary },
    blue: { bg: palette.secondaryLight, fg: palette.secondary },
    amber: { bg: palette.accentLight, fg: isDark ? "#FCD34D" : "#92400E" },
    green: { bg: palette.successLight, fg: isDark ? "#86EFAC" : "#166534" },
    red: { bg: palette.errorLight, fg: isDark ? "#FCA5A5" : "#991B1B" },
    slate: { bg: palette.surfaceAlt, fg: palette.textSecondary },
  }[tone];

  return (
    <View style={[styles.badge, { backgroundColor: map.bg }]}>
      <Text style={[styles.badgeText, { color: map.fg }]}>{label}</Text>
    </View>
  );
}

export function KpiTile({
  label,
  value,
  hint,
  icon,
  tone = "navy",
}: {
  label: string;
  value: string;
  hint?: string;
  icon: React.ReactNode;
  tone?: "navy" | "blue" | "amber" | "green" | "red";
}) {
  const palette = useThemeColors();
  const iconBg = {
    navy: palette.primaryLight,
    blue: palette.secondaryLight,
    amber: palette.accentLight,
    green: palette.successLight,
    red: palette.errorLight,
  }[tone];

  return (
    <Card style={styles.kpiCard}>
      <View style={styles.kpiHeader}>
        <Text style={[styles.kpiLabel, { color: palette.textSecondary }]} numberOfLines={1}>
          {label}
        </Text>
        <View style={[styles.kpiIcon, { backgroundColor: iconBg }]}>{icon}</View>
      </View>
      <Text style={[styles.kpiValue, { color: palette.textPrimary }]}>{value}</Text>
      {hint ? <Text style={[styles.kpiHint, { color: palette.textMuted }]}>{hint}</Text> : null}
    </Card>
  );
}

export function SkeletonBox({ height = 88 }: { height?: number }) {
  const palette = useThemeColors();
  const opacity = useSharedValue(0.45);

  useEffect(() => {
    opacity.value = withRepeat(
      withSequence(
        withTiming(0.9, { duration: 750, easing: Easing.inOut(Easing.ease) }),
        withTiming(0.45, { duration: 750, easing: Easing.inOut(Easing.ease) })
      ),
      -1,
      false
    );
  }, [opacity]);

  const animStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return <Animated.View style={[styles.skeleton, { height, backgroundColor: palette.surfaceAlt }, animStyle]} />;
}

export function EmptyState({ title, subtitle }: { title: string; subtitle: string }) {
  const palette = useThemeColors();
  return (
    <View style={styles.stateBox}>
      <Inbox size={32} color={palette.textMuted} />
      <Text style={[styles.stateTitle, { color: palette.textPrimary }]}>{title}</Text>
      <Text style={[styles.stateSubtitle, { color: palette.textSecondary }]}>{subtitle}</Text>
    </View>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const palette = useThemeColors();
  return (
    <View style={styles.stateBox}>
      <AlertCircle size={32} color={palette.error} />
      <Text style={[styles.stateTitle, { color: palette.textPrimary }]}>Something went wrong</Text>
      <Text style={[styles.stateSubtitle, { color: palette.textSecondary }]}>{message}</Text>
      {onRetry ? (
        <TouchableOpacity style={[styles.retryBtn, { backgroundColor: palette.primaryLight }]} onPress={onRetry}>
          <RefreshCw size={14} color={palette.primary} />
          <Text style={[styles.retryText, { color: palette.primary }]}>Try Again</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    ...shadows.card,
  },
  btn: {
    height: 48,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.xl,
  },
  btnOutline: {
    borderWidth: 1.5,
    borderColor: colors.primary,
  },
  btnDisabled: {
    opacity: 0.55,
  },
  btnText: {
    fontSize: 15,
    fontWeight: "700",
    letterSpacing: 0.2,
  },
  badge: {
    alignSelf: "flex-start",
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 8,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: "700",
  },
  kpiCard: {
    flex: 1,
    minWidth: "46%",
    padding: spacing.md,
  },
  kpiHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: spacing.sm,
  },
  kpiLabel: {
    fontSize: 12,
    fontWeight: "600",
    color: colors.textSecondary,
    flex: 1,
    marginRight: 6,
  },
  kpiIcon: {
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  kpiValue: {
    fontSize: 22,
    fontWeight: "800",
    color: colors.textPrimary,
    fontVariant: ["tabular-nums"],
  },
  kpiHint: {
    marginTop: 4,
    fontSize: 11,
    color: colors.textMuted,
  },
  skeleton: {
    borderRadius: radii.lg,
    backgroundColor: colors.surfaceAlt,
    marginBottom: spacing.md,
  },
  stateBox: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 36,
    paddingHorizontal: 20,
    gap: 8,
  },
  stateTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: colors.textPrimary,
    textAlign: "center",
  },
  stateSubtitle: {
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: "center",
  },
  retryBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radii.full,
    backgroundColor: colors.primaryLight,
  },
  retryText: {
    fontSize: 13,
    fontWeight: "700",
    color: colors.primary,
  },
});
