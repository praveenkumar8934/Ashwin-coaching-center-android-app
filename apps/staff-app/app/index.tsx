import React, { useEffect, useState } from "react";
import { ActivityIndicator, Image, StyleSheet, Text, View } from "react-native";
import { Redirect } from "expo-router";
import { useAuthStore } from "@/store/authStore";
import { ALLOWED_STAFF_APP_ROLES, getDashboardRouteForRole } from "@/services/api";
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
        <Image source={require("../assets/images/logo.jpg")} style={styles.logo} resizeMode="contain" />
        <Text style={styles.brand}>Ashwin Coaching Center</Text>
        <Text style={styles.sub}>Staff, Teacher & Management ERP</Text>
        <ActivityIndicator color={colors.primary} style={{ marginTop: 24 }} />
      </View>
    );
  }

  if (user && ALLOWED_STAFF_APP_ROLES.has(user.role_code)) {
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
    backgroundColor: colors.white,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  logo: {
    width: 170,
    height: 170,
    marginBottom: 14,
  },
  brand: {
    fontSize: 22,
    fontWeight: "800",
    color: colors.primary,
  },
  sub: {
    marginTop: 4,
    fontSize: 13,
    fontWeight: "600",
    color: colors.textSecondary,
  },
});
