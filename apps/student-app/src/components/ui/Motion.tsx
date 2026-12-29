import React, { useEffect, useRef, useState } from "react";
import {
  Keyboard,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type GestureResponderEvent,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  FadeInRight,
  FadeOut,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { Heart } from "lucide-react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useThemeColors } from "@/hooks/useThemeColors";
import { colors, radii } from "@/theme/tokens";

export function FadeInSlide({
  children,
  index = 0,
  direction = "up",
  style,
}: {
  children: React.ReactNode;
  index?: number;
  direction?: "up" | "right";
  style?: StyleProp<ViewStyle>;
}) {
  const entering =
    direction === "right"
      ? FadeInRight.delay(Math.min(index, 8) * 55).springify().damping(18).stiffness(150)
      : FadeInDown.delay(Math.min(index, 8) * 60).springify().damping(18).stiffness(140);

  return (
    <Animated.View entering={entering} style={style}>
      {children}
    </Animated.View>
  );
}

export function ScalePressable({
  children,
  style,
  scaleTo = 0.96,
  onPressIn,
  onPressOut,
  ...rest
}: PressableProps & {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  scaleTo?: number;
}) {
  const scale = useSharedValue(1);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <Pressable
      onPressIn={(e) => {
        scale.value = withSpring(scaleTo, { damping: 16, stiffness: 280 });
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        scale.value = withSpring(1, { damping: 14, stiffness: 240 });
        onPressOut?.(e);
      }}
      {...rest}
    >
      <Animated.View style={[style, animStyle]}>{children}</Animated.View>
    </Pressable>
  );
}

export function PulseDot({ color = colors.success, size = 8 }: { color?: string; size?: number }) {
  const scale = useSharedValue(1);
  const opacity = useSharedValue(0.95);

  useEffect(() => {
    scale.value = withRepeat(
      withSequence(
        withTiming(1.45, { duration: 900, easing: Easing.inOut(Easing.ease) }),
        withTiming(1, { duration: 900, easing: Easing.inOut(Easing.ease) })
      ),
      -1,
      false
    );
    opacity.value = withRepeat(
      withSequence(
        withTiming(0.4, { duration: 900, easing: Easing.inOut(Easing.ease) }),
        withTiming(0.95, { duration: 900, easing: Easing.inOut(Easing.ease) })
      ),
      -1,
      false
    );
  }, [scale, opacity]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
    opacity: opacity.value,
  }));

  return (
    <Animated.View
      style={[
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: color,
        },
        animStyle,
      ]}
    />
  );
}

export function AnimatedProgressBar({
  percent,
  fillColor = colors.accent,
  trackColor = "rgba(255,255,255,0.22)",
  height = 8,
}: {
  percent: number;
  fillColor?: string;
  trackColor?: string;
  height?: number;
}) {
  const clamped = Math.max(0, Math.min(100, percent));
  const widthPct = useSharedValue(0);

  useEffect(() => {
    widthPct.value = withTiming(clamped, {
      duration: 850,
      easing: Easing.out(Easing.cubic),
    });
  }, [clamped, widthPct]);

  const fillStyle = useAnimatedStyle(() => ({
    width: `${widthPct.value}%`,
  }));

  return (
    <View style={[styles.track, { backgroundColor: trackColor, height, borderRadius: radii.full }]}>
      <Animated.View style={[styles.fill, { backgroundColor: fillColor, height, borderRadius: radii.full }, fillStyle]} />
    </View>
  );
}

/* 1. TAB PILL GLIDE (Bottom Tab Bar + Segmented Tabs) */
export interface GlidingTabBarProps {
  state: {
    index: number;
    routes: Array<{ key: string; name: string; params?: object }>;
  };
  descriptors: Record<string, { options: Record<string, any> }>;
  navigation?: {
    emit: (event: { type: "tabPress"; target: string; canPreventDefault: boolean }) => { defaultPrevented: boolean };
    navigate: (name: string, params?: object) => void;
  };
  emitter?: {
    emit: (options: { type: "tabPress"; target: string; canPreventDefault: true }) => { defaultPrevented: boolean };
  };
  navigateToTab?: (routeKey: string) => void;
}

