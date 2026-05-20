"use client";

import React, { useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    if (!email || !password) {
      setError("Please fill in all fields.");
      setLoading(false);
      return;
    }

    try {
      const res = await signIn("credentials", {
        redirect: false,
        email: email.trim().toLowerCase(),
        password,
      });

      if (res?.error) {
        setError(res.error || "Invalid credentials. Please try again.");
        setLoading(false);
      } else {
        router.push("/app/dashboard");
        router.refresh();
      }
    } catch (err: any) {
      setError("An unexpected error occurred. Please try again.");
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col items-center justify-center min-h-screen p-6 bg-[#0f0e0c] relative overflow-hidden select-none">
      {/* Decorative luxury abstract shapes */}
      <div className="absolute w-[500px] h-[500px] rounded-full bg-[#e8c97e] opacity-[0.02] blur-[100px] -top-40 -left-40 pointer-events-none" />
      <div className="absolute w-[500px] h-[500px] rounded-full bg-[#6a9fd4] opacity-[0.02] blur-[100px] -bottom-40 -right-40 pointer-events-none" />

      <div className="w-full max-w-md glass-panel rounded-2xl border border-[#e8c97e]/15 p-8 flex flex-col items-center z-10">
        {/* Branding */}
        <div className="flex flex-col items-center text-center mb-8 gap-2">
          <div className="w-16 h-16 rounded-full bg-[#181610] border border-[#e8c97e]/20 flex items-center justify-center text-3xl shadow-inner shadow-[#e8c97e]/5 mb-2">
            🏭
          </div>
          <h1 className="font-serif text-3xl font-bold tracking-tight gold-gradient-text">
            S P Spices
          </h1>
          <p className="text-xs font-medium tracking-widest text-[#8a8070] uppercase">
            Business Management Diary
          </p>
        </div>

        {/* Login Form */}
        <form onSubmit={handleSubmit} className="w-full flex flex-col gap-5">
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-semibold uppercase tracking-wider text-[#8a8070]">
              Secure Email Address
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@spspices.com"
              disabled={loading}
              className="premium-input w-full focus:outline-none"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-semibold uppercase tracking-wider text-[#8a8070]">
              Security Password
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              disabled={loading}
              className="premium-input w-full focus:outline-none"
            />
          </div>

          {error && (
            <div className="alert-warning-pill rounded-lg px-4 py-2.5 text-xs font-medium flex items-center gap-2 border border-red-500/20">
              <span>⚠️</span>
              <p className="flex-1">{error}</p>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full h-11 rounded-lg gold-gradient-bg text-[#0f0e0c] font-semibold text-sm hover:brightness-105 active:scale-[0.98] transition-all flex items-center justify-center gap-2 cursor-pointer shadow-md shadow-[#e8c97e]/5 disabled:opacity-50"
          >
            {loading ? (
              <span className="w-5 h-5 border-2 border-[#0f0e0c] border-t-transparent rounded-full animate-spin" />
            ) : (
              <>
                <span>🔑</span> Secure Access
              </>
            )}
          </button>
        </form>

        {/* Muted luxury signature footer */}
        <div className="mt-8 text-center text-[10px] tracking-wide text-[#5a5448] font-medium border-t border-[#2a2820]/40 w-full pt-4">
          EXCLUSIVE SECURE INTERNAL DIARY SYSTEM
        </div>
      </div>
    </div>
  );
}
