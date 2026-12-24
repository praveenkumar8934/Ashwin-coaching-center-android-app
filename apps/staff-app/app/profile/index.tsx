import React from "react";
import { Alert, SafeAreaView, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { router } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Globe, LogOut, Smartphone, Trash2 } from "lucide-react-native";
import { formatPhoneDisplay, getInitials } from "@coachingos/shared-utils";
import { api } from "@/services/api";
import { checkForManualUpdate } from "@/services/updates";
import {
  clearPushToken,
  clearRefreshToken,
  getRefreshToken,
  getSavedPushToken,
  saveLocale,
} from "@/services/storage/secure-store";
import { clearOfflineCache } from "@/services/storage/sqlite";
import { useAuthStore } from "@/store/authStore";
import { useT } from "@/hooks/useT";
import { Badge, Card, PrimaryButton } from "@/components/ui/Primitives";
import { colors, radii, spacing } from "@/theme/tokens";

export default function ProfileScreen() {
  const t = useT();
  const qc = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const locale = useAuthStore((s) => s.locale);
  const setLocale = useAuthStore((s) => s.setLocale);
  const clearSession = useAuthStore((s) => s.clearSession);

  const { data: sessions } = useQuery({
    queryKey: ["sessions"],
    queryFn: api.listSessions,
  });

  const revokeMut = useMutation({
    mutationFn: api.revokeSession,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["sessions"] }),
  });

  const toggleLanguage = async () => {
    const next = locale === "en" ? "hi" : "en";
    setLocale(next);
    await saveLocale(next);
    try {
      await api.updateProfile({ preferred_language: next });
    } catch {
      // Keep local preference even if offline
    }
  };

  const handleLogout = async () => {
    Alert.alert("Sign Out", "Are you sure you want to sign out of this device?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Sign Out",
        style: "destructive",
        onPress: async () => {
          try {
            const rt = await getRefreshToken();
            const pt = await getSavedPushToken();
            await api.logout(rt, pt);
          } catch {
            // Always clear local state even if offline
          }
          await clearRefreshToken();
          await clearPushToken();
          await clearOfflineCache();
          qc.clear();
          clearSession(false);
          router.replace("/(auth)/login");
        },
      },
    ]);
  };

  if (!user) return null;

  return (
    <SafeAreaView style={styles.root}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Card style={styles.profileCard}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{getInitials(user.full_name)}</Text>
          </View>
          <Text style={styles.name}>{user.full_name}</Text>
          <Text style={styles.phone}>{formatPhoneDisplay(user.phone)}</Text>
          <View style={styles.badges}>
            <Badge label={user.role_name} tone="navy" />
            <Badge label={`Scope: ${user.data_scope}`} tone="blue" />
          </View>
        </Card>

        <Card>
          <TouchableOpacity style={styles.prefRow} onPress={toggleLanguage}>
            <Globe size={18} color={colors.primary} />
            <Text style={styles.prefLabel}>{t("language")}</Text>
            <Badge label={locale === "en" ? "English → हिंदी" : "हिंदी → English"} tone="amber" />
          </TouchableOpacity>
        </Card>

        <Text style={styles.sectionTitle}>{t("activeSessions")}</Text>
        <Card>
          {(sessions ?? []).map((s, idx) => (
            <View key={s.id} style={[styles.sessRow, idx > 0 && styles.sessBorder]}>
              <Smartphone size={18} color={colors.secondary} style={{ marginRight: 10 }} />
              <View style={{ flex: 1 }}>
                <Text style={styles.sessTitle}>{s.device_name}</Text>
                <Text style={styles.sessSub}>{s.client_type.toUpperCase()} · {s.is_current ? "Current device" : "Active"}</Text>
              </View>
              {!s.is_current ? (
                <TouchableOpacity onPress={() => revokeMut.mutate(s.id)}>
                  <Trash2 size={18} color={colors.error} />
                </TouchableOpacity>
              ) : (
                <Badge label="This phone" tone="green" />
              )}
            </View>
          ))}
        </Card>

        <PrimaryButton
          title="Check for App Updates"
          variant="outline"
          onPress={() => { void checkForManualUpdate(); }}
          style={{ marginTop: 4 }}
        />

        <PrimaryButton
          title={t("signOut")}
          variant="danger"
          onPress={handleLogout}
          style={{ marginTop: 8 }}
        />
        <View style={{ flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 6 }}>
          <LogOut size={12} color={colors.textMuted} />
          <Text style={styles.footer}>Ashwin Coaching Center · v1.0.0</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  scroll: { padding: spacing.lg, gap: spacing.md, paddingBottom: 32 },
  profileCard: { alignItems: "center", paddingVertical: 24 },
  avatar: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  avatarText: { fontSize: 22, fontWeight: "800", color: colors.white },
  name: { fontSize: 20, fontWeight: "800", color: colors.textPrimary },
  phone: { fontSize: 13, color: colors.textSecondary, marginTop: 4 },
  badges: { flexDirection: "row", gap: 8, marginTop: 12 },
  prefRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  prefLabel: { flex: 1, fontSize: 15, fontWeight: "700", color: colors.textPrimary },
  sectionTitle: { fontSize: 16, fontWeight: "800", color: colors.textPrimary, marginTop: 4 },
  sessRow: { flexDirection: "row", alignItems: "center", paddingVertical: 10 },
  sessBorder: { borderTopWidth: 1, borderTopColor: colors.border },
  sessTitle: { fontSize: 14, fontWeight: "700", color: colors.textPrimary },
  sessSub: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  footer: { fontSize: 12, color: colors.textMuted, textAlign: "center" },
});