export function GlidingTabBar({ state, descriptors, navigation, emitter, navigateToTab }: GlidingTabBarProps) {
  const palette = useThemeColors();
  const insets = useSafeAreaInsets();
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  useEffect(() => {
    const showSub = Keyboard.addListener("keyboardDidShow", () => setKeyboardOpen(true));
    const hideSub = Keyboard.addListener("keyboardDidHide", () => setKeyboardOpen(false));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const bottomPad = Math.max(insets.bottom, 6);
  const visibleRoutes = state.routes.filter((route) => {
    const opts = descriptors[route.key]?.options as
      | { href?: string | null; tabBarItemStyle?: { display?: string } }
      | undefined;
    return opts?.href !== null && opts?.tabBarItemStyle?.display !== "none";
  });
  const activeRouteKey = state.routes[state.index]?.key;
  const activeVisibleIdx = Math.max(
    0,
    visibleRoutes.findIndex((r) => r.key === activeRouteKey)
  );
  const [barWidth, setBarWidth] = useState(0);
  const tabWidth = visibleRoutes.length > 0 && barWidth > 0 ? (barWidth - 12) / visibleRoutes.length : 0;
  const pillX = useSharedValue(0);

  useEffect(() => {
    if (tabWidth > 0) {
      pillX.value = withSpring(activeVisibleIdx * tabWidth, {
        damping: 22,
        stiffness: 280,
        mass: 0.7,
      });
    }
  }, [activeVisibleIdx, tabWidth, pillX]);

  const pillStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: pillX.value }],
  }));

  if (keyboardOpen) return null;

  return (
    <View
      onLayout={(e) => setBarWidth(e.nativeEvent.layout.width)}
      style={[
        styles.tabBar,
        {
          backgroundColor: palette.surface,
          borderTopColor: palette.border,
          height: 58 + bottomPad,
          paddingBottom: bottomPad,
        },
      ]}
    >
      {tabWidth > 0 ? (
        <Animated.View
          style={[
            styles.tabPill,
            {
              width: tabWidth - 4,
              bottom: bottomPad,
              backgroundColor: palette.primaryLight,
            },
            pillStyle,
          ]}
        />
      ) : null}

      {visibleRoutes.map((route) => {
        const { options } = descriptors[route.key];
        const label =
          typeof options.tabBarLabel === "string"
            ? options.tabBarLabel
            : typeof options.title === "string"
              ? options.title
              : route.name;
        const isFocused = route.key === activeRouteKey;
        const tintColor = isFocused ? palette.primary : palette.textMuted;

        const onPress = () => {
          const event = emitter
            ? emitter.emit({ type: "tabPress", target: route.key, canPreventDefault: true })
            : navigation
              ? navigation.emit({ type: "tabPress", target: route.key, canPreventDefault: true })
              : { defaultPrevented: false };
          if (!isFocused && !event.defaultPrevented) {
            if (navigateToTab) {
              navigateToTab(route.key);
            } else {
              navigation?.navigate(route.name, route.params);
            }
          }
        };

        return (
          <TouchableOpacity
            key={route.key}
            accessibilityRole="button"
            accessibilityState={isFocused ? { selected: true } : {}}
            onPress={onPress}
            style={styles.tabItem}
            activeOpacity={0.8}
          >
            {options.tabBarIcon
              ? options.tabBarIcon({ focused: isFocused, color: tintColor, size: 20 })
              : null}
            {isFocused ? (
              <Animated.Text
                entering={FadeIn.duration(140)}
                style={[styles.tabLabel, { color: tintColor }]}
                numberOfLines={1}
              >
                {label}
              </Animated.Text>
            ) : null}
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

export function GlidingSegmentedTabs<T extends string>({
  tabs,
  value,
  onChange,
  forceLight = false,
}: {
  tabs: Array<{ key: T; label: string }>;
  value: T;
  onChange: (key: T) => void;
  forceLight?: boolean;
}) {
  const themePalette = useThemeColors();
  const palette = forceLight ? colors : themePalette;
  const [containerWidth, setContainerWidth] = useState(0);
  const activeIdx = Math.max(0, tabs.findIndex((t) => t.key === value));
  const segWidth = tabs.length > 0 && containerWidth > 0 ? (containerWidth - 8) / tabs.length : 0;
  const pillX = useSharedValue(0);

  useEffect(() => {
    if (segWidth > 0) {
      pillX.value = withSpring(activeIdx * segWidth, { damping: 18, stiffness: 220 });
    }
  }, [activeIdx, segWidth, pillX]);

  const pillStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: pillX.value }],
  }));

  return (
    <View
      onLayout={(e) => setContainerWidth(e.nativeEvent.layout.width)}
      style={[
        styles.segTrack,
        { backgroundColor: palette.surfaceAlt, borderColor: palette.border },
      ]}
    >
      {segWidth > 0 ? (
        <Animated.View
          style={[
            styles.segPill,
            { width: segWidth, backgroundColor: palette.primary },
            pillStyle,
          ]}
        />
      ) : null}
      {tabs.map((tab) => {
        const active = tab.key === value;
        return (
          <TouchableOpacity
            key={tab.key}
            style={styles.segBtn}
            onPress={() => onChange(tab.key)}
            activeOpacity={0.85}
          >
            <Text
              style={[
                styles.segText,
                { color: active ? colors.white : palette.textSecondary },
              ]}
              numberOfLines={1}
            >
              {tab.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

/* 2. TOGGLE SQUASH */
export function SquashToggle({
  value,
  onValueChange,
}: {
  value: boolean;
  onValueChange: (next: boolean) => void;
}) {
  const palette = useThemeColors();
  const progress = useSharedValue(value ? 1 : 0);
  const squashX = useSharedValue(1);
  const squashY = useSharedValue(1);

  useEffect(() => {
    progress.value = withSpring(value ? 1 : 0, { damping: 16, stiffness: 240 });
    squashX.value = withSequence(
      withTiming(1.28, { duration: 90 }),
      withSpring(1, { damping: 12, stiffness: 260 })
    );
    squashY.value = withSequence(
      withTiming(0.8, { duration: 90 }),
      withSpring(1, { damping: 12, stiffness: 260 })
    );
  }, [value, progress, squashX, squashY]);

  const thumbStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: progress.value * 22 },
      { scaleX: squashX.value },
      { scaleY: squashY.value },
    ],
  }));

  return (
    <Pressable
      onPress={() => onValueChange(!value)}
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      style={[
        styles.toggleTrack,
        {
          backgroundColor: value ? palette.primary : palette.border,
        },
      ]}
    >
      <Animated.View style={[styles.toggleThumb, thumbStyle]} />
    </Pressable>
  );
}

/* 3. HOLD TO CONFIRM (for delete / revoke / discard) */
export function HoldToConfirmButton({
  label = "Hold to Delete",
  holdingLabel = "Deleting...",
  onConfirm,
  durationMs = 380,
  compact = false,
  icon,
  style,
}: {
  label?: string;
  holdingLabel?: string;
  onConfirm: () => void;
  durationMs?: number;
  compact?: boolean;
  icon?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const palette = useThemeColors();
  const [holding, setHolding] = useState(false);
  const fill = useSharedValue(0);
  const scale = useSharedValue(1);
  const triggeredRef = useRef(false);

  const startHold = () => {
    triggeredRef.current = false;
    setHolding(true);
    scale.value = withSpring(0.96, { damping: 16, stiffness: 280 });
    fill.value = withTiming(1, { duration: durationMs, easing: Easing.linear }, (finished) => {
      if (finished && !triggeredRef.current) {
        triggeredRef.current = true;
        runOnJS(setHolding)(false);
        runOnJS(onConfirm)();
      }
    });
  };

  const cancelHold = () => {
    setHolding(false);
    scale.value = withSpring(1, { damping: 14, stiffness: 240 });
    if (!triggeredRef.current) {
      fill.value = withTiming(0, { duration: 180 });
    } else {
      fill.value = 0;
    }
  };

  const fillStyle = useAnimatedStyle(() => ({
    width: `${fill.value * 100}%`,
  }));

  const wrapStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <Pressable onPressIn={startHold} onPressOut={cancelHold} onTouchCancel={cancelHold} hitSlop={8} unstable_pressDelay={0}>
      <Animated.View
        style={[
          compact ? styles.holdCompact : styles.holdBtn,
          {
            backgroundColor: palette.errorLight,
            borderColor: palette.error,
          },
          wrapStyle,
          style,
        ]}
      >
        <Animated.View
          style={[
            styles.holdFill,
            { backgroundColor: palette.error },
            fillStyle,
          ]}
        />
        <View style={styles.holdContent}>
          {icon}
          <Text
            style={[
              compact ? styles.holdCompactText : styles.holdText,
              { color: holding ? colors.white : palette.error },
            ]}
          >
            {holding ? holdingLabel : label}
          </Text>
        </View>
      </Animated.View>
    </Pressable>
  );
}

/* 4. MAGNETIC BUTTON */
export function MagneticButton({
  children,
  onPress,
  disabled,
  style,
}: {
  children: React.ReactNode;
  onPress: () => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const scale = useSharedValue(1);
  const [size, setSize] = useState({ w: 120, h: 48 });

  const handlePressIn = (e: GestureResponderEvent) => {
    if (disabled) return;
    const dx = ((e.nativeEvent.locationX - size.w / 2) / Math.max(size.w / 2, 1)) * 5;
    const dy = ((e.nativeEvent.locationY - size.h / 2) / Math.max(size.h / 2, 1)) * 3;
    tx.value = withSpring(Math.max(-6, Math.min(6, dx)), { damping: 14, stiffness: 260 });
    ty.value = withSpring(Math.max(-4, Math.min(4, dy)), { damping: 14, stiffness: 260 });
    scale.value = withSpring(0.96, { damping: 16, stiffness: 280 });
  };

  const handlePressOut = () => {
    tx.value = withSpring(0, { damping: 12, stiffness: 220 });
    ty.value = withSpring(0, { damping: 12, stiffness: 220 });
    scale.value = withSpring(1, { damping: 14, stiffness: 240 });
  };

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.value }, { translateY: ty.value }, { scale: scale.value }],
  }));

  const flat = (StyleSheet.flatten(style) || {}) as ViewStyle;
  const {
    flex,
    flexGrow,
    flexShrink,
    flexBasis,
    alignSelf,
    width,
    minWidth,
    maxWidth,
    margin,
    marginTop,
    marginBottom,
    marginLeft,
    marginRight,
    marginHorizontal,
    marginVertical,
    ...innerStyle
  } = flat;
  const outerStyle: ViewStyle = {
    ...(flex !== undefined ? { flex } : {}),
    ...(flexGrow !== undefined ? { flexGrow } : {}),
    ...(flexShrink !== undefined ? { flexShrink } : {}),
    ...(flexBasis !== undefined ? { flexBasis } : {}),
    ...(alignSelf !== undefined ? { alignSelf } : {}),
    ...(width !== undefined ? { width } : {}),
    ...(minWidth !== undefined ? { minWidth } : {}),
    ...(maxWidth !== undefined ? { maxWidth } : {}),
    ...(margin !== undefined ? { margin } : {}),
    ...(marginTop !== undefined ? { marginTop } : {}),
    ...(marginBottom !== undefined ? { marginBottom } : {}),
    ...(marginLeft !== undefined ? { marginLeft } : {}),
    ...(marginRight !== undefined ? { marginRight } : {}),
    ...(marginHorizontal !== undefined ? { marginHorizontal } : {}),
    ...(marginVertical !== undefined ? { marginVertical } : {}),
  };
  const fillWidth =
    flex !== undefined ||
    flexGrow !== undefined ||
    width !== undefined ||
    alignSelf === "stretch";

  return (
    <Pressable
      style={outerStyle}
      onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      onPress={onPress}
      disabled={disabled}
    >
      <Animated.View style={[innerStyle, fillWidth ? { width: "100%" } : null, animStyle]}>{children}</Animated.View>
    </Pressable>
  );
}

