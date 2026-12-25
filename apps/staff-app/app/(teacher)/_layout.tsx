import { Redirect, Tabs } from "expo-router";
import { Bell, Briefcase, CalendarDays, ClipboardCheck, LayoutDashboard, User } from "lucide-react-native";
import { TeacherApprovalGate } from "@/components/TeacherApprovalGate";
import { GlidingTabBar } from "@/components/ui/Motion";
import { useAuthStore } from "@/store/authStore";
import { useThemeColors } from "@/hooks/useThemeColors";

export default function TeacherTabLayout() {
  const user = useAuthStore((s) => s.user);
  const admissionStatus = user?.admission_status;
  const palette = useThemeColors();
  if (!user) {
    return <Redirect href="/(auth)/login" />;
  }
  if (admissionStatus && admissionStatus !== "approved") {
    return <TeacherApprovalGate />;
  }
  return (
    <Tabs
      tabBar={(props) => <GlidingTabBar {...props} />}
      screenOptions={{
        headerShown: false,
        animation: "fade",
        sceneStyle: { backgroundColor: palette.background },
        tabBarActiveTintColor: palette.primary,
        tabBarInactiveTintColor: palette.textMuted,
        tabBarStyle: {
          borderTopColor: palette.border,
          backgroundColor: palette.surface,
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
      <Tabs.Screen name="account" options={{ title: "Profile", tabBarIcon: ({ color, size }) => <User size={size} color={color} /> }} />

      {/* Hidden nested routes navigated from tools/header */}
      <Tabs.Screen name="leave" options={{ href: null, tabBarItemStyle: { display: "none" } }} />
      <Tabs.Screen name="alerts" options={{ href: null, tabBarItemStyle: { display: "none" } }} />
      <Tabs.Screen name="attendance/[batchId]" options={{ href: null, tabBarItemStyle: { display: "none" } }} />
    </Tabs>
  );
}
