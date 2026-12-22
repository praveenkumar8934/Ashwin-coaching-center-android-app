import React, { useState } from "react";
import { Alert, Modal, RefreshControl, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { router } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Phone, Plus } from "lucide-react-native";
import { formatPhoneDisplay, getInitials } from "@coachingos/shared-utils";
import { api } from "@/services/api";
import { Badge, Card, EmptyState, ErrorState, PrimaryButton, SkeletonBox } from "@/components/ui/Primitives";
import { colors, radii, spacing } from "@/theme/tokens";

export default function TeachersScreen() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [designation, setDesignation] = useState("Faculty");

  const { data, isLoading, isError, error, refetch, isRefetching } = useQuery({ queryKey: ["teachers"], queryFn: api.listTeachers });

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
    <SafeAreaView style={styles.root}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { void refetch(); }} tintColor={colors.primary} />}
      >
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}><ArrowLeft size={20} color={colors.primary} /></TouchableOpacity>
          <Text style={styles.title}>Teachers & Faculty</Text>
          <TouchableOpacity onPress={() => setOpen(true)} style={styles.addBtn}><Plus size={16} color={colors.white} /><Text style={styles.addText}>Add</Text></TouchableOpacity>
        </View>

        {isLoading ? <SkeletonBox height={100} /> : isError ? <ErrorState message={(error as Error).message} onRetry={refetch} /> : !data || data.length === 0 ? <EmptyState title="No teachers yet" subtitle="Add faculty members to assign batches." /> : (
          data.map((t) => (
            <Card key={t.id} style={styles.card}>
              <View style={styles.avatar}><Text style={styles.avatarText}>{getInitials(t.full_name)}</Text></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>{t.full_name}</Text>
                <Text style={styles.sub}>{t.employee_code} · {t.designation}</Text>
                <Text style={styles.sub}><Phone size={11} color={colors.textMuted} /> {formatPhoneDisplay(t.phone)}</Text>
              </View>
              <Badge label={`${t.assigned_batches_count} batches`} tone="blue" />
            </Card>
          ))
        )}
      </ScrollView>

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={styles.backdrop}>
          <Card style={{ gap: 12 }}>
            <Text style={styles.modalTitle}>Add Teacher</Text>
            <TextInput style={styles.input} placeholder="Full name" placeholderTextColor={colors.textMuted} value={fullName} onChangeText={setFullName} />
            <TextInput style={styles.input} placeholder="10-digit mobile number" placeholderTextColor={colors.textMuted} keyboardType="phone-pad" maxLength={10} value={phone} onChangeText={(v) => setPhone(v.replace(/\D/g, ""))} />
            <TextInput style={styles.input} placeholder="Designation (e.g., Maths Faculty)" placeholderTextColor={colors.textMuted} value={designation} onChangeText={setDesignation} />
            <View style={{ flexDirection: "row", gap: 10 }}>
              <PrimaryButton title="Cancel" variant="outline" onPress={() => setOpen(false)} style={{ flex: 1 }} />
              <PrimaryButton title="Save" loading={addMut.isPending} onPress={() => addMut.mutate({ full_name: fullName, phone, designation })} style={{ flex: 1 }} />
            </View>
          </Card>
        </View>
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
  input: { height: 46, borderWidth: 1.5, borderColor: colors.border, borderRadius: radii.md, paddingHorizontal: 12, color: colors.textPrimary },
});
