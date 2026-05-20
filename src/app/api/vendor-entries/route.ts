/**
 * S P Spices — Vendor Entries (Bills and Payments) API Endpoint
 * Handles GET listings (with running balances) and POST/PUT/DELETE transaction operations.
 * Syncs RTGS with Passbook, UB with Cash Book, and Bills with Transport Stock Register.
 */

import { NextResponse } from "next/server";
import { dbQuery, dbTransaction } from "@/utils/db";
import { reverseBillStock, logStockChange } from "@/utils/stock";

/**
 * Helper to compute running balances chronologically and return reversed (newest first).
 */
function computeRunningBalances(rows: any[]) {
  // Sort oldest first to calculate running balance
  const sorted = [...rows].sort((a, b) => {
    const dateDiff = new Date(a.entry_date).getTime() - new Date(b.entry_date).getTime();
    if (dateDiff !== 0) return dateDiff;
    return a.entry_id - b.entry_id;
  });

  let running = 0.0;
  const entries = sorted.map((r, index) => {
    const amount = Number(r.amount);
    running = Math.round((running + amount) * 100) / 100;
    
    return {
      ...r,
      amount,
      balance: running,
      s_no: index + 1,
    };
  });

  return entries.reverse(); // Return newest first
}

/**
 * GET — Fetch ledger entries for a vendor
 */
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const vendorId = searchParams.get("vendor_id");
    const ledgerType = searchParams.get("ledger_type"); // "RTGS" or "UB" or null (for all/combined)

    if (!vendorId) {
      return NextResponse.json(
        { success: false, error: "vendor_id query parameter is required." },
        { status: 400 }
      );
    }

    let queryText = `
      SELECT ve.*, sg.good_name, sc.category_name
      FROM vendor_entries ve
      LEFT JOIN stock_goods sg ON ve.good_id = sg.good_id
      LEFT JOIN stock_categories sc ON sg.category_id = sc.category_id
      WHERE ve.vendor_id = $1
    `;
    const params: any[] = [Number(vendorId)];

    if (ledgerType) {
      params.push(ledgerType);
      queryText += ` AND ve.ledger_type = $2`;
    }

    const { rows } = await dbQuery(queryText, params);
    const ledger = computeRunningBalances(rows);

    return NextResponse.json({ success: true, data: ledger });
  } catch (error: any) {
    console.error("[Vendor Entries GET Error]", error);
    return NextResponse.json(
      { success: false, error: error.message || "An error occurred fetching ledger entries." },
      { status: 500 }
    );
  }
}

