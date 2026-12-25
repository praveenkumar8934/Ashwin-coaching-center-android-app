import React, { useState } from "react";
import { Alert, Modal, RefreshControl, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Plus, ShieldCheck, X } from "lucide-react-native";
import { api } from "@/services/api";
import { Badge, Card, EmptyState, ErrorState, PrimaryButton, SkeletonBox } from "@/components/ui/Primitives";
import { useThemeColors } from "@/hooks/useThemeColors";
import { colors, radii, spacing } from "@/theme/tokens";

export default function AdminAccessControlScreen() {
  const palette = useThemeColors();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [roleCode, setRoleCode] = useState<"admin" | "teacher" | "accountant" | "receptionist">("admin");

  const { data, isLoading, isError, error, refetch, isRefetching } = useQuery({ queryKey: ["admin-users"], queryFn: api.listAdminUsers });

  const createMut = useMutation({
    mutationFn: () => api.createStaffOrAdminUser({ full_name: fullName.trim(), email: email.trim(), phone: phone.trim(), password, role_code: roleCode }),
    onSuccess: () => {
      setOpen(false);
      setFullName("");
      setEmail("");
      setPhone("");
      setPassword("");
      void qc.invalidateQueries({ queryKey: ["admin-users"] });
      Alert.alert("Account Created", "Staff / Admin account is now active.");
    },
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

  const statusMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: "active" | "suspended" }) => api.updateUserAccessStatus(id, status),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["admin-users"] }),
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={[styles.backBtn, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <ArrowLeft size={20} color={palette.primary} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: palette.textPrimary }]}>Admin & Access Control</Text>
          <Text style={[styles.sub, { color: palette.textSecondary }]}>Manage roles, accounts & audit trail</Text>
        </View>
        <TouchableOpacity style={[styles.addBtn, { backgroundColor: palette.primary }]} onPress={() => setOpen(true)}>
          <Plus size={16} color={colors.white} />
          <Text style={styles.addText}>Staff</Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.scroll} refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { void refetch(); }} tintColor={palette.primary} />}>
        <TouchableOpacity style={[styles.auditBanner, { backgroundColor: palette.primaryLight, borderColor: palette.secondary }]} onPress={() => router.push("/(admin)/audit-logs")}>
          <ShieldCheck size={16} color={palette.primary} />
          <Text style={{ fontSize: 12, fontWeight: "800", color: palette.primary }}>View Full Security & Audit Logs →</Text>
        </TouchableOpacity>

        {isLoading ? <SkeletonBox height={100} /> : isError ? <ErrorState message={(error as Error).message} onRetry={refetch} /> : !data || data.length === 0 ? (
          <EmptyState title="No users" subtitle="Accounts appear here." />
        ) : (
          data.map((u) => (
            <Card key={u.id} style={styles.row}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.name, { color: palette.textPrimary }]}>{u.full_name}</Text>
                <Text style={[styles.sub, { color: palette.textSecondary }]}>{u.email ?? u.phone} · {u.role_name}</Text>
              </View>
              <Badge label={u.status.toUpperCase()} tone={u.status === "active" ? "green" : "red"} />
              <TouchableOpacity
                style={[styles.toggleBtn, { borderColor: palette.border }]}
                onPress={() => statusMut.mutate({ id: u.id, status: u.status === "active" ? "suspended" : "active" })}
              >
                <Text style={{ fontSize: 11, fontWeight: "800", color: u.status === "active" ? palette.error : colors.success }}>
                  {u.status === "active" ? "Suspend" : "Activate"}
                </Text>
              </TouchableOpacity>
            </Card>
          ))
        )}
      </ScrollView>

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={styles.backdrop}>
          <Card style={{ gap: 10 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={[styles.modalTitle, { color: palette.textPrimary }]}>Create Staff / Admin Account</Text>
              <TouchableOpacity onPress={() => setOpen(false)}><X size={20} color={palette.textMuted} /></TouchableOpacity>
            </View>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {(["admin", "teacher", "accountant", "receptionist"] as const).map((r) => (
                <TouchableOpacity key={r} style={[styles.chip, { backgroundColor: palette.surfaceAlt, borderColor: palette.border }, roleCode === r && { backgroundColor: palette.primary, borderColor: palette.primary }]} onPress={() => setRoleCode(r)}>
                  <Text style={{ fontSize: 11, fontWeight: "700", color: roleCode === r ? colors.white : palette.textPrimary }}>{r.toUpperCase()}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="Full Name" placeholderTextColor={palette.textMuted} value={fullName} onChangeText={setFullName} />
            <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="Email" placeholderTextColor={palette.textMuted} autoCapitalize="none" value={email} onChangeText={setEmail} />
            <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="10-digit mobile" placeholderTextColor={palette.textMuted} keyboardType="phone-pad" maxLength={10} value={phone} onChangeText={(v) => setPhone(v.replace(/\D/g, ""))} />
            <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="Password (min 6 chars)" placeholderTextColor={palette.textMuted} secureTextEntry value={password} onChangeText={setPassword} />
            <PrimaryButton title="Create Account" loading={createMut.isPending} onPress={() => createMut.mutate()} />
          </Card>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: spacing.lg, paddingTop: spacing.lg, paddingBottom: 8 },
  backBtn: { width: 38, height: 38, borderRadius: 19, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 19, fontWeight: "800" },
  sub: { fontSize: 12, marginTop: 2 },
  addBtn: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 12, paddingVertical: 8, borderRadius: radii.full },
  addText: { color: colors.white, fontSize: 12, fontWeight: "700" },
  scroll: { padding: spacing.lg, gap: 10, paddingBottom: 32 },
  auditBanner: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, padding: 12, borderRadius: radii.md, borderWidth: 1 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  name: { fontSize: 14, fontWeight: "800" },
  toggleBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: radii.sm, borderWidth: 1 },
  backdrop: { flex: 1, backgroundColor: "rgba(15,23,42,0.55)", justifyContent: "center", padding: 20 },
  modalTitle: { fontSize: 18, fontWeight: "800" },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: radii.full, borderWidth: 1 },
  input: { height: 46, borderWidth: 1.5, borderRadius: radii.md, paddingHorizontal: 12 },
});
