import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import * as Device from "expo-device";
import * as WebBrowser from "expo-web-browser";
import { makeRedirectUri } from "expo-auth-session";
import { CheckCircle2, Eye, EyeOff, Lock, Mail, ShieldCheck, Tag, User } from "lucide-react-native";
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from "react-native-svg";
import { ALLOWED_STUDENT_APP_ROLES, API_BASE_URL, api, getDashboardRouteForRole } from "@/services/api";
import { clearRefreshToken, getOrCreateDeviceId, saveRefreshToken } from "@/services/storage/secure-store";
import { useAuthStore } from "@/store/authStore";
import { PrimaryButton } from "@/components/ui/Primitives";
import { GlidingSegmentedTabs } from "@/components/ui/Motion";
import { EmergingLoginCard, FlyingLogoHero } from "@/components/LoginIntroHero";
import { colors, radii, spacing } from "@/theme/tokens";

WebBrowser.maybeCompleteAuthSession();

const GRADES = [
  "Class 1",
  "Class 2",
  "Class 3",
  "Class 4",
  "Class 5",
  "Class 6",
  "Class 7",
  "Class 8",
  "Class 9",
  "Class 10",
  "Class 11",
  "Class 12",
];

export default function StudentAppLoginScreen() {
  const sessionExpiredBanner = useAuthStore((s) => s.sessionExpiredBanner);
  const setSession = useAuthStore((s) => s.setSession);

  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [fullName, setFullName] = useState("");
  const [targetGrade, setTargetGrade] = useState("Class 10");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [signupSuccess, setSignupSuccess] = useState(false);
  const [focusedField, setFocusedField] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [referralInput, setReferralInput] = useState("");
  const [verifyingRef, setVerifyingRef] = useState(false);
  const [verifiedRef, setVerifiedRef] = useState<{ code: string; referrer_name: string; discount_percent: number } | null>(null);
  const [refError, setRefError] = useState<string | null>(null);

  const handleVerifyReferral = async () => {
    const clean = referralInput.trim().toUpperCase();
    if (clean.length < 3) {
      setRefError("Enter a valid referral code.");
      setVerifiedRef(null);
      return;
    }
    setVerifyingRef(true);
    setRefError(null);
    try {
      const res = await api.verifyReferralCode(clean);
      setVerifiedRef({ code: res.code, referrer_name: res.referrer_name, discount_percent: res.discount_percent });
    } catch (e) {
      setVerifiedRef(null);
      setRefError(e instanceof Error ? e.message : "Invalid referral code.");
    } finally {
      setVerifyingRef(false);
    }
  };

  const completeSessionLogin = async (tokens: Awaited<ReturnType<typeof api.emailLogin>>) => {
    if (!ALLOWED_STUDENT_APP_ROLES.has(tokens.user.role_code)) {
      try {
        await api.logout(tokens.refresh_token, null);
      } catch {
        // ignore
      }
      await clearRefreshToken();
      setError(
        `This app is for Students & Parents only. Your account role is "${tokens.user.role_name}" — please use the Staff & Admin app.`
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

  const handleEmailSubmit = async () => {
    setError(null);
    const cleanEmail = email.trim().toLowerCase();
    if (mode === "signup") {
      if (fullName.trim().length < 2) {
        setError("Please enter your full name (at least 2 characters).");
        return;
      }
      if (!targetGrade) {
        setError("Please select your class.");
        return;
      }
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError("Please enter a valid email address.");
      return;
    }
    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }
    if (mode === "signup" && password !== confirmPassword) {
      setError("Password and confirm password do not match.");
      return;
    }

    setLoading(true);
    try {
      const deviceId = await getOrCreateDeviceId();
      const deviceName = Device.modelName ? `${Device.brand ?? ""} ${Device.modelName}`.trim() : "Android Device";
      if (mode === "signup") {
        const tokens = await api.emailRegister({
          full_name: fullName.trim(),
          email: cleanEmail,
          password,
          account_role: "student",
          ...(verifiedRef ? { referral_code: verifiedRef.code } : {}),
          device_id: deviceId,
          device_name: deviceName,
        });
        useAuthStore.getState().setPreferredGrade(targetGrade);
        useAuthStore.getState().setJustCreatedProfile(true);
        await completeSessionLogin(tokens);
        return;
      }
      const tokens = await api.emailLogin({
        email: cleanEmail,
        password,
        device_id: deviceId,
        device_name: deviceName,
      });
      await completeSessionLogin(tokens);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Authentication failed.");
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setError(null);
    setLoading(true);
    try {
      const redirectUri = makeRedirectUri({ scheme: "ashwinstudent", path: "auth" });
      const startUrl = `${API_BASE_URL.replace(/\/+$/, "")}/api/v1/auth/neon-google/start?app_redirect=${encodeURIComponent(redirectUri)}`;
      const result = await WebBrowser.openAuthSessionAsync(startUrl, redirectUri);
      if (result.type !== "success" || !result.url) {
        if (result.type !== "cancel" && result.type !== "dismiss") {
          setError("Google Sign-In did not complete.");
        }
        return;
      }
      const parsed = new URL(result.url);
      const errMsg = parsed.searchParams.get("error");
      if (errMsg) {
        setError(errMsg);
        return;
      }
      const neonToken = parsed.searchParams.get("neon_token");
      if (!neonToken) {
        setError("Google login token was not returned.");
        return;
      }
      const deviceId = await getOrCreateDeviceId();
      const deviceName = Device.modelName ? `${Device.brand ?? ""} ${Device.modelName}`.trim() : "Android Device";
      const tokens = await api.exchangeNeonGoogleToken({
        token: neonToken,
        device_id: deviceId,
        device_name: deviceName,
        allow_student_signup: true,
      });
      await completeSessionLogin(tokens);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Google login failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.root}>
      {/* Modern Geometric Mesh & Glowing Orbs Background */}
      <View style={styles.bgSvgWrap} pointerEvents="none">
        <Svg width="100%" height="100%" viewBox="0 0 400 820" preserveAspectRatio="xMidYMid slice">
          <Defs>
            <LinearGradient id="bgMesh" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0%" stopColor="#DDE7F5" />
              <Stop offset="50%" stopColor="#E6ECF5" />
              <Stop offset="100%" stopColor="#D4E0F2" />
            </LinearGradient>
            <LinearGradient id="orbBlue" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0%" stopColor="#2563EB" stopOpacity="0.22" />
              <Stop offset="100%" stopColor="#60A5FA" stopOpacity="0.02" />
            </LinearGradient>
            <LinearGradient id="orbAmber" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0%" stopColor="#F59E0B" stopOpacity="0.18" />
              <Stop offset="100%" stopColor="#FBBF24" stopOpacity="0.02" />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="400" height="820" fill="url(#bgMesh)" />
          <Circle cx="340" cy="95" r="145" fill="url(#orbBlue)" />
          <Circle cx="340" cy="95" r="95" stroke="rgba(255,255,255,0.55)" strokeWidth="1.5" fill="none" />
          <Circle cx="48" cy="240" r="110" fill="url(#orbAmber)" />
          <Circle cx="320" cy="680" r="150" fill="url(#orbBlue)" />
          <Circle cx="70" cy="720" r="120" fill="url(#orbAmber)" />
          <Path d="M-20,165 Q200,225 420,145" stroke="rgba(255,255,255,0.65)" strokeWidth="2" fill="none" />
          <Path d="M-20,640 Q200,585 420,655" stroke="rgba(255,255,255,0.5)" strokeWidth="1.5" fill="none" />
        </Svg>
      </View>

      <SafeAreaView style={{ flex: 1 }}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <FlyingLogoHero
            logoSource={require("../../assets/images/logo.jpg")}
            portalLabel="STUDENT & PARENT PORTAL"
          />

          {sessionExpiredBanner ? (
            <View style={styles.expiredBox}>
              <Text style={styles.expiredText}>Your session expired. Please sign in again to continue.</Text>
            </View>
          ) : null}

          <EmergingLoginCard>
            {signupSuccess ? (
              <View style={styles.successCard}>
                <View style={styles.successIconWrap}>
                  <CheckCircle2 size={44} color={colors.success} />
                </View>
                <Text style={[styles.cardTitle, { textAlign: "center", marginTop: 14 }]}>
                  Request Sent to Admin
                </Text>
                <Text style={[styles.cardSub, { textAlign: "center", marginBottom: 18 }]}>
                  Your account for {fullName.trim()} ({targetGrade}) has been created and your request has been sent to the Admin. Please sign in after the Admin approves your request.
                </Text>
                <PrimaryButton
                  title="Go Back"
                  style={{ width: "100%", backgroundColor: colors.primary }}
                  onPress={() => {
                    setSignupSuccess(false);
                    setMode("signin");
                    setFullName("");
                    setEmail("");
                    setPassword("");
                    setConfirmPassword("");
                    setError(null);
                  }}
                />
              </View>
            ) : (
            <View style={styles.formCard}>
              <View style={{ marginBottom: 16 }}>
                <GlidingSegmentedTabs
                  forceLight
                  value={mode}
                  onChange={(next) => {
                    setMode(next);
                    setError(null);
                  }}
                  tabs={[
                    { key: "signin", label: "Sign In" },
                    { key: "signup", label: "Create Account" },
                  ]}
                />
              </View>

              <Text style={styles.cardTitle}>
                {mode === "signup" ? "Create Student Account" : "Welcome Back"}
              </Text>
              <Text style={styles.cardSub}>
                {mode === "signup"
                  ? "Enter your name, class, email, and password to send an admission request to Admin."
                  : "Sign in with your registered Email or Google account."}
              </Text>

              {error ? (
                <View style={styles.errorBox}>
                  <Text style={styles.errorText}>{error}</Text>
                </View>
              ) : null}

              {mode === "signup" ? (
                <>
                  <Text style={styles.label}>Name</Text>
                  <View style={[styles.inputRow, { marginBottom: 12 }, focusedField === "name" && styles.inputRowFocused]}>
                    <User size={18} color={focusedField === "name" ? colors.secondary : colors.textMuted} />
                    <TextInput
                      style={styles.input}
                      placeholder="Enter your full name"
                      placeholderTextColor={colors.textMuted}
                      value={fullName}
                      onChangeText={setFullName}
                      onFocus={() => setFocusedField("name")}
                      onBlur={() => setFocusedField(null)}
                    />
                  </View>

                  <Text style={styles.label}>Class</Text>
                  <View style={styles.gradeChips}>
                    {GRADES.map((g) => (
                      <TouchableOpacity
                        key={g}
                        style={[styles.gradeChip, targetGrade === g && styles.gradeChipActive]}
                        onPress={() => setTargetGrade(g)}
                      >
                        <Text style={[styles.gradeChipText, targetGrade === g && { color: colors.white }]}>{g}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </>
              ) : null}

              <Text style={styles.label}>Email Address</Text>
              <View style={[styles.inputRow, { marginBottom: 12 }, focusedField === "email" && styles.inputRowFocused]}>
                <Mail size={18} color={focusedField === "email" ? colors.secondary : colors.textMuted} />
                <TextInput
                  style={styles.input}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  placeholder="name@example.com"
                  placeholderTextColor={colors.textMuted}
                  value={email}
                  onChangeText={setEmail}
                  onFocus={() => setFocusedField("email")}
                  onBlur={() => setFocusedField(null)}
                />
              </View>

              <Text style={styles.label}>Password</Text>
              <View style={[styles.inputRow, mode === "signup" && { marginBottom: 12 }, focusedField === "password" && styles.inputRowFocused]}>
                <Lock size={18} color={focusedField === "password" ? colors.secondary : colors.textMuted} />
                <TextInput
                  style={styles.input}
                  secureTextEntry={!showPassword}
                  placeholder="Minimum 6 characters"
                  placeholderTextColor={colors.textMuted}
                  value={password}
                  onChangeText={setPassword}
                  onFocus={() => setFocusedField("password")}
                  onBlur={() => setFocusedField(null)}
                />
                <TouchableOpacity onPress={() => setShowPassword((v) => !v)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                  {showPassword ? <EyeOff size={18} color={colors.textMuted} /> : <Eye size={18} color={colors.textMuted} />}
                </TouchableOpacity>
              </View>

              {mode === "signup" ? (
                <>
                  <Text style={styles.label}>Confirm Password</Text>
                  <View style={[styles.inputRow, focusedField === "confirm" && styles.inputRowFocused]}>
                    <Lock size={18} color={focusedField === "confirm" ? colors.secondary : colors.textMuted} />
                    <TextInput
                      style={styles.input}
                      secureTextEntry={!showConfirmPassword}
                      placeholder="Re-enter your password"
                      placeholderTextColor={colors.textMuted}
                      value={confirmPassword}
                      onChangeText={setConfirmPassword}
                      onFocus={() => setFocusedField("confirm")}
                      onBlur={() => setFocusedField(null)}
                    />
                    <TouchableOpacity onPress={() => setShowConfirmPassword((v) => !v)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                      {showConfirmPassword ? <EyeOff size={18} color={colors.textMuted} /> : <Eye size={18} color={colors.textMuted} />}
                    </TouchableOpacity>
                  </View>

                  <Text style={[styles.label, { marginTop: 12 }]}>Referral Code (Optional)</Text>
                  <View style={[styles.inputRow, focusedField === "referral" && styles.inputRowFocused]}>
                    <Tag size={18} color={verifiedRef ? colors.success : focusedField === "referral" ? colors.secondary : colors.textMuted} />
                    <TextInput
                      style={styles.input}
                      autoCapitalize="characters"
                      autoCorrect={false}
                      placeholder="e.g. ASH1234"
                      placeholderTextColor={colors.textMuted}
                      value={referralInput}
                      onChangeText={(txt) => {
                        setReferralInput(txt);
                        if (verifiedRef) setVerifiedRef(null);
                        if (refError) setRefError(null);
                      }}
                      onFocus={() => setFocusedField("referral")}
                      onBlur={() => setFocusedField(null)}
                    />
                    {verifiedRef ? (
                      <CheckCircle2 size={20} color={colors.success} />
                    ) : (
                      <TouchableOpacity
                        onPress={() => { void handleVerifyReferral(); }}
                        disabled={verifyingRef || !referralInput.trim()}
                        style={{
                          backgroundColor: colors.primary,
                          paddingHorizontal: 12,
                          paddingVertical: 6,
                          borderRadius: 10,
                          opacity: !referralInput.trim() ? 0.5 : 1,
                        }}
                      >
                        {verifyingRef ? (
                          <ActivityIndicator size="small" color={colors.white} />
                        ) : (
                          <Text style={{ color: colors.white, fontSize: 12, fontWeight: "700" }}>Verify</Text>
                        )}
                      </TouchableOpacity>
                    )}
                  </View>
                  {verifiedRef ? (
                    <Text style={{ color: colors.success, fontSize: 12.5, fontWeight: "700", marginTop: 6 }}>
                      Referred by {verifiedRef.referrer_name} ({verifiedRef.discount_percent}% fee discount)
                    </Text>
                  ) : refError ? (
                    <Text style={{ color: colors.error, fontSize: 12, fontWeight: "600", marginTop: 6 }}>
                      {refError}
                    </Text>
                  ) : null}
                </>
              ) : null}

              <PrimaryButton
                title={mode === "signup" ? "Create Account & Request Access" : "Sign In"}
                onPress={() => { void handleEmailSubmit(); }}
                loading={loading}
                style={{ marginTop: 18, backgroundColor: colors.primary, borderRadius: 16, height: 54 }}
              />

              {mode === "signin" ? (
                <>
                  <View style={styles.dividerRow}>
                    <View style={styles.dividerLine} />
                    <Text style={styles.dividerText}>OR CONTINUE WITH</Text>
                    <View style={styles.dividerLine} />
                  </View>

                  <TouchableOpacity
                    style={styles.googleBtn}
                    disabled={loading}
                    activeOpacity={0.82}
                    onPress={() => { void handleGoogleLogin(); }}
                  >
                    <Svg width={20} height={20} viewBox="0 0 24 24">
                      <Path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
                      <Path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
                      <Path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
                      <Path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
                    </Svg>
                    <Text style={styles.googleBtnText}>Continue with Google</Text>
                  </TouchableOpacity>
                </>
              ) : null}

              <View style={styles.trustRow}>
                <ShieldCheck size={14} color={colors.success} />
                <Text style={styles.trustText}>Secured with Neon Auth & Admin Admission Verification</Text>
              </View>
            </View>
            )}
          </EmergingLoginCard>
        </ScrollView>
      </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#E6ECF5" },
  bgSvgWrap: { ...StyleSheet.absoluteFill },
  scroll: { flexGrow: 1, paddingHorizontal: spacing.xl, paddingTop: 24, paddingBottom: 36, justifyContent: "flex-start" },
  hero: { alignItems: "center", marginBottom: 20, gap: 10 },
  logoOuterShadow: {
    borderRadius: 30,
    shadowColor: "#FFFFFF",
    shadowOffset: { width: -6, height: -6 },
    shadowOpacity: 0.9,
    shadowRadius: 12,
  },
  logoShell: {
    padding: 10,
    backgroundColor: "#E6ECF5",
    borderRadius: 30,
    borderTopWidth: 2,
    borderLeftWidth: 2,
    borderBottomWidth: 2,
    borderRightWidth: 2,
    borderTopColor: "#FFFFFF",
    borderLeftColor: "#FFFFFF",
    borderBottomColor: "#C1CCE0",
    borderRightColor: "#C7D2E4",
    shadowColor: "#94A3B8",
    shadowOffset: { width: 8, height: 8 },
    shadowOpacity: 0.45,
    shadowRadius: 14,
    elevation: 9,
  },
  logo: { width: 84, height: 84, borderRadius: 20 },
  brandTitle: { fontSize: 22, fontWeight: "800", color: "#173B68", letterSpacing: 0.2 },
  portalPill: {
    backgroundColor: "#E6ECF5",
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: radii.full,
    borderTopWidth: 1.5,
    borderLeftWidth: 1.5,
    borderBottomWidth: 1.5,
    borderRightWidth: 1.5,
    borderTopColor: "#FFFFFF",
    borderLeftColor: "#FFFFFF",
    borderBottomColor: "#C1CCE0",
    borderRightColor: "#C7D2E4",
    shadowColor: "#94A3B8",
    shadowOffset: { width: 3, height: 3 },
    shadowOpacity: 0.35,
    shadowRadius: 6,
    elevation: 3,
  },
  portalPillText: { fontSize: 10, fontWeight: "800", color: "#2563EB", letterSpacing: 0.9 },
  expiredBox: { backgroundColor: colors.accentLight, borderRadius: radii.md, padding: 12, marginBottom: 14, borderWidth: 1, borderColor: "#FCD34D" },
  expiredText: { color: "#92400E", fontSize: 13, fontWeight: "600" },
  formCard: {
    backgroundColor: "#E6ECF5",
    borderRadius: 28,
    borderTopWidth: 2,
    borderLeftWidth: 2,
    borderBottomWidth: 2,
    borderRightWidth: 2,
    borderTopColor: "#FFFFFF",
    borderLeftColor: "#FFFFFF",
    borderBottomColor: "#C1CCE0",
    borderRightColor: "#C7D2E4",
    padding: spacing.xl,
    shadowColor: "#8FA0B8",
    shadowOffset: { width: 10, height: 10 },
    shadowOpacity: 0.45,
    shadowRadius: 20,
    elevation: 10,
  },
  successCard: {
    backgroundColor: "#E6ECF5",
    borderRadius: 28,
    borderTopWidth: 2,
    borderLeftWidth: 2,
    borderBottomWidth: 2,
    borderRightWidth: 2,
    borderTopColor: "#FFFFFF",
    borderLeftColor: "#FFFFFF",
    borderBottomColor: "#C1CCE0",
    borderRightColor: "#C7D2E4",
    padding: spacing.xl,
    alignItems: "center",
    paddingVertical: 28,
    shadowColor: "#8FA0B8",
    shadowOffset: { width: 10, height: 10 },
    shadowOpacity: 0.45,
    shadowRadius: 20,
    elevation: 10,
  },
  modeRow: { flexDirection: "row", backgroundColor: "#DCE4F0", borderRadius: radii.md, padding: 4, marginBottom: 16, gap: 4 },
  modeTab: { flex: 1, paddingVertical: 9, borderRadius: radii.sm, alignItems: "center" },
  modeTabActive: { backgroundColor: colors.primary },
  modeText: { fontSize: 13, fontWeight: "700", color: colors.textSecondary },
  modeTextActive: { color: colors.white },
  cardTitle: { fontSize: 22, fontWeight: "800", color: "#173B68", letterSpacing: -0.3 },
  cardSub: { fontSize: 13, color: "#475569", marginTop: 4, marginBottom: 16, lineHeight: 19 },
  errorBox: { backgroundColor: colors.errorLight, padding: 12, borderRadius: 12, marginBottom: 12 },
  errorText: { color: colors.error, fontSize: 13, fontWeight: "600" },
  label: { fontSize: 12, fontWeight: "700", color: "#334155", marginBottom: 6, letterSpacing: 0.2 },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#DCE4F0",
    borderTopWidth: 1.5,
    borderLeftWidth: 1.5,
    borderBottomWidth: 1.5,
    borderRightWidth: 1.5,
    borderTopColor: "#BFCAD9",
    borderLeftColor: "#BFCAD9",
    borderBottomColor: "#FFFFFF",
    borderRightColor: "#FFFFFF",
    borderRadius: 16,
    height: 54,
    paddingHorizontal: 14,
    gap: 10,
  },
  inputRowFocused: {
    borderTopColor: colors.secondary,
    borderLeftColor: colors.secondary,
    borderBottomColor: colors.secondary,
    borderRightColor: colors.secondary,
    backgroundColor: "#EDF2F8",
  },
  input: { flex: 1, fontSize: 15, fontWeight: "600", color: "#0F172A" },
  googleBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    height: 54,
    borderRadius: 16,
    backgroundColor: "#E6ECF5",
    borderTopWidth: 2,
    borderLeftWidth: 2,
    borderBottomWidth: 2,
    borderRightWidth: 2,
    borderTopColor: "#FFFFFF",
    borderLeftColor: "#FFFFFF",
    borderBottomColor: "#C1CCE0",
    borderRightColor: "#C7D2E4",
    shadowColor: "#94A3B8",
    shadowOffset: { width: 5, height: 5 },
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 4,
  },
  googleBtnText: { fontSize: 15, fontWeight: "700", color: "#173B68" },
  dividerRow: { flexDirection: "row", alignItems: "center", gap: 10, marginVertical: 14 },
  dividerLine: { flex: 1, height: 1, backgroundColor: "#CBD5E1" },
  dividerText: { fontSize: 11, fontWeight: "800", color: "#64748B" },
  trustRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, marginTop: 16 },
  trustText: { fontSize: 11, color: "#64748B", fontWeight: "600" },
  gradeChips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12 },
  gradeChip: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: radii.full,
    backgroundColor: "#E6ECF5",
    borderTopWidth: 1.5,
    borderLeftWidth: 1.5,
    borderBottomWidth: 1.5,
    borderRightWidth: 1.5,
    borderTopColor: "#FFFFFF",
    borderLeftColor: "#FFFFFF",
    borderBottomColor: "#C1CCE0",
    borderRightColor: "#C7D2E4",
  },
  gradeChipActive: { backgroundColor: colors.primary, borderTopColor: colors.primary, borderLeftColor: colors.primary, borderBottomColor: colors.primary, borderRightColor: colors.primary },
  gradeChipText: { fontSize: 12, fontWeight: "700", color: "#334155" },
  successIconWrap: { width: 76, height: 76, borderRadius: 38, backgroundColor: colors.successLight, alignItems: "center", justifyContent: "center" },
});
