/**
 * S P Spices — Transaction Interest & Final Settlement Calculator API
 * Computes chronological daily-split interest statements for a customer bill.
 */

import { NextResponse } from "next/server";
import { dbQuery } from "@/utils/db";
import { calculateFinalSettlement } from "@/utils/calculator";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const txnId = Number(id);
    if (isNaN(txnId)) {
      return NextResponse.json(
        { success: false, error: "Invalid transaction ID." },
        { status: 400 }
      );
    }
    
    // 1. Fetch transaction record
    const { rows: txnRows } = await dbQuery(
      "SELECT * FROM customer_transactions WHERE transaction_id = $1",
      [txnId]
    );
    
    if (txnRows.length === 0) {
      return NextResponse.json(
        { success: false, error: "Transaction not found." },
        { status: 404 }
      );
    }
    
    const txn = txnRows[0];
    
    // 2. Fetch payments associated with this transaction
    const { rows: pmtRows } = await dbQuery(
      "SELECT payment_id, payment_date, amount, method, note FROM payments WHERE transaction_id = $1 ORDER BY payment_date ASC",
      [txnId]
    );
    
    const payments = pmtRows.map(p => ({
      payment_id: p.payment_id,
      payment_date: new Date(p.payment_date).toISOString().split("T")[0],
      amount: Number(p.amount),
      method: p.method,
      note: p.note,
    }));
    
    // 3. Compute calculations
    const billDateStr = new Date(txn.date).toISOString().split("T")[0];
    const settlement = calculateFinalSettlement(
      billDateStr,
      Number(txn.total_amount || 0),
      Number(txn.discount_pct || 0),
      Boolean(txn.brokerage_applied || 0),
      Number(txn.grace_days || 0),
      payments
    );
    
    return NextResponse.json({
      success: true,
      data: settlement,
    });
    
  } catch (error: any) {
    console.error("[Interest Settlement API Error]", error);
    return NextResponse.json(
      { success: false, error: error.message || "An error occurred during calculation." },
      { status: 500 }
    );
  }
}
