import React, { useMemo, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { ChevronLeft, ChevronRight } from "lucide-react-native";
import { FadeInSlide } from "@/components/ui/Motion";
import { Badge, Card } from "@/components/ui/Primitives";
import { useThemeColors } from "@/hooks/useThemeColors";
import { colors, radii, spacing } from "@/theme/tokens";

export interface AttendanceRecordItem {
  id: string;
  attendance_date: string; // YYYY-MM-DD
  status: "present" | "absent" | "late" | string;
}

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function AttendanceCalendar({ records }: { records: AttendanceRecordItem[] }) {
  const palette = useThemeColors();
  const isDark = palette.background !== colors.background;
  const initialDate = useMemo(() => {
    if (records.length > 0) {
      const latest = records[0].attendance_date;
      const [y, m] = latest.split("-").map(Number);
      if (y && m) return new Date(y, m - 1, 1);
    }
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  }, [records]);

  const [viewDate, setViewDate] = useState<Date>(initialDate);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);

  const year = viewDate.getFullYear();
  const month = viewDate.getMonth(); // 0-indexed
  const monthPrefix = `${year}-${String(month + 1).padStart(2, "0")}`;

  const recordByDate = useMemo(() => {
    const map = new Map<string, AttendanceRecordItem>();
    for (const r of records) {
      map.set(r.attendance_date, r);
    }
    return map;
  }, [records]);

  const monthRecords = useMemo(
    () => records.filter((r) => r.attendance_date.startsWith(monthPrefix)),
    [records, monthPrefix]
  );

  const summary = useMemo(() => {
    let present = 0;
    let absent = 0;
    let late = 0;
    for (const r of monthRecords) {
      if (r.status === "present") present += 1;
      else if (r.status === "absent") absent += 1;
      else if (r.status === "late") late += 1;
    }
    const total = present + absent + late;
    const pct = total > 0 ? Math.round(((present + late) / total) * 100) : 0;
    return { present, absent, late, total, pct };
  }, [monthRecords]);

  const calendarCells = useMemo(() => {
    const firstDay = new Date(year, month, 1);
    // Monday-first offset: Sun(0) -> 6, Mon(1) -> 0, ...
    const startOffset = (firstDay.getDay() + 6) % 7;
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: Array<{ day: number | null; dateStr: string | null }> = [];
    for (let i = 0; i < startOffset; i += 1) {
      cells.push({ day: null, dateStr: null });
    }
    for (let d = 1; d <= daysInMonth; d += 1) {
      const dateStr = `${monthPrefix}-${String(d).padStart(2, "0")}`;
      cells.push({ day: d, dateStr });
    }
    return cells;
  }, [year, month, monthPrefix]);

  const changeMonth = (delta: number) => {
    setSelectedDay(null);
    setViewDate(new Date(year, month + delta, 1));
  };

  const selectedRecord = selectedDay ? recordByDate.get(selectedDay) : null;

  return (
    <FadeInSlide index={0} style={{ gap: 12 }}>
      <Card>
        {/* Month Switcher */}
        <View style={styles.monthHeader}>
          <TouchableOpacity style={[styles.navBtn, { backgroundColor: palette.surfaceAlt }]} onPress={() => changeMonth(-1)}>
            <ChevronLeft size={18} color={palette.secondary} />
          </TouchableOpacity>
          <View style={{ alignItems: "center" }}>
            <Text style={[styles.monthTitle, { color: palette.textPrimary }]}>{MONTH_NAMES[month]} {year}</Text>
            <Text style={[styles.monthSub, { color: palette.textSecondary }]}>
              {summary.total > 0 ? `${summary.pct}% attendance (${summary.total} days)` : "No records this month"}
            </Text>
          </View>
          <TouchableOpacity style={[styles.navBtn, { backgroundColor: palette.surfaceAlt }]} onPress={() => changeMonth(1)}>
            <ChevronRight size={18} color={palette.secondary} />
          </TouchableOpacity>
        </View>

        {/* Monthly Summary Pills */}
        <View style={styles.summaryRow}>
          <View style={[styles.statPill, { backgroundColor: palette.successLight }]}>
            <Text style={[styles.statNum, { color: isDark ? "#86EFAC" : "#166534" }]}>{summary.present}</Text>
            <Text style={[styles.statLbl, { color: isDark ? "#86EFAC" : "#166534" }]}>Present</Text>
          </View>
          <View style={[styles.statPill, { backgroundColor: palette.errorLight }]}>
            <Text style={[styles.statNum, { color: isDark ? "#FCA5A5" : "#991B1B" }]}>{summary.absent}</Text>
            <Text style={[styles.statLbl, { color: isDark ? "#FCA5A5" : "#991B1B" }]}>Absent</Text>
          </View>
          <View style={[styles.statPill, { backgroundColor: palette.accentLight }]}>
            <Text style={[styles.statNum, { color: isDark ? "#FCD34D" : "#92400E" }]}>{summary.late}</Text>
            <Text style={[styles.statLbl, { color: isDark ? "#FCD34D" : "#92400E" }]}>Late</Text>
          </View>
        </View>

        {/* Weekday Headers */}
        <View style={styles.weekRow}>
          {WEEKDAYS.map((w) => (
            <Text key={w} style={[styles.weekText, { color: palette.textMuted }]}>{w}</Text>
          ))}
        </View>

        {/* Day Grid */}
        <View style={styles.grid}>
          {calendarCells.map((cell, idx) => {
            if (!cell.day || !cell.dateStr) {
              return <View key={`empty-${idx}`} style={styles.cell} />;
            }
            const rec = recordByDate.get(cell.dateStr);
            const isSelected = selectedDay === cell.dateStr;
            const bg =
              rec?.status === "present"
                ? palette.successLight
                : rec?.status === "absent"
                  ? palette.errorLight
                  : rec?.status === "late"
                    ? palette.accentLight
                    : palette.surfaceAlt;
            const fg =
              rec?.status === "present"
                ? (isDark ? "#86EFAC" : "#166534")
                : rec?.status === "absent"
                  ? (isDark ? "#FCA5A5" : "#991B1B")
                  : rec?.status === "late"
                    ? (isDark ? "#FCD34D" : "#92400E")
                    : palette.textSecondary;

            return (
              <TouchableOpacity
                key={cell.dateStr}
                style={[styles.cell, { backgroundColor: bg, borderColor: palette.surface }, isSelected && [styles.cellSelected, { borderColor: palette.secondary }]]}
                onPress={() => setSelectedDay(cell.dateStr)}
                activeOpacity={0.75}
              >
                <View style={styles.dayNumWrap}>
                  <Text style={[styles.dayNum, { color: fg }]}>{cell.day}</Text>
                </View>
                {rec ? <View style={[styles.dot, { backgroundColor: fg }]} /> : null}
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Legend */}
        <View style={[styles.legendRow, { borderTopColor: palette.border }]}>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: palette.success }]} />
            <Text style={[styles.legendText, { color: palette.textSecondary }]}>Present</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: palette.error }]} />
            <Text style={[styles.legendText, { color: palette.textSecondary }]}>Absent</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: palette.accent }]} />
            <Text style={[styles.legendText, { color: palette.textSecondary }]}>Late</Text>
          </View>
        </View>
      </Card>

      {selectedDay ? (
        <Card style={styles.detailCard}>
          <Text style={[styles.detailDate, { color: palette.textPrimary }]}>{selectedDay}</Text>
          <Badge
            label={selectedRecord ? selectedRecord.status.toUpperCase() : "NO CLASS / UNMARKED"}
            tone={
              selectedRecord?.status === "present"
                ? "green"
                : selectedRecord?.status === "absent"
                  ? "red"
                  : selectedRecord?.status === "late"
                    ? "amber"
                    : "slate"
            }
          />
        </Card>
      ) : null}

      {/* Monthly Log List */}
      <Card>
        <Text style={[styles.logTitle, { color: palette.textPrimary }]}>{MONTH_NAMES[month]} Log</Text>
        {monthRecords.length === 0 ? (
          <Text style={[styles.emptyMonth, { color: palette.textMuted }]}>No attendance marked in {MONTH_NAMES[month]} {year}.</Text>
        ) : (
          monthRecords.map((rec, idx) => (
            <View key={rec.id} style={[styles.logRow, idx > 0 && { borderTopWidth: 1, borderTopColor: palette.border }]}>
              <Text style={[styles.logDate, { color: palette.textPrimary }]}>{rec.attendance_date}</Text>
              <Badge
                label={rec.status.toUpperCase()}
                tone={rec.status === "present" ? "green" : rec.status === "absent" ? "red" : "amber"}
              />
            </View>
          ))
        )}
      </Card>
    </FadeInSlide>
  );
}

