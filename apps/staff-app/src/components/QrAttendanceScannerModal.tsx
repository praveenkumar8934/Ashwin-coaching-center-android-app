import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Modal, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { CameraView, useCameraPermissions } from "expo-camera";
import { Flashlight, QrCode, X } from "lucide-react-native";
import { colors, radii } from "@/theme/tokens";

type Props = {
  visible: boolean;
  onClose: () => void;
  onScanned: (payload: string) => void;
  isSubmitting?: boolean;
};

export function QrAttendanceScannerModal({ visible, onClose, onScanned, isSubmitting }: Props) {
  const [permission, requestPermission] = useCameraPermissions();
  const [torch, setTorch] = useState(false);
  const [lastScanned, setLastScanned] = useState<string>("");
  const lastScanRef = useRef<{ value: string; time: number }>({ value: "", time: 0 });

  useEffect(() => {
    if (visible && permission && !permission.granted && permission.canAskAgain) {
      void requestPermission();
    }
  }, [visible, permission, requestPermission]);

  const handleBarcodeScanned = ({ data }: { data: string }) => {
    if (isSubmitting || typeof data !== "string") return;
    const cleaned = data.trim();
    if (cleaned.length < 1) return;
    const now = Date.now();
    if (lastScanRef.current.value === cleaned && now - lastScanRef.current.time < 2500) {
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
              enableTorch={torch}
              barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
              onBarcodeScanned={handleBarcodeScanned}
            />
            <View style={styles.overlay}>
              <View style={styles.scanFrame} />
              <Text style={styles.scanHint}>
                {isSubmitting ? `Marking: ${lastScanned.slice(0, 32)}…` : "Align student QR code inside the frame"}
              </Text>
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
  scanHint: {
    color: colors.white,
    fontSize: 13.5,
    fontWeight: "700",
    backgroundColor: "rgba(5,11,20,0.72)",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radii.full,
  },
});
