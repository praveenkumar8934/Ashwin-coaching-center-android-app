import { Redirect, Tabs } from "expo-router";
import { BookOpen, CalendarCheck, LayoutDashboard, User } from "lucide-react-native";
import { GlidingTabBar } from "@/components/ui/Motion";
import { getDashboardRouteForRole } from "@/services/api";
import { useAuthStore } from "@/store/authStore";
import { useThemeColors } from "@/hooks/useThemeColors";

export default function ParentTabLayout() {
  const user = useAuthStore((s) => s.user);
  const palette = useThemeColors();
  if (!user) {
    return <Redirect href="/(auth)/login" />;
  }
  if (user.role_code !== "parent") {
    return <Redirect href={getDashboardRouteForRole(user.role_code) as never} />;
  }
  return (
    <Tabs
      tabBar={(props) => <GlidingTabBar {...props} />}
      screenOptions={{
        headerShown: false,
        animation: "shift",
        tabBarActiveTintColor: palette.primary,
        tabBarInactiveTintColor: palette.textMuted,
        tabBarStyle: {
          borderTopColor: palette.border,
          backgroundColor: palette.surface,
          height: 66,
          paddingBottom: 9,
          paddingTop: 5,
          elevation: 8,
          shadowColor: "#0F172A",
          shadowOffset: { width: 0, height: -2 },
          shadowOpacity: 0.06,
          shadowRadius: 8,
        },
        tabBarLabelStyle: { fontSize: 11, fontWeight: "700" },
      }}
    >
      <Tabs.Screen name="index" options={{ title: "Child", tabBarIcon: ({ color, size }) => <LayoutDashboard size={size} color={color} /> }} />
      <Tabs.Screen name="attendance" options={{ title: "Attendance", tabBarIcon: ({ color, size }) => <CalendarCheck size={size} color={color} /> }} />
      <Tabs.Screen name="academics" options={{ title: "Academics", tabBarIcon: ({ color, size }) => <BookOpen size={size} color={color} /> }} />
      <Tabs.Screen name="account" options={{ title: "Profile", tabBarIcon: ({ color, size }) => <User size={size} color={color} /> }} />
      <Tabs.Screen name="leave" options={{ href: null, tabBarItemStyle: { display: "none" } }} />
      <Tabs.Screen name="alerts" options={{ href: null, tabBarItemStyle: { display: "none" } }} />
    </Tabs>
  );
}
