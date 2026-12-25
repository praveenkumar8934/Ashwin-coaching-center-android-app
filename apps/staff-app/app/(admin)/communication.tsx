import React, { useState } from "react";
import { Linking, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, MessageCircle, PhoneCall } from "lucide-react-native";
import { formatDateIST, formatPhoneDisplay } from "@coachingos/shared-utils";
import { api } from "@/services/api";
import { Badge, Card, EmptyState, SkeletonBox } from "@/components/ui/Primitives";
import { GlidingSegmentedTabs } from "@/components/ui/Motion";
import { useThemeColors } from "@/hooks/useThemeColors";
import { colors, radii, spacing } from "@/theme/tokens";

export default function AdminCommunicationScreen() {
  const palette = useThemeColors();
  const qc = useQueryClient();
  const [tab, setTab] = useState<"directory" | "history">("directory");

  const { data: contacts, isLoading: cLoad, refetch: refC, isRefetching: cRef } = useQuery({
    queryKey: ["comm-directory"],
    queryFn: api.getCommunicationDirectory,
  });

  const { data: logs, isLoading: lLoad, refetch: refL, isRefetching: lRef } = useQuery({
    queryKey: ["comm-logs"],
    queryFn: api.listCommunications,
    enabled: tab === "history",
  });

  const logMut = useMutation({
    mutationFn: api.logCommunication,
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["comm-logs"] }),
  });

  const openWhatsApp = (name: string, phone: string, role: string) => {
    const clean = phone.replace(/\D/g, "");
    const waPhone = clean.length === 10 ? `91${clean}` : clean;
    logMut.mutate({ recipient_name: name, recipient_phone: phone, recipient_role: role, channel: "whatsapp", message: "WhatsApp message initiated" });
    void Linking.openURL(`https://wa.me/${waPhone}`);
  };

  const openCall = (name: string, phone: string, role: string) => {
    logMut.mutate({ recipient_name: name, recipient_phone: phone, recipient_role: role, channel: "call", message: "Phone call initiated" });
    void Linking.openURL(`tel:${phone}`);
  };

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={[styles.backBtn, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <ArrowLeft size={20} color={palette.primary} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: palette.textPrimary }]}>Communication Hub</Text>
          <Text style={[styles.sub, { color: palette.textSecondary }]}>WhatsApp, Call & Contact Directory</Text>
        </View>
      </View>

      <View style={{ paddingHorizontal: spacing.lg, marginBottom: 10 }}>
        <GlidingSegmentedTabs
          value={tab}
          onChange={setTab}
          tabs={[
            { key: "directory", label: "Contact Directory" },
            { key: "history", label: "History" },
          ]}
        />
      </View>

      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={tab === "directory" ? cRef : lRef} onRefresh={() => { void (tab === "directory" ? refC() : refL()); }} tintColor={palette.primary} />}
      >
        {tab === "directory" ? (
          cLoad ? <SkeletonBox height={100} /> : !contacts || contacts.length === 0 ? (
            <EmptyState title="No contacts" subtitle="Students, parents & teachers with phone numbers appear here." />
          ) : (
            contacts.map((c) => (
              <Card key={`${c.role}-${c.id}`} style={styles.row}>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <Text style={[styles.name, { color: palette.textPrimary }]}>{c.name}</Text>
                    <Badge label={c.role.toUpperCase()} tone={c.role === "teacher" ? "navy" : c.role === "parent" ? "blue" : "green"} />
                  </View>
                  <Text style={[styles.sub, { color: palette.textSecondary }]}>{c.subtitle} · {formatPhoneDisplay(c.phone)}</Text>
                </View>
                <TouchableOpacity style={[styles.iconBtn, { backgroundColor: palette.successLight }]} onPress={() => openWhatsApp(c.name, c.phone, c.role)}>
                  <MessageCircle size={16} color={colors.success} />
                </TouchableOpacity>
                <TouchableOpacity style={[styles.iconBtn, { backgroundColor: palette.primaryLight }]} onPress={() => openCall(c.name, c.phone, c.role)}>
                  <PhoneCall size={16} color={palette.primary} />
                </TouchableOpacity>
              </Card>
            ))
          )
        ) : lLoad ? <SkeletonBox height={100} /> : !logs || logs.length === 0 ? (
          <EmptyState title="No communication logs" subtitle="Calls and WhatsApp messages initiated from here are logged." />
        ) : (
          logs.map((l) => (
            <Card key={l.id} style={{ gap: 4 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <Text style={[styles.name, { color: palette.textPrimary }]}>{l.recipient_name}</Text>
                <Badge label={l.channel.toUpperCase()} tone="blue" />
              </View>
              <Text style={[styles.sub, { color: palette.textSecondary }]}>{l.message} · {formatDateIST(l.created_at)}</Text>
            </Card>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: spacing.lg, paddingTop: spacing.lg, paddingBottom: 10 },
  backBtn: { width: 38, height: 38, borderRadius: 19, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 19, fontWeight: "800" },
  sub: { fontSize: 12, marginTop: 2 },
  scroll: { padding: spacing.lg, gap: 10, paddingBottom: 32 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  name: { fontSize: 14, fontWeight: "800" },
  iconBtn: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
});
