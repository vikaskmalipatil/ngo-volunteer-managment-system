"use client";

import { useEffect, useRef, useState } from "react";
import { useTaskMessages } from "@/hooks/useTaskMessages";
import { SenderRole } from "@/lib/types";

interface TaskChatProps {
  taskId: string;
  taskTitle?: string;
  needId?: string;
  currentUserId: string;
  currentUserName: string;
  currentUserRole: SenderRole;
  // For notifications: who to notify when sending a message
  // For volunteer: pass NGO uid. For NGO: pass volunteer uids for this task.
  recipientIds?: string[];
  // Compact mode: smaller, collapsible (used in cards)
  compact?: boolean;
}

function timeAgo(seconds: number | undefined): string {
  if (!seconds) return "just now";
  const diff = Math.floor(Date.now() / 1000) - seconds;
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

export default function TaskChat({
  taskId,
  taskTitle,
  needId,
  currentUserId,
  currentUserName,
  currentUserRole,
  recipientIds = [],
  compact = false,
}: TaskChatProps) {
  const { messages, loading, sendMessage, markRead, unreadCount } = useTaskMessages(taskId);
  const [open, setOpen] = useState(!compact);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to bottom when messages change
  useEffect(() => {
    if (open && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, open]);

  // Mark messages read when chat opens
  useEffect(() => {
    if (open && messages.length > 0) {
      markRead(currentUserId);
    }
  }, [open, messages.length, currentUserId, markRead]);

  const handleSend = async () => {
    if (!text.trim() || sending) return;
    setSending(true);
    await sendMessage({
      message: text.trim(),
      senderId: currentUserId,
      senderName: currentUserName,
      senderRole: currentUserRole,
      needId,
      taskTitle,
      recipientIds,
    });
    setText("");
    setSending(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const unread = unreadCount(currentUserId);

  return (
    <div className={`rounded-xl border ${compact ? "border-slate-200 bg-white" : "border-indigo-200 bg-indigo-50"}`}>
      {/* Header / Toggle */}
      <button
        onClick={() => setOpen(!open)}
        className="w-full flex items-center justify-between px-4 py-3 text-left"
      >
        <div className="flex items-center gap-2">
          <span className="text-base">💬</span>
          <span className="text-sm font-bold text-slate-800">
            {compact ? "Task Chat" : "Coordination Chat"}
          </span>
          {messages.length > 0 && (
            <span className="text-xs text-slate-400 font-normal">
              {messages.length} message{messages.length !== 1 ? "s" : ""}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {!open && unread > 0 && (
            <span className="inline-flex items-center justify-center h-5 min-w-5 px-1.5 rounded-full bg-red-500 text-white text-xs font-bold">
              {unread}
            </span>
          )}
          <span className={`text-slate-400 text-xs transition-transform duration-200 ${open ? "rotate-180" : ""}`}>▼</span>
        </div>
      </button>

      {/* Chat Body */}
      {open && (
        <div className="border-t border-slate-200">
          {/* Messages */}
          <div
            ref={scrollRef}
            className={`overflow-y-auto px-4 py-3 space-y-3 ${compact ? "max-h-48" : "max-h-72"}`}
          >
            {loading ? (
              <div className="flex justify-center py-4">
                <div className="h-5 w-5 animate-spin rounded-full border-2 border-indigo-500 border-t-transparent" />
              </div>
            ) : messages.length === 0 ? (
              <div className="text-center py-4">
                <p className="text-xs text-slate-400">No messages yet.</p>
                <p className="text-xs text-slate-400 mt-0.5">
                  {currentUserRole === "volunteer"
                    ? "Send a field update or question to the NGO."
                    : "Reply to volunteer updates or send instructions."}
                </p>
              </div>
            ) : (
              messages.map(msg => {
                const isMe = msg.senderId === currentUserId;
                const isNgo = msg.senderRole === "ngo";
                const isUnread = !(msg.readBy ?? []).includes(currentUserId) && !isMe;

                return (
                  <div
                    key={msg.id}
                    className={`flex ${isNgo ? "justify-end" : "justify-start"}`}
                  >
                    <div className={`max-w-[80%] ${isNgo ? "items-end" : "items-start"} flex flex-col gap-0.5`}>
                      {/* Sender label */}
                      <span className={`text-xs font-semibold px-1 ${isNgo ? "text-indigo-600 text-right" : "text-slate-500"}`}>
                        {isMe ? "You" : msg.senderName}
                        {isNgo && !isMe ? " (NGO)" : ""}
                      </span>
                      {/* Bubble */}
                      <div className={`rounded-2xl px-4 py-2.5 text-sm leading-relaxed relative ${
                        isNgo
                          ? "bg-indigo-600 text-white rounded-tr-sm"
                          : "bg-white border border-slate-200 text-slate-800 rounded-tl-sm"
                      } ${isUnread ? "ring-2 ring-amber-400 ring-offset-1" : ""}`}>
                        {msg.message}
                      </div>
                      <span className="text-xs text-slate-400 px-1">{timeAgo(msg.createdAt?.seconds)}</span>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Input */}
          <div className="border-t border-slate-100 px-4 py-3 flex gap-2 items-end">
            <textarea
              rows={1}
              value={text}
              onChange={e => setText(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                currentUserRole === "ngo"
                  ? "Reply to volunteer or send instructions…"
                  : "Send field update or question…"
              }
              className="flex-1 resize-none rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 max-h-24"
            />
            <button
              onClick={handleSend}
              disabled={sending || !text.trim()}
              className="shrink-0 rounded-xl bg-indigo-600 text-white text-sm font-bold px-4 py-2 hover:bg-indigo-700 disabled:opacity-40 transition-all"
              title="Send (Enter)"
            >
              {sending ? "…" : "Send"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
