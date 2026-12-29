import React, { useRef, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useMutation } from "@tanstack/react-query";
import { ArrowLeft, Bot, Send, Sparkles, User } from "lucide-react-native";
import type { AiAssistantMessage } from "@coachingos/shared-types";
import { api } from "@/services/api";
import { useThemeColors } from "@/hooks/useThemeColors";
import { colors, radii, spacing } from "@/theme/tokens";

const ADMIN_CHIPS = [
  "Institute Summary",
  "Today's Attendance",
  "Pending Fees",
  "Pending Requests",
];

interface ChatBubble extends AiAssistantMessage {
  id: string;
}

export default function AdminAiAssistantScreen() {
  const palette = useThemeColors();
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [messages, setMessages] = useState<ChatBubble[]>([
    {
      id: "welcome",
      role: "assistant",
      content:
        "Hello Admin! I'm CoachingOS Admin AI.\n\nAsk me anything about today's attendance, absent students, pending fees, monthly collection, pending enquiries, leaves, or open doubts.",
    },
  ]);
  const [suggestions, setSuggestions] = useState<string[]>(ADMIN_CHIPS);
  const [input, setInput] = useState("");

  const chatMut = useMutation({
    mutationFn: (payload: { message: string; history: AiAssistantMessage[] }) =>
      api.chatWithAdminAiAssistant(payload),
    onSuccess: (res) => {
      setMessages((prev) => [...prev, { id: `ai-${Date.now()}`, role: "assistant", content: res.reply }]);
      if (res.suggestions && res.suggestions.length > 0) setSuggestions(res.suggestions);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);
    },
    onError: (e) => {
      setMessages((prev) => [
        ...prev,
        { id: `err-${Date.now()}`, role: "assistant", content: `Error: ${(e as Error).message}` },
      ]);
    },
  });

  const sendMessage = (raw?: string) => {
    const text = (raw ?? input).trim();
    if (!text || chatMut.isPending) return;
    const history: AiAssistantMessage[] = messages
      .filter((m) => m.id !== "welcome")
      .slice(-8)
      .map((m) => ({ role: m.role, content: m.content }));
    setMessages((prev) => [...prev, { id: `u-${Date.now()}`, role: "user", content: text }]);
    setInput("");
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 60);
    chatMut.mutate({ message: text, history });
  };

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
      <View style={[styles.header, { backgroundColor: palette.surface, borderBottomColor: palette.border }]}>
        <TouchableOpacity onPress={() => router.back()} style={[styles.backBtn, { backgroundColor: palette.surfaceAlt, borderColor: palette.border }]}>
          <ArrowLeft size={19} color={palette.primary} />
        </TouchableOpacity>
        <View style={[styles.avatar, { backgroundColor: palette.primaryLight }]}>
          <Sparkles size={18} color={palette.primary} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: palette.textPrimary }]}>Admin AI Assistant</Text>
          <Text style={[styles.sub, { color: palette.textSecondary }]}>Live institute data & instant insights</Text>
        </View>
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <ScrollView ref={scrollRef} contentContainerStyle={styles.chatList} keyboardShouldPersistTaps="handled">
          {messages.map((m) => {
            const isUser = m.role === "user";
            return (
              <View key={m.id} style={[styles.msgRow, isUser ? styles.msgRowUser : styles.msgRowAi]}>
                {!isUser ? (
                  <View style={[styles.smallAvatar, { backgroundColor: palette.primaryLight }]}>
                    <Bot size={14} color={palette.primary} />
                  </View>
                ) : null}
                <View
                  style={[
                    styles.bubble,
                    isUser
                      ? { backgroundColor: palette.primary }
                      : { backgroundColor: palette.surface, borderColor: palette.border, borderWidth: 1 },
                  ]}
                >
                  <Text style={{ fontSize: 14, lineHeight: 20, color: isUser ? colors.white : palette.textPrimary }}>
                    {m.content}
                  </Text>
                </View>
                {isUser ? (
                  <View style={[styles.smallAvatar, { backgroundColor: palette.secondary }]}>
                    <User size={14} color={colors.white} />
                  </View>
                ) : null}
              </View>
            );
          })}
          {chatMut.isPending ? (
            <View style={[styles.msgRow, styles.msgRowAi]}>
              <ActivityIndicator size="small" color={palette.primary} />
              <Text style={{ fontSize: 12.5, color: palette.textMuted }}>Checking live records...</Text>
            </View>
          ) : null}
        </ScrollView>

        <View style={[styles.bottomArea, { backgroundColor: palette.surface, borderTopColor: palette.border }]}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
            {suggestions.map((s) => (
              <TouchableOpacity
                key={s}
                style={[styles.chip, { backgroundColor: palette.background, borderColor: palette.border }]}
                onPress={() => sendMessage(s)}
                disabled={chatMut.isPending}
              >
                <Sparkles size={12} color={palette.secondary} />
                <Text style={{ fontSize: 12, fontWeight: "700", color: palette.primary }}>{s}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
          <View style={styles.composer}>
            <TextInput
              style={[styles.input, { backgroundColor: palette.background, borderColor: palette.border, color: palette.textPrimary }]}
              placeholder="Ask about fees, attendance, enquiries..."
              placeholderTextColor={palette.textMuted}
              value={input}
              onChangeText={setInput}
              multiline
              onSubmitEditing={() => sendMessage()}
            />
            <TouchableOpacity
              style={[styles.sendBtn, { backgroundColor: palette.primary }, (!input.trim() || chatMut.isPending) && { opacity: 0.45 }]}
              disabled={!input.trim() || chatMut.isPending}
              onPress={() => sendMessage()}
            >
              <Send size={18} color={colors.white} />
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: spacing.lg, paddingVertical: 12, borderBottomWidth: 1 },
  backBtn: { width: 36, height: 36, borderRadius: 18, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  avatar: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 17, fontWeight: "800" },
  sub: { fontSize: 11.5 },
  chatList: { padding: spacing.lg, gap: 12, paddingBottom: 20 },
  msgRow: { flexDirection: "row", alignItems: "flex-end", gap: 8 },
  msgRowUser: { justifyContent: "flex-end" },
  msgRowAi: { justifyContent: "flex-start" },
  smallAvatar: { width: 26, height: 26, borderRadius: 13, alignItems: "center", justifyContent: "center" },
  bubble: { maxWidth: "78%", borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10 },
  bottomArea: { borderTopWidth: 1, paddingTop: 8, paddingBottom: 10, gap: 8 },
  chipsRow: { paddingHorizontal: spacing.lg, gap: 8 },
  chip: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 11, paddingVertical: 6, borderRadius: radii.full, borderWidth: 1 },
  composer: { flexDirection: "row", alignItems: "flex-end", gap: 8, paddingHorizontal: spacing.lg },
  input: { flex: 1, minHeight: 42, maxHeight: 100, borderRadius: 14, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 9, fontSize: 14 },
  sendBtn: { width: 42, height: 42, borderRadius: 14, alignItems: "center", justifyContent: "center" },
});
