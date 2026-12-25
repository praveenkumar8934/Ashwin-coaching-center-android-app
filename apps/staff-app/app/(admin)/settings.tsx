import React, { useEffect, useState } from "react";
import { Alert, ScrollView, Share, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Settings } from "lucide-react-native";
import { api } from "@/services/api";
import { Card, PrimaryButton, SkeletonBox } from "@/components/ui/Primitives";
import { useThemeColors } from "@/hooks/useThemeColors";
import { colors, radii, spacing } from "@/theme/tokens";

export default function AdminInstituteSettingsScreen() {
  const palette = useThemeColors();
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["institute-settings"], queryFn: api.getInstituteSettings });

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [attMode, setAttMode] = useState<"session" | "daily">("session");

  useEffect(() => {
    if (!data) return;
    setName(data.name);
    setPhone(data.support_phone);
    setEmail(data.email ?? "");
    setAddress(data.address);
    setAttMode(data.attendance_mode);
  }, [data]);

  const saveMut = useMutation({
    mutationFn: () =>
      api.updateInstituteSettings({
        name: name.trim(),
        support_phone: phone.trim(),
        email: email.trim() || null,
        address: address.trim(),
        attendance_mode: attMode,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["institute-settings"] });
      Alert.alert("Saved", "Institute settings updated.");
    },
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

  const handleBackup = async () => {
    try {
      const [csv, summary] = await Promise.all([api.exportStudentsCsv(), api.getReportsSummary()]);
      await Share.share({
        title: "CoachingOS Backup",
        message: JSON.stringify({ exported_at: new Date().toISOString(), summary, students_csv: csv.csv }, null, 2),
      });
    } catch (e) {
      Alert.alert("Backup Error", (e as Error).message);
    }
  };

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} style={[styles.backBtn, { backgroundColor: palette.surface, borderColor: palette.border }]}>
            <ArrowLeft size={20} color={palette.primary} />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: palette.textPrimary }]}>Institute Settings</Text>
            <Text style={[styles.sub, { color: palette.textSecondary }]}>Branding, Contact, Attendance & Data Backup</Text>
          </View>
          <Settings size={20} color={palette.primary} />
        </View>

        {isLoading ? <SkeletonBox height={220} /> : (
          <Card style={{ gap: 10 }}>
            <Text style={[styles.label, { color: palette.textSecondary }]}>Institute Name</Text>
            <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} value={name} onChangeText={setName} />

            <Text style={[styles.label, { color: palette.textSecondary }]}>Support Phone</Text>
            <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} value={phone} onChangeText={setPhone} />

            <Text style={[styles.label, { color: palette.textSecondary }]}>Official Email</Text>
            <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} autoCapitalize="none" value={email} onChangeText={setEmail} />

            <Text style={[styles.label, { color: palette.textSecondary }]}>Address</Text>
            <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} value={address} onChangeText={setAddress} />

            <Text style={[styles.label, { color: palette.textSecondary }]}>Attendance Mode</Text>
            <View style={{ flexDirection: "row", gap: 8 }}>
              {(["session", "daily"] as const).map((m) => (
                <TouchableOpacity
                  key={m}
                  onPress={() => setAttMode(m)}
                  style={[styles.chip, { backgroundColor: palette.surfaceAlt, borderColor: palette.border }, attMode === m && { backgroundColor: palette.primary, borderColor: palette.primary }]}
                >
                  <Text style={{ fontSize: 12, fontWeight: "700", color: attMode === m ? colors.white : palette.textPrimary }}>{m.toUpperCase()}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <PrimaryButton title="Save Settings" loading={saveMut.isPending} onPress={() => saveMut.mutate()} style={{ marginTop: 6 }} />
          </Card>
        )}

        <Card style={{ gap: 10 }}>
          <Text style={[styles.secTitle, { color: palette.textPrimary }]}>Backup & Data Management</Text>
          <Text style={[styles.sub, { color: palette.textSecondary }]}>Export a snapshot of student records and institute metrics.</Text>
          <PrimaryButton title="Export Data Backup" variant="outline" onPress={handleBackup} />
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { padding: spacing.lg, gap: 14, paddingBottom: 32 },
  header: { flexDirection: "row", alignItems: "center", gap: 10 },
  backBtn: { width: 38, height: 38, borderRadius: 19, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 19, fontWeight: "800" },
  sub: { fontSize: 12, marginTop: 2 },
  label: { fontSize: 12, fontWeight: "700" },
  input: { height: 46, borderWidth: 1.5, borderRadius: radii.md, paddingHorizontal: 12 },
  chip: { flex: 1, alignItems: "center", paddingVertical: 9, borderRadius: radii.md, borderWidth: 1 },
  secTitle: { fontSize: 16, fontWeight: "800" },
});
