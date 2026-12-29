import React, { useState } from "react";
import { Alert, KeyboardAvoidingView, Modal, Platform, RefreshControl, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Plus, UserCheck } from "lucide-react-native";
import { formatPhoneDisplay } from "@coachingos/shared-utils";
import { api } from "@/services/api";
import { Badge, Card, EmptyState, ErrorState, PrimaryButton, SkeletonBox } from "@/components/ui/Primitives";
import { GlidingSegmentedTabs } from "@/components/ui/Motion";
import { useThemeColors } from "@/hooks/useThemeColors";
import { colors, radii, spacing } from "@/theme/tokens";

export default function EnquiriesScreen() {
  const qc = useQueryClient();
  const palette = useThemeColors();
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  const [section, setSection] = useState<"students" | "teachers">(tab === "teachers" ? "teachers" : "students");
  const [open, setOpen] = useState(false);
  const [studentName, setStudentName] = useState("");
  const [phone, setPhone] = useState("");
  const [targetGrade, setTargetGrade] = useState("Class 9");
  const [followId, setFollowId] = useState<string | null>(null);
  const [leadTag, setLeadTag] = useState<"hot" | "warm" | "cold">("warm");
  const [followDate, setFollowDate] = useState(new Date().toISOString().slice(0, 10));
  const [followNotes, setFollowNotes] = useState("");

  const followMut = useMutation({
    mutationFn: () => api.updateEnquiryFollowup(followId!, { lead_tag: leadTag, follow_up_date: followDate.trim() || null, follow_up_notes: followNotes.trim() }),
    onSuccess: () => {
      setFollowId(null);
      setFollowNotes("");
      void qc.invalidateQueries({ queryKey: ["enquiries"] });
      Alert.alert("Follow-Up Saved", "Lead tag & follow-up date updated.");
    },
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

  const { data, isLoading, isError, error, refetch, isRefetching } = useQuery({ queryKey: ["enquiries"], queryFn: () => api.listEnquiries() });
  const { data: teacherReqs, isLoading: trLoading, refetch: refetchTr } = useQuery({ queryKey: ["teacher-requests"], queryFn: () => api.listTeacherRequests() });

  const approveTrMut = useMutation({
    mutationFn: (id: string) => api.approveTeacherRequest(id),
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: ["teacher-requests"] });
      void qc.invalidateQueries({ queryKey: ["teachers"] });
      void qc.invalidateQueries({ queryKey: ["dashboard", "admin"] });
      Alert.alert("Teacher Approved!", `Assigned Employee Code ${res.employee_code}`);
    },
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

  const rejectTrMut = useMutation({
    mutationFn: (id: string) => api.rejectTeacherRequest(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["teacher-requests"] });
      Alert.alert("Updated", "Teacher request rejected.");
    },
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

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
      Alert.alert("Admission Approved!", `Student enrolled with ID ${res.admission_number}`);
    },
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

  const rejectMut = useMutation({
    mutationFn: (id: string) => api.rejectEnquiry(id, "Please contact the Ashwin Coaching office."),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["enquiries"] });
      Alert.alert("Updated", "Admission request marked as rejected.");
    },
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { void refetch(); void refetchTr(); }} tintColor={palette.primary} />}
      >
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} style={[styles.backBtn, { backgroundColor: palette.surface, borderColor: palette.border }]}><ArrowLeft size={20} color={palette.primary} /></TouchableOpacity>
          <Text style={[styles.title, { color: palette.textPrimary }]}>Admission & Staff Requests</Text>
          <TouchableOpacity onPress={() => setOpen(true)} style={[styles.addBtn, { backgroundColor: palette.primary }]}><Plus size={16} color={colors.white} /><Text style={styles.addText}>New</Text></TouchableOpacity>
        </View>

        <GlidingSegmentedTabs
          value={section}
          onChange={setSection}
          tabs={[
            {
              key: "students",
              label: `Student Requests (${(data ?? []).filter((x) => x.status === "pending_approval").length})`,
            },
            {
              key: "teachers",
              label: `Teacher Requests (${(teacherReqs ?? []).filter((x) => x.status === "pending_approval").length})`,
            },
          ]}
        />

        {section === "teachers" ? (
          trLoading ? <SkeletonBox height={100} /> : !teacherReqs || teacherReqs.length === 0 ? <EmptyState title="No teacher requests" subtitle="Teacher sign-up requests appear here for your permission." /> : (
            teacherReqs.map((tr) => (
              <Card key={tr.id} style={styles.card}>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 2 }}>
                    <Text style={styles.name}>{tr.full_name}</Text>
                    {tr.status === "pending_approval" ? <Badge label="TEACHER REQUEST" tone="amber" /> : null}
                  </View>
                  <Text style={styles.sub}>{tr.subjects} · {tr.designation}</Text>
                  <Text style={styles.sub}>{formatPhoneDisplay(tr.phone)}{tr.email ? ` · ${tr.email}` : ""}</Text>
                </View>
                {tr.status === "approved" ? (
                  <Badge label="Approved" tone="green" />
                ) : tr.status === "rejected" ? (
                  <Badge label="Rejected" tone="red" />
                ) : (
                  <View style={{ flexDirection: "row", gap: 6 }}>
                    <TouchableOpacity
                      style={[styles.convBtn, { backgroundColor: colors.error }]}
                      onPress={() => Alert.alert("Reject Teacher", `Reject ${tr.full_name}'s teacher request?`, [{ text: "Cancel", style: "cancel" }, { text: "Reject", style: "destructive", onPress: () => rejectTrMut.mutate(tr.id) }])}
                    >
                      <Text style={styles.convText}>Reject</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.convBtn, { backgroundColor: colors.success }]}
                      onPress={() => Alert.alert("Approve Teacher", `Grant ${tr.full_name} access to the Teacher Portal?`, [{ text: "Cancel", style: "cancel" }, { text: "Accept", onPress: () => approveTrMut.mutate(tr.id) }])}
                    >
                      <UserCheck size={14} color={colors.white} />
                      <Text style={styles.convText}>Accept</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </Card>
            ))
          )
        ) : isLoading ? <SkeletonBox height={100} /> : isError ? <ErrorState message={(error as Error).message} onRetry={refetch} /> : !data || data.length === 0 ? <EmptyState title="No enquiries" subtitle="Student admission requests and walk-in enquiries appear here." /> : (
          data.map((e) => (
            <Card key={e.id} style={styles.card}>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 2 }}>
                  <Text style={styles.name}>{e.student_name}</Text>
                  {e.status === "pending_approval" ? <Badge label="APP REQUEST" tone="amber" /> : null}
                </View>
                <Text style={styles.sub}>
                  {[e.target_grade, e.phone ? formatPhoneDisplay(e.phone) : null].filter(Boolean).join(" · ")}
                </Text>
                {e.parent_name ? <Text style={styles.sub}>Parent: {e.parent_name}</Text> : null}
              </View>
              {e.status === "converted" ? (
                <Badge label="Admitted" tone="green" />
              ) : e.status === "rejected" ? (
                <Badge label="Rejected" tone="red" />
              ) : (
                <View style={{ flexDirection: "row", gap: 6 }}>
                  {e.status === "pending_approval" ? (
                    <TouchableOpacity
                      style={[styles.convBtn, { backgroundColor: colors.error }]}
                      onPress={() => Alert.alert("Reject Request", `Reject ${e.student_name}'s admission request?`, [{ text: "Cancel", style: "cancel" }, { text: "Reject", style: "destructive", onPress: () => rejectMut.mutate(e.id) }])}
                    >
                      <Text style={styles.convText}>Reject</Text>
                    </TouchableOpacity>
                  ) : null}
                  <TouchableOpacity
                    style={[styles.convBtn, { backgroundColor: palette.surfaceAlt, borderWidth: 1, borderColor: palette.border }]}
                    onPress={() => setFollowId(e.id)}
                  >
                    <Text style={[styles.convText, { color: palette.primary }]}>Follow-Up</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.convBtn, e.status === "pending_approval" && { backgroundColor: colors.success }]}
                    onPress={() => Alert.alert(e.status === "pending_approval" ? "Accept & Admit" : "Convert Enquiry", `Admit ${e.student_name} into Ashwin Coaching Center?`, [{ text: "Cancel", style: "cancel" }, { text: "Accept", onPress: () => convertMut.mutate(e.id) }])}
                  >
                    <UserCheck size={14} color={colors.white} />
                    <Text style={styles.convText}>{e.status === "pending_approval" ? "Accept" : "Convert"}</Text>
                  </TouchableOpacity>
                </View>
              )}
            </Card>
          ))
        )}
      </ScrollView>

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={styles.backdrop}>
          <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: 20 }} keyboardShouldPersistTaps="handled">
            <Card style={{ gap: 12 }}>
              <Text style={[styles.modalTitle, { color: palette.textPrimary }]}>New Enquiry</Text>
              <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="Student name" placeholderTextColor={palette.textMuted} value={studentName} onChangeText={setStudentName} />
              <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="10-digit mobile number" placeholderTextColor={palette.textMuted} keyboardType="phone-pad" maxLength={10} value={phone} onChangeText={(v) => setPhone(v.replace(/\D/g, ""))} />
              <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="Target class/grade" placeholderTextColor={palette.textMuted} value={targetGrade} onChangeText={setTargetGrade} />
              <View style={{ flexDirection: "row", gap: 10 }}>
                <PrimaryButton title="Cancel" variant="outline" onPress={() => setOpen(false)} style={{ flex: 1 }} />
                <PrimaryButton
                  title="Save"
                  loading={addMut.isPending}
                  onPress={() => {
                    if (!studentName.trim() || phone.trim().length !== 10) {
                      Alert.alert("Invalid Details", "Enter student name and a valid 10-digit mobile number.");
                      return;
                    }
                    addMut.mutate({ student_name: studentName.trim(), phone: phone.trim(), target_grade: targetGrade.trim() });
                  }}
                  style={{ flex: 1 }}
                />
              </View>
            </Card>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
      <Modal visible={Boolean(followId)} transparent animationType="slide" onRequestClose={() => setFollowId(null)}>
        <View style={styles.backdrop}>
          <Card style={{ gap: 10 }}>
            <Text style={[styles.modalTitle, { color: palette.textPrimary }]}>Enquiry Follow-Up</Text>
            <View style={{ flexDirection: "row", gap: 8 }}>
              {(["hot", "warm", "cold"] as const).map((tg) => (
                <TouchableOpacity
                  key={tg}
                  onPress={() => setLeadTag(tg)}
                  style={{ flex: 1, paddingVertical: 8, borderRadius: radii.md, alignItems: "center", backgroundColor: leadTag === tg ? palette.primary : palette.surfaceAlt }}
                >
                  <Text style={{ fontSize: 12, fontWeight: "700", color: leadTag === tg ? colors.white : palette.textPrimary }}>{tg.toUpperCase()}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="Follow-up date (YYYY-MM-DD)" placeholderTextColor={palette.textMuted} value={followDate} onChangeText={setFollowDate} />
            <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="Call notes..." placeholderTextColor={palette.textMuted} value={followNotes} onChangeText={setFollowNotes} />
            <View style={{ flexDirection: "row", gap: 10 }}>
              <PrimaryButton title="Cancel" variant="outline" onPress={() => setFollowId(null)} style={{ flex: 1 }} />
              <PrimaryButton title="Save" loading={followMut.isPending} onPress={() => followMut.mutate()} style={{ flex: 1 }} />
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
  tabBtn: { flex: 1, paddingVertical: 9, borderRadius: radii.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: "center" },
  tabBtnActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  tabBtnText: { fontSize: 12, fontWeight: "700", color: colors.textSecondary },
  backdrop: { flex: 1, backgroundColor: "rgba(15,23,42,0.55)", justifyContent: "center", padding: 20 },
  modalTitle: { fontSize: 18, fontWeight: "800", color: colors.textPrimary },
  input: { height: 46, borderWidth: 1.5, borderColor: colors.border, borderRadius: radii.md, paddingHorizontal: 12, color: colors.textPrimary },
});
