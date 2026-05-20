"use client";

import React, { useState, useEffect, useRef } from "react";
import { useSession } from "next-auth/react";

interface Vendor {
  vendor_id: number;
  vendor_name: string;
  balance: number;
  total_bills: number;
  total_payments: number;
}

interface VendorStats {
  total_vendors: number;
  global_bills: number;
  global_payments: number;
  global_balance: number;
}

interface VendorEntry {
  entry_id: number;
  vendor_id: number;
  entry_date: string;
  ledger_type: string;
  firm: string | null;
  entry_kind: string;
  particulars: string;
  amount: number;
  good_id: number | null;
  bags: number;
  quantity_kg: number;
  balance: number;
  s_no: number;
  good_name?: string;
  category_name?: string;
}

interface StockCategory {
  category_id: number;
  category_name: string;
}

interface StockGood {
  good_id: number;
  good_name: string;
}

const FIRMS = ["SP Spices", "Mukund Traders"];

export default function VendorPaymentsPage() {
  const { data: session } = useSession();
  const userRole = session?.user?.role || "viewer";
  const isReadOnly = userRole === "viewer";

  // Navigation states
  const [selectedVendor, setSelectedVendor] = useState<Vendor | null>(null);
  const [activeLedgerView, setActiveLedgerView] = useState<"Combined" | "RTGS" | "UB">("Combined");

  // Core Directory states
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [stats, setStats] = useState<VendorStats | null>(null);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Modal / Popover states
  const [showAddVendor, setShowAddVendor] = useState(false);
  const [newVendorName, setNewVendorName] = useState("");

  // Ledger details states
  const [entries, setEntries] = useState<VendorEntry[]>([]);
  const [ledgerLoading, setLedgerLoading] = useState(false);
  const [showRecordBill, setShowRecordBill] = useState(false);
  const [showRecordPayment, setShowRecordPayment] = useState(false);

  // Forms states
  const [categories, setCategories] = useState<StockCategory[]>([]);
  const [goods, setGoods] = useState<StockGood[]>([]);
  const [selectedCatId, setSelectedCatId] = useState<number | null>(null);

  // Add Category inside Bill popover
  const [showAddCat, setShowAddCat] = useState(false);
  const [newCatName, setNewCatName] = useState("");
  // Add Good inside Bill popover
  const [showAddGood, setShowAddGood] = useState(false);
  const [newGoodName, setNewGoodName] = useState("");

  // Bill submission states
  const [billDate, setBillDate] = useState(new Date().toISOString().split("T")[0]);
  const [billCatId, setBillCatId] = useState<number | "">("");
  const [billGoodId, setBillGoodId] = useState<number | "">("");
  const [billBags, setBillBags] = useState<number | "">("");
  const [billKg, setBillKg] = useState<number | "">("");
  const [billAmt, setBillAmt] = useState<number | "">("");
  const [billFirm, setBillFirm] = useState<string>("SP Spices");

  // Payment submission states
  const [pmtDate, setPmtDate] = useState(new Date().toISOString().split("T")[0]);
  const [pmtAmt, setPmtAmt] = useState<number | "">("");
  const [pmtFirm, setPmtFirm] = useState<string>("SP Spices");

  // Inline Actions
  const [editId, setEditId] = useState<number | null>(null);
  const [deleteId, setDeleteId] = useState<number | null>(null);

  // Inline Edit states
  const [editDate, setEditDate] = useState("");
  const [editAmt, setEditAmt] = useState<number>(0);
  const [editGoodId, setEditGoodId] = useState<number | "">("");
  const [editBags, setEditBags] = useState<number>(0);
  const [editKg, setEditKg] = useState<number>(0);
  const [editFirm, setEditFirm] = useState<string | null>(null);
  const [allGoodsList, setAllGoodsList] = useState<{ good_id: number; good_name: string; category_name: string }[]>([]);

  // Negative Stock warnings
  const [negativeWarning, setNegativeWarning] = useState<{
    entry_id: number;
    good_name: string;
    preview_bags: number;
    preview_kg: number;
    params: any;
  } | null>(null);

  // Fetch Directory Vendors
  const fetchVendors = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await fetch(`/api/vendors?search=${encodeURIComponent(search)}`);
      const json = await res.json();
      if (json.success) {
        setVendors(json.data);
        setStats(json.stats);
      } else {
        setError(json.error || "Failed to fetch vendors.");
      }
    } catch (err: any) {
      setError(err.message || "Failed to connect to network.");
    } finally {
      setLoading(false);
    }
  };

  // Fetch Ledger Entries for a selected vendor
  const fetchLedger = async (vendorId: number, type?: "RTGS" | "UB") => {
    try {
      setLedgerLoading(true);
      setEditId(null);
      setDeleteId(null);
      setNegativeWarning(null);
      let url = `/api/vendor-entries?vendor_id=${vendorId}`;
      if (type) {
        url += `&ledger_type=${type}`;
      }
      const res = await fetch(url);
      const json = await res.json();
      if (json.success) {
        setEntries(json.data);
      } else {
        alert(json.error || "Failed to load ledger entries.");
      }
    } catch (err: any) {
      alert(err.message || "Network error loading ledger.");
    } finally {
      setLedgerLoading(false);
    }
  };

  // Fetch Categories for bill form
  const fetchStockConfig = async () => {
    try {
      const res = await fetch("/api/stock");
      const json = await res.json();
      if (json.success) {
        // Build category dropdowns
        const cats = json.categories.map((c: any) => ({
          category_id: c.category_id,
          category_name: c.category_name,
        }));
        setCategories(cats);
      }
    } catch (err) {
      console.error("Error loading categories:", err);
    }
  };

  // Fetch Goods filtered by category inside Bill form
  const fetchGoodsForCategory = async (catId: number) => {
    try {
      const res = await fetch(`/api/stock?category_id=${catId}`);
      const json = await res.json();
      if (json.success) {
        // levels has distinct good_ids
        const goodsMap: Record<number, string> = {};
        json.levels.forEach((l: any) => {
          goodsMap[l.good_id] = l.good_name;
        });
        const goodsList = Object.entries(goodsMap).map(([id, name]) => ({
          good_id: Number(id),
          good_name: name,
        }));
        setGoods(goodsList);
      }
    } catch (err) {
      console.error("Error loading goods:", err);
    }
  };

  // Fetch ALL goods across all categories for inline edits
  const fetchAllGoodsList = async () => {
    try {
      const res = await fetch("/api/stock");
      const json = await res.json();
      if (json.success) {
        const list: { good_id: number; good_name: string; category_name: string }[] = [];
        for (const cat of json.categories) {
          const detailRes = await fetch(`/api/stock?category_id=${cat.category_id}`);
          const detailJson = await detailRes.json();
          if (detailJson.success) {
            const goodsMap: Record<number, string> = {};
            detailJson.levels.forEach((l: any) => {
              goodsMap[l.good_id] = l.good_name;
            });
            Object.entries(goodsMap).forEach(([id, name]) => {
              list.push({
                good_id: Number(id),
                good_name: name,
                category_name: cat.category_name,
              });
            });
          }
        }
        setAllGoodsList(list);
      }
    } catch (err) {
      console.error("Error loading all goods:", err);
    }
  };

  useEffect(() => {
    fetchVendors();
  }, [search]);

  // Handle Directory load
  const handleVendorSelect = (vendor: Vendor) => {
    setSelectedVendor(vendor);
    setActiveLedgerView("Combined");
    fetchLedger(vendor.vendor_id);
  };

  const handleBackToDirectory = () => {
    setSelectedVendor(null);
    setEntries([]);
    fetchVendors();
  };

  const handleViewChange = (view: "Combined" | "RTGS" | "UB") => {
    if (!selectedVendor) return;
    setActiveLedgerView(view);
    const typeFilter = view === "Combined" ? undefined : view;
    fetchLedger(selectedVendor.vendor_id, typeFilter);
  };

  // Add Vendor Action
  const handleAddVendor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly) return;
    const name = newVendorName.trim();
    if (!name) return;

    try {
      const res = await fetch("/api/vendors", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ vendor_name: name }),
      });
      const json = await res.json();
      if (json.success) {
        setNewVendorName("");
        setShowAddVendor(false);
        fetchVendors();
      } else {
        alert(json.error || "Failed to add vendor.");
      }
    } catch (err: any) {
      alert(err.message || "Network failure.");
    }
  };

  // Save Category Action
  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newCatName.trim();
    if (!name) return;

    try {
      const res = await fetch("/api/stock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "add-category", category_name: name }),
      });
      const json = await res.json();
      if (json.success) {
        setNewCatName("");
        setShowAddCat(false);
        await fetchStockConfig();
        alert(`Category "${name}" created successfully.`);
      } else {
        alert(json.error || "Failed to save category.");
      }
    } catch (err: any) {
      alert(err.message || "Network error.");
    }
  };

  // Save Good Action
  const handleAddGood = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newGoodName.trim();
    const catId = billCatId || selectedCatId;
    if (!name || !catId) return alert("Category and Good name required.");

    const initial = {
      Transport: { bags: 0, kg: 0.0 },
      Shop: { bags: 0, kg: 0.0 },
      Anandpuri: { bags: 0, kg: 0.0 },
    };

    try {
      const res = await fetch("/api/stock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "add-good",
          category_id: catId,
          good_name: name,
          initial_levels: initial,
        }),
      });
      const json = await res.json();
      if (json.success) {
        setNewGoodName("");
        setShowAddGood(false);
        await fetchGoodsForCategory(Number(catId));
        setBillGoodId(json.good_id);
        alert(`Good "${name}" created and loaded.`);
      } else {
        alert(json.error || "Failed to save good type.");
      }
    } catch (err: any) {
      alert(err.message || "Network error.");
    }
  };

  // Trigger loading configuration lists when popovers open
  const openBillPopover = async () => {
    if (isReadOnly) return;
    await fetchStockConfig();
    setShowRecordBill(true);
    setShowRecordPayment(false);
  };

  const openPaymentPopover = () => {
    if (isReadOnly) return;
    setShowRecordPayment(true);
    setShowRecordBill(false);
  };

  // Submit Bill form
  const handleSaveBill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly || !selectedVendor) return;

    if (!billCatId || !billGoodId || !billBags || !billKg || !billAmt) {
      return alert("All fields are required. Values must be greater than zero.");
    }

    const cat = categories.find((c) => c.category_id === Number(billCatId));
    const catName = cat ? cat.category_name : "Stock Bill";

    const payload = {
      vendor_id: selectedVendor.vendor_id,
      entry_date: billDate,
      ledger_type: activeLedgerView === "Combined" ? "RTGS" : activeLedgerView,
      firm: activeLedgerView === "UB" ? null : billFirm,
      entry_kind: "Bill",
      particulars: catName,
      amount: Number(billAmt),
      good_id: Number(billGoodId),
      bags: Number(billBags),
      quantity_kg: Number(billKg),
    };

    try {
      const res = await fetch("/api/vendor-entries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (json.success) {
        setShowRecordBill(false);
        // Reset form
        setBillBags("");
        setBillKg("");
        setBillAmt("");
        // Reload Ledger
        handleViewChange(activeLedgerView);
      } else {
        alert(json.error || "Failed to record bill.");
      }
    } catch (err: any) {
      alert(err.message || "Network error saving bill.");
    }
  };

  // Submit Payment Form
  const handleSavePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly || !selectedVendor) return;

    if (!pmtAmt || Number(pmtAmt) <= 0) {
      return alert("Amount must be greater than zero.");
    }

    const ledgerType = activeLedgerView === "Combined" ? "RTGS" : activeLedgerView;

    const payload = {
      vendor_id: selectedVendor.vendor_id,
      entry_date: pmtDate,
      ledger_type: ledgerType,
      firm: ledgerType === "UB" ? null : pmtFirm,
      entry_kind: "Payment",
      amount: Number(pmtAmt),
    };

    try {
      const res = await fetch("/api/vendor-entries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (json.success) {
        setShowRecordPayment(false);
        setPmtAmt("");
        handleViewChange(activeLedgerView);
      } else {
        alert(json.error || "Failed to record payment.");
      }
    } catch (err: any) {
      alert(err.message || "Network error saving payment.");
    }
  };

  // Inline Actions: Edit Setup
  const setupInlineEdit = async (row: VendorEntry) => {
    if (isReadOnly) return;
    setEditId(row.entry_id);
    setDeleteId(null);
    setNegativeWarning(null);

    setEditDate(row.entry_date.split("T")[0]);
    setEditAmt(Math.abs(row.amount));
    setEditGoodId(row.good_id || "");
    setEditBags(row.bags || 0);
    setEditKg(row.quantity_kg || 0);
    setEditFirm(row.firm);

    if (row.entry_kind === "Bill") {
      await fetchAllGoodsList();
    }
  };

  // Save Inline Edit (Calls PUT)
  const saveInlineEdit = async (row: VendorEntry, forceSave = false) => {
    if (isReadOnly || !selectedVendor) return;

    if (editAmt <= 0) return alert("Amount must be greater than zero.");
    if (row.entry_kind === "Bill" && (editBags <= 0 || editKg <= 0 || !editGoodId)) {
      return alert("Bags, Kg and Good Type are required for a Bill.");
    }

    const payload: any = {
      entry_id: row.entry_id,
      entry_date: editDate,
      amount: editAmt,
      firm: editFirm,
    };

    if (row.entry_kind === "Bill") {
      payload.good_id = Number(editGoodId);
      payload.bags = Number(editBags);
      payload.quantity_kg = Number(editKg);
    }

    if (forceSave) {
      payload.force = true;
    }

    try {
      const res = await fetch("/api/vendor-entries", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (json.success) {
        setEditId(null);
        setNegativeWarning(null);
        handleViewChange(activeLedgerView);
        if (json.warning) {
          alert(`Warning: ${json.warning}`);
        }
      } else if (json.error && json.error.includes("negative Transport stock") && !forceSave) {
        // Parse numbers out of warning to construct overlay warning
        setNegativeWarning({
          entry_id: row.entry_id,
          good_name: row.good_name || "Good Item",
          preview_bags: -1, // trigger generic warning
          preview_kg: -1.0,
          params: row,
        });
      } else {
        alert(json.error || "Failed to update entry.");
      }
    } catch (err: any) {
      alert(err.message || "Network error during save.");
    }
  };

  // Delete Entry Action (Calls DELETE)
  const deleteEntry = async (entryId: number) => {
    if (isReadOnly) return;
    try {
      const res = await fetch(`/api/vendor-entries?entry_id=${entryId}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (json.success) {
        setDeleteId(null);
        handleViewChange(activeLedgerView);
        if (json.warning) {
          alert(`Warning: ${json.warning}`);
        }
      } else {
        alert(json.error || "Failed to delete entry.");
      }
    } catch (err: any) {
      alert(err.message || "Network error deleting entry.");
    }
  };

  // Formatting helpers
  const fmtINR = (val: number) => {
    const isNeg = val < 0;
    const absVal = Math.abs(val);
    const formatted = new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 2,
    }).format(absVal);
    return isNeg ? `-${formatted}` : formatted;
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

  const getBalanceColor = (bal: number) => {
    if (Math.abs(bal) < 0.01) return "text-[#e0d8c8]"; // settled
    return bal < 0 ? "text-[#ff5555]" : "text-[#8dd87a]"; // red if owe, green if credit
  };

  return (
    <div className="flex flex-col gap-6">
      {/* ────────────────────────────────────────────────────────
          VIEW 1: VENDOR DIRECTORY (HOME)
         ──────────────────────────────────────────────────────── */}
      {!selectedVendor && (
        <div className="flex flex-col gap-6">
          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#2a2820] pb-6">
            <div className="flex flex-col gap-1">
              <h1 className="font-serif text-3xl font-bold tracking-tight text-[#e0d8c8]">
                Vendor Payments
              </h1>
              <p className="text-xs text-[#8a8070] font-medium tracking-wide uppercase">
                Raw goods suppliers ledger tracking
              </p>
            </div>
            
            {!isReadOnly && (
              <button
                onClick={() => setShowAddVendor(!showAddVendor)}
                className="h-10 px-5 rounded-lg gold-gradient-bg hover:brightness-105 text-xs font-semibold uppercase tracking-wider text-[#0f0e0c] transition-all flex items-center justify-center cursor-pointer"
              >
                ＋ Add Supplier
              </button>
            )}
          </div>

          {/* Add Vendor Form Overlay */}
          {showAddVendor && !isReadOnly && (
            <div className="glass-panel border border-[#e8c97e]/20 rounded-xl p-5 animate-[fadeIn_0.2s_ease_out]">
              <h3 className="font-serif text-sm font-bold text-[#e8c97e] mb-3 uppercase tracking-wider">
                Create Vendor Profile
              </h3>
              <form onSubmit={handleAddVendor} className="flex flex-col sm:flex-row gap-3">
                <input
                  type="text"
                  required
                  placeholder="e.g. Balaji Agro Industries"
                  value={newVendorName}
                  onChange={(e) => setNewVendorName(e.target.value)}
                  className="premium-input flex-1 focus:outline-none"
                />
                <div className="flex gap-2">
                  <button
                    type="submit"
                    className="px-5 py-2.5 rounded-lg gold-gradient-bg text-[#0f0e0c] text-xs font-bold uppercase tracking-wider hover:brightness-105 active:scale-[0.98] transition-all cursor-pointer"
                  >
                    Save Vendor
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAddVendor(false)}
                    className="px-4 py-2.5 rounded-lg border border-[#2a2820] hover:bg-[#181610] text-[#8a8070] text-xs font-bold uppercase tracking-wider transition-all cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Stats Bar */}
          {stats && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-[#181610] border border-[#2a2820] rounded-xl p-4 flex flex-col gap-1">
                <span className="text-[10px] font-bold text-[#8a8070] uppercase tracking-wider">Suppliers</span>
                <span className="text-xl font-bold text-[#e0d8c8]">{stats.total_vendors}</span>
              </div>
              <div className="bg-[#181610] border border-[#2a2820] rounded-xl p-4 flex flex-col gap-1">
                <span className="text-[10px] font-bold text-[#8a8070] uppercase tracking-wider">Total Bills</span>
                <span className="text-xl font-bold text-[#ff5555]">{fmtINR(stats.global_bills)}</span>
              </div>
              <div className="bg-[#181610] border border-[#2a2820] rounded-xl p-4 flex flex-col gap-1">
                <span className="text-[10px] font-bold text-[#8a8070] uppercase tracking-wider">Total Payments</span>
                <span className="text-xl font-bold text-[#8dd87a]">{fmtINR(stats.global_payments)}</span>
              </div>
              <div className="bg-[#181610] border border-[#2a2820] rounded-xl p-4 flex flex-col gap-1">
                <span className="text-[10px] font-bold text-[#8a8070] uppercase tracking-wider">Net Balance</span>
                <span className={`text-xl font-bold ${getBalanceColor(stats.global_balance)}`}>
                  {fmtINR(stats.global_balance)}
                </span>
              </div>
            </div>
          )}

          {/* Search Controls */}
          <div className="relative">
            <input
              type="text"
              placeholder="🔍 Search supplier profiles..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="premium-input w-full focus:outline-none py-3 pl-11"
            />
            <span className="absolute left-4 top-3.5 text-[#5a5448]"></span>
          </div>

          {/* Grid list of Suppliers */}
          {loading ? (
            <div className="flex flex-col items-center justify-center py-20">
              <div className="w-8 h-8 border-2 border-[#e8c97e] border-t-transparent rounded-full animate-spin mb-3" />
              <p className="text-xs text-[#8a8070] font-medium tracking-widest uppercase animate-pulse">Loading Directory...</p>
            </div>
          ) : error ? (
            <div className="alert-warning-pill rounded-xl p-6 border text-center">{error}</div>
          ) : vendors.length === 0 ? (
            <div className="bg-[#181610] border border-[#2a2820] rounded-2xl p-16 text-center text-[#8a8070]">
              <span className="text-4xl block mb-3">🏭</span>
              <p className="font-serif text-lg text-[#e8c97e] mb-1">No supplier profiles found</p>
              <p className="text-xs">Try searching another query or add a new supplier above.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {vendors.map((vendor) => (
                <div
                  key={vendor.vendor_id}
                  onClick={() => handleVendorSelect(vendor)}
                  className="bg-[#181610] border border-[#2a2820] hover:border-[#e8c97e]/40 rounded-xl p-5 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 transition-all duration-200 cursor-pointer group"
                >
                  <div className="flex flex-col gap-1.5">
                    <h3 className="font-serif font-bold text-lg text-[#e0d8c8] group-hover:text-[#e8c97e] transition-all">
                      {vendor.vendor_name}
                    </h3>
                    <div className="flex items-center gap-4 text-[10px] text-[#8a8070] uppercase font-bold tracking-wide">
                      <span className="text-[#ff5555]">{fmtINR(vendor.total_bills)} Bills</span>
                      <span className="text-[#8dd87a]">{fmtINR(vendor.total_payments)} Paid</span>
                    </div>
                  </div>
                  <div className="flex flex-col items-start sm:items-end gap-0.5 self-stretch sm:self-auto pt-3 sm:pt-0 border-t border-[#2a2820] sm:border-t-0 shrink-0">
                    <span className="text-[9px] font-bold text-[#5a5448] uppercase tracking-wider">Oustanding Balance</span>
                    <span className={`text-base font-bold ${getBalanceColor(vendor.balance)}`}>
                      {fmtINR(vendor.balance)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ────────────────────────────────────────────────────────
          VIEW 2: VENDOR LEDGER (LEDGER PANELS)
         ──────────────────────────────────────────────────────── */}
      {selectedVendor && (
        <div className="flex flex-col gap-6 animate-[fadeIn_0.25s_ease_out]">
          {/* Header Controls */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#2a2820] pb-6">
            <div className="flex flex-col gap-1.5">
              <button
                onClick={handleBackToDirectory}
                className="w-max text-xs font-semibold text-[#e8c97e] hover:text-[#f5e3b5] flex items-center gap-1.5 cursor-pointer uppercase tracking-wider"
              >
                ← Back to Directory
              </button>
              <h1 className="font-serif text-3xl font-bold tracking-tight text-[#e0d8c8] mt-2">
                {selectedVendor.vendor_name}
              </h1>
              <p className="text-xs text-[#8a8070] font-medium tracking-wide uppercase">
                Supplier Ledger Accounts
              </p>
            </div>

            {/* Navigation Tabs for RTGS / UB / Combined */}
            <div className="flex bg-[#13120e] p-1 border border-[#2a2820] rounded-xl self-start sm:self-auto">
              {(["Combined", "RTGS", "UB"] as const).map((view) => (
                <button
                  key={view}
                  onClick={() => handleViewChange(view)}
                  className={`px-4 py-2 text-xs font-bold uppercase tracking-wider rounded-lg transition-all cursor-pointer ${
                    activeLedgerView === view
                      ? "bg-[#e8c97e]/15 text-[#e8c97e] border border-[#e8c97e]/20"
                      : "text-[#8a8070] hover:text-[#e0d8c8]"
                  }`}
                >
                  {view === "Combined" ? "Combined Ledger" : view}
                </button>
              ))}
            </div>
          </div>

          {/* Subheader and Action buttons */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex flex-col">
              <span className="text-[10px] font-bold text-[#8a8070] uppercase tracking-wider">Active Book</span>
              <span className="text-xs font-semibold text-[#e8c97e] mt-0.5">
                {activeLedgerView === "Combined"
                  ? "Combined RTGS + Cash entries (Read Only)"
                  : activeLedgerView === "RTGS"
                  ? "Bank RTGS Account Ledger"
                  : "Cash UB Account Ledger"}
              </span>
            </div>

            {activeLedgerView !== "Combined" && !isReadOnly && (
              <div className="flex gap-2">
                <button
                  onClick={openBillPopover}
                  className="h-10 px-4 rounded-lg border border-[#e8c97e]/20 hover:bg-[#e8c97e]/10 text-xs font-bold uppercase tracking-wider text-[#e8c97e] transition-all flex items-center justify-center cursor-pointer gap-1.5"
                >
                  💰 Record Bill
                </button>
                <button
                  onClick={openPaymentPopover}
                  className="h-10 px-4 rounded-lg gold-gradient-bg hover:brightness-105 text-xs font-bold uppercase tracking-wider text-[#0f0e0c] transition-all flex items-center justify-center cursor-pointer gap-1.5"
                >
                  💳 Record Payment
                </button>
              </div>
            )}
          </div>

          {/* Ledger Add Forms Overlays */}
          {showRecordBill && !isReadOnly && (
            <div className="glass-panel border border-[#e8c97e]/20 rounded-xl p-6 relative animate-[fadeIn_0.2s_ease_out]">
              <button
                onClick={() => setShowRecordBill(false)}
                className="absolute top-4 right-4 text-[#8a8070] hover:text-[#e0d8c8] text-xs font-bold uppercase"
              >
                ✕ Close
              </button>
              <h3 className="font-serif text-base font-bold text-[#e8c97e] mb-5 uppercase tracking-wide">
                Record Supplier Invoice (Bill)
              </h3>

              <form onSubmit={handleSaveBill} className="flex flex-col gap-4">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {/* Bill Date */}
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-[#8a8070]">Bill Date</label>
                    <input
                      type="date"
                      required
                      value={billDate}
                      onChange={(e) => setBillDate(e.target.value)}
                      className="premium-input focus:outline-none"
                    />
                  </div>

                  {/* Category Selection */}
                  <div className="flex flex-col gap-1.5">
                    <div className="flex justify-between items-center">
                      <label className="text-[10px] font-bold uppercase tracking-wider text-[#8a8070]">Category</label>
                      <button
                        type="button"
                        onClick={() => setShowAddCat(!showAddCat)}
                        className="text-[9px] font-bold text-[#e8c97e] hover:underline"
                      >
                        {showAddCat ? "Cancel" : "＋ Create Category"}
                      </button>
                    </div>
                    
                    {showAddCat ? (
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          placeholder="Category Name"
                          value={newCatName}
                          onChange={(e) => setNewCatName(e.target.value)}
                          className="premium-input flex-1 focus:outline-none text-xs py-1"
                        />
                        <button
                          type="button"
                          onClick={handleAddCategory}
                          className="px-3 py-1 rounded bg-[#e8c97e]/20 hover:bg-[#e8c97e]/30 text-xs font-bold text-[#e8c97e]"
                        >
                          Save
                        </button>
                      </div>
                    ) : (
                      <select
                        required
                        value={billCatId}
                        onChange={(e) => {
                          const cid = Number(e.target.value);
                          setBillCatId(cid);
                          setBillGoodId("");
                          fetchGoodsForCategory(cid);
                        }}
                        className="premium-input focus:outline-none cursor-pointer"
                      >
                        <option value="">Select Category</option>
                        {categories.map((cat) => (
                          <option key={cat.category_id} value={cat.category_id}>
                            {cat.category_name}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  {/* Good Item Selection */}
                  <div className="flex flex-col gap-1.5">
                    <div className="flex justify-between items-center">
                      <label className="text-[10px] font-bold uppercase tracking-wider text-[#8a8070]">Good Item</label>
                      <button
                        type="button"
                        onClick={() => {
                          if (!billCatId) return alert("Select a Category first.");
                          setShowAddGood(!showAddGood);
                        }}
                        className="text-[9px] font-bold text-[#e8c97e] hover:underline"
                      >
                        {showAddGood ? "Cancel" : "＋ Create Good"}
                      </button>
                    </div>

                    {showAddGood ? (
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          placeholder="Good Name"
                          value={newGoodName}
                          onChange={(e) => setNewGoodName(e.target.value)}
                          className="premium-input flex-1 focus:outline-none text-xs py-1"
                        />
                        <button
                          type="button"
                          onClick={handleAddGood}
                          className="px-3 py-1 rounded bg-[#e8c97e]/20 hover:bg-[#e8c97e]/30 text-xs font-bold text-[#e8c97e]"
                        >
                          Save
                        </button>
                      </div>
                    ) : (
                      <select
                        required
                        disabled={!billCatId}
                        value={billGoodId}
                        onChange={(e) => setBillGoodId(Number(e.target.value))}
                        className="premium-input focus:outline-none cursor-pointer disabled:opacity-50"
                      >
                        <option value="">Select Good</option>
                        {goods.map((g) => (
                          <option key={g.good_id} value={g.good_id}>
                            {g.good_name}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                  {/* Bags */}
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-[#8a8070]">Bags</label>
                    <input
                      type="number"
                      required
                      min="1"
                      step="1"
                      placeholder="e.g. 50"
                      value={billBags}
                      onChange={(e) => setBillBags(Math.max(1, parseInt(e.target.value) || "" as any))}
                      className="premium-input focus:outline-none"
                    />
                  </div>

                  {/* Weight Kg */}
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-[#8a8070]">Weight (Kg)</label>
                    <input
                      type="number"
                      required
                      min="0.1"
                      step="0.1"
                      placeholder="e.g. 2500"
                      value={billKg}
                      onChange={(e) => setBillKg(Math.max(0.1, parseFloat(e.target.value) || "" as any))}
                      className="premium-input focus:outline-none"
                    />
                  </div>

                  {/* Bill Amount */}
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-[#8a8070]">Invoice Amount (₹)</label>
                    <input
                      type="number"
                      required
                      min="1"
                      step="1"
                      placeholder="e.g. 150000"
                      value={billAmt}
                      onChange={(e) => setBillAmt(Math.max(1, parseFloat(e.target.value) || "" as any))}
                      className="premium-input focus:outline-none"
                    />
                  </div>

                  {/* Firm (SP/MT) for RTGS, ignored for UB */}
                  {activeLedgerView !== "UB" && (
                    <div className="flex flex-col gap-1.5">
                      <label className="text-[10px] font-bold uppercase tracking-wider text-[#8a8070]">Billing Firm</label>
                      <div className="flex gap-3 h-10 items-center">
                        {FIRMS.map((f) => (
                          <label key={f} className="flex items-center gap-1.5 text-xs text-[#e0d8c8] cursor-pointer">
                            <input
                              type="radio"
                              name="billFirm"
                              checked={billFirm === f}
                              onChange={() => setBillFirm(f)}
                              className="accent-[#e8c97e]"
                            />
                            {f}
                          </label>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  className="w-max h-10 px-6 rounded-lg gold-gradient-bg text-[#0f0e0c] font-semibold text-xs uppercase tracking-wider hover:brightness-105 active:scale-[0.98] transition-all cursor-pointer"
                >
                  Save Bill Entry
                </button>
              </form>
            </div>
          )}

          {showRecordPayment && !isReadOnly && (
            <div className="glass-panel border border-[#e8c97e]/20 rounded-xl p-6 relative animate-[fadeIn_0.2s_ease_out]">
              <button
                onClick={() => setShowRecordPayment(false)}
                className="absolute top-4 right-4 text-[#8a8070] hover:text-[#e0d8c8] text-xs font-bold uppercase"
              >
                ✕ Close
              </button>
              <h3 className="font-serif text-base font-bold text-[#e8c97e] mb-5 uppercase tracking-wide">
                Record Outgoing Payment
              </h3>

              <form onSubmit={handleSavePayment} className="flex flex-col gap-4">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {/* Payment Date */}
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-[#8a8070]">Payment Date</label>
                    <input
                      type="date"
                      required
                      value={pmtDate}
                      onChange={(e) => setPmtDate(e.target.value)}
                      className="premium-input focus:outline-none"
                    />
                  </div>

                  {/* Payment Amount */}
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-[#8a8070]">Payment Amount (₹)</label>
                    <input
                      type="number"
                      required
                      min="1"
                      step="100"
                      placeholder="e.g. 75000"
                      value={pmtAmt}
                      onChange={(e) => setPmtAmt(Math.max(1, parseFloat(e.target.value) || "" as any))}
                      className="premium-input focus:outline-none"
                    />
                  </div>

                  {/* Billing Firm (SP/MT) for RTGS, ignored for UB */}
                  {activeLedgerView !== "UB" && (
                    <div className="flex flex-col gap-1.5">
                      <label className="text-[10px] font-bold uppercase tracking-wider text-[#8a8070]">Debit Account Firm</label>
                      <div className="flex gap-3 h-10 items-center">
                        {FIRMS.map((f) => (
                          <label key={f} className="flex items-center gap-1.5 text-xs text-[#e0d8c8] cursor-pointer">
                            <input
                              type="radio"
                              name="pmtFirm"
                              checked={pmtFirm === f}
                              onChange={() => setPmtFirm(f)}
                              className="accent-[#e8c97e]"
                            />
                            {f}
                          </label>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  className="w-max h-10 px-6 rounded-lg gold-gradient-bg text-[#0f0e0c] font-semibold text-xs uppercase tracking-wider hover:brightness-105 active:scale-[0.98] transition-all cursor-pointer"
                >
                  Save Payment Entry
                </button>
              </form>
            </div>
          )}

          {/* Ledger Table */}
          {ledgerLoading ? (
            <div className="flex flex-col items-center justify-center py-20">
              <div className="w-8 h-8 border-2 border-[#e8c97e] border-t-transparent rounded-full animate-spin mb-3" />
              <p className="text-xs text-[#8a8070] font-medium tracking-widest uppercase">Loading Account Book...</p>
            </div>
          ) : entries.length === 0 ? (
            <div className="bg-[#181610] border border-[#2a2820] rounded-2xl p-16 text-center text-[#8a8070]">
              <span className="text-4xl block mb-3">📑</span>
              <p className="font-serif text-lg text-[#e8c97e] mb-1">No transaction records found</p>
              <p className="text-xs">Record a bill or payment above to seed ledger entries.</p>
            </div>
          ) : (
            <div className="overflow-x-auto bg-[#181610] border border-[#2a2820] rounded-xl">
              <table className="w-full text-left border-collapse premium-table">
                <thead>
                  <tr>
                    <th className="w-12 text-center">No.</th>
                    <th className="w-28">Date</th>
                    <th>Particulars</th>
                    {activeLedgerView === "Combined" && <th className="w-32">Ledger</th>}
                    {activeLedgerView !== "Combined" && <th className="w-28 text-center">Firm</th>}
                    <th className="w-36 text-right">Amount</th>
                    <th className="w-36 text-right">Balance</th>
                    {activeLedgerView !== "Combined" && !isReadOnly && <th className="w-24 text-center">Actions</th>}
                  </tr>
                </thead>
                <tbody>
                  {entries.map((row) => {
                    const isEdit = editId === row.entry_id;
                    const isDelete = deleteId === row.entry_id;
                    const isBill = row.entry_kind === "Bill";

                    return (
                      <React.Fragment key={row.entry_id}>
                        <tr className="hover:bg-[#1f1d16] transition-all">
                          <td className="text-center font-semibold text-[#5a5448]">{row.s_no}</td>
                          <td>{fmtDate(row.entry_date)}</td>
                          <td>
                            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                              <span
                                className={`text-[9px] font-bold px-2 py-0.5 rounded border tracking-wider uppercase ${
                                  isBill
                                    ? "bg-sky-500/10 text-sky-400 border-sky-500/20"
                                    : "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
                                }`}
                              >
                                {isBill ? "Bill" : "Paid"}
                              </span>
                              <span className="text-[#e0d8c8] font-medium">{row.particulars}</span>
                              {isBill && row.bags > 0 && (
                                <span className="text-[10px] text-[#8a8070]">
                                  · {row.bags} bags / {Number(row.quantity_kg).toFixed(1)} Kg
                                </span>
                              )}
                            </div>
                          </td>

                          {/* Combined Ledger mode displays where this comes from */}
                          {activeLedgerView === "Combined" && (
                            <td>
                              <span className="text-xs text-[#8a8070] font-medium">
                                {row.ledger_type === "RTGS"
                                  ? `RTGS (${row.firm || "—"})`
                                  : "UB (Cash)"}
                              </span>
                            </td>
                          )}

                          {/* Account Firm */}
                          {activeLedgerView !== "Combined" && (
                            <td className="text-center font-medium text-xs text-[#8a8070]">
                              {row.firm || "UB"}
                            </td>
                          )}

                          {/* Amount */}
                          <td className={`text-right font-bold ${isBill ? "text-[#ff5555]" : "text-[#8dd87a]"}`}>
                            {fmtINR(row.amount)}
                          </td>

                          {/* Running Balance */}
                          <td className={`text-right font-bold ${getBalanceColor(row.balance)}`}>
                            {fmtINR(row.balance)}
                          </td>

                          {/* Inline Edit & Delete Triggers */}
                          {activeLedgerView !== "Combined" && !isReadOnly && (
                            <td className="text-center">
                              <div className="flex items-center justify-center gap-1">
                                <button
                                  onClick={() => setupInlineEdit(row)}
                                  className="p-1 rounded hover:bg-[#2a2820] text-xs transition-all cursor-pointer"
                                  title="Edit entry"
                                >
                                  ✏️
                                </button>
                                <button
                                  onClick={() => {
                                    setDeleteId(deleteId === row.entry_id ? null : row.entry_id);
                                    setEditId(null);
                                    setNegativeWarning(null);
                                  }}
                                  className="p-1 rounded hover:bg-[#2a2820] text-xs transition-all cursor-pointer"
                                  title="Delete entry"
                                >
                                  🗑
                                </button>
                              </div>
                            </td>
                          )}
                        </tr>

                        {/* Inline Delete Confirmation */}
                        {isDelete && (
                          <tr>
                            <td colSpan={8} className="bg-red-950/15 p-4 border-b border-red-950/20">
                              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 alert-warning-pill rounded-lg p-3">
                                <div className="text-xs font-semibold">
                                  ⚠️ Are you sure you want to delete this {row.entry_kind} #{row.entry_id}?
                                  {isBill && " Corresponding Transport stock will be reversed."}
                                </div>
                                <div className="flex gap-2">
                                  <button
                                    onClick={() => deleteEntry(row.entry_id)}
                                    className="px-3.5 py-1.5 rounded bg-red-600 hover:bg-red-700 text-white text-[11px] font-bold uppercase tracking-wider cursor-pointer"
                                  >
                                    ✔ Delete
                                  </button>
                                  <button
                                    onClick={() => setDeleteId(null)}
                                    className="px-3.5 py-1.5 rounded bg-[#2a2820] hover:bg-[#3d3a2f] text-[#e0d8c8] text-[11px] font-bold uppercase tracking-wider cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}

                        {/* Inline Edit Panel Form */}
                        {isEdit && (
                          <tr>
                            <td colSpan={8} className="bg-[#181610] p-5 border-b border-[#2a2820]">
                              <div className="flex flex-col gap-4 border border-[#e8c97e]/20 rounded-xl p-5">
                                <div className="flex justify-between items-center">
                                  <h4 className="text-xs font-bold uppercase text-[#e8c97e] tracking-widest">
                                    ✏️ Edit {row.entry_kind} #{row.entry_id}
                                  </h4>
                                  <button
                                    onClick={() => setEditId(null)}
                                    className="text-xs text-[#8a8070] hover:text-[#e0d8c8]"
                                  >
                                    ✕ Close Form
                                  </button>
                                </div>

                                {negativeWarning && negativeWarning.entry_id === row.entry_id && (
                                  <div className="alert-warning-pill rounded-lg p-3.5 flex flex-col gap-2.5">
                                    <p className="text-xs font-semibold">
                                      ⚠️ This update will result in negative Transport stock levels for &quot;{negativeWarning.good_name}&quot;.
                                      This typically occurs if this stock has already been allocated or sold. Save anyway?
                                    </p>
                                    <div className="flex gap-2">
                                      <button
                                        type="button"
                                        onClick={() => saveInlineEdit(row, true)}
                                        className="px-3 py-1.5 rounded bg-[#ff5555] text-white text-[10px] font-bold uppercase tracking-wide cursor-pointer"
                                      >
                                        Save Anyway
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setNegativeWarning(null)}
                                        className="px-3 py-1.5 rounded bg-[#2a2820] text-[#e0d8c8] text-[10px] font-bold uppercase tracking-wide cursor-pointer"
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  </div>
                                )}

                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                                  <div className="flex flex-col gap-1">
                                    <label className="text-[10px] font-bold text-[#8a8070] uppercase">Date</label>
                                    <input
                                      type="date"
                                      value={editDate}
                                      onChange={(e) => setEditDate(e.target.value)}
                                      className="premium-input focus:outline-none"
                                    />
                                  </div>

                                  <div className="flex flex-col gap-1">
                                    <label className="text-[10px] font-bold text-[#8a8070] uppercase">Amount (₹)</label>
                                    <input
                                      type="number"
                                      min="1"
                                      value={editAmt}
                                      onChange={(e) => setEditAmt(parseFloat(e.target.value) || 0)}
                                      className="premium-input focus:outline-none"
                                    />
                                  </div>

                                  {activeLedgerView !== "UB" && (
                                    <div className="flex flex-col gap-1">
                                      <label className="text-[10px] font-bold text-[#8a8070] uppercase">Firm</label>
                                      <select
                                        value={editFirm || ""}
                                        onChange={(e) => setEditFirm(e.target.value || null)}
                                        className="premium-input focus:outline-none cursor-pointer"
                                      >
                                        <option value="">No Firm (UB)</option>
                                        {FIRMS.map((f) => (
                                          <option key={f} value={f}>
                                            {f}
                                          </option>
                                        ))}
                                      </select>
                                    </div>
                                  )}
                                </div>

                                {isBill && (
                                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-[#2a2820]/30 pt-3">
                                    <div className="flex flex-col gap-1">
                                      <label className="text-[10px] font-bold text-[#8a8070] uppercase">Good Item</label>
                                      <select
                                        value={editGoodId || ""}
                                        onChange={(e) => setEditGoodId(Number(e.target.value))}
                                        className="premium-input focus:outline-none cursor-pointer"
                                      >
                                        {allGoodsList.map((g) => (
                                          <option key={g.good_id} value={g.good_id}>
                                            {g.category_name} — {g.good_name}
                                          </option>
                                        ))}
                                      </select>
                                    </div>

                                    <div className="flex flex-col gap-1">
                                      <label className="text-[10px] font-bold text-[#8a8070] uppercase">Bags</label>
                                      <input
                                        type="number"
                                        min="1"
                                        value={editBags}
                                        onChange={(e) => setEditBags(parseInt(e.target.value) || 0)}
                                        className="premium-input focus:outline-none"
                                      />
                                    </div>

                                    <div className="flex flex-col gap-1">
                                      <label className="text-[10px] font-bold text-[#8a8070] uppercase">Weight (Kg)</label>
                                      <input
                                        type="number"
                                        min="0.1"
                                        step="0.1"
                                        value={editKg}
                                        onChange={(e) => setEditKg(parseFloat(e.target.value) || 0.0)}
                                        className="premium-input focus:outline-none"
                                      />
                                    </div>
                                  </div>
                                )}

                                <div className="flex gap-2 pt-2">
                                  <button
                                    onClick={() => saveInlineEdit(row)}
                                    className="px-4 py-2 rounded gold-gradient-bg text-[#0f0e0c] text-xs font-bold uppercase tracking-wider cursor-pointer"
                                  >
                                    💾 Save Changes
                                  </button>
                                  <button
                                    onClick={() => setEditId(null)}
                                    className="px-4 py-2 rounded border border-[#2a2820] text-[#8a8070] hover:text-[#e0d8c8] text-xs font-bold uppercase tracking-wider cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
