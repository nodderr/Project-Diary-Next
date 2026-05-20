/**
 * S P Spices — Payments Sub-Resource API Endpoint
 * Handles GET payments lists and POST new payments with transactional balance updates.
 */

import { NextResponse } from "next/server";
import { dbQuery, dbTransaction } from "@/utils/db";

/**
 * GET — Retrieve payments for a transaction
 */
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
    
    const { rows } = await dbQuery(
      "SELECT * FROM payments WHERE transaction_id = $1 ORDER BY payment_date ASC",
      [txnId]
    );
    
    return NextResponse.json({ success: true, data: rows });
  } catch (error: any) {
    console.error("[Payments GET Error]", error);
    return NextResponse.json(
      { success: false, error: error.message || "An error occurred fetching payments." },
      { status: 500 }
    );
  }
}

/**
 * POST — Add a new payment and update transaction balance
 */
export async function POST(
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
    
    const body = await request.json();
    const {
      payment_date,
      amount,
      method,
      note,
      cheque_number,
      cheque_date,
      deposit_firm,
    } = body;
    
    if (!payment_date || isNaN(Number(amount)) || Number(amount) <= 0) {
      return NextResponse.json(
        { success: false, error: "Payment date and positive amount are required." },
        { status: 400 }
      );
    }
    
    const pmtAmount = Number(amount);
    
    const result = await dbTransaction(async (client) => {
      // 1. Verify transaction exists
      const { rows: txnRows } = await client.query(
        "SELECT date, total_amount FROM customer_transactions WHERE transaction_id = $1 FOR UPDATE",
        [txnId]
      );
      
      if (txnRows.length === 0) {
        throw new Error("Transaction not found.");
      }
      
      const txn = txnRows[0];
      const billDate = new Date(txn.date);
      const payDate = new Date(payment_date);
      
      // Calculate days difference
      const msPerDay = 1000 * 60 * 60 * 24;
      const daysFromStart = Math.max(
        Math.floor((Date.UTC(payDate.getFullYear(), payDate.getMonth(), payDate.getDate()) - 
                    Date.UTC(billDate.getFullYear(), billDate.getMonth(), billDate.getDate())) / msPerDay),
        0
      );
      
      // 2. Insert new payment row
      const insertQuery = `
        INSERT INTO payments (
          transaction_id, payment_date, amount, method, note, days_from_start,
          interest_charged, cheque_number, cheque_date, deposit_firm
        ) VALUES ($1, $2, $3, $4, $5, $6, 0, $7, $8, $9)
        RETURNING payment_id
      `;
      
      const { rows: pmtRows } = await client.query(insertQuery, [
        txnId,
        payment_date,
        pmtAmount,
        method || "Cash",
        note || "",
        daysFromStart,
        cheque_number || null,
        cheque_date || null,
        deposit_firm || null,
      ]);
      
      // 3. Compute running payment totals
      const { rows: sumRows } = await client.query(
        "SELECT COALESCE(SUM(amount), 0) AS total_paid FROM payments WHERE transaction_id = $1",
        [txnId]
      );
      const totalPaid = Math.round(Number(sumRows[0].total_paid) * 100) / 100;
      
      // 4. Update parent transaction status
      // We set status to 'Partial'. Overpayment or complete settlements are resolved during Calculate Bill step.
      const status = totalPaid > 0 ? "Partial" : "Pending";
      
      await client.query(`
        UPDATE customer_transactions
        SET payment_status = $1,
            payment_received = $2,
            calc_status = 'Pending',
            final_settlement = NULL,
            interest_amount = 0
        WHERE transaction_id = $3
      `, [status, totalPaid, txnId]);
      
      return pmtRows[0].payment_id;
    });
    
    return NextResponse.json({
      success: true,
      message: "Payment recorded successfully.",
      payment_id: result,
    });
    
  } catch (error: any) {
    console.error("[Payments POST Error]", error);
    return NextResponse.json(
      { success: false, error: error.message || "An error occurred adding payment." },
      { status: 500 }
    );
  }
}
