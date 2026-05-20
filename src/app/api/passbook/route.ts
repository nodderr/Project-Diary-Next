/**
 * S P Spices — Passbook Entries API Endpoint
 * Handles GET firm balances with running ledgers and POST manual banking entries.
 */

import { NextResponse } from "next/server";
import { dbQuery } from "@/utils/db";
import { computePassbookView } from "@/utils/passbook";

/**
 * GET — Retrieve running bank book for a given firm
 */
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const firm = searchParams.get("firm");
    
    if (!firm) {
      return NextResponse.json(
        { success: false, error: "Firm name query parameter is required." },
        { status: 400 }
      );
    }
    
    const entries = await computePassbookView(firm);
    return NextResponse.json({ success: true, data: entries });
  } catch (error: any) {
    console.error("[Passbook GET API Error]", error);
    return NextResponse.json(
      { success: false, error: error.message || "An error occurred fetching passbook views." },
      { status: 500 }
    );
  }
}

/**
 * POST — Create a manual passbook entry (deposit / withdrawal / cheque)
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const {
      firm,
      entry_date,
      details,
      amount,
      txn_type,
      cheque_number,
      cheque_status,
    } = body;
    
    if (!firm || !entry_date || !details || isNaN(Number(amount)) || !txn_type) {
      return NextResponse.json(
        { success: false, error: "Missing required passbook parameters." },
        { status: 400 }
      );
    }
    
    const insertQuery = `
      INSERT INTO passbook_entries (
        firm, entry_date, details, amount, txn_type, cheque_number, cheque_status, source_type
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'Manual')
      RETURNING entry_id
    `;
    
    const { rows } = await dbQuery(insertQuery, [
      firm,
      entry_date,
      details.trim(),
      Number(amount),
      txn_type,
      cheque_number || null,
      cheque_status || null,
    ]);
    
    return NextResponse.json({
      success: true,
      message: "Passbook entry logged successfully.",
      entry_id: rows[0].entry_id,
    });
    
  } catch (error: any) {
    console.error("[Passbook POST API Error]", error);
    return NextResponse.json(
      { success: false, error: error.message || "An error occurred writing passbook entry." },
      { status: 500 }
    );
  }
}

/**
 * PUT — Update an existing manual passbook entry (or update cheque status)
 */
export async function PUT(request: Request) {
  try {
    const body = await request.json();
    const {
      entry_id,
      entry_date,
      details,
      amount,
      txn_type,
      cheque_number,
      cheque_status,
    } = body;

    if (!entry_id) {
      return NextResponse.json(
        { success: false, error: "entry_id is required." },
        { status: 400 }
      );
    }

    // Determine what to update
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
    if (cheque_number !== undefined) {
      params.push(cheque_number || null);
      updates.push(`cheque_number = $${params.length}`);
    }
    if (cheque_status !== undefined) {
      params.push(cheque_status || null);
      updates.push(`cheque_status = $${params.length}`);
    }

    if (updates.length === 0) {
      return NextResponse.json(
        { success: false, error: "No fields to update." },
        { status: 400 }
      );
    }

    params.push(Number(entry_id));
    const queryText = `
      UPDATE passbook_entries
      SET ${updates.join(", ")}
      WHERE entry_id = $${params.length}
    `;

    await dbQuery(queryText, params);

    return NextResponse.json({
      success: true,
      message: "Passbook entry updated successfully.",
    });

  } catch (error: any) {
    console.error("[Passbook PUT API Error]", error);
    return NextResponse.json(
      { success: false, error: error.message || "An error occurred updating passbook entry." },
      { status: 500 }
    );
  }
}

/**
 * DELETE — Remove a manual passbook entry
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
      DELETE FROM passbook_entries
      WHERE entry_id = $1
    `;

    await dbQuery(deleteQuery, [Number(entryId)]);

    return NextResponse.json({
      success: true,
      message: "Passbook entry deleted successfully.",
    });

  } catch (error: any) {
    console.error("[Passbook DELETE API Error]", error);
    return NextResponse.json(
      { success: false, error: error.message || "An error occurred deleting passbook entry." },
      { status: 500 }
    );
  }
}

