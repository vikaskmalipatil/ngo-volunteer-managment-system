import { useEffect, useState, useCallback } from "react";
import {
  collection, query, where, onSnapshot,
  addDoc, updateDoc, doc, serverTimestamp, arrayUnion,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { TaskMessage, SenderRole } from "@/lib/types";

interface UseTaskMessagesReturn {
  messages: TaskMessage[];
  loading: boolean;
  sendMessage: (params: {
    message: string;
    senderId: string;
    senderName: string;
    senderRole: SenderRole;
    needId?: string;
    taskTitle?: string;
    // recipients to notify
    recipientIds?: string[];
  }) => Promise<void>;
  markRead: (uid: string) => Promise<void>;
  unreadCount: (uid: string) => number;
}

export function useTaskMessages(taskId: string | null | undefined): UseTaskMessagesReturn {
  const [messages, setMessages] = useState<TaskMessage[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!taskId) { setLoading(false); return; }

    // Real-time listener — single `where` clause to avoid composite index
    const q = query(collection(db, "taskMessages"), where("taskId", "==", taskId));

    const unsub = onSnapshot(q, (snap) => {
      const list: TaskMessage[] = [];
      snap.forEach(d => list.push({ id: d.id, ...d.data() } as TaskMessage));
      // Sort by createdAt ASC client-side
      list.sort((a, b) => (a.createdAt?.seconds ?? 0) - (b.createdAt?.seconds ?? 0));
      setMessages(list);
      setLoading(false);
    }, (err) => {
      console.error("useTaskMessages error:", err);
      setLoading(false);
    });

    return () => unsub();
  }, [taskId]);

  const sendMessage = useCallback(async ({
    message,
    senderId,
    senderName,
    senderRole,
    needId,
    taskTitle,
    recipientIds = [],
  }: {
    message: string;
    senderId: string;
    senderName: string;
    senderRole: SenderRole;
    needId?: string;
    taskTitle?: string;
    recipientIds?: string[];
  }) => {
    if (!taskId || !message.trim()) return;

    // 1. Add the message
    await addDoc(collection(db, "taskMessages"), {
      taskId,
      needId: needId ?? "",
      senderId,
      senderRole,
      senderName,
      message: message.trim(),
      createdAt: serverTimestamp(),
      readBy: [senderId],  // sender has already read their own message
    });

    // 2. Create notifications for each recipient
    const notifPromises = recipientIds.map(uid =>
      addDoc(collection(db, "notifications"), {
        userId: uid,
        taskId,
        taskTitle: taskTitle ?? "",
        fromName: senderName,
        fromRole: senderRole,
        message: message.trim().slice(0, 100),
        read: false,
        createdAt: serverTimestamp(),
      })
    );
    await Promise.all(notifPromises);
  }, [taskId]);

  const markRead = useCallback(async (uid: string) => {
    // Mark all unread messages as read by this user
    const unread = messages.filter(m => !(m.readBy ?? []).includes(uid));
    await Promise.all(
      unread.map(m => updateDoc(doc(db, "taskMessages", m.id), {
        readBy: arrayUnion(uid),
      }))
    );
  }, [messages]);

  const unreadCount = useCallback((uid: string) => {
    return messages.filter(m => !(m.readBy ?? []).includes(uid)).length;
  }, [messages]);

  return { messages, loading, sendMessage, markRead, unreadCount };
}
