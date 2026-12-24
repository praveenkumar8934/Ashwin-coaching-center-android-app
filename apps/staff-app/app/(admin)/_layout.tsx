import { Tabs } from "expo-router";
import { Bell, GraduationCap, Grid2x2, LayoutDashboard, User } from "lucide-react-native";
import { colors } from "@/theme/tokens";

export default function AdminTabLayout() {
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
      <Tabs.Screen
        name="index"
        options={{ title: "Dashboard", tabBarIcon: ({ color, size }) => <LayoutDashboard size={size} color={color} /> }}
      />
      <Tabs.Screen
        name="students/index"
        options={{ title: "Students", tabBarIcon: ({ color, size }) => <GraduationCap size={size} color={color} /> }}
      />
      <Tabs.Screen
        name="manage"
        options={{ title: "Manage", tabBarIcon: ({ color, size }) => <Grid2x2 size={size} color={color} /> }}
      />
      <Tabs.Screen
        name="alerts"
        options={{ title: "Alerts", tabBarIcon: ({ color, size }) => <Bell size={size} color={color} /> }}
      />
      <Tabs.Screen
        name="account"
        options={{ title: "Profile", tabBarIcon: ({ color, size }) => <User size={size} color={color} /> }}
      />

      {/* Hidden nested routes navigated from tabs/cards */}
      <Tabs.Screen name="students/new" options={{ href: null }} />
      <Tabs.Screen name="students/[id]" options={{ href: null }} />
      <Tabs.Screen name="teachers" options={{ href: null }} />
      <Tabs.Screen name="batches" options={{ href: null }} />
      <Tabs.Screen name="enquiries" options={{ href: null }} />
      <Tabs.Screen name="announcements" options={{ href: null }} />
      <Tabs.Screen name="leaves" options={{ href: null }} />
      <Tabs.Screen name="fees" options={{ href: null }} />
      <Tabs.Screen name="expenses" options={{ href: null }} />
      <Tabs.Screen name="audit-logs" options={{ href: null }} />
      <Tabs.Screen name="send-notification" options={{ href: null }} />
    </Tabs>
  );
}
