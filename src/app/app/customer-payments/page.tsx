"use client";

import React, { useState, useEffect } from "react";
import { useSession } from "next-auth/react";

interface Broker {
  broker_id: number;
  broker_name: string;
  total_bills: number;
  total_billed: number;
  total_received: number;
  balance: number;
  overdue_count: number;
}

interface CustomerTxn {
  transaction_id: number;
  broker_id: number;
  customer_name: string;
  date: string;
  type_of_goods: string;
  bags: number;
  quantity: number;
  rate: number;
  total_amount: number;
  payment_status: "Pending" | "Paid" | "Partial";
  payment_method: string;
  interest_rate_pct: number;
  discount_pct: number;
  discount_amount: number;
  brokerage_applied: number;
  brokerage_amount: number;
  final_settlement: number | null;
  calc_status: "Pending" | "Calculated";
  payment_received: number;
  grace_days: number;
  days_overdue: number;
  interest_amount: number;
  bill_sent: number | null;
  cheque_number: string | null;
  cheque_date: string | null;
  deposit_firm: string | null;
}

interface CartItem {
  goods: string;
  bags: number;
  bag_rate: number;
  qty: number;
  rate: number;
  freight: number;
  collection_point: "Shop" | "Transport" | "Anandpuri";
  line_total: number;
}

interface StockCategory {
  category_id: number;
  category_name: string;
}

interface StockGood {
  good_id: number;
  good_name: string;
  category_name: string;
}

interface InterestPayment {
  payment_id: number;
  payment_date: string;
  amount: number;
  method: string;
  note: string;
  days_from_start: number;
  interest_charged: number;
  within_grace?: boolean;
  interest?: number;
  date?: string;
  days?: number;
}

interface SettlementResult {
  total_bill: number;
  discount_pct: number;
  discount_amount: number;
  brokerage_applied: boolean;
  brokerage_amount: number;
  grace_days: number;
  interest_start: string;
  rate: number;
  payments: InterestPayment[];
  settlement_date: string;
  remaining_principal: number;
  remaining_interest: number;
  remaining_days: number;
  total_interest: number;
  final_balance_due: number;
  days_overdue: number;
}

