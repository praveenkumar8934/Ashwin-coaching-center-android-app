import { Tabs } from "expo-router";
import { Bell, Briefcase, CalendarDays, ClipboardCheck, LayoutDashboard, User } from "lucide-react-native";
import { colors } from "@/theme/tokens";

export default function TeacherTabLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: {
          borderTopColor: colors.border,
          backgroundColor: colors.surface,
          height: 64,
          paddingBottom: 8,
          paddingTop: 4,
        },
        tabBarLabelStyle: { fontSize: 11, fontWeight: "700" },
      }}
    >
      <Tabs.Screen name="index" options={{ title: "Today", tabBarIcon: ({ color, size }) => <LayoutDashboard size={size} color={color} /> }} />
      <Tabs.Screen name="attendance/index" options={{ title: "Attendance", tabBarIcon: ({ color, size }) => <ClipboardCheck size={size} color={color} /> }} />
      <Tabs.Screen name="tools" options={{ title: "Tools", tabBarIcon: ({ color, size }) => <Briefcase size={size} color={color} /> }} />
      <Tabs.Screen name="leave" options={{ title: "Leave", tabBarIcon: ({ color, size }) => <CalendarDays size={size} color={color} /> }} />
      <Tabs.Screen name="alerts" options={{ title: "Alerts", tabBarIcon: ({ color, size }) => <Bell size={size} color={color} /> }} />
      <Tabs.Screen name="account" options={{ title: "Profile", tabBarIcon: ({ color, size }) => <User size={size} color={color} /> }} />

      {/* Hidden nested route for 1-tap attendance marking */}
      <Tabs.Screen name="attendance/[batchId]" options={{ href: null }} />
    </Tabs>
  );
}
