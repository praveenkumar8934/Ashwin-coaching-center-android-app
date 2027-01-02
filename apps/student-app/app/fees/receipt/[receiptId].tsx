import React, { useState } from "react";
import { Alert, Linking, ScrollView, Share, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, CheckCircle2, Share2 } from "lucide-react-native";
import { formatDateIST, formatINR } from "@coachingos/shared-utils";
import { api } from "@/services/api";
import { Badge, Card, ErrorState, PrimaryButton, SkeletonBox } from "@/components/ui/Primitives";
import { colors, radii, spacing } from "@/theme/tokens";
import { useThemeColors } from "@/hooks/useThemeColors";

export default function DigitalReceiptScreen() {
  const palette = useThemeColors();
  const { receiptId } = useLocalSearchParams<{ receiptId: string }>();

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["receipt", receiptId],
    enabled: Boolean(receiptId),
    queryFn: () => api.getReceiptDetail(receiptId),
  });

  const buildMessage = () => {
    if (!data) return "";
    const s = data.snapshot;
    return `${s.institute_name}\nOfficial Fee Receipt: ${data.receipt_number}\nStudent: ${s.student_name} (${s.admission_number})\nPeriod: ${s.period_label}\nAmount Paid: ${formatINR(data.amount_paise)}\nMode: ${data.payment_mode.toUpperCase()}\nDate: ${formatDateIST(data.issued_at)}`;
  };

  const [pdfLoading, setPdfLoading] = useState(false);

  const handleDownloadPdf = async () => {
    if (!receiptId) return;
    setPdfLoading(true);
    try {
      const res = await api.getReceiptPdfLink(receiptId);
      await Linking.openURL(res.pdf_url);
    } catch (e) {
      Alert.alert("PDF Error", (e as Error).message);
    } finally {
      setPdfLoading(false);
    }
  };

  const handleShare = async () => {
    if (!data) return;
    let pdfLine = "";
    try {
      const res = await api.getReceiptPdfLink(receiptId);
      pdfLine = `\nPDF Receipt: ${res.pdf_url}`;
    } catch {
      // Fallback to text-only share
    }
    await Share.share({ message: `${buildMessage()}${pdfLine}` });
  };

  const handleWhatsApp = () => {
    if (!data) return;
    void Linking.openURL(`https://wa.me/?text=${encodeURIComponent(buildMessage())}`);
  };

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} style={[styles.backBtn, { backgroundColor: palette.surface, borderColor: palette.border }]}>
            <ArrowLeft size={20} color={palette.primary} />
          </TouchableOpacity>
          <Text style={[styles.title, { color: palette.textPrimary }]}>Digital Receipt</Text>
          {data ? (
            <TouchableOpacity onPress={handleShare} style={[styles.shareBtn, { backgroundColor: palette.primaryLight }]}>
              <Share2 size={18} color={palette.primary} />
            </TouchableOpacity>
          ) : null}
        </View>

        {isLoading ? (
          <SkeletonBox height={260} />
        ) : isError ? (
          <ErrorState message={(error as Error).message} onRetry={refetch} />
        ) : data ? (
          <Card style={styles.receiptCard}>
            <View style={[styles.banner, { borderBottomColor: palette.border }]}>
              <CheckCircle2 size={28} color={palette.success} />
              <Text style={[styles.instName, { color: palette.primary }]}>{data.snapshot.institute_name}</Text>
              <Text style={[styles.rcpNo, { color: palette.secondary }]}>{data.receipt_number}</Text>
              <Badge label="PAID & VERIFIED" tone="green" />
            </View>

            <View style={[styles.amtBox, { backgroundColor: palette.successLight }]}>
              <Text style={[styles.amtLabel, { color: palette.success }]}>Amount Paid</Text>
              <Text style={[styles.amtVal, { color: palette.success }]}>{formatINR(data.amount_paise)}</Text>
            </View>

            <View style={styles.details}>
              {[
                ["Student", data.snapshot.student_name],
                ["Admission No.", data.snapshot.admission_number],
                ["Batch", data.snapshot.batch_name],
                ["Invoice", `${data.snapshot.invoice_number} (${data.snapshot.period_label})`],
                ["Payment Mode", data.payment_mode.toUpperCase()],
                ["Reference", data.snapshot.payment_reference],
                ["Issued On", formatDateIST(data.issued_at)],
              ].map(([k, v]) => (
                <View key={k} style={styles.dRow}>
                  <Text style={[styles.dKey, { color: palette.textSecondary }]}>{k}</Text>
                  <Text style={[styles.dVal, { color: palette.textPrimary }]}>{v}</Text>
                </View>
              ))}
            </View>

            <View style={{ flexDirection: "row", gap: 10, marginTop: 12 }}>
              <PrimaryButton title="Download PDF" loading={pdfLoading} onPress={handleDownloadPdf} style={{ flex: 1 }} />
              <PrimaryButton title="Share PDF" variant="outline" onPress={handleShare} style={{ flex: 1 }} />
            </View>
            <PrimaryButton title="Send on WhatsApp" onPress={handleWhatsApp} style={{ backgroundColor: "#16A34A" }} />
          </Card>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  scroll: { padding: spacing.lg, gap: 12, paddingBottom: 32 },
  header: { flexDirection: "row", alignItems: "center", gap: 10 },
  backBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  title: { flex: 1, fontSize: 19, fontWeight: "800", color: colors.textPrimary },
  shareBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.primaryLight, alignItems: "center", justifyContent: "center" },
  receiptCard: { padding: 20, gap: 14 },
  banner: { alignItems: "center", gap: 6, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: colors.border },
  instName: { fontSize: 17, fontWeight: "800", color: colors.primary, textAlign: "center" },
  rcpNo: { fontSize: 13, fontWeight: "700", color: colors.secondary },
  amtBox: { alignItems: "center", backgroundColor: colors.successLight, padding: 14, borderRadius: radii.md },
  amtLabel: { fontSize: 12, fontWeight: "700", color: "#166534" },
  amtVal: { fontSize: 28, fontWeight: "800", color: "#166534", marginTop: 2 },
  details: { gap: 10 },
  dRow: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
  dKey: { fontSize: 12, fontWeight: "600", color: colors.textSecondary },
  dVal: { fontSize: 13, fontWeight: "700", color: colors.textPrimary, textAlign: "right", flex: 1 },
});