/* 5. SKELETON HANDOFF */
export function SkeletonHandoff({
  loading,
  skeleton,
  children,
}: {
  loading: boolean;
  skeleton: React.ReactNode;
  children: React.ReactNode;
}) {
  if (loading) {
    return (
      <Animated.View entering={FadeIn.duration(160)} exiting={FadeOut.duration(180)}>
        {skeleton}
      </Animated.View>
    );
  }
  return <Animated.View entering={FadeIn.duration(260)}>{children}</Animated.View>;
}

/* 6. BUTTON TO PROGRESS */
export function ButtonProgressFill({ active, color = "rgba(255,255,255,0.28)" }: { active: boolean; color?: string }) {
  const sweep = useSharedValue(0);

  useEffect(() => {
    if (active) {
      sweep.value = 0;
      sweep.value = withRepeat(
        withTiming(1, { duration: 950, easing: Easing.inOut(Easing.ease) }),
        -1,
        false
      );
    } else {
      sweep.value = withTiming(0, { duration: 150 });
    }
  }, [active, sweep]);

  const fillStyle = useAnimatedStyle(() => ({
    width: `${sweep.value * 100}%`,
  }));

  if (!active) return null;
  return (
    <Animated.View
      style={[
        StyleSheet.absoluteFill,
        { backgroundColor: color, borderRadius: radii.md },
        fillStyle,
      ]}
    />
  );
}

