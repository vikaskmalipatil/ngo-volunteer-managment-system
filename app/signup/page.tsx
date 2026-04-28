"use client";

import { useState, useEffect } from "react";
import { createUserWithEmailAndPassword } from "firebase/auth";
import { doc, setDoc, serverTimestamp } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/contexts/AuthContext";
import { Suspense } from "react";

function SignupForm() {
  const { user, loading: loadingAuth } = useAuth();
  const searchParams = useSearchParams();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState(searchParams.get("role") === "ngo" ? "ngo" : "volunteer");
  const [skills, setSkills] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  useEffect(() => {
    if (!loadingAuth && user) router.push("/dashboard");
  }, [user, loadingAuth, router]);

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 6) { setError("Password must be at least 6 characters."); return; }
    setLoading(true);
    setError("");
    try {
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      const uid = cred.user.uid;
      const userData: any = { uid, name, email, role, createdAt: serverTimestamp() };
      if (role === "volunteer") {
        userData.skills = skills.split(",").map(s => s.trim()).filter(Boolean);
      }
      await setDoc(doc(db, "users", uid), userData);
    } catch (err: any) {
      const msg = err.code === "auth/email-already-in-use"
        ? "An account with this email already exists."
        : err.message;
      setError(msg);
      setLoading(false);
    }
  };

  if (loadingAuth || user) {
    return <div className="flex min-h-screen items-center justify-center"><div className="h-8 w-8 animate-spin rounded-full border-4 border-indigo-600 border-t-transparent" /></div>;
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-indigo-950 to-indigo-900 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <Link href="/" className="inline-flex items-center gap-2 text-white text-2xl font-extrabold">
            <span>🌐</span>
            Crisis<span className="text-indigo-300">Connect</span>
          </Link>
          <p className="text-indigo-300 text-sm mt-2">Smart Resource Allocation Platform</p>
        </div>

        <div className="bg-white rounded-2xl shadow-2xl p-8">
          <h1 className="text-2xl font-extrabold text-slate-900 mb-1">Create your account</h1>
          <p className="text-slate-500 text-sm mb-6">Join the platform and start making an impact</p>

          {error && (
            <div className="mb-5 rounded-xl bg-red-50 border border-red-200 p-3 text-sm text-red-700">{error}</div>
          )}

          {/* Role Toggle */}
          <div className="flex rounded-xl overflow-hidden border border-slate-200 mb-5">
            <button
              type="button"
              onClick={() => setRole("volunteer")}
              className={`flex-1 py-2.5 text-sm font-bold transition-colors ${role === "volunteer" ? "bg-indigo-600 text-white" : "bg-slate-50 text-slate-600 hover:bg-slate-100"}`}
            >
              🙋 Volunteer
            </button>
            <button
              type="button"
              onClick={() => setRole("ngo")}
              className={`flex-1 py-2.5 text-sm font-bold transition-colors ${role === "ngo" ? "bg-indigo-600 text-white" : "bg-slate-50 text-slate-600 hover:bg-slate-100"}`}
            >
              🏢 NGO / Organization
            </button>
          </div>

          <form onSubmit={handleSignup} className="space-y-4">
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                {role === "ngo" ? "Organization Name" : "Full Name"}
              </label>
              <input
                id="name"
                type="text"
                required
                value={name}
                onChange={e => setName(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 transition"
                placeholder={role === "ngo" ? "e.g. Red Cross India" : "e.g. Priya Sharma"}
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">Email Address</label>
              <input
                id="email-address"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 transition"
                placeholder="you@example.com"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">Password</label>
              <input
                id="password"
                type="password"
                required
                autoComplete="new-password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 transition"
                placeholder="Min 6 characters"
              />
            </div>

            {role === "volunteer" && (
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">Your Skills</label>
                <input
                  id="skills"
                  type="text"
                  value={skills}
                  onChange={e => setSkills(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 transition"
                  placeholder="medical, driving, cooking, teaching…"
                />
                <p className="text-xs text-slate-400 mt-1">Comma-separated. Used to match you with relevant tasks.</p>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-indigo-600 py-3 text-sm font-bold text-white hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 disabled:opacity-60 transition-all shadow"
            >
              {loading ? "Creating Account…" : `Create ${role === "ngo" ? "NGO" : "Volunteer"} Account`}
            </button>
          </form>

          <p className="mt-5 text-center text-sm text-slate-500">
            Already have an account?{" "}
            <Link href="/login" className="font-bold text-indigo-600 hover:text-indigo-800">Sign in</Link>
          </p>
        </div>
      </div>
    </div>
  );
}

export default function SignupPage() {
  return (
    <Suspense fallback={<div className="flex min-h-screen items-center justify-center"><div className="h-8 w-8 animate-spin rounded-full border-4 border-indigo-600 border-t-transparent" /></div>}>
      <SignupForm />
    </Suspense>
  );
}
