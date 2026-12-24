import React, { useState } from "react";
import { Alert, Modal, RefreshControl, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { router } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Plus, UserCheck } from "lucide-react-native";
import { formatPhoneDisplay } from "@coachingos/shared-utils";
import { api } from "@/services/api";
import { Badge, Card, EmptyState, ErrorState, PrimaryButton, SkeletonBox } from "@/components/ui/Primitives";
import { colors, radii, spacing } from "@/theme/tokens";

export default function EnquiriesScreen() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [studentName, setStudentName] = useState("");
  const [phone, setPhone] = useState("");
  const [targetGrade, setTargetGrade] = useState("Class 9");

  const { data, isLoading, isError, error, refetch, isRefetching } = useQuery({ queryKey: ["enquiries"], queryFn: () => api.listEnquiries() });

  const addMut = useMutation({
    mutationFn: api.createEnquiry,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["enquiries"] });
      void qc.invalidateQueries({ queryKey: ["dashboard", "admin"] });
      setOpen(false);
      setStudentName("");
      setPhone("");
    },
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

  const convertMut = useMutation({
    mutationFn: (id: string) => api.convertEnquiry(id, null),
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: ["enquiries"] });
      void qc.invalidateQueries({ queryKey: ["students"] });
      void qc.invalidateQueries({ queryKey: ["dashboard", "admin"] });
      Alert.alert("Converted!", `Student enrolled with ID ${res.admission_number}`);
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
          <Text style={styles.title}>Admission Enquiries</Text>
          <TouchableOpacity onPress={() => setOpen(true)} style={styles.addBtn}><Plus size={16} color={colors.white} /><Text style={styles.addText}>New</Text></TouchableOpacity>
        </View>

        {isLoading ? <SkeletonBox height={100} /> : isError ? <ErrorState message={(error as Error).message} onRetry={refetch} /> : !data || data.length === 0 ? <EmptyState title="No enquiries" subtitle="Log walk-in or phone enquiries here." /> : (
          data.map((e) => (
            <Card key={e.id} style={styles.card}>
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>{e.student_name}</Text>
                <Text style={styles.sub}>{e.target_grade} · {formatPhoneDisplay(e.phone)}</Text>
              </View>
              {e.status === "converted" ? (
                <Badge label="Converted" tone="green" />
              ) : (
                <TouchableOpacity
                  style={styles.convBtn}
                  onPress={() => Alert.alert("Convert Enquiry", `Convert ${e.student_name} into an enrolled student?`, [{ text: "Cancel", style: "cancel" }, { text: "Convert", onPress: () => convertMut.mutate(e.id) }])}
                >
                  <UserCheck size={14} color={colors.white} />
                  <Text style={styles.convText}>Convert</Text>
                </TouchableOpacity>
              )}
            </Card>
          ))
        )}
      </ScrollView>

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={styles.backdrop}>
          <Card style={{ gap: 12 }}>
            <Text style={styles.modalTitle}>New Enquiry</Text>
            <TextInput style={styles.input} placeholder="Student name" placeholderTextColor={colors.textMuted} value={studentName} onChangeText={setStudentName} />
            <TextInput style={styles.input} placeholder="10-digit mobile number" placeholderTextColor={colors.textMuted} keyboardType="phone-pad" maxLength={10} value={phone} onChangeText={(v) => setPhone(v.replace(/\D/g, ""))} />
            <TextInput style={styles.input} placeholder="Target class/grade" placeholderTextColor={colors.textMuted} value={targetGrade} onChangeText={setTargetGrade} />
            <View style={{ flexDirection: "row", gap: 10 }}>
              <PrimaryButton title="Cancel" variant="outline" onPress={() => setOpen(false)} style={{ flex: 1 }} />
              <PrimaryButton title="Save" loading={addMut.isPending} onPress={() => addMut.mutate({ student_name: studentName, phone, target_grade: targetGrade })} style={{ flex: 1 }} />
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
  name: { fontSize: 15, fontWeight: "800", color: colors.textPrimary },
  sub: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  convBtn: { flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: colors.secondary, paddingHorizontal: 12, paddingVertical: 8, borderRadius: radii.full },
  convText: { color: colors.white, fontSize: 12, fontWeight: "700" },
  backdrop: { flex: 1, backgroundColor: "rgba(15,23,42,0.55)", justifyContent: "center", padding: 20 },
  modalTitle: { fontSize: 18, fontWeight: "800", color: colors.textPrimary },
  input: { height: 46, borderWidth: 1.5, borderColor: colors.border, borderRadius: radii.md, paddingHorizontal: 12, color: colors.textPrimary },
});
