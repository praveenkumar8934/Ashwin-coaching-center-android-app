import React, { useEffect, useRef, useState } from "react";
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
import { useMutation } from "@tanstack/react-query";
import { Bot, Lock, Send, Sparkles, User } from "lucide-react-native";
import type { AiAssistantMessage } from "@coachingos/shared-types";
import { api } from "@/services/api";
import { readCache, writeCache } from "@/services/storage/sqlite";
import { useAuthStore } from "@/store/authStore";
import { useThemeColors } from "@/hooks/useThemeColors";
import { useIsStudentExploreMode } from "@/components/ExploreBatchModal";
import { PrimaryButton } from "@/components/ui/Primitives";
import { FadeInSlide, LiquidHeart } from "@/components/ui/Motion";
import { colors, radii, spacing } from "@/theme/tokens";

const DEFAULT_SUGGESTIONS = [
  "My Attendance %",
  "Pending Homework",
  "Upcoming Exams",
  "Today's Classes",
  "Explain Newton's Laws",
  "Make a Study Plan",
];

interface ChatBubble extends AiAssistantMessage {
  id: string;
}

export default function StudentAiAssistantScreen() {
  const user = useAuthStore((s) => s.user);
  const setJoinBatchModalOpen = useAuthStore((s) => s.setJoinBatchModalOpen);
  const isExploreMode = useIsStudentExploreMode();
  const palette = useThemeColors();
  const firstName = user?.full_name?.split(" ")[0] ?? "Student";
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  const [messages, setMessages] = useState<ChatBubble[]>([
    {
      id: "welcome",
      role: "assistant",
      content:
        `Hi ${firstName}! I'm Ashwin AI Assistant.\n\n` +
        "Ask me about your attendance, pending homework, upcoming exams, today's classes, fees, math calculations, or Physics/Maths concepts!",
    },
  ]);
  const [suggestions, setSuggestions] = useState<string[]>(DEFAULT_SUGGESTIONS);
  const [input, setInput] = useState("");
  const [hydrated, setHydrated] = useState(false);
  const [likedIds, setLikedIds] = useState<Record<string, boolean>>({});
  const cacheKey = `ai_chat_${user?.id ?? "guest"}`;

  useEffect(() => {
    let active = true;
    void (async () => {
      const cached = await readCache<ChatBubble[]>(cacheKey);
      const cachedLikes = await readCache<Record<string, boolean>>(`${cacheKey}_likes`);
      if (active) {
        if (cached?.data && cached.data.length > 0) {
          setMessages(cached.data);
        }
        if (cachedLikes?.data) {
          setLikedIds(cachedLikes.data);
        }
        setHydrated(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [cacheKey]);

  useEffect(() => {
    if (!hydrated) return;
    void writeCache(cacheKey, messages);
  }, [messages, hydrated, cacheKey]);

  const toggleLike = (id: string) => {
    setLikedIds((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      void writeCache(`${cacheKey}_likes`, next);
      return next;
    });
  };

  const chatMut = useMutation({
    mutationFn: (payload: { message: string; history: AiAssistantMessage[] }) =>
      api.chatWithAiAssistant(payload),
    onSuccess: (res) => {
      setMessages((prev) => [
        ...prev,
        { id: `ai-${Date.now()}`, role: "assistant", content: res.reply },
      ]);
      if (res.suggestions && res.suggestions.length > 0) {
        setSuggestions(res.suggestions);
      }
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);
    },
    onError: (e) => {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: "assistant",
          content: `Sorry, I couldn't reach the AI service right now (${(e as Error).message}). Please try again.`,
        },
      ]);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);
    },
  });

  const sendMessage = (raw?: string) => {
    const text = (raw ?? input).trim();
    if (!text || chatMut.isPending) return;
    const history: AiAssistantMessage[] = messages
      .filter((m) => m.id !== "welcome")
      .slice(-8)
      .map(({ role, content }) => ({ role, content }));

    setMessages((prev) => [
      ...prev,
      { id: `user-${Date.now()}`, role: "user", content: text },
    ]);
    if (!raw) setInput("");
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 60);
    chatMut.mutate({ message: text, history });
  };

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]} edges={["top"]}>
      <View style={[styles.header, { backgroundColor: palette.surface, borderBottomColor: palette.border }]}>
        <View style={styles.headerLeft}>
          <View style={[styles.avatar, { backgroundColor: palette.primary }]}>
            <Sparkles size={20} color={colors.white} />
          </View>
          <View>
            <Text style={[styles.title, { color: palette.textPrimary }]}>Ashwin AI Assistant</Text>
            <Text style={[styles.sub, { color: palette.textSecondary }]}>Chat history saved automatically</Text>
          </View>
        </View>
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 10 : 0}
      >
        {isExploreMode ? (
          <View style={{ flex: 1, justifyContent: "center", alignItems: "center", padding: 24, gap: 14 }}>
            <View style={{ width: 68, height: 68, borderRadius: 34, backgroundColor: palette.primaryLight, alignItems: "center", justifyContent: "center" }}>
              <Lock size={30} color={palette.primary} />
            </View>
            <Text style={{ fontSize: 19, fontWeight: "900", color: palette.textPrimary, textAlign: "center" }}>
              AI Assistant is Locked
            </Text>
            <Text style={{ fontSize: 13.5, color: palette.textSecondary, textAlign: "center", lineHeight: 20 }}>
              {user?.admission_status === "pending_approval"
                ? "Your batch request is pending Admin approval. Ashwin AI Assistant will unlock as soon as Admin approves your admission."
                : "Join a batch and get Admin approval to chat with Ashwin AI Assistant for homework help, attendance & Physics/Maths doubts."}
            </Text>
            {user?.admission_status !== "pending_approval" ? (
              <PrimaryButton
                title="Join a Batch"
                onPress={() => setJoinBatchModalOpen(true)}
                style={{ width: "100%", marginTop: 4 }}
              />
            ) : null}
          </View>
        ) : (
        <>
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.chatList}
          keyboardShouldPersistTaps="handled"
          onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
        >
          {messages.map((m, idx) => {
            const isUser = m.role === "user";
            return (
              <FadeInSlide key={m.id} index={Math.min(idx, 5)}>
                <View style={[styles.msgRow, isUser ? styles.msgRowUser : styles.msgRowAi]}>
                  {!isUser ? (
                    <View style={styles.smallAvatarAi}>
                      <Bot size={14} color={colors.primary} />
                    </View>
                  ) : null}
                  <View style={[styles.bubble, isUser ? [styles.bubbleUser, { backgroundColor: palette.primary }] : [styles.bubbleAi, { backgroundColor: palette.surface, borderColor: palette.border }]]}>
                    <Text style={[styles.bubbleText, isUser ? styles.bubbleTextUser : { color: palette.textPrimary }]}>
                      {m.content}
                    </Text>
                    {!isUser ? (
                      <View style={{ alignItems: "flex-end", marginTop: 4 }}>
                        <LiquidHeart liked={Boolean(likedIds[m.id])} onToggle={() => toggleLike(m.id)} size={17} />
                      </View>
                    ) : null}
                  </View>
                  {isUser ? (
                    <View style={styles.smallAvatarUser}>
                      <User size={14} color={colors.white} />
                    </View>
                  ) : null}
                </View>
              </FadeInSlide>
            );
          })}

          {chatMut.isPending ? (
            <View style={[styles.msgRow, styles.msgRowAi]}>
              <View style={styles.smallAvatarAi}>
                <Bot size={14} color={colors.primary} />
              </View>
              <View style={[styles.bubble, styles.bubbleAi, styles.typingBubble]}>
                <ActivityIndicator size="small" color={colors.secondary} />
                <Text style={styles.typingText}>Thinking...</Text>
              </View>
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
                <Text style={[styles.chipText, { color: palette.primary }]}>{s}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          <View style={styles.composer}>
            <TextInput
              style={[styles.input, { backgroundColor: palette.background, borderColor: palette.border, color: palette.textPrimary }]}
              placeholder="Ask a doubt, formula, or check attendance..."
              placeholderTextColor={palette.textMuted}
              value={input}
              onChangeText={setInput}
              multiline
              maxLength={1000}
              onSubmitEditing={() => sendMessage()}
            />
            <TouchableOpacity
              style={[styles.sendBtn, (!input.trim() || chatMut.isPending) && styles.sendBtnDisabled]}
              disabled={!input.trim() || chatMut.isPending}
              onPress={() => sendMessage()}
            >
              <Send size={18} color={colors.white} />
            </TouchableOpacity>
          </View>
        </View>
        </>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.lg,
    paddingVertical: 12,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerLeft: { flexDirection: "row", alignItems: "center", gap: 10 },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { fontSize: 16, fontWeight: "800", color: colors.textPrimary },
  sub: { fontSize: 12, color: colors.textSecondary, marginTop: 1 },
  resetBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  chatList: { padding: spacing.lg, gap: 12, paddingBottom: 16 },
  msgRow: { flexDirection: "row", alignItems: "flex-end", gap: 8 },
  msgRowUser: { justifyContent: "flex-end" },
  msgRowAi: { justifyContent: "flex-start" },
  smallAvatarAi: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: "#DBEAFE",
    alignItems: "center",
    justifyContent: "center",
  },
  smallAvatarUser: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.secondary,
    alignItems: "center",
    justifyContent: "center",
  },
  bubble: {
    maxWidth: "78%",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radii.lg,
  },
  bubbleUser: {
    backgroundColor: colors.primary,
    borderBottomRightRadius: 4,
  },
  bubbleAi: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderBottomLeftRadius: 4,
  },
  bubbleText: { fontSize: 14, lineHeight: 20 },
  bubbleTextUser: { color: colors.white, fontWeight: "500" },
  bubbleTextAi: { color: colors.textPrimary },
  typingBubble: { flexDirection: "row", alignItems: "center", gap: 8 },
  typingText: { fontSize: 13, color: colors.textSecondary, fontWeight: "600" },
  bottomArea: {
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 8,
    paddingBottom: 10,
  },
  chipsRow: { paddingHorizontal: spacing.lg, gap: 8, paddingBottom: 8 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.full,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  chipText: { fontSize: 12, fontWeight: "600", color: colors.primary },
  composer: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
    paddingHorizontal: spacing.lg,
  },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 110,
    backgroundColor: colors.background,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radii.lg,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
    color: colors.textPrimary,
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  sendBtnDisabled: { opacity: 0.45 },
});
