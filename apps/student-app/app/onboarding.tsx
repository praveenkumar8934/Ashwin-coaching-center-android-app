import React, { useState } from "react";
import { Image, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { Award, BellRing, ShieldCheck } from "lucide-react-native";
import { PrimaryButton } from "@/components/ui/Primitives";
import { markOnboardingDone } from "@/services/storage/secure-store";
import { colors, radii, spacing } from "@/theme/tokens";

const SLIDES = [
  {
    useLogo: true,
    icon: ShieldCheck,
    title: "Learn • Practice • Excel",
    body: "Welcome to Ashwin Coaching Center's official Student & Parent app. Track attendance, classes, and results in one place.",
  },
  {
    useLogo: false,
    icon: ShieldCheck,
    title: "UPI Fees & Digital Receipts",
    body: "Pay tuition securely online via Razorpay UPI and download verified receipts anytime.",
  },
  {
    useLogo: false,
    icon: Award,
    title: "Timetable, Exams & Results",
    body: "Stay updated with your daily schedule, upcoming tests, published marks, and multi-child parent tracking.",
  },
  {
    useLogo: false,
    icon: BellRing,
    title: "Instant Alerts (EN & हिंदी)",
    body: "Receive instant notifications for absent alerts, fee reminders, exam results, and institute notices.",
  },
];

export default function OnboardingScreen() {
  const [idx, setIdx] = useState(0);
  const slide = SLIDES[idx];
  const Icon = slide.icon;

  const finish = async () => {
    await markOnboardingDone();
    router.replace("/(auth)/login");
  };

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.top}>
        <TouchableOpacity onPress={finish}>
          <Text style={styles.skip}>Skip</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.center}>
        {slide.useLogo ? (
          <Image source={require("../assets/images/logo.jpg")} style={styles.logo} resizeMode="contain" />
        ) : (
          <View style={styles.iconCircle}>
            <Icon size={48} color={colors.primary} />
          </View>
        )}
        <Text style={styles.title}>{slide.title}</Text>
        <Text style={styles.body}>{slide.body}</Text>

        <View style={styles.dots}>
          {SLIDES.map((_, i) => (
            <View key={i} style={[styles.dot, i === idx && styles.dotActive]} />
          ))}
        </View>
      </View>

      <View style={styles.footer}>
        <PrimaryButton
          title={idx === SLIDES.length - 1 ? "Get Started" : "Next"}
          onPress={() => (idx === SLIDES.length - 1 ? finish() : setIdx(idx + 1))}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.white, padding: spacing.xxl },
  top: { alignItems: "flex-end", paddingTop: 12 },
  skip: { fontSize: 14, fontWeight: "700", color: colors.textSecondary },
  center: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: spacing.lg },
  logo: { width: 190, height: 190, marginBottom: 22 },
  iconCircle: {
    width: 112,
    height: 112,
    borderRadius: 32,
    backgroundColor: colors.primaryLight,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 28,
  },
  title: { fontSize: 24, fontWeight: "800", color: colors.textPrimary, textAlign: "center", marginBottom: 12 },
  body: { fontSize: 15, lineHeight: 22, color: colors.textSecondary, textAlign: "center" },
  dots: { flexDirection: "row", gap: 8, marginTop: 32 },
  dot: { width: 8, height: 8, borderRadius: radii.full, backgroundColor: colors.border },
  dotActive: { width: 24, backgroundColor: colors.primary },
  footer: { paddingBottom: 16 },
});
