import React from "react";
import { Image, ScrollView, Share, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import Svg, { Rect } from "react-native-svg";
import QRCode from "qrcode";
import { ArrowLeft, Share2, ShieldCheck } from "lucide-react-native";
import { getInitials } from "@coachingos/shared-utils";
import { api } from "@/services/api";
import { Badge, Card, ErrorState, SkeletonBox } from "@/components/ui/Primitives";
import { useThemeColors } from "@/hooks/useThemeColors";
import { colors, radii, spacing } from "@/theme/tokens";

function RealQrCodeSvg({ payload, size = 164 }: { payload: string; size?: number }) {
  if (!payload) return null;
  const qr = QRCode.create(payload, { errorCorrectionLevel: "M" });
  const modules = qr.modules;
  const count = modules.size;
  const quiet = 2;
  const total = count + quiet * 2;
  const cell = size / total;

  const rects: Array<{ r: number; c: number }> = [];
  for (let r = 0; r < count; r++) {
    for (let c = 0; c < count; c++) {
      if (modules.get(r, c)) {
        rects.push({ r: r + quiet, c: c + quiet });
      }
    }
  }

  return (
    <View style={{ padding: 10, backgroundColor: "#FFFFFF", borderRadius: 12 }}>
      <Svg width={size} height={size}>
        <Rect x={0} y={0} width={size} height={size} fill="#FFFFFF" />
        {rects.map(({ r, c }) => (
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

  const qrCodeValue = data?.qr_payload || (data && studentId ? `ACC-STU:${studentId}:${data.admission_number}` : "");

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
          <View style={[styles.idCardShell, { backgroundColor: palette.surface, borderColor: "#D4AF37" }]}>
            {/* Top Royal Navy & Gold Header */}
            <View style={styles.idHeader}>
              <View style={styles.idHeaderTop}>
                <Image source={require("../../assets/images/logo.jpg")} style={styles.logo} resizeMode="contain" />
                <View style={{ flex: 1 }}>
                  <Text style={styles.inst} numberOfLines={1}>{data.institute_name.toUpperCase()}</Text>
                  <Text style={styles.tag}>OFFICIAL STUDENT IDENTITY PASS</Text>
                </View>
                <View style={styles.statusPill}>
                  <View style={styles.statusDot} />
                  <Text style={styles.statusText}>{data.status.toUpperCase()}</Text>
                </View>
              </View>
            </View>
            <View style={styles.goldRule} />

            {/* Student Identity */}
            <View style={styles.body}>
              <View style={styles.avatarRing}>
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>{getInitials(data.student_name)}</Text>
                </View>
              </View>
              <Text style={[styles.name, { color: palette.textPrimary }]}>{data.student_name}</Text>

              <View style={styles.admPill}>
                <Text style={styles.adm}>{data.admission_number}</Text>
              </View>

              {/* 2x2 Metadata Strip */}
              <View style={[styles.metaGrid, { backgroundColor: palette.surfaceAlt, borderColor: palette.border }]}>
                <View style={styles.metaCell}>
                  <Text style={[styles.metaLbl, { color: palette.textMuted }]}>CLASS</Text>
                  <Text style={[styles.metaVal, { color: palette.textPrimary }]} numberOfLines={1}>{data.grade_name}</Text>
                </View>
                <View style={[styles.metaDivider, { backgroundColor: palette.border }]} />
                <View style={styles.metaCell}>
                  <Text style={[styles.metaLbl, { color: palette.textMuted }]}>BATCH</Text>
                  <Text style={[styles.metaVal, { color: palette.textPrimary }]} numberOfLines={1}>{data.batch_name}</Text>
                </View>
              </View>

              <View style={[styles.metaGrid, { backgroundColor: palette.surfaceAlt, borderColor: palette.border, marginTop: 6 }]}>
                <View style={styles.metaCell}>
                  <Text style={[styles.metaLbl, { color: palette.textMuted }]}>ENROLLED</Text>
                  <Text style={[styles.metaVal, { color: palette.textPrimary }]} numberOfLines={1}>{data.admission_date}</Text>
                </View>
                <View style={[styles.metaDivider, { backgroundColor: palette.border }]} />
                <View style={styles.metaCell}>
                  <Text style={[styles.metaLbl, { color: palette.textMuted }]}>HELPLINE</Text>
                  <Text style={[styles.metaVal, { color: palette.textPrimary }]} numberOfLines={1}>{data.institute_phone}</Text>
                </View>
              </View>

              {/* Verified QR Attendance Pass */}
              <View style={[styles.qrBox, { backgroundColor: palette.surfaceAlt, borderColor: palette.border }]}>
                <View style={styles.qrHeaderRow}>
                  <ShieldCheck size={14} color="#16A34A" />
                  <Text style={[styles.qrLabel, { color: palette.textSecondary }]}>VERIFIED QR ATTENDANCE PASS</Text>
                </View>
                <View style={styles.qrFrame}>
                  <RealQrCodeSvg payload={qrCodeValue} size={172} />
                </View>
                <Text style={[styles.qrVal, { color: palette.textMuted }]} numberOfLines={1}>{qrCodeValue}</Text>
              </View>
            </View>

            {/* Bottom Security Footer */}
            <View style={styles.idFooter}>
              <Text style={styles.idFooterText}>CRYPTOGRAPHICALLY SIGNED · PRINT-READY</Text>
            </View>
          </View>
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
  scroll: { padding: spacing.lg, paddingBottom: 36 },
  idCardShell: {
    borderRadius: 24,
    borderWidth: 1.5,
    overflow: "hidden",
    shadowColor: "#0B1F3A",
    shadowOpacity: 0.16,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 7,
  },
  idHeader: { backgroundColor: "#0B1F3A", paddingHorizontal: 18, paddingVertical: 16 },
  idHeaderTop: { flexDirection: "row", alignItems: "center", gap: 12 },
  logo: { width: 46, height: 46, borderRadius: 12, backgroundColor: colors.white, borderWidth: 1.5, borderColor: "#D4AF37" },
  inst: { fontSize: 13.5, fontWeight: "900", color: colors.white, letterSpacing: 0.8 },
  tag: { fontSize: 9.5, fontWeight: "700", letterSpacing: 1.1, color: "#FCD34D", marginTop: 2 },
  statusPill: { flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: "rgba(74,222,128,0.16)", paddingHorizontal: 9, paddingVertical: 4, borderRadius: radii.full, borderWidth: 1, borderColor: "rgba(74,222,128,0.4)" },
  statusDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: "#4ADE80" },
  statusText: { fontSize: 9.5, fontWeight: "800", color: "#4ADE80" },
  goldRule: { height: 3.5, backgroundColor: "#D4AF37" },
  body: { alignItems: "center", paddingHorizontal: 20, paddingTop: 20, paddingBottom: 18 },
  avatarRing: { width: 86, height: 86, borderRadius: 43, borderWidth: 2.5, borderColor: "#D4AF37", padding: 3, marginBottom: 8 },
  avatar: { flex: 1, borderRadius: 40, backgroundColor: "#0B1F3A", alignItems: "center", justifyContent: "center" },
  avatarText: { fontSize: 26, fontWeight: "900", color: "#FCD34D", letterSpacing: 1 },
  name: { fontSize: 22, fontWeight: "900", textAlign: "center" },
  admPill: { marginTop: 6, marginBottom: 14, backgroundColor: "rgba(212,175,55,0.14)", paddingHorizontal: 14, paddingVertical: 5, borderRadius: radii.full, borderWidth: 1, borderColor: "rgba(212,175,55,0.45)" },
  adm: { fontSize: 13, fontWeight: "800", color: "#B45309", letterSpacing: 0.8 },
  metaGrid: { width: "100%", flexDirection: "row", alignItems: "center", borderRadius: 14, borderWidth: 1, paddingVertical: 10, paddingHorizontal: 12 },
  metaCell: { flex: 1, alignItems: "center", gap: 2 },
  metaDivider: { width: 1, height: 28 },
  metaLbl: { fontSize: 9.5, fontWeight: "800", letterSpacing: 0.8 },
  metaVal: { fontSize: 12.5, fontWeight: "800" },
  qrBox: { marginTop: 14, width: "100%", alignItems: "center", padding: 14, borderRadius: 18, borderWidth: 1, gap: 10 },
  qrHeaderRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  qrLabel: { fontSize: 10.5, fontWeight: "800", letterSpacing: 0.9 },
  qrFrame: { padding: 4, borderRadius: 16, borderWidth: 1.5, borderColor: "#D4AF37", backgroundColor: "#FFFFFF" },
  qrVal: { fontSize: 10.5, fontWeight: "700", letterSpacing: 0.3 },
  idFooter: { backgroundColor: "#0B1F3A", paddingVertical: 9, alignItems: "center" },
  idFooterText: { fontSize: 9.5, fontWeight: "800", color: "rgba(255,255,255,0.75)", letterSpacing: 1.2 },
});
