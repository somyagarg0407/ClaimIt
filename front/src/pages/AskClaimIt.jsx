import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Eraser,
  Menu,
  Plus,
  Send,
  X,
} from "lucide-react";
import { ClaimItAiIcon } from "@/components/shared/ClaimItAiIcon";
import { Section } from "@/components/ui/Section";
import { Container } from "@/components/ui/Container";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ChatSidebar } from "@/components/ai/chat/ChatSidebar";
import { ChatMessageCard } from "@/components/ai/chat/ChatMessageCard";
import { usePageTitle } from "@/lib/usePageTitle";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { apiRequest } from "@/lib/api";

const SUGGESTED_PROMPTS = [
  "Find schemes suitable for my profile.",
  "Explain my eligibility.",
  "What documents do I need?",
  "Compare two government schemes.",
  "Check my pending application tasks.",
];

function AskClaimIt() {
  usePageTitle("Ask ClaimIt AI");
  const { token } = useAuth();
  const toast = useToast();

  const [conversations, setConversations] = useState([]);
  const [loadingList, setLoadingList] = useState(true);
  const [activeConversationId, setActiveConversationId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [loadingMessages, setLoadingMessages] = useState(false);

  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [deleteDialog, setDeleteDialog] = useState(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [confirmError, setConfirmError] = useState("");

  const messagesContainerRef = useRef(null);
  const pendingClientMessageRef = useRef(null);
  const activeConversationIdRef = useRef(activeConversationId);
  activeConversationIdRef.current = activeConversationId;

  const fetchConversations = useCallback(async () => {
    if (!token) return;
    setLoadingList(true);
    try {
      const data = await apiRequest("/ai/conversations", {
        headers: { Authorization: `Bearer ${token}` },
      });
      setConversations(data.conversations || []);
    } catch {
      // Keep UI usable even if history fetch fails temporarily
    } finally {
      setLoadingList(false);
    }
  }, [token]);

  useEffect(() => {
    fetchConversations();
  }, [fetchConversations]);

  useEffect(() => {
    if (messages.length === 0 && !sending) return;
    const container = messagesContainerRef.current;
    if (container) {
      container.scrollTo({
        top: container.scrollHeight,
        behavior: "smooth",
      });
    }
  }, [messages, sending]);

  async function selectConversation(conversationId) {
    if (!token || !conversationId) return;
    pendingClientMessageRef.current = null;
    setMobileSidebarOpen(false);
    setActiveConversationId(conversationId);
    setLoadingMessages(true);
    setErrorMsg("");

    try {
      const data = await apiRequest(`/ai/conversations/${conversationId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setMessages(data.messages || []);
    } catch (err) {
      toast.error("Could not load conversation", err.message);
    } finally {
      setLoadingMessages(false);
    }
  }

  function handleNewChat() {
    pendingClientMessageRef.current = null;
    setActiveConversationId(null);
    setMessages([]);
    setErrorMsg("");
    setMobileSidebarOpen(false);
  }

  function requestClearConversation() {
    if (!activeConversationId) {
      setMessages([]);
      return;
    }
    const activeConv = conversations.find((c) => c._id === activeConversationId);
    setConfirmError("");
    setDeleteDialog({
      mode: "clear",
      convId: activeConversationId,
      title: activeConv?.title || "Current conversation",
    });
  }

  async function handleRenameConversation(convId, title) {
    try {
      const data = await apiRequest(`/ai/conversations/${convId}`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ title }),
      });
      setConversations((prev) =>
        prev.map((c) => (c._id === convId ? data.conversation : c))
      );
      toast.success("Conversation renamed");
    } catch (err) {
      toast.error("Could not rename conversation", err.message);
    }
  }

  function requestDeleteConversation(convId) {
    const conv = conversations.find((c) => c._id === convId);
    setConfirmError("");
    setDeleteDialog({
      mode: "delete",
      convId,
      title: conv?.title || "Conversation",
    });
  }

  async function handleConfirmChatAction() {
    if (!deleteDialog) return;
    setConfirmBusy(true);
    setConfirmError("");
    try {
      if (deleteDialog.mode === "clear") {
        await apiRequest(`/ai/conversations/${deleteDialog.convId}`, {
          method: "PATCH",
          headers: { Authorization: `Bearer ${token}` },
          body: JSON.stringify({ action: "clear" }),
        });
        setMessages([]);
        setDeleteDialog(null);
        toast.info("Conversation cleared");
      } else {
        await apiRequest(`/ai/conversations/${deleteDialog.convId}`, {
          method: "DELETE",
          headers: { Authorization: `Bearer ${token}` },
        });
        setConversations((prev) =>
          prev.filter((c) => c._id !== deleteDialog.convId)
        );
        if (activeConversationId === deleteDialog.convId) {
          setActiveConversationId(null);
          setMessages([]);
        }
        setDeleteDialog(null);
        toast.info("Conversation deleted");
      }
    } catch (err) {
      const msg =
        err.message ||
        (deleteDialog.mode === "clear"
          ? "Could not clear conversation."
          : "Could not delete conversation.");
      setConfirmError(msg);
      toast.error("Action failed", msg);
    } finally {
      setConfirmBusy(false);
    }
  }

  async function sendMessage(rawText) {
    const trimmed = (rawText ?? input).trim();
    if (!trimmed || sending || !token) return;

    setSending(true);
    setErrorMsg("");

    const canReusePendingId =
      pendingClientMessageRef.current &&
      pendingClientMessageRef.current.text === trimmed &&
      pendingClientMessageRef.current.conversationId === activeConversationId;

    const clientMessageId = canReusePendingId
      ? pendingClientMessageRef.current.clientMessageId
      : typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : `msg-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

    pendingClientMessageRef.current = {
      text: trimmed,
      conversationId: activeConversationId,
      clientMessageId,
    };

    const optimisticUserMsg = {
      _id: `temp-${clientMessageId}`,
      role: "user",
      content: trimmed,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUserMsg]);
    setInput("");

    const targetConversationId = activeConversationId;

    try {
      const res = await apiRequest("/ai/chat", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          conversationId: targetConversationId,
          message: trimmed,
          clientMessageId,
        }),
      });

      pendingClientMessageRef.current = null;
      const { conversation, userMessage, assistantMessage } = res.data;

      setConversations((prev) => {
        const exists = prev.some((c) => c._id === conversation._id);
        if (exists) {
          return [
            conversation,
            ...prev.filter((c) => c._id !== conversation._id),
          ];
        }
        return [conversation, ...prev];
      });

      // Only apply messages/active switch if user has not navigated to a different chat mid-request (F-10)
      if (activeConversationIdRef.current === targetConversationId) {
        setActiveConversationId(conversation._id);
        setMessages((prev) => {
          const filtered = prev.filter(
            (m) =>
              m._id !== optimisticUserMsg._id &&
              m._id !== userMessage._id &&
              m._id !== assistantMessage._id
          );
          return [...filtered, userMessage, assistantMessage];
        });
      }
    } catch (err) {
      if (activeConversationIdRef.current === targetConversationId) {
        setMessages((prev) => prev.filter((m) => m._id !== optimisticUserMsg._id));
        setInput(trimmed);
        setErrorMsg(
          err.message || "Failed to get a response from ClaimIt AI. Please try again."
        );
      }
    } finally {
      setSending(false);
    }
  }

  function handleFormSubmit(e) {
    e.preventDefault();
    sendMessage(input);
  }

  function handleKeyDown(e) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage(input);
    }
  }

  const activeConversation = conversations.find(
    (c) => c._id === activeConversationId
  );

  return (
    <Section className="pt-8 pb-16 lg:pt-12 lg:pb-24">
      <Container className="flex flex-col gap-6">
        {/* Page Header */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex flex-col gap-2">
            <Badge variant="soft" className="w-fit">
              <ClaimItAiIcon className="h-3.5 w-3.5" />
              Ask ClaimIt AI
            </Badge>
            <h1 className="text-balance font-display text-2xl font-bold text-ink sm:text-3xl dark:text-white">
              Your Personal Government Scheme Assistant
            </h1>
            <p className="max-w-2xl text-sm leading-relaxed text-gray-500 sm:text-base dark:text-[#B5B5B5]">
              Ask questions, discover government benefits, understand eligibility and get guidance throughout your application journey.
            </p>
          </div>

          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => setMobileSidebarOpen(true)}
            className="w-fit lg:hidden"
          >
            <Menu className="h-4 w-4" />
            Conversations ({conversations.length})
          </Button>
        </div>

        {/* Workspace Layout */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[280px_1fr]">
          {/* Desktop Sidebar */}
          <div className="hidden lg:block">
            <ChatSidebar
              conversations={conversations}
              activeId={activeConversationId}
              loading={loadingList}
              onSelect={selectConversation}
              onNewChat={handleNewChat}
              onRename={handleRenameConversation}
              onDelete={requestDeleteConversation}
            />
          </div>

          {/* Mobile Sidebar Overlay */}
          {mobileSidebarOpen && (
            <div className="fixed inset-0 z-[75] flex lg:hidden">
              <div
                onClick={() => setMobileSidebarOpen(false)}
                className="fixed inset-0 bg-ink/40 backdrop-blur-sm dark:bg-black/70"
                aria-hidden="true"
              />
              <div className="liquid-glass-surface relative z-10 m-3 flex h-[calc(100%-1.5rem)] w-80 max-w-[calc(100vw-1.5rem)] flex-col rounded-3xl p-4">
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-sm font-semibold text-ink dark:text-white">
                    Conversations
                  </span>
                  <button
                    type="button"
                    onClick={() => setMobileSidebarOpen(false)}
                    aria-label="Close conversations"
                    className="rounded-full p-1.5 text-gray-500 hover:bg-black/[0.04] hover:text-ink dark:text-[#A0A0A0] dark:hover:bg-white/[0.08] dark:hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="flex-1 overflow-y-auto">
                  <ChatSidebar
                    conversations={conversations}
                    activeId={activeConversationId}
                    loading={loadingList}
                    onSelect={selectConversation}
                    onNewChat={handleNewChat}
                    onRename={handleRenameConversation}
                    onDelete={requestDeleteConversation}
                    embedded
                  />
                </div>
              </div>
            </div>
          )}

          {/* Main Conversation Panel */}
          <Card className="flex min-h-[560px] flex-col overflow-hidden">
            {/* Chat Header Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 px-5 py-3.5 dark:border-white/[0.06]">
              <div className="min-w-0">
                <h2 className="truncate font-display text-sm font-semibold text-ink dark:text-white">
                  {activeConversation?.title || "New Conversation"}
                </h2>
                <span className="text-[11px] text-gray-400 dark:text-[#8A8A8A]">
                  Grounded in verified ClaimIt database records, your profile, and My Claims
                </span>
              </div>

              <div className="flex items-center gap-2">
                {messages.length > 0 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={requestClearConversation}
                  >
                    <Eraser className="h-3.5 w-3.5" />
                    Clear Chat
                  </Button>
                )}
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={handleNewChat}
                >
                  <Plus className="h-3.5 w-3.5" />
                  New Chat
                </Button>
              </div>
            </div>

            {/* Message Feed */}
            <div
              ref={messagesContainerRef}
              className="flex-1 space-y-5 overflow-y-auto bg-gray-50/40 p-4 sm:p-6 max-h-[560px] dark:bg-black/40"
            >
              {loadingMessages ? (
                <div className="space-y-4">
                  <div className="h-20 w-3/4 animate-pulse rounded-2xl bg-gray-100 dark:bg-white/[0.06]" />
                  <div className="ml-auto h-14 w-1/2 animate-pulse rounded-2xl bg-gray-100 dark:bg-white/[0.06]" />
                </div>
              ) : messages.length === 0 ? (
                <div className="mx-auto flex max-w-xl flex-col items-center gap-6 py-8 text-center">
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-700 dark:bg-brand-600/15 dark:text-brand-400">
                    <ClaimItAiIcon className="h-6 w-6" strokeWidth={2} />
                  </div>

                  <div className="space-y-2">
                    <h3 className="font-display text-lg font-semibold text-ink dark:text-white">
                      Hello! I&apos;m ClaimIt AI.
                    </h3>
                    <p className="text-sm leading-relaxed text-gray-600 dark:text-[#B5B5B5]">
                      I can help you discover government schemes, understand eligibility, compare benefits, prepare documents and track your applications.
                    </p>
                    <p className="text-sm font-medium text-ink dark:text-white">
                      What would you like to know today?
                    </p>
                  </div>

                  <div className="flex flex-wrap justify-center gap-2">
                    {SUGGESTED_PROMPTS.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        disabled={sending}
                        onClick={() => sendMessage(prompt)}
                        className="rounded-full border border-gray-200 bg-white px-3.5 py-2 text-xs font-medium text-gray-700 shadow-soft transition-colors hover:border-brand-300 hover:bg-brand-25 hover:text-brand-800 dark:border-white/[0.08] dark:bg-[#111111] dark:text-[#B5B5B5] dark:hover:border-brand-500/40 dark:hover:text-brand-300"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                messages.map((msg) => (
                  <ChatMessageCard
                    key={msg._id}
                    message={msg}
                    onFollowUpClick={(q) => sendMessage(q)}
                  />
                ))
              )}

              {sending && (
                <div className="flex items-center gap-3">
                  <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-600/15 dark:text-brand-400">
                    <ClaimItAiIcon className="h-4 w-4 animate-pulse" />
                  </div>
                  <div className="flex items-center gap-2.5 rounded-2xl border border-gray-100 bg-white px-4 py-3 text-xs font-medium text-gray-500 dark:border-white/[0.06] dark:bg-[#0A0A0A] dark:text-[#B5B5B5]">
                    <span>Checking ClaimIt schemes, eligibility rules, and your context</span>
                    <span className="inline-flex items-center gap-1" aria-hidden="true">
                      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-brand-600" />
                      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-brand-600 [animation-delay:150ms]" />
                      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-brand-600 [animation-delay:300ms]" />
                    </span>
                  </div>
                </div>
              )}

            </div>

            {/* Error Banner */}
            {errorMsg && (
              <div className="flex items-center justify-between gap-3 border-t border-gray-200 bg-gray-50 px-5 py-2.5 text-xs dark:border-white/[0.08] dark:bg-white/[0.04]">
                <span className="flex items-center gap-2 text-ink dark:text-white">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  {errorMsg}
                </span>
                <button
                  type="button"
                  onClick={() => setErrorMsg("")}
                  className="font-semibold text-brand-700 hover:underline dark:text-brand-400"
                >
                  Dismiss
                </button>
              </div>
            )}

            {/* Input Form */}
            <form
              onSubmit={handleFormSubmit}
              className="flex flex-col gap-2 border-t border-gray-100 bg-white p-4 dark:border-white/[0.06] dark:bg-[#0A0A0A]"
            >
              <div className="flex items-end gap-2.5">
                <textarea
                  rows={2}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={handleKeyDown}
                  maxLength={2000}
                  disabled={sending}
                  placeholder="Ask about schemes, eligibility, documents, comparisons, or your My Claims tasks..."
                  aria-label="Ask ClaimIt AI"
                  className="max-h-32 min-h-[48px] flex-1 resize-none rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm text-ink placeholder:text-gray-400 focus:border-brand-400 focus:outline-none disabled:opacity-60 dark:border-white/[0.08] dark:bg-[#111111] dark:text-white dark:placeholder:text-[#8A8A8A] dark:focus:border-brand-500"
                />
                <Button
                  type="submit"
                  disabled={sending || !input.trim()}
                  className="h-12 shrink-0 px-5"
                >
                  <Send className="h-4 w-4" />
                  <span className="hidden sm:inline">Send</span>
                </Button>
              </div>
              <div className="flex items-center justify-between text-[11px] text-gray-400 dark:text-[#8A8A8A]">
                <span>Press Enter to send · Shift+Enter for new line</span>
                <span className="tabular-mono">{input.length}/2000</span>
              </div>
            </form>
          </Card>
        </div>
      </Container>

      <ConfirmDialog
        open={Boolean(deleteDialog)}
        onClose={() => {
          setConfirmError("");
          setDeleteDialog(null);
        }}
        onConfirm={handleConfirmChatAction}
        title={
          deleteDialog?.mode === "clear"
            ? "Clear chat messages?"
            : "Delete conversation?"
        }
        description={
          deleteDialog?.mode === "clear"
            ? "All messages in this chat will be permanently cleared, while the conversation remains in your sidebar."
            : "This will permanently delete this conversation and all of its messages."
        }
        itemLabel={deleteDialog?.title}
        confirmLabel={
          deleteDialog?.mode === "clear" ? "Clear Chat" : "Delete Conversation"
        }
        loadingLabel={
          deleteDialog?.mode === "clear" ? "Clearing..." : "Deleting..."
        }
        loading={confirmBusy}
        error={confirmError}
        icon={deleteDialog?.mode === "clear" ? Eraser : undefined}
      />
    </Section>
  );
}

export default AskClaimIt;
