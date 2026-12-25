import React, { useState } from "react";
import { Alert, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react-native";
import { api } from "@/services/api";
import { Card, PrimaryButton } from "@/components/ui/Primitives";
import { colors, radii, spacing} from "@/theme/tokens";
import { useThemeColors } from "@/hooks/useThemeColors";

export default function NewStudentScreen() {
  const palette = useThemeColors();
  const qc = useQueryClient();
  const [fullName, setFullName] = useState("");
  const [gradeName, setGradeName] = useState("Class 10");
  const [batchId, setBatchId] = useState<string | null>(null);
  const [phone, setPhone] = useState("");
  const [guardianName, setGuardianName] = useState("");
  const [guardianPhone, setGuardianPhone] = useState("");

  const { data: batches } = useQuery({ queryKey: ["batches"], queryFn: api.listBatches });

  const createMut = useMutation({
    mutationFn: api.createStudent,
    onSuccess: (created) => {
      void qc.invalidateQueries({ queryKey: ["students"] });
      void qc.invalidateQueries({ queryKey: ["dashboard", "admin"] });
      void qc.invalidateQueries({ queryKey: ["batches"] });
      Alert.alert("Student Enrolled", `${created.full_name} (${created.admission_number}) added successfully.`, [
        { text: "View Profile", onPress: () => router.replace(`/(admin)/students/${created.id}`) },
      ]);
    },
    onError: (err) => Alert.alert("Error", (err as Error).message),
  });

  const handleSubmit = () => {
    if (fullName.trim().length < 2 || !gradeName.trim()) {
      Alert.alert("Validation", "Enter student full name and grade.");
      return;
    }
    createMut.mutate({
      full_name: fullName.trim(),
      grade_name: gradeName.trim(),
      batch_id: batchId,
      phone: phone.trim() || undefined,
      guardian_name: guardianName.trim() || undefined,
      guardian_phone: guardianPhone.trim() || undefined,
    });
  };

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} style={[styles.backBtn, { backgroundColor: palette.surface, borderColor: palette.border }]}>
            <ArrowLeft size={20} color={palette.primary} />
          </TouchableOpacity>
          <Text style={[styles.title, { color: palette.textPrimary }]}>New Student Admission</Text>
        </View>

        <Card style={{ gap: 14 }}>
          <View>
            <Text style={[styles.label, { color: palette.textSecondary }]}>Student Full Name *</Text>
            <TextInput style={[styles.input, { backgroundColor: palette.surfaceAlt, borderColor: palette.border, color: palette.textPrimary }]} value={fullName} onChangeText={setFullName} placeholder="e.g., Siddharth Kulkarni" placeholderTextColor={palette.textMuted} />
          </View>
          <View>
            <Text style={[styles.label, { color: palette.textSecondary }]}>Class / Grade *</Text>
            <TextInput style={[styles.input, { backgroundColor: palette.surfaceAlt, borderColor: palette.border, color: palette.textPrimary }]} value={gradeName} onChangeText={setGradeName} placeholder="Class 10 / JEE 12" placeholderTextColor={palette.textMuted} />
          </View>
          <View>
            <Text style={[styles.label, { color: palette.textSecondary }]}>Assign Batch</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingTop: 4 }}>
              {(batches ?? []).map((b) => {
                const selected = batchId === b.id;
                return (
                  <TouchableOpacity
                    key={b.id}
                    onPress={() => setBatchId(selected ? null : b.id)}
                    style={[styles.batchChip, { backgroundColor: palette.surfaceAlt, borderColor: palette.border }, selected && { backgroundColor: palette.primary, borderColor: palette.primary }]}
                  >
                    <Text style={[styles.batchChipText, { color: palette.textPrimary }, selected && { color: colors.white }]}>{b.name}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
          <View>
            <Text style={[styles.label, { color: palette.textSecondary }]}>Student Mobile (optional OTP login)</Text>
            <TextInput style={[styles.input, { backgroundColor: palette.surfaceAlt, borderColor: palette.border, color: palette.textPrimary }]} value={phone} onChangeText={(t) => setPhone(t.replace(/\D/g, ""))} keyboardType="phone-pad" maxLength={10} placeholder="10-digit number" placeholderTextColor={palette.textMuted} />
          </View>
          <View>
            <Text style={[styles.label, { color: palette.textSecondary }]}>Parent / Guardian Name (optional)</Text>
            <TextInput style={[styles.input, { backgroundColor: palette.surfaceAlt, borderColor: palette.border, color: palette.textPrimary }]} value={guardianName} onChangeText={setGuardianName} placeholder="Parent full name" placeholderTextColor={palette.textMuted} />
          </View>
          <View>
            <Text style={[styles.label, { color: palette.textSecondary }]}>Parent Mobile (optional OTP login)</Text>
            <TextInput style={[styles.input, { backgroundColor: palette.surfaceAlt, borderColor: palette.border, color: palette.textPrimary }]} value={guardianPhone} onChangeText={(t) => setGuardianPhone(t.replace(/\D/g, ""))} keyboardType="phone-pad" maxLength={10} placeholder="10-digit number" placeholderTextColor={palette.textMuted} />
          </View>

          <PrimaryButton title="Enroll Student" onPress={handleSubmit} loading={createMut.isPending} style={{ marginTop: 6 }} />
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  scroll: { padding: spacing.lg, gap: spacing.md, paddingBottom: 40 },
  header: { flexDirection: "row", alignItems: "center", gap: 10 },
  backBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 19, fontWeight: "800", color: colors.textPrimary },
  label: { fontSize: 12, fontWeight: "700", color: colors.textSecondary, marginBottom: 6 },
  input: { height: 48, borderWidth: 1.5, borderColor: colors.border, borderRadius: radii.md, paddingHorizontal: 14, backgroundColor: colors.surface, fontSize: 15, color: colors.textPrimary },
  batchChip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: radii.md, backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.border },
  batchChipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  batchChipText: { fontSize: 12, fontWeight: "700", color: colors.textPrimary },
});
