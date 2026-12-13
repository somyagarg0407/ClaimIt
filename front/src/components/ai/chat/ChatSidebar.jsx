import { useState } from "react";
import {
  Check,
  MessageSquare,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { formatRelativeDate } from "@/lib/claims";
import { cn } from "@/lib/utils";

function ChatSidebar({
  conversations = [],
  activeId,
  loading = false,
  onSelect,
  onNewChat,
  onRename,
  onDelete,
  className,
}) {
  const [editingId, setEditingId] = useState(null);
  const [draftTitle, setDraftTitle] = useState("");

  function startRename(conv, e) {
    e.stopPropagation();
    setEditingId(conv._id);
    setDraftTitle(conv.title || "");
  }

  function submitRename(convId, e) {
    e.preventDefault();
    e.stopPropagation();
    const trimmed = draftTitle.trim();
    if (trimmed) {
      onRename?.(convId, trimmed);
    }
    setEditingId(null);
  }

  return (
    <aside
      className={cn(
        "flex h-full flex-col gap-4 rounded-2xl border border-gray-100 bg-white p-4 dark:border-white/[0.06] dark:bg-[#0A0A0A]",
        className
      )}
    >
      <Button type="button" onClick={onNewChat} className="w-full" size="sm">
        <Plus className="h-4 w-4" strokeWidth={2} />
        New Chat
      </Button>

      <div className="flex items-center justify-between px-1">
        <span className="text-xs font-semibold uppercase tracking-wide text-gray-400 dark:text-[#8A8A8A]">
          Previous Conversations
        </span>
        <span className="tabular-mono text-xs text-gray-400 dark:text-[#8A8A8A]">
          {conversations.length}
        </span>
      </div>

      <div className="flex-1 space-y-1.5 overflow-y-auto pr-0.5 max-h-[460px] lg:max-h-[540px]">
        {loading ? (
          <div className="space-y-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="h-12 animate-pulse rounded-xl bg-gray-100 dark:bg-white/[0.06]"
              />
            ))}
          </div>
        ) : conversations.length === 0 ? (
          <div className="rounded-xl border border-dashed border-gray-200 px-3 py-6 text-center text-xs text-gray-400 dark:border-white/[0.08] dark:text-[#8A8A8A]">
            Your conversations will appear here.
          </div>
        ) : (
          conversations.map((conv) => {
            const isActive = conv._id === activeId;
            const isEditing = editingId === conv._id;

            return (
              <div
                key={conv._id}
                className={cn(
                  "group flex items-center gap-2 rounded-xl border px-3 py-2.5 transition-colors",
                  isActive
                    ? "border-brand-300 bg-brand-25/70 dark:border-brand-600/40 dark:bg-brand-600/15"
                    : "border-transparent hover:border-gray-100 hover:bg-gray-50/80 dark:hover:border-white/[0.06] dark:hover:bg-white/[0.04]"
                )}
              >
                {isEditing ? (
                  <form
                    onSubmit={(e) => submitRename(conv._id, e)}
                    className="flex flex-1 items-center gap-1"
                  >
                    <input
                      type="text"
                      value={draftTitle}
                      onChange={(e) => setDraftTitle(e.target.value)}
                      maxLength={120}
                      autoFocus
                      className="min-w-0 flex-1 rounded-lg border border-brand-400 bg-white px-2 py-1 text-xs text-ink focus:outline-none dark:bg-[#111111] dark:text-white"
                    />
                    <button
                      type="submit"
                      aria-label="Save title"
                      className="rounded-lg p-1 text-brand-700 hover:bg-brand-50 dark:text-brand-400"
                    >
                      <Check className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      aria-label="Cancel rename"
                      className="rounded-lg p-1 text-gray-400 hover:text-ink dark:hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </form>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => onSelect?.(conv._id)}
                      className="flex min-w-0 flex-1 items-start gap-2.5 text-left"
                    >
                      <MessageSquare
                        className={cn(
                          "mt-0.5 h-3.5 w-3.5 shrink-0",
                          isActive
                            ? "text-brand-700 dark:text-brand-400"
                            : "text-gray-400 dark:text-[#8A8A8A]"
                        )}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold text-ink dark:text-white">
                          {conv.title || "New Conversation"}
                        </p>
                        <span className="text-[11px] text-gray-400 dark:text-[#8A8A8A]">
                          {formatRelativeDate(conv.lastMessageAt || conv.updatedAt)}
                        </span>
                      </div>
                    </button>

                    <div className="flex shrink-0 items-center gap-0.5 opacity-100 lg:opacity-0 lg:group-hover:opacity-100">
                      <button
                        type="button"
                        onClick={(e) => startRename(conv, e)}
                        aria-label="Rename conversation"
                        className="rounded-lg p-1 text-gray-400 hover:bg-gray-100 hover:text-ink dark:hover:bg-white/[0.08] dark:hover:text-white"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDelete?.(conv._id);
                        }}
                        aria-label="Delete conversation"
                        className="rounded-lg p-1 text-gray-400 hover:bg-gray-100 hover:text-ink dark:hover:bg-white/[0.08] dark:hover:text-white"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </>
                )}
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}

export { ChatSidebar };
