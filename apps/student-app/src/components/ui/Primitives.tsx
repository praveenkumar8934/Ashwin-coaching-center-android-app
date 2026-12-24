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
import { colors, radii, shadows, spacing } from "@/theme/tokens";

export function Card({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return <View style={[styles.card, style]}>{children}</View>;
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
  const isDisabled = disabled || loading;
  const bg =
    variant === "primary"
      ? colors.primary
      : variant === "secondary"
        ? colors.secondary
        : variant === "danger"
          ? colors.error
          : "transparent";
  const fg = variant === "outline" ? colors.primary : colors.white;
  const scale = useSharedValue(1);
  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <Pressable
      onPressIn={() => {
        if (!isDisabled) scale.value = withSpring(0.97, { damping: 16, stiffness: 280 });
      }}
      onPressOut={() => {
        scale.value = withSpring(1, { damping: 14, stiffness: 240 });
      }}
      onPress={onPress}
      disabled={isDisabled}
    >
      <Animated.View
        style={[
          styles.btn,
          { backgroundColor: bg },
          variant === "outline" && styles.btnOutline,
          isDisabled && styles.btnDisabled,
          style,
          animStyle,
        ]}
      >
        {loading ? (
          <ActivityIndicator color={fg} size="small" />
        ) : (
          <Text style={[styles.btnText, { color: fg }]}>{title}</Text>
        )}
      </Animated.View>
    </Pressable>
  );
}

export function Badge({
  label,
  tone = "navy",
}: {
  label: string;
  tone?: "navy" | "blue" | "amber" | "green" | "red" | "slate";
}) {
  const map = {
    navy: { bg: colors.primaryLight, fg: colors.primary },
    blue: { bg: colors.secondaryLight, fg: colors.secondary },
    amber: { bg: colors.accentLight, fg: "#92400E" },
    green: { bg: colors.successLight, fg: "#166534" },
    red: { bg: colors.errorLight, fg: "#991B1B" },
    slate: { bg: colors.surfaceAlt, fg: colors.textSecondary },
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
  const iconBg = {
    navy: colors.primaryLight,
    blue: colors.secondaryLight,
    amber: colors.accentLight,
    green: colors.successLight,
    red: colors.errorLight,
  }[tone];

  return (
    <Card style={styles.kpiCard}>
      <View style={styles.kpiHeader}>
        <Text style={styles.kpiLabel} numberOfLines={1}>
          {label}
        </Text>
        <View style={[styles.kpiIcon, { backgroundColor: iconBg }]}>{icon}</View>
      </View>
      <Text style={styles.kpiValue}>{value}</Text>
      {hint ? <Text style={styles.kpiHint}>{hint}</Text> : null}
    </Card>
  );
}

export function SkeletonBox({ height = 88 }: { height?: number }) {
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
  return <Animated.View style={[styles.skeleton, { height }, animStyle]} />;
}

export function EmptyState({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <View style={styles.stateBox}>
      <Inbox size={32} color={colors.textMuted} />
      <Text style={styles.stateTitle}>{title}</Text>
      <Text style={styles.stateSubtitle}>{subtitle}</Text>
    </View>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <View style={styles.stateBox}>
      <AlertCircle size={32} color={colors.error} />
      <Text style={styles.stateTitle}>Something went wrong</Text>
      <Text style={styles.stateSubtitle}>{message}</Text>
      {onRetry ? (
        <TouchableOpacity style={styles.retryBtn} onPress={onRetry}>
          <RefreshCw size={14} color={colors.primary} />
          <Text style={styles.retryText}>Try Again</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    ...shadows.card,
  },
  btn: {
    height: 50,
    borderRadius: radii.md,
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
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.full,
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
