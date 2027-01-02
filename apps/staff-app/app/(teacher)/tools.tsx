import React from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { Award, BookOpen, CalendarDays, CheckSquare, ChevronRight, FileText, HelpCircle } from "lucide-react-native";
import { Card } from "@/components/ui/Primitives";
import { useThemeColors } from "@/hooks/useThemeColors";
import { colors, radii, spacing } from "@/theme/tokens";

const TEACHER_TOOLS = [
  {
    title: "Homework & Grading",
    sub: "Assign daily homework, review submissions & give marks",
    icon: FileText,
    href: "/staff-tools/homework",
    tone: colors.primaryLight,
    fg: colors.primary,
  },
  {
    title: "Study Materials",
    sub: "Upload PDFs, worksheets, recorded video links & notes",
    icon: BookOpen,
    href: "/staff-tools/materials",
    tone: colors.secondaryLight,
    fg: colors.secondary,
  },
  {
    title: "Exams & Marks Entry",
    sub: "Create tests & enter student marks with Absent toggle",
    icon: Award,
    href: "/staff-tools/exams",
    tone: colors.accentLight,
    fg: "#92400E",
  },
  {
    title: "Timed MCQ Quizzes",
    sub: "Publish timed online MCQ tests with instant auto-result",
    icon: CheckSquare,
    href: "/staff-tools/quizzes",
    tone: colors.primaryLight,
    fg: colors.primary,
  },
  {
    title: "Student Doubts Inbox",
    sub: "Resolve open student questions across your batches",
    icon: HelpCircle,
    href: "/staff-tools/doubts",
    tone: colors.errorLight,
    fg: colors.error,
  },
  {
    title: "Syllabus Tracker",
    sub: "Track chapter progress & mark completed topics",
    icon: CheckSquare,
    href: "/staff-tools/syllabus",
    tone: colors.successLight,
    fg: colors.success,
  },
  {
    title: "Leave Requests",
    sub: "Apply for leave & check approval status",
    icon: CalendarDays,
    href: "/(teacher)/leave",
    tone: colors.primaryLight,
    fg: colors.primary,
  },
] as const;

export default function TeacherToolsScreen() {
  const palette = useThemeColors();
  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View>
          <Text style={[styles.title, { color: palette.textPrimary }]}>Teaching Workspace</Text>
          <Text style={[styles.sub, { color: palette.textSecondary }]}>Academics, grading, study content & student doubts</Text>
        </View>

        <Card style={{ paddingVertical: 4 }}>
          {TEACHER_TOOLS.map((item, idx) => {
            const Icon = item.icon;
            return (
              <TouchableOpacity
                key={item.href}
                style={[styles.row, idx > 0 && { borderTopWidth: 1, borderTopColor: palette.border }]}
                onPress={() => router.push(item.href)}
                activeOpacity={0.75}
              >
                <View style={[styles.iconBox, { backgroundColor: item.tone }]}>
                  <Icon size={20} color={item.fg} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.itemTitle, { color: palette.textPrimary }]}>{item.title}</Text>
                  <Text style={[styles.itemSub, { color: palette.textSecondary }]}>{item.sub}</Text>
                </View>
                <ChevronRight size={18} color={palette.textMuted} />
              </TouchableOpacity>
            );
          })}
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  scroll: { padding: spacing.lg, gap: spacing.md },
  title: { fontSize: 22, fontWeight: "800", color: colors.primary },
  sub: { fontSize: 13, color: colors.textMuted, marginTop: 2 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 14 },
  border: { borderTopWidth: 1, borderTopColor: colors.border },
  iconBox: { width: 42, height: 42, borderRadius: radii.md, alignItems: "center", justifyContent: "center" },
  itemTitle: { fontSize: 15, fontWeight: "700", color: colors.textPrimary },
  itemSub: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
});
