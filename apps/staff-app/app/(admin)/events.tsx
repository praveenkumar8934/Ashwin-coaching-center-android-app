import React, { useState } from "react";
import { Alert, Modal, RefreshControl, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CalendarDays, Plus, Trash2, X } from "lucide-react-native";
import { api } from "@/services/api";
import { Badge, Card, EmptyState, ErrorState, PrimaryButton, SkeletonBox } from "@/components/ui/Primitives";
import { HoldToConfirmButton } from "@/components/ui/Motion";
import { useThemeColors } from "@/hooks/useThemeColors";
import { colors, radii, spacing } from "@/theme/tokens";

export default function AdminEventsScreen() {
  const palette = useThemeColors();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [eventType, setEventType] = useState<"holiday" | "exam" | "ptm" | "event" | "fee_due">("holiday");
  const [eventDate, setEventDate] = useState(new Date().toISOString().slice(0, 10));
  const [description, setDescription] = useState("");
  const [ptmOpen, setPtmOpen] = useState(false);
  const [ptmTitle, setPtmTitle] = useState("Parent-Teacher Meeting");
  const [ptmDate, setPtmDate] = useState(new Date().toISOString().slice(0, 10));
  const [ptmTime, setPtmTime] = useState("10:00 AM - 10:15 AM");
  const [ptmTeacher, setPtmTeacher] = useState("Ashwin Sir");

  const { data, isLoading, isError, error, refetch, isRefetching } = useQuery({ queryKey: ["admin-events"], queryFn: api.listEvents });
  const { data: ptmSlots } = useQuery({ queryKey: ["ptm-slots"], queryFn: api.listPtmSlots });

  const createPtmMut = useMutation({
    mutationFn: () => api.createPtmSlot({ title: ptmTitle.trim(), ptm_date: ptmDate.trim(), time_slot: ptmTime.trim(), teacher_name: ptmTeacher.trim() }),
    onSuccess: () => {
      setPtmOpen(false);
      void qc.invalidateQueries({ queryKey: ["ptm-slots"] });
      Alert.alert("PTM Slot Added", "Parents can now book this slot.");
    },
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

  const addMut = useMutation({
    mutationFn: () => api.createEvent({ title: title.trim(), event_type: eventType, event_date: eventDate.trim(), description: description.trim() }),
    onSuccess: () => {
      setOpen(false);
      setTitle("");
      setDescription("");
      void qc.invalidateQueries({ queryKey: ["admin-events"] });
    },
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

  const delMut = useMutation({
    mutationFn: api.deleteEvent,
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["admin-events"] }),
  });

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={[styles.backBtn, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <ArrowLeft size={20} color={palette.primary} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: palette.textPrimary }]}>Calendar & Events</Text>
          <Text style={[styles.sub, { color: palette.textSecondary }]}>Holidays, PTMs, Exams & Fee Due Dates</Text>
        </View>
        <TouchableOpacity style={[styles.addBtn, { backgroundColor: palette.secondary }]} onPress={() => setPtmOpen(true)}>
          <Plus size={16} color={colors.white} />
          <Text style={styles.addText}>PTM</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.addBtn, { backgroundColor: palette.primary }]} onPress={() => setOpen(true)}>
          <Plus size={16} color={colors.white} />
          <Text style={styles.addText}>Event</Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.scroll} refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { void refetch(); }} tintColor={palette.primary} />}>
        {isLoading ? <SkeletonBox height={100} /> : isError ? <ErrorState message={(error as Error).message} onRetry={refetch} /> : !data || data.length === 0 ? (
          <EmptyState title="No calendar events" subtitle="Add holidays, PTMs, or institute functions." />
        ) : (
          data.map((ev) => (
            <Card key={ev.id} style={{ gap: 6 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <Badge label={ev.event_type.replace("_", " ").toUpperCase()} tone={ev.event_type === "holiday" ? "red" : ev.event_type === "ptm" ? "amber" : "blue"} />
                <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                  <CalendarDays size={13} color={palette.secondary} />
                  <Text style={[styles.date, { color: palette.secondary }]}>{ev.event_date}</Text>
                </View>
              </View>
              <Text style={[styles.name, { color: palette.textPrimary }]}>{ev.title}</Text>
              {ev.description ? <Text style={[styles.sub, { color: palette.textSecondary }]}>{ev.description}</Text> : null}
              <View style={{ alignItems: "flex-end" }}>
                <HoldToConfirmButton compact label="Hold Delete" holdingLabel="Deleting..." onConfirm={() => delMut.mutate(ev.id)} icon={<Trash2 size={11} color={palette.error} />} />
              </View>
            </Card>
          ))
        )}

        {ptmSlots && ptmSlots.length > 0 ? (
          <>
            <Text style={[styles.title, { color: palette.textPrimary, fontSize: 16, marginTop: 8 }]}>PTM Meeting Slots</Text>
            {ptmSlots.map((slot) => (
              <Card key={slot.id} style={{ gap: 4 }}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                  <Text style={[styles.name, { color: palette.textPrimary }]}>{slot.title}</Text>
                  <Badge label={slot.status.toUpperCase()} tone={slot.status === "booked" ? "green" : "amber"} />
                </View>
                <Text style={[styles.sub, { color: palette.textSecondary }]}>{slot.ptm_date} · {slot.time_slot} · {slot.teacher_name}</Text>
              </Card>
            ))}
          </>
        ) : null}
      </ScrollView>

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={styles.backdrop}>
          <Card style={{ gap: 10 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={[styles.modalTitle, { color: palette.textPrimary }]}>Add Calendar Event</Text>
              <TouchableOpacity onPress={() => setOpen(false)}><X size={20} color={palette.textMuted} /></TouchableOpacity>
            </View>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {(["holiday", "exam", "ptm", "event", "fee_due"] as const).map((t) => (
                <TouchableOpacity key={t} style={[styles.chip, { backgroundColor: palette.surfaceAlt, borderColor: palette.border }, eventType === t && { backgroundColor: palette.primary, borderColor: palette.primary }]} onPress={() => setEventType(t)}>
                  <Text style={{ fontSize: 11, fontWeight: "700", color: eventType === t ? colors.white : palette.textPrimary }}>{t.replace("_", " ").toUpperCase()}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="Event title" placeholderTextColor={palette.textMuted} value={title} onChangeText={setTitle} />
            <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="Date (YYYY-MM-DD)" placeholderTextColor={palette.textMuted} value={eventDate} onChangeText={setEventDate} />
            <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="Description" placeholderTextColor={palette.textMuted} value={description} onChangeText={setDescription} />
            <PrimaryButton title="Save Event" loading={addMut.isPending} onPress={() => addMut.mutate()} />
          </Card>
        </View>
      </Modal>
      <Modal visible={ptmOpen} transparent animationType="slide" onRequestClose={() => setPtmOpen(false)}>
        <View style={styles.backdrop}>
          <Card style={{ gap: 10 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={[styles.modalTitle, { color: palette.textPrimary }]}>Create PTM Slot</Text>
              <TouchableOpacity onPress={() => setPtmOpen(false)}><X size={20} color={palette.textMuted} /></TouchableOpacity>
            </View>
            <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="PTM Title" placeholderTextColor={palette.textMuted} value={ptmTitle} onChangeText={setPtmTitle} />
            <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="Date (YYYY-MM-DD)" placeholderTextColor={palette.textMuted} value={ptmDate} onChangeText={setPtmDate} />
            <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="Time Slot (e.g., 10:00 AM - 10:15 AM)" placeholderTextColor={palette.textMuted} value={ptmTime} onChangeText={setPtmTime} />
            <TextInput style={[styles.input, { borderColor: palette.border, color: palette.textPrimary, backgroundColor: palette.surfaceAlt }]} placeholder="Faculty Name" placeholderTextColor={palette.textMuted} value={ptmTeacher} onChangeText={setPtmTeacher} />
            <PrimaryButton title="Publish PTM Slot" loading={createPtmMut.isPending} onPress={() => createPtmMut.mutate()} />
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
  scroll: { padding: spacing.lg, gap: 10, paddingBottom: 32 },
  date: { fontSize: 12, fontWeight: "800" },
  name: { fontSize: 15, fontWeight: "800" },
  backdrop: { flex: 1, backgroundColor: "rgba(15,23,42,0.55)", justifyContent: "center", padding: 20 },
  modalTitle: { fontSize: 18, fontWeight: "800" },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: radii.full, borderWidth: 1 },
  input: { height: 46, borderWidth: 1.5, borderRadius: radii.md, paddingHorizontal: 12 },
});
