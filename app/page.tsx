"use client";

import Link from "next/link";
import { useAuth } from "@/contexts/AuthContext";
import { useEffect, useState } from "react";
import { collection, query, where, getDocs, limit } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { Need, SEVERITY_CONFIG, CATEGORY_CONFIG } from "@/lib/types";

export default function HomePage() {
  const { user, userData } = useAuth();
  const [criticalNeeds, setCriticalNeeds] = useState<Need[]>([]);

  useEffect(() => {
    const fetch = async () => {
      try {
        // Single where to avoid composite index requirement
        const q = query(
          collection(db, "needs"),
          where("severity", "==", "critical"),
          limit(10)
        );
        const snap = await getDocs(q);
        const list: Need[] = [];
        snap.forEach(d => {
          const n = { id: d.id, ...d.data() } as Need;
          if (n.status !== "resolved") list.push(n);
        });
        // Sort newest first client-side
        list.sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0));
        setCriticalNeeds(list.slice(0, 3));
      } catch {}
    };
    fetch();
  }, []);

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Hero */}
      <section className="relative bg-gradient-to-br from-indigo-950 via-indigo-900 to-indigo-800 text-white overflow-hidden">
        <div className="absolute inset-0 opacity-10 bg-[url('data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iNjAiIGhlaWdodD0iNjAiIHZpZXdCb3g9IjAgMCA2MCA2MCIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48ZyBmaWxsPSJub25lIiBmaWxsLXJ1bGU9ImV2ZW5vZGQiPjxnIGZpbGw9IiNmZmYiIGZpbGwtb3BhY2l0eT0iMC4xIj48cGF0aCBkPSJNMzYgMzR2LTRoLTJ2NGgtNHYyaDR2NGgydi00aDR2LTJoLTR6bTAtMzBWMGgtMnY0aC00djJoNFY2aDJWNGg0VjJoLTR6TTYgMzR2LTRINHY0SDB2Mmg0djRoMnYtNGg0di0ySDZ6bTAtMzBWMEg0djRIMHYyaDRWNmgyVjRoNFYySDZ6Ii8+PC9nPjwvZz48L3N2Zz4=')] bg-repeat" />
        <div className="relative mx-auto max-w-6xl px-4 py-20 sm:py-28">
          <div className="max-w-3xl">
            <div className="inline-flex items-center gap-2 rounded-full bg-red-500/20 border border-red-400/30 px-4 py-1.5 text-red-200 text-sm font-medium mb-6">
              <span className="h-2 w-2 rounded-full bg-red-400 animate-pulse" />
              Real-time Community Intelligence Platform
            </div>
            <h1 className="text-4xl sm:text-6xl font-extrabold tracking-tight leading-tight">
              Connect Resources to{" "}
              <span className="text-indigo-300">Critical Needs.</span>
            </h1>
            <p className="mt-6 text-indigo-200 text-lg sm:text-xl max-w-2xl leading-relaxed">
              CrisisConnect uses smart prioritization to match volunteers with the most urgent community needs — reducing response time and maximizing impact.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              {user ? (
                <>
                  <Link href="/dashboard" className="rounded-xl bg-white text-indigo-900 font-bold text-base px-6 py-3 hover:bg-indigo-50 shadow-lg transition-all">
                    Go to Dashboard →
                  </Link>
                  <Link href="/needs" className="rounded-xl border border-indigo-400 text-white font-semibold text-base px-6 py-3 hover:bg-indigo-800 transition-all">
                    View Active Needs
                  </Link>
                </>
              ) : (
                <>
                  <Link href="/signup" className="rounded-xl bg-white text-indigo-900 font-bold text-base px-6 py-3 hover:bg-indigo-50 shadow-lg transition-all">
                    Join as Volunteer
                  </Link>
                  <Link href="/signup?role=ngo" className="rounded-xl bg-red-600 text-white font-bold text-base px-6 py-3 hover:bg-red-700 shadow-lg transition-all">
                    Register as NGO
                  </Link>
                  <Link href="/login" className="rounded-xl border border-indigo-400 text-white font-semibold text-base px-6 py-3 hover:bg-indigo-800 transition-all">
                    Log In
                  </Link>
                </>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Critical Needs Ticker */}
      {criticalNeeds.length > 0 && (
        <div className="bg-red-600 text-white">
          <div className="mx-auto max-w-7xl px-4 py-3 flex items-center gap-4">
            <span className="shrink-0 text-xs font-bold uppercase tracking-widest bg-red-800 rounded px-2 py-1">URGENT</span>
            <div className="flex gap-4 overflow-x-auto pb-0.5 text-sm font-medium text-red-100">
              {criticalNeeds.map(n => (
                <Link key={n.id} href={`/needs/${n.id}`} className="shrink-0 hover:text-white flex items-center gap-1.5">
                  🚨 {n.title} — {n.location}
                </Link>
              ))}
            </div>
            <Link href="/needs" className="shrink-0 ml-auto text-xs font-bold text-red-200 hover:text-white underline">View All →</Link>
          </div>
        </div>
      )}

      {/* How It Works */}
      <section className="py-16 px-4 bg-white">
        <div className="mx-auto max-w-6xl">
          <div className="text-center mb-12">
            <h2 className="text-3xl font-extrabold text-slate-900">How CrisisConnect Works</h2>
            <p className="text-slate-500 mt-2 max-w-xl mx-auto">A data-driven system that turns scattered community information into coordinated action.</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {[
              { step: "01", icon: "🚨", title: "NGOs Report Needs", desc: "NGOs identify and report community crises with severity levels, categories, and location data." },
              { step: "02", icon: "📋", title: "Tasks Are Created", desc: "Structured tasks are created under each need, specifying required skills and volunteer count." },
              { step: "03", icon: "🧠", title: "Smart Matching Runs", desc: "Our prioritization engine scores tasks based on severity, urgency, demand, and volunteer skills." },
              { step: "04", icon: "🙋", title: "Volunteers Act", desc: "Volunteers see personalized task recommendations and apply to the most critical opportunities." },
            ].map(item => (
              <div key={item.step} className="rounded-2xl border border-slate-100 bg-slate-50 p-6 hover:shadow-md transition-all">
                <div className="flex items-center gap-3 mb-4">
                  <span className="text-3xl">{item.icon}</span>
                  <span className="text-xs font-bold text-slate-400 font-mono">{item.step}</span>
                </div>
                <h3 className="font-bold text-slate-900 text-lg mb-1">{item.title}</h3>
                <p className="text-sm text-slate-500 leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Features */}
      <section className="py-16 px-4 bg-gradient-to-b from-slate-50 to-indigo-50">
        <div className="mx-auto max-w-6xl">
          <div className="text-center mb-12">
            <h2 className="text-3xl font-extrabold text-slate-900">Platform Features</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {[
              { icon: "⚡", title: "Smart Prioritization Engine", desc: "Dynamic scoring based on severity, unmet demand, skill match, and date urgency. Always surfaces what matters most." },
              { icon: "🎯", title: "Intelligent Volunteer Matching", desc: "Personalized task recommendations powered by skill analysis and real-time need prioritization." },
              { icon: "📊", title: "NGO Analytics Dashboard", desc: "Track volunteer coverage, identify bottlenecks, and monitor need fulfillment with real-time insights." },
              { icon: "🔴", title: "Severity-Based Alerting", desc: "Critical needs surface instantly with red banners, urgent alerts, and priority placement in all feeds." },
              { icon: "📱", title: "Responsive & Fast", desc: "Mobile-first design with skeleton loaders, optimistic UI, and batched Firestore reads for instant performance." },
              { icon: "🛡️", title: "Role-Based Access Control", desc: "NGOs manage needs and tasks. Volunteers apply and track. Secure, scoped access for every user." },
            ].map(f => (
              <div key={f.title} className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 hover:shadow-md transition-all">
                <span className="text-3xl">{f.icon}</span>
                <h3 className="font-bold text-slate-900 mt-3 mb-1">{f.title}</h3>
                <p className="text-sm text-slate-500 leading-relaxed">{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="py-16 px-4 bg-indigo-900 text-white text-center">
        <h2 className="text-3xl font-extrabold mb-3">Ready to Make a Difference?</h2>
        <p className="text-indigo-300 mb-8 max-w-xl mx-auto">Join CrisisConnect and help build a smarter, faster response network for communities in need.</p>
        <div className="flex flex-wrap justify-center gap-4">
          <Link href="/signup" className="rounded-xl bg-white text-indigo-900 font-bold px-8 py-3 hover:bg-indigo-50 shadow-lg transition-all">
            Get Started Free
          </Link>
          <Link href="/needs" className="rounded-xl border border-indigo-500 text-indigo-200 font-semibold px-8 py-3 hover:bg-indigo-800 transition-all">
            Browse Active Needs
          </Link>
        </div>
      </section>
    </div>
  );
}
