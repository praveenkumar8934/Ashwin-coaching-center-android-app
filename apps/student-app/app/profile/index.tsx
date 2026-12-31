import React, { useState } from "react";
import {
  Alert,
  Linking,
  Modal,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { Image } from "expo-image";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bell,
  CalendarDays,
  Camera,
  ChevronRight,
  CreditCard,
  Edit3,
  Globe,
  IdCard,
  KeyRound,
  LogOut,
  Moon,
  PhoneCall,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sun,
  Trash2,
  X,
} from "lucide-react-native";
import { formatPhoneDisplay, getInitials } from "@coachingos/shared-utils";
import { api } from "@/services/api";
import { checkForManualUpdate } from "@/services/updates";
import {
  clearPushToken,
  clearRefreshToken,
  getRefreshToken,
  getSavedPushToken,
  saveLocale,
  saveThemeMode,
} from "@/services/storage/secure-store";
import { clearOfflineCache } from "@/services/storage/sqlite";
import { useAuthStore } from "@/store/authStore";
import { useT } from "@/hooks/useT";
import { Badge, PrimaryButton } from "@/components/ui/Primitives";
import { HoldToConfirmButton, SquashToggle } from "@/components/ui/Motion";
import { colors, darkColors, radii, spacing } from "@/theme/tokens";