/**
 * POST — Record a new Vendor Bill or Payment
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const {
      vendor_id,
      entry_date,
      ledger_type, // "RTGS" or "UB"
      firm, // "SP Spices" or "Mukund Traders" or null
      entry_kind, // "Bill" or "Payment"
      particulars, // Category Name for Bills, "RTGS Payment"/"UB Payment" for Payments
      amount, // Absolute value (we handle negation for Bills automatically)
      good_id, // For Bills only
      bags, // For Bills only
      quantity_kg, // For Bills only
    } = body;

    if (!vendor_id || !entry_date || !ledger_type || !entry_kind || isNaN(Number(amount))) {
      return NextResponse.json(
        { success: false, error: "Missing required fields." },
        { status: 400 }
      );
    }

    const result = await dbTransaction(async (client) => {
      // Fetch vendor name for audit logs and passbook/cash sync
      const { rows: vendorRows } = await client.query(
        "SELECT vendor_name FROM vendors WHERE vendor_id = $1",
        [vendor_id]
      );
      if (vendorRows.length === 0) {
        throw new Error(`Vendor with ID ${vendor_id} does not exist.`);
      }
      const vendorName = vendorRows[0].vendor_name;

      let signedAmount = Number(amount);
      let warning: string | null = null;
      let newEntryId: number;

      if (entry_kind === "Bill") {
        // Bills are stored as negative (from our perspective, we owe them)
        signedAmount = -Math.abs(signedAmount);

        if (!good_id || !bags || !quantity_kg) {
          throw new Error("Bills require good_id, bags, and quantity_kg.");
        }

        // 1. Insert bill entry
        const insertBillQuery = `
          INSERT INTO vendor_entries (
            vendor_id, entry_date, ledger_type, firm, entry_kind,
            particulars, amount, good_id, bags, quantity_kg
          ) VALUES ($1, $2, $3, $4, 'Bill', $5, $6, $7, $8, $9)
          RETURNING entry_id
        `;
        const { rows: entryRows } = await client.query(insertBillQuery, [
          vendor_id,
          entry_date,
          ledger_type,
          firm || null,
          particulars || "Stock Bill",
          signedAmount,
          good_id,
          Number(bags),
          Number(quantity_kg),
        ]);
        newEntryId = entryRows[0].entry_id;

        // 2. Fetch current Transport levels for stock change history logging
        const { rows: stockLevelRows } = await client.query(`
          SELECT sl.bags, sl.quantity_kg, sg.good_name, sc.category_name
          FROM stock_levels sl
          JOIN stock_goods sg ON sl.good_id = sg.good_id
          JOIN stock_categories sc ON sg.category_id = sc.category_id
          WHERE sl.good_id = $1 AND sl.location = 'Transport'
          FOR UPDATE
        `, [good_id]);

        const currentBags = stockLevelRows.length > 0 ? Number(stockLevelRows[0].bags || 0) : 0;
        const currentKg = stockLevelRows.length > 0 ? Number(stockLevelRows[0].quantity_kg || 0) : 0.0;
        const goodName = stockLevelRows.length > 0 ? stockLevelRows[0].good_name : "";
        const catName = stockLevelRows.length > 0 ? stockLevelRows[0].category_name : particulars;

        // 3. Update stock levels at 'Transport'
        await client.query(`
          INSERT INTO stock_levels (good_id, location, bags, quantity_kg)
          VALUES ($1, 'Transport', $2, $3)
          ON CONFLICT (good_id, location) 
          DO UPDATE SET bags = stock_levels.bags + EXCLUDED.bags,
                        quantity_kg = stock_levels.quantity_kg + EXCLUDED.quantity_kg
        `, [good_id, Number(bags), Number(quantity_kg)]);

        // 4. Log to stock_history
        await logStockChange(
          client,
          catName,
          goodName,
          "Transport",
          "Vendor Bill",
          currentBags,
          currentBags + Number(bags),
          currentKg,
          currentKg + Number(quantity_kg),
          `Vendor: ${vendorName}`
        );

      } else {
        // Payments are stored as positive (reduces what we owe)
        signedAmount = Math.abs(signedAmount);
        const paymentParticulars = ledger_type === "RTGS" ? "RTGS Payment" : "UB Payment";

        // 1. Insert payment entry
        const insertPaymentQuery = `
          INSERT INTO vendor_entries (
            vendor_id, entry_date, ledger_type, firm, entry_kind,
            particulars, amount, good_id, bags, quantity_kg
          ) VALUES ($1, $2, $3, $4, 'Payment', $5, $6, NULL, 0, 0)
          RETURNING entry_id
        `;
        const { rows: entryRows } = await client.query(insertPaymentQuery, [
          vendor_id,
          entry_date,
          ledger_type,
          firm || null,
          paymentParticulars,
          signedAmount,
        ]);
        newEntryId = entryRows[0].entry_id;

        // 2. Sync to respective books
        if (ledger_type === "RTGS") {
          if (!firm) {
            throw new Error("RTGS payments require a specified firm (SP Spices / Mukund Traders).");
          }
          // Sync with passbook (RTGS payments debit the bank account)
          await client.query(`
            INSERT INTO passbook_entries (
              firm, entry_date, details, amount, txn_type, source_type, source_id
            ) VALUES ($1, $2, $3, $4, 'Debit', 'VendorRTGS', $5)
          `, [firm, entry_date, vendorName, signedAmount, newEntryId]);

        } else if (ledger_type === "UB") {
          // Sync with cash book (UB payments debit the cash book)
          await client.query(`
            INSERT INTO cash_in_hand_entries (
              entry_date, details, amount, txn_type, source_type, source_id
            ) VALUES ($1, $2, $3, 'Debit', 'VendorUB', $4)
          `, [entry_date, vendorName, signedAmount, newEntryId]);
        }
      }

      return { entryId: newEntryId, warning };
    });

    return NextResponse.json({
      success: true,
      message: "Vendor ledger entry recorded successfully.",
      data: {
        entry_id: result.entryId,
        warning: result.warning,
      }
    });

  } catch (error: any) {
    console.error("[Vendor Entries POST Error]", error);
    return NextResponse.json(
      { success: false, error: error.message || "An error occurred saving vendor ledger entry." },
      { status: 500 }
    );
  }
}

/**
 * PUT — Update an existing Vendor Bill or Payment
 */
