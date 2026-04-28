import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "../contexts/AuthContext";
import Navbar from "../components/Navbar";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: "CrisisConnect — Smart Resource Allocation Platform",
  description:
    "Intelligently connects volunteers to the most critical community needs. Powered by real-time prioritization and smart matching.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col bg-slate-50 font-sans">
        <AuthProvider>
          <Navbar />
          <main className="flex-1">{children}</main>
          <footer className="bg-indigo-950 text-indigo-400 text-xs text-center py-4">
            © 2025 CrisisConnect — Smart Resource Allocation Platform
          </footer>
        </AuthProvider>
      </body>
    </html>
  );
}

