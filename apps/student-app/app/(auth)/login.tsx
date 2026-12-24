import React, { useEffect, useState } from "react";
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { router } from "expo-router";
import * as Device from "expo-device";
import * as WebBrowser from "expo-web-browser";
import * as Google from "expo-auth-session/providers/google";
import { Lock, Smartphone } from "lucide-react-native";
import { normalizeIndianPhone } from "@coachingos/shared-utils";
import { ALLOWED_STUDENT_APP_ROLES, api, getDashboardRouteForRole } from "@/services/api";
import { clearRefreshToken, getOrCreateDeviceId, saveRefreshToken } from "@/services/storage/secure-store";
import { useAuthStore } from "@/store/authStore";
import { useT } from "@/hooks/useT";
import { Badge, Card, PrimaryButton } from "@/components/ui/Primitives";
import { FadeInSlide } from "@/components/ui/Motion";
import { colors, radii, spacing } from "@/theme/tokens";

const DEV_ACCOUNTS = [
  { label: "Student (Aarav)", phone: "9820010006" },
  { label: "Parent (Meera)", phone: "9820010007" },
];

WebBrowser.maybeCompleteAuthSession();

export default function StudentAppLoginScreen() {
  const t = useT();
  const sessionExpiredBanner = useAuthStore((s) => s.sessionExpiredBanner);
  const setSession = useAuthStore((s) => s.setSession);

  const [step, setStep] = useState<"phone" | "otp">("phone");
  const [phoneInput, setPhoneInput] = useState("");
  const [normalizedPhone, setNormalizedPhone] = useState("");
  const [otpInput, setOtpInput] = useState("");
  const [devOtpHint, setDevOtpHint] = useState<string | null>(null);
  const [resendTimer, setResendTimer] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const googleConfigured = Boolean(
    process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID
  );
  const [googleRequest, googleResponse, promptGoogleAsync] = Google.useIdTokenAuthRequest({
    webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? "not-configured",
    androidClientId: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID ?? "not-configured",
    iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID ?? "not-configured",
  });

  useEffect(() => {
    if (googleResponse?.type === "success") {
      const idToken = googleResponse.params?.id_token;
      if (idToken) {
        void handleGoogleIdToken(idToken);
      }
    } else if (googleResponse?.type === "error") {
      setError("Google Sign-In was cancelled or failed.");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [googleResponse]);

  const completeSessionLogin = async (tokens: Awaited<ReturnType<typeof api.verifyOtp>>) => {
    if (!ALLOWED_STUDENT_APP_ROLES.has(tokens.user.role_code)) {
      try {
        await api.logout(tokens.refresh_token, null);
      } catch {
        // ignore
      }
      await clearRefreshToken();
      setStep("phone");
      setOtpInput("");
      setError(
        `This app is for Students & Parents only. Your account role is "${tokens.user.role_name}" — please sign in using the Ashwin Coaching — Staff & Admin app.`
      );
      return;
    }

    await saveRefreshToken(tokens.refresh_token);
    setSession({
      user: tokens.user,
      accessToken: tokens.access_token,
      sessionId: tokens.session_id,
    });
    router.replace(getDashboardRouteForRole(tokens.user.role_code) as never);
  };

  const handleGoogleIdToken = async (idToken: string) => {
    setError(null);
    setLoading(true);
    try {
      const deviceId = await getOrCreateDeviceId();
      const deviceName = Device.modelName ? `${Device.brand ?? ""} ${Device.modelName}`.trim() : "Android Device";
      const tokens = await api.googleLogin({
        id_token: idToken,
        device_id: deviceId,
        device_name: deviceName,
      });
      await completeSessionLogin(tokens);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Google login failed.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (resendTimer <= 0) return;
    const id = setInterval(() => setResendTimer((v) => Math.max(0, v - 1)), 1000);
    return () => clearInterval(id);
  }, [resendTimer]);

  const handleRequestOtp = async (overridePhone?: string) => {
    setError(null);
    const norm = normalizeIndianPhone(overridePhone ?? phoneInput);
    if (!norm) {
      setError("Enter a valid 10-digit Indian mobile number.");
      return;
    }
    setLoading(true);
    try {
      const res = await api.requestOtp(norm, "login");
      setNormalizedPhone(res.phone);
      setDevOtpHint(res.dev_otp_code ?? null);
      setResendTimer(res.resend_after_seconds);
      setStep("otp");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not send OTP.");
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async () => {
    setError(null);
    if (!/^\d{6}$/.test(otpInput.trim())) {
      setError("Enter the 6-digit verification code.");
      return;
    }
    setLoading(true);
    try {
      const deviceId = await getOrCreateDeviceId();
      const deviceName = Device.modelName ? `${Device.brand ?? ""} ${Device.modelName}`.trim() : "Android Device";
      const tokens = await api.verifyOtp({
        phone: normalizedPhone,
        code: otpInput.trim(),
        device_id: deviceId,
        device_name: deviceName,
      });
      await completeSessionLogin(tokens);
    } catch (e) {
      setError(e instanceof Error ? e.message : "OTP verification failed.");
    } finally {
      setLoading(false);
    }
  };

  const isDev = (process.env.EXPO_PUBLIC_APP_ENV ?? "development") === "development";

  return (
    <SafeAreaView style={styles.root}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <FadeInSlide index={0} style={styles.hero}>
            <Image source={require("../../assets/images/logo.jpg")} style={styles.logo} resizeMode="contain" />
            <Badge label="STUDENT & PARENT APP" tone="blue" />
          </FadeInSlide>

          {sessionExpiredBanner ? (
            <View style={styles.expiredBox}>
              <Text style={styles.expiredText}>Your session expired. Please verify your mobile number to sign in again.</Text>
            </View>
          ) : null}

          <FadeInSlide index={1}>
            <Card style={styles.formCard}>
            <Text style={styles.cardTitle}>{step === "phone" ? "Student & Parent Login" : "Verify OTP"}</Text>
            <Text style={styles.cardSub}>
              {step === "phone"
                ? "Enter your registered mobile number with Ashwin Coaching Center."
                : `${t("otpSentTo")} ${normalizedPhone}`}
            </Text>

            {error ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}

            {step === "phone" ? (
              <>
                <Text style={styles.label}>{t("enterMobile")}</Text>
                <View style={styles.inputRow}>
                  <Smartphone size={18} color={colors.textMuted} />
                  <Text style={styles.prefix}>+91</Text>
                  <TextInput
                    style={styles.input}
                    keyboardType="phone-pad"
                    maxLength={10}
                    placeholder="98200 10006"
                    placeholderTextColor={colors.textMuted}
                    value={phoneInput}
                    onChangeText={(txt) => setPhoneInput(txt.replace(/\D/g, ""))}
                  />
                </View>

                <PrimaryButton title={t("sendOtp")} onPress={() => handleRequestOtp()} loading={loading} style={{ marginTop: 18 }} />

                <PrimaryButton
                  title="Continue with Google"
                  variant="outline"
                  disabled={loading || !googleRequest}
                  onPress={() => {
                    if (!googleConfigured) {
                      setError("Google Sign-In requires EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID / ANDROID_CLIENT_ID in .env.");
                      return;
                    }
                    void promptGoogleAsync();
                  }}
                  style={{ marginTop: 10 }}
                />
              </>
            ) : (
              <>
                {devOtpHint ? (
                  <View style={styles.devOtpBox}>
                    <Text style={styles.devOtpText}>Dev Mode OTP: </Text>
                    <TouchableOpacity onPress={() => setOtpInput(devOtpHint)}>
                      <Text style={styles.devOtpCode}>{devOtpHint} (Tap to fill)</Text>
                    </TouchableOpacity>
                  </View>
                ) : null}

                <Text style={styles.label}>{t("enterOtp")}</Text>
                <View style={styles.inputRow}>
                  <Lock size={18} color={colors.textMuted} />
                  <TextInput
                    style={[styles.input, styles.otpText]}
                    keyboardType="number-pad"
                    maxLength={6}
                    placeholder="• • • • • •"
                    placeholderTextColor={colors.textMuted}
                    value={otpInput}
                    onChangeText={(txt) => setOtpInput(txt.replace(/\D/g, ""))}
                  />
                </View>

                <PrimaryButton title={t("verifyOtp")} onPress={handleVerifyOtp} loading={loading} style={{ marginTop: 18 }} />

                <View style={styles.otpFooter}>
                  <TouchableOpacity onPress={() => { setStep("phone"); setOtpInput(""); setError(null); }}>
                    <Text style={styles.linkText}>{t("changeNumber")}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity disabled={resendTimer > 0 || loading} onPress={() => handleRequestOtp(normalizedPhone)}>
                    <Text style={[styles.linkText, resendTimer > 0 && { color: colors.textMuted }]}>
                      {resendTimer > 0 ? `${t("resendOtp")} (${resendTimer}s)` : t("resendOtp")}
                    </Text>
                  </TouchableOpacity>
                </View>
              </>
            )}
          </Card>
          </FadeInSlide>

          {isDev && step === "phone" ? (
            <View style={styles.devPanel}>
              <Badge label="DEV MODE — STUDENT & PARENT ACCOUNTS" tone="amber" />
              <View style={styles.devGrid}>
                {DEV_ACCOUNTS.map((acc) => (
                  <TouchableOpacity
                    key={acc.phone}
                    style={styles.devChip}
                    onPress={() => {
                      setPhoneInput(acc.phone);
                      void handleRequestOtp(acc.phone);
                    }}
                  >
                    <Text style={styles.devChipRole}>{acc.label}</Text>
                    <Text style={styles.devChipPhone}>{acc.phone}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  scroll: { flexGrow: 1, padding: spacing.xl, justifyContent: "center" },
  hero: { alignItems: "center", marginBottom: 18, gap: 8 },
  logo: { width: 136, height: 136, borderRadius: 20 },
  expiredBox: { backgroundColor: colors.accentLight, borderRadius: radii.md, padding: 12, marginBottom: 14, borderWidth: 1, borderColor: "#FCD34D" },
  expiredText: { color: "#92400E", fontSize: 13, fontWeight: "600" },
  formCard: { padding: spacing.xl },
  cardTitle: { fontSize: 19, fontWeight: "800", color: colors.textPrimary },
  cardSub: { fontSize: 13, color: colors.textSecondary, marginTop: 4, marginBottom: 16 },
  errorBox: { backgroundColor: colors.errorLight, padding: 10, borderRadius: radii.sm, marginBottom: 12 },
  errorText: { color: colors.error, fontSize: 13, fontWeight: "600" },
  label: { fontSize: 12, fontWeight: "700", color: colors.textSecondary, marginBottom: 6 },
  inputRow: { flexDirection: "row", alignItems: "center", borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.surface, borderRadius: radii.md, height: 52, paddingHorizontal: 14, gap: 8 },
  prefix: { fontSize: 15, fontWeight: "700", color: colors.textPrimary },
  input: { flex: 1, fontSize: 16, fontWeight: "600", color: colors.textPrimary },
  otpText: { letterSpacing: 6, fontSize: 18, fontWeight: "800" },
  otpFooter: { flexDirection: "row", justifyContent: "space-between", marginTop: 16 },
  linkText: { fontSize: 13, fontWeight: "700", color: colors.secondary },
  devOtpBox: { backgroundColor: colors.secondaryLight, padding: 10, borderRadius: radii.sm, marginBottom: 14, flexDirection: "row", flexWrap: "wrap", alignItems: "center" },
  devOtpText: { fontSize: 12, color: colors.textSecondary },
  devOtpCode: { fontSize: 13, fontWeight: "800", color: colors.secondary },
  devPanel: { marginTop: 22, gap: 10, alignItems: "center" },
  devGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8, justifyContent: "center" },
  devChip: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radii.md, paddingHorizontal: 14, paddingVertical: 8, alignItems: "center" },
  devChipRole: { fontSize: 12, fontWeight: "800", color: colors.primary },
  devChipPhone: { fontSize: 11, color: colors.textMuted, marginTop: 2 },
});