export async function PUT(request: Request) {
  try {
    const body = await request.json();
    const {
      entry_id,
      entry_date,
      amount, // Absolute value
      // Bill fields
      good_id,
      bags,
      quantity_kg,
      firm, // Firm can be edited for RTGS
    } = body;

    if (!entry_id || isNaN(Number(amount))) {
      return NextResponse.json(
        { success: false, error: "Missing required fields." },
        { status: 400 }
      );
    }

    const eid = Number(entry_id);

    const result = await dbTransaction(async (client) => {
      // 1. Fetch current entry inside transaction
      const { rows: entryRows } = await client.query(
        "SELECT * FROM vendor_entries WHERE entry_id = $1 FOR UPDATE",
        [eid]
      );
      if (entryRows.length === 0) {
        throw new Error(`Ledger entry #${eid} not found.`);
      }
      const entry = entryRows[0];
      const kind = entry.entry_kind;
      const ledgerType = entry.ledger_type;
      const vendorId = entry.vendor_id;

      // Fetch vendor details
      const { rows: vendorRows } = await client.query(
        "SELECT vendor_name FROM vendors WHERE vendor_id = $1",
        [vendorId]
      );
      const vendorName = vendorRows[0]?.vendor_name || `Vendor #${vendorId}`;

      let signedAmount = Number(amount);
      let warning: string | null = null;

      if (kind === "Bill") {
        signedAmount = -Math.abs(signedAmount);
        const oldGid = Number(entry.good_id);
        const oldBags = Number(entry.bags);
        const oldKg = Number(entry.quantity_kg);

        const newGid = Number(good_id || oldGid);
        const newBags = Number(bags !== undefined ? bags : oldBags);
        const newKg = Number(quantity_kg !== undefined ? quantity_kg : oldKg);
        const newFirm = firm || entry.firm;

        // Fetch new good's category particulars
        const { rows: goodRows } = await client.query(`
          SELECT sg.good_name, sc.category_name
          FROM stock_goods sg
          JOIN stock_categories sc ON sg.category_id = sc.category_id
          WHERE sg.good_id = $1
        `, [newGid]);

        if (goodRows.length === 0) {
          throw new Error(`Selected Good ID ${newGid} does not exist in stock registry.`);
        }
        const categoryName = goodRows[0].category_name;
        const goodName = goodRows[0].good_name;

        // A. Reverse stock change for the old good
        warning = await reverseBillStock(client, oldGid, oldBags, oldKg);

        // B. Add stock change for the new good at 'Transport'
        await client.query(`
          INSERT INTO stock_levels (good_id, location, bags, quantity_kg)
          VALUES ($1, 'Transport', $2, $3)
          ON CONFLICT (good_id, location) 
          DO UPDATE SET bags = stock_levels.bags + EXCLUDED.bags,
                        quantity_kg = stock_levels.quantity_kg + EXCLUDED.quantity_kg
        `, [newGid, newBags, newKg]);

        // C. Fetch final stock levels to log history
        const { rows: newStockRows } = await client.query(
          "SELECT bags, quantity_kg FROM stock_levels WHERE good_id = $1 AND location = 'Transport'",
          [newGid]
        );
        const finalBags = newStockRows.length > 0 ? Number(newStockRows[0].bags || 0) : 0;
        const finalKg = newStockRows.length > 0 ? Number(newStockRows[0].quantity_kg || 0) : 0.0;

        // D. Log history
        await logStockChange(
          client,
          categoryName,
          goodName,
          "Transport",
          "Update",
          finalBags - newBags, // before
          finalBags,           // after
          finalKg - newKg,     // before
          finalKg,             // after
          `Manual update — Vendor: ${vendorName}`
        );

        // E. Update entry
        await client.query(`
          UPDATE vendor_entries
          SET entry_date = $1, particulars = $2, amount = $3,
              good_id = $4, bags = $5, quantity_kg = $6, firm = $7
          WHERE entry_id = $8
        `, [entry_date, categoryName, signedAmount, newGid, newBags, newKg, newFirm || null, eid]);

      } else {
        // Payment edit
        signedAmount = Math.abs(signedAmount);
        const newFirm = firm || entry.firm;

        // A. Update entry
        await client.query(`
          UPDATE vendor_entries
          SET entry_date = $1, amount = $2, firm = $3
          WHERE entry_id = $4
        `, [entry_date, signedAmount, newFirm || null, eid]);

        // B. Sync updates to bank passbook or cash book
        if (ledgerType === "RTGS" && entry.firm) {
          await client.query(`
            UPDATE passbook_entries
            SET entry_date = $1, amount = $2, firm = $3
            WHERE source_type = 'VendorRTGS' AND source_id = $4
          `, [entry_date, signedAmount, newFirm, eid]);
        } else if (ledgerType === "UB") {
          await client.query(`
            UPDATE cash_in_hand_entries
            SET entry_date = $1, amount = $2
            WHERE source_type = 'VendorUB' AND source_id = $3
          `, [entry_date, signedAmount, eid]);
        }
      }

      return { warning };
    });

    return NextResponse.json({
      success: true,
      message: "Vendor ledger entry updated successfully.",
      warning: result.warning,
    });

  } catch (error: any) {
    console.error("[Vendor Entries PUT Error]", error);
    return NextResponse.json(
      { success: false, error: error.message || "An error occurred updating vendor ledger entry." },
      { status: 500 }
    );
  }
}

