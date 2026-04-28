"use client";

import { useState, useEffect } from "react";
import { collection, query, where, getDocs, documentId, doc, updateDoc, serverTimestamp, increment } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { Need, Task, Application, TaskUpdate, SEVERITY_CONFIG, CATEGORY_CONFIG, calculatePriorityScore, ApplicationStatus } from "@/lib/types";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { signOut } from "firebase/auth";
import { auth } from "@/lib/firebase";

// ─── Stat Card Component ─────────────────────────────────────
function StatCard({ label, value, sub, color }: { label: string; value: string | number; sub?: string; color: string }) {
  return (
    <div className={`rounded-2xl p-5 ${color} border`}>
      <p className="text-xs font-bold uppercase tracking-widest opacity-70">{label}</p>
      <p className="text-3xl font-extrabold mt-1">{value}</p>
      {sub && <p className="text-xs mt-1 opacity-70">{sub}</p>}
    </div>
  );
}

// ─── Coverage Bar ─────────────────────────────────────────────
function CoverageBar({ assigned, required }: { assigned: number; required: number }) {
  const pct = required > 0 ? Math.min(100, Math.round((assigned / required) * 100)) : 0;
  const color = pct >= 80 ? "bg-green-500" : pct >= 40 ? "bg-amber-400" : "bg-red-500";
  return (
    <div>
      <div className="flex justify-between text-xs text-slate-500 mb-1">
        <span>{pct}% filled</span>
        <span>{assigned}/{required} volunteers</span>
      </div>
      <div className="h-2 w-full rounded-full bg-slate-100">
        <div className={`h-2 rounded-full ${color} transition-all duration-500`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

// ─── Need Card for NGO ────────────────────────────────────────
function NeedCard({ need, tasks }: { need: Need; tasks: Task[] }) {
  const sev = SEVERITY_CONFIG[need.severity] ?? SEVERITY_CONFIG["low"];
  const cat = CATEGORY_CONFIG[need.category] ?? CATEGORY_CONFIG["other"];
  const totalRequired = tasks.reduce((s, t) => s + t.volunteersRequired, 0);
  const totalAssigned = tasks.reduce((s, t) => s + t.volunteersAssigned, 0);

  return (
    <div className={`rounded-2xl border-2 ${sev.border} bg-white shadow-sm p-5`}>
      <div className="flex items-start justify-between gap-2 mb-3">
        <div className="flex items-center gap-2 flex-wrap">
          <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold ${sev.bg} ${sev.color}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${sev.dot}`} />
            {sev.label}
          </span>
          <span className="rounded-full bg-slate-100 text-slate-600 px-2.5 py-1 text-xs">{cat.emoji} {cat.label}</span>
        </div>
        <span className="text-xs text-slate-400 shrink-0">{tasks.length} task{tasks.length !== 1 ? "s" : ""}</span>
      </div>
      <h3 className="font-bold text-slate-900">{need.title}</h3>
      <p className="text-xs text-slate-500 mt-0.5">📍 {need.location}</p>

      {totalRequired > 0 && (
        <div className="mt-3">
          <CoverageBar assigned={totalAssigned} required={totalRequired} />
        </div>
      )}

      <div className="mt-3 flex gap-2">
        <Link href={`/needs/${need.id}`} className="text-xs font-semibold text-indigo-600 hover:text-indigo-800">View Need →</Link>
        <Link href="/create-task" className="text-xs font-semibold text-slate-500 hover:text-slate-700">+ Add Task</Link>
      </div>
    </div>
  );
}

// ─── Main Dashboard ───────────────────────────────────────────
export default function Dashboard() {
  const { user, userData, loading: loadingAuth } = useAuth();
  const router = useRouter();

  // NGO state
  const [ngoNeeds, setNgoNeeds] = useState<Need[]>([]);
  const [ngoTasksByNeed, setNgoTasksByNeed] = useState<Record<string, Task[]>>({});
  const [ngoApps, setNgoApps] = useState<Application[]>([]);
  const [ngoTaskUpdates, setNgoTaskUpdates] = useState<TaskUpdate[]>([]);

  // Volunteer state
  const [applications, setApplications] = useState<Application[]>([]);
  const [recommendedTasks, setRecommendedTasks] = useState<Task[]>([]);
  const [criticalNeeds, setCriticalNeeds] = useState<Need[]>([]);

  const [loadingData, setLoadingData] = useState(true);

  useEffect(() => {
    if (!loadingAuth && !user) router.push("/login");
  }, [user, loadingAuth, router]);

  useEffect(() => {
    if (!userData || !user) return;
    setLoadingData(true);
    if (userData.role === "ngo") {
      loadNgoDashboard(user.uid).finally(() => setLoadingData(false));
    } else {
      loadVolunteerDashboard(user.uid, userData.skills ?? []).finally(() => setLoadingData(false));
    }
  }, [userData, user]);

  // ── NGO Dashboard Loader ─────────────────────────────────
  const loadNgoDashboard = async (uid: string) => {
    // 1. Fetch needs — simple query, sort/filter client-side
    const needsQ = query(collection(db, "needs"), where("createdBy", "==", uid));
    const needsSnap = await getDocs(needsQ);
    const needs: Need[] = [];
    needsSnap.forEach(d => needs.push({ id: d.id, ...d.data() } as Need));
    // Sort newest first client-side
    needs.sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0));
    setNgoNeeds(needs);

    // 2. Fetch all tasks by NGO (batch by 10 needIds)
    const needIds = needs.map(n => n.id);
    const tasksByNeed: Record<string, Task[]> = {};
    needs.forEach(n => { tasksByNeed[n.id] = []; });

    for (let i = 0; i < needIds.length; i += 10) {
      const chunk = needIds.slice(i, i + 10);
      const tQ = query(collection(db, "tasks"), where("needId", "in", chunk));
      const tSnap = await getDocs(tQ);
      tSnap.forEach(d => {
        const task = { id: d.id, ...d.data() } as Task;
        if (tasksByNeed[task.needId]) tasksByNeed[task.needId].push(task);
        else tasksByNeed[task.needId] = [task];
      });
    }
    setNgoTasksByNeed(tasksByNeed);

    // 3. Fetch recent applications to NGO's tasks
    const allTaskIds = Object.values(tasksByNeed).flat().map(t => t.id);
    const recentApps: Application[] = [];
    for (let i = 0; i < allTaskIds.length; i += 10) {
      const chunk = allTaskIds.slice(i, i + 10);
      const aQ = query(collection(db, "applications"), where("taskId", "in", chunk));
      const aSnap = await getDocs(aQ);
      aSnap.forEach(d => recentApps.push({ id: d.id, ...d.data() } as Application));
    }
    setNgoApps(recentApps);

    // 4. Fetch recent task updates (field reports)
    if (allTaskIds.length > 0) {
      const taskUpdates: TaskUpdate[] = [];
      for (let i = 0; i < allTaskIds.length; i += 10) {
        const chunk = allTaskIds.slice(i, i + 10);
        const uQ = query(collection(db, "taskUpdates"), where("taskId", "in", chunk));
        const uSnap = await getDocs(uQ);
        uSnap.forEach(d => taskUpdates.push({ id: d.id, ...d.data() } as TaskUpdate));
      }
      taskUpdates.sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0));
      setNgoTaskUpdates(taskUpdates.slice(0, 10));
    }
  };

  // ── Volunteer Dashboard Loader ───────────────────────────
  const loadVolunteerDashboard = async (uid: string, skills: string[]) => {
    // 1. Applications — single where is fine
    const appsQ = query(collection(db, "applications"), where("volunteerId", "==", uid));
    const appsSnap = await getDocs(appsQ);
    const apps: Application[] = [];
    const taskIds: string[] = [];
    appsSnap.forEach(d => {
      const data = d.data();
      apps.push({ id: d.id, ...data } as Application);
      if (!taskIds.includes(data.taskId)) taskIds.push(data.taskId);
    });
    // Sort newest first client-side
    apps.sort((a, b) => (b.appliedAt?.seconds ?? 0) - (a.appliedAt?.seconds ?? 0));

    // Batch fetch task titles
    const taskMap: Record<string, string> = {};
    for (let i = 0; i < taskIds.length; i += 10) {
      const chunk = taskIds.slice(i, i + 10);
      const tQ = query(collection(db, "tasks"), where(documentId(), "in", chunk));
      const tSnap = await getDocs(tQ);
      tSnap.forEach(d => { taskMap[d.id] = d.data().title ?? "Task"; });
    }
    setApplications(apps.map(a => ({ ...a, taskTitle: taskMap[a.taskId] ?? "Unknown Task" })));

    // 2. Recommended Tasks — single where, sort client-side
    const tasksQ = query(collection(db, "tasks"), where("status", "==", "open"));
    const tasksSnap = await getDocs(tasksQ);
    const allTasks: Task[] = [];
    tasksSnap.forEach(d => allTasks.push({ id: d.id, ...d.data() } as Task));
    const scored = allTasks
      .map(t => ({ ...t, priorityScore: calculatePriorityScore(t, skills) }))
      .sort((a, b) => (b.priorityScore ?? 0) - (a.priorityScore ?? 0))
      .slice(0, 6);
    setRecommendedTasks(scored);

    // 3. Critical Needs — fetch all, filter client-side
    const needsQ = query(collection(db, "needs"), where("severity", "==", "critical"));
    const needsSnap = await getDocs(needsQ);
    const criticals: Need[] = [];
    needsSnap.forEach(d => {
      const n = { id: d.id, ...d.data() } as Need;
      if (n.status !== "resolved") criticals.push(n);
    });
    criticals.sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0));
    setCriticalNeeds(criticals.slice(0, 3));
  };

  if (loadingAuth) {
    return <div className="flex min-h-[70vh] items-center justify-center"><div className="h-10 w-10 animate-spin rounded-full border-4 border-indigo-600 border-t-transparent" /></div>;
  }

  const isNgo = userData?.role === "ngo";

  // NGO computed stats
  const allNgoTasks = Object.values(ngoTasksByNeed).flat();
  const totalRequired = allNgoTasks.reduce((s, t) => s + t.volunteersRequired, 0);
  const totalAssigned = allNgoTasks.reduce((s, t) => s + t.volunteersAssigned, 0);
  const criticalNgoNeeds = ngoNeeds.filter(n => n.severity === "critical");
  const openNeeds = ngoNeeds.filter(n => n.status !== "resolved");

  return (
    <div className="min-h-screen bg-slate-50 py-8 px-4">
      <div className="mx-auto max-w-7xl space-y-8">

        {/* Header */}
        <div className="rounded-2xl bg-gradient-to-r from-indigo-900 to-indigo-700 p-6 sm:p-8 shadow-lg text-white">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <p className="text-indigo-300 text-sm font-medium">Welcome back</p>
              <h1 className="text-2xl sm:text-3xl font-extrabold mt-0.5">{userData?.name}</h1>
              <p className="text-indigo-200 text-sm mt-1 capitalize">
                {isNgo ? "🏢 NGO Account" : "🙋 Volunteer Account"}
                {userData?.skills && userData.skills.length > 0 && (
                  <span className="ml-2 opacity-80">· Skills: {userData.skills.join(", ")}</span>
                )}
              </p>
            </div>
            <div className="flex items-center gap-3">
              {isNgo ? (
                <>
                  <Link href="/needs/create" className="rounded-xl bg-white text-indigo-800 font-bold text-sm px-4 py-2.5 hover:bg-indigo-50 transition-colors shadow">
                    + Report Need
                  </Link>
                  <Link href="/create-task" className="rounded-xl bg-indigo-500 text-white font-bold text-sm px-4 py-2.5 hover:bg-indigo-400 transition-colors border border-indigo-400">
                    + Create Task
                  </Link>
                </>
              ) : (
                <Link href="/tasks" className="rounded-xl bg-white text-indigo-800 font-bold text-sm px-4 py-2.5 hover:bg-indigo-50 transition-colors shadow">
                  Browse Tasks →
                </Link>
              )}
              <button
                onClick={async () => { await signOut(auth); router.push("/login"); }}
                className="rounded-xl border border-indigo-500 text-indigo-200 text-sm px-3 py-2.5 hover:bg-red-600 hover:border-red-600 hover:text-white transition-all"
              >
                Logout
              </button>
            </div>
          </div>
        </div>

        {/* ═══════════════════════════════════════════════
            NGO DASHBOARD
        ═══════════════════════════════════════════════ */}
        {isNgo && (
          <>
            {/* Stat Cards — show skeleton while loading */}
            {loadingData ? (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {[1,2,3,4].map(n => (
                  <div key={n} className="rounded-2xl border border-slate-200 bg-white p-5 animate-pulse">
                    <div className="h-3 w-20 bg-slate-200 rounded mb-3" />
                    <div className="h-8 w-16 bg-slate-200 rounded mb-2" />
                    <div className="h-3 w-24 bg-slate-200 rounded" />
                  </div>
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <StatCard label="Active Needs" value={openNeeds.length} color="bg-blue-50 text-blue-900 border-blue-200" sub="Currently open" />
                <StatCard label="Critical Needs" value={criticalNgoNeeds.length} color="bg-red-50 text-red-900 border-red-200" sub="Needs immediate help" />
                <StatCard label="Total Tasks" value={allNgoTasks.length} color="bg-indigo-50 text-indigo-900 border-indigo-200" sub="Under your needs" />
                <StatCard
                  label="Volunteer Coverage"
                  value={`${totalRequired > 0 ? Math.round((totalAssigned / totalRequired) * 100) : 0}%`}
                  color={
                    totalRequired === 0 ? "bg-slate-50 text-slate-700 border-slate-200" :
                    totalAssigned / totalRequired >= 0.8 ? "bg-green-50 text-green-900 border-green-200" :
                    totalAssigned / totalRequired >= 0.4 ? "bg-amber-50 text-amber-900 border-amber-200" :
                    "bg-red-50 text-red-900 border-red-200"
                  }
                  sub={`${totalAssigned}/${totalRequired} positions filled`}
                />
              </div>
            )}

            {/* ── COVERAGE OVERVIEW PANEL ─────────────────── */}
            {!loadingData && allNgoTasks.length > 0 && (() => {
              const pct = totalRequired > 0 ? Math.round((totalAssigned / totalRequired) * 100) : 0;
              const isLow = pct < 40;
              const isMid = pct >= 40 && pct < 80;
              const barColor = isLow ? "bg-red-500" : isMid ? "bg-amber-400" : "bg-green-500";
              const ringColor = isLow ? "#ef4444" : isMid ? "#f59e0b" : "#22c55e";
              const circumference = 2 * Math.PI * 36; // r=36
              const offset = circumference - (pct / 100) * circumference;
              return (
                <div className={`rounded-2xl border-2 ${isLow ? "border-red-300 bg-red-50" : isMid ? "border-amber-300 bg-amber-50" : "border-green-300 bg-green-50"} p-6 shadow-sm`}>
                  {/* Low coverage warning banner */}
                  {isLow && (
                    <div className="flex items-center gap-3 mb-5 rounded-xl bg-red-600 text-white px-4 py-3">
                      <span className="text-xl animate-pulse">⚠️</span>
                      <div>
                        <p className="font-extrabold text-sm">CRITICAL: Volunteer shortage across your needs!</p>
                        <p className="text-red-100 text-xs mt-0.5">Only {totalAssigned} of {totalRequired} volunteer slots are filled. Share your tasks urgently.</p>
                      </div>
                    </div>
                  )}
                  {isMid && (
                    <div className="flex items-center gap-3 mb-5 rounded-xl bg-amber-500 text-white px-4 py-3">
                      <span className="text-xl">⚠️</span>
                      <p className="font-bold text-sm">Volunteer coverage is low — recruit more volunteers to meet demand.</p>
                    </div>
                  )}

                  <div className="flex items-center gap-6 flex-wrap">
                    {/* SVG Ring */}
                    <div className="relative shrink-0">
                      <svg width="100" height="100" viewBox="0 0 100 100">
                        <circle cx="50" cy="50" r="36" fill="none" stroke="#e2e8f0" strokeWidth="10" />
                        <circle
                          cx="50" cy="50" r="36" fill="none"
                          stroke={ringColor} strokeWidth="10"
                          strokeDasharray={circumference}
                          strokeDashoffset={offset}
                          strokeLinecap="round"
                          transform="rotate(-90 50 50)"
                          style={{ transition: "stroke-dashoffset 0.8s ease" }}
                        />
                        <text x="50" y="50" textAnchor="middle" dominantBaseline="central" fontSize="16" fontWeight="800" fill={ringColor}>
                          {pct}%
                        </text>
                      </svg>
                    </div>

                    <div className="flex-1 min-w-0">
                      <h3 className="text-lg font-extrabold text-slate-900 mb-1">Overall Volunteer Coverage</h3>
                      <p className="text-sm text-slate-600 mb-3">
                        <span className="font-bold text-slate-900">{totalAssigned}</span> of{" "}
                        <span className="font-bold text-slate-900">{totalRequired}</span> volunteer slots filled across all tasks
                      </p>
                      {/* Flat bar */}
                      <div className="h-3 w-full rounded-full bg-white/70 border border-slate-200">
                        <div
                          className={`h-3 rounded-full ${barColor} transition-all duration-700`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <p className="text-xs text-slate-500 mt-1.5">
                        {isLow ? "🔴 Urgent — less than 40% filled" : isMid ? "🟡 Moderate — keep recruiting" : "🟢 Well covered — great job!"}
                      </p>
                    </div>
                  </div>

                  {/* Per-need breakdown */}
                  {ngoNeeds.filter(n => n.status !== "resolved").length > 0 && (
                    <div className="mt-5 pt-4 border-t border-white/60">
                      <p className="text-xs font-bold text-slate-600 uppercase tracking-wider mb-3">Coverage by Need</p>
                      <div className="space-y-2.5">
                        {ngoNeeds.filter(n => n.status !== "resolved").map(need => {
                          const tasks = ngoTasksByNeed[need.id] ?? [];
                          const req = tasks.reduce((s, t) => s + (t.volunteersRequired ?? 0), 0);
                          const asgn = tasks.reduce((s, t) => s + (t.volunteersAssigned ?? 0), 0);
                          const p = req > 0 ? Math.min(100, Math.round((asgn / req) * 100)) : 0;
                          const bc = p >= 80 ? "bg-green-500" : p >= 40 ? "bg-amber-400" : "bg-red-500";
                          const sev = SEVERITY_CONFIG[need.severity] ?? SEVERITY_CONFIG["low"];
                          return (
                            <div key={need.id}>
                              <div className="flex items-center justify-between text-xs mb-1">
                                <span className="font-semibold text-slate-800 truncate max-w-[60%]">
                                  <span className={`inline-block w-2 h-2 rounded-full ${sev.dot} mr-1.5`} />
                                  {need.title}
                                </span>
                                <span className={`font-bold ${p < 40 ? "text-red-600" : p < 80 ? "text-amber-600" : "text-green-600"}`}>
                                  {asgn}/{req} · {p}%
                                </span>
                              </div>
                              <div className="h-1.5 w-full rounded-full bg-white/70 border border-slate-200">
                                <div className={`h-1.5 rounded-full ${bc} transition-all duration-500`} style={{ width: `${p}%` }} />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}


            {/* Critical Needs Alert */}
            {criticalNgoNeeds.length > 0 && (
              <div className="rounded-2xl bg-red-600 p-5 text-white shadow-md">
                <div className="flex items-center gap-3 mb-3">
                  <span className="text-2xl animate-pulse">🚨</span>
                  <p className="font-bold text-lg">You have {criticalNgoNeeds.length} Critical Need{criticalNgoNeeds.length > 1 ? "s" : ""}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {criticalNgoNeeds.map(n => (
                    <Link key={n.id} href={`/needs/${n.id}`}
                      className="rounded-lg bg-white/20 hover:bg-white/30 px-3 py-1.5 text-sm font-semibold transition-colors">
                      {n.title}
                    </Link>
                  ))}
                </div>
              </div>
            )}

            {/* Applications Management Panel */}
            {ngoApps.length > 0 && (
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
                  <div>
                    <h2 className="font-extrabold text-slate-900 text-lg">Volunteer Applications</h2>
                    <p className="text-xs text-slate-400 mt-0.5">Review and coordinate your volunteer team</p>
                  </div>
                  <span className="rounded-full bg-indigo-100 text-indigo-700 text-xs font-bold px-3 py-1">
                    {ngoApps.filter(a => a.status === "pending").length} pending
                  </span>
                </div>
                <div className="divide-y divide-slate-50">
                  {ngoApps.slice(0, 10).map(app => (
                    <div key={app.id} className="flex items-center justify-between gap-4 px-6 py-4 hover:bg-slate-50 transition-colors">
                      <div className="flex items-center gap-3">
                        <div className="h-9 w-9 rounded-full bg-indigo-100 flex items-center justify-center text-sm font-bold text-indigo-700 shrink-0">
                          {(app.volunteerName ?? "V")[0].toUpperCase()}
                        </div>
                        <div>
                          <p className="font-semibold text-slate-900 text-sm">{app.volunteerName || "Volunteer"}</p>
                          <p className="text-xs text-slate-400">{app.taskTitle || "—"}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold capitalize ${
                          app.status === "accepted" || app.status === "in-progress" ? "bg-green-100 text-green-700" :
                          app.status === "completed" ? "bg-purple-100 text-purple-700" :
                          app.status === "rejected" ? "bg-red-100 text-red-700" :
                          "bg-yellow-100 text-yellow-700"
                        }`}>{app.status === "in-progress" ? "🔵 Active" : app.status === "completed" ? "🏆 Done" : app.status}</span>

                        {app.status === "pending" && (
                          <>
                            <button
                              onClick={async () => {
                                // 1. Accept the application
                                await updateDoc(doc(db, "applications", app.id), { status: "accepted", updatedAt: serverTimestamp() });
                                // 2. Increment volunteersAssigned on the task
                                await updateDoc(doc(db, "tasks", app.taskId), { volunteersAssigned: increment(1) });
                                // 3. Update local state so coverage bar refreshes instantly
                                setNgoApps(prev => prev.map(a => a.id === app.id ? { ...a, status: "accepted" } : a));
                                setNgoTasksByNeed(prev => {
                                  const next = { ...prev };
                                  for (const needId of Object.keys(next)) {
                                    next[needId] = next[needId].map(t =>
                                      t.id === app.taskId
                                        ? { ...t, volunteersAssigned: t.volunteersAssigned + 1 }
                                        : t
                                    );
                                  }
                                  return next;
                                });
                              }}
                              className="rounded-lg bg-green-600 text-white text-xs font-bold px-3 py-1.5 hover:bg-green-700 transition-colors"
                            >
                              ✓ Accept
                            </button>
                            <button
                              onClick={async () => {
                                await updateDoc(doc(db, "applications", app.id), { status: "rejected", updatedAt: serverTimestamp() });
                                setNgoApps(prev => prev.map(a => a.id === app.id ? { ...a, status: "rejected" } : a));
                              }}
                              className="rounded-lg bg-red-100 text-red-700 text-xs font-bold px-3 py-1.5 hover:bg-red-200 transition-colors"
                            >
                              ✕ Reject
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Volunteer Activity Feed */}
            {(ngoTaskUpdates.length > 0 || ngoApps.some(a => a.status !== "pending")) && (
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-100">
                  <h2 className="font-extrabold text-slate-900 text-lg flex items-center gap-2">
                    <span className="relative flex h-2.5 w-2.5">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75" />
                      <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-green-500" />
                    </span>
                    Live Activity Feed
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">Real-time volunteer field reports and status updates</p>
                </div>
                <div className="divide-y divide-slate-50 max-h-80 overflow-y-auto">
                  {/* Field reports */}
                  {ngoTaskUpdates.map(update => {
                    const timeAgo = (() => {
                      if (!update.createdAt?.seconds) return "Just now";
                      const diff = (Date.now() / 1000) - update.createdAt.seconds;
                      if (diff < 60) return "Just now";
                      if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
                      return `${Math.floor(diff / 3600)}h ago`;
                    })();
                    return (
                      <div key={update.id} className="flex items-start gap-3 px-6 py-3">
                        <div className="h-8 w-8 rounded-full bg-indigo-100 flex items-center justify-center text-sm font-bold text-indigo-700 shrink-0 mt-0.5">
                          {(update.volunteerName ?? "V")[0].toUpperCase()}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm text-slate-800">
                            <span className="font-semibold">{update.volunteerName}</span>
                            {" "}submitted a field report
                          </p>
                          <p className="text-xs text-slate-500 mt-0.5 line-clamp-1">"{update.message}"</p>
                          <p className="text-xs text-slate-400 mt-0.5">{timeAgo}</p>
                        </div>
                        <span className="text-lg shrink-0">📡</span>
                      </div>
                    );
                  })}
                  {/* Status updates */}
                  {ngoApps.filter(a => a.status !== "pending").map(app => (
                    <div key={`status-${app.id}`} className="flex items-start gap-3 px-6 py-3">
                      <div className="h-8 w-8 rounded-full bg-slate-100 flex items-center justify-center text-sm font-bold text-slate-600 shrink-0 mt-0.5">
                        {(app.volunteerName ?? "V")[0].toUpperCase()}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm text-slate-800">
                          <span className="font-semibold">{app.volunteerName || "A volunteer"}</span>
                          {" "}{app.status === "in-progress" ? "started working on" :
                               app.status === "completed" ? "🏆 completed" :
                               app.status === "accepted" ? "was accepted for" : "applied to"}{" "}
                          <span className="font-medium text-indigo-600">{app.taskTitle}</span>
                        </p>
                      </div>
                      <span className="text-lg shrink-0">
                        {app.status === "in-progress" ? "🔵" : app.status === "completed" ? "🏆" : "✅"}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}


            {/* NGO Needs + Tasks Tree */}
            {loadingData ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {[1,2,3].map(n => (
                  <div key={n} className="bg-white rounded-2xl border border-slate-200 p-5 animate-pulse">
                    <div className="h-4 w-24 bg-slate-200 rounded mb-3" />
                    <div className="h-5 w-2/3 bg-slate-200 rounded mb-2" />
                    <div className="h-2 w-full bg-slate-200 rounded mt-4" />
                  </div>
                ))}
              </div>
            ) : ngoNeeds.length === 0 ? (
              <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-10 text-center">
                <p className="text-4xl mb-3">📋</p>
                <p className="text-lg font-bold text-slate-700">No Community Needs Reported Yet</p>
                <p className="text-sm text-slate-500 mt-1">Start by reporting a community need, then create tasks for volunteers to fulfill.</p>
                <Link href="/needs/create" className="mt-4 inline-block rounded-xl bg-indigo-600 text-white text-sm font-bold px-5 py-2.5 hover:bg-indigo-700">
                  Report First Need →
                </Link>
              </div>
            ) : (
              <div>
                <h2 className="text-xl font-bold text-slate-900 mb-4">Your Active Needs</h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {ngoNeeds.map(need => (
                    <NeedCard key={need.id} need={need} tasks={ngoTasksByNeed[need.id] ?? []} />
                  ))}
                </div>
              </div>
            )}
          </>
        )}

        {/* ═══════════════════════════════════════════════
            VOLUNTEER DASHBOARD
        ═══════════════════════════════════════════════ */}
        {!isNgo && (
          <>
            {/* Stats */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <StatCard label="Active Tasks" value={applications.filter(a => a.status === "accepted" || a.status === "in-progress").length} color="bg-indigo-50 text-indigo-900 border-indigo-200" sub="Accepted + In Progress" />
              <StatCard label="Completed" value={applications.filter(a => a.status === "completed").length} color="bg-green-50 text-green-900 border-green-200" sub="Tasks finished" />
              <StatCard label="Pending" value={applications.filter(a => a.status === "pending").length} color="bg-amber-50 text-amber-900 border-amber-200" sub="Awaiting NGO review" />
              <StatCard label="Top Matches" value={recommendedTasks.length} color="bg-blue-50 text-blue-900 border-blue-200" sub="Personalized for you" />
            </div>

            {/* Active Task Alert */}
            {applications.some(a => a.status === "in-progress") && (
              <div className="flex items-center gap-4 rounded-2xl bg-indigo-600 px-6 py-4 text-white shadow-md">
                <span className="text-3xl">🔵</span>
                <div className="flex-1">
                  <p className="font-bold">You have active tasks in progress!</p>
                  <p className="text-indigo-200 text-sm">Submit field reports and mark complete when done.</p>
                </div>
                <Link href="/my-tasks" className="shrink-0 rounded-xl bg-white text-indigo-700 font-bold text-sm px-4 py-2 hover:bg-indigo-50">
                  Go to My Tasks →
                </Link>
              </div>
            )}

            {/* Critical Needs Alert */}
            {criticalNeeds.length > 0 && (
              <div className="rounded-2xl bg-red-600 p-5 text-white shadow-md">
                <div className="flex items-center gap-3 mb-2">
                  <span className="text-2xl animate-pulse">🚨</span>
                  <div>
                    <p className="font-bold text-lg">Critical Needs Near You Require Help</p>
                    <p className="text-sm text-red-100">These situations are life-threatening. Your skills can make a difference.</p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 mt-3">
                  {criticalNeeds.map(n => (
                    <Link key={n.id} href={`/needs/${n.id}`}
                      className="rounded-lg bg-white/20 hover:bg-white/30 px-3 py-1.5 text-sm font-semibold">
                      {CATEGORY_CONFIG[n.category]?.emoji} {n.title}
                    </Link>
                  ))}
                </div>
              </div>
            )}

            {/* Main 2-col layout */}
            <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
              {/* Recommended Tasks — 3 cols */}
              <div className="lg:col-span-3">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-xl font-bold text-slate-900">⭐ Top Matches for You</h2>
                  <Link href="/tasks" className="text-sm font-semibold text-indigo-600 hover:text-indigo-800">View All →</Link>
                </div>

                {loadingData ? (
                  <div className="space-y-3">
                    {[1,2,3].map(n => (
                      <div key={n} className="bg-white rounded-2xl border border-slate-200 p-4 animate-pulse">
                        <div className="h-4 w-20 bg-slate-200 rounded mb-2" />
                        <div className="h-5 w-3/4 bg-slate-200 rounded mb-2" />
                        <div className="h-2 w-full bg-slate-200 rounded" />
                      </div>
                    ))}
                  </div>
                ) : recommendedTasks.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center text-slate-400">
                    <p>No recommended tasks right now.</p>
                    <Link href="/tasks" className="mt-2 inline-block text-indigo-600 text-sm font-medium hover:underline">Browse all tasks</Link>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {recommendedTasks.map((task, idx) => {
                      const sev = SEVERITY_CONFIG[task.severity] ?? SEVERITY_CONFIG["low"];
                      const coveragePct = task.volunteersRequired > 0
                        ? Math.min(100, Math.round((task.volunteersAssigned / task.volunteersRequired) * 100))
                        : 0;
                      return (
                        <div key={task.id} className={`bg-white rounded-2xl border-2 ${sev.border} p-4 shadow-sm`}>
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex-1">
                              <div className="flex items-center gap-2 flex-wrap mb-1">
                                <span className={`text-xs font-bold rounded-full px-2 py-0.5 ${sev.bg} ${sev.color}`}>{sev.label}</span>
                                {idx === 0 && <span className="text-xs font-bold rounded-full bg-indigo-100 text-indigo-700 px-2 py-0.5">⭐ #1 Match</span>}
                              </div>
                              <p className="font-bold text-slate-900 text-sm">{task.title}</p>
                              {task.needTitle && <p className="text-xs text-slate-400 mt-0.5">{task.needTitle}</p>}
                              <div className="text-xs text-slate-500 mt-1 flex gap-3">
                                <span>📍 {task.location}</span>
                                <span>📅 {task.date}</span>
                              </div>
                            </div>
                            <Link href={`/needs/${task.needId}`}
                              className="shrink-0 rounded-xl bg-indigo-600 text-white text-xs font-bold px-3 py-1.5 hover:bg-indigo-700">
                              Apply
                            </Link>
                          </div>
                          <div className="mt-2">
                            <CoverageBar assigned={task.volunteersAssigned} required={task.volunteersRequired} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* My Tasks Quick View — 2 cols */}
              <div className="lg:col-span-2">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-xl font-bold text-slate-900">My Tasks</h2>
                  <Link href="/my-tasks" className="text-sm font-semibold text-indigo-600 hover:text-indigo-800">Manage →</Link>
                </div>
                {applications.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center text-slate-400 text-sm">
                    <p className="text-3xl mb-2">📬</p>
                    <p>You haven't applied to any tasks yet.</p>
                    <Link href="/tasks" className="mt-2 inline-block text-indigo-600 font-medium hover:underline text-sm">Browse tasks →</Link>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {applications.slice(0, 5).map(app => (
                      <div key={app.id} className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
                        <div className="flex justify-between items-start">
                          <p className="font-semibold text-slate-800 text-sm">{app.taskTitle}</p>
                          <span className={`shrink-0 ml-2 rounded-full px-2.5 py-0.5 text-xs font-bold capitalize ${
                            app.status === "accepted" ? "bg-green-100 text-green-700" :
                            app.status === "in-progress" ? "bg-indigo-100 text-indigo-700" :
                            app.status === "completed" ? "bg-purple-100 text-purple-700" :
                            app.status === "rejected" ? "bg-red-100 text-red-700" :
                            "bg-yellow-100 text-yellow-700"
                          }`}>{app.status}</span>
                        </div>
                        {(app.status === "accepted" || app.status === "in-progress") && (
                          <Link href="/my-tasks" className="text-xs text-indigo-600 font-semibold hover:underline mt-1 block">
                            {app.status === "accepted" ? "→ Start this task" : "→ Submit field report"}
                          </Link>
                        )}
                      </div>
                    ))}
                    {applications.length > 5 && (
                      <Link href="/my-tasks" className="block text-center text-sm text-indigo-600 font-semibold hover:underline py-2">
                        View all {applications.length} applications →
                      </Link>
                    )}
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