export default function CustomerPaymentsPage() {
  const { data: session } = useSession();
  const userRole = session?.user?.role || "viewer";
  const isReadOnly = userRole === "viewer";

  // Navigation states
  const [selectedBroker, setSelectedBroker] = useState<Broker | null>(null);

  // Directory states
  const [brokers, setBrokers] = useState<Broker[]>([]);
  const [globalStats, setGlobalStats] = useState<any>(null);
  const [dirSearch, setDirSearch] = useState("");
  const [dirLoading, setDirLoading] = useState(true);
  const [showAddBroker, setShowAddBroker] = useState(false);
  const [newBrokerName, setNewBrokerName] = useState("");

  // Ledger states
  const [ledgerTxns, setLedgerTxns] = useState<CustomerTxn[]>([]);
  const [ledgerLoading, setLedgerLoading] = useState(false);
  const [custSearch, setCustSearch] = useState("");
  const [dateFilter, setDateFilter] = useState<"All" | "Single Date" | "Date Range" | "Payment Due">("All");
  const [singleDate, setSingleDate] = useState(new Date().toISOString().split("T")[0]);
  const [startDate, setStartDate] = useState(new Date().toISOString().split("T")[0]);
  const [endDate, setEndDate] = useState(new Date().toISOString().split("T")[0]);

  // Add Bill states
  const [showAddBill, setShowAddBill] = useState(false);
  const [billCustomer, setBillCustomer] = useState("");
  const [billDate, setBillDate] = useState(new Date().toISOString().split("T")[0]);
  const [billStatus, setBillStatus] = useState<"Pending" | "Paid" | "Partial">("Pending");
  const [billSentVal, setBillSentVal] = useState<number | "">("");
  const [billDiscVal, setBillDiscVal] = useState<number | "">("");
  const [billIntRateVal, setBillIntRateVal] = useState<number | "">("");
  const [billGraceVal, setBillGraceVal] = useState<number | "">("");

  // Bill items/cart states
  const [cart, setCart] = useState<CartItem[]>([]);
  const [categories, setCategories] = useState<StockCategory[]>([]);
  const [goods, setGoods] = useState<StockGood[]>([]);
  const [cartGoods, setCartGoods] = useState("");
  const [cartBags, setCartBags] = useState<number | "">("");
  const [cartBagRate, setCartBagRate] = useState<number | "">("");
  const [cartQty, setCartQty] = useState<number | "">("");
  const [cartRate, setCartRate] = useState<number | "">("");
  const [cartFreight, setCartFreight] = useState<number | "">("");
  const [cartLocation, setCartLocation] = useState<"Shop" | "Transport" | "Anandpuri">("Shop");

  // Sum Selected states
  const [selectedTxnIds, setSelectedTxnIds] = useState<number[]>([]);
  const [showSumReport, setShowSumReport] = useState(false);
  const [sumReportData, setSumReportData] = useState<any>(null);

  // Calculate Settlement states
  const [calculatingTxn, setCalculatingTxn] = useState<CustomerTxn | null>(null);
  const [settlementData, setSettlementData] = useState<SettlementResult | null>(null);
  const [calcLoading, setCalcLoading] = useState(false);

  // Add Payment states
  const [payingTxn, setPayingTxn] = useState<CustomerTxn | null>(null);
  const [pmtDate, setPmtDate] = useState(new Date().toISOString().split("T")[0]);
  const [pmtAmount, setPmtAmount] = useState<number | "">("");
  const [pmtMethod, setPmtMethod] = useState<string>("Cash");
  const [pmtChequeNum, setPmtChequeNum] = useState("");
  const [pmtChequeDate, setPmtChequeDate] = useState("");
  const [pmtFirm, setPmtFirm] = useState("");
  const [pmtNote, setPmtNote] = useState("");

  // Edit details states
  const [editingTxn, setEditingTxn] = useState<CustomerTxn | null>(null);
  const [editCustomer, setEditCustomer] = useState("");
  const [editDate, setEditDate] = useState("");
  const [editDisc, setEditDisc] = useState<number>(0);
  const [editIntRate, setEditIntRate] = useState<number>(0);
  const [editGrace, setEditGrace] = useState<number>(0);
  const [editBillSent, setEditBillSent] = useState<number | "">("");

  // Fetch Directory Brokers
  const fetchBrokers = async () => {
    try {
      setDirLoading(true);
      const res = await fetch("/api/brokers");
      const json = await res.json();
      if (json.success) {
        // Fetch stats & unpaid bills count per broker dynamically
        const bList: Broker[] = [];
        for (const b of json.data) {
          const detailRes = await fetch(`/api/customer-transactions?broker_id=${b.broker_id}`);
          const detailJson = await detailRes.json();
          if (detailJson.success) {
            const bills = detailJson.data;
            const total_bills = bills.length;
            const total_billed = bills.reduce((s: number, t: any) => s + Number(t.total_amount), 0);
            const total_received = bills.reduce((s: number, t: any) => s + Number(t.payment_received), 0);
            const balance = total_billed - total_received;

            // Check overdue > 60 days
            const today = new Date();
            const overdue_count = bills.filter((t: any) => {
              if (t.payment_status === "Paid") return false;
              const diffMs = today.getTime() - new Date(t.date).getTime();
              const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
              return diffDays > 60;
            }).length;

            bList.push({
              broker_id: b.broker_id,
              broker_name: b.broker_name,
              total_bills,
              total_billed,
              total_received,
              balance,
              overdue_count,
            });
          }
        }
        setBrokers(bList);
      }
    } catch (err) {
      console.error("Error loading brokers list:", err);
    } finally {
      setDirLoading(false);
    }
  };

  // Fetch overall directory summary stats
  const fetchGlobalStats = async () => {
    try {
      const res = await fetch("/api/customers");
      const json = await res.json();
      if (json.success) {
        setGlobalStats(json.stats);
      }
    } catch (err) {
      console.error("Error fetching global customers stats:", err);
    }
  };

  // Fetch Ledger Transactions for a broker
  const fetchLedger = async (brokerId: number) => {
    try {
      setLedgerLoading(true);
      setSelectedTxnIds([]);
      setShowSumReport(false);
      const res = await fetch(`/api/customer-transactions?broker_id=${brokerId}`);
      const json = await res.json();
      if (json.success) {
        setLedgerTxns(json.data);
      } else {
        alert(json.error || "Failed to load ledger transactions.");
      }
    } catch (err: any) {
      alert(err.message || "Network error loading ledger.");
    } finally {
      setLedgerLoading(false);
    }
  };

  // Fetch Stock Config for bill items
  const fetchStockConfig = async () => {
    try {
      const res = await fetch("/api/stock");
      const json = await res.json();
      if (json.success) {
        setCategories(json.categories);
        // Fetch all goods lists
        const list: StockGood[] = [];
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
        setGoods(list);
        if (list.length > 0) {
          setCartGoods(list[0].good_name);
        }
      }
    } catch (err) {
      console.error("Error loading stock categories:", err);
    }
  };

  useEffect(() => {
    fetchBrokers();
    fetchGlobalStats();
  }, []);

  // Handle selected broker
  const handleBrokerSelect = (broker: Broker) => {
    setSelectedBroker(broker);
    fetchLedger(broker.broker_id);
  };

  const handleBackToDirectory = () => {
    setSelectedBroker(null);
    setLedgerTxns([]);
    fetchBrokers();
    fetchGlobalStats();
  };

  // Add Broker Submit
  const handleAddBroker = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly) return;
    const name = newBrokerName.trim();
    if (!name) return;

    try {
      const res = await fetch("/api/brokers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ broker_name: name }),
      });
      const json = await res.json();
      if (json.success) {
        setNewBrokerName("");
        setShowAddBroker(false);
        fetchBrokers();
      } else {
        alert(json.error || "Failed to add broker.");
      }
    } catch (err: any) {
      alert(err.message || "Network failure.");
    }
  };

  // Cart Management
  const addToCart = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cartGoods || !cartBags || Number(cartBags) <= 0 || !cartQty || Number(cartQty) <= 0 || !cartRate || Number(cartRate) <= 0) {
      return alert("Good type, bags, quantity, and rate are required and must be positive.");
    }

    // Default bag rates
    const isArecanut = goods.find(g => g.good_name === cartGoods)?.category_name === "Arecanut";
    const defaultBagRate = isArecanut ? 20 : 5;
    const actualBagRate = cartBagRate !== "" ? Number(cartBagRate) : defaultBagRate;
    const freight = cartFreight !== "" ? Number(cartFreight) : 0;

    const lineTotal = Number(cartBags) * actualBagRate + Number(cartQty) * Number(cartRate) + freight;

    const item: CartItem = {
      goods: cartGoods,
      bags: Number(cartBags),
      bag_rate: actualBagRate,
      qty: Number(cartQty),
      rate: Number(cartRate),
      freight,
      collection_point: cartLocation,
      line_total: lineTotal,
    };

    setCart([...cart, item]);
    // Reset item fields
    setCartBags("");
    setCartBagRate("");
    setCartQty("");
    setCartRate("");
    setCartFreight("");
  };

  const removeCartItem = (idx: number) => {
    setCart(cart.filter((_, i) => i !== idx));
  };

  // Submit master bill
  const handleSaveBill = async () => {
    if (isReadOnly || !selectedBroker) return;
    if (!billCustomer.trim() || cart.length === 0) {
      return alert("Customer name and at least one bill item line are required.");
    }

    const grandTotal = cart.reduce((sum, item) => sum + item.line_total, 0);

    const payload = {
      broker_id: selectedBroker.broker_id,
      customer_name: billCustomer.trim(),
      date: billDate,
      type_of_goods: Array.from(new Set(cart.map(i => i.goods))).join(", "),
      bags: cart.reduce((sum, item) => sum + item.bags, 0),
      quantity: cart.reduce((sum, item) => sum + item.qty, 0),
      rate: cart[0].rate, // main representative rate
      total_amount: grandTotal,
      payment_method: "Cash",
      interest_rate_pct: billIntRateVal !== "" ? Number(billIntRateVal) : 24.333, // Default SP Spices 24.333% daily
      discount_pct: billDiscVal !== "" ? Number(billDiscVal) : 0,
      grace_days: billGraceVal !== "" ? Number(billGraceVal) : 0,
      bill_sent: billSentVal !== "" ? Number(billSentVal) : null,
      items: cart,
    };

    try {
      const res = await fetch("/api/customer-transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const json = await res.json();
      if (json.success) {
        setShowAddBill(false);
        setBillCustomer("");
        setCart([]);
        setBillSentVal("");
        setBillDiscVal("");
        setBillIntRateVal("");
        setBillGraceVal("");
        fetchLedger(selectedBroker.broker_id);
        if (json.warnings && json.warnings.length > 0) {
          alert(`Saved with Warnings:\n${json.warnings.join("\n")}`);
        }
      } else {
        alert(json.error || "Failed to save bill.");
      }
    } catch (err: any) {
      alert(err.message || "Network error saving bill.");
    }
  };

  // Calculate settlement on the fly
  const handleOpenCalculate = async (txn: CustomerTxn) => {
    setCalculatingTxn(txn);
    setSettlementData(null);
    setCalcLoading(true);

    try {
      const res = await fetch(`/api/customer-transactions/${txn.transaction_id}/calculate`);
      const json = await res.json();
      if (json.success) {
        setSettlementData(json.data);
      } else {
        alert(json.error || "Failed to compute settlement details.");
      }
    } catch (err: any) {
      alert(err.message || "Network error loading calculation.");
    } finally {
      setCalcLoading(false);
    }
  };

  // Lock settlement to database
  const handleLockSettlement = async () => {
    if (!calculatingTxn || !settlementData || isReadOnly || !selectedBroker) return;

    const payload = {
      action: "lock-settlement",
      final_settlement: settlementData.final_balance_due,
      interest_amount: settlementData.total_interest,
      discount_amount: settlementData.discount_amount,
      brokerage_amount: settlementData.brokerage_amount,
      days_overdue: settlementData.days_overdue,
    };

    try {
      const res = await fetch(`/api/customer-transactions/${calculatingTxn.transaction_id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const json = await res.json();
      if (json.success) {
        setCalculatingTxn(null);
        setSettlementData(null);
        fetchLedger(selectedBroker.broker_id);
        alert("Settlement interest statements locked in successfully.");
      } else {
        alert(json.error || "Failed to lock settlement.");
      }
    } catch (err: any) {
      alert(err.message || "Network error.");
    }
  };

  // Record manual customer payment
  const handleOpenPayment = (txn: CustomerTxn) => {
    setPayingTxn(txn);
    setPmtAmount(txn.total_amount - txn.payment_received); // Default to full outstanding
    setPmtDate(new Date().toISOString().split("T")[0]);
    setPmtMethod("Cash");
    setPmtChequeNum("");
    setPmtChequeDate("");
    setPmtFirm("SP Spices");
    setPmtNote("");
  };

  const handleSavePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingTxn || !pmtAmount || Number(pmtAmount) <= 0 || isReadOnly || !selectedBroker) return;

    const payload = {
      payment_date: pmtDate,
      amount: Number(pmtAmount),
      method: pmtMethod,
      note: pmtNote,
      cheque_number: pmtMethod === "Cheque" ? pmtChequeNum : null,
      cheque_date: pmtMethod === "Cheque" && pmtChequeDate ? pmtChequeDate : null,
      deposit_firm: pmtMethod === "Cheque" || pmtMethod === "Bank Transfer" ? pmtFirm : null,
    };

    try {
      const res = await fetch(`/api/customer-transactions/${payingTxn.transaction_id}/payments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const json = await res.json();
      if (json.success) {
        // Reset states
        setPayingTxn(null);
        fetchLedger(selectedBroker.broker_id);
      } else {
        alert(json.error || "Failed to add payment.");
      }
    } catch (err: any) {
      alert(err.message || "Network error adding payment.");
    }
  };

  // Edit fields
  const handleOpenEdit = (txn: CustomerTxn) => {
    setEditingTxn(txn);
    setEditCustomer(txn.customer_name);
    setEditDate(txn.date.split("T")[0]);
    setEditDisc(txn.discount_pct);
    setEditIntRate(txn.interest_rate_pct);
    setEditGrace(txn.grace_days);
    setEditBillSent(txn.bill_sent || "");
  };

  const handleSaveEdit = async () => {
    if (!editingTxn || isReadOnly || !selectedBroker) return;

    const payload = {
      customer_name: editCustomer,
      date: editDate,
      discount_pct: editDisc,
      interest_rate_pct: editIntRate,
      grace_days: editGrace,
      bill_sent: editBillSent === "" ? null : Number(editBillSent),
    };

    try {
      const res = await fetch(`/api/customer-transactions/${editingTxn.transaction_id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const json = await res.json();
      if (json.success) {
        setEditingTxn(null);
        fetchLedger(selectedBroker.broker_id);
      } else {
        alert(json.error || "Failed to update transaction details.");
      }
    } catch (err: any) {
      alert(err.message || "Network error updating transaction.");
    }
  };

  // Delete transaction
  const handleDeleteTxn = async (txnId: number) => {
    if (isReadOnly || !selectedBroker) return;
    if (!confirm("Are you sure you want to delete this invoice? This will delete all payments and reverse the stock deductions across collection locations!")) return;

    try {
      const res = await fetch(`/api/customer-transactions/${txnId}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (json.success) {
        fetchLedger(selectedBroker.broker_id);
        if (json.warnings && json.warnings.length > 0) {
          alert(`Warning details:\n${json.warnings.join("\n")}`);
        }
      } else {
        alert(json.error || "Failed to delete transaction.");
      }
    } catch (err: any) {
      alert(err.message || "Network error deleting transaction.");
    }
  };

  // Sum Selected Trigger
  const handleTriggerSum = () => {
    if (selectedTxnIds.length === 0) return;
    const selected = ledgerTxns.filter(t => selectedTxnIds.includes(t.transaction_id));

    // Check if any selected bills are NOT calculated yet
    const uncalculated = selected.filter(t => t.calc_status === "Pending");
    if (uncalculated.length > 0) {
      return alert(`Cannot sum selected: ${uncalculated.length} transactions need calculation first (IDs: ${uncalculated.map(t=>`#${t.transaction_id}`).join(", ")}). Click "📐 Calculate" on them first to compute their interest.`);
    }

    const gross = selected.reduce((s, t) => s + Number(t.total_amount), 0);
    const disc = selected.reduce((s, t) => s + Number(t.discount_amount || 0), 0);
    const brok = selected.reduce((s, t) => s + Number(t.brokerage_amount || 0), 0);
    const intr = selected.reduce((s, t) => s + Number(t.interest_amount || 0), 0);
    const net = selected.reduce((s, t) => s + Number(t.final_settlement || 0), 0);

    setSumReportData({
      count: selected.length,
      gross,
      disc,
      brok,
      intr,
      net,
      txns: selected,
    });
    setShowSumReport(true);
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

  // Checkbox management
  const toggleSelectTxn = (id: number) => {
    if (selectedTxnIds.includes(id)) {
      setSelectedTxnIds(selectedTxnIds.filter(t => t !== id));
    } else {
      setSelectedTxnIds([...selectedTxnIds, id]);
    }
  };

  const selectAllTxns = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.checked) {
      setSelectedTxnIds(filteredTxns.map(t => t.transaction_id));
    } else {
      setSelectedTxnIds([]);
    }
  };

  // Filtering Ledger items
  const filteredTxns = ledgerTxns.filter((txn) => {
    const matchesSearch = txn.customer_name.toLowerCase().includes(custSearch.toLowerCase()) ||
                          txn.type_of_goods.toLowerCase().includes(custSearch.toLowerCase());
    
    let matchesDate = true;
    if (dateFilter === "Single Date") {
      matchesDate = txn.date.split("T")[0] === singleDate;
    } else if (dateFilter === "Date Range") {
      const d = txn.date.split("T")[0];
      matchesDate = d >= startDate && d <= endDate;
    } else if (dateFilter === "Payment Due") {
      matchesDate = txn.payment_status !== "Paid";
    }

    return matchesSearch && matchesDate;
  });

  const getStatusBadgeClass = (status: string) => {
    switch (status) {
      case "Paid":
        return "bg-emerald-950/40 text-emerald-400 border border-emerald-900/60";
      case "Partial":
        return "bg-amber-950/40 text-amber-400 border border-amber-900/60";
      default:
        return "bg-red-950/40 text-red-400 border border-red-900/60";
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {/* ────────────────────────────────────────────────────────
          SCREEN 1: BROKER DIRECTORY (HOME)
         ──────────────────────────────────────────────────────── */}
      {!selectedBroker && (
        <div className="flex flex-col gap-6">
          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#2a2820] pb-6">
            <div className="flex flex-col gap-1">
              <h1 className="font-serif text-3xl font-bold tracking-tight text-[#e0d8c8]">
                Customer Payments
              </h1>
              <p className="text-xs text-[#8a8070] font-medium tracking-wide uppercase">
                Customer invoice accounts grouped by broker agents
              </p>
            </div>

            {!isReadOnly && (
              <button
                onClick={() => setShowAddBroker(!showAddBroker)}
                className="h-10 px-5 rounded-lg gold-gradient-bg hover:brightness-105 text-xs font-semibold uppercase tracking-wider text-[#0f0e0c] transition-all flex items-center justify-center cursor-pointer"
              >
                ＋ Add Broker Agent
              </button>
            )}
          </div>

          {/* Add Broker Overlay */}
          {showAddBroker && !isReadOnly && (
            <div className="glass-panel border border-[#e8c97e]/20 rounded-xl p-5 animate-[fadeIn_0.2s_ease_out]">
              <h3 className="font-serif text-sm font-bold text-[#e8c97e] mb-3 uppercase tracking-wider">
                Create Broker Agent Profile
              </h3>
              <form onSubmit={handleAddBroker} className="flex flex-col sm:flex-row gap-3">
                <input
                  type="text"
                  required
                  placeholder="e.g. Ramesh Chandra & Sons"
                  value={newBrokerName}
                  onChange={(e) => setNewBrokerName(e.target.value)}
                  className="premium-input flex-1 focus:outline-none"
                />
                <div className="flex gap-2">
                  <button
                    type="submit"
                    className="px-5 py-2.5 rounded-lg gold-gradient-bg text-[#0f0e0c] text-xs font-bold uppercase tracking-wider hover:brightness-105 active:scale-[0.98] transition-all cursor-pointer"
                  >
                    Save Broker
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAddBroker(false)}
                    className="px-4 py-2.5 rounded-lg border border-[#2a2820] hover:bg-[#181610] text-[#8a8070] text-xs font-bold uppercase tracking-wider transition-all cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Global Stats */}
          {globalStats && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-[#181610] border border-[#2a2820] rounded-xl p-4 flex flex-col gap-1">
                <span className="text-[10px] font-bold text-[#8a8070] uppercase tracking-wider">Broker Agents</span>
                <span className="text-xl font-bold text-[#e0d8c8]">{brokers.length}</span>
              </div>
              <div className="bg-[#181610] border border-[#2a2820] rounded-xl p-4 flex flex-col gap-1">
                <span className="text-[10px] font-bold text-[#8a8070] uppercase tracking-wider">Total Sales Billed</span>
                <span className="text-xl font-bold gold-gradient-text">{fmtINR(globalStats.global_billed)}</span>
              </div>
              <div className="bg-[#181610] border border-[#2a2820] rounded-xl p-4 flex flex-col gap-1">
                <span className="text-[10px] font-bold text-[#8a8070] uppercase tracking-wider">Collected Dues</span>
                <span className="text-xl font-bold text-[#8dd87a]">{fmtINR(globalStats.global_received)}</span>
              </div>
              <div className="bg-[#181610] border border-[#2a2820] rounded-xl p-4 flex flex-col gap-1">
                <span className="text-[10px] font-bold text-[#8a8070] uppercase tracking-wider">Outstanding Dues</span>
                <span className={`text-xl font-bold ${globalStats.global_balance > 0 ? "text-[#ff5555]" : "text-[#8dd87a]"}`}>
                  {fmtINR(globalStats.global_balance)}
                </span>
              </div>
            </div>
          )}

          {/* Search */}
          <div className="relative">
            <input
              type="text"
              placeholder="🔍 Search broker profiles..."
              value={dirSearch}
              onChange={(e) => setDirSearch(e.target.value)}
              className="premium-input w-full focus:outline-none py-3"
            />
          </div>

          {/* Broker Directory grid */}
          {dirLoading ? (
            <div className="flex flex-col items-center justify-center py-20">
              <div className="w-8 h-8 border-2 border-[#e8c97e] border-t-transparent rounded-full animate-spin mb-3" />
              <p className="text-xs text-[#8a8070] font-medium tracking-widest uppercase animate-pulse">Loading Directory...</p>
            </div>
          ) : brokers.length === 0 ? (
            <div className="bg-[#181610] border border-[#2a2820] rounded-2xl p-16 text-center text-[#8a8070]">
              <span className="text-4xl block mb-3">💼</span>
              <p className="font-serif text-lg text-[#e8c97e] mb-1">No broker profiles found</p>
              <p className="text-xs">Create a new broker agent profile to get started.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {brokers
                .filter(b => b.broker_name.toLowerCase().includes(dirSearch.toLowerCase()))
                .map((broker) => (
                  <div
                    key={broker.broker_id}
                    onClick={() => handleBrokerSelect(broker)}
                    className="bg-[#181610] border border-[#2a2820] hover:border-[#e8c97e]/40 rounded-xl p-5 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 transition-all duration-200 cursor-pointer group"
                  >
                    <div className="flex flex-col gap-1.5">
                      <h3 className="font-serif font-bold text-lg text-[#e0d8c8] group-hover:text-[#e8c97e] transition-all">
                        {broker.broker_name}
                        {broker.overdue_count > 0 && (
                          <span className="ml-3 text-[9px] px-2 py-0.5 rounded-full font-bold uppercase bg-red-950/40 text-red-400 border border-red-900/40">
                            🔴 {broker.overdue_count} Overdue
                          </span>
                        )}
                      </h3>
                      <div className="flex items-center gap-4 text-[10px] text-[#8a8070] uppercase font-bold tracking-wide">
                        <span>{broker.total_bills} bills</span>
                        <span className="text-[#8dd87a]">{fmtINR(broker.total_received)} Paid</span>
                      </div>
                    </div>
                    <div className="flex flex-col items-start sm:items-end gap-0.5 pt-3 sm:pt-0 border-t border-[#2a2820] sm:border-t-0 shrink-0 self-stretch sm:self-auto">
                      <span className="text-[9px] font-bold text-[#5a5448] uppercase tracking-wider">Oustanding</span>
                      <span className={`text-base font-bold ${broker.balance > 0 ? "text-[#ff5555]" : "text-[#8dd87a]"}`}>
                        {fmtINR(broker.balance)}
                      </span>
                    </div>
                  </div>
                ))}
            </div>
          )}
        </div>
      )}

      {/* ────────────────────────────────────────────────────────
          SCREEN 2: BROKER LEDGER SHEET
         ──────────────────────────────────────────────────────── */}
      {selectedBroker && (
        <div className="flex flex-col gap-6 animate-[fadeIn_0.25s_ease_out]">
          {/* Header back button & details */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#2a2820] pb-6">
            <div className="flex flex-col gap-1.5">
              <button
                onClick={handleBackToDirectory}
                className="w-max text-xs font-semibold text-[#e8c97e] hover:text-[#f5e3b5] flex items-center gap-1.5 cursor-pointer uppercase tracking-wider"
              >
                ← Back to Brokers
              </button>
              <h1 className="font-serif text-3xl font-bold tracking-tight text-[#e0d8c8] mt-2">
                {selectedBroker.broker_name}
              </h1>
              <p className="text-xs text-[#8a8070] font-medium tracking-wide uppercase">
                Customer sales and calculations ledger
              </p>
            </div>

            {/* Sum stats bar for current broker */}
            <div className="flex bg-[#13120e] p-3 border border-[#2a2820] rounded-xl self-start sm:self-auto gap-5 shrink-0 text-right">
              <div>
                <div className="text-[9px] font-bold text-[#8a8070] uppercase tracking-wider">Gross Billed</div>
                <div className="text-sm font-bold text-[#e8c97e]">
                  {fmtINR(ledgerTxns.reduce((s, t) => s + Number(t.total_amount), 0))}
                </div>
              </div>
              <div>
                <div className="text-[9px] font-bold text-[#8a8070] uppercase tracking-wider">Collected</div>
                <div className="text-sm font-bold text-[#8dd87a]">
                  {fmtINR(ledgerTxns.reduce((s, t) => s + Number(t.payment_received), 0))}
                </div>
              </div>
              <div>
                <div className="text-[9px] font-bold text-[#8a8070] uppercase tracking-wider">Open Dues</div>
                <div className="text-sm font-bold text-[#ff5555]">
                  {fmtINR(ledgerTxns.reduce((s, t) => s + (Number(t.total_amount) - Number(t.payment_received)), 0))}
                </div>
              </div>
            </div>
          </div>

          {/* Action row controls */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex flex-col sm:flex-row gap-3 flex-1 max-w-xl">
              <input
                type="text"
                placeholder="🔍 Search customer name..."
                value={custSearch}
                onChange={(e) => setCustSearch(e.target.value)}
                className="premium-input flex-1 focus:outline-none"
              />
              <select
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value as any)}
                className="premium-input focus:outline-none"
              >
                <option value="All">All Dates</option>
                <option value="Single Date">Single Date</option>
                <option value="Date Range">Date Range</option>
                <option value="Payment Due">Payment Due</option>
              </select>
            </div>

            <div className="flex gap-2">
              <button
                disabled={selectedTxnIds.length === 0}
                onClick={handleTriggerSum}
                className="h-10 px-4 rounded-lg border border-[#e8c97e]/20 hover:bg-[#e8c97e]/10 text-xs font-bold uppercase tracking-wider text-[#e8c97e] transition-all flex items-center justify-center cursor-pointer gap-1.5 disabled:opacity-40 disabled:pointer-events-none"
              >
                Σ Sum Selected ({selectedTxnIds.length})
              </button>

              {!isReadOnly && (
                <button
                  onClick={async () => {
                    await fetchStockConfig();
                    setCart([]);
                    setShowAddBill(true);
                  }}
                  className="h-10 px-5 rounded-lg gold-gradient-bg hover:brightness-105 text-xs font-bold uppercase tracking-wider text-[#0f0e0c] transition-all flex items-center justify-center cursor-pointer gap-1.5"
                >
                  ＋ Log New Bill
                </button>
              )}
            </div>
          </div>

          {/* Additional Filter Panels */}
          {dateFilter === "Single Date" && (
            <div className="flex gap-3 bg-[#181610] p-4 border border-[#2a2820] rounded-xl self-start">
              <div className="flex flex-col gap-1">
                <label className="text-[9px] font-bold text-[#8a8070] uppercase">Selected Date</label>
                <input type="date" value={singleDate} onChange={(e) => setSingleDate(e.target.value)} className="premium-input py-1 text-xs" />
              </div>
            </div>
          )}
          {dateFilter === "Date Range" && (
            <div className="flex gap-4 bg-[#181610] p-4 border border-[#2a2820] rounded-xl self-start items-end">
              <div className="flex flex-col gap-1">
                <label className="text-[9px] font-bold text-[#8a8070] uppercase">Start Date</label>
                <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="premium-input py-1 text-xs" />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-[9px] font-bold text-[#8a8070] uppercase">End Date</label>
                <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="premium-input py-1 text-xs" />
              </div>
            </div>
          )}

          {/* Batch sum report overlay */}
          {showSumReport && sumReportData && (
            <div className="glass-panel border border-[#e8c97e]/20 rounded-xl p-5 flex flex-col gap-4 animate-[fadeIn_0.2s_ease_out]">
              <div className="flex justify-between items-center border-b border-[#2a2820] pb-3">
                <h3 className="font-serif text-sm font-bold text-[#e8c97e] uppercase tracking-wider">
                  📊 Batch Settlement Summary — {sumReportData.count} transactions
                </h3>
                <button onClick={() => setShowSumReport(false)} className="text-xs text-[#8a8070] hover:text-[#e0d8c8] font-bold">Close ✕</button>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 bg-[#13120e] p-4 border border-[#2a2820] rounded-xl">
                <div className="flex flex-col gap-0.5">
                  <span className="text-[9px] font-bold text-[#8a8070] uppercase">Gross Billed</span>
                  <span className="text-sm font-bold text-[#e0d8c8]">{fmtINR(sumReportData.gross)}</span>
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="text-[9px] font-bold text-[#8a8070] uppercase">Discount</span>
                  <span className="text-sm font-bold text-[#ff5555]">{fmtINR(sumReportData.disc)}</span>
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="text-[9px] font-bold text-[#8a8070] uppercase">Brokerage (1%)</span>
                  <span className="text-sm font-bold text-[#ff5555]">{fmtINR(sumReportData.brok)}</span>
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="text-[9px] font-bold text-[#8a8070] uppercase">Interest</span>
                  <span className="text-sm font-bold text-[#8dd87a]">{fmtINR(sumReportData.intr)}</span>
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="text-[9px] font-bold text-[#8a8070] uppercase">Net Due Settlement</span>
                  <span className="text-base font-bold gold-gradient-text">{fmtINR(sumReportData.net)}</span>
                </div>
              </div>

              {/* Printable Table breakdown */}
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse premium-table">
                  <thead>
                    <tr className="bg-[#13120e] text-[#8a8070]">
                      <th>Customer Name</th>
                      <th>Date</th>
                      <th>Goods</th>
                      <th className="text-right">Billed Amt</th>
                      <th className="text-right">Discount</th>
                      <th className="text-right">Brokerage</th>
                      <th className="text-right">Accrued Int.</th>
                      <th className="text-right">Settlement Due</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sumReportData.txns.map((t: CustomerTxn) => (
                      <tr key={t.transaction_id}>
                        <td className="font-bold text-[#e0d8c8]">{t.customer_name}</td>
                        <td>{fmtDate(t.date)}</td>
                        <td>{t.type_of_goods}</td>
                        <td className="text-right">{fmtINR(t.total_amount)}</td>
                        <td className="text-right text-[#ff5555]">{fmtINR(t.discount_amount)}</td>
                        <td className="text-right text-[#ff5555]">{fmtINR(t.brokerage_amount)}</td>
                        <td className="text-right text-[#8dd87a]">{fmtINR(t.interest_amount)}</td>
                        <td className="text-right font-bold gold-gradient-text">{fmtINR(t.final_settlement || 0)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Main running ledger table */}
          <div className="bg-[#181610] border border-[#2a2820] rounded-2xl overflow-hidden shadow-2xl relative">
            {ledgerLoading ? (
              <div className="flex flex-col items-center justify-center py-20">
                <div className="w-8 h-8 border-2 border-[#e8c97e] border-t-transparent rounded-full animate-spin mb-3" />
                <p className="text-xs text-[#8a8070] font-medium tracking-widest uppercase animate-pulse">Loading Ledger...</p>
              </div>
            ) : filteredTxns.length === 0 ? (
              <div className="p-16 text-center text-[#8a8070]">
                <span className="text-4xl block mb-3">📋</span>
                <p className="font-serif text-lg text-[#e8c97e] mb-1">No transactions found</p>
                <p className="text-xs">Search for another customer, adjust the filter, or log a master bill.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse premium-table">
                  <thead>
                    <tr className="bg-[#13120e] text-[#8a8070]">
                      <th className="w-10 text-center">
                        <input
                          type="checkbox"
                          onChange={selectAllTxns}
                          checked={selectedTxnIds.length === filteredTxns.length && filteredTxns.length > 0}
                          className="accent-[#e8c97e]"
                        />
                      </th>
                      <th className="w-12 text-center">ID</th>
                      <th className="w-32">Customer</th>
                      <th className="w-28">Date</th>
                      <th>Goods Description</th>
                      <th className="w-28 text-right">Billed Amount</th>
                      <th className="w-20 text-center">Status</th>
                      <th className="w-28 text-right">Collected</th>
                      <th className="w-24 text-center">Calculation</th>
                      <th className="w-32 text-right">Settlement Due</th>
                      <th className="w-32 text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredTxns.map((txn) => {
                      const isChecked = selectedTxnIds.includes(txn.transaction_id);
                      const outstanding = txn.total_amount - txn.payment_received;

                      return (
                        <tr key={txn.transaction_id} className="hover:bg-[#1f1d16]/30 transition-all">
                          <td className="text-center">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => toggleSelectTxn(txn.transaction_id)}
                              className="accent-[#e8c97e]"
                            />
                          </td>
                          <td className="text-center text-[#5a5448] font-bold text-xs">#{txn.transaction_id}</td>
                          <td className="font-bold text-[#e0d8c8]">{txn.customer_name}</td>
                          <td>{fmtDate(txn.date)}</td>
                          <td className="text-xs text-[#8a8070]">{txn.type_of_goods} (bags: {txn.bags})</td>
                          <td className="text-right text-[#e0d8c8] font-semibold">{fmtINR(txn.total_amount)}</td>
                          <td className="text-center">
                            <span className={`text-[9px] px-2 py-0.5 rounded font-bold uppercase tracking-wider ${getStatusBadgeClass(txn.payment_status)}`}>
                              {txn.payment_status}
                            </span>
                          </td>
                          <td className="text-right text-[#8dd87a] font-semibold">{fmtINR(txn.payment_received)}</td>
                          <td className="text-center">
                            <span className={`text-[8px] px-2 py-0.5 rounded-full font-bold uppercase tracking-wider border ${
                              txn.calc_status === "Calculated"
                                ? "bg-emerald-950/40 text-emerald-400 border-emerald-900/60"
                                : "bg-red-950/40 text-red-400 border-red-900/60"
                            }`}>
                              {txn.calc_status === "Calculated" ? "Calculated" : "Pending"}
                            </span>
                          </td>
                          <td className="text-right font-bold text-[#e8c97e]">
                            {txn.calc_status === "Calculated" && txn.final_settlement !== null
                              ? fmtINR(txn.final_settlement)
                              : fmtINR(outstanding)}
                          </td>

                          {/* Action triggers */}
                          <td className="text-center flex items-center justify-center gap-1">
                            {/* Calculate Interest */}
                            <button
                              onClick={() => handleOpenCalculate(txn)}
                              className="px-2 py-1 bg-amber-950/40 border border-amber-900/60 text-amber-400 hover:bg-amber-900/40 text-[9px] font-bold uppercase rounded cursor-pointer"
                              title="Calculate accrued interest"
                            >
                              📐 Calc
                            </button>

                            {/* Add Payment */}
                            {!isReadOnly && txn.payment_status !== "Paid" && (
                              <button
                                onClick={() => handleOpenPayment(txn)}
                                className="px-2 py-1 bg-emerald-950/40 border border-emerald-900/60 text-emerald-400 hover:bg-emerald-900/40 text-[9px] font-bold uppercase rounded cursor-pointer"
                                title="Add payment log"
                              >
                                ＋ Pay
                              </button>
                            )}

                            {/* Edit / Delete master */}
                            {!isReadOnly && (
                              <>
                                <button onClick={() => handleOpenEdit(txn)} className="p-1 hover:bg-[#2a2820] rounded text-xs" title="Edit Master Info">
                                  ✏️
                                </button>
                                <button onClick={() => handleDeleteTxn(txn.transaction_id)} className="p-1 hover:bg-red-950/40 rounded text-xs" title="Delete Sale & Reverse Stock">
                                  🗑️
                                </button>
                              </>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ────────────────────────────────────────────────────────
          LOG NEW BILL MODAL
         ──────────────────────────────────────────────────────── */}
      {showAddBill && selectedBroker && !isReadOnly && (
        <div className="fixed inset-0 z-50 bg-[#0f0e0c]/80 backdrop-blur-sm flex items-center justify-center p-4 animate-[fadeIn_0.15s_ease_out]">
          <div className="glass-panel border border-[#e8c97e]/25 rounded-2xl w-full max-w-4xl overflow-hidden shadow-2xl relative flex flex-col max-h-[90vh]">
            {/* Header */}
            <div className="bg-[#13120e] px-6 py-4 border-b border-[#2a2820] flex items-center justify-between">
              <h3 className="font-serif text-lg font-bold text-[#e8c97e] uppercase tracking-wide">
                📋 Log Master Invoice Bill — {selectedBroker.broker_name}
              </h3>
              <button onClick={() => setShowAddBill(false)} className="text-[#8a8070] hover:text-[#e0d8c8] text-sm font-semibold p-1">✕</button>
            </div>

            {/* Content splits into Master info vs Goods items */}
            <div className="p-6 flex-1 overflow-y-auto flex flex-col lg:flex-row gap-6">
              {/* Left Column: Master invoice parameters */}
              <div className="flex flex-col gap-4 lg:w-1/3 border-r border-[#2a2820] lg:pr-6">
                <h4 className="font-serif text-xs font-bold text-[#e8c97e] uppercase tracking-wider">Bill Parameters</h4>

                <div className="flex flex-col gap-1">
                  <label className="text-[10px] text-[#8a8070] font-bold uppercase">Customer Name</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Maruti Trading Co."
                    value={billCustomer}
                    onChange={(e) => setBillCustomer(e.target.value)}
                    className="premium-input w-full focus:outline-none"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-[10px] text-[#8a8070] font-bold uppercase">Bill Date</label>
                  <input
                    type="date"
                    required
                    value={billDate}
                    onChange={(e) => setBillDate(e.target.value)}
                    className="premium-input w-full focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="flex flex-col gap-1">
                    <label className="text-[9px] text-[#8a8070] font-bold uppercase">Daily Int. Rate %</label>
                    <input
                      type="number"
                      step="0.001"
                      placeholder="24.333"
                      value={billIntRateVal}
                      onChange={(e) => setBillIntRateVal(e.target.value === "" ? "" : Number(e.target.value))}
                      className="premium-input w-full focus:outline-none"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="text-[9px] text-[#8a8070] font-bold uppercase">Discount %</label>
                    <input
                      type="number"
                      step="0.1"
                      placeholder="0"
                      value={billDiscVal}
                      onChange={(e) => setBillDiscVal(e.target.value === "" ? "" : Number(e.target.value))}
                      className="premium-input w-full focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="flex flex-col gap-1">
                    <label className="text-[9px] text-[#8a8070] font-bold uppercase">Grace Days</label>
                    <input
                      type="number"
                      placeholder="0"
                      value={billGraceVal}
                      onChange={(e) => setBillGraceVal(e.target.value === "" ? "" : Number(e.target.value))}
                      className="premium-input w-full focus:outline-none"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="text-[9px] text-[#8a8070] font-bold uppercase">Bill Sent (₹)</label>
                    <input
                      type="number"
                      step="0.01"
                      placeholder="Optional match limit"
                      value={billSentVal}
                      onChange={(e) => setBillSentVal(e.target.value === "" ? "" : Number(e.target.value))}
                      className="premium-input w-full focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Right Column: Goods nesting cart */}
              <div className="flex-1 flex flex-col gap-4">
                <h4 className="font-serif text-xs font-bold text-[#e8c97e] uppercase tracking-wider">Goods Cart Items</h4>

                {/* Inline item adder form */}
                <form onSubmit={addToCart} className="bg-[#13120e] border border-[#2a2820] rounded-xl p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
                  <div className="flex flex-col gap-1 sm:col-span-2">
                    <label className="text-[9px] text-[#8a8070] font-bold uppercase">Good Item</label>
                    <select
                      value={cartGoods}
                      onChange={(e) => setCartGoods(e.target.value)}
                      className="premium-input w-full focus:outline-none"
                    >
                      {goods.map((g) => (
                        <option key={g.good_id} value={g.good_name}>
                          {g.good_name} ({g.category_name})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="text-[9px] text-[#8a8070] font-bold uppercase">Bags</label>
                    <input
                      type="number"
                      required
                      placeholder="0"
                      value={cartBags}
                      onChange={(e) => setCartBags(e.target.value === "" ? "" : Number(e.target.value))}
                      className="premium-input w-full focus:outline-none"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="text-[9px] text-[#8a8070] font-bold uppercase">Price / Bag (₹)</label>
                    <input
                      type="number"
                      placeholder="Areca:20 / Pepper:5"
                      value={cartBagRate}
                      onChange={(e) => setCartBagRate(e.target.value === "" ? "" : Number(e.target.value))}
                      className="premium-input w-full focus:outline-none"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="text-[9px] text-[#8a8070] font-bold uppercase">Quantity (Kg)</label>
                    <input
                      type="number"
                      step="0.1"
                      required
                      placeholder="Kg Weight"
                      value={cartQty}
                      onChange={(e) => setCartQty(e.target.value === "" ? "" : Number(e.target.value))}
                      className="premium-input w-full focus:outline-none"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="text-[9px] text-[#8a8070] font-bold uppercase">Rate (₹/Kg)</label>
                    <input
                      type="number"
                      step="0.01"
                      required
                      placeholder="0.00"
                      value={cartRate}
                      onChange={(e) => setCartRate(e.target.value === "" ? "" : Number(e.target.value))}
                      className="premium-input w-full focus:outline-none"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="text-[9px] text-[#8a8070] font-bold uppercase">Freight (₹)</label>
                    <input
                      type="number"
                      placeholder="0"
                      value={cartFreight}
                      onChange={(e) => setCartFreight(e.target.value === "" ? "" : Number(e.target.value))}
                      className="premium-input w-full focus:outline-none"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="text-[9px] text-[#8a8070] font-bold uppercase">Collection Loc</label>
                    <select
                      value={cartLocation}
                      onChange={(e) => setCartLocation(e.target.value as any)}
                      className="premium-input w-full focus:outline-none"
                    >
                      <option value="Shop">Shop</option>
                      <option value="Transport">Transport</option>
                      <option value="Anandpuri">Anandpuri</option>
                    </select>
                  </div>

                  <div className="sm:col-span-4 flex justify-end">
                    <button
                      type="submit"
                      className="px-4 py-2 border border-[#e8c97e]/20 text-[#e8c97e] hover:bg-[#e8c97e]/10 text-xs font-bold uppercase tracking-wider rounded-lg transition-all cursor-pointer"
                    >
                      ＋ Add Item Line
                    </button>
                  </div>
                </form>

                {/* Cart list table */}
                <div className="bg-[#181610] border border-[#2a2820] rounded-xl flex-1 overflow-hidden min-h-[150px] flex flex-col">
                  {cart.length === 0 ? (
                    <div className="flex-1 flex flex-col items-center justify-center text-[#5a5448] text-xs p-6">
                      Cart is empty. Add item lines above.
                    </div>
                  ) : (
                    <div className="overflow-y-auto flex-1 max-h-[250px]">
                      <table className="w-full text-left text-xs border-collapse premium-table">
                        <thead>
                          <tr className="bg-[#13120e]">
                            <th>Item Name</th>
                            <th>Deduction Loc</th>
                            <th>Details</th>
                            <th className="text-right">Line Total</th>
                            <th className="w-12 text-center"></th>
                          </tr>
                        </thead>
                        <tbody>
                          {cart.map((item, idx) => (
                            <tr key={idx}>
                              <td className="font-bold text-[#e0d8c8]">{item.goods}</td>
                              <td>
                                <span className="bg-zinc-950/40 text-zinc-400 border border-zinc-900/60 px-1.5 py-0.5 rounded text-[9px] font-bold uppercase">
                                  {item.collection_point}
                                </span>
                              </td>
                              <td className="text-[10px] text-[#8a8070]">
                                {item.bags} bags x {fmtINR(item.bag_rate)} + {item.qty} Kg x {fmtINR(item.rate)}
                                {item.freight > 0 && ` + Freight ${fmtINR(item.freight)}`}
                              </td>
                              <td className="text-right font-bold text-[#e0d8c8]">{fmtINR(item.line_total)}</td>
                              <td className="text-center">
                                <button onClick={() => removeCartItem(idx)} className="text-[#ff5555] hover:text-[#ff8080] font-bold text-sm">✕</button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {/* Grand total banner */}
                  {cart.length > 0 && (
                    <div className="bg-[#13120e] border-t border-[#2a2820] p-4 flex justify-between items-center">
                      <span className="text-[10px] font-bold text-[#8a8070] uppercase">Invoice Total Tally</span>
                      <span className="text-lg font-bold gold-gradient-text">
                        {fmtINR(cart.reduce((sum, item) => sum + item.line_total, 0))}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="bg-[#13120e] px-6 py-4 border-t border-[#2a2820] flex justify-between items-center shrink-0">
              <button
                type="button"
                onClick={() => setCart([])}
                disabled={cart.length === 0}
                className="px-4 py-2 border border-[#ff5555]/20 hover:bg-[#ff5555]/10 text-[#ff5555] text-xs font-bold uppercase tracking-wider rounded-lg transition-all cursor-pointer disabled:opacity-40"
              >
                Clear Cart
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddBill(false)}
                  className="px-4 py-2 border border-[#2a2820] hover:bg-[#181610] text-[#8a8070] text-xs font-bold uppercase tracking-wider rounded-lg transition-all cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  disabled={!billCustomer.trim() || cart.length === 0}
                  onClick={handleSaveBill}
                  className="px-5 py-2.5 gold-gradient-bg text-[#0f0e0c] text-xs font-bold uppercase tracking-wider rounded-lg hover:brightness-105 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-40 disabled:pointer-events-none"
                >
                  💾 Save Master Invoice
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ────────────────────────────────────────────────────────
          INTERACTIVE INTEREST CALCULATOR TIMELINE MODAL
         ──────────────────────────────────────────────────────── */}
      {calculatingTxn && (
        <div className="fixed inset-0 z-50 bg-[#0f0e0c]/80 backdrop-blur-sm flex items-center justify-center p-4 animate-[fadeIn_0.15s_ease_out]">
          <div className="glass-panel border border-[#e8c97e]/25 rounded-2xl w-full max-w-3xl overflow-hidden shadow-2xl relative flex flex-col max-h-[85vh]">
            {/* Header */}
            <div className="bg-[#13120e] px-6 py-4 border-b border-[#2a2820] flex items-center justify-between">
              <h3 className="font-serif text-lg font-bold text-[#e8c97e] uppercase tracking-wide">
                📐 Daily Interest Settlement preview
              </h3>
              <button
                onClick={() => {
                  setCalculatingTxn(null);
                  setSettlementData(null);
                }}
                className="text-[#8a8070] hover:text-[#e0d8c8] text-sm font-semibold p-1"
              >
                ✕
              </button>
            </div>

            {/* Content */}
            <div className="p-6 flex-1 overflow-y-auto flex flex-col gap-6">
              {calcLoading ? (
                <div className="flex flex-col items-center justify-center py-10">
                  <div className="w-8 h-8 border-2 border-[#e8c97e] border-t-transparent rounded-full animate-spin mb-3" />
                  <p className="text-xs text-[#8a8070] font-medium tracking-widest uppercase animate-pulse">Running Math Engine...</p>
                </div>
              ) : !settlementData ? (
                <div className="text-center text-xs text-[#8a8070]">An error occurred load calculation details.</div>
              ) : (
                <div className="flex flex-col gap-5 animate-[fadeIn_0.2s_ease_out]">
                  {/* Formula banner */}
                  <div className="bg-[#13120e] border border-[#2a2820] rounded-xl p-3 flex items-center justify-between text-[10px] font-bold text-[#8a8070] uppercase">
                    <span>Formula: I = Principal × (Rate% ÷ 100) × (Days ÷ 365)</span>
                    <span className="text-[#e8c97e]">Interest Accrual Rate: {settlementData.rate}%</span>
                  </div>

                  {/* Settlement Config details */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                    <div className="flex flex-col gap-0.5">
                      <span className="text-[9px] font-bold text-[#8a8070] uppercase">Bill Date</span>
                      <span className="font-semibold">{fmtDate(calculatingTxn.date)}</span>
                    </div>
                    <div className="flex flex-col gap-0.5">
                      <span className="text-[9px] font-bold text-[#8a8070] uppercase">Grace Period</span>
                      <span className="font-semibold">{settlementData.grace_days} days</span>
                    </div>
                    <div className="flex flex-col gap-0.5">
                      <span className="text-[9px] font-bold text-[#8a8070] uppercase">Interest Starts From</span>
                      <span className="font-semibold text-amber-400">{fmtDate(settlementData.interest_start)}</span>
                    </div>
                    <div className="flex flex-col gap-0.5">
                      <span className="text-[9px] font-bold text-[#8a8070] uppercase">Statement Date</span>
                      <span className="font-semibold text-[#8a8070]">{fmtDate(settlementData.settlement_date)}</span>
                    </div>
                  </div>

                  {/* Vertical Timeline logs */}
                  <div className="flex flex-col border-l border-[#2a2820] pl-6 ml-3 gap-6 my-2 relative">
                    {settlementData.payments.map((p, idx) => (
                      <div key={idx} className="relative">
                        {/* Timeline Node dot */}
                        <div className="absolute -left-[31px] top-1 w-2.5 h-2.5 rounded-full bg-emerald-500 border border-[#181610]" />

                        <div className="bg-[#13120e] border border-[#2a2820] rounded-xl p-4 flex flex-col gap-2">
                          <div className="flex justify-between items-start">
                            <div>
                              <span className="font-serif font-bold text-xs text-[#e8c97e]">💳 Payment Entry logged</span>
                              <span className="text-[10px] text-[#8a8070] block mt-0.5">Date: {fmtDate(p.payment_date || p.date || "")}</span>
                            </div>
                            <span className="text-sm font-bold text-emerald-400">{fmtINR(p.amount)}</span>
                          </div>

                          <div className="grid grid-cols-4 gap-2 text-[10px] border-t border-[#1a1813] pt-2 mt-1">
                            <div>
                              <span className="text-[#8a8070] block font-bold uppercase">Days from Bill</span>
                              <span>{p.days_from_start} days</span>
                            </div>
                            <div>
                              <span className="text-[#8a8070] block font-bold uppercase">Interest Days</span>
                              <span>{p.days || 0} days</span>
                            </div>
                            <div className="col-span-2">
                              <span className="text-[#8a8070] block font-bold uppercase">Accrued Interest Charge</span>
                              <span className={p.within_grace ? "text-[#8a8070]" : "text-[#ff5555] font-semibold"}>
                                {p.within_grace ? "₹0.00 (within grace)" : `+ ${fmtINR(p.interest || 0)}`}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}

                    {/* Remaining Principal Statement node */}
                    {settlementData.remaining_principal > 0 && (
                      <div className="relative">
                        <div className="absolute -left-[31px] top-1 w-2.5 h-2.5 rounded-full bg-red-400 border border-[#181610]" />

                        <div className="bg-[#181610] border border-[#2a2820] rounded-xl p-4 flex flex-col gap-2">
                          <div>
                            <span className="font-serif font-bold text-xs text-[#ff5555]">📌 Remaining Principal Balance</span>
                            <span className="text-[9px] text-[#8a8070] block mt-0.5">As of Statement date</span>
                          </div>

                          <div className="grid grid-cols-3 gap-2 text-[10px] border-t border-[#2a2820] pt-2 mt-1">
                            <div>
                              <span className="text-[#8a8070] block font-bold uppercase">Outstanding Principal</span>
                              <span className="font-semibold text-red-400">{fmtINR(settlementData.remaining_principal)}</span>
                            </div>
                            <div>
                              <span className="text-[#8a8070] block font-bold uppercase">Unpaid Interest Days</span>
                              <span>{settlementData.remaining_days} days</span>
                            </div>
                            <div>
                              <span className="text-[#8a8070] block font-bold uppercase">Interest on Remainder</span>
                              <span className="text-[#ff5555] font-semibold">+ {fmtINR(settlementData.remaining_interest)}</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Summary breakdown card */}
                  <div className="bg-[#13120e] border border-[#2a2820] rounded-2xl p-5 flex flex-col gap-2.5 shadow-xl mt-2">
                    <div className="flex justify-between items-center text-xs">
                      <span className="text-[#8a8070] uppercase font-bold">Total Bill Invoice</span>
                      <span className="font-semibold text-[#e0d8c8]">{fmtINR(settlementData.total_bill)}</span>
                    </div>
                    <div className="flex justify-between items-center text-xs text-[#ff5555]">
                      <span className="uppercase font-bold">Payments Deducted</span>
                      <span className="font-semibold">-{fmtINR(settlementData.payments.reduce((s, p)=>s+p.amount, 0))}</span>
                    </div>
                    <div className="flex justify-between items-center text-xs text-[#ff5555]">
                      <span className="uppercase font-bold">Discount ({settlementData.discount_pct}%)</span>
                      <span className="font-semibold">-{fmtINR(settlementData.discount_amount)}</span>
                    </div>
                    {settlementData.brokerage_applied && (
                      <div className="flex justify-between items-center text-xs text-[#ff5555]">
                        <span className="uppercase font-bold">Brokerage Fee (1%)</span>
                        <span className="font-semibold">-{fmtINR(settlementData.brokerage_amount)}</span>
                      </div>
                    )}
                    <div className="flex justify-between items-center text-xs text-emerald-400 border-b border-[#2a2820] pb-3 mb-1.5">
                      <span className="uppercase font-bold">Total Accrued Interest</span>
                      <span className="font-semibold">+ {fmtINR(settlementData.total_interest)}</span>
                    </div>

                    <div className="flex justify-between items-center">
                      <span className="text-xs text-[#8a8070] uppercase font-bold">Net Final Balance Due</span>
                      <span className="text-xl font-bold gold-gradient-text">{fmtINR(settlementData.final_balance_due)}</span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="bg-[#13120e] px-6 py-4 border-t border-[#2a2820] flex justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setCalculatingTxn(null);
                  setSettlementData(null);
                }}
                className="px-4 py-2 border border-[#2a2820] hover:bg-[#181610] text-[#8a8070] text-xs font-bold uppercase tracking-wider rounded-lg transition-all cursor-pointer"
              >
                Close
              </button>

              {!isReadOnly && settlementData && (
                <button
                  type="button"
                  onClick={handleLockSettlement}
                  className="px-5 py-2.5 gold-gradient-bg text-[#0f0e0c] text-xs font-bold uppercase tracking-wider rounded-lg hover:brightness-105 active:scale-[0.98] transition-all cursor-pointer"
                >
                  🔒 Save & Lock Interest Settlement
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ────────────────────────────────────────────────────────
          ADD PAYMENT MODAL
         ──────────────────────────────────────────────────────── */}
      {payingTxn && !isReadOnly && (
        <div className="fixed inset-0 z-50 bg-[#0f0e0c]/80 backdrop-blur-sm flex items-center justify-center p-4 animate-[fadeIn_0.15s_ease_out]">
          <div className="glass-panel border border-[#e8c97e]/25 rounded-2xl w-full max-w-md overflow-hidden shadow-2xl relative flex flex-col">
            <div className="bg-[#13120e] px-6 py-4 border-b border-[#2a2820] flex items-center justify-between">
              <h3 className="font-serif text-sm font-bold text-[#e8c97e] uppercase tracking-wider">
                💳 Log customer payment
              </h3>
              <button onClick={() => setPayingTxn(null)} className="text-[#8a8070] hover:text-[#e0d8c8] text-sm font-semibold p-1">✕</button>
            </div>

            <form onSubmit={handleSavePayment} className="p-6 flex flex-col gap-4">
              <div className="flex flex-col gap-1">
                <label className="text-[10px] text-[#8a8070] font-bold uppercase">Customer Name</label>
                <span className="font-serif font-bold text-base text-[#e0d8c8]">{payingTxn.customer_name}</span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <label className="text-[10px] text-[#8a8070] font-bold uppercase">Payment Date</label>
                  <input type="date" required value={pmtDate} onChange={(e) => setPmtDate(e.target.value)} className="premium-input w-full focus:outline-none" />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-[10px] text-[#8a8070] font-bold uppercase">Amount (INR)</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    min="0.01"
                    placeholder="0.00"
                    value={pmtAmount}
                    onChange={(e) => setPmtAmount(e.target.value === "" ? "" : Number(e.target.value))}
                    className="premium-input w-full focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-[10px] text-[#8a8070] font-bold uppercase">Payment Method</label>
                <select value={pmtMethod} onChange={(e) => setPmtMethod(e.target.value)} className="premium-input w-full focus:outline-none">
                  <option value="Cash">Cash (UB Book)</option>
                  <option value="Bank Transfer">Bank Transfer (Reconcile / Passbook Book)</option>
                  <option value="Cheque">Bank Cheque (Pending clearance)</option>
                </select>
              </div>

              {(pmtMethod === "Cheque" || pmtMethod === "Bank Transfer") && (
                <div className="flex flex-col gap-3 bg-[#13120e] border border-[#2a2820] rounded-xl p-3 animate-[fadeIn_0.2s_ease_out]">
                  <div className="flex flex-col gap-1">
                    <label className="text-[9px] font-bold text-[#8a8070] uppercase">Deposit Firm Book</label>
                    <select value={pmtFirm} onChange={(e) => setPmtFirm(e.target.value)} className="premium-input w-full focus:outline-none">
                      <option value="SP Spices">SP Spices</option>
                      <option value="Mukund Traders">Mukund Traders</option>
                    </select>
                  </div>

                  {pmtMethod === "Cheque" && (
                    <div className="grid grid-cols-2 gap-2">
                      <div className="flex flex-col gap-1">
                        <label className="text-[9px] font-bold text-[#8a8070] uppercase">Cheque Number</label>
                        <input type="text" required placeholder="e.g. 523140" value={pmtChequeNum} onChange={(e) => setPmtChequeNum(e.target.value)} className="premium-input w-full focus:outline-none text-xs" />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label className="text-[9px] font-bold text-[#8a8070] uppercase">Cheque Date</label>
                        <input type="date" required value={pmtChequeDate} onChange={(e) => setPmtChequeDate(e.target.value)} className="premium-input w-full focus:outline-none text-xs" />
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="flex flex-col gap-1">
                <label className="text-[10px] text-[#8a8070] font-bold uppercase">Note / Remarks (Optional)</label>
                <input type="text" placeholder="Remarks" value={pmtNote} onChange={(e) => setPmtNote(e.target.value)} className="premium-input w-full focus:outline-none" />
              </div>

              <div className="flex justify-end gap-2 mt-2">
                <button
                  type="button"
                  onClick={() => setPayingTxn(null)}
                  className="px-4 py-2 border border-[#2a2820] hover:bg-[#181610] text-[#8a8070] text-xs font-bold uppercase tracking-wider rounded-lg transition-all cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!pmtAmount || Number(pmtAmount) <= 0}
                  className="px-5 py-2.5 gold-gradient-bg text-[#0f0e0c] text-xs font-bold uppercase tracking-wider rounded-lg hover:brightness-105 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-40"
                >
                  💾 Save Payment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ────────────────────────────────────────────────────────
          EDIT MASTER DETAILS MODAL
         ──────────────────────────────────────────────────────── */}
      {editingTxn && !isReadOnly && (
        <div className="fixed inset-0 z-50 bg-[#0f0e0c]/80 backdrop-blur-sm flex items-center justify-center p-4 animate-[fadeIn_0.15s_ease_out]">
          <div className="glass-panel border border-[#e8c97e]/25 rounded-2xl w-full max-w-md overflow-hidden shadow-2xl relative flex flex-col">
            <div className="bg-[#13120e] px-6 py-4 border-b border-[#2a2820] flex items-center justify-between">
              <h3 className="font-serif text-sm font-bold text-[#e8c97e] uppercase tracking-wider">
                ✏️ Edit invoice parameters
              </h3>
              <button onClick={() => setEditingTxn(null)} className="text-[#8a8070] hover:text-[#e0d8c8] text-sm font-semibold p-1">✕</button>
            </div>

            <div className="p-6 flex flex-col gap-4">
              <div className="flex flex-col gap-1">
                <label className="text-[10px] text-[#8a8070] font-bold uppercase">Customer Name</label>
                <input type="text" required value={editCustomer} onChange={(e) => setEditCustomer(e.target.value)} className="premium-input w-full focus:outline-none" />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-[10px] text-[#8a8070] font-bold uppercase">Bill Date</label>
                <input type="date" required value={editDate} onChange={(e) => setEditDate(e.target.value)} className="premium-input w-full focus:outline-none" />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <label className="text-[10px] text-[#8a8070] font-bold uppercase">Daily Interest %</label>
                  <input type="number" step="0.001" value={editIntRate} onChange={(e) => setEditIntRate(Number(e.target.value))} className="premium-input w-full focus:outline-none" />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-[10px] text-[#8a8070] font-bold uppercase">Discount %</label>
                  <input type="number" step="0.1" value={editDisc} onChange={(e) => setEditDisc(Number(e.target.value))} className="premium-input w-full focus:outline-none" />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <label className="text-[10px] text-[#8a8070] font-bold uppercase">Grace Days</label>
                  <input type="number" value={editGrace} onChange={(e) => setEditGrace(Number(e.target.value))} className="premium-input w-full focus:outline-none" />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-[10px] text-[#8a8070] font-bold uppercase">Bill Sent Limit (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={editBillSent}
                    placeholder="Optional match limit"
                    onChange={(e) => setEditBillSent(e.target.value === "" ? "" : Number(e.target.value))}
                    className="premium-input w-full focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 mt-2">
                <button
                  type="button"
                  onClick={() => setEditingTxn(null)}
                  className="px-4 py-2 border border-[#2a2820] hover:bg-[#181610] text-[#8a8070] text-xs font-bold uppercase tracking-wider rounded-lg transition-all cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveEdit}
                  className="px-5 py-2.5 gold-gradient-bg text-[#0f0e0c] text-xs font-bold uppercase tracking-wider rounded-lg hover:brightness-105 active:scale-[0.98] transition-all cursor-pointer"
                >
                  💾 Save Changes
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
