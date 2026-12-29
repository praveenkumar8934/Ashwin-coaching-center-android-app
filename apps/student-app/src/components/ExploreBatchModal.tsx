import React, { useEffect, useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, GraduationCap, Sparkles, X } from "lucide-react-native";
import { api } from "@/services/api";
import { useAuthStore } from "@/store/authStore";
import { useThemeColors } from "@/hooks/useThemeColors";
import { PrimaryButton } from "@/components/ui/Primitives";
import { colors, radii, spacing } from "@/theme/tokens";

const GRADES = [
  "Class 1",
  "Class 2",
  "Class 3",
  "Class 4",
  "Class 5",
  "Class 6",
  "Class 7",
  "Class 8",
  "Class 9",
  "Class 10",
  "Class 11 Science",
  "Class 12 Science",
];

export function useIsStudentExploreMode(): boolean {
  const user = useAuthStore((s) => s.user);
  return Boolean(
    user &&
      user.role_code === "student" &&
      user.admission_status &&
      user.admission_status !== "approved"
  );
}

export function ExploreBatchManager() {
  const isExploreMode = useIsStudentExploreMode();
  const user = useAuthStore((s) => s.user);
  const updateUser = useAuthStore((s) => s.updateUser);
  const justCreatedProfile = useAuthStore((s) => s.justCreatedProfile);
  const setJustCreatedProfile = useAuthStore((s) => s.setJustCreatedProfile);
  const formOpen = useAuthStore((s) => s.joinBatchModalOpen);
  const setFormOpen = useAuthStore((s) => s.setJoinBatchModalOpen);
  const preferredGrade = useAuthStore((s) => s.preferredGrade);
  const palette = useThemeColors();
  const qc = useQueryClient();

  const [promptOpen, setPromptOpen] = useState(false);
  const [acceptedOpen, setAcceptedOpen] = useState(false);
  const [fullName, setFullName] = useState(
    user?.full_name === "New Student" ? "" : (user?.full_name ?? "")
  );
  const [phone, setPhone] = useState(
    user?.phone && !user.phone.startsWith("pending-") ? user.phone.replace("+91", "") : ""
  );
  const [targetGrade, setTargetGrade] = useState(preferredGrade ?? "Class 10");
  const [batchId, setBatchId] = useState<string | null>(null);

  const { data: batches } = useQuery({
    queryKey: ["public-batches"],
    queryFn: api.getPublicBatches,
    enabled: isExploreMode,
  });

  useEffect(() => {
    if (!isExploreMode) {
      setPromptOpen(false);
      return;
    }
    if (justCreatedProfile || formOpen || acceptedOpen) return;

    const firstTimer = setTimeout(() => {
      setPromptOpen(true);
    }, 1200);
    const repeatTimer = setInterval(() => {
      setPromptOpen(true);
    }, 25000);

    return () => {
      clearTimeout(firstTimer);
      clearInterval(repeatTimer);
    };
  }, [isExploreMode, justCreatedProfile, formOpen, acceptedOpen]);

  const submitMut = useMutation({
    mutationFn: () =>
      api.submitStudentSelfProfile({
        full_name: fullName.trim(),
        target_grade: targetGrade.trim(),
        phone: phone.trim(),
        preferred_batch_id: batchId,
      }),
    onSuccess: (res) => {
      setFormOpen(false);
      setPromptOpen(false);
      updateUser(res.user);
      setAcceptedOpen(true);
    },
    onError: (e) => Alert.alert("Could not submit request", (e as Error).message),
  });

  const checkStatusMut = useMutation({
    mutationFn: async () => {
      await api.refreshSession();
      return useAuthStore.getState().user?.admission_status;
    },
    onSuccess: (status) => {
      if (status === "approved") {
        setPromptOpen(false);
        setFormOpen(false);
        void qc.invalidateQueries();
        Alert.alert(
          "Admission Approved!",
          "Welcome to Ashwin Coaching Center. Full features, AI Assistant & notifications are now unlocked!"
        );
      } else {
        Alert.alert("Pending Approval", "Admin has not approved your batch request yet.");
      }
    },
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

  if (!isExploreMode) return null;

  const isPendingApproval = user?.admission_status === "pending_approval";

  const handleSubmit = () => {
    if (fullName.trim().length < 2) {
      Alert.alert("Name Required", "Please enter your full name.");
      return;
    }
    if (!/^\d{10}$/.test(phone.replace(/\D/g, "").slice(-10))) {
      Alert.alert("Mobile Required", "Please enter a valid 10-digit mobile number.");
      return;
    }
    if (!targetGrade.trim()) {
      Alert.alert("Class Required", "Please select your class.");
      return;
    }
    submitMut.mutate();
  };

  return (
    <>
      {/* 1. Beautiful Profile Created Welcome Popup */}
      <Modal
        visible={justCreatedProfile}
        transparent
        animationType="fade"
        onRequestClose={() => setJustCreatedProfile(false)}
      >
        <View style={styles.backdrop}>
          <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
            <View style={[styles.iconCircle, { backgroundColor: palette.successLight }]}>
              <Sparkles size={30} color={colors.success} />
            </View>
            <Text style={[styles.title, { color: palette.textPrimary }]}>Profile Created!</Text>
            <Text style={[styles.body, { color: palette.textSecondary }]}>
              Welcome to Ashwin Coaching Center. You can explore the Student App right now. Join a batch to unlock AI Assistant and live notifications.
            </Text>
            <View style={{ flexDirection: "row", gap: 10, width: "100%", marginTop: 6 }}>
              <PrimaryButton
                title="Explore App"
                variant="outline"
                onPress={() => setJustCreatedProfile(false)}
                style={{ flex: 1 }}
              />
              <PrimaryButton
                title="Join a Batch"
                onPress={() => {
                  setJustCreatedProfile(false);
                  setFormOpen(true);
                }}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </View>
      </Modal>

      {/* 2. Recurring "Join a Batch" Popup */}
      <Modal
        visible={promptOpen && !justCreatedProfile && !formOpen && !acceptedOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setPromptOpen(false)}
      >
        <View style={styles.backdrop}>
          <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
            <TouchableOpacity
              style={styles.closeBtn}
              onPress={() => setPromptOpen(false)}
              hitSlop={8}
            >
              <X size={20} color={palette.textMuted} />
            </TouchableOpacity>
            <View style={[styles.iconCircle, { backgroundColor: palette.primaryLight }]}>
              <GraduationCap size={30} color={palette.primary} />
            </View>
            <Text style={[styles.title, { color: palette.textPrimary }]}>
              {isPendingApproval ? "Batch Request Sent" : "Join a Batch"}
            </Text>
            <Text style={[styles.body, { color: palette.textSecondary }]}>
              {isPendingApproval
                ? "Your batch request is awaiting Admin approval. AI Assistant & notifications will unlock once approved."
                : "Join a batch at Ashwin Coaching Center to unlock classes, AI Assistant, and live notifications."}
            </Text>
            <View style={{ flexDirection: "row", gap: 10, width: "100%", marginTop: 6 }}>
              <PrimaryButton
                title="Explore"
                variant="outline"
                onPress={() => setPromptOpen(false)}
                style={{ flex: 1 }}
              />
              {isPendingApproval ? (
                <PrimaryButton
                  title="Check Status"
                  loading={checkStatusMut.isPending}
                  onPress={() => checkStatusMut.mutate()}
                  style={{ flex: 1 }}
                />
              ) : (
                <PrimaryButton
                  title="Join"
                  onPress={() => {
                    setPromptOpen(false);
                    setFormOpen(true);
                  }}
                  style={{ flex: 1 }}
                />
              )}
            </View>
          </View>
        </View>
      </Modal>

      {/* 3. Join a Batch Form Modal */}
      <Modal
        visible={formOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setFormOpen(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={styles.backdrop}
        >
          <ScrollView
            contentContainerStyle={styles.formScroll}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View style={[styles.formCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
              <View style={styles.formHeader}>
                <Text style={[styles.formTitle, { color: palette.textPrimary }]}>Join a Batch</Text>
                <TouchableOpacity onPress={() => setFormOpen(false)} hitSlop={8}>
                  <X size={20} color={palette.textMuted} />
                </TouchableOpacity>
              </View>
              <Text style={[styles.formSub, { color: palette.textSecondary }]}>
                Enter your details to request batch admission from Admin.
              </Text>

              <Text style={[styles.label, { color: palette.textPrimary }]}>Full Name *</Text>
              <TextInput
                style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]}
                placeholder="Enter your full name"
                placeholderTextColor={palette.textMuted}
                value={fullName}
                onChangeText={setFullName}
              />

              <Text style={[styles.label, { color: palette.textPrimary }]}>Mobile Number *</Text>
              <TextInput
                style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]}
                placeholder="10-digit mobile number"
                placeholderTextColor={palette.textMuted}
                keyboardType="phone-pad"
                maxLength={10}
                value={phone}
                onChangeText={(v) => setPhone(v.replace(/\D/g, ""))}
              />

              <Text style={[styles.label, { color: palette.textPrimary }]}>Class *</Text>
              <View style={styles.chips}>
                {GRADES.map((g) => (
                  <TouchableOpacity
                    key={g}
                    style={[
                      styles.chip,
                      { borderColor: palette.border, backgroundColor: palette.surfaceAlt },
                      targetGrade === g && { backgroundColor: palette.primary, borderColor: palette.primary },
                    ]}
                    onPress={() => setTargetGrade(g)}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        { color: palette.textSecondary },
                        targetGrade === g && { color: colors.white },
                      ]}
                    >
                      {g}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              {batches && batches.length > 0 ? (
                <>
                  <Text style={[styles.label, { color: palette.textPrimary }]}>Select Batch *</Text>
                  <View style={styles.chips}>
                    {batches.map((b) => (
                      <TouchableOpacity
                        key={b.id}
                        style={[
                          styles.chip,
                          { borderColor: palette.border, backgroundColor: palette.surfaceAlt },
                          batchId === b.id && { backgroundColor: palette.primary, borderColor: palette.primary },
                        ]}
                        onPress={() => setBatchId(b.id)}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            { color: palette.textSecondary },
                            batchId === b.id && { color: colors.white },
                          ]}
                        >
                          {b.name} ({b.grade_name})
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </>
              ) : null}

              <View style={{ flexDirection: "row", gap: 10, marginTop: 14 }}>
                <PrimaryButton
                  title="Cancel"
                  variant="outline"
                  onPress={() => setFormOpen(false)}
                  style={{ flex: 1 }}
                />
                <PrimaryButton
                  title="Submit Request"
                  loading={submitMut.isPending}
                  onPress={handleSubmit}
                  style={{ flex: 1 }}
                />
              </View>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>

      {/* 4. Beautiful Confirmation Popup */}
      <Modal
        visible={acceptedOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setAcceptedOpen(false)}
      >
        <View style={styles.backdrop}>
          <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
            <View style={[styles.iconCircle, { backgroundColor: palette.successLight }]}>
              <CheckCircle2 size={32} color={colors.success} />
            </View>
            <Text style={[styles.title, { color: palette.textPrimary }]}>Request Accepted!</Text>
            <Text style={[styles.body, { color: palette.textSecondary }]}>
              Your request has been accepted and sent for approval to Admin. Once approved, AI Assistant and notifications will unlock automatically.
            </Text>
            <PrimaryButton
              title="Continue Exploring"
              onPress={() => setAcceptedOpen(false)}
              style={{ width: "100%", marginTop: 6 }}
            />
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.6)",
    justifyContent: "center",
    padding: 20,
  },
  card: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 24,
    alignItems: "center",
    gap: 12,
  },
  closeBtn: {
    position: "absolute",
    top: 14,
    right: 14,
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    fontSize: 20,
    fontWeight: "900",
    textAlign: "center",
  },
  body: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: "center",
  },
  formScroll: {
    flexGrow: 1,
    justifyContent: "center",
    paddingVertical: 16,
  },
  formCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 20,
    gap: 8,
  },
  formHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  formTitle: {
    fontSize: 19,
    fontWeight: "900",
  },
  formSub: {
    fontSize: 12.5,
    marginBottom: 4,
  },
  label: {
    fontSize: 12.5,
    fontWeight: "700",
    marginTop: 6,
  },
  input: {
    height: 46,
    borderWidth: 1.5,
    borderRadius: radii.md,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  chips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 7,
    marginTop: 2,
  },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: radii.full,
    borderWidth: 1,
  },
  chipText: {
    fontSize: 11.5,
    fontWeight: "700",
  },
});