export default function StudentProfileScreen() {
  const t = useT();
  const qc = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const updateUser = useAuthStore((s) => s.updateUser);
  const locale = useAuthStore((s) => s.locale);
  const setLocale = useAuthStore((s) => s.setLocale);
  const themeMode = useAuthStore((s) => s.themeMode);
  const setThemeMode = useAuthStore((s) => s.setThemeMode);
  const clearSession = useAuthStore((s) => s.clearSession);

  const palette = themeMode === "dark" ? darkColors : colors;

  const [editOpen, setEditOpen] = useState(false);
  const [editName, setEditName] = useState(user?.full_name ?? "");
  const [editEmail, setEditEmail] = useState(user?.email ?? "");
  const [editPhone, setEditPhone] = useState(
    user?.phone && !user.phone.startsWith("pending-") ? user.phone.replace("+91", "") : ""
  );
  const [editGrade, setEditGrade] = useState(user?.profile_details?.grade_name ?? "Class 10");
  const [editParentName, setEditParentName] = useState(user?.profile_details?.parent_name ?? "");
  const [editParentPhone, setEditParentPhone] = useState(
    user?.profile_details?.parent_phone ? user.profile_details.parent_phone.replace("+91", "") : ""
  );
  const [editSchool, setEditSchool] = useState(user?.profile_details?.school_name ?? "");
  const [editAddress, setEditAddress] = useState(user?.profile_details?.address ?? "");
  const [pwOpen, setPwOpen] = useState(false);
  const [currPw, setCurrPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [savingAvatar, setSavingAvatar] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState("");
  const [facOpen, setFacOpen] = useState(false);
  const [facTeacher, setFacTeacher] = useState("");
  const [facSubject, setFacSubject] = useState("Physics");
  const [facStars, setFacStars] = useState(5);
  const [facNote, setFacNote] = useState("");

  const facMut = useMutation({
    mutationFn: () =>
      api.submitFacultyRating({
        teacher_name: facTeacher.trim(),
        subject_name: facSubject.trim(),
        rating: facStars,
        feedback: facNote.trim(),
      }),
    onSuccess: () => {
      setFacOpen(false);
      setFacTeacher("");
      setFacNote("");
      Alert.alert("Feedback Sent", "Your private faculty rating was sent to Admin.");
    },
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

  const reviewMut = useMutation({
    mutationFn: () => api.submitReview({ rating: reviewRating, comment: reviewComment.trim(), class_label: user?.profile_details?.grade_name ?? undefined }),
    onSuccess: () => {
      setReviewOpen(false);
      setReviewComment("");
      Alert.alert("Thank You!", "Your review is now live on the Ashwin Coaching Center website!");
    },
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

  const { data: sessions } = useQuery({
    queryKey: ["sessions"],
    queryFn: api.listSessions,
    enabled: Boolean(user),
  });

  const { data: referral } = useQuery({
    queryKey: ["student-referral"],
    queryFn: api.getStudentReferral,
    enabled: Boolean(user && user.role_code === "student" && user.admission_status === "approved"),
  });

  const revokeMut = useMutation({
    mutationFn: api.revokeSession,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["sessions"] }),
  });

  const profileMut = useMutation({
    mutationFn: api.updateProfile,
    onSuccess: (updated) => {
      updateUser(updated);
      setEditOpen(false);
      Alert.alert("Profile Updated", "Your profile details have been saved.");
    },
    onError: (e) => Alert.alert("Update Failed", (e as Error).message),
  });

  const pwMut = useMutation({
    mutationFn: api.changePassword,
    onSuccess: () => {
      setPwOpen(false);
      setCurrPw("");
      setNewPw("");
      setConfirmPw("");
      Alert.alert("Password Changed", "Your password has been updated successfully.");
    },
    onError: (e) => Alert.alert("Could Not Change Password", (e as Error).message),
  });

  const pickAvatar = async (source: "gallery" | "camera") => {
    try {
      if (source === "camera") {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          Alert.alert("Permission Needed", "Allow camera permission to take a profile photo.");
          return;
        }
      } else {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) {
          Alert.alert("Permission Needed", "Allow gallery permission to pick a profile photo.");
          return;
        }
      }

      const result =
        source === "camera"
          ? await ImagePicker.launchCameraAsync({ allowsEditing: true, aspect: [1, 1], quality: 0.35, base64: true })
          : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], quality: 0.35, base64: true });

      if (result.canceled || !result.assets[0]?.base64) return;
      setSavingAvatar(true);
      const dataUri = `data:image/jpeg;base64,${result.assets[0].base64}`;
      const updated = await api.updateProfile({ avatar_url: dataUri });
      updateUser(updated);
    } catch (e) {
      Alert.alert("Photo Upload Failed", (e as Error).message);
    } finally {
      setSavingAvatar(false);
    }
  };

  const openAvatarMenu = () => {
    const buttons: Array<{ text: string; style?: "cancel" | "destructive" | "default"; onPress?: () => void }> = [
      { text: "Choose from Gallery", onPress: () => { void pickAvatar("gallery"); } },
      { text: "Take Photo", onPress: () => { void pickAvatar("camera"); } },
    ];
    if (user?.avatar_url) {
      buttons.push({
        text: "Remove Photo",
        style: "destructive",
        onPress: async () => {
          try {
            setSavingAvatar(true);
            const updated = await api.updateProfile({ avatar_url: "" });
            updateUser(updated);
          } catch (e) {
            Alert.alert("Error", (e as Error).message);
          } finally {
            setSavingAvatar(false);
          }
        },
      });
    }
    buttons.push({ text: "Cancel", style: "cancel" });
    Alert.alert("Profile Picture", "Update your profile photo", buttons);
  };

  const toggleTheme = async () => {
    const next = themeMode === "light" ? "dark" : "light";
    setThemeMode(next);
    await saveThemeMode(next);
  };

  const toggleLanguage = async () => {
    const next = locale === "en" ? "hi" : "en";
    setLocale(next);
    await saveLocale(next);
    try {
      await api.updateProfile({ preferred_language: next });
    } catch {
      // Keep local preference even if offline
    }
  };

  const handleLogout = async () => {
    Alert.alert("Sign Out", "Are you sure you want to sign out of this device?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Sign Out",
        style: "destructive",
        onPress: async () => {
          try {
            const rt = await getRefreshToken();
            const pt = await getSavedPushToken();
            await api.logout(rt, pt);
          } catch {
            // Always clear local state even if offline
          }
          await clearRefreshToken();
          await clearPushToken();
          await clearOfflineCache();
          qc.clear();
          clearSession(false);
          router.replace("/(auth)/login");
        },
      },
    ]);
  };

  const handleDeleteAccount = () => {
    Alert.alert(
      "Delete Account Permanently?",
      "Your profile, login credentials, and active sessions will be permanently deleted. This action cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete My Account",
          style: "destructive",
          onPress: async () => {
            try {
              await api.deleteMyAccount();
              await clearRefreshToken();
              await clearPushToken();
              await clearOfflineCache();
              qc.clear();
              clearSession(false);
              Alert.alert("Account Deleted", "Your account has been permanently deleted.");
              router.replace("/(auth)/login");
            } catch (e) {
              Alert.alert("Could Not Delete", (e as Error).message);
            }
          },
        },
      ]
    );
  };

  if (!user) return null;

  const hasRealPhone = user.phone && !user.phone.startsWith("pending-");
  const cardStyle = {
    backgroundColor: palette.surface,
    borderColor: palette.border,
    borderWidth: 1,
    borderRadius: radii.lg,
    padding: spacing.lg,
  };

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        {/* Profile Header Card */}
        <View style={[cardStyle, styles.profileCard]}>
          <TouchableOpacity onPress={openAvatarMenu} disabled={savingAvatar} activeOpacity={0.85}>
            <View style={[styles.avatar, { backgroundColor: palette.primary }]}>
              {user.avatar_url ? (
                <Image source={{ uri: user.avatar_url }} style={styles.avatarImg} cachePolicy="memory-disk" transition={200} />
              ) : (
                <Text style={styles.avatarText}>{getInitials(user.full_name)}</Text>
              )}
              <View style={[styles.camBadge, { backgroundColor: palette.secondary, borderColor: palette.surface }]}>
                <Camera size={14} color={colors.white} />
              </View>
            </View>
          </TouchableOpacity>
          <Text style={[styles.name, { color: palette.textPrimary }]}>{user.full_name}</Text>
          {user.email ? <Text style={[styles.meta, { color: palette.textSecondary }]}>{user.email}</Text> : null}
          {hasRealPhone ? <Text style={[styles.meta, { color: palette.textSecondary }]}>{formatPhoneDisplay(user.phone)}</Text> : null}

          <View style={styles.badges}>
            <Badge label={user.role_name} tone="navy" />
            <Badge label={user.admission_status === "approved" ? "Verified Student" : "Pending"} tone={user.admission_status === "approved" ? "green" : "amber"} />
          </View>

          <TouchableOpacity
            style={[styles.editChip, { backgroundColor: palette.surfaceAlt, borderColor: palette.border }]}
            onPress={() => {
              setEditName(user.full_name);
              setEditEmail(user.email ?? "");
              setEditPhone(user.phone && !user.phone.startsWith("pending-") ? user.phone.replace("+91", "") : "");
              setEditGrade(user.profile_details?.grade_name ?? "Class 10");
              setEditParentName(user.profile_details?.parent_name ?? "");
              setEditParentPhone(user.profile_details?.parent_phone ? user.profile_details.parent_phone.replace("+91", "") : "");
              setEditSchool(user.profile_details?.school_name ?? "");
              setEditAddress(user.profile_details?.address ?? "");
              setEditOpen(true);
            }}
          >
            <Edit3 size={14} color={palette.primary} />
            <Text style={[styles.editChipText, { color: palette.primary }]}>Edit Profile</Text>
          </TouchableOpacity>
        </View>

        {/* Appearance & Preferences */}
        <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>Appearance & Preferences</Text>
        <View style={cardStyle}>
          <View style={styles.row}>
            {themeMode === "dark" ? <Moon size={18} color={palette.accent} /> : <Sun size={18} color={palette.accent} />}
            <View style={{ flex: 1 }}>
              <Text style={[styles.rowLabel, { color: palette.textPrimary }]}>Dark Theme</Text>
              <Text style={[styles.rowSub, { color: palette.textMuted }]}>{themeMode === "dark" ? "Dark mode enabled" : "Light mode enabled"}</Text>
            </View>
            <SquashToggle value={themeMode === "dark"} onValueChange={() => { void toggleTheme(); }} />
          </View>

          <TouchableOpacity style={[styles.row, styles.rowBorder, { borderTopColor: palette.border }]} onPress={toggleLanguage}>
            <Globe size={18} color={palette.primary} />
            <Text style={[styles.rowLabel, { color: palette.textPrimary, flex: 1 }]}>{t("language")}</Text>
            <Badge label={locale === "en" ? "English → हिंदी" : "हिंदी → English"} tone="amber" />
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.row, styles.rowBorder, { borderTopColor: palette.border }]}
            onPress={() => router.push("/notifications")}
          >
            <Bell size={18} color={palette.secondary} />
            <Text style={[styles.rowLabel, { color: palette.textPrimary, flex: 1 }]}>Notification Center</Text>
            <ChevronRight size={18} color={palette.textMuted} />
          </TouchableOpacity>
        </View>

        {/* Student Quick Links */}
        <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>Student Services</Text>
        <View style={cardStyle}>
          <TouchableOpacity style={styles.row} onPress={() => router.push("/student-tools/id-card")}>
            <IdCard size={18} color={palette.primary} />
            <Text style={[styles.rowLabel, { color: palette.textPrimary, flex: 1 }]}>Digital Student ID Card</Text>
            <ChevronRight size={18} color={palette.textMuted} />
          </TouchableOpacity>
          <TouchableOpacity style={[styles.row, styles.rowBorder, { borderTopColor: palette.border }]} onPress={() => router.push("/fees")}>
            <CreditCard size={18} color={palette.success} />
            <Text style={[styles.rowLabel, { color: palette.textPrimary, flex: 1 }]}>Fees & Payment Receipts</Text>
            <ChevronRight size={18} color={palette.textMuted} />
          </TouchableOpacity>
          <TouchableOpacity style={[styles.row, styles.rowBorder, { borderTopColor: palette.border }]} onPress={() => router.push("/(student)/leave")}>
            <CalendarDays size={18} color={palette.accent} />
            <Text style={[styles.rowLabel, { color: palette.textPrimary, flex: 1 }]}>Leave Requests</Text>
            <ChevronRight size={18} color={palette.textMuted} />
          </TouchableOpacity>
          <TouchableOpacity style={[styles.row, styles.rowBorder, { borderTopColor: palette.border }]} onPress={() => setReviewOpen(true)}>
            <Edit3 size={18} color={palette.primary} />
            <Text style={[styles.rowLabel, { color: palette.textPrimary, flex: 1 }]}>Write a Coaching Review</Text>
            <ChevronRight size={18} color={palette.textMuted} />
          </TouchableOpacity>
          {user.role_code === "student" ? (
            <TouchableOpacity style={[styles.row, styles.rowBorder, { borderTopColor: palette.border }]} onPress={() => setFacOpen(true)}>
              <ShieldCheck size={18} color={palette.secondary} />
              <Text style={[styles.rowLabel, { color: palette.textPrimary, flex: 1 }]}>Rate Faculty (Private to Admin)</Text>
              <ChevronRight size={18} color={palette.textMuted} />
            </TouchableOpacity>
          ) : null}
        </View>

        {referral ? (
          <>
            <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>Refer & Earn Fee Discount</Text>
            <View style={[cardStyle, { padding: 14, gap: 8 }]}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <Text style={{ fontSize: 15, fontWeight: "900", color: palette.primary }}>Code: {referral.code}</Text>
                <Badge label={`${referral.discount_percent}% OFF`} tone="green" />
              </View>
              <Text style={{ fontSize: 12.5, color: palette.textSecondary }}>
                Share your referral code with friends. Used {referral.used_count} time(s).
              </Text>
              <PrimaryButton
                title="Share Code on WhatsApp"
                variant="outline"
                onPress={() => {
                  const msg = `Join Ashwin Coaching Center (Classes 1-12)! Use my referral code ${referral.code} during admission for ${referral.discount_percent}% fee discount.`;
                  void Linking.openURL(`https://wa.me/?text=${encodeURIComponent(msg)}`);
                }}
              />
            </View>
          </>
        ) : null}

        {/* Security & Support */}
        <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>Security & Support</Text>
        <View style={cardStyle}>
          <TouchableOpacity style={styles.row} onPress={() => setPwOpen(true)}>
            <KeyRound size={18} color={palette.primary} />
            <Text style={[styles.rowLabel, { color: palette.textPrimary, flex: 1 }]}>Change Password</Text>
            <ChevronRight size={18} color={palette.textMuted} />
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.row, styles.rowBorder, { borderTopColor: palette.border }]}
            onPress={() => { void Linking.openURL("tel:+919820000000"); }}
          >
            <PhoneCall size={18} color={palette.success} />
            <Text style={[styles.rowLabel, { color: palette.textPrimary, flex: 1 }]}>Contact Ashwin Coaching Office</Text>
            <ChevronRight size={18} color={palette.textMuted} />
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.row, styles.rowBorder, { borderTopColor: palette.border }]}
            onPress={() => setPrivacyOpen(true)}
          >
            <ShieldCheck size={18} color={palette.secondary} />
            <Text style={[styles.rowLabel, { color: palette.textPrimary, flex: 1 }]}>Privacy Policy & Security</Text>
            <ChevronRight size={18} color={palette.textMuted} />
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.row, styles.rowBorder, { borderTopColor: palette.border }]}
            onPress={() => { void checkForManualUpdate(); }}
          >
            <RefreshCw size={18} color={palette.secondary} />
            <Text style={[styles.rowLabel, { color: palette.textPrimary, flex: 1 }]}>Check for App Updates</Text>
            <ChevronRight size={18} color={palette.textMuted} />
          </TouchableOpacity>
        </View>

        {/* Active Sessions */}
        <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>{t("activeSessions")}</Text>
        <View style={cardStyle}>
          {(sessions ?? []).map((s, idx) => (
            <View key={s.id} style={[styles.sessRow, idx > 0 && { borderTopWidth: 1, borderTopColor: palette.border }]}>
              <Smartphone size={18} color={palette.secondary} style={{ marginRight: 10 }} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.sessTitle, { color: palette.textPrimary }]}>{s.device_name}</Text>
                <Text style={[styles.sessSub, { color: palette.textSecondary }]}>
                  {s.client_type.toUpperCase()} · {s.is_current ? "Current device" : "Active"}
                </Text>
              </View>
              {!s.is_current ? (
                <HoldToConfirmButton
                  compact
                  label="Hold Revoke"
                  holdingLabel="Revoking..."
                  onConfirm={() => revokeMut.mutate(s.id)}
                  icon={<Trash2 size={13} color={palette.error} />}
                />
              ) : (
                <Badge label="This phone" tone="green" />
              )}
            </View>
          ))}
        </View>

        <PrimaryButton title={t("signOut")} variant="danger" onPress={handleLogout} style={{ marginTop: 4 }} />
        <PrimaryButton title="Delete My Account" variant="outline" onPress={handleDeleteAccount} style={{ marginTop: 8, borderColor: palette.error }} />
        <View style={styles.footerRow}>
          <ShieldCheck size={13} color={palette.textMuted} />
          <Text style={[styles.footer, { color: palette.textMuted }]}>Ashwin Coaching Center · Student App v1.0.0</Text>
        </View>
      </ScrollView>

      {/* Edit Profile Modal */}
      <Modal visible={editOpen} transparent animationType="slide" onRequestClose={() => setEditOpen(false)}>
        <View style={styles.backdrop}>
          <ScrollView contentContainerStyle={styles.modalScroll} keyboardShouldPersistTaps="handled">
            <View style={[styles.sheet, { backgroundColor: palette.surface }]}>
              <View style={styles.sheetHeader}>
                <Text style={[styles.sheetTitle, { color: palette.textPrimary }]}>Edit Profile</Text>
                <TouchableOpacity onPress={() => setEditOpen(false)}>
                  <X size={20} color={palette.textMuted} />
                </TouchableOpacity>
              </View>

              <Text style={[styles.label, { color: palette.textSecondary }]}>Full Name *</Text>
              <TextInput
                style={[styles.input, { color: palette.textPrimary, borderColor: palette.border, backgroundColor: palette.background }]}
                value={editName}
                onChangeText={setEditName}
                placeholder="Full name"
                placeholderTextColor={palette.textMuted}
              />

              <Text style={[styles.label, { color: palette.textSecondary }]}>Class / Course</Text>
              <View style={styles.gradeChips}>
                {["Class 8", "Class 9", "Class 10", "Class 11 Science", "Class 12 Science", "JEE / NEET"].map((g) => (
                  <TouchableOpacity
                    key={g}
                    style={[
                      styles.gradeChip,
                      { backgroundColor: palette.background, borderColor: palette.border },
                      editGrade === g && { backgroundColor: palette.primary, borderColor: palette.primary },
                    ]}
                    onPress={() => setEditGrade(g)}
                  >
                    <Text style={[styles.gradeChipText, { color: editGrade === g ? colors.white : palette.textSecondary }]}>
                      {g}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={[styles.label, { color: palette.textSecondary }]}>
                Email Address {user.role_code === "student" ? "(Locked)" : ""}
              </Text>
              <TextInput
                style={[
                  styles.input,
                  {
                    color: user.role_code === "student" ? palette.textMuted : palette.textPrimary,
                    borderColor: palette.border,
                    backgroundColor: user.role_code === "student" ? palette.surfaceAlt : palette.background,
                  },
                ]}
                value={editEmail}
                onChangeText={user.role_code === "student" ? undefined : setEditEmail}
                editable={user.role_code !== "student"}
                keyboardType="email-address"
                autoCapitalize="none"
                placeholder="Email"
                placeholderTextColor={palette.textMuted}
              />
              {user.role_code === "student" ? (
                <Text style={{ fontSize: 11.5, color: palette.textMuted, marginTop: 2 }}>
                  Registered student email cannot be changed.
                </Text>
              ) : null}

              <Text style={[styles.label, { color: palette.textSecondary }]}>Mobile Number (10 digits)</Text>
              <TextInput
                style={[styles.input, { color: palette.textPrimary, borderColor: palette.border, backgroundColor: palette.background }]}
                value={editPhone}
                onChangeText={(v) => setEditPhone(v.replace(/\D/g, ""))}
                keyboardType="phone-pad"
                maxLength={10}
                placeholder="98XXXXXXXX"
                placeholderTextColor={palette.textMuted}
              />

              <Text style={[styles.label, { color: palette.textSecondary }]}>Parent / Guardian Name</Text>
              <TextInput
                style={[styles.input, { color: palette.textPrimary, borderColor: palette.border, backgroundColor: palette.background }]}
                value={editParentName}
                onChangeText={setEditParentName}
                placeholder="Parent name"
                placeholderTextColor={palette.textMuted}
              />

              <Text style={[styles.label, { color: palette.textSecondary }]}>Parent Mobile Number</Text>
              <TextInput
                style={[styles.input, { color: palette.textPrimary, borderColor: palette.border, backgroundColor: palette.background }]}
                value={editParentPhone}
                onChangeText={(v) => setEditParentPhone(v.replace(/\D/g, ""))}
                keyboardType="phone-pad"
                maxLength={10}
                placeholder="Parent 10-digit mobile"
                placeholderTextColor={palette.textMuted}
              />

              <Text style={[styles.label, { color: palette.textSecondary }]}>School Name</Text>
              <TextInput
                style={[styles.input, { color: palette.textPrimary, borderColor: palette.border, backgroundColor: palette.background }]}
                value={editSchool}
                onChangeText={setEditSchool}
                placeholder="Your school name"
                placeholderTextColor={palette.textMuted}
              />

              <Text style={[styles.label, { color: palette.textSecondary }]}>Address</Text>
              <TextInput
                style={[styles.input, { color: palette.textPrimary, borderColor: palette.border, backgroundColor: palette.background }]}
                value={editAddress}
                onChangeText={setEditAddress}
                placeholder="Home address"
                placeholderTextColor={palette.textMuted}
              />

              <PrimaryButton
                title="Save Changes"
                loading={profileMut.isPending}
                onPress={() => {
                  if (editName.trim().length < 2) {
                    Alert.alert("Invalid Name", "Name must be at least 2 characters.");
                    return;
                  }
                  if (editPhone.trim() && !/^\d{10}$/.test(editPhone.trim())) {
                    Alert.alert("Invalid Mobile", "Enter a valid 10-digit mobile number.");
                    return;
                  }
                  if (editParentPhone.trim() && !/^\d{10}$/.test(editParentPhone.trim())) {
                    Alert.alert("Invalid Parent Mobile", "Enter a valid 10-digit parent mobile number.");
                    return;
                  }
                  profileMut.mutate({
                    full_name: editName.trim(),
                    ...(user.role_code !== "student"
                      ? { email: editEmail.trim() ? editEmail.trim().toLowerCase() : null }
                      : {}),
                    phone: editPhone.trim() || undefined,
                    grade_name: editGrade,
                    parent_name: editParentName.trim(),
                    parent_phone: editParentPhone.trim(),
                    school_name: editSchool.trim(),
                    address: editAddress.trim(),
                  });
                }}
              />
            </View>
          </ScrollView>
        </View>
      </Modal>

      {/* Change Password Modal */}
      <Modal visible={pwOpen} transparent animationType="slide" onRequestClose={() => setPwOpen(false)}>
        <View style={styles.backdrop}>
          <View style={[styles.sheet, { backgroundColor: palette.surface }]}>
            <View style={styles.sheetHeader}>
              <Text style={[styles.sheetTitle, { color: palette.textPrimary }]}>Change Password</Text>
              <TouchableOpacity onPress={() => setPwOpen(false)}>
                <X size={20} color={palette.textMuted} />
              </TouchableOpacity>
            </View>
            <Text style={[styles.label, { color: palette.textSecondary }]}>Current Password</Text>
            <TextInput
              style={[styles.input, { color: palette.textPrimary, borderColor: palette.border, backgroundColor: palette.background }]}
              value={currPw}
              onChangeText={setCurrPw}
              secureTextEntry
              placeholder="Enter current password"
              placeholderTextColor={palette.textMuted}
            />
            <Text style={[styles.label, { color: palette.textSecondary }]}>New Password</Text>
            <TextInput
              style={[styles.input, { color: palette.textPrimary, borderColor: palette.border, backgroundColor: palette.background }]}
              value={newPw}
              onChangeText={setNewPw}
              secureTextEntry
              placeholder="Minimum 6 characters"
              placeholderTextColor={palette.textMuted}
            />
            <Text style={[styles.label, { color: palette.textSecondary }]}>Confirm New Password</Text>
            <TextInput
              style={[styles.input, { color: palette.textPrimary, borderColor: palette.border, backgroundColor: palette.background }]}
              value={confirmPw}
              onChangeText={setConfirmPw}
              secureTextEntry
              placeholder="Re-enter new password"
              placeholderTextColor={palette.textMuted}
            />
            <PrimaryButton
              title="Update Password"
              loading={pwMut.isPending}
              onPress={() => {
                if (newPw.length < 6) {
                  Alert.alert("Weak Password", "New password must be at least 6 characters.");
                  return;
                }
                if (newPw !== confirmPw) {
                  Alert.alert("Mismatch", "New password and confirm password do not match.");
                  return;
                }
                pwMut.mutate({ current_password: currPw, new_password: newPw });
              }}
            />
          </View>
        </View>
      </Modal>
      {/* Privacy Policy & Security Modal */}
      <Modal visible={privacyOpen} transparent animationType="slide" onRequestClose={() => setPrivacyOpen(false)}>
        <View style={styles.backdrop}>
          <View style={[styles.sheet, { backgroundColor: palette.surface, maxHeight: "80%" }]}>
            <View style={styles.sheetHeader}>
              <Text style={[styles.sheetTitle, { color: palette.textPrimary }]}>Privacy Policy & Security</Text>
              <TouchableOpacity onPress={() => setPrivacyOpen(false)}>
                <X size={20} color={palette.textMuted} />
              </TouchableOpacity>
            </View>
            <ScrollView style={{ marginBottom: 8 }} contentContainerStyle={{ gap: 10 }}>
              <Text style={[styles.rowLabel, { color: palette.textPrimary }]}>1. Data We Collect</Text>
              <Text style={[styles.rowSub, { color: palette.textSecondary, lineHeight: 19 }]}>
                Ashwin Coaching Center collects only the academic and contact information required for admissions, attendance, homework, exam results, and fee receipts (name, class, email, phone, and parent details).
              </Text>
              <Text style={[styles.rowLabel, { color: palette.textPrimary }]}>2. End-to-End Transport & Token Security</Text>
              <Text style={[styles.rowSub, { color: palette.textSecondary, lineHeight: 19 }]}>
                All API traffic is encrypted over HTTPS/TLS. Authentication refresh tokens are stored in hardware-backed SecureStore on your device, and passwords are hashed using Argon2.
              </Text>
              <Text style={[styles.rowLabel, { color: palette.textPrimary }]}>3. Strict Role-Based Access</Text>
              <Text style={[styles.rowSub, { color: palette.textSecondary, lineHeight: 19 }]}>
                Students can only view their own records, attendance, homework, and fee receipts. Parents can only view linked children. Data is never sold or shared with third-party advertisers.
              </Text>
              <Text style={[styles.rowLabel, { color: palette.textPrimary }]}>4. Account & Data Requests</Text>
              <Text style={[styles.rowSub, { color: palette.textSecondary, lineHeight: 19 }]}>
                You can update your profile details or revoke active device sessions anytime from this screen, or contact the Ashwin Coaching Center office for account deletion.
              </Text>
            </ScrollView>
            <PrimaryButton title="Close" onPress={() => setPrivacyOpen(false)} />
          </View>
        </View>
      </Modal>

      {/* Write a Review Modal */}
      <Modal visible={reviewOpen} transparent animationType="slide" onRequestClose={() => setReviewOpen(false)}>
        <View style={styles.backdrop}>
          <View style={[styles.sheet, { backgroundColor: palette.surface }]}>
            <View style={styles.sheetHeader}>
              <Text style={[styles.sheetTitle, { color: palette.textPrimary }]}>Rate Ashwin Coaching</Text>
              <TouchableOpacity onPress={() => setReviewOpen(false)}>
                <X size={20} color={palette.textMuted} />
              </TouchableOpacity>
            </View>
            <Text style={{ fontSize: 12.5, color: palette.textSecondary }}>
              Your review will be published live on the Ashwin Coaching Center website.
            </Text>
            <View style={{ flexDirection: "row", gap: 8, marginVertical: 8 }}>
              {[1, 2, 3, 4, 5].map((star) => (
                <TouchableOpacity
                  key={star}
                  onPress={() => setReviewRating(star)}
                  style={{
                    flex: 1,
                    paddingVertical: 10,
                    borderRadius: 10,
                    alignItems: "center",
                    backgroundColor: reviewRating >= star ? palette.accentLight : palette.background,
                    borderWidth: 1,
                    borderColor: reviewRating >= star ? palette.accent : palette.border,
                  }}
                >
                  <Text style={{ fontWeight: "800", color: reviewRating >= star ? "#92400E" : palette.textMuted }}>{star} ★</Text>
                </TouchableOpacity>
              ))}
            </View>
            <TextInput
              style={[styles.input, { height: 96, textAlignVertical: "top", paddingTop: 10, color: palette.textPrimary, borderColor: palette.border, backgroundColor: palette.background }]}
              multiline
              placeholder="Share your experience with classes, teachers, and app..."
              placeholderTextColor={palette.textMuted}
              value={reviewComment}
              onChangeText={setReviewComment}
            />
            <PrimaryButton
              title="Publish Review"
              loading={reviewMut.isPending}
              onPress={() => {
                if (reviewComment.trim().length < 5) {
                  Alert.alert("Too Short", "Please write at least 5 characters.");
                  return;
                }
                reviewMut.mutate();
              }}
              style={{ marginTop: 10 }}
            />
          </View>
        </View>
      </Modal>

      {/* Private Faculty Rating Modal */}
      <Modal visible={facOpen} transparent animationType="slide" onRequestClose={() => setFacOpen(false)}>
        <View style={styles.backdrop}>
          <View style={[styles.sheet, { backgroundColor: palette.surface }]}>
            <View style={styles.sheetHeader}>
              <Text style={[styles.sheetTitle, { color: palette.textPrimary }]}>Private Faculty Rating</Text>
              <TouchableOpacity onPress={() => setFacOpen(false)}>
                <X size={20} color={palette.textMuted} />
              </TouchableOpacity>
            </View>
            <Text style={{ fontSize: 12, color: palette.textSecondary }}>Only Admin can view this rating.</Text>
            <TextInput
              style={[styles.input, { color: palette.textPrimary, borderColor: palette.border, backgroundColor: palette.background, marginTop: 6 }]}
              placeholder="Teacher Name"
              placeholderTextColor={palette.textMuted}
              value={facTeacher}
              onChangeText={setFacTeacher}
            />
            <TextInput
              style={[styles.input, { color: palette.textPrimary, borderColor: palette.border, backgroundColor: palette.background, marginTop: 6 }]}
              placeholder="Subject (e.g., Physics)"
              placeholderTextColor={palette.textMuted}
              value={facSubject}
              onChangeText={setFacSubject}
            />
            <View style={{ flexDirection: "row", gap: 8, marginVertical: 8 }}>
              {[1, 2, 3, 4, 5].map((star) => (
                <TouchableOpacity
                  key={star}
                  onPress={() => setFacStars(star)}
                  style={{
                    flex: 1,
                    paddingVertical: 9,
                    borderRadius: 10,
                    alignItems: "center",
                    backgroundColor: facStars >= star ? palette.primaryLight : palette.background,
                    borderWidth: 1,
                    borderColor: facStars >= star ? palette.primary : palette.border,
                  }}
                >
                  <Text style={{ fontWeight: "800", color: facStars >= star ? palette.primary : palette.textMuted }}>{star} ★</Text>
                </TouchableOpacity>
              ))}
            </View>
            <TextInput
              style={[styles.input, { height: 80, textAlignVertical: "top", paddingTop: 10, color: palette.textPrimary, borderColor: palette.border, backgroundColor: palette.background }]}
              multiline
              placeholder="Teaching clarity / pace feedback (optional)"
              placeholderTextColor={palette.textMuted}
              value={facNote}
              onChangeText={setFacNote}
            />
            <PrimaryButton
              title="Submit Privately"
              loading={facMut.isPending}
              onPress={() => {
                if (facTeacher.trim().length < 2) {
                  Alert.alert("Teacher Name Required", "Please enter the teacher's name.");
                  return;
                }
                facMut.mutate();
              }}
              style={{ marginTop: 10 }}
            />
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { padding: spacing.lg, gap: spacing.md, paddingBottom: 36 },
  profileCard: { alignItems: "center", paddingVertical: 22 },
  avatar: {
    width: 82,
    height: 82,
    borderRadius: 41,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  avatarImg: { width: 82, height: 82, borderRadius: 41 },
  avatarText: { fontSize: 26, fontWeight: "800", color: colors.white },
  camBadge: {
    position: "absolute",
    right: -2,
    bottom: -2,
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  name: { fontSize: 20, fontWeight: "800" },
  meta: { fontSize: 13, marginTop: 3 },
  badges: { flexDirection: "row", gap: 8, marginTop: 12 },
  editChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 14,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radii.full,
    borderWidth: 1,
  },
  editChipText: { fontSize: 13, fontWeight: "700" },
  sectionTitle: { fontSize: 15, fontWeight: "800", marginTop: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 },
  rowBorder: { borderTopWidth: 1 },
  rowLabel: { fontSize: 14, fontWeight: "700" },
  rowSub: { fontSize: 12, marginTop: 1 },
  sessRow: { flexDirection: "row", alignItems: "center", paddingVertical: 10 },
  sessTitle: { fontSize: 14, fontWeight: "700" },
  sessSub: { fontSize: 12, marginTop: 2 },
  footerRow: { flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 6, marginTop: 4 },
  footer: { textAlign: "center", fontSize: 12 },
  backdrop: { flex: 1, backgroundColor: "rgba(15,23,42,0.5)", justifyContent: "flex-end" },
  modalScroll: { flexGrow: 1, justifyContent: "flex-end" },
  sheet: { borderTopLeftRadius: radii.xl, borderTopRightRadius: radii.xl, padding: spacing.xl, gap: 8 },
  gradeChips: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 4 },
  gradeChip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: radii.full, borderWidth: 1 },
  gradeChipText: { fontSize: 12, fontWeight: "600" },
  sheetHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 4 },
  sheetTitle: { fontSize: 18, fontWeight: "800" },
  label: { fontSize: 12, fontWeight: "700", marginTop: 4 },
  input: { borderWidth: 1.5, borderRadius: radii.md, height: 46, paddingHorizontal: 12, fontSize: 14, fontWeight: "600", marginBottom: 4 },
});
