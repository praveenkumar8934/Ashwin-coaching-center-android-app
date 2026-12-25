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
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { BookOpen, Clock, UserPlus, X } from "lucide-react-native";
import { api } from "@/services/api";
import { useAuthStore } from "@/store/authStore";
import { clearRefreshToken } from "@/services/storage/secure-store";
import { Badge, Card, PrimaryButton } from "@/components/ui/Primitives";
import { colors, radii, spacing } from "@/theme/tokens";

export function TeacherApprovalGate() {
  const user = useAuthStore((s) => s.user);
  const updateUser = useAuthStore((s) => s.updateUser);
  const clearSession = useAuthStore((s) => s.clearSession);
  const qc = useQueryClient();

  const status = user?.admission_status ?? "needs_profile";
  const [modalOpen, setModalOpen] = useState(false);
  const [fullName, setFullName] = useState(user?.full_name === "New Teacher" ? "" : (user?.full_name ?? ""));
  const [phone, setPhone] = useState(user?.phone && !user.phone.startsWith("pending-") ? user.phone.replace("+91", "") : "");
  const [designation, setDesignation] = useState("Senior Faculty");
  const [subjects, setSubjects] = useState("");
  const [qualification, setQualification] = useState("");
  const [experienceYears, setExperienceYears] = useState("");
  const [checking, setChecking] = useState(false);

  const submitMut = useMutation({
    mutationFn: () =>
      api.submitTeacherSelfProfile({
        full_name: fullName.trim(),
        phone: phone.trim(),
        designation: designation.trim(),
        subjects: subjects.trim(),
        qualification: qualification.trim() || undefined,
        experience_years: experienceYears.trim() || undefined,
      }),
    onSuccess: (res) => {
      setModalOpen(false);
      updateUser(res.user);
      Alert.alert(
        "Request Sent to Admin",
        "Your teacher profile has been submitted! Once Admin approves your request, your Teacher Portal will unlock."
      );
    },
    onError: (e) => Alert.alert("Could not submit profile", (e as Error).message),
  });

  const refreshApprovalStatus = async () => {
    setChecking(true);
    try {
      await api.refreshSession();
      const updated = useAuthStore.getState().user?.admission_status;
      if (updated === "approved") {
        void qc.invalidateQueries();
        Alert.alert("Teacher Access Approved!", "Your Teacher Portal is now unlocked.");
      } else {
        Alert.alert("Still Pending", "Admin has not approved your teacher request yet.");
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
    if (subjects.trim().length < 2) {
      Alert.alert("Subjects Required", "Please enter the subjects you teach (e.g. Physics, Maths).");
      return;
    }
    submitMut.mutate();
  };

  return (
    <SafeAreaView style={styles.root}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.hero}>
          <View style={styles.heroIcon}>
            <BookOpen size={32} color={colors.white} />
          </View>
          <Text style={styles.heroTitle}>Ashwin Coaching Center</Text>
          <Text style={styles.heroSub}>Teacher Faculty Onboarding</Text>
        </View>

        <Card style={styles.card}>
          {status === "pending_approval" ? (
            <>
              <Badge label="PENDING ADMIN PERMISSION" tone="amber" />
              <Text style={styles.cardTitle}>Waiting for Admin Approval</Text>
              <Text style={styles.cardBody}>
                Your teacher profile has been sent to the Admin. Once Admin accepts your request, your Teacher Portal will unlock automatically.
              </Text>
              <PrimaryButton
                title="Check Approval Status"
                onPress={() => { void refreshApprovalStatus(); }}
                loading={checking}
                style={{ marginTop: 16 }}
              />
              <View style={styles.hintRow}>
                <Clock size={14} color={colors.textMuted} />
                <Text style={styles.hintText}>Auto-unlocks in real time when Admin approves</Text>
              </View>
            </>
          ) : (
            <>
              <Badge label={status === "rejected" ? "RESUBMIT PROFILE" : "STEP 1 OF 2"} tone={status === "rejected" ? "red" : "blue"} />
              <Text style={styles.cardTitle}>
                {status === "rejected" ? "Update & Resubmit Teacher Profile" : "Create Your Teacher Profile"}
              </Text>
              <Text style={styles.cardBody}>
                Enter your name, subjects, qualification, and mobile number to request faculty access from Admin.
              </Text>
              <PrimaryButton
                title="Create Your Teacher Profile"
                onPress={() => setModalOpen(true)}
                style={{ marginTop: 16 }}
              />
            </>
          )}
        </Card>

        <TouchableOpacity onPress={() => { void handleLogout(); }} style={styles.logoutBtn}>
          <Text style={styles.logoutText}>Sign Out / Switch Account</Text>
        </TouchableOpacity>
      </ScrollView>

      <Modal visible={modalOpen} animationType="slide" transparent onRequestClose={() => setModalOpen(false)}>
        <View style={styles.backdrop}>
          <ScrollView contentContainerStyle={styles.sheetWrap}>
            <View style={styles.sheet}>
              <View style={styles.sheetHeader}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <UserPlus size={20} color={colors.primary} />
                  <Text style={styles.sheetTitle}>Create Teacher Profile</Text>
                </View>
                <TouchableOpacity onPress={() => setModalOpen(false)}>
                  <X size={20} color={colors.textMuted} />
                </TouchableOpacity>
              </View>

              <Text style={styles.label}>Full Name *</Text>
              <TextInput style={styles.input} value={fullName} onChangeText={setFullName} placeholder="e.g. Prof. Amit Sharma" />

              <Text style={styles.label}>Mobile Number (10 digits) *</Text>
              <TextInput
                style={styles.input}
                value={phone}
                onChangeText={(t) => setPhone(t.replace(/\D/g, ""))}
                keyboardType="phone-pad"
                maxLength={10}
                placeholder="98XXXXXXXX"
              />

              <Text style={styles.label}>Subjects You Teach *</Text>
              <TextInput style={styles.input} value={subjects} onChangeText={setSubjects} placeholder="e.g. Physics, Mathematics" />

              <Text style={styles.label}>Designation</Text>
              <TextInput style={styles.input} value={designation} onChangeText={setDesignation} placeholder="e.g. Senior Faculty" />

              <Text style={styles.label}>Qualification</Text>
              <TextInput style={styles.input} value={qualification} onChangeText={setQualification} placeholder="e.g. M.Sc. Physics, B.Ed." />

              <Text style={styles.label}>Experience (Years)</Text>
              <TextInput style={styles.input} value={experienceYears} onChangeText={setExperienceYears} placeholder="e.g. 5 years" />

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
  card: { padding: spacing.xl, gap: 6 },
  cardTitle: { fontSize: 19, fontWeight: "800", color: colors.textPrimary, marginTop: 6 },
  cardBody: { fontSize: 14, color: colors.textSecondary, lineHeight: 20 },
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
});
