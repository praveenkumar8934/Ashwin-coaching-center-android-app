import React, { useState } from "react";
import { Alert, KeyboardAvoidingView, Modal, Platform, RefreshControl, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ChevronRight, Phone, Plus, Trash2, X } from "lucide-react-native";
import type { TeacherItem } from "@coachingos/shared-types";
import { formatPhoneDisplay, getInitials } from "@coachingos/shared-utils";
import { api } from "@/services/api";
import { Badge, Card, EmptyState, ErrorState, PrimaryButton, SkeletonBox } from "@/components/ui/Primitives";
import { HoldToConfirmButton } from "@/components/ui/Motion";
import { colors, radii, spacing} from "@/theme/tokens";
import { useThemeColors } from "@/hooks/useThemeColors";

export default function TeachersScreen() {
  const palette = useThemeColors();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [designation, setDesignation] = useState("Faculty");
  const [selectedTeacher, setSelectedTeacher] = useState<TeacherItem | null>(null);
  const [editName, setEditName] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editDesig, setEditDesig] = useState("");
  const [editStatus, setEditStatus] = useState<"active" | "inactive">("active");
  const [editBatchIds, setEditBatchIds] = useState<string[]>([]);

  const { data: batches } = useQuery({ queryKey: ["batches"], queryFn: api.listBatches });
  const { data, isLoading, isError, error, refetch, isRefetching } = useQuery({ queryKey: ["teachers"], queryFn: api.listTeachers });
  const { data: ratings } = useQuery({ queryKey: ["admin-faculty-ratings"], queryFn: api.listFacultyRatings });

  const updateMut = useMutation({
    mutationFn: () =>
      api.updateTeacher(selectedTeacher!.id, {
        full_name: editName.trim(),
        phone: editPhone.trim(),
        designation: editDesig.trim(),
        status: editStatus,
        batch_ids: editBatchIds,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["teachers"] });
      void qc.invalidateQueries({ queryKey: ["batches"] });
      setSelectedTeacher(null);
      Alert.alert("Updated", "Teacher details and batch assignments saved.");
    },
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => api.deleteTeacher(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["teachers"] });
      void qc.invalidateQueries({ queryKey: ["dashboard", "admin"] });
      setSelectedTeacher(null);
      Alert.alert("Removed", "Teacher has been removed.");
    },
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

  const openManageTeacher = (t: TeacherItem) => {
    setSelectedTeacher(t);
    setEditName(t.full_name);
    setEditPhone(t.phone.replace(/^\+91/, ""));
    setEditDesig(t.designation);
    setEditStatus(t.status === "inactive" ? "inactive" : "active");
    setEditBatchIds(t.assigned_batch_ids ?? []);
  };

  const addMut = useMutation({
    mutationFn: api.createTeacher,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["teachers"] });
      void qc.invalidateQueries({ queryKey: ["dashboard", "admin"] });
      setOpen(false);
      setFullName("");
      setPhone("");
      setDesignation("Faculty");
    },
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { void refetch(); }} tintColor={palette.primary} />}
      >
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} style={[styles.backBtn, { backgroundColor: palette.surface, borderColor: palette.border }]}><ArrowLeft size={20} color={palette.primary} /></TouchableOpacity>
          <Text style={[styles.title, { color: palette.textPrimary }]}>Teachers & Faculty</Text>
          <TouchableOpacity onPress={() => setOpen(true)} style={[styles.addBtn, { backgroundColor: palette.primary }]}><Plus size={16} color={colors.white} /><Text style={styles.addText}>Add</Text></TouchableOpacity>
        </View>

        {isLoading ? <SkeletonBox height={100} /> : isError ? <ErrorState message={(error as Error).message} onRetry={refetch} /> : !data || data.length === 0 ? <EmptyState title="No teachers yet" subtitle="Add faculty members to assign batches." /> : (
          data.map((t) => (
            <TouchableOpacity key={t.id} activeOpacity={0.82} onPress={() => openManageTeacher(t)}>
              <Card style={styles.card}>
                <View style={[styles.avatar, { backgroundColor: palette.secondaryLight }]}><Text style={[styles.avatarText, { color: palette.secondary }]}>{getInitials(t.full_name)}</Text></View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.name, { color: palette.textPrimary }]}>{t.full_name}</Text>
                  <Text style={[styles.sub, { color: palette.textSecondary }]}>{t.employee_code} · {t.designation}</Text>
                  <Text style={[styles.sub, { color: palette.textSecondary }]}><Phone size={11} color={palette.textMuted} /> {formatPhoneDisplay(t.phone)}</Text>
                </View>
                <View style={{ alignItems: "flex-end", gap: 4 }}>
                  <Badge label={`${t.assigned_batches_count} batches`} tone="blue" />
                  <Badge label={t.status.toUpperCase()} tone={t.status === "active" ? "green" : "red"} />
                </View>
                <ChevronRight size={16} color={palette.textMuted} />
              </Card>
            </TouchableOpacity>
          ))
        )}

        {ratings && ratings.length > 0 ? (
          <>
            <Text style={[styles.title, { color: palette.textPrimary, fontSize: 16, marginTop: 8 }]}>Private Faculty Ratings (Students)</Text>
            {ratings.slice(0, 10).map((r) => (
              <Card key={r.id} style={{ gap: 4 }}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                  <Text style={[styles.name, { color: palette.textPrimary }]}>{r.teacher_name} · {r.subject_name}</Text>
                  <Badge label={`${r.rating} ★`} tone={r.rating >= 4 ? "green" : r.rating >= 3 ? "amber" : "red"} />
                </View>
                {r.feedback ? <Text style={[styles.sub, { color: palette.textSecondary }]}>{r.feedback}</Text> : null}
              </Card>
            ))}
          </>
        ) : null}
      </ScrollView>

      {/* Manage Teacher Modal */}
      <Modal visible={Boolean(selectedTeacher)} transparent animationType="slide" onRequestClose={() => setSelectedTeacher(null)}>
        <View style={styles.backdrop}>
          <Card style={{ gap: 10, maxHeight: "86%" }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={[styles.modalTitle, { color: palette.textPrimary }]}>Control Teacher</Text>
              <TouchableOpacity onPress={() => setSelectedTeacher(null)}><X size={20} color={palette.textMuted} /></TouchableOpacity>
            </View>
            <ScrollView contentContainerStyle={{ gap: 10 }}>
              <Text style={[styles.label, { color: palette.textSecondary }]}>Full Name</Text>
              <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} value={editName} onChangeText={setEditName} />
              <Text style={[styles.label, { color: palette.textSecondary }]}>Mobile Number</Text>
              <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} keyboardType="phone-pad" maxLength={10} value={editPhone} onChangeText={(v) => setEditPhone(v.replace(/\D/g, ""))} />
              <Text style={[styles.label, { color: palette.textSecondary }]}>Subject / Designation</Text>
              <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} value={editDesig} onChangeText={setEditDesig} />
              <Text style={[styles.label, { color: palette.textSecondary }]}>Status</Text>
              <View style={{ flexDirection: "row", gap: 8 }}>
                {(["active", "inactive"] as const).map((st) => (
                  <TouchableOpacity
                    key={st}
                    onPress={() => setEditStatus(st)}
                    style={[styles.chip, { backgroundColor: palette.surfaceAlt, borderColor: palette.border }, editStatus === st && { backgroundColor: st === "active" ? colors.success : colors.error, borderColor: st === "active" ? colors.success : colors.error }]}
                  >
                    <Text style={{ fontSize: 12, fontWeight: "700", color: editStatus === st ? colors.white : palette.textPrimary }}>{st.toUpperCase()}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Text style={[styles.label, { color: palette.textSecondary }]}>Assign Batches</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {(batches ?? []).map((b) => {
                  const active = editBatchIds.includes(b.id);
                  return (
                    <TouchableOpacity
                      key={b.id}
                      onPress={() => setEditBatchIds((prev) => (prev.includes(b.id) ? prev.filter((x) => x !== b.id) : [...prev, b.id]))}
                      style={[styles.chip, { backgroundColor: palette.surfaceAlt, borderColor: palette.border }, active && { backgroundColor: palette.primary, borderColor: palette.primary }]}
                    >
                      <Text style={{ fontSize: 12, fontWeight: "700", color: active ? colors.white : palette.textPrimary }}>{b.name}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </ScrollView>
            <PrimaryButton title="Save Teacher Control" loading={updateMut.isPending} onPress={() => updateMut.mutate()} />
            <View style={{ alignItems: "center", marginTop: 2 }}>
              <HoldToConfirmButton
                compact
                label="Hold to Remove Teacher"
                holdingLabel="Removing..."
                onConfirm={() => selectedTeacher && deleteMut.mutate(selectedTeacher.id)}
                icon={<Trash2 size={12} color={palette.error} />}
              />
            </View>
          </Card>
        </View>
      </Modal>

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={styles.backdrop}>
          <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: 20 }} keyboardShouldPersistTaps="handled">
            <Card style={{ gap: 12 }}>
              <Text style={[styles.modalTitle, { color: palette.textPrimary }]}>Add Teacher</Text>
              <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="Full name" placeholderTextColor={palette.textMuted} value={fullName} onChangeText={setFullName} />
              <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="10-digit mobile number" placeholderTextColor={palette.textMuted} keyboardType="phone-pad" maxLength={10} value={phone} onChangeText={(v) => setPhone(v.replace(/\D/g, ""))} />
              <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="Designation (e.g., Maths Faculty)" placeholderTextColor={palette.textMuted} value={designation} onChangeText={setDesignation} />
              <View style={{ flexDirection: "row", gap: 10 }}>
                <PrimaryButton title="Cancel" variant="outline" onPress={() => setOpen(false)} style={{ flex: 1 }} />
                <PrimaryButton
                  title="Save"
                  loading={addMut.isPending}
                  onPress={() => {
                    if (!fullName.trim() || phone.trim().length !== 10) {
                      Alert.alert("Invalid Details", "Enter teacher full name and a valid 10-digit mobile number.");
                      return;
                    }
                    addMut.mutate({ full_name: fullName.trim(), phone: phone.trim(), designation: designation.trim() });
                  }}
                  style={{ flex: 1 }}
                />
              </View>
            </Card>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  scroll: { padding: spacing.lg, gap: 12, paddingBottom: 32 },
  header: { flexDirection: "row", alignItems: "center", gap: 10 },
  backBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  title: { flex: 1, fontSize: 19, fontWeight: "800", color: colors.textPrimary },
  addBtn: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: colors.primary, paddingHorizontal: 12, paddingVertical: 8, borderRadius: radii.full },
  addText: { color: colors.white, fontSize: 12, fontWeight: "700" },
  card: { flexDirection: "row", alignItems: "center", gap: 12 },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.secondaryLight, alignItems: "center", justifyContent: "center" },
  avatarText: { fontSize: 14, fontWeight: "800", color: colors.secondary },
  name: { fontSize: 15, fontWeight: "800", color: colors.textPrimary },
  sub: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  backdrop: { flex: 1, backgroundColor: "rgba(15,23,42,0.55)", justifyContent: "center", padding: 20 },
  modalTitle: { fontSize: 18, fontWeight: "800", color: colors.textPrimary },
  label: { fontSize: 12, fontWeight: "700", color: colors.textSecondary },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: radii.full, borderWidth: 1 },
  input: { height: 46, borderWidth: 1.5, borderColor: colors.border, borderRadius: radii.md, paddingHorizontal: 12, color: colors.textPrimary },
});
