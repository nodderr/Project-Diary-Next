"use client";

import React from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";

interface ModuleCard {
  num: string;
  label: string;
  desc: string;
  icon: string;
  href: string;
  color: string;
  borderColor: string;
}

const modules: ModuleCard[] = [
  {
    num: "01",
    label: "Customer Payments",
    desc: "Broker ledgers, daily interest accruals, greedy billing allocations & settlements.",
    icon: "💰",
    href: "/app/customer-payments",
    color: "from-amber-500/10 to-[#e8c97e]/5",
    borderColor: "hover:border-[#e8c97e]/60",
  },
  {
    num: "02",
    label: "Vendor Payments",
    desc: "Supplier invoices, raw bills, stock arrivals, cash and bank RTGS ledger reconciliations.",
    icon: "🏭",
    href: "/app/vendor-payments",
    color: "from-emerald-500/10 to-[#8dd87a]/5",
    borderColor: "hover:border-[#8dd87a]/60",
  },
  {
    num: "03",
    label: "Stock Register",
    desc: "Live multi-location inventory levels, stock history logs, transfers and bulk corrections.",
    icon: "📦",
    href: "/app/stock-register",
    color: "from-blue-500/10 to-[#6a9fd4]/5",
    borderColor: "hover:border-[#6a9fd4]/60",
  },
  {
    num: "04",
    label: "Passbook & Cash Book",
    desc: "Opening balances, bank passbooks for firms, cleared and pending cheques, auto allocations.",
    icon: "📒",
    href: "/app/passbook",
    color: "from-purple-500/10 to-[#b88adc]/5",
    borderColor: "hover:border-[#b88adc]/60",
  },
];

export default function DashboardPage() {
  const { data: session } = useSession();

  return (
    <div className="flex flex-col gap-8">
      {/* Welcome Banner */}
      <div className="relative overflow-hidden glass-panel rounded-2xl border border-[#e8c97e]/15 p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6 shadow-lg shadow-black/20">
        <div className="absolute w-[300px] h-[300px] rounded-full bg-[#e8c97e] opacity-[0.015] blur-[80px] -top-20 -left-20 pointer-events-none" />
        <div className="flex flex-col gap-2 relative z-10">
          <h1 className="font-serif text-3xl font-bold tracking-tight text-[#e0d8c8]">
            Welcome, <span className="gold-gradient-text">{session?.user?.name || "Member"}</span>
          </h1>
          <p className="text-sm text-[#8a8070] max-w-xl">
            This is the premium central administration hub for S P Spices. Access ledgers, review stock levels, and authorize financial allocations securely.
          </p>
        </div>
        <div className="flex flex-col gap-1 items-start sm:items-end justify-center bg-[#13120e] px-5 py-3.5 border border-[#2a2820] rounded-xl relative z-10 shrink-0">
          <span className="text-[10px] font-bold text-[#8a8070] uppercase tracking-wider">System Status</span>
          <span className="text-xs font-semibold text-[#8dd87a] flex items-center gap-1.5 mt-0.5">
            <span className="w-2 h-2 bg-[#8dd87a] rounded-full animate-ping" /> Cloud Database Connected
          </span>
        </div>
      </div>

      {/* Grid of Modules */}
      <div className="flex flex-col gap-4">
        <div>
          <h2 className="font-serif text-lg font-bold text-[#e0d8c8]">Operational Ledger Modules</h2>
          <p className="text-xs text-[#5a5448] font-medium tracking-wide uppercase mt-1">Select a diary module to proceed</p>
        </div>
        
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-2">
          {modules.map((m) => (
            <Link
              key={m.href}
              href={m.href}
              className={`group flex flex-col bg-gradient-to-br ${m.color} bg-[#181610] border border-[#2a2820] rounded-xl p-6 transition-all duration-300 hover-gold-grow ${m.borderColor} cursor-pointer`}
            >
              <div className="flex items-start justify-between">
                <span className="text-4xl">{m.icon}</span>
                <span className="font-serif font-bold text-4xl text-[#2a2820] group-hover:text-[#e8c97e]/20 transition-all select-none">
                  {m.num}
                </span>
              </div>
              <div className="flex flex-col gap-1.5 mt-6">
                <h3 className="font-serif font-bold text-lg text-[#e8c97e] group-hover:text-[#f5e3b5] transition-all">
                  {m.label}
                </h3>
                <p className="text-xs text-[#8a8070] leading-relaxed group-hover:text-[#e0d8c8]/85 transition-all">
                  {m.desc}
                </p>
              </div>
              <div className="flex items-center gap-1.5 mt-6 text-[10px] font-bold text-[#e8c97e] uppercase tracking-wider group-hover:translate-x-1.5 transition-all">
                Access Module <span>→</span>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
