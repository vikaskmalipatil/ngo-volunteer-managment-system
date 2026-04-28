import { useEffect, useState } from "react";
import { collection, query, where, onSnapshot, writeBatch, doc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { AppNotification } from "@/lib/types";

export function useNotifications(userId: string | null | undefined) {
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    if (!userId) return;

    const q = query(
      collection(db, "notifications"),
      where("userId", "==", userId),
      where("read", "==", false)
    );

    const unsub = onSnapshot(q, (snap) => {
      const list: AppNotification[] = [];
      snap.forEach(d => list.push({ id: d.id, ...d.data() } as AppNotification));
      list.sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0));
      setNotifications(list);
      setUnreadCount(list.length);
    }, (err) => {
      console.error("useNotifications error:", err);
    });

    return () => unsub();
  }, [userId]);

  const markAllRead = async () => {
    if (!notifications.length) return;
    const batch = writeBatch(db);
    notifications.forEach(n => {
      batch.update(doc(db, "notifications", n.id), { read: true });
    });
    await batch.commit();
  };

  return { notifications, unreadCount, markAllRead };
}
