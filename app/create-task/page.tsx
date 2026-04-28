"use client";

import { useState, useEffect } from "react";
import { collection, addDoc, serverTimestamp, getDocs, query, where } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { Need, SEVERITY_CONFIG, CATEGORY_CONFIG } from "@/lib/types";
import Link from "next/link";

export default function CreateTaskPage() {
  const { user, userData, loading: loadingAuth } = useAuth();
  const router = useRouter();

  const [needs, setNeeds] = useState<Need[]>([]);
  const [loadingNeeds, setLoadingNeeds] = useState(true);

  const [form, setForm] = useState({
    needId: "",
    title: "",
    description: "",
    skillsRequired: "",
    location: "",
    date: "",
    volunteersRequired: 5,
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    if (!loadingAuth && (!user || userData?.role !== "ngo")) {
      router.push("/login");
    }
  }, [user, userData, loadingAuth, router]);

  // Fetch NGO's own needs
  useEffect(() => {
    if (!user) return;
    const fetchNeeds = async () => {
      try {
        // Single where only \u2014 filter and sort client-side to avoid composite index
        const q = query(collection(db, "needs"), where("createdBy", "==", user.uid));
        const snap = await getDocs(q);
        const list: Need[] = [];
        snap.forEach(d => list.push({ id: d.id, ...d.data() } as Need));
        // Filter out resolved and sort newest first
        const active = list
          .filter(n => n.status !== "resolved")
          .sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0));
        setNeeds(active);
        if (active.length > 0) setForm(f => ({ ...f, needId: active[0].id }));
      } catch (err) {
        console.error(err);
      } finally {
        setLoadingNeeds(false);
      }
    };
    fetchNeeds();
  }, [user]);

  const selectedNeed = needs.find(n => n.id === form.needId);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !form.needId) return;
    setLoading(true);
    setError("");

    try {
      const skillsArray = form.skillsRequired.split(",").map(s => s.trim()).filter(Boolean);
      await addDoc(collection(db, "tasks"), {
        needId: form.needId,
        needTitle: selectedNeed?.title ?? "",
        title: form.title,
        description: form.description,
        skillsRequired: skillsArray,
        location: form.location || selectedNeed?.location || "",
        date: form.date,
        status: "open",
        severity: selectedNeed?.severity ?? "medium",
        volunteersRequired: Number(form.volunteersRequired),
        volunteersAssigned: 0,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
      });
      setSuccess(true);
      setForm(f => ({ ...f, title: "", description: "", skillsRequired: "", date: "", volunteersRequired: 5 }));
    } catch (err: any) {
      setError(err.message || "Failed to create task.");
    } finally {
      setLoading(false);
    }
  };

  if (loadingAuth || loadingNeeds) {
    return <div className="flex min-h-[60vh] items-center justify-center"><div className="h-8 w-8 animate-spin rounded-full border-4 border-indigo-600 border-t-transparent" /></div>;
  }

  return (
    <div className="min-h-screen bg-slate-50 py-10 px-4">
      <div className="mx-auto max-w-2xl">
        <div className="mb-8">
          <Link href="/dashboard" className="text-indigo-600 text-sm hover:text-indigo-800 mb-4 flex items-center gap-1">
            ← Back to Dashboard
          </Link>
          <h1 className="text-3xl font-bold text-slate-900">Create a Task</h1>
          <p className="text-slate-500 mt-1">Attach a task to one of your active community needs.</p>
        </div>

        {needs.length === 0 && (
          <div className="mb-6 rounded-xl bg-amber-50 border border-amber-200 p-4">
            <p className="font-semibold text-amber-800">No Active Needs Found</p>
            <p className="text-sm text-amber-700 mt-1">You need to report a community need before creating tasks.</p>
            <Link href="/needs/create" className="mt-2 inline-block text-sm font-bold text-amber-800 underline">Report a Need →</Link>
          </div>
        )}

        {success && (
          <div className="mb-6 rounded-xl bg-green-50 border border-green-200 p-4">
            <p className="font-semibold text-green-800">✅ Task created successfully!</p>
            <div className="mt-2 flex gap-3">
              <Link href="/tasks" className="text-sm font-bold text-green-800 underline">View All Tasks</Link>
              <Link href="/dashboard" className="text-sm text-green-700 underline">Dashboard</Link>
            </div>
          </div>
        )}

        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-8">
          <form onSubmit={handleSubmit} className="space-y-5">
            {error && <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-sm text-red-700">{error}</div>}

            {/* Need Selector */}
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">Link to Community Need *</label>
              {needs.length === 0 ? (
                <p className="text-slate-400 text-sm italic">No active needs to link to.</p>
              ) : (
                <select
                  value={form.needId}
                  onChange={e => setForm(f => ({ ...f, needId: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  {needs.map(n => {
                    const sev = SEVERITY_CONFIG[n.severity] ?? SEVERITY_CONFIG["low"];
                    return (
                      <option key={n.id} value={n.id}>
                        [{sev.label}] {n.title} — {n.location}
                      </option>
                    );
                  })}
                </select>
              )}
              {selectedNeed && (() => {
                const selSev = SEVERITY_CONFIG[selectedNeed.severity] ?? SEVERITY_CONFIG["low"];
                const selCat = CATEGORY_CONFIG[selectedNeed.category] ?? CATEGORY_CONFIG["other"];
                return (
                  <div className={`mt-2 rounded-lg p-3 ${selSev.bg} border ${selSev.border}`}>
                    <p className={`text-xs font-bold ${selSev.color}`}>
                      {selCat.emoji} {selectedNeed.title}
                    </p>
                    <p className="text-xs text-slate-600 mt-0.5">{selectedNeed.description.slice(0, 120)}…</p>
                  </div>
                );
              })()}
            </div>

            {/* Title */}
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">Task Title *</label>
              <input type="text" required value={form.title}
                onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                placeholder="e.g. Medical Camp Setup and Management" />
            </div>

            {/* Description */}
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">Description *</label>
              <textarea required rows={3} value={form.description}
                onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
                placeholder="Describe exactly what volunteers will be doing..." />
            </div>

            {/* Skills + Location */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">Required Skills</label>
                <input type="text" value={form.skillsRequired}
                  onChange={e => setForm(f => ({ ...f, skillsRequired: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  placeholder="medical, first-aid, driving" />
                <p className="text-xs text-slate-400 mt-1">Comma-separated</p>
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">Location</label>
                <input type="text" value={form.location}
                  onChange={e => setForm(f => ({ ...f, location: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  placeholder={selectedNeed?.location ?? "e.g. Central Hospital"} />
                <p className="text-xs text-slate-400 mt-1">Defaults to need location</p>
              </div>
            </div>

            {/* Date + Volunteers */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">Date *</label>
                <input type="date" required value={form.date}
                  onChange={e => setForm(f => ({ ...f, date: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" />
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">Volunteers Required *</label>
                <input type="number" required min={1} max={500} value={form.volunteersRequired}
                  onChange={e => setForm(f => ({ ...f, volunteersRequired: Number(e.target.value) }))}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || needs.length === 0}
              className="w-full rounded-xl bg-indigo-600 py-3 text-sm font-bold text-white shadow hover:bg-indigo-700 disabled:opacity-60 disabled:cursor-not-allowed transition-all"
            >
              {loading ? "Creating Task..." : "Create Task"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
