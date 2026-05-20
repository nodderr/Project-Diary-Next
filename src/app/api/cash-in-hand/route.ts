/**
 * S P Spices — Cash In Hand API Endpoint
 * Handles GET listings with running cash balances and POST manual cash receipts/deposits.
 */

import { NextResponse } from "next/server";
import { dbQuery } from "@/utils/db";
import { computeCashView } from "@/utils/passbook";

/**
 * GET — Fetch cash book ledger
 */
export async function GET() {
  try {
    const entries = await computeCashView();
    return NextResponse.json({ success: true, data: entries });
  } catch (error: any) {
    console.error("[Cash GET API Error]", error);
    return NextResponse.json(
      { success: false, error: error.message || "An error occurred fetching cash book." },
      { status: 500 }
    );
  }
}

/**
 * POST — Insert manual cash book entry
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { entry_date, details, amount, txn_type } = body;
    
    if (!entry_date || !details || isNaN(Number(amount)) || !txn_type) {
      return NextResponse.json(
        { success: false, error: "Missing required cash entry fields." },
        { status: 400 }
      );
    }
    
    const insertQuery = `
      INSERT INTO cash_in_hand_entries (entry_date, details, amount, txn_type, source_type)
      VALUES ($1, $2, $3, $4, 'Manual')
      RETURNING entry_id
    `;
    
    const { rows } = await dbQuery(insertQuery, [
      entry_date,
      details.trim(),
      Number(amount),
      txn_type,
    ]);
    
    return NextResponse.json({
      success: true,
      message: "Cash book entry recorded successfully.",
      entry_id: rows[0].entry_id,
    });
    
  } catch (error: any) {
    console.error("[Cash POST API Error]", error);
    return NextResponse.json(
      { success: false, error: error.message || "An error occurred adding cash entry." },
      { status: 500 }
    );
  }
}

/**
 * PUT — Update an existing manual cash entry
 */
export async function PUT(request: Request) {
  try {
    const body = await request.json();
    const { entry_id, entry_date, details, amount, txn_type } = body;

    if (!entry_id) {
      return NextResponse.json(
        { success: false, error: "entry_id is required." },
        { status: 400 }
      );
    }

    const params: any[] = [];
    const updates: string[] = [];

    if (entry_date) {
      params.push(entry_date);
      updates.push(`entry_date = $${params.length}`);
    }
    if (details !== undefined) {
      params.push(details.trim());
      updates.push(`details = $${params.length}`);
    }
    if (amount !== undefined && !isNaN(Number(amount))) {
      params.push(Number(amount));
      updates.push(`amount = $${params.length}`);
    }
    if (txn_type) {
      params.push(txn_type);
      updates.push(`txn_type = $${params.length}`);
    }

    if (updates.length === 0) {
      return NextResponse.json(
        { success: false, error: "No fields to update." },
        { status: 400 }
      );
    }

    params.push(Number(entry_id));
    const queryText = `
      UPDATE cash_in_hand_entries
      SET ${updates.join(", ")}
      WHERE entry_id = $${params.length}
    `;

    await dbQuery(queryText, params);

    return NextResponse.json({
      success: true,
      message: "Cash entry updated successfully.",
    });

  } catch (error: any) {
    console.error("[Cash PUT API Error]", error);
    return NextResponse.json(
      { success: false, error: error.message || "An error occurred updating cash entry." },
      { status: 500 }
    );
  }
}

/**
 * DELETE — Remove a manual cash entry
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

    const deleteQuery = `
      DELETE FROM cash_in_hand_entries
      WHERE entry_id = $1
    `;

    await dbQuery(deleteQuery, [Number(entryId)]);

    return NextResponse.json({
      success: true,
      message: "Cash entry deleted successfully.",
    });

  } catch (error: any) {
    console.error("[Cash DELETE API Error]", error);
    return NextResponse.json(
      { success: false, error: error.message || "An error occurred deleting cash entry." },
      { status: 500 }
    );
  }
}

