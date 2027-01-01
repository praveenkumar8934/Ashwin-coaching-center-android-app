import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Modal, StyleSheet, Text, TouchableOpacity, Vibration, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { CameraView, useCameraPermissions } from "expo-camera";
import { AlertCircle, CheckCircle2, Flashlight, QrCode, X } from "lucide-react-native";
import { colors, radii } from "@/theme/tokens";

export type QrScanResult = { ok: boolean; text: string; id: number } | null;

type Props = {
  visible: boolean;
  onClose: () => void;
  onScanned: (payload: string) => void;
  isSubmitting?: boolean;
  lastResult?: QrScanResult;
};

export function QrAttendanceScannerModal({ visible, onClose, onScanned, isSubmitting, lastResult }: Props) {
  const [permission, requestPermission] = useCameraPermissions();
  const [torch, setTorch] = useState(false);
  const [lastScanned, setLastScanned] = useState<string>("");
  const lastScanRef = useRef<{ value: string; time: number }>({ value: "", time: 0 });

  useEffect(() => {
    if (!visible) {
      setLastScanned("");
      lastScanRef.current = { value: "", time: 0 };
      return;
    }
    if (permission && !permission.granted && permission.canAskAgain) {
      void requestPermission();
    }
  }, [visible, permission, requestPermission]);

  useEffect(() => {
    if (lastResult?.ok) {
      Vibration.vibrate(40);
    }
  }, [lastResult?.id, lastResult?.ok]);

  const handleBarcodeScanned = ({ data }: { data: string }) => {
    if (isSubmitting || typeof data !== "string") return;
    const cleaned = data.trim();
    if (cleaned.length < 1) return;
    const now = Date.now();
    if (lastScanRef.current.value === cleaned && now - lastScanRef.current.time < 1000) {
      return;
    }
    lastScanRef.current = { value: cleaned, time: now };
    setLastScanned(cleaned);
    onScanned(cleaned);
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
      <SafeAreaView style={styles.root}>
        <View style={styles.topBar}>
          <View style={styles.titleRow}>
            <QrCode size={18} color={colors.white} />
            <Text style={styles.title}>Scan Student QR</Text>
          </View>
          <View style={styles.topActions}>
            <TouchableOpacity style={styles.iconBtn} onPress={() => setTorch((v) => !v)}>
              <Flashlight size={18} color={torch ? "#FBBF24" : colors.white} />
            </TouchableOpacity>
            <TouchableOpacity style={styles.iconBtn} onPress={onClose}>
              <X size={20} color={colors.white} />
            </TouchableOpacity>
          </View>
        </View>

        {!permission ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color={colors.white} />
            <Text style={styles.helperText}>Checking camera permission…</Text>
          </View>
        ) : !permission.granted ? (
          <View style={styles.centerBox}>
            <Text style={styles.permTitle}>Camera Permission Required</Text>
            <Text style={styles.helperText}>Allow camera access to scan student ID QR codes and mark attendance in 1 second.</Text>
            <TouchableOpacity style={styles.permBtn} onPress={() => void requestPermission()}>
              <Text style={styles.permBtnText}>Grant Camera Access</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.cameraWrap}>
            <CameraView
              style={StyleSheet.absoluteFill}
              facing="back"
              autofocus="on"
              enableTorch={torch}
              barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
              onBarcodeScanned={isSubmitting ? undefined : handleBarcodeScanned}
            />
            <View style={styles.overlay}>
              <View style={[styles.scanFrame, lastResult?.ok === false && styles.scanFrameError]} />
              {isSubmitting ? (
                <View style={styles.statusPill}>
                  <ActivityIndicator size="small" color="#4ADE80" />
                  <Text style={styles.scanHintText}>Marking: {lastScanned.slice(0, 24)}…</Text>
                </View>
              ) : lastResult ? (
                <View style={[styles.resultBanner, lastResult.ok ? styles.resultOk : styles.resultErr]}>
                  {lastResult.ok ? (
                    <CheckCircle2 size={18} color="#4ADE80" />
                  ) : (
                    <AlertCircle size={18} color="#FCA5A5" />
                  )}
                  <Text style={styles.resultText} numberOfLines={2}>
                    {lastResult.text}
                  </Text>
                </View>
              ) : (
                <View style={styles.statusPill}>
                  <Text style={styles.scanHintText}>Align student QR code inside the frame</Text>
                </View>
              )}
              <TouchableOpacity style={styles.doneBtn} onPress={onClose}>
                <Text style={styles.doneBtnText}>Done Scanning</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#050B14" },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 18,
    paddingVertical: 14,
    backgroundColor: "#0B1626",
  },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { fontSize: 16, fontWeight: "800", color: colors.white },
  topActions: { flexDirection: "row", alignItems: "center", gap: 10 },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "rgba(255,255,255,0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
  centerBox: { flex: 1, alignItems: "center", justifyContent: "center", padding: 28, gap: 12 },
  permTitle: { fontSize: 18, fontWeight: "800", color: colors.white, textAlign: "center" },
  helperText: { fontSize: 13.5, color: "rgba(255,255,255,0.72)", textAlign: "center", lineHeight: 20 },
  permBtn: {
    marginTop: 8,
    backgroundColor: colors.primary,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: radii.md,
  },
  permBtnText: { color: colors.white, fontSize: 14, fontWeight: "800" },
  cameraWrap: { flex: 1, position: "relative" },
  overlay: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.32)",
    gap: 20,
  },
  scanFrame: {
    width: 240,
    height: 240,
    borderRadius: 24,
    borderWidth: 3,
    borderColor: "#4ADE80",
    backgroundColor: "transparent",
  },
  scanFrameError: {
    borderColor: "#F87171",
  },
  statusPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "rgba(5,11,20,0.82)",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: radii.full,
  },
  scanHintText: {
    color: colors.white,
    fontSize: 13.5,
    fontWeight: "700",
  },
  resultBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    maxWidth: "86%",
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: radii.lg,
    borderWidth: 1,
  },
  resultOk: {
    backgroundColor: "rgba(22,163,74,0.24)",
    borderColor: "#4ADE80",
  },
  resultErr: {
    backgroundColor: "rgba(220,38,38,0.26)",
    borderColor: "#F87171",
  },
  resultText: {
    color: colors.white,
    fontSize: 13.5,
    fontWeight: "800",
    flexShrink: 1,
  },
  doneBtn: {
    marginTop: 6,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: radii.full,
    backgroundColor: "rgba(255,255,255,0.16)",
  },
  doneBtnText: {
    color: colors.white,
    fontSize: 13,
    fontWeight: "700",
  },
});
