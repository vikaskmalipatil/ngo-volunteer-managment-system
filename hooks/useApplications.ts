"use client";

import { useState, useEffect } from "react";
import { collection, query, where, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { Application } from "@/lib/types";
import { fetchTasksByIds } from "./useTasks";

export function useApplications(volunteerId: string | undefined) {
  const [applications, setApplications] = useState<Application[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!volunteerId) {
      setLoading(false);
      return;
    }
    const fetch = async () => {
      try {
        setLoading(true);
        const q = query(
          collection(db, "applications"),
          where("volunteerId", "==", volunteerId)
        );
        const snap = await getDocs(q);
        const apps: Application[] = [];
        const taskIds: string[] = [];

        snap.forEach(d => {
          const data = d.data();
          apps.push({ id: d.id, ...data } as Application);
          if (data.taskId && !taskIds.includes(data.taskId)) taskIds.push(data.taskId);
        });

        // Batch fetch task titles (no N+1!)
        const tasks = await fetchTasksByIds(taskIds);
        const taskMap: Record<string, string> = {};
        tasks.forEach(t => { taskMap[t.id] = t.title; });

        const enriched = apps.map(a => ({
          ...a,
          taskTitle: taskMap[a.taskId] ?? "Unknown Task",
        }));

        setApplications(enriched);
      } catch (err: any) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    };
    fetch();
  }, [volunteerId]);

  return { applications, loading, error };
}
