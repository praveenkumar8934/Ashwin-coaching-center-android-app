import React from "react";
import { SafeAreaView, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { router } from "expo-router";
import {
  Award,
  Banknote,
  BookOpen,
  CalendarCheck,
  CheckSquare,
  ChevronRight,
  FileText,
  HelpCircle,
  Layers,
  Megaphone,
  Receipt,
  Send,
  ShieldCheck,
  UserPlus,
  Users,
} from "lucide-react-native";
import { Card } from "@/components/ui/Primitives";
import { colors, spacing } from "@/theme/tokens";

const ITEMS = [
  { title: "Fees & Collection Report", sub: "Online vs offline collections, dues & receipts", icon: Banknote, href: "/(admin)/fees", tone: colors.successLight, fg: colors.success },
  { title: "Expenses & Cashflow", sub: "Log institute rent, salaries, printing & outgoings", icon: Receipt, href: "/(admin)/expenses", tone: colors.errorLight, fg: colors.error },
  { title: "Exams & Publish Results", sub: "Create exams, enter marks & publish report cards", icon: Award, href: "/staff-tools/exams", tone: colors.accentLight, fg: "#92400E" },
  { title: "Homework & Grading", sub: "Assign batch homework, review & grade submissions", icon: FileText, href: "/staff-tools/homework", tone: colors.primaryLight, fg: colors.primary },
  { title: "Study Materials", sub: "Publish PDFs, worksheets & recorded video lessons", icon: BookOpen, href: "/staff-tools/materials", tone: colors.secondaryLight, fg: colors.secondary },
  { title: "Student Doubts Inbox", sub: "Review and answer open student academic doubts", icon: HelpCircle, href: "/staff-tools/doubts", tone: colors.errorLight, fg: colors.error },
  { title: "Syllabus Tracker", sub: "Track chapter progress & mark completed topics", icon: CheckSquare, href: "/staff-tools/syllabus", tone: colors.successLight, fg: colors.success },
  { title: "Teachers & Faculty", sub: "Add faculty, view codes & assigned batches", icon: Users, href: "/(admin)/teachers", tone: colors.primaryLight, fg: colors.primary },
  { title: "Batches & Classes", sub: "Create tuition & JEE/NEET batches, see occupancy", icon: Layers, href: "/(admin)/batches", tone: colors.secondaryLight, fg: colors.secondary },
  { title: "Enquiries & Admissions", sub: "Track leads & 1-tap convert to student", icon: UserPlus, href: "/(admin)/enquiries", tone: colors.accentLight, fg: "#92400E" },
  { title: "Announcements", sub: "Broadcast notices & push alerts to all users", icon: Megaphone, href: "/(admin)/announcements", tone: colors.primaryLight, fg: colors.primary },
  { title: "Targeted Push Alerts", sub: "Send notifications to students, parents, teachers or batches", icon: Send, href: "/(admin)/send-notification", tone: colors.secondaryLight, fg: colors.secondary },
  { title: "Leave Approvals", sub: "Approve or reject pending leave requests", icon: CalendarCheck, href: "/(admin)/leaves", tone: colors.successLight, fg: colors.success },
  { title: "Audit Trail & Logs", sub: "View security & sensitive operational action logs", icon: ShieldCheck, href: "/(admin)/audit-logs", tone: colors.primaryLight, fg: colors.primary },
] as const;

export default function AdminManageHub() {
  return (
    <SafeAreaView style={styles.root}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.title}>Institute Operations</Text>
        <Text style={styles.sub}>Live Neon PostgreSQL management modules</Text>

        <View style={{ gap: 12, marginTop: 8 }}>
          {ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <TouchableOpacity key={item.href} activeOpacity={0.82} onPress={() => router.push(item.href as never)}>
                <Card style={styles.row}>
                  <View style={[styles.iconBox, { backgroundColor: item.tone }]}>
                    <Icon size={20} color={item.fg} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowTitle}>{item.title}</Text>
                    <Text style={styles.rowSub}>{item.sub}</Text>
                  </View>
                  <ChevronRight size={18} color={colors.textMuted} />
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
  root: { flex: 1, backgroundColor: colors.background },
  scroll: { padding: spacing.lg, gap: 6, paddingBottom: 32 },
  title: { fontSize: 22, fontWeight: "800", color: colors.textPrimary },
  sub: { fontSize: 13, color: colors.textSecondary },
  row: { flexDirection: "row", alignItems: "center", gap: 14, padding: 16 },
  iconBox: { width: 44, height: 44, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  rowTitle: { fontSize: 15, fontWeight: "800", color: colors.textPrimary },
  rowSub: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
});
