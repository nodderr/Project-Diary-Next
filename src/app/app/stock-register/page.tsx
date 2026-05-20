"use client";

import React, { useState, useEffect } from "react";
import { useSession } from "next-auth/react";

interface LocationStock {
  bags: number;
  kg: number;
}

interface CategoryCard {
  category_id: number;
  category_name: string;
  total_goods: number;
  total_bags: number;
  total_kg: number;
  locations: Record<string, LocationStock>;
}

interface StockStats {
  total_categories: number;
  total_goods: number;
  total_bags: number;
  total_kg: number;
}

interface NegativeStock {
  good_id: number;
  good_name: string;
  category_id: number;
  category_name: string;
  location: string;
  bags: number;
  quantity_kg: number;
}

interface LevelRow {
  good_id: number;
  good_name: string;
  location: string;
  bags: number;
  quantity_kg: number;
}

interface HistoryRow {
  recorded_at: string;
  good_name: string;
  location: string;
  change_type: string;
  bags_before: number;
  bags_after: number;
  bags_change: number;
  kg_before: number;
  kg_after: number;
  kg_change: number;
  source: string;
}

const LOCATIONS = ["Transport", "Shop", "Anandpuri"];

const LOC_ACCENT: Record<string, { color: string; bg: string; border: string; labelColor: string }> = {
  Transport: { color: "text-[#d4864a]", bg: "bg-[#1e1208]/85", border: "border-[#4a2800]/50", labelColor: "#d4864a" },
  Shop: { color: "text-[#8dd87a]", bg: "bg-[#0d1209]/85", border: "border-[#1e3018]/50", labelColor: "#8dd87a" },
  Anandpuri: { color: "text-[#6a9fd4]", bg: "bg-[#0d1118]/85", border: "border-[#1e2840]/50", labelColor: "#6a9fd4" },
};

const BADGE_COLORS: Record<string, string> = {
  "Transfer Out": "bg-red-500/10 text-red-400 border border-red-500/20",
  "Transfer In": "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20",
  Update: "bg-amber-500/10 text-amber-400 border border-amber-500/20",
  "Vendor Bill": "bg-sky-500/10 text-sky-400 border border-sky-500/20",
  "Customer Sale": "bg-purple-500/10 text-purple-400 border border-purple-500/20",
};

