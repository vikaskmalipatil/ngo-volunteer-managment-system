"use client";

import { useState, useEffect, useMemo } from "react";
import { collection, getDocs, query, where, addDoc, serverTimestamp } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { Task, SEVERITY_CONFIG, calculatePriorityScore } from "@/lib/types";
import { useRouter } from "next/navigation";
import Link from "next/link";

type SortMode = "recommended" | "urgency" | "newest" | "coverage";

export default function TasksPage() {
  const { user, userData, loading: loadingAuth } = useAuth();
  const router = useRouter();

  const [tasks, setTasks] = useState<Task[]>([]);
  const [loadingTasks, setLoadingTasks] = useState(true);

  const [filterSkill, setFilterSkill] = useState("");
  const [filterLocation, setFilterLocation] = useState("");
  const [filterSeverity, setFilterSeverity] = useState("all");
  const [sortMode, setSortMode] = useState<SortMode>("recommended");

  const [applyingTo, setApplyingTo] = useState<string | null>(null);
  const [appliedTasks, setAppliedTasks] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!loadingAuth && !user) router.push("/login");
  }, [user, loadingAuth, router]);

  // Prefetch user's existing applications to mark already-applied tasks
  useEffect(() => {
    if (!user) return;
    const fetchApplied = async () => {
      const q = query(collection(db, "applications"), where("volunteerId", "==", user.uid));
      const snap = await getDocs(q);
      const ids = new Set<string>();
      snap.forEach(d => ids.add(d.data().taskId));
      setAppliedTasks(ids);
    };
    fetchApplied();
  }, [user]);

  useEffect(() => {
    const fetchTasks = async () => {
      try {
        // Simple collection fetch — filter by status only (no orderBy to avoid needing a composite index)
        const q = query(collection(db, "tasks"), where("status", "==", "open"));
        const snap = await getDocs(q);
        const fetched: Task[] = [];
        snap.forEach(d => fetched.push({ id: d.id, ...d.data() } as Task));
        // Sort newest first client-side
        fetched.sort((a, b) => {
          const aTime = a.createdAt?.seconds ?? 0;
          const bTime = b.createdAt?.seconds ?? 0;
          return bTime - aTime;
        });
        // Apply priority scores
        const scored = fetched.map(t => ({
          ...t,
          priorityScore: calculatePriorityScore(t, userData?.skills ?? []),
        }));
        setTasks(scored);
      } catch (err) {
        console.error(err);
      } finally {
        setLoadingTasks(false);
      }
    };
    fetchTasks();
  }, [userData?.skills]);

  const handleApply = async (task: Task) => {
    if (!user) return;
    setApplyingTo(task.id);
    try {
      await addDoc(collection(db, "applications"), {
        taskId: task.id,
        needId: task.needId,
        taskTitle: task.title,
        volunteerId: user.uid,
        volunteerName: userData?.name ?? "",
        status: "pending",
        appliedAt: serverTimestamp(),
      });
      setAppliedTasks(prev => new Set(prev).add(task.id));
    } catch {
      alert("Failed to apply. Please try again.");
    } finally {
      setApplyingTo(null);
    }
  };

  const displayTasks = useMemo(() => {
    let result = tasks;
    if (filterSkill) {
      const q = filterSkill.toLowerCase();
      result = result.filter(t => t.skillsRequired.some(s => s.toLowerCase().includes(q)));
    }
    if (filterLocation) {
      const q = filterLocation.toLowerCase();
      result = result.filter(t => t.location.toLowerCase().includes(q));
    }
    if (filterSeverity !== "all") {
      result = result.filter(t => t.severity === filterSeverity);
    }

    const sorted = [...result];
    if (sortMode === "recommended") sorted.sort((a, b) => (b.priorityScore ?? 0) - (a.priorityScore ?? 0));
    else if (sortMode === "urgency") {
      const sOrder = { critical: 0, high: 1, medium: 2, low: 3 };
      sorted.sort((a, b) => (sOrder[a.severity] ?? 9) - (sOrder[b.severity] ?? 9));
    } else if (sortMode === "coverage") {
      sorted.sort((a, b) => {
        const aRatio = a.volunteersAssigned / (a.volunteersRequired || 1);
        const bRatio = b.volunteersAssigned / (b.volunteersRequired || 1);
        return aRatio - bRatio;
      });
    }
    return sorted;
  }, [tasks, filterSkill, filterLocation, filterSeverity, sortMode]);

  const criticalCount = displayTasks.filter(t => t.severity === "critical").length;

  if (loadingAuth) {
    return <div className="flex min-h-[60vh] items-center justify-center"><div className="h-8 w-8 animate-spin rounded-full border-4 border-indigo-600 border-t-transparent" /></div>;
  }

  return (
    <div className="min-h-screen bg-slate-50 py-8 px-4">
      <div className="mx-auto max-w-7xl">
        {/* Header */}
        <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold text-slate-900">Task Browser</h1>
            <p className="text-slate-500 mt-1">Smart-sorted tasks powered by urgency, skill match, and demand.</p>
          </div>
          <Link href="/needs" className="text-sm font-semibold text-indigo-600 hover:text-indigo-800">
            View Active Needs →
          </Link>
        </div>

        {/* Critical Banner */}
        {criticalCount > 0 && (
          <div className="mb-5 flex items-center gap-3 rounded-xl bg-red-600 px-5 py-3 text-white shadow-md">
            <span className="text-xl animate-pulse">🚨</span>
            <p className="font-semibold text-sm">{criticalCount} critical task{criticalCount > 1 ? "s" : ""} need immediate volunteers!</p>
          </div>
        )}

        {/* Filters + Sort */}
        <div className="mb-6 bg-white rounded-2xl border border-slate-200 shadow-sm p-4">
          <div className="flex flex-wrap gap-3">
            <div className="flex-1 min-w-[150px]">
              <label className="block text-xs font-semibold text-slate-400 mb-1">SKILL</label>
              <input type="text" value={filterSkill}
                onChange={e => setFilterSkill(e.target.value)}
                placeholder="Search skills..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" />
            </div>
            <div className="flex-1 min-w-[150px]">
              <label className="block text-xs font-semibold text-slate-400 mb-1">LOCATION</label>
              <input type="text" value={filterLocation}
                onChange={e => setFilterLocation(e.target.value)}
                placeholder="Filter by city..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" />
            </div>
            <div className="flex-1 min-w-[130px]">
              <label className="block text-xs font-semibold text-slate-400 mb-1">SEVERITY</label>
              <select value={filterSeverity} onChange={e => setFilterSeverity(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500">
                <option value="all">All</option>
                <option value="critical">🔴 Critical</option>
                <option value="high">🟠 High</option>
                <option value="medium">🟡 Medium</option>
                <option value="low">🟢 Low</option>
              </select>
            </div>
            <div className="flex-1 min-w-[160px]">
              <label className="block text-xs font-semibold text-slate-400 mb-1">SORT BY</label>
              <select value={sortMode} onChange={e => setSortMode(e.target.value as SortMode)}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500">
                <option value="recommended">⭐ Recommended for You</option>
                <option value="urgency">🚨 Most Urgent</option>
                <option value="coverage">📊 Least Covered</option>
                <option value="newest">🕐 Newest</option>
              </select>
            </div>
          </div>
          <p className="mt-3 text-xs text-slate-400">{displayTasks.length} task{displayTasks.length !== 1 ? "s" : ""} found</p>
        </div>

        {/* Task Grid */}
        {loadingTasks ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3, 4, 5, 6].map(n => (
              <div key={n} className="bg-white rounded-2xl border border-slate-200 p-6 animate-pulse">
                <div className="h-4 w-24 bg-slate-200 rounded mb-4" />
                <div className="h-5 w-3/4 bg-slate-200 rounded mb-2" />
                <div className="h-4 w-full bg-slate-200 rounded mb-1" />
                <div className="h-4 w-2/3 bg-slate-200 rounded mb-6" />
                <div className="h-2 w-full bg-slate-200 rounded mb-6" />
                <div className="h-10 w-full bg-slate-200 rounded" />
              </div>
            ))}
          </div>
        ) : displayTasks.length === 0 ? (
          <div className="text-center py-20 text-slate-400">
            <p className="text-4xl mb-3">🔍</p>
            <p className="text-lg font-semibold">No tasks match your criteria</p>
            <p className="text-sm">Try adjusting your filters</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {displayTasks.map((task, idx) => {
              // Fallback to 'low' for old tasks that predate the severity field
              const sev = SEVERITY_CONFIG[task.severity] ?? SEVERITY_CONFIG["low"];
              const isApplied = appliedTasks.has(task.id);
              const isApplying = applyingTo === task.id;
              const coveragePct = task.volunteersRequired > 0
                ? Math.min(100, Math.round((task.volunteersAssigned / task.volunteersRequired) * 100))
                : 0;
              const isTopMatch = idx === 0 && sortMode === "recommended";

              return (
                <div key={task.id}
                  className={`bg-white rounded-2xl border-2 ${sev.border} shadow-sm hover:shadow-md transition-all duration-200 flex flex-col p-5 ${isTopMatch ? "ring-2 ring-indigo-500 ring-offset-2" : ""}`}>
                  {/* Badges Row */}
                  <div className="flex items-center gap-2 flex-wrap mb-3">
                    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${sev.bg} ${sev.color}`}>
                      <span className={`h-1.5 w-1.5 rounded-full ${sev.dot}`} />
                      {sev.label}
                    </span>
                    {isTopMatch && (
                      <span className="rounded-full bg-indigo-100 text-indigo-700 px-2.5 py-0.5 text-xs font-bold">⭐ Top Match</span>
                    )}
                    {task.needTitle && (
                      <span className="rounded-full bg-slate-100 text-slate-500 px-2.5 py-0.5 text-xs truncate max-w-[120px]">
                        {task.needTitle}
                      </span>
                    )}
                  </div>

                  <h3 className="font-bold text-slate-900 text-base mb-1">{task.title}</h3>
                  <p className="text-sm text-slate-500 line-clamp-2 flex-1">{task.description}</p>

                  {/* Meta Info */}
                  <div className="mt-3 space-y-1 text-xs text-slate-500">
                    <div className="flex items-center gap-1.5">📍 {task.location}</div>
                    <div className="flex items-center gap-1.5">📅 {task.date}</div>
                  </div>

                  {/* Skills */}
                  {task.skillsRequired.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {task.skillsRequired.map((skill, i) => (
                        <span key={i} className={`rounded-full px-2 py-0.5 text-xs font-medium ${userData?.skills?.map(s => s.toLowerCase()).includes(skill.toLowerCase())
                          ? "bg-indigo-100 text-indigo-700 ring-1 ring-indigo-300"
                          : "bg-slate-100 text-slate-600"
                          }`}>
                          {skill}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Volunteer Coverage Bar */}
                  <div className="mt-3">
                    <div className="flex justify-between text-xs text-slate-500 mb-1">
                      <span>Volunteer Coverage</span>
                      <span>{task.volunteersAssigned}/{task.volunteersRequired} filled</span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-100">
                      <div
                        className={`h-1.5 rounded-full transition-all ${coveragePct >= 80 ? "bg-green-500" : coveragePct >= 40 ? "bg-amber-400" : "bg-red-500"}`}
                        style={{ width: `${coveragePct}%` }}
                      />
                    </div>
                  </div>

                  {/* Apply Button */}
                  <button
                    onClick={() => handleApply(task)}
                    disabled={isApplying || isApplied}
                    className={`mt-4 w-full rounded-xl py-2.5 text-sm font-bold transition-all ${isApplied
                      ? "bg-green-50 text-green-700 border border-green-200 cursor-not-allowed"
                      : "bg-indigo-600 text-white hover:bg-indigo-700 shadow disabled:opacity-60"
                      }`}
                  >
                    {isApplied ? "✓ Applied" : isApplying ? "Applying…" : "Apply Now"}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