/* 7. LIQUID HEART */
export function LiquidHeart({
  liked,
  onToggle,
  size = 20,
}: {
  liked: boolean;
  onToggle: () => void;
  size?: number;
}) {
  const palette = useThemeColors();
  const scale = useSharedValue(1);
  const liquidLevel = useSharedValue(liked ? 1 : 0);
  const ringScale = useSharedValue(0.6);
  const ringOpacity = useSharedValue(0);

  useEffect(() => {
    liquidLevel.value = withTiming(liked ? 1 : 0, {
      duration: 380,
      easing: Easing.out(Easing.cubic),
    });
    if (liked) {
      scale.value = withSequence(
        withSpring(1.36, { damping: 10, stiffness: 320 }),
        withSpring(1, { damping: 14, stiffness: 260 })
      );
      ringScale.value = 0.7;
      ringOpacity.value = 0.8;
      ringScale.value = withTiming(1.8, { duration: 420, easing: Easing.out(Easing.quad) });
      ringOpacity.value = withTiming(0, { duration: 420 });
    } else {
      scale.value = withSpring(1, { damping: 14, stiffness: 240 });
    }
  }, [liked, liquidLevel, ringOpacity, ringScale, scale]);

  const heartStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const fillClipStyle = useAnimatedStyle(() => ({
    height: `${liquidLevel.value * 100}%`,
  }));

  const ringStyle = useAnimatedStyle(() => ({
    transform: [{ scale: ringScale.value }],
    opacity: ringOpacity.value,
  }));

  return (
    <TouchableOpacity onPress={onToggle} activeOpacity={0.8} style={styles.heartBtn} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
      <Animated.View
        style={[
          styles.heartRing,
          { borderColor: "#EF4444", width: size + 12, height: size + 12, borderRadius: (size + 12) / 2 },
          ringStyle,
        ]}
      />
      <Animated.View style={[{ width: size, height: size }, heartStyle]}>
        <Heart size={size} color={liked ? "#EF4444" : palette.textMuted} strokeWidth={2} />
        <Animated.View style={[styles.heartFillOverlay, fillClipStyle]}>
          <View style={{ position: "absolute", bottom: 0, left: 0, right: 0 }}>
            <Heart size={size} color="#EF4444" fill="#EF4444" strokeWidth={2} />
          </View>
        </Animated.View>
      </Animated.View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  track: { width: "100%", overflow: "hidden" },
  fill: { height: "100%" },
  tabBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 6,
    paddingTop: 6,
    borderTopWidth: 1,
    position: "relative",
  },
  tabPill: {
    position: "absolute",
    left: 8,
    top: 6,
    borderRadius: radii.md,
  },
  tabItem: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    zIndex: 1,
    paddingHorizontal: 4,
  },
  tabLabel: {
    fontSize: 10,
    fontWeight: "700",
  },
  segTrack: {
    flexDirection: "row",
    padding: 4,
    borderRadius: radii.md,
    borderWidth: 1,
    position: "relative",
  },
  segPill: {
    position: "absolute",
    top: 4,
    bottom: 4,
    left: 4,
    borderRadius: radii.sm,
  },
  segBtn: {
    flex: 1,
    paddingVertical: 9,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 1,
  },
  segText: {
    fontSize: 13,
    fontWeight: "700",
  },
  toggleTrack: {
    width: 50,
    height: 28,
    borderRadius: 14,
    padding: 3,
    justifyContent: "center",
  },
  toggleThumb: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: "#FFFFFF",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2,
    shadowRadius: 2,
    elevation: 2,
  },
  holdBtn: {
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: 12,
    paddingVertical: 8,
    overflow: "hidden",
    justifyContent: "center",
    alignItems: "center",
  },
  holdCompact: {
    borderWidth: 1,
    borderRadius: radii.sm,
    paddingHorizontal: 9,
    paddingVertical: 5,
    overflow: "hidden",
    justifyContent: "center",
    alignItems: "center",
  },
  holdFill: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
  },
  holdContent: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    zIndex: 1,
  },
  holdText: {
    fontSize: 12,
    fontWeight: "700",
  },
  holdCompactText: {
    fontSize: 11,
    fontWeight: "700",
  },
  heartBtn: {
    alignItems: "center",
    justifyContent: "center",
    padding: 4,
  },
  heartRing: {
    position: "absolute",
    borderWidth: 1.5,
  },
  heartFillOverlay: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    overflow: "hidden",
  },
});
