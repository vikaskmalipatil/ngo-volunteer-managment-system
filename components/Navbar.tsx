"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { signOut } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { useState } from "react";
import { useNotifications } from "@/hooks/useNotifications";

export default function Navbar() {
  const { user, userData } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const { unreadCount } = useNotifications(user?.uid);

  const handleLogout = async () => {
    await signOut(auth);
    router.push("/login");
  };

  const navLink = (href: string, label: string) => {
    const active = pathname === href;
    return (
      <Link
        href={href}
        className={`px-3 py-2 rounded-lg text-sm font-medium transition-colors duration-200 ${
          active
            ? "bg-indigo-700 text-white"
            : "text-indigo-100 hover:bg-indigo-700/50 hover:text-white"
        }`}
      >
        {label}
      </Link>
    );
  };

  return (
    <nav className="sticky top-0 z-50 bg-gradient-to-r from-indigo-900 to-indigo-800 shadow-lg border-b border-indigo-700">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex h-16 items-center justify-between">
          {/* Logo */}
          <Link href="/" className="flex items-center gap-2">
            <span className="text-2xl">🌐</span>
            <span className="text-white font-bold text-lg tracking-tight">
              Crisis<span className="text-indigo-300">Connect</span>
            </span>
          </Link>

          {/* Desktop Nav */}
          <div className="hidden md:flex items-center gap-1">
            {user ? (
              <>
                {navLink("/dashboard", "Dashboard")}
                {navLink("/needs", "Active Needs")}
                {navLink("/tasks", "Tasks")}
                {userData?.role === "volunteer" && (
                  <Link
                    href="/my-tasks"
                    className={`relative px-3 py-2 rounded-lg text-sm font-medium transition-colors duration-200 ${
                      pathname === "/my-tasks"
                        ? "bg-indigo-700 text-white"
                        : "text-indigo-100 hover:bg-indigo-700/50 hover:text-white"
                    }`}
                  >
                    My Tasks
                    {unreadCount > 0 && (
                      <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">
                        {unreadCount > 9 ? "9+" : unreadCount}
                      </span>
                    )}
                  </Link>
                )}
                {userData?.role === "ngo" && navLink("/needs/create", "Post Need")}
                {userData?.role === "ngo" && navLink("/create-task", "Create Task")}
              </>
            ) : (
              <>
                {navLink("/", "Home")}
              </>
            )}
          </div>

          {/* Right Side */}
          <div className="hidden md:flex items-center gap-3">
            {user ? (
              <>
                <div className="flex items-center gap-2">
                  <div className="h-8 w-8 rounded-full bg-indigo-500 flex items-center justify-center text-white text-sm font-bold">
                    {userData?.name?.charAt(0).toUpperCase() ?? "U"}
                  </div>
                  <div className="text-right">
                    <p className="text-white text-sm font-medium leading-none">{userData?.name}</p>
                    <p className="text-indigo-300 text-xs capitalize">{userData?.role}</p>
                  </div>
                </div>
                <button
                  onClick={handleLogout}
                  className="ml-2 rounded-lg border border-indigo-500 px-3 py-1.5 text-sm text-indigo-200 hover:bg-red-600 hover:border-red-600 hover:text-white transition-all duration-200"
                >
                  Logout
                </button>
              </>
            ) : (
              <>
                <Link href="/login" className="text-indigo-200 hover:text-white text-sm font-medium transition-colors">Login</Link>
                <Link href="/signup" className="bg-indigo-500 hover:bg-indigo-400 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors">
                  Sign Up
                </Link>
              </>
            )}
          </div>

          {/* Mobile Burger */}
          <button className="md:hidden text-white p-2" onClick={() => setMenuOpen(!menuOpen)}>
            <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              {menuOpen ? (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              ) : (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
              )}
            </svg>
          </button>
        </div>
      </div>

      {/* Mobile Menu */}
      {menuOpen && (
        <div className="md:hidden bg-indigo-950 border-t border-indigo-700 px-4 py-3 space-y-1">
          {user ? (
            <>
              <Link href="/dashboard" className="block px-3 py-2 text-indigo-100 hover:text-white text-sm">Dashboard</Link>
              <Link href="/needs" className="block px-3 py-2 text-indigo-100 hover:text-white text-sm">Active Needs</Link>
              <Link href="/tasks" className="block px-3 py-2 text-indigo-100 hover:text-white text-sm">Tasks</Link>
              {userData?.role === "volunteer" && <Link href="/my-tasks" className="block px-3 py-2 text-indigo-100 hover:text-white text-sm font-bold">🔵 My Tasks</Link>}
              {userData?.role === "ngo" && <Link href="/needs/create" className="block px-3 py-2 text-indigo-100 hover:text-white text-sm">Post Need</Link>}
              {userData?.role === "ngo" && <Link href="/create-task" className="block px-3 py-2 text-indigo-100 hover:text-white text-sm">Create Task</Link>}
              <button onClick={handleLogout} className="block w-full text-left px-3 py-2 text-red-300 hover:text-red-200 text-sm">Logout</button>
            </>
          ) : (
            <>
              <Link href="/login" className="block px-3 py-2 text-indigo-100 hover:text-white text-sm">Login</Link>
              <Link href="/signup" className="block px-3 py-2 text-indigo-100 hover:text-white text-sm">Sign Up</Link>
            </>
          )}
        </div>
      )}
    </nav>
  );
}
