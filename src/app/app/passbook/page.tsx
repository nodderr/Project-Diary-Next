"use client";

import React, { useState, useEffect } from "react";
import { useSession } from "next-auth/react";

interface PassbookEntry {
  entry_id: number;
  firm: string;
  entry_date: string;
  details: string;
  amount: number;
  txn_type: "Credit" | "Debit";
  cheque_number: string | null;
  cheque_status: "Pending" | "Cleared" | null;
  source_type: string;
  source_id: number | null;
  signed_amount: number;
  balance: number;
  balance_is_pending: boolean;
  s_no: number;
}

interface CashEntry {
  entry_id: number;
  entry_date: string;
  details: string;
  amount: number;
  txn_type: "Credit" | "Debit";
  source_type: string;
  source_id: number | null;
  signed_amount: number;
  balance: number;
  s_no: number;
}

interface Customer {
  customer_name: string;
  balance: number;
  total_bills: number;
}

interface CustomerTxn {
  transaction_id: number;
  customer_name: string;
  date: string;
  type_of_goods: string;
  total_amount: number;
  payment_received: number;
  payment_status: string;
}

const FIRMS = ["SP Spices", "Mukund Traders"];

export default function PassbookPage() {
  const { data: session } = useSession();
  const userRole = session?.user?.role || "viewer";
  const isReadOnly = userRole === "viewer";

  // Active view: SP Spices Bank, Mukund Traders Bank, or Cash In Hand
  const [activeTab, setActiveTab] = useState<"SP Spices" | "Mukund Traders" | "Cash In Hand">("SP Spices");

  // Core lists states
  const [pbEntries, setPbEntries] = useState<PassbookEntry[]>([]);
  const [cashEntries, setCashEntries] = useState<CashEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Search & Filtering
  const [search, setSearch] = useState("");
  const [filterType, setFilterType] = useState<"All" | "Credit" | "Debit">("All");

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 30;

  // Add Manual Entry Popups
  const [showAddPbForm, setShowAddPbForm] = useState(false);
  const [showAddCashForm, setShowAddCashForm] = useState(false);

  // Bank Form fields
  const [pbDate, setPbDate] = useState(new Date().toISOString().split("T")[0]);
  const [pbDetails, setPbDetails] = useState("");
  const [pbAmount, setPbAmount] = useState<number | "">("");
  const [pbTxnType, setPbTxnType] = useState<"Credit" | "Debit">("Credit");
  const [pbChequeNum, setPbChequeNum] = useState("");
  const [pbChequeStatus, setPbChequeStatus] = useState<"Pending" | "Cleared" | "">("");

  // Cash Form fields
  const [cashDate, setCashDate] = useState(new Date().toISOString().split("T")[0]);
  const [cashDetails, setCashDetails] = useState("");
  const [cashAmount, setCashAmount] = useState<number | "">("");
  const [cashTxnType, setCashTxnType] = useState<"Credit" | "Debit">("Credit");

  // Reconcile/Match Modal state
  const [matchingEntry, setMatchingEntry] = useState<PassbookEntry | null>(null);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [selectedCustName, setSelectedCustName] = useState("");
  const [custTxns, setCustTxns] = useState<CustomerTxn[]>([]);
  const [selectedTxnId, setSelectedTxnId] = useState<number | "">("");
  const [matchLoading, setMatchLoading] = useState(false);

  // Inline edit states
  const [editPbId, setEditPbId] = useState<number | null>(null);
  const [editPbDate, setEditPbDate] = useState("");
  const [editPbDetails, setEditPbDetails] = useState("");
  const [editPbAmount, setEditPbAmount] = useState<number>(0);
  const [editPbTxnType, setEditPbTxnType] = useState<"Credit" | "Debit">("Credit");
  const [editPbChequeNum, setEditPbChequeNum] = useState("");
  const [editPbChequeStatus, setEditPbChequeStatus] = useState<"Pending" | "Cleared" | "">("");

  const [editCashId, setEditCashId] = useState<number | null>(null);
  const [editCashDate, setEditCashDate] = useState("");
  const [editCashDetails, setEditCashDetails] = useState("");
  const [editCashAmount, setEditCashAmount] = useState<number>(0);
  const [editCashTxnType, setEditCashTxnType] = useState<"Credit" | "Debit">("Credit");

  // Fetch Bank Passbook entries
  const fetchPassbook = async (firm: string) => {
    try {
      setLoading(true);
      setError(null);
      const res = await fetch(`/api/passbook?firm=${encodeURIComponent(firm)}`);
      const json = await res.json();
      if (json.success) {
        setPbEntries(json.data);
      } else {
        setError(json.error || "Failed to load bank entries.");
      }
    } catch (err: any) {
      setError(err.message || "Failed to connect to server.");
    } finally {
      setLoading(false);
    }
  };

  // Fetch Cash In Hand entries
  const fetchCash = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await fetch("/api/cash-in-hand");
      const json = await res.json();
      if (json.success) {
        setCashEntries(json.data);
      } else {
        setError(json.error || "Failed to load cash entries.");
      }
    } catch (err: any) {
      setError(err.message || "Failed to connect to server.");
    } finally {
      setLoading(false);
    }
  };

  // Fetch customer list for reconciler
  const fetchCustomersForReconciler = async () => {
    try {
      const res = await fetch("/api/customers");
      const json = await res.json();
      if (json.success) {
        setCustomers(json.data);
      }
    } catch (err) {
      console.error("Error loading customer directory:", err);
    }
  };

  // Fetch customer transactions when customer is selected
  const fetchCustomerTransactions = async (name: string) => {
    try {
      const res = await fetch(`/api/customer-transactions?search=${encodeURIComponent(name)}`);
      const json = await res.json();
      if (json.success) {
        // Filter out fully paid transactions
        const unpaid = json.data.filter((t: CustomerTxn) => t.payment_status !== "Paid" && t.customer_name === name);
        setCustTxns(unpaid);
      }
    } catch (err) {
      console.error("Error loading customer transactions:", err);
    }
  };

  useEffect(() => {
    setCurrentPage(1);
    if (activeTab === "Cash In Hand") {
      fetchCash();
    } else {
      fetchPassbook(activeTab);
    }
  }, [activeTab]);

  // Dynamic calculations based on ledger lists
  const getBankBookStats = () => {
    if (activeTab === "Cash In Hand") return null;
    
    // 1. Cleared balance is the running balance of the latest chronological cleared transaction
    // Our pbEntries list is reverse chronological (newest-first). Let's find the first one which is NOT pending.
    const latestCleared = pbEntries.find(e => !e.balance_is_pending);
    const clearedBalance = latestCleared ? latestCleared.balance : 0;

    // 2. Pending cheques sum
    const pendingSum = pbEntries
      .filter(e => e.cheque_status === "Pending")
      .reduce((sum, e) => sum + e.signed_amount, 0);

    // 3. Book Balance (Cleared + Pending)
    const bookBalance = clearedBalance + pendingSum;

    return { clearedBalance, pendingSum, bookBalance };
  };

  const getCashBookStats = () => {
    if (activeTab !== "Cash In Hand") return null;
    const latest = cashEntries[0]; // newest-first
    return { balance: latest ? latest.balance : 0 };
  };

  // Add manual entry handlers
  const handleAddPbEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly || activeTab === "Cash In Hand") return;
    if (!pbDetails || !pbAmount || Number(pbAmount) <= 0) {
      return alert("Details and positive Amount are required.");
    }

    try {
      const payload = {
        firm: activeTab,
        entry_date: pbDate,
        details: pbDetails,
        amount: Number(pbAmount),
        txn_type: pbTxnType,
        cheque_number: pbChequeNum || null,
        cheque_status: pbChequeStatus || null,
      };

      const res = await fetch("/api/passbook", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const json = await res.json();
      if (json.success) {
        setShowAddPbForm(false);
        setPbDetails("");
        setPbAmount("");
        setPbChequeNum("");
        setPbChequeStatus("");
        fetchPassbook(activeTab);
      } else {
        alert(json.error || "Failed to record transaction.");
      }
    } catch (err: any) {
      alert(err.message || "Network error logging transaction.");
    }
  };

  const handleAddCashEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly || activeTab !== "Cash In Hand") return;
    if (!cashDetails || !cashAmount || Number(cashAmount) <= 0) {
      return alert("Details and positive Amount are required.");
    }

    try {
      const payload = {
        entry_date: cashDate,
        details: cashDetails,
        amount: Number(cashAmount),
        txn_type: cashTxnType,
      };

      const res = await fetch("/api/cash-in-hand", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const json = await res.json();
      if (json.success) {
        setShowAddCashForm(false);
        setCashDetails("");
        setCashAmount("");
        fetchCash();
      } else {
        alert(json.error || "Failed to record cash entry.");
      }
    } catch (err: any) {
      alert(err.message || "Network error logging cash entry.");
    }
  };

  // Cheque Cleared Actions
  const handleClearCheque = async (entry: PassbookEntry) => {
    if (isReadOnly) return;
    try {
      const res = await fetch("/api/passbook", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entry_id: entry.entry_id,
          cheque_status: "Cleared",
        }),
      });
      const json = await res.json();
      if (json.success) {
        fetchPassbook(activeTab);
      } else {
        alert(json.error || "Failed to clear cheque.");
      }
    } catch (err: any) {
      alert(err.message || "Network error clearing cheque.");
    }
  };

  // Reconcile Allocation Matching Handlers
  const handleOpenReconciler = async (entry: PassbookEntry) => {
    if (isReadOnly) return;
    setMatchingEntry(entry);
    setSelectedCustName("");
    setCustTxns([]);
    setSelectedTxnId("");
    await fetchCustomersForReconciler();
  };

  const handleCustomerSelect = async (e: React.ChangeEvent<HTMLSelectElement>) => {
    const name = e.target.value;
    setSelectedCustName(name);
    setSelectedTxnId("");
    if (name) {
      await fetchCustomerTransactions(name);
    } else {
      setCustTxns([]);
    }
  };

  const handleSaveAllocation = async () => {
    if (!matchingEntry || !selectedCustName) {
      return alert("Customer selection is required.");
    }

    try {
      setMatchLoading(true);
      const payload = {
        entry_id: matchingEntry.entry_id,
        customer_name: selectedCustName,
        target_txn_id: selectedTxnId || undefined,
      };

      const res = await fetch("/api/passbook/allocate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const json = await res.json();
      if (json.success) {
        setMatchingEntry(null);
        fetchPassbook(activeTab);
        alert(json.message || "Reconciliation allocated successfully.");
      } else {
        alert(json.error || "Failed to allocate entry.");
      }
    } catch (err: any) {
      alert(err.message || "Network error during allocation.");
    } finally {
      setMatchLoading(false);
    }
  };

  // Unlink matches
  const handleUnlinkAllocation = async (entry: PassbookEntry) => {
    if (isReadOnly) return;
    if (!confirm(`Are you sure you want to unlink matching for '${entry.details}'? This will delete the synced customer payment.`)) {
      return;
    }

    try {
      const res = await fetch("/api/passbook/unlink", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entry_id: entry.entry_id }),
      });
      const json = await res.json();
      if (json.success) {
        fetchPassbook(activeTab);
      } else {
        alert(json.error || "Failed to unlink matching.");
      }
    } catch (err: any) {
      alert(err.message || "Network error unlinking.");
    }
  };

  // Inline Edits: Bank Passbook
  const startPbEdit = (entry: PassbookEntry) => {
    if (isReadOnly) return;
    setEditPbId(entry.entry_id);
    setEditPbDate(entry.entry_date);
    setEditPbDetails(entry.details);
    setEditPbAmount(entry.amount);
    setEditPbTxnType(entry.txn_type);
    setEditPbChequeNum(entry.cheque_number || "");
    setEditPbChequeStatus(entry.cheque_status || "");
  };

  const cancelPbEdit = () => {
    setEditPbId(null);
  };

  const savePbEdit = async (entry_id: number) => {
    if (isReadOnly) return;
    if (!editPbDetails || editPbAmount <= 0) {
      return alert("Details and positive Amount are required.");
    }

    try {
      const payload = {
        entry_id,
        entry_date: editPbDate,
        details: editPbDetails,
        amount: Number(editPbAmount),
        txn_type: editPbTxnType,
        cheque_number: editPbChequeNum || null,
        cheque_status: editPbChequeStatus || null,
      };

      const res = await fetch("/api/passbook", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const json = await res.json();
      if (json.success) {
        setEditPbId(null);
        fetchPassbook(activeTab);
      } else {
        alert(json.error || "Failed to update bank entry.");
      }
    } catch (err: any) {
      alert(err.message || "Network error updating entry.");
    }
  };

  const deletePbEntry = async (entry_id: number) => {
    if (isReadOnly) return;
    if (!confirm("Are you sure you want to delete this manual passbook entry?")) return;

    try {
      const res = await fetch(`/api/passbook?entry_id=${entry_id}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (json.success) {
        fetchPassbook(activeTab);
      } else {
        alert(json.error || "Failed to delete entry.");
      }
    } catch (err: any) {
      alert(err.message || "Network error deleting entry.");
    }
  };

  // Inline Edits: Cash In Hand
  const startCashEdit = (entry: CashEntry) => {
    if (isReadOnly) return;
    setEditCashId(entry.entry_id);
    setEditCashDate(entry.entry_date);
    setEditCashDetails(entry.details);
    setEditCashAmount(entry.amount);
    setEditCashTxnType(entry.txn_type);
  };

  const cancelCashEdit = () => {
    setEditCashId(null);
  };

  const saveCashEdit = async (entry_id: number) => {
    if (isReadOnly) return;
    if (!editCashDetails || editCashAmount <= 0) {
      return alert("Details and positive Amount are required.");
    }

    try {
      const payload = {
        entry_id,
        entry_date: editCashDate,
        details: editCashDetails,
        amount: Number(editCashAmount),
        txn_type: editCashTxnType,
      };

      const res = await fetch("/api/cash-in-hand", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const json = await res.json();
      if (json.success) {
        setEditCashId(null);
        fetchCash();
      } else {
        alert(json.error || "Failed to update cash entry.");
      }
    } catch (err: any) {
      alert(err.message || "Network error updating cash entry.");
    }
  };

  const deleteCashEntry = async (entry_id: number) => {
    if (isReadOnly) return;
    if (!confirm("Are you sure you want to delete this manual cash book entry?")) return;

    try {
      const res = await fetch(`/api/cash-in-hand?entry_id=${entry_id}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (json.success) {
        fetchCash();
      } else {
        alert(json.error || "Failed to delete cash entry.");
      }
    } catch (err: any) {
      alert(err.message || "Network error deleting cash entry.");
    }
  };

  // Formatting helpers
  const fmtINR = (val: number) => {
    const formatted = new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 2,
    }).format(Math.abs(val));
    return val < 0 ? `-${formatted}` : formatted;
  };

  const fmtDate = (dateStr: string) => {
    if (!dateStr) return "";
    const date = new Date(dateStr);
    return date.toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  };

  // Dynamic filter lists
  const filteredPbEntries = pbEntries.filter(entry => {
    const matchesSearch = entry.details.toLowerCase().includes(search.toLowerCase()) || 
                          (entry.cheque_number && entry.cheque_number.includes(search));
    const matchesType = filterType === "All" || entry.txn_type === filterType;
    return matchesSearch && matchesType;
  });

  const filteredCashEntries = cashEntries.filter(entry => {
    const matchesSearch = entry.details.toLowerCase().includes(search.toLowerCase());
    const matchesType = filterType === "All" || entry.txn_type === filterType;
    return matchesSearch && matchesType;
  });

  // Pagination helpers
  const paginatedPb = filteredPbEntries.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);
  const paginatedCash = filteredCashEntries.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);
  const totalPages = Math.ceil(
    (activeTab === "Cash In Hand" ? filteredCashEntries.length : filteredPbEntries.length) / itemsPerPage
  ) || 1;

  const stats = getBankBookStats();
  const cashStats = getCashBookStats();

  const getSourceBadgeClass = (source: string) => {
    switch (source) {
      case "Manual":
        return "bg-zinc-950/40 text-zinc-400 border border-zinc-900/60";
      case "VendorRTGS":
        return "bg-blue-950/40 text-blue-400 border border-blue-900/60";
      case "CustomerAllocation":
        return "bg-emerald-950/40 text-emerald-400 border border-emerald-900/60";
      default:
        return "bg-amber-950/40 text-amber-400 border border-amber-900/60";
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Header controls & Tabs selection */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[#2a2820] pb-6">
        <div className="flex flex-col gap-1">
          <h1 className="font-serif text-3xl font-bold tracking-tight text-[#e0d8c8]">
            Passbook & Cash Book
          </h1>
          <p className="text-xs text-[#8a8070] font-medium tracking-wide uppercase">
            Double-entry running bank books and cash reconciler
          </p>
        </div>

        {/* Tab triggers */}
        <div className="flex bg-[#13120e] p-1 border border-[#2a2820] rounded-xl self-start md:self-auto">
          {(["SP Spices", "Mukund Traders", "Cash In Hand"] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`px-4 py-2 text-xs font-bold uppercase tracking-wider rounded-lg transition-all cursor-pointer ${
                activeTab === tab
                  ? "bg-[#e8c97e]/15 text-[#e8c97e] border border-[#e8c97e]/20"
                  : "text-[#8a8070] hover:text-[#e0d8c8]"
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      {/* Stats Dashboard */}
      {activeTab !== "Cash In Hand" && stats && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-[#181610] border border-[#2a2820] rounded-xl p-5 flex flex-col gap-1">
            <span className="text-[10px] font-bold text-[#8a8070] uppercase tracking-wider">Cleared Book Balance</span>
            <span className="text-2xl font-bold text-[#8dd87a]">{fmtINR(stats.clearedBalance)}</span>
          </div>
          <div className="bg-[#181610] border border-[#2a2820] rounded-xl p-5 flex flex-col gap-1">
            <span className="text-[10px] font-bold text-[#8a8070] uppercase tracking-wider">Pending Cheques</span>
            <span className={`text-2xl font-bold ${stats.pendingSum < 0 ? "text-[#ff5555]" : "text-[#8a8070]"}`}>
              {fmtINR(stats.pendingSum)}
            </span>
          </div>
          <div className="bg-[#181610] border border-[#2a2820] rounded-xl p-5 flex flex-col gap-1 relative overflow-hidden group">
            <div className="absolute inset-0 bg-[#e8c97e]/5 opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
            <span className="text-[10px] font-bold text-[#8a8070] uppercase tracking-wider relative z-10">Total Book Balance</span>
            <span className="text-2xl font-bold gold-gradient-text relative z-10">{fmtINR(stats.bookBalance)}</span>
          </div>
        </div>
      )}

      {activeTab === "Cash In Hand" && cashStats && (
        <div className="grid grid-cols-1 gap-4">
          <div className="bg-[#181610] border border-[#2a2820] rounded-xl p-5 flex flex-col gap-1">
            <span className="text-[10px] font-bold text-[#8a8070] uppercase tracking-wider">Total Cash In Hand Balance</span>
            <span className="text-2xl font-bold text-[#8dd87a]">{fmtINR(cashStats.balance)}</span>
          </div>
        </div>
      )}

      {/* Main Area controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mt-2">
        <div className="flex flex-col sm:flex-row gap-3 flex-1 max-w-xl">
          <input
            type="text"
            placeholder="🔍 Search entries by particulars/cheque..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="premium-input flex-1 focus:outline-none"
          />

          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value as any)}
            className="premium-input focus:outline-none"
          >
            <option value="All">All Types</option>
            <option value="Credit">Credit (Deposits)</option>
            <option value="Debit">Debit (Withdrawals)</option>
          </select>
        </div>

        {!isReadOnly && (
          <button
            onClick={() => {
              if (activeTab === "Cash In Hand") {
                setShowAddCashForm(!showAddCashForm);
              } else {
                setShowAddPbForm(!showAddPbForm);
              }
            }}
            className="h-10 px-5 rounded-lg gold-gradient-bg hover:brightness-105 text-xs font-semibold uppercase tracking-wider text-[#0f0e0c] transition-all flex items-center justify-center cursor-pointer gap-1.5 shrink-0"
          >
            ＋ Add Manual Entry
          </button>
        )}
      </div>

      {/* Forms overlays */}
      {showAddPbForm && activeTab !== "Cash In Hand" && !isReadOnly && (
        <div className="glass-panel border border-[#e8c97e]/20 rounded-xl p-5 animate-[fadeIn_0.2s_ease_out]">
          <h3 className="font-serif text-sm font-bold text-[#e8c97e] mb-4 uppercase tracking-wider">
            Record Bank Book Entry — {activeTab}
          </h3>
          <form onSubmit={handleAddPbEntry} className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-3 items-end">
            <div className="flex flex-col gap-1">
              <label className="text-[10px] text-[#8a8070] font-bold uppercase tracking-wider">Transaction Date</label>
              <input
                type="date"
                required
                value={pbDate}
                onChange={(e) => setPbDate(e.target.value)}
                className="premium-input focus:outline-none w-full"
              />
            </div>
            <div className="flex flex-col gap-1 sm:col-span-2">
              <label className="text-[10px] text-[#8a8070] font-bold uppercase tracking-wider">Particulars/Details</label>
              <input
                type="text"
                required
                placeholder="e.g. Self Cash Deposit"
                value={pbDetails}
                onChange={(e) => setPbDetails(e.target.value)}
                className="premium-input focus:outline-none w-full"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-[10px] text-[#8a8070] font-bold uppercase tracking-wider">Amount (INR)</label>
              <input
                type="number"
                step="0.01"
                required
                min="0.01"
                placeholder="Amount"
                value={pbAmount}
                onChange={(e) => setPbAmount(e.target.value === "" ? "" : Number(e.target.value))}
                className="premium-input focus:outline-none w-full"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-[10px] text-[#8a8070] font-bold uppercase tracking-wider">Txn Type</label>
              <select
                value={pbTxnType}
                onChange={(e) => setPbTxnType(e.target.value as any)}
                className="premium-input focus:outline-none w-full"
              >
                <option value="Credit">Credit (Deposit)</option>
                <option value="Debit">Debit (Withdrawal)</option>
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-[10px] text-[#8a8070] font-bold uppercase tracking-wider">Cheque # (Optional)</label>
              <input
                type="text"
                placeholder="e.g. 562140"
                value={pbChequeNum}
                onChange={(e) => setPbChequeNum(e.target.value)}
                className="premium-input focus:outline-none w-full"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-[10px] text-[#8a8070] font-bold uppercase tracking-wider">Cheque Status</label>
              <select
                value={pbChequeStatus}
                onChange={(e) => setPbChequeStatus(e.target.value as any)}
                className="premium-input focus:outline-none w-full"
              >
                <option value="">No Cheque</option>
                <option value="Pending">Pending</option>
                <option value="Cleared">Cleared</option>
              </select>
            </div>

            <div className="sm:col-span-3 lg:col-span-2 flex gap-2">
              <button
                type="submit"
                className="px-5 h-10 rounded-lg gold-gradient-bg text-[#0f0e0c] text-xs font-bold uppercase tracking-wider hover:brightness-105 active:scale-[0.98] transition-all cursor-pointer flex-1"
              >
                Save Entry
              </button>
              <button
                type="button"
                onClick={() => setShowAddPbForm(false)}
                className="px-4 h-10 rounded-lg border border-[#2a2820] hover:bg-[#181610] text-[#8a8070] text-xs font-bold uppercase tracking-wider transition-all cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {showAddCashForm && activeTab === "Cash In Hand" && !isReadOnly && (
        <div className="glass-panel border border-[#e8c97e]/20 rounded-xl p-5 animate-[fadeIn_0.2s_ease_out]">
          <h3 className="font-serif text-sm font-bold text-[#e8c97e] mb-4 uppercase tracking-wider">
            Record Cash In Hand Entry
          </h3>
          <form onSubmit={handleAddCashEntry} className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
            <div className="flex flex-col gap-1">
              <label className="text-[10px] text-[#8a8070] font-bold uppercase tracking-wider">Date</label>
              <input
                type="date"
                required
                value={cashDate}
                onChange={(e) => setCashDate(e.target.value)}
                className="premium-input focus:outline-none w-full"
              />
            </div>
            <div className="flex flex-col gap-1 sm:col-span-2">
              <label className="text-[10px] text-[#8a8070] font-bold uppercase tracking-wider">Particulars/Details</label>
              <input
                type="text"
                required
                placeholder="e.g. Sales Cash Received"
                value={cashDetails}
                onChange={(e) => setCashDetails(e.target.value)}
                className="premium-input focus:outline-none w-full"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-[10px] text-[#8a8070] font-bold uppercase tracking-wider">Amount (INR)</label>
              <input
                type="number"
                step="0.01"
                required
                min="0.01"
                placeholder="Amount"
                value={cashAmount}
                onChange={(e) => setCashAmount(e.target.value === "" ? "" : Number(e.target.value))}
                className="premium-input focus:outline-none w-full"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-[10px] text-[#8a8070] font-bold uppercase tracking-wider">Txn Type</label>
              <select
                value={cashTxnType}
                onChange={(e) => setCashTxnType(e.target.value as any)}
                className="premium-input focus:outline-none w-full"
              >
                <option value="Credit">Credit (Receipt)</option>
                <option value="Debit">Debit (Payment/Deposit)</option>
              </select>
            </div>

            <div className="sm:col-span-2 flex gap-2">
              <button
                type="submit"
                className="px-5 h-10 rounded-lg gold-gradient-bg text-[#0f0e0c] text-xs font-bold uppercase tracking-wider hover:brightness-105 active:scale-[0.98] transition-all cursor-pointer flex-1"
              >
                Save Cash Entry
              </button>
              <button
                type="button"
                onClick={() => setShowAddCashForm(false)}
                className="px-4 h-10 rounded-lg border border-[#2a2820] hover:bg-[#181610] text-[#8a8070] text-xs font-bold uppercase tracking-wider transition-all cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Main running ledger table */}
      <div className="bg-[#181610] border border-[#2a2820] rounded-2xl overflow-hidden shadow-2xl relative">
        {loading ? (
          <div className="flex flex-col items-center justify-center py-20">
            <div className="w-8 h-8 border-2 border-[#e8c97e] border-t-transparent rounded-full animate-spin mb-3" />
            <p className="text-xs text-[#8a8070] font-medium tracking-widest uppercase animate-pulse">
              Computing Running Ledger...
            </p>
          </div>
        ) : error ? (
          <div className="alert-warning-pill rounded-xl m-6 p-6 border text-center">{error}</div>
        ) : (activeTab !== "Cash In Hand" ? paginatedPb.length === 0 : paginatedCash.length === 0) ? (
          <div className="p-16 text-center text-[#8a8070]">
            <span className="text-4xl block mb-3">📒</span>
            <p className="font-serif text-lg text-[#e8c97e] mb-1">No transaction records found</p>
            <p className="text-xs">Search for another term, adjust the type filter, or log a manual entry.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse premium-table">
              <thead>
                <tr className="bg-[#13120e] text-[#8a8070]">
                  <th className="w-12 text-center">S.No</th>
                  <th className="w-28">Date</th>
                  <th>Particulars/Details</th>
                  <th className="w-24 text-center">Source</th>
                  <th className="w-28 text-right">Debit (Dr)</th>
                  <th className="w-28 text-right">Credit (Cr)</th>
                  <th className="w-32 text-right">Running Balance</th>
                  {!isReadOnly && <th className="w-36 text-center">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {activeTab !== "Cash In Hand" ? (
                  // Bank Book Rendering
                  paginatedPb.map((entry) => {
                    const isEditing = editPbId === entry.entry_id;
                    const isDebit = entry.txn_type === "Debit";
                    const isCredit = entry.txn_type === "Credit";
                    const isSuspense = entry.source_type === "Manual" && isCredit && entry.details.toLowerCase().includes("suspense");
                    const isAllocated = entry.source_type === "CustomerAllocation";

                    return (
                      <tr
                        key={entry.entry_id}
                        className={`hover:bg-[#1f1d16]/30 transition-all ${
                          entry.balance_is_pending ? "bg-[#ff5555]/[0.02]" : ""
                        }`}
                      >
                        <td className="text-center text-[#5a5448] font-bold text-xs">{entry.s_no}</td>
                        <td>
                          {isEditing ? (
                            <input
                              type="date"
                              value={editPbDate}
                              onChange={(e) => setEditPbDate(e.target.value)}
                              className="premium-input py-1 text-xs w-full"
                            />
                          ) : (
                            fmtDate(entry.entry_date)
                          )}
                        </td>
                        <td>
                          {isEditing ? (
                            <input
                              type="text"
                              value={editPbDetails}
                              onChange={(e) => setEditPbDetails(e.target.value)}
                              className="premium-input py-1 text-xs w-full"
                            />
                          ) : (
                            <div className="flex flex-col">
                              <span className="font-medium text-[#e0d8c8]">{entry.details}</span>
                              {entry.cheque_number && (
                                <span className="text-[10px] text-[#8a8070] mt-0.5">
                                  Cheque #{entry.cheque_number}
                                  {entry.cheque_status && (
                                    <span
                                      className={`ml-2 px-1.5 py-0.5 rounded text-[8px] font-bold uppercase tracking-wider ${
                                        entry.cheque_status === "Cleared"
                                          ? "bg-emerald-950/40 text-emerald-400 border border-emerald-900/60"
                                          : "bg-red-950/40 text-red-400 border border-red-900/60"
                                      }`}
                                    >
                                      {entry.cheque_status}
                                    </span>
                                  )}
                                </span>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="text-center">
                          <span
                            className={`text-[9px] px-2 py-0.5 rounded font-bold uppercase tracking-wider ${getSourceBadgeClass(
                              entry.source_type
                            )}`}
                          >
                            {entry.source_type === "Manual" ? "Manual" : 
                             entry.source_type === "VendorRTGS" ? "RTGS" : 
                             entry.source_type === "CustomerAllocation" ? "Allocated" : entry.source_type}
                          </span>
                        </td>
                        <td className="text-right text-[#ff5555] font-semibold">
                          {isEditing ? (
                            editPbTxnType === "Debit" && (
                              <input
                                type="number"
                                step="0.01"
                                value={editPbAmount}
                                onChange={(e) => setEditPbAmount(Number(e.target.value))}
                                className="premium-input py-1 text-xs text-right w-24"
                              />
                            )
                          ) : (
                            isDebit ? fmtINR(entry.amount) : "—"
                          )}
                        </td>
                        <td className="text-right text-[#8dd87a] font-semibold">
                          {isEditing ? (
                            editPbTxnType === "Credit" && (
                              <input
                                type="number"
                                step="0.01"
                                value={editPbAmount}
                                onChange={(e) => setEditPbAmount(Number(e.target.value))}
                                className="premium-input py-1 text-xs text-right w-24"
                              />
                            )
                          ) : (
                            isCredit ? fmtINR(entry.amount) : "—"
                          )}
                        </td>
                        <td className={`text-right font-bold ${entry.balance_is_pending ? "text-[#ff9090] italic" : "text-[#e8c97e]"}`}>
                          {fmtINR(entry.balance)}
                          {entry.balance_is_pending && <span className="text-[9px] block text-[#ff5555] font-normal not-italic">Pending</span>}
                        </td>

                        {/* Inline Actions */}
                        {!isReadOnly && (
                          <td className="text-center">
                            {isEditing ? (
                              <div className="flex gap-1 justify-center">
                                <button
                                  onClick={() => savePbEdit(entry.entry_id)}
                                  className="px-2 py-1 bg-emerald-950/40 border border-emerald-900/60 text-emerald-400 hover:bg-emerald-900/40 text-[10px] font-bold uppercase rounded cursor-pointer"
                                >
                                  Save
                                </button>
                                <button
                                  onClick={cancelPbEdit}
                                  className="px-2 py-1 bg-zinc-950/40 border border-zinc-900/60 text-zinc-400 hover:bg-zinc-900/40 text-[10px] font-bold uppercase rounded cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <div className="flex items-center justify-center gap-1.5">
                                {/* Clear Cheque Action */}
                                {entry.cheque_status === "Pending" && (
                                  <button
                                    onClick={() => handleClearCheque(entry)}
                                    className="px-2 py-1 bg-[#e8c97e]/10 border border-[#e8c97e]/20 text-[#e8c97e] hover:bg-[#e8c97e]/20 text-[9px] font-bold uppercase rounded cursor-pointer"
                                    title="Mark Cheque Cleared"
                                  >
                                    Clear
                                  </button>
                                )}

                                {/* Match Reconciler Action */}
                                {isCredit && (isSuspense || entry.source_type === "Manual") && (
                                  <button
                                    onClick={() => handleOpenReconciler(entry)}
                                    className="px-2 py-1 bg-emerald-950/40 border border-emerald-900/60 text-emerald-400 hover:bg-emerald-900/40 text-[9px] font-bold uppercase rounded cursor-pointer"
                                    title="Match suspense credit to unpaid customer bills"
                                  >
                                    Match
                                  </button>
                                )}

                                {/* Unlink Action */}
                                {isAllocated && (
                                  <button
                                    onClick={() => handleUnlinkAllocation(entry)}
                                    className="px-2 py-1 bg-red-950/40 border border-red-900/60 text-red-400 hover:bg-red-900/40 text-[9px] font-bold uppercase rounded cursor-pointer"
                                    title="Unlink Customer Matching"
                                  >
                                    Unlink
                                  </button>
                                )}

                                {/* Manual Edits */}
                                {entry.source_type === "Manual" && (
                                  <>
                                    <button
                                      onClick={() => startPbEdit(entry)}
                                      className="p-1 hover:bg-[#2a2820] rounded text-xs"
                                      title="Edit details"
                                    >
                                      ✏️
                                    </button>
                                    <button
                                      onClick={() => deletePbEntry(entry.entry_id)}
                                      className="p-1 hover:bg-red-950/40 rounded text-xs"
                                      title="Delete transaction"
                                    >
                                      🗑️
                                    </button>
                                  </>
                                )}
                              </div>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })
                ) : (
                  // Cash Book Rendering
                  paginatedCash.map((entry) => {
                    const isEditing = editCashId === entry.entry_id;
                    const isDebit = entry.txn_type === "Debit";
                    const isCredit = entry.txn_type === "Credit";

                    return (
                      <tr key={entry.entry_id} className="hover:bg-[#1f1d16]/30 transition-all">
                        <td className="text-center text-[#5a5448] font-bold text-xs">{entry.s_no}</td>
                        <td>
                          {isEditing ? (
                            <input
                              type="date"
                              value={editCashDate}
                              onChange={(e) => setEditCashDate(e.target.value)}
                              className="premium-input py-1 text-xs w-full"
                            />
                          ) : (
                            fmtDate(entry.entry_date)
                          )}
                        </td>
                        <td>
                          {isEditing ? (
                            <input
                              type="text"
                              value={editCashDetails}
                              onChange={(e) => setEditCashDetails(e.target.value)}
                              className="premium-input py-1 text-xs w-full"
                            />
                          ) : (
                            <span className="font-medium text-[#e0d8c8]">{entry.details}</span>
                          )}
                        </td>
                        <td className="text-center">
                          <span
                            className={`text-[9px] px-2 py-0.5 rounded font-bold uppercase tracking-wider ${getSourceBadgeClass(
                              entry.source_type
                            )}`}
                          >
                            {entry.source_type}
                          </span>
                        </td>
                        <td className="text-right text-[#ff5555] font-semibold">
                          {isEditing ? (
                            editCashTxnType === "Debit" && (
                              <input
                                type="number"
                                step="0.01"
                                value={editCashAmount}
                                onChange={(e) => setEditCashAmount(Number(e.target.value))}
                                className="premium-input py-1 text-xs text-right w-24"
                              />
                            )
                          ) : (
                            isDebit ? fmtINR(entry.amount) : "—"
                          )}
                        </td>
                        <td className="text-right text-[#8dd87a] font-semibold">
                          {isEditing ? (
                            editCashTxnType === "Credit" && (
                              <input
                                type="number"
                                step="0.01"
                                value={editCashAmount}
                                onChange={(e) => setEditCashAmount(Number(e.target.value))}
                                className="premium-input py-1 text-xs text-right w-24"
                              />
                            )
                          ) : (
                            isCredit ? fmtINR(entry.amount) : "—"
                          )}
                        </td>
                        <td className="text-right font-bold text-[#e8c97e]">{fmtINR(entry.balance)}</td>

                        {/* Cash book actions */}
                        {!isReadOnly && (
                          <td className="text-center">
                            {isEditing ? (
                              <div className="flex gap-1 justify-center">
                                <button
                                  onClick={() => saveCashEdit(entry.entry_id)}
                                  className="px-2 py-1 bg-emerald-950/40 border border-emerald-900/60 text-emerald-400 hover:bg-emerald-900/40 text-[10px] font-bold uppercase rounded cursor-pointer"
                                >
                                  Save
                                </button>
                                <button
                                  onClick={cancelCashEdit}
                                  className="px-2 py-1 bg-zinc-950/40 border border-zinc-900/60 text-zinc-400 hover:bg-zinc-900/40 text-[10px] font-bold uppercase rounded cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              entry.source_type === "Manual" && (
                                <div className="flex items-center justify-center gap-1.5">
                                  <button
                                    onClick={() => startCashEdit(entry)}
                                    className="p-1 hover:bg-[#2a2820] rounded text-xs"
                                    title="Edit details"
                                  >
                                    ✏️
                                  </button>
                                  <button
                                    onClick={() => deleteCashEntry(entry.entry_id)}
                                    className="p-1 hover:bg-red-950/40 rounded text-xs"
                                    title="Delete transaction"
                                  >
                                    🗑️
                                  </button>
                                </div>
                              )
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination controls */}
        {!loading && totalPages > 1 && (
          <div className="bg-[#13120e] px-6 py-4 border-t border-[#2a2820] flex items-center justify-between">
            <span className="text-xs text-[#8a8070] font-medium uppercase tracking-wide">
              Page {currentPage} of {totalPages}
            </span>
            <div className="flex gap-2">
              <button
                disabled={currentPage === 1}
                onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
                className="px-4 py-2 text-xs font-semibold uppercase tracking-wider text-[#8a8070] bg-[#181610] border border-[#2a2820] rounded-lg hover:text-[#e0d8c8] disabled:opacity-40 transition-all cursor-pointer"
              >
                Previous
              </button>
              <button
                disabled={currentPage === totalPages}
                onClick={() => setCurrentPage(prev => Math.min(prev + 1, totalPages))}
                className="px-4 py-2 text-xs font-semibold uppercase tracking-wider text-[#8a8070] bg-[#181610] border border-[#2a2820] rounded-lg hover:text-[#e0d8c8] disabled:opacity-40 transition-all cursor-pointer"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ────────────────────────────────────────────────────────
          CUSTOMER ALLOCATION RECONCILER MODAL
         ──────────────────────────────────────────────────────── */}
      {matchingEntry && !isReadOnly && (
        <div className="fixed inset-0 z-50 bg-[#0f0e0c]/80 backdrop-blur-sm flex items-center justify-center p-4 animate-[fadeIn_0.15s_ease_out]">
          <div className="glass-panel border border-[#e8c97e]/25 rounded-2xl w-full max-w-2xl overflow-hidden shadow-2xl relative flex flex-col max-h-[85vh]">
            {/* Modal Header */}
            <div className="bg-[#13120e] px-6 py-4 border-b border-[#2a2820] flex items-center justify-between">
              <h3 className="font-serif text-lg font-bold text-[#e8c97e] uppercase tracking-wide">
                🔗 Customer Payment Allocation
              </h3>
              <button
                onClick={() => setMatchingEntry(null)}
                className="text-[#8a8070] hover:text-[#e0d8c8] text-sm font-semibold p-1"
              >
                ✕
              </button>
            </div>

            {/* Modal Content */}
            <div className="p-6 flex-1 overflow-y-auto flex flex-col gap-5">
              {/* Suspense Details */}
              <div className="bg-[#181610] border border-[#2a2820] rounded-xl p-4 flex flex-col gap-1.5">
                <span className="text-[9px] font-bold text-[#8a8070] uppercase tracking-wider">Unmatched Suspense Deposit</span>
                <div className="flex justify-between items-center">
                  <div className="flex flex-col">
                    <span className="font-medium text-sm text-[#e0d8c8]">{matchingEntry.details}</span>
                    <span className="text-[10px] text-[#8a8070] mt-0.5">{fmtDate(matchingEntry.entry_date)}</span>
                  </div>
                  <span className="text-lg font-bold text-[#8dd87a]">{fmtINR(matchingEntry.amount)}</span>
                </div>
              </div>

              {/* Selector form */}
              <div className="flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-[10px] text-[#8a8070] font-bold uppercase tracking-wider">Select Customer</label>
                  <select
                    value={selectedCustName}
                    onChange={handleCustomerSelect}
                    className="premium-input w-full focus:outline-none"
                  >
                    <option value="">-- Choose Customer --</option>
                    {customers.map((c) => (
                      <option key={c.customer_name} value={c.customer_name}>
                        {c.customer_name} (Oustanding: {fmtINR(c.balance)})
                      </option>
                    ))}
                  </select>
                </div>

                {selectedCustName && (
                  <div className="flex flex-col gap-2 animate-[fadeIn_0.2s_ease_out]">
                    <label className="text-[10px] text-[#8a8070] font-bold uppercase tracking-wider">
                      Match target invoice bill
                    </label>

                    {custTxns.length === 0 ? (
                      <div className="bg-[#ff5555]/[0.04] border border-[#ff5555]/20 rounded-xl p-4 text-center text-xs text-[#ff9090]">
                        ⚠️ This customer has no unpaid/open invoices. 
                        <span className="block mt-1 text-[10px] text-[#8a8070]">
                          Saving will default to chronological invoice creation or skip.
                        </span>
                      </div>
                    ) : (
                      <div className="flex flex-col gap-2">
                        <select
                          value={selectedTxnId}
                          onChange={(e) => setSelectedTxnId(e.target.value === "" ? "" : Number(e.target.value))}
                          className="premium-input w-full focus:outline-none"
                        >
                          <option value="">✨ Chronological / Highest outstanding (Greedy Auto-Allocate)</option>
                          {custTxns.map((t) => {
                            const outstanding = t.total_amount - t.payment_received;
                            return (
                              <option key={t.transaction_id} value={t.transaction_id}>
                                Txn #{t.transaction_id} | {fmtDate(t.date)} | {t.type_of_goods} | Open: {fmtINR(outstanding)}
                              </option>
                            );
                          })}
                        </select>
                        <p className="text-[10px] text-[#8a8070] leading-relaxed">
                          💡 **Greedy Auto-Allocation** automatically maps the deposit to invoices oldest-to-newest, reducing interest charges optimally.
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Modal Footer */}
            <div className="bg-[#13120e] px-6 py-4 border-t border-[#2a2820] flex justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setMatchingEntry(null)}
                className="px-4 py-2 border border-[#2a2820] hover:bg-[#181610] text-[#8a8070] text-xs font-bold uppercase tracking-wider rounded-lg transition-all cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                disabled={!selectedCustName || matchLoading}
                onClick={handleSaveAllocation}
                className="px-5 py-2.5 gold-gradient-bg text-[#0f0e0c] text-xs font-bold uppercase tracking-wider rounded-lg hover:brightness-105 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-40 disabled:pointer-events-none"
              >
                {matchLoading ? "Allocating..." : "Confirm Allocation"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
