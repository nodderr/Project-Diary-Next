"use client";

import React, { useState } from "react";
import { useSession, signOut } from "next-auth/react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";

interface NavItem {
  name: string;
  href: string;
  icon: string;
}

const navItems: NavItem[] = [
  { name: "Dashboard", href: "/app/dashboard", icon: "🌶️" },
  { name: "Customer Payments", href: "/app/customer-payments", icon: "💰" },
  { name: "Vendor Payments", href: "/app/vendor-payments", icon: "🏭" },
  { name: "Stock Register", href: "/app/stock-register", icon: "📦" },
  { name: "Passbook", href: "/app/passbook", icon: "📒" },
];

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { data: session, status } = useSession();
  const pathname = usePathname() || "";
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleSignOut = async () => {
    await signOut({ redirect: true, callbackUrl: "/login" });
  };

  const getRoleBadgeColor = (role?: string) => {
    switch (role?.toLowerCase()) {
      case "admin":
        return "bg-red-950/40 text-red-400 border border-red-900/60";
      case "editor":
        return "bg-amber-950/40 text-amber-400 border border-amber-900/60";
      default:
        return "bg-zinc-950/40 text-zinc-400 border border-zinc-900/60";
    }
  };

  // While checking authentication, show a luxurious golden spinner
  if (status === "loading") {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-[#0f0e0c]">
        <div className="w-10 h-10 border-4 border-[#e8c97e] border-t-transparent rounded-full animate-spin mb-4" />
        <p className="font-serif text-sm tracking-wider text-[#8a8070] uppercase">
          Verifying Identity...
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col min-h-screen bg-[#0f0e0c] text-[#e0d8c8]">
      {/* Premium Top Navigation Bar */}
      <header className="sticky top-0 z-50 bg-[#181610]/85 backdrop-blur-md border-b border-[#e8c97e]/15">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            {/* Branding */}
            <div className="flex items-center gap-3">
              <Link href="/app/dashboard" className="flex items-center gap-2">
                <span className="text-2xl">🌶️</span>
                <span className="font-serif font-bold text-lg sm:text-xl tracking-tight gold-gradient-text">
                  S P Spices
                </span>
              </Link>
            </div>

            {/* Desktop Navigation */}
            <nav className="hidden md:flex space-x-1">
              {navItems.map((item) => {
                const isActive = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`px-3 py-2 rounded-lg text-xs font-semibold uppercase tracking-wider transition-all duration-200 cursor-pointer ${
                      isActive
                        ? "bg-[#e8c97e]/15 text-[#e8c97e] border border-[#e8c97e]/20"
                        : "text-[#8a8070] hover:text-[#e0d8c8] hover:bg-[#1f1d16]"
                    }`}
                  >
                    <span className="mr-1.5">{item.icon}</span>
                    {item.name}
                  </Link>
                );
              })}
            </nav>

            {/* User Session Profile & Logout */}
            <div className="hidden md:flex items-center gap-4">
              <div className="flex flex-col items-end">
                <span className="text-xs font-semibold text-[#e0d8c8]">
                  {session?.user?.name || "Access Account"}
                </span>
                <span
                  className={`text-[9px] px-2 py-0.5 rounded-full font-bold uppercase mt-1 tracking-wider ${getRoleBadgeColor(
                    session?.user?.role
                  )}`}
                >
                  {session?.user?.role || "viewer"}
                </span>
              </div>

              <button
                onClick={handleSignOut}
                className="p-2 text-xs font-bold uppercase tracking-wider text-[#ff5555] hover:bg-red-950/20 border border-transparent hover:border-red-900/40 rounded-lg transition-all duration-200 cursor-pointer"
                title="Secure Sign Out"
              >
                🚪
              </button>
            </div>

            {/* Mobile Menu Toggle */}
            <div className="flex md:hidden">
              <button
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                className="text-[#8a8070] hover:text-[#e0d8c8] focus:outline-none p-2"
              >
                {mobileMenuOpen ? "✕" : "☰"}
              </button>
            </div>
          </div>
        </div>

        {/* Mobile Navigation Dropdown */}
        {mobileMenuOpen && (
          <div className="md:hidden border-t border-[#e8c97e]/10 bg-[#181610] px-2 pt-2 pb-4 space-y-1">
            {navItems.map((item) => {
              const isActive = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`flex items-center px-4 py-3 rounded-lg text-sm font-semibold tracking-wide transition-all ${
                    isActive
                      ? "bg-[#e8c97e]/15 text-[#e8c97e] border border-[#e8c97e]/20"
                      : "text-[#8a8070] hover:text-[#e0d8c8] hover:bg-[#1f1d16]"
                  }`}
                >
                  <span className="text-lg mr-3">{item.icon}</span>
                  {item.name}
                </Link>
              );
            })}

            <div className="border-t border-[#2a2820] mt-4 pt-4 px-4 flex items-center justify-between">
              <div className="flex flex-col">
                <span className="text-xs font-semibold text-[#e0d8c8]">
                  {session?.user?.name}
                </span>
                <span
                  className={`w-max text-[9px] px-2 py-0.5 rounded-full font-bold uppercase mt-1 tracking-wider ${getRoleBadgeColor(
                    session?.user?.role
                  )}`}
                >
                  {session?.user?.role}
                </span>
              </div>
              <button
                onClick={handleSignOut}
                className="px-4 py-2 text-xs font-semibold uppercase tracking-wider text-[#ff5555] bg-red-950/20 hover:bg-red-950/40 border border-red-900/40 rounded-lg transition-all cursor-pointer"
              >
                Sign Out
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 animate-[fadeIn_0.3s_ease_out]">
        {children}
      </main>

      {/* Muted luxury footer */}
      <footer className="py-6 border-t border-[#2a2820] bg-[#13120e]">
        <div className="max-w-7xl mx-auto px-4 text-center text-[10px] tracking-widest text-[#5a5448] font-medium uppercase">
          S P Spices — Business Management Diary © 2026
        </div>
      </footer>
    </div>
  );
}
