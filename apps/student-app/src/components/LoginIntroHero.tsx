import React, { useEffect } from "react";
import { Image, StyleSheet, Text, View, type ImageSourcePropType } from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { radii } from "@/theme/tokens";

const BRAND_TITLE = "Ashwin Coaching Center";

function FlyingLetter({ char, index }: { char: string; index: number }) {
  const dirX = index % 2 === 0 ? -1 : 1;
  const dirY = index % 3 === 0 ? -1 : 1;
  const startX = dirX * (38 + (index % 5) * 26);
  const startY = dirY * (42 + (index % 4) * 18);
  const startRot = dirX * (22 + (index % 3) * 14);

  const tx = useSharedValue(startX);
  const ty = useSharedValue(startY);
  const rot = useSharedValue(startRot);
  const scale = useSharedValue(0.25);
  const opacity = useSharedValue(0);

  useEffect(() => {
    const delay = 100 + index * 28;
    tx.value = withDelay(delay, withSpring(0, { damping: 13, stiffness: 185 }));
    ty.value = withDelay(delay, withSpring(0, { damping: 13, stiffness: 185 }));
    rot.value = withDelay(delay, withSpring(0, { damping: 14, stiffness: 190 }));
    scale.value = withDelay(delay, withSpring(1, { damping: 12, stiffness: 200 }));
    opacity.value = withDelay(delay, withTiming(1, { duration: 220 }));
  }, [index, opacity, rot, scale, tx, ty]);

  const style = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [
      { translateX: tx.value },
      { translateY: ty.value },
      { rotate: `${rot.value}deg` },
      { scale: scale.value },
    ],
  }));

  return (
    <Animated.Text style={[styles.brandLetter, style]}>
      {char === " " ? "\u00A0" : char}
    </Animated.Text>
  );
}

export function FlyingLogoHero({
  logoSource,
  portalLabel,
}: {
  logoSource: ImageSourcePropType;
  portalLabel: string;
}) {
  const logoScale = useSharedValue(0.15);
  const logoRot = useSharedValue(-24);
  const logoOpacity = useSharedValue(0);
  const pillScale = useSharedValue(0.5);
  const pillOpacity = useSharedValue(0);

  useEffect(() => {
    logoScale.value = withDelay(60, withSpring(1, { damping: 12, stiffness: 175 }));
    logoRot.value = withDelay(60, withSpring(0, { damping: 13, stiffness: 170 }));
    logoOpacity.value = withDelay(60, withTiming(1, { duration: 280 }));

    pillScale.value = withDelay(780, withSpring(1, { damping: 13, stiffness: 200 }));
    pillOpacity.value = withDelay(780, withTiming(1, { duration: 240 }));
  }, [logoOpacity, logoRot, logoScale, pillOpacity, pillScale]);

  const logoAnim = useAnimatedStyle(() => ({
    opacity: logoOpacity.value,
    transform: [{ scale: logoScale.value }, { rotate: `${logoRot.value}deg` }],
  }));

  const pillAnim = useAnimatedStyle(() => ({
    opacity: pillOpacity.value,
    transform: [{ scale: pillScale.value }],
  }));

  return (
    <View style={styles.hero}>
      <Animated.View style={[styles.logoOuterShadow, logoAnim]}>
        <View style={styles.logoShell}>
          <Image source={logoSource} style={styles.logo} resizeMode="contain" />
        </View>
      </Animated.View>

      <View style={styles.lettersRow}>
        {BRAND_TITLE.split("").map((ch, idx) => (
          <FlyingLetter key={`${idx}-${ch}`} char={ch} index={idx} />
        ))}
      </View>

      <Animated.View style={[styles.portalPill, pillAnim]}>
        <Text style={styles.portalPillText}>{portalLabel}</Text>
      </Animated.View>
    </View>
  );
}

export function EmergingLoginCard({ children }: { children: React.ReactNode }) {
  const ty = useSharedValue(-76);
  const sx = useSharedValue(0.55);
  const sy = useSharedValue(0.14);
  const opacity = useSharedValue(0);

  useEffect(() => {
    const delay = 880;
    ty.value = withDelay(delay, withSpring(0, { damping: 15, stiffness: 155 }));
    sx.value = withDelay(delay, withSpring(1, { damping: 15, stiffness: 165 }));
    sy.value = withDelay(delay, withSpring(1, { damping: 15, stiffness: 165 }));
    opacity.value = withDelay(delay, withTiming(1, { duration: 300 }));
  }, [opacity, sx, sy, ty]);

  const anim = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: ty.value }, { scaleX: sx.value }, { scaleY: sy.value }],
  }));

  return <Animated.View style={anim}>{children}</Animated.View>;
}

const styles = StyleSheet.create({
  hero: { alignItems: "center", marginBottom: 20, gap: 10 },
  logoOuterShadow: {
    borderRadius: 30,
    shadowColor: "#FFFFFF",
    shadowOffset: { width: -6, height: -6 },
    shadowOpacity: 0.9,
    shadowRadius: 12,
  },
  logoShell: {
    padding: 10,
    backgroundColor: "#E6ECF5",
    borderRadius: 30,
    borderTopWidth: 2,
    borderLeftWidth: 2,
    borderBottomWidth: 2,
    borderRightWidth: 2,
    borderTopColor: "#FFFFFF",
    borderLeftColor: "#FFFFFF",
    borderBottomColor: "#C1CCE0",
    borderRightColor: "#C7D2E4",
    shadowColor: "#94A3B8",
    shadowOffset: { width: 8, height: 8 },
    shadowOpacity: 0.45,
    shadowRadius: 14,
    elevation: 9,
  },
  logo: { width: 84, height: 84, borderRadius: 20 },
  lettersRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    paddingHorizontal: 8,
  },
  brandLetter: {
    fontSize: 22,
    fontWeight: "800",
    color: "#173B68",
    letterSpacing: 0.2,
  },
  portalPill: {
    backgroundColor: "#E6ECF5",
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: radii.full,
    borderTopWidth: 1.5,
    borderLeftWidth: 1.5,
    borderBottomWidth: 1.5,
    borderRightWidth: 1.5,
    borderTopColor: "#FFFFFF",
    borderLeftColor: "#FFFFFF",
    borderBottomColor: "#C1CCE0",
    borderRightColor: "#C7D2E4",
    shadowColor: "#94A3B8",
    shadowOffset: { width: 3, height: 3 },
    shadowOpacity: 0.35,
    shadowRadius: 6,
    elevation: 3,
  },
  portalPillText: { fontSize: 10, fontWeight: "800", color: "#2563EB", letterSpacing: 0.9 },
});
