import React, { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { Redirect } from "expo-router";
import { GraduationCap } from "lucide-react-native";
import { useAuthStore } from "@/store/authStore";
import { getDashboardRouteForRole } from "@/services/api";
import { hasSeenOnboarding } from "@/services/storage/secure-store";
import { colors } from "@/theme/tokens";

export default function IndexGate() {
  const isHydrated = useAuthStore((s) => s.isHydrated);
  const user = useAuthStore((s) => s.user);
  const [checkedOnboarding, setCheckedOnboarding] = useState(false);
  const [seenOnboarding, setSeenOnboarding] = useState(true);

  useEffect(() => {
    hasSeenOnboarding().then((done) => {
      setSeenOnboarding(done);
      setCheckedOnboarding(true);
    });
  }, []);

  if (!isHydrated || !checkedOnboarding) {
    return (
      <View style={styles.splash}>
        <View style={styles.logoWrap}>
          <GraduationCap size={44} color={colors.white} />
        </View>
        <Text style={styles.brand}>Ashwin Coaching Center</Text>
        <Text style={styles.sub}>Powered by CoachingOS</Text>
        <ActivityIndicator color={colors.accent} style={{ marginTop: 28 }} />
      </View>
    );
  }

  if (user) {
    return <Redirect href={getDashboardRouteForRole(user.role_code) as never} />;
  }

  if (!seenOnboarding) {
    return <Redirect href="/onboarding" />;
  }

  return <Redirect href="/(auth)/login" />;
}

const styles = StyleSheet.create({
  splash: {
    flex: 1,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  logoWrap: {
    width: 84,
    height: 84,
    borderRadius: 24,
    backgroundColor: "rgba(255,255,255,0.14)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 18,
  },
  brand: {
    fontSize: 22,
    fontWeight: "800",
    color: colors.white,
    letterSpacing: 0.2,
  },
  sub: {
    marginTop: 6,
    fontSize: 13,
    color: "rgba(255,255,255,0.75)",
  },
});
