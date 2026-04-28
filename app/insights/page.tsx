"use client";

import { useState, useEffect } from "react";
import { collection, getDocs, query, orderBy, where } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { UserProfile } from "@/lib/types";
import Link from "next/link";

// ─── Types ──────────────────────────────────────────────────────────────────
interface Report {
  id: string;
  title: string;
  task_type: "medical" | "food distribution" | "education" | "rescue" | "logistics" | "other";
  urgency: "low" | "medium" | "high";
  people_required: number;
  location: string;
  skills_required: string[];
  description_summary: string;
  priority_score: number;
  createdAt: any;
}

export default function InsightsPage() {
  const [reports, setReports] = useState<Report[]>([]);
  const [volunteers, setVolunteers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchData = async () => {
      try {
        // Fetch Reports
        const reportsSnap = await getDocs(query(collection(db, "reports"), orderBy("createdAt", "desc")));
        const reportsData = reportsSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Report));
        setReports(reportsData);

        // Fetch Volunteers
        const volunteersSnap = await getDocs(query(collection(db, "users"), where("role", "==", "volunteer")));
        const volunteersData = volunteersSnap.docs.map(doc => doc.data() as UserProfile);
        setVolunteers(volunteersData);
      } catch (err) {
        console.error("Error fetching data:", err);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  // ─── Decision Intelligence Logic ──────────────────────────────────────────

  // 1. IMPROVED: Volunteer Matching Engine (Scoring System)
  const matchVolunteers = (report: Report) => {
    return volunteers
      .map(v => {
        let score = 0;
        // +3 for each skill match
        const reportSkills = report.skills_required.map(s => s.toLowerCase());
        const userSkills = v.skills?.map(s => s.toLowerCase()) || [];
        const matches = userSkills.filter(s => reportSkills.includes(s)).length;
        score += matches * 3;

        // +2 for same location
        if (v.location?.toLowerCase().includes(report.location.toLowerCase())) {
          score += 2;
        }

        return { ...v, matchScore: score };
      })
      .filter(v => v.matchScore > 0)
      .sort((a, b) => b.matchScore - a.matchScore)
      .slice(0, 3); // Return top 3 highest scores
  };

  // 2. AI Insight Generation (Rule-Based + De-duplication)
  const generateInsights = () => {
    const alerts: string[] = [];
    const trendMap: Record<string, number> = {};
    const locationUrgency: Record<string, number> = {};

    reports.forEach(r => {
      const key = `${r.task_type}|${r.location}`;
      trendMap[key] = (trendMap[key] || 0) + 1;
      if (r.urgency === "high") {
        locationUrgency[r.location] = (locationUrgency[r.location] || 0) + 1;
      }
    });

    Object.entries(trendMap).forEach(([key, count]) => {
      if (count >= 3) {
        const [type, loc] = key.split("|");
        alerts.push(`🚨 ${type.charAt(0).toUpperCase() + type.slice(1)} shortage rising in ${loc}`);
      }
    });

    Object.entries(locationUrgency).forEach(([loc, count]) => {
      if (count > 2) {
        alerts.push(`⚠️ ${loc} marked as CRITICAL ZONE due to multiple high-urgency needs`);
      }
    });

    return Array.from(new Set(alerts)).filter(Boolean); // Ensure uniqueness and no empty strings
  };

  const aiAlerts = generateInsights();

  // 3. Global System Recommendation
  const getSystemRecommendation = () => {
    if (aiAlerts.length === 0) return null;
    // Prioritize Critical Zone alerts
    const critical = aiAlerts.find(a => a.includes("CRITICAL"));
    return critical || aiAlerts[0];
  };

  const systemRecommendation = getSystemRecommendation();

  // 4. Action Generator Engine (Executable Plans)
  const generateActionPlan = (report: Report) => {
    const score = report.priority_score;
    let action = "Monitor situation";
    let timeline = "ongoing";

    if (score >= 8) {
      action = "Deploy immediately";
      timeline = "within 24 hours";
    } else if (score >= 5) {
      action = "Prepare resources";
      timeline = "within 2-3 days";
    }

    return {
      action,
      volunteersNeeded: report.people_required,
      skills: report.skills_required,
      timeline
    };
  };

  // 5. Recommendation Engine
  const getActionLabel = (score: number) => {
    if (score >= 8) return { label: "🔥 Critical", color: "bg-red-600" };
    if (score >= 5) return { label: "⚠️ High", color: "bg-amber-500" };
    return { label: "🟢 Medium", color: "bg-green-500" };
  };

  const recommendedActions = [...reports]
    .sort((a, b) => b.priority_score - a.priority_score)
    .slice(0, 3);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-indigo-600 border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 py-10 px-4 font-sans">
      <div className="mx-auto max-w-6xl">

        {/* Header */}
        <div className="mb-10 flex items-center justify-between">
          <div>
            <div className="inline-flex items-center gap-2 bg-indigo-50 px-3 py-1 rounded-full text-indigo-600 text-[10px] font-bold uppercase tracking-wider mb-2 border border-indigo-100">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-indigo-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-indigo-500"></span>
              </span>
              Decision System Active
            </div>
            <h1 className="text-4xl font-extrabold text-slate-900 tracking-tight">Resource Allocation Engine</h1>
            <p className="text-slate-500 mt-1">AI-powered insights and volunteer matching for NGOs.</p>
          </div>
          <Link href="/dashboard" className="rounded-xl bg-white border border-slate-200 px-5 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50 transition shadow-sm">
            ← Back
          </Link>
        </div>

        {/* 🆕 Global System Recommendation Banner */}
        {systemRecommendation && (
          <div className="mb-8 rounded-3xl bg-indigo-600 p-1 font-bold text-white shadow-xl shadow-indigo-200/50">
            <div className="flex items-center justify-between bg-indigo-700 rounded-[22px] px-6 py-4 border border-indigo-500/30">
              <div className="flex items-center gap-4">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 backdrop-blur-sm border border-white/20">
                  <span className="text-xl">🌟</span>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-[0.2em] text-indigo-300">Top Priority Recommendation</p>
                  <p className="text-lg">{systemRecommendation}</p>
                </div>
              </div>
              <div className="hidden sm:block">
                <button className="rounded-xl bg-white px-4 py-2 text-xs font-black text-indigo-600 hover:bg-indigo-50 transition-colors uppercase tracking-widest shadow-sm">
                  Review Plan
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Top Insights Section */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-10">
          {/* 🧠 AI Insights */}
          <div className="rounded-3xl bg-slate-900 p-8 text-white shadow-xl relative overflow-hidden">
            <div className="absolute top-0 right-0 p-8 opacity-10">
              <span className="text-9xl font-black">AI</span>
            </div>
            <h2 className="text-xl font-bold mb-6 flex items-center gap-2 relative z-10">
              🧠 Live Intelligence Feed
            </h2>
            <div className="space-y-4 relative z-10">
              {aiAlerts.length > 0 ? aiAlerts.map((alert, i) => (
                <div key={i} className="flex items-start gap-4 bg-white/10 p-4 rounded-2xl border border-white/5 backdrop-blur-sm animate-in fade-in slide-in-from-left duration-500">
                  <p className="text-sm font-medium leading-relaxed">{alert}</p>
                </div>
              )) : (
                <p className="text-slate-500 italic text-sm">No critical anomalies detected in the last 24 hours.</p>
              )}
            </div>
          </div>

          {/* 🎯 Recommended Actions */}
          <div className="rounded-3xl bg-white p-8 shadow-xl border border-slate-200">
            <h2 className="text-xl font-bold text-slate-900 mb-6 flex items-center gap-2">
              🎯 Immediate Recommendations
            </h2>
            <div className="space-y-5">
              {recommendedActions.map(report => {
                const actionLabel = getActionLabel(report.priority_score);
                const matches = matchVolunteers(report);
                const plan = generateActionPlan(report);

                return (
                  <div key={report.id} className="group p-5 rounded-2xl border border-slate-100 hover:border-indigo-200 hover:bg-slate-50/50 transition-all">
                    <div className="flex items-center justify-between mb-2">
                      <span className={`px-3 py-1 rounded-full text-[10px] font-black text-white uppercase ${actionLabel.color}`}>
                        {actionLabel.label}
                      </span>
                      <span className="text-xs text-slate-400 font-medium">Priority Score: {report.priority_score}/10</span>
                    </div>

                    <p className="font-extrabold text-slate-800 text-lg mb-4">{report.title}</p>

                    {/* 🚀 Action Plan Section */}
                    <div className="bg-indigo-50/50 rounded-xl p-4 border border-indigo-100 mb-4">
                      <p className="text-[10px] font-black text-indigo-600 uppercase tracking-widest mb-2 flex items-center gap-1">
                        🚀 Action Plan
                      </p>
                      <ul className="space-y-1.5 text-sm">
                        <li className="flex items-center gap-2 text-slate-700">
                          <span className="h-1 w-1 rounded-full bg-indigo-400" />
                          <span className="font-bold">{plan.action}</span>
                        </li>
                        <li className="flex items-center gap-2 text-slate-600">
                          <span className="h-1 w-1 rounded-full bg-slate-300" />
                          Volunteers needed: <span className="font-bold text-slate-800">{plan.volunteersNeeded}</span>
                        </li>
                        <li className="flex items-center gap-2 text-slate-600">
                          <span className="h-1 w-1 rounded-full bg-slate-300" />
                          Skills: <span className="text-slate-800 italic">{plan.skills.join(", ")}</span>
                        </li>
                        <li className="flex items-center gap-2 text-slate-600">
                          <span className="h-1 w-1 rounded-full bg-slate-300" />
                          Timeline: <span className="font-bold text-indigo-600">{plan.timeline}</span>
                        </li>
                      </ul>
                    </div>

                    <div className="mt-3">
                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-2">Suggested Personnel Pool</p>
                      <div className="flex -space-x-2">
                        {matches.length > 0 ? matches.map((v, i) => (
                          <div key={i} className="h-8 w-8 rounded-full bg-indigo-100 border-2 border-white flex items-center justify-center text-[10px] font-bold text-indigo-600" title={`${v.name} (${v.skills?.join(", ")})`}>
                            {v.name.charAt(0)}
                          </div>
                        )) : (
                          <span className="text-[10px] text-slate-400 italic">Finding available field volunteers...</span>
                        )}
                        {matches.length > 0 && <div className="h-8 px-2 flex items-center text-[10px] text-slate-400 font-medium ml-4">+ and {volunteers.length - matches.length} others</div>}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Supporting Analytics */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Task Distribution */}
          <div className="bg-white rounded-3xl shadow-sm border border-slate-200 p-8">
            <h2 className="text-lg font-bold text-slate-900 mb-6">📊 Field Demand Distribution</h2>
            <div className="grid grid-cols-2 gap-4">
              {Object.entries(reports.reduce((acc, r) => {
                acc[r.task_type] = (acc[r.task_type] || 0) + 1;
                return acc;
              }, {} as Record<string, number>)).map(([type, count]) => {
                const percentage = Math.round((count / reports.length) * 100);
                return (
                  <div key={type} className="bg-slate-50 p-4 rounded-2xl border border-slate-100">
                    <p className="text-[10px] font-bold text-slate-400 uppercase mb-1">{type}</p>
                    <div className="flex items-baseline gap-2">
                      <span className="text-2xl font-black text-slate-900">{count}</span>
                      <span className="text-xs font-bold text-indigo-500">{percentage}%</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Urgent Hotspots Ranking */}
          <div className="bg-white rounded-3xl shadow-sm border border-slate-200 p-8">
            <h2 className="text-lg font-bold text-slate-900 mb-6">🔥 Top Impact Zones</h2>
            <div className="space-y-4">
              {Object.entries(reports.filter(r => r.urgency === "high").reduce((acc, r) => {
                acc[r.location] = (acc[r.location] || 0) + 1;
                return acc;
              }, {} as Record<string, number>))
                .sort(([, a], [, b]) => b - a)
                .slice(0, 4)
                .map(([loc, count], idx) => (
                  <div key={loc} className="flex items-center gap-4">
                    <span className="text-2xl font-black text-slate-200 italic">0{idx + 1}</span>
                    <div className="flex-1">
                      <div className="flex justify-between items-baseline mb-1">
                        <span className="text-sm font-bold text-slate-800">{loc}</span>
                        <span className="text-xs font-bold text-red-500">{count} Critical</span>
                      </div>
                      <div className="h-1.5 w-full bg-slate-50 rounded-full">
                        <div className="h-full bg-red-500 rounded-full" style={{ width: `${(count / 5) * 100}%` }}></div>
                      </div>
                    </div>
                  </div>
                ))}
            </div>
          </div>
        </div>

      </div>
    </div>
  );
}
