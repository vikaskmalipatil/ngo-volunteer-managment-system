"use client";

import { useState, useEffect } from "react";
import {
  collection,
  query,
  where,
  getDocs,
  orderBy,
  documentId,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { Task, calculatePriorityScore } from "@/lib/types";

export function useTasks(options?: {
  needId?: string;
  createdBy?: string;
  status?: string;
  userSkills?: string[];
  sortByPriority?: boolean;
}) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchTasks = async () => {
      try {
        setLoading(true);
        const constraints: any[] = [orderBy("createdAt", "desc")];

        if (options?.needId) constraints.unshift(where("needId", "==", options.needId));
        if (options?.createdBy) constraints.unshift(where("createdBy", "==", options.createdBy));
        if (options?.status) constraints.unshift(where("status", "==", options.status));

        const q = query(collection(db, "tasks"), ...constraints);
        const snapshot = await getDocs(q);
        let fetched: Task[] = [];
        snapshot.forEach(d => fetched.push({ id: d.id, ...d.data() } as Task));

        // Apply priority scoring
        fetched = fetched.map(task => ({
          ...task,
          priorityScore: calculatePriorityScore(task, options?.userSkills || []),
        }));

        if (options?.sortByPriority) {
          fetched.sort((a, b) => (b.priorityScore ?? 0) - (a.priorityScore ?? 0));
        }

        setTasks(fetched);
      } catch (err: any) {
        console.error("useTasks error:", err);
        setError(err.message);
      } finally {
        setLoading(false);
      }
    };

    fetchTasks();
  }, [options?.needId, options?.createdBy, options?.status]);

  return { tasks, loading, error, setTasks };
}

// Batch fetch tasks by IDs (fixes N+1 pattern)
export async function fetchTasksByIds(ids: string[]): Promise<Task[]> {
  if (!ids.length) return [];
  const result: Task[] = [];
  for (let i = 0; i < ids.length; i += 10) {
    const chunk = ids.slice(i, i + 10);
    const q = query(collection(db, "tasks"), where(documentId(), "in", chunk));
    const snap = await getDocs(q);
    snap.forEach(d => result.push({ id: d.id, ...d.data() } as Task));
  }
  return result;
}
