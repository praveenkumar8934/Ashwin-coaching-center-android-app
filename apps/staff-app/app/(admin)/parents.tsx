import React, { useState } from "react";
import { Alert, Modal, RefreshControl, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Plus, UserCheck, X } from "lucide-react-native";
import { formatPhoneDisplay } from "@coachingos/shared-utils";
import { api } from "@/services/api";
import { Badge, Card, EmptyState, ErrorState, PrimaryButton, SkeletonBox } from "@/components/ui/Primitives";
import { useThemeColors } from "@/hooks/useThemeColors";
import { colors, radii, spacing } from "@/theme/tokens";

export default function AdminParentsScreen() {
  const palette = useThemeColors();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);

  const { data: parents, isLoading, isError, error, refetch, isRefetching } = useQuery({ queryKey: ["admin-parents"], queryFn: api.listParents });
  const { data: students } = useQuery({ queryKey: ["students", ""], queryFn: () => api.listStudents() });

  const createMut = useMutation({
    mutationFn: () =>
      api.createParent({
        full_name: fullName.trim(),
        phone: phone.trim(),
        email: email.trim() || undefined,
        student_ids: selectedStudentIds,
      }),
    onSuccess: () => {
      setOpen(false);
      setFullName("");
      setPhone("");
      setEmail("");
      setSelectedStudentIds([]);
      void qc.invalidateQueries({ queryKey: ["admin-parents"] });
      Alert.alert("Parent Added", "Parent linked to selected child(ren).");
    },
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

  const toggleLoginMut = useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) => api.updateParent(id, { login_active: active }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["admin-parents"] }),
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={[styles.backBtn, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <ArrowLeft size={20} color={palette.primary} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: palette.textPrimary }]}>Parent Management</Text>
          <Text style={[styles.sub, { color: palette.textSecondary }]}>Link multiple children & control parent login</Text>
        </View>
        <TouchableOpacity style={[styles.addBtn, { backgroundColor: palette.primary }]} onPress={() => setOpen(true)}>
          <Plus size={16} color={colors.white} />
          <Text style={styles.addText}>Add</Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.scroll} refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { void refetch(); }} tintColor={palette.primary} />}>
        {isLoading ? <SkeletonBox height={100} /> : isError ? <ErrorState message={(error as Error).message} onRetry={refetch} /> : !parents || parents.length === 0 ? (
          <EmptyState title="No parents yet" subtitle="Tap + Add to create a parent and link students." />
        ) : (
          parents.map((p) => (
            <Card key={p.id} style={{ gap: 8 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <UserCheck size={18} color={palette.secondary} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.name, { color: palette.textPrimary }]}>{p.full_name}</Text>
                  <Text style={[styles.sub, { color: palette.textSecondary }]}>{formatPhoneDisplay(p.phone)}{p.email ? ` · ${p.email}` : ""}</Text>
                </View>
                <Badge label={p.login_status.toUpperCase()} tone={p.login_status === "active" ? "green" : "red"} />
              </View>
              <Text style={[styles.childList, { color: palette.textSecondary }]}>
                Children: {p.children.length > 0 ? p.children.map((c) => `${c.full_name} (${c.grade_name})`).join(", ") : "None linked"}
              </Text>
              <PrimaryButton
                title={p.login_status === "active" ? "Suspend Parent Login" : "Activate Parent Login"}
                variant="outline"
                onPress={() => toggleLoginMut.mutate({ id: p.id, active: p.login_status !== "active" })}
              />
            </Card>
          ))
        )}
      </ScrollView>

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={styles.backdrop}>
          <Card style={{ gap: 10, maxHeight: "86%" }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={[styles.modalTitle, { color: palette.textPrimary }]}>Add & Link Parent</Text>
              <TouchableOpacity onPress={() => setOpen(false)}><X size={20} color={palette.textMuted} /></TouchableOpacity>
            </View>
            <ScrollView contentContainerStyle={{ gap: 10 }}>
              <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="Parent full name" placeholderTextColor={palette.textMuted} value={fullName} onChangeText={setFullName} />
              <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="10-digit mobile" placeholderTextColor={palette.textMuted} keyboardType="phone-pad" maxLength={10} value={phone} onChangeText={(v) => setPhone(v.replace(/\D/g, ""))} />
              <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="Email (optional)" placeholderTextColor={palette.textMuted} autoCapitalize="none" value={email} onChangeText={setEmail} />
              <Text style={[styles.sub, { color: palette.textSecondary, fontWeight: "700" }]}>Link Children (multi-select)</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {(students ?? []).map((st) => {
                  const active = selectedStudentIds.includes(st.id);
                  return (
                    <TouchableOpacity
                      key={st.id}
                      onPress={() => setSelectedStudentIds((prev) => (prev.includes(st.id) ? prev.filter((x) => x !== st.id) : [...prev, st.id]))}
                      style={[styles.chip, { backgroundColor: palette.surfaceAlt, borderColor: palette.border }, active && { backgroundColor: palette.primary, borderColor: palette.primary }]}
                    >
                      <Text style={{ fontSize: 12, fontWeight: "700", color: active ? colors.white : palette.textPrimary }}>{st.full_name}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </ScrollView>
            <PrimaryButton title="Save & Link Parent" loading={createMut.isPending} onPress={() => createMut.mutate()} />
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
  name: { fontSize: 15, fontWeight: "800" },
  childList: { fontSize: 12 },
  backdrop: { flex: 1, backgroundColor: "rgba(15,23,42,0.55)", justifyContent: "center", padding: 20 },
  modalTitle: { fontSize: 18, fontWeight: "800" },
  input: { height: 46, borderWidth: 1.5, borderRadius: radii.md, paddingHorizontal: 12 },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: radii.full, borderWidth: 1 },
});
