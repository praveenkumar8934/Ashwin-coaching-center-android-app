import React, { useState } from "react";
import { Alert, KeyboardAvoidingView, Modal, Platform, RefreshControl, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CalendarCheck, Edit3, Layers, Plus } from "lucide-react-native";
import { api } from "@/services/api";
import { Badge, Card, EmptyState, ErrorState, PrimaryButton, SkeletonBox } from "@/components/ui/Primitives";
import { colors, radii, spacing} from "@/theme/tokens";
import { useThemeColors } from "@/hooks/useThemeColors";

export default function BatchesScreen() {
  const palette = useThemeColors();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [gradeName, setGradeName] = useState("Class 11");

  const { data, isLoading, isError, error, refetch, isRefetching } = useQuery({ queryKey: ["batches"], queryFn: api.listBatches });

  const addMut = useMutation({
    mutationFn: api.createBatch,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["batches"] });
      setOpen(false);
      setName("");
      setCode("");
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
          <Text style={[styles.title, { color: palette.textPrimary }]}>Batches & Classes</Text>
          <TouchableOpacity onPress={() => setOpen(true)} style={[styles.addBtn, { backgroundColor: palette.primary }]}><Plus size={16} color={colors.white} /><Text style={styles.addText}>Add</Text></TouchableOpacity>
        </View>

        {isLoading ? <SkeletonBox height={100} /> : isError ? <ErrorState message={(error as Error).message} onRetry={refetch} /> : !data || data.length === 0 ? <EmptyState title="No batches yet" subtitle="Create your first tuition or JEE/NEET batch." /> : (
          data.map((b) => (
            <Card key={b.id} style={{ gap: 10 }}>
              <View style={styles.card}>
                <Layers size={20} color={palette.primary} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.name, { color: palette.textPrimary }]}>{b.name}</Text>
                  <Text style={[styles.sub, { color: palette.textSecondary }]}>{b.code} · {b.grade_name} · {b.primary_teacher_name}</Text>
                </View>
                <Badge label={`${b.student_count} students`} tone="green" />
              </View>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <TouchableOpacity
                  style={[styles.actBtn, { backgroundColor: palette.primaryLight }]}
                  onPress={() => router.push(`/(teacher)/attendance/${b.id}`)}
                >
                  <CalendarCheck size={14} color={palette.primary} />
                  <Text style={[styles.actText, { color: palette.primary }]}>Mark Attendance</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.actBtn, { backgroundColor: palette.secondaryLight }]}
                  onPress={() => router.push("/(admin)/timetable" as never)}
                >
                  <Edit3 size={14} color={palette.secondary} />
                  <Text style={[styles.actText, { color: palette.secondary }]}>Timetable</Text>
                </TouchableOpacity>
              </View>
            </Card>
          ))
        )}
      </ScrollView>

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={styles.backdrop}>
          <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: 20 }} keyboardShouldPersistTaps="handled">
            <Card style={{ gap: 12 }}>
              <Text style={[styles.modalTitle, { color: palette.textPrimary }]}>Create Batch</Text>
              <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="Batch name (e.g., Class 11 Science)" placeholderTextColor={palette.textMuted} value={name} onChangeText={setName} />
              <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="Code (e.g., 11-SCI-A)" placeholderTextColor={palette.textMuted} autoCapitalize="characters" value={code} onChangeText={setCode} />
              <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="Grade (e.g., Class 11)" placeholderTextColor={palette.textMuted} value={gradeName} onChangeText={setGradeName} />
              <View style={{ flexDirection: "row", gap: 10 }}>
                <PrimaryButton title="Cancel" variant="outline" onPress={() => setOpen(false)} style={{ flex: 1 }} />
                <PrimaryButton
                  title="Create"
                  loading={addMut.isPending}
                  onPress={() => {
                    if (!name.trim() || !code.trim() || !gradeName.trim()) {
                      Alert.alert("Missing Details", "Please enter batch name, code, and grade.");
                      return;
                    }
                    addMut.mutate({ name: name.trim(), code: code.trim(), grade_name: gradeName.trim(), batch_type: "school_tuition" });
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
  actBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 8, borderRadius: radii.md },
  actText: { fontSize: 12, fontWeight: "700" },
  name: { fontSize: 15, fontWeight: "800", color: colors.textPrimary },
  sub: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  backdrop: { flex: 1, backgroundColor: "rgba(15,23,42,0.55)", justifyContent: "center", padding: 20 },
  modalTitle: { fontSize: 18, fontWeight: "800", color: colors.textPrimary },
  input: { height: 46, borderWidth: 1.5, borderColor: colors.border, borderRadius: radii.md, paddingHorizontal: 12, color: colors.textPrimary },
});
