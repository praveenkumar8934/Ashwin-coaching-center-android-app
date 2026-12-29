import React from "react";
import { Image, ScrollView, Share, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import Svg, { Rect } from "react-native-svg";
import { ArrowLeft, Share2 } from "lucide-react-native";
import { getInitials } from "@coachingos/shared-utils";
import { api } from "@/services/api";
import { Badge, Card, ErrorState, SkeletonBox } from "@/components/ui/Primitives";
import { useThemeColors } from "@/hooks/useThemeColors";
import { colors, radii, spacing } from "@/theme/tokens";

function DeterministicQrMatrix({ payload, size = 148 }: { payload: string; size?: number }) {
  const grid = 21;
  const cell = size / grid;
  const isFinder = (r: number, c: number) => {
    const inTopLeft = r < 7 && c < 7;
    const inTopRight = r < 7 && c >= grid - 7;
    const inBottomLeft = r >= grid - 7 && c < 7;
    if (!inTopLeft && !inTopRight && !inBottomLeft) return null;
    const lr = r >= grid - 7 ? r - (grid - 7) : r;
    const lc = c >= grid - 7 ? c - (grid - 7) : c;
    return lr === 0 || lr === 6 || lc === 0 || lc === 6 || (lr >= 2 && lr <= 4 && lc >= 2 && lc <= 4);
  };

  let hash = 2166136261;
  for (let i = 0; i < payload.length; i++) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  const cells: Array<{ r: number; c: number }> = [];
  for (let r = 0; r < grid; r++) {
    for (let c = 0; c < grid; c++) {
      const finder = isFinder(r, c);
      if (finder !== null) {
        if (finder) cells.push({ r, c });
        continue;
      }
      const bit = ((hash >>> ((r * grid + c) % 24)) ^ (r * 7 + c * 13 + payload.charCodeAt((r + c) % Math.max(payload.length, 1)))) & 1;
      if (bit === 1) cells.push({ r, c });
    }
  }

  return (
    <View style={{ padding: 10, backgroundColor: "#FFFFFF", borderRadius: 12 }}>
      <Svg width={size} height={size}>
        <Rect x={0} y={0} width={size} height={size} fill="#FFFFFF" />
        {cells.map(({ r, c }) => (
          <Rect key={`${r}-${c}`} x={c * cell} y={r * cell} width={cell} height={cell} fill="#0F172A" />
        ))}
      </Svg>
    </View>
  );
}

export default function StudentDigitalIdCardScreen() {
  const palette = useThemeColors();
  const { data: dash } = useQuery({ queryKey: ["dashboard", "student"], queryFn: api.getStudentDashboard });
  const studentId = dash?.student_id;

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["student-id-card", studentId],
    enabled: Boolean(studentId),
    queryFn: () => api.getStudentIdCard(studentId!),
  });

  const qrCodeValue = data && studentId ? `ACC-STU:${studentId}:${data.admission_number}` : "";

  const handleShare = async () => {
    if (!data) return;
    await Share.share({
      message: `${data.institute_name} — Student ID\nName: ${data.student_name}\nAdmission No: ${data.admission_number}\nBatch: ${data.batch_name}\nQR Code: ${qrCodeValue}`,
    });
  };

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={[styles.backBtn, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <ArrowLeft size={20} color={palette.secondary} />
        </TouchableOpacity>
        <Text style={[styles.title, { color: palette.textPrimary, flex: 1 }]}>Digital Student ID Card</Text>
        {data ? (
          <TouchableOpacity onPress={handleShare} style={[styles.backBtn, { backgroundColor: palette.surface, borderColor: palette.border }]}>
            <Share2 size={18} color={palette.primary} />
          </TouchableOpacity>
        ) : null}
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        {isLoading ? (
          <SkeletonBox height={320} />
        ) : isError ? (
          <ErrorState message={(error as Error).message} onRetry={refetch} />
        ) : data ? (
          <Card style={styles.idCard}>
            <View style={styles.idHeader}>
              <Image source={require("../../assets/images/logo.jpg")} style={styles.logo} resizeMode="contain" />
              <View style={{ flex: 1 }}>
                <Text style={styles.inst}>{data.institute_name}</Text>
                <Text style={styles.tag}>OFFICIAL STUDENT IDENTITY CARD</Text>
              </View>
            </View>

            <View style={styles.body}>
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>{getInitials(data.student_name)}</Text>
              </View>
              <Text style={[styles.name, { color: palette.textPrimary }]}>{data.student_name}</Text>
              <Text style={[styles.adm, { color: palette.secondary }]}>{data.admission_number}</Text>
              <Text style={[styles.batch, { color: palette.textSecondary }]}>{data.grade_name} · {data.batch_name}</Text>
              <Badge label={data.status.toUpperCase()} tone="green" />

              <View style={[styles.qrBox, { backgroundColor: palette.surfaceAlt, borderColor: palette.border }]}>
                <Text style={[styles.qrLabel, { color: palette.textMuted }]}>QR ATTENDANCE PASS</Text>
                <DeterministicQrMatrix payload={qrCodeValue} />
                <Text style={[styles.qrVal, { color: palette.textPrimary }]}>{qrCodeValue}</Text>
              </View>
            </View>
          </Card>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: spacing.lg, paddingTop: spacing.lg, paddingBottom: 8 },
  backBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 19, fontWeight: "800", color: colors.textPrimary },
  scroll: { padding: spacing.lg, paddingBottom: 32 },
  idCard: { padding: 0, overflow: "hidden" },
  idHeader: { backgroundColor: colors.primary, padding: 16, flexDirection: "row", alignItems: "center", gap: 12 },
  logo: { width: 48, height: 48, borderRadius: 10, backgroundColor: colors.white },
  inst: { fontSize: 16, fontWeight: "800", color: colors.white },
  tag: { fontSize: 10, letterSpacing: 1, color: "rgba(255,255,255,0.8)", marginTop: 2 },
  body: { alignItems: "center", padding: 24, gap: 8 },
  avatar: { width: 76, height: 76, borderRadius: 38, backgroundColor: colors.primaryLight, alignItems: "center", justifyContent: "center", marginBottom: 4 },
  avatarText: { fontSize: 26, fontWeight: "800", color: colors.primary },
  name: { fontSize: 22, fontWeight: "800", color: colors.textPrimary },
  adm: { fontSize: 14, fontWeight: "700", color: colors.secondary },
  batch: { fontSize: 13, color: colors.textSecondary },
  qrBox: { marginTop: 12, width: "100%", alignItems: "center", backgroundColor: colors.surfaceAlt, padding: 14, borderRadius: radii.md, borderWidth: 1, borderColor: colors.border, gap: 10 },
  qrLabel: { fontSize: 10, fontWeight: "800", color: colors.textMuted, letterSpacing: 1 },
  qrVal: { fontSize: 11, fontWeight: "700", color: colors.textPrimary },
});
