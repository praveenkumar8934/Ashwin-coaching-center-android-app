import React, { useState } from "react";
import {
  Alert,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Clock, GraduationCap, RefreshCw, UserPlus, X } from "lucide-react-native";
import { api } from "@/services/api";
import { useAuthStore } from "@/store/authStore";
import { clearRefreshToken } from "@/services/storage/secure-store";
import { Badge, Card, PrimaryButton } from "@/components/ui/Primitives";
import { FadeInSlide, PulseDot } from "@/components/ui/Motion";
import { colors, radii, spacing } from "@/theme/tokens";

const GRADES = ["Class 8", "Class 9", "Class 10", "Class 11 Science", "Class 12 Science", "JEE / NEET"];

export function StudentAdmissionGate() {
  const user = useAuthStore((s) => s.user);
  const updateUser = useAuthStore((s) => s.updateUser);
  const clearSession = useAuthStore((s) => s.clearSession);
  const qc = useQueryClient();

  const status = user?.admission_status ?? "needs_profile";
  const [modalOpen, setModalOpen] = useState(false);
  const [fullName, setFullName] = useState(user?.full_name === "New Student" ? "" : (user?.full_name ?? ""));
  const [phone, setPhone] = useState(user?.phone && !user.phone.startsWith("pending-") ? user.phone.replace("+91", "") : "");
  const [targetGrade, setTargetGrade] = useState("Class 10");
  const [batchId, setBatchId] = useState<string | null>(null);
  const [parentName, setParentName] = useState("");
  const [parentPhone, setParentPhone] = useState("");
  const [schoolName, setSchoolName] = useState("");
  const [address, setAddress] = useState("");
  const [checking, setChecking] = useState(false);

  const { data: batches } = useQuery({
    queryKey: ["public-batches"],
    queryFn: api.getPublicBatches,
  });

  const submitMut = useMutation({
    mutationFn: () =>
      api.submitStudentSelfProfile({
        full_name: fullName.trim(),
        target_grade: targetGrade.trim(),
        phone: phone.trim(),
        preferred_batch_id: batchId,
        parent_name: parentName.trim() || undefined,
        parent_phone: parentPhone.trim() || undefined,
        school_name: schoolName.trim() || undefined,
        address: address.trim() || undefined,
      }),
    onSuccess: (res) => {
      setModalOpen(false);
      updateUser(res.user);
      Alert.alert(
        "Request Sent to Admin",
        "Your profile has been created! Please ask the Admin for permission. Once Admin accepts your request, your admission is successful and the Student App will unlock."
      );
    },
    onError: (e) => Alert.alert("Could not submit profile", (e as Error).message),
  });

  const refreshApprovalStatus = async () => {
    setChecking(true);
    try {
      await api.refreshSession();
      const updatedStatus = useAuthStore.getState().user?.admission_status;
      if (updatedStatus === "approved") {
        void qc.invalidateQueries();
        Alert.alert("Admission Approved!", "Welcome to Ashwin Coaching Center. Your Student App is now unlocked!");
      } else {
        Alert.alert("Still Pending", "Admin has not approved your admission request yet. Please check again shortly.");
      }
    } catch (e) {
      Alert.alert("Error", (e as Error).message);
    } finally {
      setChecking(false);
    }
  };

  const handleLogout = async () => {
    await clearRefreshToken();
    clearSession(false);
    router.replace("/(auth)/login" as never);
  };

  const submit = () => {
    if (fullName.trim().length < 2) {
      Alert.alert("Name Required", "Please enter your full name.");
      return;
    }
    if (!/^\d{10}$/.test(phone.replace(/\D/g, "").slice(-10))) {
      Alert.alert("Mobile Required", "Please enter a valid 10-digit mobile number.");
      return;
    }
    submitMut.mutate();
  };

  return (
    <SafeAreaView style={styles.root}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <FadeInSlide index={0}>
          <View style={styles.hero}>
            <View style={styles.heroIcon}>
              <GraduationCap size={34} color={colors.white} />
            </View>
            <Text style={styles.heroTitle}>Ashwin Coaching Center</Text>
            <Text style={styles.heroSub}>Student Admission Onboarding</Text>
          </View>
        </FadeInSlide>

        <FadeInSlide index={1}>
          <Card style={styles.card}>
              <>
                <View style={styles.statusRow}>
                  <PulseDot color={status === "rejected" ? colors.error : colors.accent} size={10} />
                  <Badge
                    label={status === "rejected" ? "REQUEST DECLINED" : "REQUEST SENT TO ADMIN"}
                    tone={status === "rejected" ? "red" : "amber"}
                  />
                </View>
                <Text style={styles.cardTitle}>
                  {status === "rejected" ? "Admission Request Declined" : "Request Has Been Sent to Admin"}
                </Text>
                <Text style={styles.cardBody}>
                  {status === "rejected"
                    ? "Your admission request was declined. Please contact Ashwin Coaching Center Admin or update your details."
                    : "Your student account and details have been sent to the Admin for permission. Without Admin approval, you cannot access the app. Once Admin accepts your request, your Student App will unlock automatically!"}
                </Text>
                <PrimaryButton
                  title="Check Approval Status"
                  onPress={() => { void refreshApprovalStatus(); }}
                  loading={checking}
                  style={{ marginTop: 16 }}
                />
                <PrimaryButton
                  title="Go Back"
                  variant="outline"
                  onPress={() => { void handleLogout(); }}
                  style={{ marginTop: 10 }}
                />
                <View style={styles.hintRow}>
                  <Clock size={14} color={colors.textMuted} />
                  <Text style={styles.hintText}>Auto-unlocks in real time when Admin accepts</Text>
                </View>
              </>
          </Card>
        </FadeInSlide>
      </ScrollView>

      <Modal visible={modalOpen} animationType="slide" transparent onRequestClose={() => setModalOpen(false)}>
        <View style={styles.backdrop}>
          <ScrollView contentContainerStyle={styles.sheetWrap}>
            <View style={styles.sheet}>
              <View style={styles.sheetHeader}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <UserPlus size={20} color={colors.primary} />
                  <Text style={styles.sheetTitle}>Create Student Profile</Text>
                </View>
                <TouchableOpacity onPress={() => setModalOpen(false)}>
                  <X size={20} color={colors.textMuted} />
                </TouchableOpacity>
              </View>

              <Text style={styles.label}>Full Name *</Text>
              <TextInput style={styles.input} value={fullName} onChangeText={setFullName} placeholder="e.g. Riya Verma" />

              <Text style={styles.label}>Mobile Number (10 digits) *</Text>
              <TextInput
                style={styles.input}
                value={phone}
                onChangeText={(t) => setPhone(t.replace(/\D/g, ""))}
                keyboardType="phone-pad"
                maxLength={10}
                placeholder="98XXXXXXXX"
              />

              <Text style={styles.label}>Class / Course *</Text>
              <View style={styles.chips}>
                {GRADES.map((g) => (
                  <TouchableOpacity
                    key={g}
                    style={[styles.chip, targetGrade === g && styles.chipActive]}
                    onPress={() => setTargetGrade(g)}
                  >
                    <Text style={[styles.chipText, targetGrade === g && styles.chipTextActive]}>{g}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              {batches && batches.length > 0 ? (
                <>
                  <Text style={styles.label}>Preferred Batch (Optional)</Text>
                  <View style={styles.chips}>
                    {batches.map((b) => (
                      <TouchableOpacity
                        key={b.id}
                        style={[styles.chip, batchId === b.id && styles.chipActive]}
                        onPress={() => setBatchId(batchId === b.id ? null : b.id)}
                      >
                        <Text style={[styles.chipText, batchId === b.id && styles.chipTextActive]}>
                          {b.name} ({b.grade_name})
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </>
              ) : null}

              <Text style={styles.label}>Parent / Guardian Name</Text>
              <TextInput style={styles.input} value={parentName} onChangeText={setParentName} placeholder="e.g. Suresh Verma" />

              <Text style={styles.label}>Parent Mobile Number</Text>
              <TextInput
                style={styles.input}
                value={parentPhone}
                onChangeText={(t) => setParentPhone(t.replace(/\D/g, ""))}
                keyboardType="phone-pad"
                maxLength={10}
                placeholder="Optional"
              />

              <Text style={styles.label}>School Name</Text>
              <TextInput style={styles.input} value={schoolName} onChangeText={setSchoolName} placeholder="Optional" />

              <Text style={styles.label}>Address</Text>
              <TextInput style={styles.input} value={address} onChangeText={setAddress} placeholder="Optional" />

              <PrimaryButton
                title="Submit & Ask Admin Permission"
                onPress={submit}
                loading={submitMut.isPending}
                style={{ marginTop: 18 }}
              />
            </View>
          </ScrollView>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  scroll: { flexGrow: 1, padding: spacing.lg, justifyContent: "center", gap: spacing.lg },
  hero: { alignItems: "center", gap: 8 },
  heroIcon: { width: 72, height: 72, borderRadius: 24, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
  heroTitle: { fontSize: 22, fontWeight: "800", color: colors.primary },
  heroSub: { fontSize: 13, color: colors.textSecondary },
  card: { padding: spacing.xl },
  statusRow: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 10 },
  cardTitle: { fontSize: 19, fontWeight: "800", color: colors.textPrimary },
  cardBody: { fontSize: 14, color: colors.textSecondary, lineHeight: 20, marginTop: 6 },
  hintRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, marginTop: 12 },
  hintText: { fontSize: 12, color: colors.textMuted },
  logoutBtn: { alignItems: "center", padding: 10 },
  logoutText: { fontSize: 13, fontWeight: "700", color: colors.secondary },
  backdrop: { flex: 1, backgroundColor: "rgba(15,23,42,0.5)" },
  sheetWrap: { flexGrow: 1, justifyContent: "flex-end" },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: radii.xl, borderTopRightRadius: radii.xl, padding: spacing.lg, paddingBottom: 36 },
  sheetHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 8 },
  sheetTitle: { fontSize: 18, fontWeight: "800", color: colors.primary },
  label: { fontSize: 12, fontWeight: "700", color: colors.textSecondary, marginTop: 12, marginBottom: 6 },
  input: { backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border, borderRadius: radii.md, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, color: colors.textPrimary },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: radii.full, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 12, fontWeight: "600", color: colors.textSecondary },
  chipTextActive: { color: colors.white },
});
