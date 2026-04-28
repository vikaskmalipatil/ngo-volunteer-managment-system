"use client";

import { useState, useEffect, useCallback } from "react";
import {
  collection, query, where, getDocs, doc, updateDoc,
  addDoc, serverTimestamp, documentId,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import {
  Application, Task, TaskUpdate, SEVERITY_CONFIG, ApplicationStatus,
} from "@/lib/types";
import { useRouter } from "next/navigation";
import Link from "next/link";
import TaskChat from "@/components/TaskChat";

// ─── Helpers ─────────────────────────────────────────────────

const STATUS_CONFIG: Record<ApplicationStatus, { label: string; color: string; bg: string; border: string; icon: string }> = {
  pending: { label: "Pending Review", color: "text-yellow-700", bg: "bg-yellow-50", border: "border-yellow-300", icon: "⏳" },
  accepted: { label: "Accepted", color: "text-blue-700", bg: "bg-blue-50", border: "border-blue-300", icon: "✅" },
  "in-progress": { label: "In Progress", color: "text-indigo-700", bg: "bg-indigo-50", border: "border-indigo-300", icon: "🔵" },
  completed: { label: "Completed", color: "text-green-700", bg: "bg-green-50", border: "border-green-300", icon: "🏆" },
  rejected: { label: "Rejected", color: "text-red-700", bg: "bg-red-50", border: "border-red-300", icon: "❌" },
};

function StatusBadge({ status }: { status: ApplicationStatus }) {
  const cfg = STATUS_CONFIG[status] ?? STATUS_CONFIG["pending"];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${cfg.color} ${cfg.bg} ${cfg.border}`}>
      {cfg.icon} {cfg.label}
    </span>
  );
}

function TimelineItem({ update, isLast }: { update: TaskUpdate; isLast: boolean }) {
  const timeAgo = (() => {
    if (!update.createdAt?.seconds) return "Just now";
    const diff = (Date.now() / 1000) - update.createdAt.seconds;
    if (diff < 60) return "Just now";
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
    return `${Math.floor(diff / 86400)}d ago`;
  })();

  return (
    <div className="flex gap-3">
      <div className="flex flex-col items-center">
        <div className="h-8 w-8 rounded-full bg-indigo-100 border-2 border-indigo-400 flex items-center justify-center text-sm shrink-0">
          📝
        </div>
        {!isLast && <div className="w-0.5 flex-1 bg-indigo-100 mt-1" />}
      </div>
      <div className={`pb-4 flex-1 ${isLast ? "" : ""}`}>
        <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-sm">
          <p className="text-sm text-slate-800 leading-relaxed">{update.message}</p>
          <p className="text-xs text-slate-400 mt-1.5">{timeAgo}</p>
        </div>
      </div>
    </div>
  );
}

// ─── Task Card with full lifecycle controls ───────────────────

function ActiveTaskCard({
  app,
  task,
  updates,
  currentUserId,
  currentUserName,
  ngoId,
  onStatusChange,
  onSubmitUpdate,
}: {
  app: Application;
  task: Task;
  updates: TaskUpdate[];
  currentUserId: string;
  currentUserName: string;
  ngoId?: string;
  onStatusChange: (appId: string, taskId: string, newStatus: ApplicationStatus) => Promise<void>;
  onSubmitUpdate: (taskId: string, message: string) => Promise<void>;
}) {
  const [showUpdates, setShowUpdates] = useState(false);
  const [updateText, setUpdateText] = useState("");
  const [submittingUpdate, setSubmittingUpdate] = useState(false);
  const [changingStatus, setChangingStatus] = useState(false);

  const sev = SEVERITY_CONFIG[task.severity] ?? SEVERITY_CONFIG["low"];
  const coveragePct = task.volunteersRequired > 0
    ? Math.min(100, Math.round((task.volunteersAssigned / task.volunteersRequired) * 100))
    : 0;

  const handleStatusChange = async (newStatus: ApplicationStatus) => {
    setChangingStatus(true);
    await onStatusChange(app.id, task.id, newStatus);
    setChangingStatus(false);
  };

  const handleUpdate = async () => {
    if (!updateText.trim()) return;
    setSubmittingUpdate(true);
    await onSubmitUpdate(task.id, updateText.trim());
    setUpdateText("");
    setSubmittingUpdate(false);
    setShowUpdates(true);
  };

  return (
    <div className={`bg-white rounded-2xl border-2 ${sev.border} shadow-sm overflow-hidden`}>
      {/* Header */}
      <div className="p-5">
        <div className="flex items-start justify-between gap-3 mb-3">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap mb-2">
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${sev.bg} ${sev.color}`}>{sev.label}</span>
              <StatusBadge status={app.status} />
              {updates.length > 0 && (
                <span className="rounded-full bg-slate-100 text-slate-600 px-2.5 py-0.5 text-xs font-medium">
                  {updates.length} update{updates.length !== 1 ? "s" : ""}
                </span>
              )}
            </div>
            <h3 className="font-extrabold text-slate-900 text-base">{task.title}</h3>
            {task.needTitle && <p className="text-xs text-slate-400 mt-0.5">📌 {task.needTitle}</p>}
            <p className="text-sm text-slate-500 mt-1 line-clamp-2">{task.description}</p>
            <div className="flex gap-3 mt-2 text-xs text-slate-400">
              <span>📅 {task.date}</span>
              <span>📍 {task.location}</span>
            </div>
          </div>
        </div>

        {/* Coverage */}
        <div className="mt-3">
          <div className="flex justify-between text-xs text-slate-500 mb-1">
            <span>Team Coverage</span>
            <span>{task.volunteersAssigned}/{task.volunteersRequired} volunteers</span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-slate-100">
            <div className={`h-1.5 rounded-full transition-all ${coveragePct >= 80 ? "bg-green-500" : coveragePct >= 40 ? "bg-amber-400" : "bg-red-500"}`}
              style={{ width: `${coveragePct}%` }} />
          </div>
        </div>

        {/* Action Buttons based on status */}
        {app.status === "accepted" && (
          <div className="mt-4 flex gap-2">
            <button
              onClick={() => handleStatusChange("in-progress")}
              disabled={changingStatus}
              className="flex-1 rounded-xl bg-indigo-600 text-white text-sm font-bold py-2.5 hover:bg-indigo-700 disabled:opacity-60 transition-all shadow"
            >
              {changingStatus ? "Updating…" : "🔵 Start Task"}
            </button>
          </div>
        )}

        {app.status === "in-progress" && (
          <div className="mt-4 flex gap-2">
            <button
              onClick={() => handleStatusChange("completed")}
              disabled={changingStatus}
              className="flex-1 rounded-xl bg-green-600 text-white text-sm font-bold py-2.5 hover:bg-green-700 disabled:opacity-60 transition-all shadow"
            >
              {changingStatus ? "Updating…" : "🏆 Mark Complete"}
            </button>
          </div>
        )}

        {app.status === "completed" && (
          <div className="mt-4 rounded-xl bg-green-50 border border-green-200 p-3 text-center">
            <p className="text-green-700 font-bold text-sm">🏆 Task Completed! Great work.</p>
          </div>
        )}
      </div>

      {/* TaskChat — real-time coordination with NGO */}
      <div className="border-t border-slate-100 p-5">
        <TaskChat
          taskId={task.id}
          taskTitle={task.title}
          needId={task.needId}
          currentUserId={currentUserId}
          currentUserName={currentUserName}
          currentUserRole="volunteer"
          recipientIds={ngoId ? [ngoId] : []}
          compact
        />
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────

export default function MyTasksPage() {
  const { user, userData, loading: loadingAuth } = useAuth();
  const router = useRouter();

  const [applications, setApplications] = useState<Application[]>([]);
  const [taskMap, setTaskMap] = useState<Record<string, Task>>({});
  const [updatesByTask, setUpdatesByTask] = useState<Record<string, TaskUpdate[]>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!loadingAuth && (!user || userData?.role !== "volunteer")) {
      router.push("/login");
    }
  }, [user, userData, loadingAuth, router]);

  const loadData = useCallback(async () => {
    if (!user) return;
    try {
      // 1. Fetch applications
      const appsQ = query(collection(db, "applications"), where("volunteerId", "==", user.uid));
      const appsSnap = await getDocs(appsQ);
      const apps: Application[] = [];
      const taskIds: string[] = [];
      appsSnap.forEach(d => {
        const data = { id: d.id, ...d.data() } as Application;
        apps.push(data);
        if (data.taskId && !taskIds.includes(data.taskId)) taskIds.push(data.taskId);
      });
      // Sort by status priority
      const statusOrder: Record<string, number> = { "in-progress": 0, accepted: 1, pending: 2, completed: 3, rejected: 4 };
      apps.sort((a, b) => (statusOrder[a.status] ?? 9) - (statusOrder[b.status] ?? 9));
      setApplications(apps);

      // 2. Batch fetch tasks
      const tasks: Record<string, Task> = {};
      for (let i = 0; i < taskIds.length; i += 10) {
        const chunk = taskIds.slice(i, i + 10);
        const q = query(collection(db, "tasks"), where(documentId(), "in", chunk));
        const snap = await getDocs(q);
        snap.forEach(d => { tasks[d.id] = { id: d.id, ...d.data() } as Task; });
      }
      setTaskMap(tasks);

      // 3. Batch fetch task updates for all tasks
      const updates: Record<string, TaskUpdate[]> = {};
      for (let i = 0; i < taskIds.length; i += 10) {
        const chunk = taskIds.slice(i, i + 10);
        const q = query(collection(db, "taskUpdates"), where("taskId", "in", chunk));
        const snap = await getDocs(q);
        snap.forEach(d => {
          const u = { id: d.id, ...d.data() } as TaskUpdate;
          if (!updates[u.taskId]) updates[u.taskId] = [];
          updates[u.taskId].push(u);
        });
      }
      // Sort each task's updates newest first
      Object.values(updates).forEach(arr =>
        arr.sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0))
      );
      setUpdatesByTask(updates);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => { loadData(); }, [loadData]);

  const handleStatusChange = async (appId: string, taskId: string, newStatus: ApplicationStatus) => {
    await updateDoc(doc(db, "applications", appId), {
      status: newStatus,
      updatedAt: serverTimestamp(),
    });
    setApplications(prev => prev.map(a => a.id === appId ? { ...a, status: newStatus } : a));
    // If starting task, also update task status to in-progress
    if (newStatus === "in-progress") {
      await updateDoc(doc(db, "tasks", taskId), { status: "in-progress" });
      setTaskMap(prev => ({ ...prev, [taskId]: { ...prev[taskId], status: "in-progress" } }));
    }
    if (newStatus === "completed") {
      // Update task's volunteersAssigned count could be done here
      await updateDoc(doc(db, "applications", appId), { completedAt: serverTimestamp() });
    }
  };

  const handleSubmitUpdate = async (taskId: string, message: string) => {
    const task = taskMap[taskId];
    const newUpdate: Omit<TaskUpdate, "id"> = {
      taskId,
      needId: task?.needId ?? "",
      volunteerId: user!.uid,
      volunteerName: userData!.name,
      message,
      createdAt: serverTimestamp(),
    };
    const docRef = await addDoc(collection(db, "taskUpdates"), newUpdate);
    // Optimistic update
    const optimistic: TaskUpdate = { ...newUpdate, id: docRef.id, createdAt: { seconds: Date.now() / 1000 } };
    setUpdatesByTask(prev => ({
      ...prev,
      [taskId]: [optimistic, ...(prev[taskId] ?? [])],
    }));
  };

  if (loadingAuth || loading) {
    return (
      <div className="min-h-screen bg-slate-50 py-8 px-4">
        <div className="mx-auto max-w-3xl animate-pulse space-y-4">
          {[1, 2, 3].map(n => (
            <div key={n} className="bg-white rounded-2xl border border-slate-200 p-6">
              <div className="h-4 w-24 bg-slate-200 rounded mb-3" />
              <div className="h-6 w-1/2 bg-slate-200 rounded mb-2" />
              <div className="h-4 w-full bg-slate-200 rounded" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  // Categorize applications
  const active = applications.filter(a => a.status === "accepted" || a.status === "in-progress");
  const pending = applications.filter(a => a.status === "pending");
  const completed = applications.filter(a => a.status === "completed");
  const rejected = applications.filter(a => a.status === "rejected");

  // Impact metrics
  const totalPeopleHelped = completed.reduce((sum, a) => {
    const task = taskMap[a.taskId];
    return sum + (task?.volunteersRequired ?? 0);
  }, 0);

  return (
    <div className="min-h-screen bg-slate-50 py-8 px-4">
      <div className="mx-auto max-w-3xl space-y-8">

        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-extrabold text-slate-900">My Tasks</h1>
            <p className="text-slate-500 mt-1">Your volunteer coordination center</p>
          </div>
          <Link href="/tasks" className="rounded-xl bg-indigo-600 text-white text-sm font-bold px-4 py-2.5 hover:bg-indigo-700 transition-colors">
            Browse Tasks →
          </Link>
        </div>

        {/* Impact Banner */}
        {(completed.length > 0 || active.length > 0) && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: "Active Tasks", value: active.length, icon: "🔵", color: "bg-indigo-50 border-indigo-200 text-indigo-900" },
              { label: "Completed", value: completed.length, icon: "🏆", color: "bg-green-50 border-green-200 text-green-900" },
              { label: "Pending", value: pending.length, icon: "⏳", color: "bg-amber-50 border-amber-200 text-amber-900" },
              { label: "People Helped", value: `${totalPeopleHelped}+`, icon: "👥", color: "bg-purple-50 border-purple-200 text-purple-900" },
            ].map(stat => (
              <div key={stat.label} className={`rounded-2xl border p-4 ${stat.color}`}>
                <p className="text-2xl">{stat.icon}</p>
                <p className="text-2xl font-extrabold mt-1">{stat.value}</p>
                <p className="text-xs font-semibold opacity-70 mt-0.5">{stat.label}</p>
              </div>
            ))}
          </div>
        )}

        {/* In-Progress Alert */}
        {active.filter(a => a.status === "in-progress").length > 0 && (
          <div className="flex items-center gap-3 rounded-2xl bg-indigo-600 px-5 py-4 text-white shadow-md">
            <span className="text-2xl">🔵</span>
            <div>
              <p className="font-bold">You have {active.filter(a => a.status === "in-progress").length} task{active.filter(a => a.status === "in-progress").length > 1 ? "s" : ""} in progress!</p>
              <p className="text-indigo-200 text-sm">Remember to submit field reports and mark complete when done.</p>
            </div>
          </div>
        )}

        {/* ── ACTIVE TASKS ─────────────────────────────── */}
        {active.length > 0 && (
          <section>
            <h2 className="text-lg font-extrabold text-slate-900 mb-4 flex items-center gap-2">
              <span>🔵</span> Active Tasks
              <span className="rounded-full bg-indigo-100 text-indigo-700 text-xs font-bold px-2 py-0.5">{active.length}</span>
            </h2>
            <div className="space-y-4">
              {active.map(app => {
                const task = taskMap[app.taskId];
                if (!task) return null;
                return (
                  <ActiveTaskCard
                    key={app.id}
                    app={app}
                    task={task}
                    updates={updatesByTask[task.id] ?? []}
                    currentUserId={user!.uid}
                    currentUserName={userData!.name}
                    ngoId={task.createdBy}
                    onStatusChange={handleStatusChange}
                    onSubmitUpdate={handleSubmitUpdate}
                  />
                );
              })}
            </div>
          </section>
        )}

        {/* ── PENDING ──────────────────────────────────── */}
        {pending.length > 0 && (
          <section>
            <h2 className="text-lg font-extrabold text-slate-900 mb-4 flex items-center gap-2">
              <span>⏳</span> Awaiting Review
              <span className="rounded-full bg-amber-100 text-amber-700 text-xs font-bold px-2 py-0.5">{pending.length}</span>
            </h2>
            <div className="space-y-3">
              {pending.map(app => {
                const task = taskMap[app.taskId];
                return (
                  <div key={app.id} className="bg-white rounded-2xl border border-amber-200 p-4 shadow-sm">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-bold text-slate-900">{task?.title ?? app.taskTitle ?? "Task"}</p>
                        {task?.needTitle && <p className="text-xs text-slate-400">📌 {task.needTitle}</p>}
                        <p className="text-xs text-slate-500 mt-0.5">📍 {task?.location} · 📅 {task?.date}</p>
                      </div>
                      <StatusBadge status="pending" />
                    </div>
                    <p className="text-xs text-slate-400 mt-2">Application submitted — waiting for NGO to review.</p>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* ── COMPLETED ────────────────────────────────── */}
        {completed.length > 0 && (
          <section>
            <h2 className="text-lg font-extrabold text-slate-900 mb-4 flex items-center gap-2">
              <span>🏆</span> Completed
              <span className="rounded-full bg-green-100 text-green-700 text-xs font-bold px-2 py-0.5">{completed.length}</span>
            </h2>
            <div className="space-y-3">
              {completed.map(app => {
                const task = taskMap[app.taskId];
                const taskUpdates = updatesByTask[app.taskId] ?? [];
                return (
                  <div key={app.id} className="bg-white rounded-2xl border border-green-200 p-4 shadow-sm">
                    <div className="flex items-start justify-between gap-3 mb-2">
                      <div>
                        <p className="font-bold text-slate-900">{task?.title ?? "Task"}</p>
                        {task?.needTitle && <p className="text-xs text-slate-400">📌 {task.needTitle}</p>}
                      </div>
                      <StatusBadge status="completed" />
                    </div>
                    <p className="text-xs text-green-700 bg-green-50 rounded-lg px-3 py-1.5 border border-green-200">
                      👥 Contributed to helping {task?.volunteersRequired ?? 0}+ people through this task.
                    </p>
                    {taskUpdates.length > 0 && (
                      <p className="text-xs text-slate-400 mt-1.5">{taskUpdates.length} field report{taskUpdates.length > 1 ? "s" : ""} submitted</p>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* ── EMPTY STATE ───────────────────────────────── */}
        {applications.length === 0 && (
          <div className="rounded-2xl bg-white border border-slate-200 p-12 text-center shadow-sm">
            <p className="text-5xl mb-4">🙋</p>
            <h2 className="text-xl font-extrabold text-slate-800 mb-2">No Task Applications Yet</h2>
            <p className="text-slate-500 text-sm mb-6 max-w-sm mx-auto">
              Find tasks that match your skills, apply, and start making a real difference in your community.
            </p>
            <div className="flex flex-col sm:flex-row gap-3 justify-center">
              <Link href="/tasks" className="rounded-xl bg-indigo-600 text-white font-bold text-sm px-6 py-3 hover:bg-indigo-700 shadow transition-all">
                Browse Available Tasks
              </Link>
              <Link href="/needs" className="rounded-xl border border-slate-200 text-slate-700 font-semibold text-sm px-6 py-3 hover:border-indigo-300 hover:text-indigo-700 transition-all">
                View Active Needs
              </Link>
            </div>
          </div>
        )}

        {/* Rejected (collapsed, low priority) */}
        {rejected.length > 0 && (
          <p className="text-xs text-slate-400 text-center">
            {rejected.length} application{rejected.length > 1 ? "s" : ""} rejected by NGO.{" "}
            <Link href="/tasks" className="text-indigo-500 hover:underline">Find other tasks →</Link>
          </p>
        )}
      </div>
    </div>
  );
}
