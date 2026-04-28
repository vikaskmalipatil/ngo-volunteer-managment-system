"use client";

import { useState } from "react";

// ─── Mirrored from the API route ─────────────────────────────────────────
export interface ParsedNGOReport {
  title?: string;
  task_type: "medical" | "food distribution" | "education" | "rescue" | "logistics" | "other";
  urgency: "low" | "medium" | "high";
  people_required: number;
  location: string;
  skills_required: string[];
  description_summary: string;
  priority_score: number;
}

interface AIParseButtonProps {
  /** Called with structured data when Gemini succeeds */
  onParsed: (data: ParsedNGOReport) => void;
  /** Optional: pre-fill the textarea with existing text */
  initialText?: string;
}

// Maps AI task_type → our NeedCategory
const TASK_TYPE_TO_CATEGORY: Record<ParsedNGOReport["task_type"], string> = {
  medical: "health",
  "food distribution": "food",
  education: "education",
  rescue: "disaster",
  logistics: "logistics",
  other: "other",
};

// Maps AI urgency → our Severity
const URGENCY_TO_SEVERITY: Record<ParsedNGOReport["urgency"], string> = {
  high: "high",
  medium: "medium",
  low: "low",
};

export { TASK_TYPE_TO_CATEGORY, URGENCY_TO_SEVERITY };

export default function AIParseButton({ onParsed, initialText = "" }: AIParseButtonProps) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(initialText);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [source, setSource] = useState<"gemini" | "fallback" | "">("");

  const handleParse = async () => {
    if (!text.trim()) {
      setError("Please enter a field report before parsing.");
      return;
    }
    setLoading(true);
    setError("");
    setSource("");

    try {
      const res = await fetch("/api/ai/parse-ngo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });

      const json = await res.json();

      if (!res.ok) {
        throw new Error(json.error ?? "API request failed");
      }

      setSource(json.source);
      onParsed(json.data as ParsedNGOReport);
      setOpen(false);
      setText("");
    } catch (err: any) {
      setError(err.message ?? "Failed to contact AI service.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      {/* Trigger Button */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-2 rounded-xl border border-indigo-300 bg-indigo-50 px-4 py-2.5 text-sm font-semibold text-indigo-700 hover:bg-indigo-100 hover:border-indigo-400 transition-all shadow-sm"
      >
        <span className="text-base">✨</span>
        Auto-fill with AI
      </button>

      {/* Modal Overlay */}
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
          onClick={(e) => e.target === e.currentTarget && setOpen(false)}
        >
          <div className="w-full max-w-lg rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden">
            {/* Header */}
            <div className="flex items-center justify-between bg-indigo-600 px-6 py-4">
              <div className="flex items-center gap-2">
                <span className="text-white text-lg">✨</span>
                <h2 className="text-white font-bold text-base">AI Field Report Parser</h2>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="text-indigo-200 hover:text-white text-xl leading-none transition-colors"
                aria-label="Close"
              >
                ✕
              </button>
            </div>

            {/* Body */}
            <div className="p-6 space-y-4">
              <p className="text-sm text-slate-500">
                Paste a raw NGO field report below. AI will extract the title, location, severity,
                category, and description automatically.
              </p>

              <textarea
                rows={6}
                value={text}
                onChange={(e) => setText(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition resize-none"
                placeholder={`Example:\n"Urgent — flooding in Dharavi sector 4. Approx 200 families displaced. Need 15 rescue volunteers with boats immediately. Medical team on standby."`}
              />

              {error && (
                <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-sm text-red-700">
                  ⚠️ {error}
                </div>
              )}

              {source === "fallback" && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-sm text-amber-700">
                  ⚠️ AI could not fully parse this report. A best-guess was applied — please review
                  the form fields before submitting.
                </div>
              )}

              <div className="flex items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={handleParse}
                  disabled={loading}
                  className="flex-1 rounded-xl bg-indigo-600 py-2.5 text-sm font-bold text-white shadow hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 disabled:opacity-60 disabled:cursor-not-allowed transition-all"
                >
                  {loading ? (
                    <span className="flex items-center justify-center gap-2">
                      <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                      Analysing…
                    </span>
                  ) : (
                    "✨ Parse with Gemini"
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-50 transition-all"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
