import React from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import {
  BarChart3,
  BookOpen,
  CalendarCheck,
  CalendarDays,
  CheckSquare,
  ChevronRight,
  FileText,
  HelpCircle,
  Image as ImageIcon,
  Megaphone,
  MessageCircle,
  Receipt,
  Send,
  Settings,
  ShieldCheck,
  User,
  UserPlus,
} from "lucide-react-native";
import { Card } from "@/components/ui/Primitives";
import { useThemeColors } from "@/hooks/useThemeColors";
import { colors, spacing } from "@/theme/tokens";

const ITEMS = [
  { title: "Homework & Grading", sub: "Assign batch homework, review & grade submissions", icon: FileText, href: "/staff-tools/homework", tone: colors.primaryLight, fg: colors.primary },
  { title: "Admin AI Assistant", sub: "Ask AI about attendance, fees, enquiries & daily metrics", icon: ShieldCheck, href: "/(admin)/ai-assistant", tone: colors.primaryLight, fg: colors.primary },
  { title: "Study Materials", sub: "Publish PDFs, worksheets & video lessons", icon: BookOpen, href: "/staff-tools/materials", tone: colors.secondaryLight, fg: colors.secondary },
  { title: "Timed MCQ Quizzes", sub: "Publish timed online MCQ tests with instant auto-result", icon: CheckSquare, href: "/staff-tools/quizzes", tone: colors.primaryLight, fg: colors.primary },
  { title: "Student Doubts Inbox", sub: "Review and answer open student academic doubts", icon: HelpCircle, href: "/staff-tools/doubts", tone: colors.errorLight, fg: colors.error },
  { title: "Syllabus Tracker", sub: "Track chapter progress & mark completed topics", icon: CheckSquare, href: "/staff-tools/syllabus", tone: colors.successLight, fg: colors.success },
  { title: "Announcements & Notices", sub: "Broadcast notices & holiday alerts to all users", icon: Megaphone, href: "/(admin)/announcements", tone: colors.primaryLight, fg: colors.primary },
  { title: "Targeted Push Alerts", sub: "Send notifications to students, parents, teachers or batches", icon: Send, href: "/(admin)/send-notification", tone: colors.secondaryLight, fg: colors.secondary },
  { title: "Enquiries & Admissions", sub: "Track leads & approve student/teacher requests", icon: UserPlus, href: "/(admin)/enquiries", tone: colors.accentLight, fg: "#92400E" },
  { title: "Leave Approvals", sub: "Approve or reject student & teacher leave requests", icon: CalendarCheck, href: "/(admin)/leaves", tone: colors.successLight, fg: colors.success },
  { title: "Reports & Analytics", sub: "Admissions, attendance, revenue & CSV/PDF export", icon: BarChart3, href: "/(admin)/reports", tone: colors.primaryLight, fg: colors.primary },
  { title: "Communication Hub", sub: "WhatsApp, Call & Contact Directory for parents & staff", icon: MessageCircle, href: "/(admin)/communication", tone: colors.successLight, fg: colors.success },
  { title: "Gallery & Toppers", sub: "Manage campus photos, events & achievement toppers", icon: ImageIcon, href: "/(admin)/gallery", tone: colors.accentLight, fg: "#92400E" },
  { title: "Calendar & Events", sub: "Academic calendar, holidays, PTMs & fee due dates", icon: CalendarDays, href: "/(admin)/events", tone: colors.secondaryLight, fg: colors.secondary },
  { title: "Expenses & Cashflow", sub: "Log institute rent, salaries, printing & outgoings", icon: Receipt, href: "/(admin)/expenses", tone: colors.errorLight, fg: colors.error },
  { title: "Admin & Access Control", sub: "Create admin/staff roles, manage access & audit logs", icon: ShieldCheck, href: "/(admin)/access-control", tone: colors.primaryLight, fg: colors.primary },
  { title: "Institute Settings", sub: "Institute name, support contact, attendance & backup", icon: Settings, href: "/(admin)/settings", tone: colors.secondaryLight, fg: colors.secondary },
  { title: "My Profile & App Theme", sub: "Dark mode, language, password & account settings", icon: User, href: "/(admin)/account", tone: colors.primaryLight, fg: colors.primary },
] as const;

export default function AdminManageHub() {
  const palette = useThemeColors();
  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={[styles.title, { color: palette.textPrimary }]}>More & Operations</Text>
        <Text style={[styles.sub, { color: palette.textSecondary }]}>Complete 20-Module Institute Control Center</Text>

        <View style={{ gap: 10, marginTop: 8 }}>
          {ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <TouchableOpacity key={item.href} activeOpacity={0.82} onPress={() => router.push(item.href as never)}>
                <Card style={styles.row}>
                  <View style={[styles.iconBox, { backgroundColor: item.tone }]}>
                    <Icon size={20} color={item.fg} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.rowTitle, { color: palette.textPrimary }]}>{item.title}</Text>
                    <Text style={[styles.rowSub, { color: palette.textSecondary }]}>{item.sub}</Text>
                  </View>
                  <ChevronRight size={18} color={palette.textMuted} />
                </Card>
              </TouchableOpacity>
            );
          })}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { padding: spacing.lg, gap: 6, paddingBottom: 32 },
  title: { fontSize: 22, fontWeight: "800" },
  sub: { fontSize: 13 },
  row: { flexDirection: "row", alignItems: "center", gap: 14, padding: 14 },
  iconBox: { width: 44, height: 44, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  rowTitle: { fontSize: 15, fontWeight: "800" },
  rowSub: { fontSize: 12, marginTop: 2 },
});
