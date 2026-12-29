import React, { useState } from "react";
import { Alert, Modal, RefreshControl, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Clock, Plus, Trash2, X } from "lucide-react-native";
import { api } from "@/services/api";
import { Badge, Card, EmptyState, ErrorState, PrimaryButton, SkeletonBox } from "@/components/ui/Primitives";
import { HoldToConfirmButton } from "@/components/ui/Motion";
import { useThemeColors } from "@/hooks/useThemeColors";
import { colors, radii, spacing } from "@/theme/tokens";

const DAYS = [
  { val: 1, label: "Mon" },
  { val: 2, label: "Tue" },
  { val: 3, label: "Wed" },
  { val: 4, label: "Thu" },
  { val: 5, label: "Fri" },
  { val: 6, label: "Sat" },
  { val: 7, label: "Sun" },
];

export default function AdminTimetableScreen() {
  const palette = useThemeColors();
  const qc = useQueryClient();

  const [filterBatchId, setFilterBatchId] = useState<string>("");
  const [open, setOpen] = useState(false);
  const [batchId, setBatchId] = useState("");
  const [teacherId, setTeacherId] = useState<string>("");
  const [subject, setSubject] = useState("Physics");
  const [room, setRoom] = useState("Room 101");
  const [dayOfWeek, setDayOfWeek] = useState(1);
  const [startTime, setStartTime] = useState("16:00");
  const [endTime, setEndTime] = useState("17:30");
  const [subSlotId, setSubSlotId] = useState<string | null>(null);
  const [subTeacher, setSubTeacher] = useState("");
  const [subNote, setSubNote] = useState("");

  const subMut = useMutation({
    mutationFn: () => api.assignSubstitute(subSlotId!, { substitute_teacher_name: subTeacher.trim(), note: subNote.trim() }),
    onSuccess: (res) => {
      setSubSlotId(null);
      setSubTeacher("");
      setSubNote("");
      Alert.alert("Substitute Assigned", `Notified ${res.notified_count} student(s) & parent(s).`);
    },
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

  const { data: batches } = useQuery({ queryKey: ["batches"], queryFn: api.listBatches });
  const { data: teachers } = useQuery({ queryKey: ["teachers"], queryFn: api.listTeachers });
  const { data, isLoading, isError, error, refetch, isRefetching } = useQuery({
    queryKey: ["admin-timetable", filterBatchId],
    queryFn: () => api.listAdminTimetable(filterBatchId || undefined),
  });

  const addMut = useMutation({
    mutationFn: () =>
      api.createTimetableSlot({
        batch_id: batchId || (batches?.[0]?.id ?? ""),
        subject_name: subject.trim(),
        teacher_staff_id: teacherId || null,
        room_name: room.trim() || "Room 1",
        day_of_week: dayOfWeek,
        start_time: startTime.trim(),
        end_time: endTime.trim(),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["admin-timetable"] });
      setOpen(false);
    },
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

  const delMut = useMutation({
    mutationFn: (id: string) => api.deleteTimetableSlot(id),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["admin-timetable"] }),
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={[styles.backBtn, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <ArrowLeft size={20} color={palette.primary} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: palette.textPrimary }]}>Timetable & Schedule</Text>
          <Text style={[styles.sub, { color: palette.textSecondary }]}>Manage batch slots & teacher assignments</Text>
        </View>
        <TouchableOpacity
          style={[styles.addBtn, { backgroundColor: palette.primary }]}
          onPress={() => {
            if (batches?.[0] && !batchId) setBatchId(batches[0].id);
            setOpen(true);
          }}
        >
          <Plus size={16} color={colors.white} />
          <Text style={styles.addText}>Slot</Text>
        </TouchableOpacity>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ maxHeight: 44 }} contentContainerStyle={styles.filterRow}>
        <TouchableOpacity
          style={[styles.chip, { backgroundColor: palette.surface, borderColor: palette.border }, !filterBatchId && { backgroundColor: palette.primary, borderColor: palette.primary }]}
          onPress={() => setFilterBatchId("")}
        >
          <Text style={[styles.chipText, { color: !filterBatchId ? colors.white : palette.textPrimary }]}>All Batches</Text>
        </TouchableOpacity>
        {(batches ?? []).map((b) => (
          <TouchableOpacity
            key={b.id}
            style={[styles.chip, { backgroundColor: palette.surface, borderColor: palette.border }, filterBatchId === b.id && { backgroundColor: palette.primary, borderColor: palette.primary }]}
            onPress={() => setFilterBatchId(b.id)}
          >
            <Text style={[styles.chipText, { color: filterBatchId === b.id ? colors.white : palette.textPrimary }]}>{b.name}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { void refetch(); }} tintColor={palette.primary} />}
      >
        {isLoading ? (
          <SkeletonBox height={100} />
        ) : isError ? (
          <ErrorState message={(error as Error).message} onRetry={refetch} />
        ) : !data || data.length === 0 ? (
          <EmptyState title="No timetable slots" subtitle="Tap + Slot to schedule classes for any batch and teacher." />
        ) : (
          data.map((slot) => (
            <Card key={slot.id} style={{ gap: 8 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <Badge label={DAYS.find((d) => d.val === slot.day_of_week)?.label ?? "Day"} tone="navy" />
                <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                  <Clock size={12} color={palette.secondary} />
                  <Text style={[styles.timeText, { color: palette.secondary }]}>{slot.start_time} – {slot.end_time}</Text>
                </View>
              </View>
              <Text style={[styles.slotTitle, { color: palette.textPrimary }]}>{slot.subject_name} · {slot.batch_name}</Text>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <Text style={[styles.sub, { color: palette.textSecondary, flex: 1 }]}>Teacher: {slot.teacher_name} · {slot.room_name}</Text>
                <TouchableOpacity
                  onPress={() => setSubSlotId(slot.id)}
                  style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: radii.full, backgroundColor: palette.primaryLight }}
                >
                  <Text style={{ fontSize: 11, fontWeight: "700", color: palette.primary }}>Assign Sub</Text>
                </TouchableOpacity>
                <HoldToConfirmButton
                  compact
                  label="Hold Delete"
                  holdingLabel="Removing..."
                  onConfirm={() => delMut.mutate(slot.id)}
                  icon={<Trash2 size={11} color={palette.error} />}
                />
              </View>
            </Card>
          ))
        )}
      </ScrollView>

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={styles.backdrop}>
          <Card style={{ gap: 10, maxHeight: "88%" }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={[styles.modalTitle, { color: palette.textPrimary }]}>Add Timetable Slot</Text>
              <TouchableOpacity onPress={() => setOpen(false)}><X size={20} color={palette.textMuted} /></TouchableOpacity>
            </View>
            <ScrollView contentContainerStyle={{ gap: 10 }}>
              <Text style={[styles.label, { color: palette.textSecondary }]}>Batch</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {(batches ?? []).map((b) => (
                  <TouchableOpacity key={b.id} style={[styles.chip, { backgroundColor: palette.surfaceAlt, borderColor: palette.border }, (batchId || batches?.[0]?.id) === b.id && { backgroundColor: palette.primary, borderColor: palette.primary }]} onPress={() => setBatchId(b.id)}>
                    <Text style={[styles.chipText, { color: (batchId || batches?.[0]?.id) === b.id ? colors.white : palette.textPrimary }]}>{b.name}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              <Text style={[styles.label, { color: palette.textSecondary }]}>Teacher</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {(teachers ?? []).map((t) => (
                  <TouchableOpacity key={t.id} style={[styles.chip, { backgroundColor: palette.surfaceAlt, borderColor: palette.border }, teacherId === t.id && { backgroundColor: palette.primary, borderColor: palette.primary }]} onPress={() => setTeacherId(t.id)}>
                    <Text style={[styles.chipText, { color: teacherId === t.id ? colors.white : palette.textPrimary }]}>{t.full_name}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              <Text style={[styles.label, { color: palette.textSecondary }]}>Day</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                {DAYS.map((d) => (
                  <TouchableOpacity key={d.val} style={[styles.chip, { backgroundColor: palette.surfaceAlt, borderColor: palette.border }, dayOfWeek === d.val && { backgroundColor: palette.primary, borderColor: palette.primary }]} onPress={() => setDayOfWeek(d.val)}>
                    <Text style={[styles.chipText, { color: dayOfWeek === d.val ? colors.white : palette.textPrimary }]}>{d.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="Subject (e.g., Physics)" placeholderTextColor={palette.textMuted} value={subject} onChangeText={setSubject} />
              <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="Room (e.g., Room 101)" placeholderTextColor={palette.textMuted} value={room} onChangeText={setRoom} />
              <View style={{ flexDirection: "row", gap: 10 }}>
                <TextInput style={[styles.input, { flex: 1, borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="Start (16:00)" placeholderTextColor={palette.textMuted} value={startTime} onChangeText={setStartTime} />
                <TextInput style={[styles.input, { flex: 1, borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="End (17:30)" placeholderTextColor={palette.textMuted} value={endTime} onChangeText={setEndTime} />
              </View>
            </ScrollView>
            <PrimaryButton title="Create Slot" loading={addMut.isPending} onPress={() => addMut.mutate()} />
          </Card>
        </View>
      </Modal>
      <Modal visible={Boolean(subSlotId)} transparent animationType="slide" onRequestClose={() => setSubSlotId(null)}>
        <View style={styles.backdrop}>
          <Card style={{ gap: 10 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={[styles.modalTitle, { color: palette.textPrimary }]}>Assign Substitute Teacher</Text>
              <TouchableOpacity onPress={() => setSubSlotId(null)}><X size={20} color={palette.textMuted} /></TouchableOpacity>
            </View>
            <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="Substitute teacher name" placeholderTextColor={palette.textMuted} value={subTeacher} onChangeText={setSubTeacher} />
            <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="Optional note for batch" placeholderTextColor={palette.textMuted} value={subNote} onChangeText={setSubNote} />
            <PrimaryButton title="Notify Batch" loading={subMut.isPending} onPress={() => subMut.mutate()} />
          </Card>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: spacing.lg, paddingTop: spacing.lg, paddingBottom: 8 },
  backBtn: { width: 38, height: 38, borderRadius: 19, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 19, fontWeight: "800" },
  sub: { fontSize: 12, marginTop: 2 },
  addBtn: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 12, paddingVertical: 8, borderRadius: radii.full },
  addText: { color: colors.white, fontSize: 12, fontWeight: "700" },
  filterRow: { gap: 8, paddingHorizontal: spacing.lg, alignItems: "center" },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: radii.full, borderWidth: 1 },
  chipText: { fontSize: 12, fontWeight: "700" },
  scroll: { padding: spacing.lg, gap: 10, paddingBottom: 32 },
  timeText: { fontSize: 12, fontWeight: "800" },
  slotTitle: { fontSize: 15, fontWeight: "800" },
  backdrop: { flex: 1, backgroundColor: "rgba(15,23,42,0.55)", justifyContent: "center", padding: 20 },
  modalTitle: { fontSize: 18, fontWeight: "800" },
  label: { fontSize: 12, fontWeight: "700" },
  input: { height: 44, borderWidth: 1.5, borderRadius: radii.md, paddingHorizontal: 12 },
});