/**
 * DELETE — Remove a Vendor Bill or Payment
 */
export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const entryId = searchParams.get("entry_id");

    if (!entryId) {
      return NextResponse.json(
        { success: false, error: "entry_id is required." },
        { status: 400 }
      );
    }

    const eid = Number(entryId);

    const result = await dbTransaction(async (client) => {
      // 1. Fetch entry to check details
      const { rows: entryRows } = await client.query(
        "SELECT * FROM vendor_entries WHERE entry_id = $1 FOR UPDATE",
        [eid]
      );
      if (entryRows.length === 0) {
        throw new Error(`Ledger entry #${eid} not found.`);
      }
      const entry = entryRows[0];
      const kind = entry.entry_kind;
      const ledgerType = entry.ledger_type;

      let warning: string | null = null;

      if (kind === "Bill" && entry.good_id) {
        // A. Reverse stock change
        warning = await reverseBillStock(
          client,
          Number(entry.good_id),
          Number(entry.bags),
          Number(entry.quantity_kg)
        );
      } else if (kind === "Payment") {
        // B. Reconcile book links
        if (ledgerType === "RTGS") {
          await client.query(
            "DELETE FROM passbook_entries WHERE source_type = 'VendorRTGS' AND source_id = $1",
            [eid]
          );
        } else if (ledgerType === "UB") {
          await client.query(
            "DELETE FROM cash_in_hand_entries WHERE source_type = 'VendorUB' AND source_id = $1",
            [eid]
          );
        }
      }

      // 3. Delete the ledger entry
      await client.query("DELETE FROM vendor_entries WHERE entry_id = $1", [eid]);

      return { warning };
    });

    return NextResponse.json({
      success: true,
      message: "Vendor entry deleted successfully.",
      warning: result.warning,
    });

  } catch (error: any) {
    console.error("[Vendor Entries DELETE Error]", error);
    return NextResponse.json(
      { success: false, error: error.message || "An error occurred deleting vendor entry." },
      { status: 500 }
    );
  }
}
