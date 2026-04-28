"use client";

import { useState, useEffect } from "react";
import { collection, getDocs, query } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { Need, SEVERITY_CONFIG, CATEGORY_CONFIG } from "@/lib/types";
import { useAuth } from "@/contexts/AuthContext";
import Link from "next/link";

const SEVERITY_ORDER = { critical: 0, high: 1, medium: 2, low: 3 };

export default function NeedsPage() {
  const { userData } = useAuth();
  const [needs, setNeeds] = useState<Need[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterSeverity, setFilterSeverity] = useState("all");
  const [filterCategory, setFilterCategory] = useState("all");

  useEffect(() => {
    const fetchNeeds = async () => {
      try {
        // Fetch all needs without orderBy to avoid needing a composite index
        const q = query(collection(db, "needs"));
        const snap = await getDocs(q);
        const list: Need[] = [];
        snap.forEach(d => list.push({ id: d.id, ...d.data() } as Need));
        // Filter and sort client-side
        const active = list.filter(n => n.status !== "resolved");
        active.sort((a, b) => {
          // Sort by severity first, then newest
          const sevDiff = (SEVERITY_ORDER[a.severity] ?? 99) - (SEVERITY_ORDER[b.severity] ?? 99);
          if (sevDiff !== 0) return sevDiff;
          return (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0);
        });
        setNeeds(active);
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    };
    fetchNeeds();
  }, []);

  const filtered = needs.filter(n => {
    const sevOk = filterSeverity === "all" || n.severity === filterSeverity;
    const catOk = filterCategory === "all" || n.category === filterCategory;
    return sevOk && catOk;
  });

  const criticalNeeds = filtered.filter(n => n.severity === "critical");

  return (
    <div className="min-h-screen bg-slate-50 py-8 px-4">
      <div className="mx-auto max-w-6xl">

        {/* Page Header */}
        <div className="mb-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold text-slate-900">Active Community Needs</h1>
            <p className="text-slate-500 mt-1">Real-time feed of community needs requiring volunteer support.</p>
          </div>
          {userData?.role === "ngo" && (
            <Link href="/needs/create" className="shrink-0 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-indigo-700 transition-colors shadow">
              + Report Need
            </Link>
          )}
        </div>

        {/* Critical Alert Banner */}
        {criticalNeeds.length > 0 && (
          <div className="mb-6 rounded-2xl bg-red-600 p-5 text-white shadow-lg">
            <div className="flex items-center gap-3 mb-3">
              <span className="text-2xl animate-pulse">🚨</span>
              <div>
                <p className="font-bold text-lg">{criticalNeeds.length} Critical Need{criticalNeeds.length > 1 ? "s" : ""} Require Immediate Attention</p>
                <p className="text-red-100 text-sm">These situations are life-threatening or severely urgent.</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {criticalNeeds.map(n => (
                <Link key={n.id} href={`/needs/${n.id}`}
                  className="rounded-lg bg-white/20 hover:bg-white/30 px-3 py-1.5 text-sm font-semibold transition-colors"
                >
                  📍 {n.title} — {n.location}
                </Link>
              ))}
            </div>
          </div>
        )}

        {/* Filters */}
        <div className="mb-6 flex flex-wrap gap-3 bg-white rounded-xl border border-slate-200 shadow-sm p-4">
          <div className="flex-1 min-w-[140px]">
            <label className="block text-xs font-semibold text-slate-500 mb-1">SEVERITY</label>
            <select
              value={filterSeverity}
              onChange={e => setFilterSeverity(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="all">All Severities</option>
              <option value="critical">🔴 Critical</option>
              <option value="high">🟠 High</option>
              <option value="medium">🟡 Medium</option>
              <option value="low">🟢 Low</option>
            </select>
          </div>
          <div className="flex-1 min-w-[140px]">
            <label className="block text-xs font-semibold text-slate-500 mb-1">CATEGORY</label>
            <select
              value={filterCategory}
              onChange={e => setFilterCategory(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="all">All Categories</option>
              <option value="health">🏥 Health</option>
              <option value="disaster">🚨 Disaster</option>
              <option value="food">🍞 Food</option>
              <option value="education">📚 Education</option>
              <option value="shelter">🏠 Shelter</option>
              <option value="logistics">🚚 Logistics</option>
              <option value="other">📋 Other</option>
            </select>
          </div>
          <div className="flex items-end">
            <p className="text-sm text-slate-500 pb-2">{filtered.length} need{filtered.length !== 1 ? "s" : ""} found</p>
          </div>
        </div>

        {/* Needs Grid */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[1, 2, 3, 4].map(n => (
              <div key={n} className="bg-white rounded-2xl border border-slate-200 p-6 animate-pulse">
                <div className="h-4 w-20 bg-slate-200 rounded mb-3" />
                <div className="h-6 w-3/4 bg-slate-200 rounded mb-2" />
                <div className="h-4 w-full bg-slate-200 rounded mb-1" />
                <div className="h-4 w-2/3 bg-slate-200 rounded" />
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-20 text-slate-400">
            <p className="text-4xl mb-3">🎉</p>
            <p className="text-lg font-semibold">No active needs found</p>
            <p className="text-sm">All community needs have been addressed, or adjust your filters.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filtered.map(need => {
              const sev = SEVERITY_CONFIG[need.severity] ?? SEVERITY_CONFIG["low"];
              const cat = CATEGORY_CONFIG[need.category] ?? CATEGORY_CONFIG["other"];
              return (
                <Link key={need.id} href={`/needs/${need.id}`}>
                  <div className={`bg-white rounded-2xl border-2 ${sev.border} shadow-sm hover:shadow-md transition-all duration-200 p-6 cursor-pointer h-full flex flex-col`}>
                    <div className="flex items-start justify-between gap-2 mb-3">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold ${sev.bg} ${sev.color}`}>
                          <span className={`h-1.5 w-1.5 rounded-full ${sev.dot}`} />
                          {sev.label}
                        </span>
                        <span className="rounded-full bg-slate-100 text-slate-600 px-2.5 py-1 text-xs font-medium">
                          {cat.emoji} {cat.label}
                        </span>
                      </div>
                      <span className={`shrink-0 text-xs font-medium px-2 py-1 rounded-full ${need.status === "in-progress" ? "bg-blue-100 text-blue-700" : "bg-slate-100 text-slate-500"}`}>
                        {need.status}
                      </span>
                    </div>
                    <h3 className="text-base font-bold text-slate-900 mb-1">{need.title}</h3>
                    <p className="text-sm text-slate-500 line-clamp-2 flex-1">{need.description}</p>
                    <div className="mt-3 flex items-center gap-2 text-xs text-slate-400">
                      <span>📍 {need.location}</span>
                      {need.createdByName && <span>· by {need.createdByName}</span>}
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