const styles = StyleSheet.create({
  monthHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 12 },
  navBtn: { width: 36, height: 36, borderRadius: radii.md, backgroundColor: colors.surfaceAlt, alignItems: "center", justifyContent: "center" },
  monthTitle: { fontSize: 16, fontWeight: "800", color: colors.primary },
  monthSub: { fontSize: 11, color: colors.textMuted, marginTop: 2 },
  summaryRow: { flexDirection: "row", gap: 8, marginBottom: 14 },
  statPill: { flex: 1, borderRadius: radii.md, paddingVertical: 8, alignItems: "center" },
  statNum: { fontSize: 16, fontWeight: "800" },
  statLbl: { fontSize: 11, fontWeight: "700", marginTop: 1 },
  weekRow: { flexDirection: "row", marginBottom: 6 },
  weekText: { flex: 1, textAlign: "center", fontSize: 11, fontWeight: "700", color: colors.textMuted },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  cell: {
    width: `${100 / 7}%`,
    height: 46,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
    borderWidth: 2,
    padding: 0,
  },
  cellSelected: { borderColor: colors.primary },
  dayNumWrap: { flex: 1, width: "100%", alignItems: "center", justifyContent: "center" },
  dayNum: { fontSize: 13, fontWeight: "700", lineHeight: 16, includeFontPadding: false, textAlign: "center" },
  dot: { position: "absolute", bottom: 4, alignSelf: "center", width: 5, height: 5, borderRadius: 2.5 },
  legendRow: { flexDirection: "row", justifyContent: "center", gap: 16, marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.border },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 5 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { fontSize: 11, fontWeight: "600", color: colors.textSecondary },
  detailCard: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  detailDate: { fontSize: 14, fontWeight: "800", color: colors.textPrimary },
  logTitle: { fontSize: 14, fontWeight: "800", color: colors.textPrimary, marginBottom: 8 },
  emptyMonth: { fontSize: 13, color: colors.textMuted, paddingVertical: 8 },
  logRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 9 },
  logBorder: { borderTopWidth: 1, borderTopColor: colors.border },
  logDate: { fontSize: 13, fontWeight: "700", color: colors.textPrimary },
});
