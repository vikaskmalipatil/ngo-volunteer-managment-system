"use client";

import { useState, useEffect } from "react";
import { collection, addDoc, serverTimestamp, getDocs, query, where, orderBy } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { Severity, NeedCategory, SEVERITY_CONFIG, CATEGORY_CONFIG } from "@/lib/types";
import AIParseButton, {
  ParsedNGOReport,
  TASK_TYPE_TO_CATEGORY,
  URGENCY_TO_SEVERITY,
} from "@/components/AIParseButton";
import Link from "next/link";

const SEVERITIES: Severity[] = ["low", "medium", "high", "critical"];
const CATEGORIES: NeedCategory[] = ["health", "disaster", "food", "education", "shelter", "logistics", "other"];

export default function CreateNeedPage() {
  const { user, userData, loading: loadingAuth } = useAuth();
  const router = useRouter();

  const [form, setForm] = useState({
    title: "",
    description: "",
    location: "",
    severity: "medium" as Severity,
    category: "other" as NeedCategory,
  });
  const [loading, setLoading] = useState(false);
  const [autoLoading, setAutoLoading] = useState(false); // NEW: track link extraction
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);

  // ── AI auto-fill handler (add-on, does not touch submit logic) ──
  const handleAIParsed = (parsed: ParsedNGOReport) => {
    console.log("AI Parsed Data:", parsed);
    setForm((prev) => {
      const newState = {
        ...prev,
        // Update all creative and structured fields
        title: parsed.title || prev.title,
        description: parsed.description_summary || prev.description,
        location: parsed.location !== "Unknown Location" ? parsed.location : prev.location,
        severity: (URGENCY_TO_SEVERITY[parsed.urgency] as Severity) ?? prev.severity,
        category: (TASK_TYPE_TO_CATEGORY[parsed.task_type] as NeedCategory) ?? prev.category,
      };
      console.log("New Form State:", newState);
      return newState;
    });
  };

  // ── NEW: handle auto-fill from a URL provided in the description field ──
  const handleAutoFill = async () => {
    const url = form.description.trim();
    if (!url.startsWith("http")) {
      setError("Please paste a valid URL in the description field first.");
      return;
    }

    setAutoLoading(true);
    setError("");

    try {
      console.log("Fetching data for URL:", url);
      const res = await fetch("/api/extract-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });

      const json = await res.json();
      console.log("API RESPONSE:", json);

      if (!res.ok) throw new Error(json.error || "Failed to extract data");

      const data = json.structured;
      if (!data) throw new Error("Could not extract structured data from this link.");

      setForm((prev) => ({
        ...prev,
        title: data.title || prev.title,
        description: data.description_summary || prev.description,
        location: data.location && data.location !== "Unknown" ? data.location : prev.location,
        // Optionally update other fields if they exist in response
        severity: (data.urgency as Severity) || prev.severity,
        category: (data.task_type as NeedCategory) || prev.category,
      }));
    } catch (err: any) {
      setError(err.message || "Failed to auto-fill from link.");
    } finally {
      setAutoLoading(false);
    }
  };

  useEffect(() => {
    if (!loadingAuth && (!user || userData?.role !== "ngo")) {
      router.push("/login");
    }
  }, [user, userData, loadingAuth, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setLoading(true);
    setError("");

    try {
      await addDoc(collection(db, "needs"), {
        ...form,
        status: "open",
        createdBy: user.uid,
        createdByName: userData?.name ?? "",
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setSuccess(true);
      setForm({ title: "", description: "", location: "", severity: "medium", category: "other" });
    } catch (err: any) {
      setError(err.message || "Failed to create need.");
    } finally {
      setLoading(false);
    }
  };

  if (loadingAuth) {
    return <div className="flex min-h-[60vh] items-center justify-center"><div className="h-8 w-8 animate-spin rounded-full border-4 border-indigo-600 border-t-transparent" /></div>;
  }

  const sevConfig = SEVERITY_CONFIG[form.severity];

  return (
    <div className="min-h-screen bg-slate-50 py-10 px-4">
      <div className="mx-auto max-w-2xl">
        {/* Header */}
        <div className="mb-8">
          <Link href="/dashboard" className="text-indigo-600 text-sm hover:text-indigo-800 flex items-center gap-1 mb-4">
            ← Back to Dashboard
          </Link>
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
            <div>
              <h1 className="text-3xl font-bold text-slate-900">Report Community Need</h1>
              <p className="text-slate-500 mt-1">Declare a new urgent community need that requires volunteer support.</p>
            </div>
            {/* AI auto-fill — add-on, does NOT affect existing form/submit logic */}
            <div className="shrink-0 pt-1">
              <AIParseButton onParsed={handleAIParsed} />
            </div>
          </div>
        </div>

        {success && (
          <div className="mb-6 rounded-xl bg-green-50 border border-green-200 p-4 flex items-start gap-3">
            <span className="text-green-600 text-xl">✅</span>
            <div>
              <p className="font-semibold text-green-800">Need reported successfully!</p>
              <p className="text-sm text-green-700 mt-1">Now create tasks under this need so volunteers can help.</p>
              <div className="mt-3 flex gap-3">
                <Link href="/create-task" className="text-sm font-medium bg-green-600 text-white px-3 py-1.5 rounded-lg hover:bg-green-700">Create a Task →</Link>
                <Link href="/dashboard" className="text-sm font-medium text-green-700 hover:text-green-900 underline">Go to Dashboard</Link>
              </div>
            </div>
          </div>
        )}

        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-8">
          <form onSubmit={handleSubmit} className="space-y-6">
            {error && (
              <div className="rounded-xl bg-red-50 border border-red-200 p-4 text-sm text-red-700">{error}</div>
            )}

            {/* Title */}
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">Need Title *</label>
              <input
                type="text"
                required
                value={form.title}
                onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition"
                placeholder="e.g. Flood Relief in Sector 7"
              />
            </div>

            {/* Description */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-sm font-semibold text-slate-700">Description *</label>
                <button
                  type="button"
                  onClick={handleAutoFill}
                  disabled={autoLoading || !form.description.startsWith("http")}
                  className="text-xs font-bold text-indigo-600 hover:text-indigo-800 disabled:opacity-40 flex items-center gap-1 transition-colors"
                >
                  {autoLoading ? (
                    <>
                      <span className="h-3 w-3 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
                      Extracting...
                    </>
                  ) : (
                    "✨ Auto-fill from Link"
                  )}
                </button>
              </div>
              <textarea
                required
                rows={4}
                value={form.description}
                onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition resize-none"
                placeholder="Describe the situation or paste a link to a news report/NGO page..."
              />
              <p className="text-[10px] text-slate-400 mt-1">
                Tip: Paste a link above and click &quot;Auto-fill from Link&quot; to save time.
              </p>
            </div>

            {/* Location */}
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">Location *</label>
              <input
                type="text"
                required
                value={form.location}
                onChange={e => setForm(f => ({ ...f, location: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition"
                placeholder="e.g. Mumbai, Dharavi Area"
              />
            </div>

            {/* Severity + Category */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">Severity Level *</label>
                <div className="space-y-2">
                  {SEVERITIES.map(sev => {
                    const cfg = SEVERITY_CONFIG[sev];
                    return (
                      <label key={sev} className={`flex items-center gap-3 rounded-xl border-2 p-3 cursor-pointer transition-all ${form.severity === sev ? `${cfg.border} ${cfg.bg}` : "border-slate-200 hover:border-slate-300"}`}>
                        <input
                          type="radio"
                          name="severity"
                          value={sev}
                          checked={form.severity === sev}
                          onChange={() => setForm(f => ({ ...f, severity: sev }))}
                          className="sr-only"
                        />
                        <span className={`h-2.5 w-2.5 rounded-full ${cfg.dot}`} />
                        <span className={`text-sm font-semibold ${form.severity === sev ? cfg.color : "text-slate-600"}`}>{cfg.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">Category *</label>
                <select
                  value={form.category}
                  onChange={e => setForm(f => ({ ...f, category: e.target.value as NeedCategory }))}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                >
                  {CATEGORIES.map(cat => (
                    <option key={cat} value={cat}>
                      {CATEGORY_CONFIG[cat].emoji} {CATEGORY_CONFIG[cat].label}
                    </option>
                  ))}
                </select>

                <div className={`mt-4 p-4 rounded-xl ${sevConfig.bg} border ${sevConfig.border}`}>
                  <p className={`text-xs font-bold ${sevConfig.color}`}>PREVIEW: {sevConfig.label} NEED</p>
                  <p className="text-xs text-slate-600 mt-1">
                    {form.severity === "critical" && "⚠️ This will be highlighted at the top of all dashboards."}
                    {form.severity === "high" && "🔴 Volunteers will see this prominently in recommendations."}
                    {form.severity === "medium" && "🟡 Standard priority — will appear in normal feed."}
                    {form.severity === "low" && "🟢 Low urgency — available for browsing."}
                  </p>
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-indigo-600 py-3 text-sm font-bold text-white shadow hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 disabled:opacity-60 disabled:cursor-not-allowed transition-all"
            >
              {loading ? "Reporting Need..." : "🚨 Report Community Need"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
