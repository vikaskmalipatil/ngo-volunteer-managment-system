"use client";

import { useState, useEffect, useMemo } from "react";
import {
  doc, getDoc, collection, query, where, getDocs,
  updateDoc, addDoc, serverTimestamp,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useParams, useRouter } from "next/navigation";
import {
  Need, Task, SEVERITY_CONFIG, CATEGORY_CONFIG,
  calculatePriorityScore,
} from "@/lib/types";
import { useAuth } from "@/contexts/AuthContext";
import Link from "next/link";
import TaskChat from "@/components/TaskChat";

// ─── Sub-components ──────────────────────────────────────────

function CoverageBar({ assigned, required, height = "h-2" }: { assigned: number; required: number; height?: string }) {
  const pct = required > 0 ? Math.min(100, Math.round((assigned / required) * 100)) : 0;
  const color = pct >= 80 ? "bg-green-500" : pct >= 40 ? "bg-amber-400" : "bg-red-500";
  return (
    <div>
      <div className="flex justify-between text-xs text-slate-500 mb-1">
        <span className="font-medium">
          {pct >= 80 ? "✅ Well covered" : pct >= 40 ? "⚠️ Partially filled" : "🚨 Urgently needs volunteers"}
        </span>
        <span className="font-bold text-slate-700">{assigned}/{required} filled</span>
      </div>
      <div className={`${height} w-full rounded-full bg-slate-100`}>
        <div className={`${height} rounded-full ${color} transition-all duration-700`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function SeverityPulse({ severity }: { severity: string }) {
  if (severity === "critical") {
    return (
      <span className="inline-flex items-center gap-1.5">
        <span className="relative flex h-2.5 w-2.5">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75" />
          <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-red-500" />
        </span>
        <span className="text-xs font-black text-red-700 uppercase tracking-wide">CRITICAL</span>
      </span>
    );
  }
  const sev = SEVERITY_CONFIG[severity as keyof typeof SEVERITY_CONFIG] ?? SEVERITY_CONFIG["low"];
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-bold ${sev.color}`}>
      <span className={`h-2 w-2 rounded-full ${sev.dot}`} />
      {sev.label}
    </span>
  );
}

// ─── Main Page ───────────────────────────────────────────────

export default function NeedDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user, userData } = useAuth();
  const router = useRouter();

  const [need, setNeed] = useState<Need | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  // Track per-task apply state
  const [applyingTo, setApplyingTo] = useState<string | null>(null);
  const [appliedTaskIds, setAppliedTaskIds] = useState<Set<string>>(new Set());

  const isNgo = userData?.role === "ngo";
  const isVolunteer = userData?.role === "volunteer";

  // ── Data Fetching ──────────────────────────────────────────
  useEffect(() => {
    if (!id) return;
    const fetchData = async () => {
      try {
        // 1. Fetch the Need
        const docRef = doc(db, "needs", id as string);
        const docSnap = await getDoc(docRef);
        if (!docSnap.exists()) { router.push("/needs"); return; }
        setNeed({ id: docSnap.id, ...docSnap.data() } as Need);

        // 2. Fetch Tasks for this Need
        const q = query(collection(db, "tasks"), where("needId", "==", id));
        const tSnap = await getDocs(q);
        const tList: Task[] = [];
        tSnap.forEach(d => tList.push({ id: d.id, ...d.data() } as Task));
        setTasks(tList);
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [id, router]);

  // 3. Prefetch user's existing applications to mark applied tasks
  useEffect(() => {
    if (!user || !isVolunteer) return;
    const fetchApplied = async () => {
      const q = query(collection(db, "applications"), where("volunteerId", "==", user.uid));
      const snap = await getDocs(q);
      const ids = new Set<string>();
      snap.forEach(d => ids.add(d.data().taskId));
      setAppliedTaskIds(ids);
    };
    fetchApplied();
  }, [user, isVolunteer]);

  // ── Smart Sorting ──────────────────────────────────────────
  const sortedTasks = useMemo(() => {
    if (!tasks.length) return [];
    return [...tasks]
      .map(t => ({
        ...t,
        priorityScore: calculatePriorityScore(t, userData?.skills ?? []),
        coveragePct: t.volunteersRequired > 0
          ? Math.min(100, Math.round((t.volunteersAssigned / t.volunteersRequired) * 100))
          : 0,
        skillMatch: (userData?.skills ?? []).some(s =>
          (t.skillsRequired ?? []).map(sk => sk.toLowerCase()).includes(s.toLowerCase())
        ),
      }))
      .sort((a, b) => (b.priorityScore ?? 0) - (a.priorityScore ?? 0));
  }, [tasks, userData?.skills]);

  const topTask = sortedTasks[0];

  // ── Apply Handler ──────────────────────────────────────────
  const handleApply = async (task: Task) => {
    if (!user || !userData) return;
    setApplyingTo(task.id);
    // Optimistic UI — mark applied immediately
    setAppliedTaskIds(prev => new Set(prev).add(task.id));
    try {
      await addDoc(collection(db, "applications"), {
        taskId: task.id,
        needId: need?.id ?? "",
        taskTitle: task.title,
        volunteerId: user.uid,
        volunteerName: userData.name ?? "",
        status: "pending",
        appliedAt: serverTimestamp(),
      });
      // Increment volunteersAssigned locally for instant feedback
      setTasks(prev =>
        prev.map(t =>
          t.id === task.id
            ? { ...t, volunteersAssigned: t.volunteersAssigned + 1 }
            : t
        )
      );
    } catch (err) {
      console.error("Apply failed:", err);
      // Rollback optimistic update on error
      setAppliedTaskIds(prev => {
        const next = new Set(prev);
        next.delete(task.id);
        return next;
      });
    } finally {
      setApplyingTo(null);
    }
  };

  // ── Status Update ──────────────────────────────────────────
  const handleStatusUpdate = async (newStatus: string) => {
    if (!need) return;
    setUpdatingStatus(true);
    await updateDoc(doc(db, "needs", need.id), {
      status: newStatus,
      updatedAt: serverTimestamp(),
    });
    setNeed(prev => prev ? { ...prev, status: newStatus as any } : prev);
    setUpdatingStatus(false);
  };

  // ── Loading ────────────────────────────────────────────────
  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 py-8 px-4">
        <div className="mx-auto max-w-4xl animate-pulse space-y-4">
          <div className="h-4 w-32 bg-slate-200 rounded" />
          <div className="bg-white rounded-2xl border border-slate-200 p-8">
            <div className="h-6 w-24 bg-slate-200 rounded mb-4" />
            <div className="h-8 w-2/3 bg-slate-200 rounded mb-3" />
            <div className="h-4 w-full bg-slate-200 rounded mb-2" />
            <div className="h-4 w-3/4 bg-slate-200 rounded" />
          </div>
          <div className="grid grid-cols-1 gap-3">
            {[1, 2].map(n => (
              <div key={n} className="bg-white rounded-2xl border border-slate-200 p-5">
                <div className="h-5 w-1/2 bg-slate-200 rounded mb-3" />
                <div className="h-4 w-full bg-slate-200 rounded mb-2" />
                <div className="h-2 w-full bg-slate-200 rounded" />
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (!need) return null;

  const sev = SEVERITY_CONFIG[need.severity] ?? SEVERITY_CONFIG["low"];
  const cat = CATEGORY_CONFIG[need.category] ?? CATEGORY_CONFIG["other"];
  const totalRequired = tasks.reduce((s, t) => s + (t.volunteersRequired ?? 0), 0);
  const totalAssigned = tasks.reduce((s, t) => s + (t.volunteersAssigned ?? 0), 0);
  const coveragePct = totalRequired > 0 ? Math.min(100, Math.round((totalAssigned / totalRequired) * 100)) : 0;
  const isOwner = isNgo && need.createdBy === user?.uid;
  const isCritical = need.severity === "critical";
  const isHighPriority = need.severity === "critical" || need.severity === "high";

  return (
    <div className="min-h-screen bg-slate-50 py-8 px-4">
      <div className="mx-auto max-w-4xl space-y-6">

        {/* Breadcrumb */}
        <div className="flex items-center gap-2 text-sm text-slate-400">
          <Link href="/needs" className="hover:text-indigo-600 transition-colors">Active Needs</Link>
          <span>/</span>
          <span className="text-slate-700 font-medium truncate">{need.title}</span>
        </div>

        {/* ══════════════════════════════════════════
            CRITICAL ALERT BANNER
        ══════════════════════════════════════════ */}
        {isCritical && (
          <div className="rounded-2xl bg-red-600 p-5 text-white shadow-lg flex items-start gap-4">
            <div className="relative flex-shrink-0 mt-0.5">
              <span className="text-3xl animate-pulse">🚨</span>
            </div>
            <div>
              <p className="font-black text-lg uppercase tracking-wide">CRITICAL EMERGENCY — Immediate Action Required</p>
              <p className="text-red-100 text-sm mt-1">
                This situation is life-threatening or severely urgent. Every volunteer matters right now.
                {isVolunteer && " Check tasks below and apply immediately."}
              </p>
            </div>
          </div>
        )}

        {/* ══════════════════════════════════════════
            NEED HEADER CARD
        ══════════════════════════════════════════ */}
        <div className={`rounded-2xl border-2 ${sev.border} bg-white shadow-sm p-6 sm:p-8`}>
          {/* Badges */}
          <div className="flex items-center gap-2 flex-wrap mb-4">
            <span className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-bold ${sev.bg} ${sev.color} border ${sev.border}`}>
              {isCritical
                ? <><span className="relative flex h-2 w-2"><span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75" /><span className="relative inline-flex rounded-full h-2 w-2 bg-red-500" /></span> CRITICAL</>
                : <><span className={`h-2 w-2 rounded-full ${sev.dot}`} />{sev.label}</>
              }
            </span>
            <span className="rounded-full bg-slate-100 text-slate-600 px-3 py-1.5 text-sm font-medium">
              {cat.emoji} {cat.label}
            </span>
            <span className={`rounded-full px-3 py-1.5 text-sm font-semibold capitalize ${need.status === "resolved" ? "bg-gray-100 text-gray-600" :
              need.status === "in-progress" ? "bg-blue-100 text-blue-700" :
                "bg-emerald-100 text-emerald-700"
              }`}>
              {need.status === "open" ? "🟢 Active" : need.status === "in-progress" ? "🔵 In Progress" : "✅ Resolved"}
            </span>
          </div>

          {/* Title + Meta */}
          <div className="flex items-start justify-between flex-wrap gap-4">
            <div className="flex-1 min-w-0">
              <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 leading-tight">{need.title}</h1>
              <p className="text-slate-500 mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                <span>📍 {need.location}</span>
                {need.createdByName && <span>· Reported by <span className="font-semibold text-slate-700">{need.createdByName}</span></span>}
              </p>
            </div>

            {/* NGO Owner Controls */}
            {isOwner && (
              <div className="flex flex-wrap gap-2">
                {need.status === "open" && (
                  <button onClick={() => handleStatusUpdate("in-progress")} disabled={updatingStatus}
                    className="rounded-xl bg-blue-600 text-white text-sm font-bold px-4 py-2 hover:bg-blue-700 disabled:opacity-60 transition-colors">
                    Mark In Progress
                  </button>
                )}
                {need.status !== "resolved" && (
                  <button onClick={() => handleStatusUpdate("resolved")} disabled={updatingStatus}
                    className="rounded-xl bg-green-600 text-white text-sm font-bold px-4 py-2 hover:bg-green-700 disabled:opacity-60 transition-colors">
                    ✓ Mark Resolved
                  </button>
                )}
                <Link href="/create-task"
                  className="rounded-xl bg-indigo-600 text-white text-sm font-bold px-4 py-2 hover:bg-indigo-700 transition-colors">
                  + Add Task
                </Link>
              </div>
            )}
          </div>

          {/* Description */}
          <div className="mt-5 pt-5 border-t border-slate-100">
            <p className="text-slate-700 leading-relaxed">{need.description}</p>
          </div>

          {/* Overall Coverage */}
          {totalRequired > 0 && (
            <div className="mt-5 pt-5 border-t border-slate-100">
              <div className="flex items-center justify-between mb-2">
                <p className="text-sm font-bold text-slate-800">Overall Volunteer Coverage</p>
                {coveragePct < 40 && (
                  <span className="text-xs font-bold text-red-600 bg-red-50 px-2 py-0.5 rounded-full border border-red-200">
                    Only {totalAssigned}/{totalRequired} volunteers — Help needed!
                  </span>
                )}
              </div>
              <CoverageBar assigned={totalAssigned} required={totalRequired} height="h-3" />
            </div>
          )}
        </div>

        {/* ══════════════════════════════════════════
            TASKS SECTION
        ══════════════════════════════════════════ */}
        <div>
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-xl font-extrabold text-slate-900">
                Tasks Under This Need
                <span className="ml-2 text-base font-semibold text-slate-400">({tasks.length})</span>
              </h2>
              {isVolunteer && tasks.length > 0 && (
                <p className="text-sm text-slate-500 mt-0.5">Tasks are sorted by urgency and match to your skills.</p>
              )}
            </div>
            {isOwner && tasks.length > 0 && (
              <Link href="/create-task" className="text-sm font-bold text-indigo-600 hover:text-indigo-800 transition-colors">
                + Add Task
              </Link>
            )}
          </div>

          {/* ── EMPTY STATE ─────────────────────────── */}
          {sortedTasks.length === 0 ? (
            <div className={`rounded-2xl border-2 ${isHighPriority ? sev.border : "border-slate-200"} p-10 text-center ${isHighPriority ? sev.bg : "bg-white"}`}>
              <p className="text-5xl mb-4">{isHighPriority ? "🚨" : "📋"}</p>
              <p className="text-xl font-extrabold text-slate-800 mb-2">
                {isHighPriority
                  ? "No tasks yet — urgent action required"
                  : "No tasks have been created yet"
                }
              </p>

              {isOwner && (
                <>
                  <p className="text-slate-500 text-sm mb-5">
                    As the NGO managing this need, create actionable tasks so volunteers can help immediately.
                  </p>
                  <Link href="/create-task"
                    className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 text-white font-bold px-6 py-3 hover:bg-indigo-700 shadow-lg transition-all text-sm">
                    <span className="text-lg">+</span> Create First Task Now
                  </Link>
                </>
              )}

              {isVolunteer && (
                <p className="text-slate-500 text-sm max-w-md mx-auto">
                  The NGO managing this need hasn't created tasks yet. Tasks will appear here once they do — check back soon or{" "}
                  <Link href="/tasks" className="text-indigo-600 font-semibold hover:underline">browse other tasks</Link>.
                </p>
              )}

              {!user && (
                <p className="text-slate-500 text-sm">
                  <Link href="/signup" className="text-indigo-600 font-bold hover:underline">Sign up</Link> as a volunteer to apply when tasks are created.
                </p>
              )}
            </div>
          ) : (
            /* ── TASK CARDS ─────────────────────────── */
            <div className="space-y-4">
              {sortedTasks.map((task, idx) => {
                const taskSev = SEVERITY_CONFIG[task.severity] ?? SEVERITY_CONFIG["low"];
                const isApplied = appliedTaskIds.has(task.id);
                const isApplying = applyingTo === task.id;
                const isTopTask = idx === 0;
                const unmet = (task.volunteersRequired ?? 0) - (task.volunteersAssigned ?? 0);

                return (
                  <div
                    key={task.id}
                    className={`bg-white rounded-2xl border-2 shadow-sm transition-all duration-200 hover:shadow-md
                      ${isTopTask && isHighPriority ? `${taskSev.border} ring-2 ring-offset-2 ring-indigo-500` : taskSev.border}`}
                  >
                    {/* Top Badges Bar */}
                    <div className={`px-5 pt-5 pb-0`}>
                      <div className="flex items-center gap-2 flex-wrap mb-3">
                        <SeverityPulse severity={task.severity ?? need.severity ?? "low"} />

                        {isTopTask && (
                          <span className="rounded-full bg-indigo-600 text-white px-2.5 py-0.5 text-xs font-bold">
                            🔥 Most Urgent
                          </span>
                        )}

                        {task.skillMatch && isVolunteer && (
                          <span className="rounded-full bg-emerald-100 text-emerald-700 border border-emerald-200 px-2.5 py-0.5 text-xs font-bold">
                            ✓ Matches Your Skills
                          </span>
                        )}

                        <span className={`ml-auto rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${task.status === "completed" ? "bg-green-100 text-green-700" :
                          task.status === "in-progress" ? "bg-blue-100 text-blue-700" :
                            "bg-slate-100 text-slate-600"
                          }`}>
                          {task.status}
                        </span>
                      </div>

                      {/* Title & Description */}
                      <h3 className="text-base font-extrabold text-slate-900 mb-1">{task.title}</h3>
                      <p className="text-sm text-slate-500 leading-relaxed">{task.description}</p>

                      {/* Meta */}
                      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-400">
                        <span>📅 {task.date}</span>
                        <span>📍 {task.location}</span>
                        {unmet > 0 && (
                          <span className="font-bold text-red-600">
                            ⚠️ Only {task.volunteersAssigned}/{task.volunteersRequired} volunteers assigned — {unmet} spot{unmet !== 1 ? "s" : ""} left
                          </span>
                        )}
                      </div>

                      {/* Skills */}
                      {(task.skillsRequired ?? []).length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1">
                          {task.skillsRequired.map((skill, i) => {
                            const matched = userData?.skills?.map(s => s.toLowerCase()).includes(skill.toLowerCase());
                            return (
                              <span key={i} className={`rounded-full px-2 py-0.5 text-xs font-medium ${matched
                                ? "bg-indigo-100 text-indigo-700 ring-1 ring-indigo-300"
                                : "bg-slate-100 text-slate-600"
                                }`}>
                                {matched ? "✓ " : ""}{skill}
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Coverage Bar + Apply Button */}
                    <div className="p-5 pt-4 border-t border-slate-50 mt-4">
                      <CoverageBar
                        assigned={task.volunteersAssigned ?? 0}
                        required={task.volunteersRequired ?? 0}
                      />

                      {/* Apply Section (volunteers only) */}
                      {isVolunteer && task.status !== "completed" && (
                        <button
                          onClick={() => handleApply(task)}
                          disabled={isApplying || isApplied}
                          className={`mt-4 w-full rounded-xl py-3 text-sm font-bold transition-all duration-200 ${isApplied
                            ? "bg-green-50 text-green-700 border-2 border-green-200 cursor-not-allowed"
                            : isApplying
                              ? "bg-indigo-400 text-white cursor-wait"
                              : "bg-indigo-600 text-white hover:bg-indigo-700 shadow-md hover:shadow-lg active:scale-[0.98]"
                            }`}
                        >
                          {isApplied
                            ? "✓ You've Applied — Awaiting Confirmation"
                            : isApplying
                              ? "Submitting Application…"
                              : `Apply Now → ${task.title}`}
                        </button>
                      )}

                      {/* Task Chat — available for applied volunteers and NGO */}
                      {user && (isApplied || isNgo) && (
                        <div className="mt-4">
                          <TaskChat
                            taskId={task.id}
                            taskTitle={task.title}
                            needId={need.id}
                            currentUserId={user.uid}
                            currentUserName={userData?.name ?? ""}
                            currentUserRole={isNgo ? "ngo" : "volunteer"}
                            recipientIds={isNgo ? [] : [need.createdBy]}
                            compact
                          />
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* ══════════════════════════════════════════
            CALL TO ACTION FOOTER
        ══════════════════════════════════════════ */}
        {isVolunteer && tasks.length > 0 && (
          <div className={`rounded-2xl p-5 text-center border ${isCritical ? "bg-red-50 border-red-200" : "bg-indigo-50 border-indigo-200"}`}>
            <p className={`font-bold text-sm ${isCritical ? "text-red-800" : "text-indigo-800"}`}>
              {isCritical
                ? "🚨 This is a critical emergency. Every volunteer application makes a real difference right now."
                : "Want to help more? Browse all available tasks across all needs."}
            </p>
            <Link href="/tasks"
              className={`mt-3 inline-block rounded-xl text-white text-sm font-bold px-5 py-2.5 transition-colors ${isCritical ? "bg-red-600 hover:bg-red-700" : "bg-indigo-600 hover:bg-indigo-700"}`}>
              Browse All Tasks →
            </Link>
          </div>
        )}

      </div>
    </div>
  );
}
