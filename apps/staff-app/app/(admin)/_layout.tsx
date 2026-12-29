import { Redirect, Tabs } from "expo-router";
import { Banknote, BookOpenCheck, Grid2x2, Home, User, Users } from "lucide-react-native";
import { GlidingTabBar } from "@/components/ui/Motion";
import { useAuthStore } from "@/store/authStore";
import { useThemeColors } from "@/hooks/useThemeColors";

const ADMIN_ROLES = new Set(["owner", "admin", "accountant", "receptionist"]);

export default function AdminTabLayout() {
  const user = useAuthStore((s) => s.user);
  const palette = useThemeColors();
  if (!user) {
    return <Redirect href="/(auth)/login" />;
  }
  if (!ADMIN_ROLES.has(user.role_code)) {
    return <Redirect href={user.role_code === "teacher" ? "/(teacher)" : "/(auth)/login"} />;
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
      <Tabs.Screen
        name="index"
        options={{ title: "Home", tabBarIcon: ({ color, size }) => <Home size={size} color={color} /> }}
      />
      <Tabs.Screen
        name="people"
        options={{ title: "People", tabBarIcon: ({ color, size }) => <Users size={size} color={color} /> }}
      />
      <Tabs.Screen
        name="classes"
        options={{ title: "Classes", tabBarIcon: ({ color, size }) => <BookOpenCheck size={size} color={color} /> }}
      />
      <Tabs.Screen
        name="fees"
        options={{ title: "Fees", tabBarIcon: ({ color, size }) => <Banknote size={size} color={color} /> }}
      />
      <Tabs.Screen
        name="manage"
        options={{ title: "More", tabBarIcon: ({ color, size }) => <Grid2x2 size={size} color={color} /> }}
      />
      <Tabs.Screen
        name="account"
        options={{ title: "Profile", tabBarIcon: ({ color, size }) => <User size={size} color={color} /> }}
      />

      {/* Hidden nested routes navigated from tabs/cards */}
      <Tabs.Screen name="alerts" options={{ href: null, tabBarItemStyle: { display: "none" } }} />
      <Tabs.Screen name="students/index" options={{ href: null, tabBarItemStyle: { display: "none" } }} />
      <Tabs.Screen name="students/new" options={{ href: null, tabBarItemStyle: { display: "none" } }} />
      <Tabs.Screen name="students/[id]" options={{ href: null, tabBarItemStyle: { display: "none" } }} />
      <Tabs.Screen name="parents" options={{ href: null, tabBarItemStyle: { display: "none" } }} />
      <Tabs.Screen name="teachers" options={{ href: null, tabBarItemStyle: { display: "none" } }} />
      <Tabs.Screen name="teacher-attendance" options={{ href: null, tabBarItemStyle: { display: "none" } }} />
      <Tabs.Screen name="batches" options={{ href: null, tabBarItemStyle: { display: "none" } }} />
      <Tabs.Screen name="timetable" options={{ href: null, tabBarItemStyle: { display: "none" } }} />
      <Tabs.Screen name="enquiries" options={{ href: null, tabBarItemStyle: { display: "none" } }} />
      <Tabs.Screen name="announcements" options={{ href: null, tabBarItemStyle: { display: "none" } }} />
      <Tabs.Screen name="leaves" options={{ href: null, tabBarItemStyle: { display: "none" } }} />
      <Tabs.Screen name="expenses" options={{ href: null, tabBarItemStyle: { display: "none" } }} />
      <Tabs.Screen name="audit-logs" options={{ href: null, tabBarItemStyle: { display: "none" } }} />
      <Tabs.Screen name="send-notification" options={{ href: null, tabBarItemStyle: { display: "none" } }} />
      <Tabs.Screen name="reports" options={{ href: null, tabBarItemStyle: { display: "none" } }} />
      <Tabs.Screen name="communication" options={{ href: null, tabBarItemStyle: { display: "none" } }} />
      <Tabs.Screen name="gallery" options={{ href: null, tabBarItemStyle: { display: "none" } }} />
      <Tabs.Screen name="events" options={{ href: null, tabBarItemStyle: { display: "none" } }} />
      <Tabs.Screen name="access-control" options={{ href: null, tabBarItemStyle: { display: "none" } }} />
      <Tabs.Screen name="ai-assistant" options={{ href: null, tabBarItemStyle: { display: "none" } }} />
      <Tabs.Screen name="settings" options={{ href: null, tabBarItemStyle: { display: "none" } }} />
    </Tabs>
  );
}