export default function StockRegisterPage() {
  const { data: session } = useSession();
  const userRole = session?.user?.role || "viewer";
  const isReadOnly = userRole === "viewer";

  // Master List state
  const [stats, setStats] = useState<StockStats | null>(null);
  const [negatives, setNegatives] = useState<NegativeStock[]>([]);
  const [categories, setCategories] = useState<CategoryCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Add Category modal
  const [showAddCat, setShowAddCat] = useState(false);
  const [newCatName, setNewCatName] = useState("");

  // Detailed Category state
  const [selectedCatId, setSelectedCatId] = useState<number | null>(null);
  const [selectedCatName, setSelectedCatName] = useState("");
  const [detailLevels, setDetailLevels] = useState<LevelRow[]>([]);
  const [detailHistory, setDetailHistory] = useState<HistoryRow[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);

  // Active form overlays inside Detailed view
  const [activeTransferLoc, setActiveTransferLoc] = useState<string | null>(null);
  const [activeUpdateLoc, setActiveUpdateLoc] = useState<string | null>(null);

  // Add Good sub-form
  const [newGoodName, setNewGoodName] = useState("");
  const [agBagsT, setAgBagsT] = useState(0);
  const [agBagsS, setAgBagsS] = useState(0);
  const [agBagsA, setAgBagsA] = useState(0);
  const [agKgT, setAgKgT] = useState(0.0);
  const [agKgS, setAgKgS] = useState(0.0);
  const [agKgA, setAgKgA] = useState(0.0);

  // Transfer Form state
  const [tfGoodId, setTfGoodId] = useState<number | null>(null);
  const [tfToLoc, setTfToLoc] = useState("Shop");
  const [tfDate, setTfDate] = useState(new Date().toISOString().split("T")[0]);
  const [tfBags, setTfBags] = useState(0);
  const [tfKg, setTfKg] = useState(0.0);
  const [tfNote, setTfNote] = useState("");

  // Bulk update states (good_id -> { bags, kg })
  const [bulkUpdates, setBulkUpdates] = useState<Record<number, { bags: number; kg: number }>>({});

  const fetchMasterData = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await fetch("/api/stock");
      const json = await res.json();
      if (json.success) {
        setStats(json.stats);
        setNegatives(json.negatives);
        setCategories(json.categories);
      } else {
        setError(json.error || "Failed to load stock data.");
      }
    } catch (err: any) {
      setError(err.message || "Failed to connect to system.");
    } finally {
      setLoading(false);
    }
  };

  const fetchCategoryDetails = async (cid: number) => {
    try {
      setDetailLoading(true);
      setActiveTransferLoc(null);
      setActiveUpdateLoc(null);
      const res = await fetch(`/api/stock?category_id=${cid}`);
      const json = await res.json();
      if (json.success) {
        setSelectedCatId(cid);
        setSelectedCatName(json.category_name);
        setDetailLevels(json.levels);
        setDetailHistory(json.history);
      } else {
        alert(json.error || "Failed to load category details.");
      }
    } catch (err: any) {
      alert(err.message || "Network failure loading breakdown details.");
    } finally {
      setDetailLoading(false);
    }
  };

  useEffect(() => {
    fetchMasterData();
  }, []);

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly) return;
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
        fetchMasterData();
      } else {
        alert(json.error || "Error adding category.");
      }
    } catch (err: any) {
      alert(err.message || "Request failed.");
    }
  };

  const handleAddGood = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly || !selectedCatId) return;
    const name = newGoodName.trim();
    if (!name) return alert("Good name cannot be empty.");

    const initial = {
      Transport: { bags: agBagsT, kg: agKgT },
      Shop: { bags: agBagsS, kg: agKgS },
      Anandpuri: { bags: agBagsA, kg: agKgA },
    };

    try {
      const res = await fetch("/api/stock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "add-good",
          category_id: selectedCatId,
          good_name: name,
          initial_levels: initial,
        }),
      });
      const json = await res.json();
      if (json.success) {
        setNewGoodName("");
        setAgBagsT(0);
        setAgBagsS(0);
        setAgBagsA(0);
        setAgKgT(0.0);
        setAgKgS(0.0);
        setAgKgA(0.0);
        fetchCategoryDetails(selectedCatId);
        fetchMasterData();
      } else {
        alert(json.error || "Error adding good type.");
      }
    } catch (err: any) {
      alert(err.message || "Network error.");
    }
  };

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly || !activeTransferLoc || !selectedCatId) return;
    if (!tfGoodId) return alert("Please select a good to transfer.");

    // Find source limits
    const srcRow = detailLevels.find(
      (x) => x.good_id === tfGoodId && x.location === activeTransferLoc
    );
    if (!srcRow) return alert("Source stock info not found.");

    if (tfBags > srcRow.bags) {
      return alert(`Insufficient bags at ${activeTransferLoc} (have ${srcRow.bags}, want ${tfBags}).`);
    }
    if (tfKg > srcRow.quantity_kg) {
      return alert(`Insufficient Kg at ${activeTransferLoc} (have ${srcRow.quantity_kg.toFixed(1)}, want ${tfKg.toFixed(1)}).`);
    }

    try {
      const res = await fetch("/api/stock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "transfer",
          good_id: tfGoodId,
          from_location: activeTransferLoc,
          to_location: tfToLoc,
          transfer_date: tfDate,
          bags_moved: tfBags,
          kg_moved: tfKg,
          note: tfNote,
        }),
      });
      const json = await res.json();
      if (json.success) {
        setActiveTransferLoc(null);
        setTfBags(0);
        setTfKg(0.0);
        setTfNote("");
        fetchCategoryDetails(selectedCatId);
        fetchMasterData();
      } else {
        alert(json.error || "Error performing transfer.");
      }
    } catch (err: any) {
      alert(err.message || "Request failed.");
    }
  };

  const handleBulkUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly || !activeUpdateLoc || !selectedCatId) return;

    const updatesArray = Object.entries(bulkUpdates).map(([gid, vals]) => ({
      good_id: Number(gid),
      bags: vals.bags,
      quantity_kg: vals.kg,
    }));

    if (updatesArray.length === 0) {
      setActiveUpdateLoc(null);
      return;
    }

    try {
      const res = await fetch("/api/stock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update",
          location: activeUpdateLoc,
          category_id: selectedCatId,
          updates: updatesArray,
        }),
      });
      const json = await res.json();
      if (json.success) {
        setActiveUpdateLoc(null);
        setBulkUpdates({});
        fetchCategoryDetails(selectedCatId);
        fetchMasterData();
      } else {
        alert(json.error || "Error executing bulk update.");
      }
    } catch (err: any) {
      alert(err.message || "Network failure.");
    }
  };

  const handleResetNegatives = async (loc: string) => {
    if (isReadOnly || !selectedCatId) return;
    if (!confirm(`Are you sure you want to reset all negative stock levels to 0 at ${loc}?`)) return;

    try {
      const res = await fetch("/api/stock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reset-negatives", location: loc }),
      });
      const json = await res.json();
      if (json.success) {
        fetchCategoryDetails(selectedCatId);
        fetchMasterData();
      } else {
        alert(json.error || "Failed to reset negatives.");
      }
    } catch (err: any) {
      alert(err.message || "Network error.");
    }
  };

  // Helper to structure detail columns
  const getLocGoods = (loc: string) => {
    return detailLevels.filter((x) => x.location === loc);
  };

  // Render Master view vs Detailed breakdown
  if (selectedCatId !== null) {
    // ─────────────── DETAILED VIEW ───────────────
    const catGoodsList = Array.from(new Set(detailLevels.map((x) => x.good_name)));
    const catGoodsIdsMap = detailLevels.reduce((acc, curr) => {
      acc[curr.good_name] = curr.good_id;
      return acc;
    }, {} as Record<string, number>);

    return (
      <div className="flex flex-col gap-6">
        {/* Detail Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#2a2820] pb-6">
          <div className="flex flex-col gap-1.5">
            <button
              onClick={() => {
                setSelectedCatId(null);
                setSelectedCatName("");
                setDetailLevels([]);
                setDetailHistory([]);
              }}
              className="w-max text-xs font-semibold text-[#e8c97e] hover:text-[#f5e3b5] flex items-center gap-1.5 cursor-pointer uppercase tracking-wider"
            >
              ← Back to Categories
            </button>
            <h1 className="font-serif text-3xl font-bold tracking-tight text-[#e0d8c8] mt-2">
              {selectedCatName} Breakdown
            </h1>
            <p className="text-xs text-[#8a8070] font-medium tracking-wide uppercase">
              Location-wise Inventory Levels
            </p>
          </div>

          {!isReadOnly && (
            <button
              onClick={() => {
                setActiveUpdateLoc(LOCATIONS[0]);
                setActiveTransferLoc(null);
                // Pre-fill bulk values
                const currentLocVals = getLocGoods(LOCATIONS[0]);
                const prefilled: Record<number, { bags: number; kg: number }> = {};
                currentLocVals.forEach((row) => {
                  prefilled[row.good_id] = { bags: row.bags, kg: row.quantity_kg };
                });
                setBulkUpdates(prefilled);
              }}
              className="h-10 px-5 rounded-lg border border-[#e8c97e]/20 hover:bg-[#e8c97e]/10 text-xs font-semibold uppercase tracking-wider text-[#e8c97e] transition-all flex items-center justify-center cursor-pointer"
            >
              ✏️ Adjust Stock Values
            </button>
          )}
        </div>

        {/* Detailed Column Grids */}
        {detailLoading ? (
          <div className="flex flex-col items-center justify-center py-20">
            <div className="w-8 h-8 border-2 border-[#e8c97e] border-t-transparent rounded-full animate-spin mb-3" />
            <p className="text-xs text-[#8a8070] font-medium tracking-widest uppercase">Loading Breakdown...</p>
          </div>
        ) : (
          <div className="flex flex-col gap-8">
            {/* Local Negatives Alert */}
            {detailLevels.some((x) => x.bags < 0 || x.quantity_kg < 0) && (
              <div className="alert-warning-pill border border-red-500/20 rounded-xl p-5 flex flex-col gap-3">
                <h4 className="text-xs font-bold uppercase tracking-wider">⚠️ Negative Stock in Category</h4>
                <div className="flex flex-wrap gap-2">
                  {detailLevels
                    .filter((x) => x.bags < 0 || x.quantity_kg < 0)
                    .map((x, idx) => (
                      <span
                        key={idx}
                        className="bg-red-950/40 border border-red-900/60 rounded px-2.5 py-1 text-[11px] font-semibold"
                      >
                        {x.good_name} at {x.location} ({x.bags} bags / {x.quantity_kg.toFixed(1)} Kg)
                      </span>
                    ))}
                </div>
              </div>
            )}

            {/* Three Location Panels */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {LOCATIONS.map((loc) => {
                const acc = LOC_ACCENT[loc];
                const locGoods = getLocGoods(loc);
                const totalB = locGoods.reduce((sum, x) => sum + x.bags, 0);
                const totalK = locGoods.reduce((sum, x) => sum + x.quantity_kg, 0);

                return (
                  <div
                    key={loc}
                    className="bg-[#181610] border border-[#2a2820] rounded-xl p-5 flex flex-col gap-5 hover:border-[#2a2820]/80 transition-all"
                  >
                    {/* Header */}
                    <div className={`${acc.bg} border ${acc.border} rounded-lg p-3.5 flex flex-col gap-1.5`}>
                      <h3 className={`font-serif text-sm font-bold uppercase tracking-wide ${acc.color}`}>
                        {loc}
                      </h3>
                      <div className="flex items-center justify-between text-xs font-medium mt-1">
                        <span className="text-[#e0d8c8]">{totalB.toLocaleString()} Bags</span>
                        <span className="text-[#8a8070]">{totalK.toFixed(1)} Kg</span>
                      </div>
                    </div>

                    {/* Table */}
                    <div className="overflow-x-auto min-h-[160px]">
                      <table className="w-full text-left premium-table">
                        <thead>
                          <tr>
                            <th>Good</th>
                            <th className="text-right">Bags</th>
                            <th className="text-right">Kg</th>
                          </tr>
                        </thead>
                        <tbody>
                          {locGoods.map((row) => {
                            const isNeg = row.bags < 0 || row.quantity_kg < 0;
                            return (
                              <tr
                                key={row.good_id}
                                className={`${isNeg ? "bg-red-950/15 border-b border-red-950/20" : ""}`}
                              >
                                <td className={`font-medium ${isNeg ? "text-red-400" : "text-[#e0d8c8]"}`}>
                                  {row.good_name}
                                  {isNeg && (
                                    <span className="ml-1.5 text-[8px] font-bold px-1.5 py-0.5 rounded bg-red-900/60 text-red-200 uppercase tracking-widest align-middle">
                                      NEG
                                    </span>
                                  )}
                                </td>
                                <td
                                  className={`text-right font-bold ${
                                    isNeg ? "text-red-400" : acc.color
                                  }`}
                                >
                                  {row.bags.toLocaleString()}
                                </td>
                                <td className="text-right text-[#8a8070]">
                                  {row.quantity_kg.toFixed(1)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {/* Actions */}
                    {!isReadOnly && (
                      <div className="grid grid-cols-2 gap-2 mt-2 pt-4 border-t border-[#2a2820]/40">
                        <button
                          onClick={() => {
                            setActiveTransferLoc(activeTransferLoc === loc ? null : loc);
                            setActiveUpdateLoc(null);
                            // default values
                            if (catGoodsList.length > 0) {
                              const firstGoodName = catGoodsList[0];
                              setTfGoodId(catGoodsIdsMap[firstGoodName] || null);
                            }
                            setTfToLoc(LOCATIONS.find((x) => x !== loc) || "Shop");
                          }}
                          className={`py-2 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all cursor-pointer ${
                            activeTransferLoc === loc
                              ? "bg-[#e8c97e] text-[#0f0e0c]"
                              : "border border-[#2a2820] hover:border-[#e8c97e]/30 text-[#e0d8c8]"
                          }`}
                        >
                          📦 Transfer
                        </button>
                        <button
                          onClick={() => {
                            setActiveUpdateLoc(activeUpdateLoc === loc ? null : loc);
                            setActiveTransferLoc(null);
                            // Pre-fill bulk values
                            const prefilled: Record<number, { bags: number; kg: number }> = {};
                            locGoods.forEach((row) => {
                              prefilled[row.good_id] = { bags: row.bags, kg: row.quantity_kg };
                            });
                            setBulkUpdates(prefilled);
                          }}
                          className={`py-2 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all cursor-pointer ${
                            activeUpdateLoc === loc
                              ? "bg-[#e8c97e] text-[#0f0e0c]"
                              : "border border-[#2a2820] hover:border-[#e8c97e]/30 text-[#e0d8c8]"
                          }`}
                        >
                          ✏️ Update
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Dynamic Panel Overlay Form: STOCK TRANSFER */}
            {activeTransferLoc && !isReadOnly && (
              <div className="bg-[#181610] border border-[#e8c97e]/20 rounded-xl p-6 relative">
                <button
                  onClick={() => setActiveTransferLoc(null)}
                  className="absolute top-4 right-4 text-[#8a8070] hover:text-[#e0d8c8] text-sm"
                >
                  ✕ Close
                </button>
                <h3 className="font-serif text-lg font-bold text-[#e8c97e] mb-4">
                  📦 Transfer Stock from <span className="underline">{activeTransferLoc}</span>
                </h3>

                <form onSubmit={handleTransfer} className="flex flex-col gap-5">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="flex flex-col gap-1.5">
                      <label className="text-[10px] font-bold uppercase tracking-wider text-[#8a8070]">Good</label>
                      <select
                        value={tfGoodId || ""}
                        onChange={(e) => setTfGoodId(Number(e.target.value))}
                        className="premium-input w-full cursor-pointer focus:outline-none"
                      >
                        {catGoodsList.map((n) => (
                          <option key={n} value={catGoodsIdsMap[n]}>
                            {n}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label className="text-[10px] font-bold uppercase tracking-wider text-[#8a8070]">Destination</label>
                      <select
                        value={tfToLoc}
                        onChange={(e) => setTfToLoc(e.target.value)}
                        className="premium-input w-full cursor-pointer focus:outline-none"
                      >
                        {LOCATIONS.filter((l) => l !== activeTransferLoc).map((l) => (
                          <option key={l} value={l}>
                            {l}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label className="text-[10px] font-bold uppercase tracking-wider text-[#8a8070]">Transfer Date</label>
                      <input
                        type="date"
                        value={tfDate}
                        onChange={(e) => setTfDate(e.target.value)}
                        className="premium-input w-full focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="flex flex-col gap-1.5">
                      <label className="text-[10px] font-bold uppercase tracking-wider text-[#8a8070]">Bags to Transfer</label>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        value={tfBags}
                        onChange={(e) => setTfBags(Math.max(0, parseInt(e.target.value) || 0))}
                        className="premium-input w-full focus:outline-none"
                      />
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label className="text-[10px] font-bold uppercase tracking-wider text-[#8a8070]">Weight to Transfer (Kg)</label>
                      <input
                        type="number"
                        min="0"
                        step="0.1"
                        value={tfKg}
                        onChange={(e) => setTfKg(Math.max(0, parseFloat(e.target.value) || 0.0))}
                        className="premium-input w-full focus:outline-none"
                      />
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label className="text-[10px] font-bold uppercase tracking-wider text-[#8a8070]">Notes / Memo</label>
                      <input
                        type="text"
                        value={tfNote}
                        onChange={(e) => setTfNote(e.target.value)}
                        placeholder="Internal ledger transfer note"
                        className="premium-input w-full focus:outline-none"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    className="w-max h-10 px-6 mt-2 rounded-lg gold-gradient-bg text-[#0f0e0c] font-semibold text-xs uppercase tracking-wider hover:brightness-105 active:scale-[0.98] transition-all cursor-pointer"
                  >
                    Confirm Transfer
                  </button>
                </form>
              </div>
            )}

            {/* Dynamic Panel Overlay Form: BULK UPDATE & CORRECTION */}
            {activeUpdateLoc && !isReadOnly && (
              <div className="bg-[#181610] border border-[#e8c97e]/20 rounded-xl p-6 relative">
                <button
                  onClick={() => setActiveUpdateLoc(null)}
                  className="absolute top-4 right-4 text-[#8a8070] hover:text-[#e0d8c8] text-sm"
                >
                  ✕ Close
                </button>
                <h3 className="font-serif text-lg font-bold text-[#e8c97e] mb-4">
                  ✏️ Adjust Stock Levels at <span className="underline">{activeUpdateLoc}</span>
                </h3>

                {getLocGoods(activeUpdateLoc).some((x) => x.bags < 0 || x.quantity_kg < 0) && (
                  <div className="bg-red-950/20 border border-red-900/40 rounded-lg p-3 text-[11px] font-medium text-red-400 mb-4">
                    ⚠️ Negative levels exist. Correct them below or use the bypass reset.
                  </div>
                )}

                <form onSubmit={handleBulkUpdate} className="flex flex-col gap-6">
                  <div className="flex flex-col gap-3">
                    {getLocGoods(activeUpdateLoc).map((row) => (
                      <div
                        key={row.good_id}
                        className="grid grid-cols-1 sm:grid-cols-3 items-center gap-4 py-2.5 border-b border-[#2a2820]/30"
                      >
                        <span className="text-xs font-semibold text-[#e0d8c8]">{row.good_name}</span>
                        <div className="flex flex-col gap-1">
                          <span className="text-[9px] font-bold text-[#8a8070] uppercase">Bags</span>
                          <input
                            type="number"
                            step="1"
                            value={bulkUpdates[row.good_id]?.bags !== undefined ? bulkUpdates[row.good_id].bags : row.bags}
                            onChange={(e) =>
                              setBulkUpdates({
                                ...bulkUpdates,
                                [row.good_id]: {
                                  bags: parseInt(e.target.value) || 0,
                                  kg: bulkUpdates[row.good_id]?.kg !== undefined ? bulkUpdates[row.good_id].kg : row.quantity_kg,
                                },
                              })
                            }
                            className="premium-input w-full focus:outline-none"
                          />
                        </div>
                        <div className="flex flex-col gap-1">
                          <span className="text-[9px] font-bold text-[#8a8070] uppercase">Weight (Kg)</span>
                          <input
                            type="number"
                            step="0.1"
                            value={bulkUpdates[row.good_id]?.kg !== undefined ? bulkUpdates[row.good_id].kg : row.quantity_kg}
                            onChange={(e) =>
                              setBulkUpdates({
                                ...bulkUpdates,
                                [row.good_id]: {
                                  bags: bulkUpdates[row.good_id]?.bags !== undefined ? bulkUpdates[row.good_id].bags : row.bags,
                                  kg: parseFloat(e.target.value) || 0.0,
                                },
                              })
                            }
                            className="premium-input w-full focus:outline-none"
                          />
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-3 pt-2">
                    <button
                      type="submit"
                      className="h-10 px-6 rounded-lg gold-gradient-bg text-[#0f0e0c] font-semibold text-xs uppercase tracking-wider hover:brightness-105 active:scale-[0.98] transition-all cursor-pointer"
                    >
                      Save All Changes
                    </button>
                    <button
                      type="button"
                      onClick={() => handleResetNegatives(activeUpdateLoc)}
                      className="h-10 px-5 rounded-lg border border-red-500/20 hover:bg-red-500/10 text-xs font-semibold uppercase tracking-wider text-[#ff5555] transition-all cursor-pointer"
                    >
                      🔧 Reset Negatives to 0
                    </button>
                  </div>
                </form>

                {/* Sub-form: ADD NEW GOOD */}
                <div className="border-t border-[#2a2820] mt-8 pt-8 flex flex-col gap-4">
                  <h4 className="text-xs font-bold uppercase tracking-widest text-[#8a8070]">
                    ＋ Add New Good to {selectedCatName}
                  </h4>
                  <form onSubmit={handleAddGood} className="flex flex-col gap-4">
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                      <div className="flex flex-col gap-1.5 md:col-span-2">
                        <label className="text-[10px] font-bold uppercase tracking-wider text-[#8a8070]">Good Name</label>
                        <input
                          type="text"
                          value={newGoodName}
                          onChange={(e) => setNewGoodName(e.target.value)}
                          placeholder="e.g. Cardamom Split Extra"
                          className="premium-input w-full focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-4 border-t border-[#2a2820]/30 pt-3">
                      <div className="flex flex-col gap-3">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-[#d4864a] border-b border-[#d4864a]/20 pb-1">Transport</span>
                        <div className="flex flex-col gap-1">
                          <span className="text-[9px] font-medium text-[#8a8070]">Bags</span>
                          <input
                            type="number"
                            min="0"
                            value={agBagsT}
                            onChange={(e) => setAgBagsT(Math.max(0, parseInt(e.target.value) || 0))}
                            className="premium-input focus:outline-none"
                          />
                        </div>
                        <div className="flex flex-col gap-1">
                          <span className="text-[9px] font-medium text-[#8a8070]">Weight (Kg)</span>
                          <input
                            type="number"
                            min="0"
                            step="0.1"
                            value={agKgT}
                            onChange={(e) => setAgKgT(Math.max(0, parseFloat(e.target.value) || 0.0))}
                            className="premium-input focus:outline-none"
                          />
                        </div>
                      </div>

                      <div className="flex flex-col gap-3">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-[#8dd87a] border-b border-[#8dd87a]/20 pb-1">Shop</span>
                        <div className="flex flex-col gap-1">
                          <span className="text-[9px] font-medium text-[#8a8070]">Bags</span>
                          <input
                            type="number"
                            min="0"
                            value={agBagsS}
                            onChange={(e) => setAgBagsS(Math.max(0, parseInt(e.target.value) || 0))}
                            className="premium-input focus:outline-none"
                          />
                        </div>
                        <div className="flex flex-col gap-1">
                          <span className="text-[9px] font-medium text-[#8a8070]">Weight (Kg)</span>
                          <input
                            type="number"
                            min="0"
                            step="0.1"
                            value={agKgS}
                            onChange={(e) => setAgKgS(Math.max(0, parseFloat(e.target.value) || 0.0))}
                            className="premium-input focus:outline-none"
                          />
                        </div>
                      </div>

                      <div className="flex flex-col gap-3">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-[#6a9fd4] border-b border-[#6a9fd4]/20 pb-1">Anandpuri</span>
                        <div className="flex flex-col gap-1">
                          <span className="text-[9px] font-medium text-[#8a8070]">Bags</span>
                          <input
                            type="number"
                            min="0"
                            value={agBagsA}
                            onChange={(e) => setAgBagsA(Math.max(0, parseInt(e.target.value) || 0))}
                            className="premium-input focus:outline-none"
                          />
                        </div>
                        <div className="flex flex-col gap-1">
                          <span className="text-[9px] font-medium text-[#8a8070]">Weight (Kg)</span>
                          <input
                            type="number"
                            min="0"
                            step="0.1"
                            value={agKgA}
                            onChange={(e) => setAgKgA(Math.max(0, parseFloat(e.target.value) || 0.0))}
                            className="premium-input focus:outline-none"
                          />
                        </div>
                      </div>
                    </div>

                    <button
                      type="submit"
                      className="w-max h-9 px-5 rounded-lg border border-[#e8c97e]/20 hover:bg-[#e8c97e]/10 text-[10px] font-bold uppercase tracking-wider text-[#e8c97e] transition-all flex items-center justify-center cursor-pointer mt-3"
                    >
                      ＋ Add Good
                    </button>
                  </form>
                </div>
              </div>
            )}

            {/* Expander: STOCK HISTORY LOGS */}
            <div className="bg-[#181610] border border-[#2a2820] rounded-xl overflow-hidden">
              <details className="group">
                <summary className="px-5 py-4 font-serif text-sm font-bold text-[#e0d8c8] hover:text-[#e8c97e] transition-all cursor-pointer flex items-center justify-between list-none select-none">
                  <span>📋 Stock History — Last 30 Days</span>
                  <span className="text-xs group-open:rotate-180 transition-all">▼</span>
                </summary>
                <div className="px-5 pb-5 pt-2 border-t border-[#2a2820]/30 overflow-x-auto">
                  {detailHistory.length === 0 ? (
                    <p className="text-xs text-[#8a8070] italic py-3">No stock transfers recorded in the last 30 days.</p>
                  ) : (
                    <table className="w-full text-left premium-table">
                      <thead>
                        <tr>
                          <th>Date & Time</th>
                          <th>Location</th>
                          <th>Good</th>
                          <th>Change Type</th>
                          <th className="text-right">Bags (&plusmn;)</th>
                          <th className="text-right">Kg (&plusmn;)</th>
                          <th>Source</th>
                        </tr>
                      </thead>
                      <tbody>
                        {detailHistory.map((hr, idx) => {
                          const dateObj = new Date(hr.recorded_at);
                          const dateStr = `${dateObj.getDate().toString().padStart(2, "0")}/${(dateObj.getMonth() + 1).toString().padStart(2, "0")}/${dateObj.getFullYear()} ${dateObj.getHours().toString().padStart(2, "0")}:${dateObj.getMinutes().toString().padStart(2, "0")}`;
                          const changeType = hr.change_type;
                          const bagsChange = hr.bags_change;
                          const kgChange = hr.kg_change;

                          return (
                            <tr key={idx}>
                              <td className="text-xs text-[#8a8070] whitespace-nowrap">{dateStr}</td>
                              <td className="font-semibold text-xs whitespace-nowrap text-[#e0d8c8]">{hr.location}</td>
                              <td>{hr.good_name}</td>
                              <td>
                                <span className={`px-2 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider ${BADGE_COLORS[changeType] || "bg-zinc-800 text-zinc-400"}`}>
                                  {changeType}
                                </span>
                              </td>
                              <td className={`text-right font-bold ${bagsChange > 0 ? "text-[#8dd87a]" : bagsChange < 0 ? "text-[#ff5555]" : "text-zinc-600"}`}>
                                {bagsChange > 0 ? `+${bagsChange.toFixed(1)}` : bagsChange.toFixed(1)}
                              </td>
                              <td className={`text-right font-bold ${kgChange > 0 ? "text-[#8dd87a]" : kgChange < 0 ? "text-[#ff5555]" : "text-zinc-600"}`}>
                                {kgChange > 0 ? `+${kgChange.toFixed(1)}` : kgChange.toFixed(1)}
                              </td>
                              <td className="text-xs text-[#8a8070] max-w-[200px] truncate">{hr.source}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </div>
              </details>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ─────────────── HIGH LEVEL MASTER VIEW ───────────────
  return (
    <div className="flex flex-col gap-8">
      {/* Title */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#2a2820] pb-6">
        <div className="flex flex-col gap-1">
          <h1 className="font-serif text-3xl font-bold tracking-tight text-[#e0d8c8]">
            Stock Register
          </h1>
          <p className="text-xs text-[#8a8070] font-medium tracking-wide uppercase">
            Live Inventory Management
          </p>
        </div>

        {!isReadOnly && (
          <button
            onClick={() => setShowAddCat(true)}
            className="h-10 px-5 rounded-lg gold-gradient-bg text-[#0f0e0c] font-semibold text-xs uppercase tracking-wider hover:brightness-105 active:scale-[0.98] transition-all flex items-center justify-center cursor-pointer shadow-md shadow-[#e8c97e]/5"
          >
            ＋ Add Category
          </button>
        )}
      </div>

      {/* Main Loader or Error */}
      {loading ? (
        <div className="flex flex-col items-center justify-center py-20">
          <div className="w-10 h-10 border-4 border-[#e8c97e] border-t-transparent rounded-full animate-spin mb-4" />
          <p className="text-xs text-[#8a8070] font-medium tracking-widest uppercase">Loading Inventory...</p>
        </div>
      ) : error ? (
        <div className="alert-warning-pill border border-red-500/20 rounded-xl p-5 text-sm font-semibold">
          Error: {error}
        </div>
      ) : (
        <div className="flex flex-col gap-8">
          {/* Dynamic Summary Cards */}
          {stats && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-[#181610] border border-[#2a2820] rounded-xl p-4 flex flex-col gap-1.5 shadow-sm">
                <span className="text-[10px] font-bold text-[#8a8070] uppercase tracking-wider">Categories</span>
                <span className="text-2xl font-bold text-[#e0d8c8]">{stats.total_categories}</span>
              </div>
              <div className="bg-[#181610] border border-[#2a2820] rounded-xl p-4 flex flex-col gap-1.5 shadow-sm">
                <span className="text-[10px] font-bold text-[#8a8070] uppercase tracking-wider">Good Types</span>
                <span className="text-2xl font-bold text-[#e0d8c8]">{stats.total_goods}</span>
              </div>
              <div className="bg-[#181610] border border-[#2a2820] rounded-xl p-4 flex flex-col gap-1.5 shadow-sm">
                <span className="text-[10px] font-bold text-[#8a8070] uppercase tracking-wider">Total Bags</span>
                <span className="text-2xl font-bold text-[#8dd87a]">{stats.total_bags.toLocaleString()}</span>
              </div>
              <div className="bg-[#181610] border border-[#2a2820] rounded-xl p-4 flex flex-col gap-1.5 shadow-sm">
                <span className="text-[10px] font-bold text-[#8a8070] uppercase tracking-wider">Total Weight</span>
                <span className="text-2xl font-bold text-[#6a9fd4]">{stats.total_kg.toFixed(1)} Kg</span>
              </div>
            </div>
          )}

          {/* Global Negatives Alert Box */}
          {negatives.length > 0 && (
            <div className="bg-[#2a0808]/90 border border-red-500/35 rounded-xl p-5 flex flex-col gap-3.5 shadow-lg shadow-red-950/20">
              <h3 className="text-xs font-bold text-red-400 uppercase tracking-widest flex items-center gap-1.5">
                ⚠️ {negatives.length} item(s) with negative stock levels — immediate attention required
              </h3>
              <div className="flex flex-col divide-y divide-red-950/30">
                {negatives.map((neg, idx) => (
                  <div key={idx} className="flex justify-between py-2 text-sm first:pt-0 last:pb-0">
                    <span className="text-[#ffaaaa]">
                      {neg.good_name}{" "}
                      <span className="text-red-900/60 font-semibold">— {neg.category_name}, {neg.location}</span>
                    </span>
                    <span className="font-bold text-red-400">
                      {neg.bags.toLocaleString()} bags &nbsp;/&nbsp; {neg.quantity_kg.toFixed(1)} Kg
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ADD CATEGORY MODAL */}
          {showAddCat && !isReadOnly && (
            <div className="bg-[#181610] border border-[#e8c97e]/20 rounded-xl p-6 relative">
              <button
                onClick={() => setShowAddCat(false)}
                className="absolute top-4 right-4 text-[#8a8070] hover:text-[#e0d8c8] text-sm"
              >
                ✕ Close
              </button>
              <h3 className="font-serif text-lg font-bold text-[#e8c97e] mb-4">＋ Add New Stock Category</h3>
              <form onSubmit={handleAddCategory} className="flex items-center gap-3">
                <input
                  type="text"
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                  placeholder="e.g. Cardamom, Turmeric, Clove"
                  className="premium-input flex-1 focus:outline-none"
                />
                <button
                  type="submit"
                  className="h-10 px-5 rounded-lg gold-gradient-bg text-[#0f0e0c] font-semibold text-xs uppercase tracking-wider hover:brightness-105 active:scale-[0.98] transition-all cursor-pointer"
                >
                  Save Category
                </button>
              </form>
            </div>
          )}

          {/* List of Categories */}
          <div className="flex flex-col gap-6">
            {categories.map((cat) => (
              <div
                key={cat.category_id}
                className="bg-[#181610] border border-[#2a2820] rounded-xl p-6 flex flex-col gap-5 hover:border-[#2a2820]/80 hover:shadow-lg hover:shadow-black/10 transition-all"
              >
                {/* Header */}
                <div className="flex justify-between items-start gap-4">
                  <div className="flex flex-col gap-1">
                    <h3 className="font-serif text-xl font-bold text-[#e8c97e]">{cat.category_name}</h3>
                    <span className="text-[10px] text-[#5a5448] font-bold uppercase tracking-wider mt-0.5">
                      {cat.total_goods} goods types tracked
                    </span>
                  </div>
                  <div className="flex flex-col items-end">
                    <span className="text-lg font-bold text-[#8dd87a]">{cat.total_bags.toLocaleString()} Bags</span>
                    <span className="text-xs text-[#6a9fd4] font-medium mt-0.5">{cat.total_kg.toFixed(1)} Kg</span>
                  </div>
                </div>

                {/* Locations Horizontal Breakdown */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {LOCATIONS.map((loc) => {
                    const acc = LOC_ACCENT[loc];
                    const level = cat.locations[loc] || { bags: 0, kg: 0 };
                    return (
                      <div
                        key={loc}
                        className={`${acc.bg} border ${acc.border} rounded-lg p-3.5 flex flex-col gap-1.5`}
                      >
                        <span className={`text-[10px] font-bold uppercase tracking-wider ${acc.color}`}>
                          {loc}
                        </span>
                        <div className="flex items-end justify-between font-semibold mt-1">
                          <span className="text-sm text-[#e0d8c8]">{level.bags.toLocaleString()} Bags</span>
                          <span className="text-[10px] text-[#8a8070]">{level.kg.toFixed(1)} Kg</span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Details Button */}
                <button
                  onClick={() => fetchCategoryDetails(cat.category_id)}
                  className="w-max px-4 py-2 mt-1 rounded-lg border border-[#2a2820] hover:border-[#e8c97e]/35 text-[10px] font-bold uppercase tracking-wider text-[#e8c97e] transition-all flex items-center justify-center cursor-pointer"
                >
                  View Details →
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
