/**
 * S P Spices — Passbook, Cash Book & Automated Allocation Reconciler
 * Ported from Python to TypeScript. Integrates directly with Neon PostgreSQL.
 */

import { pool } from "./db";
import { getDaysBetween } from "./calculator";

export interface PassbookEntry {
  entry_id: number;
  firm: string;
  entry_date: string; // ISO date YYYY-MM-DD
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

export interface CashEntry {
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

/**
 * Computes running balances for a firm's bank account ledger (newest-first).
 * Pending cheques do not alter the main running balance; their listed balance is hypothetical.
 */
export async function computePassbookView(firm: string, client?: any): Promise<PassbookEntry[]> {
  const db = client || pool;
  const queryText = `
    SELECT * FROM passbook_entries 
    WHERE firm = $1 
    ORDER BY entry_date ASC, entry_id ASC
  `;
  const { rows } = await db.query(queryText, [firm]);
  
  if (rows.length === 0) return [];
  
  let running = 0.0;
  const entries: PassbookEntry[] = rows.map((r: any, index: number) => {
    const amount = Number(r.amount);
    const signed_amount = r.txn_type === "Credit" ? amount : -amount;
    const balance_is_pending = r.cheque_status === "Pending";
    
    let balance = 0.0;
    if (balance_is_pending) {
      balance = Math.round((running + signed_amount) * 100) / 100;
    } else {
      running = Math.round((running + signed_amount) * 100) / 100;
      balance = running;
    }
    
    return {
      entry_id: r.entry_id,
      firm: r.firm,
      entry_date: new Date(r.entry_date).toISOString().split("T")[0],
      details: r.details,
      amount,
      txn_type: r.txn_type,
      cheque_number: r.cheque_number,
      cheque_status: r.cheque_status,
      source_type: r.source_type,
      source_id: r.source_id,
      signed_amount,
      balance,
      balance_is_pending,
      s_no: index + 1,
    };
  });
  
  // Return reversed (newest first)
  return entries.reverse();
}

/**
 * Computes running balances for the Cash In Hand book (newest-first).
 */
export async function computeCashView(client?: any): Promise<CashEntry[]> {
  const db = client || pool;
  const queryText = `
    SELECT * FROM cash_in_hand_entries 
    ORDER BY entry_date ASC, entry_id ASC
  `;
  const { rows } = await db.query(queryText);
  
  if (rows.length === 0) return [];
  
  let running = 0.0;
  const entries: CashEntry[] = rows.map((r: any, index: number) => {
    const amount = Number(r.amount);
    const signed_amount = r.txn_type === "Credit" ? amount : -amount;
    running = Math.round((running + signed_amount) * 100) / 100;
    
    return {
      entry_id: r.entry_id,
      entry_date: new Date(r.entry_date).toISOString().split("T")[0],
      details: r.details,
      amount,
      txn_type: r.txn_type,
      source_type: r.source_type,
      source_id: r.source_id,
      signed_amount,
      balance: running,
      s_no: index + 1,
    };
  });
  
  return entries.reverse();
}

/**
 * Allocates a cleared passbook Credit entry to a customer's unpaid transaction.
 * Operates inside a transaction client (does NOT commit or rollback itself).
 */
export async function allocateToCustomer(
  client: any,
  entryId: number,
  customerName: string,
  targetTxnId?: number
): Promise<{ success: boolean; target_txn_id: number | null; message: string }> {
  // Fetch passbook entry
  const { rows: pbRows } = await client.query(
    "SELECT * FROM passbook_entries WHERE entry_id = $1 FOR UPDATE",
    [entryId]
  );
  if (pbRows.length === 0) {
    return { success: false, target_txn_id: null, message: "Passbook entry not found." };
  }
  
  const entry = pbRows[0];
  const pbAmount = Number(entry.amount);
  const pbDate = new Date(entry.entry_date);
  const pbDateStr = pbDate.toISOString().split("T")[0];
  
  // Find outstanding customer transactions
  const { rows: txns } = await client.query(`
    SELECT ct.transaction_id,
           ct.date AS bill_date,
           ct.total_amount,
           COALESCE(SUM(p.amount), 0) AS total_paid
    FROM customer_transactions ct
    LEFT JOIN payments p ON p.transaction_id = ct.transaction_id
    WHERE ct.customer_name = $1
      AND ct.calc_status != 'Calculated'
      AND ct.payment_status != 'Paid'
    GROUP BY ct.transaction_id, ct.date, ct.total_amount
    ORDER BY (ct.total_amount - COALESCE(SUM(p.amount), 0)) DESC,
             ct.date ASC
  `, [customerName]);
  
  if (txns.length === 0) {
    return {
      success: false,
      target_txn_id: null,
      message: `Customer '${customerName}' has no eligible unpaid transactions. Allocation skipped — entry remains as Suspense.`,
    };
  }
  
  let target;
  if (targetTxnId !== undefined && targetTxnId !== null) {
    target = txns.find((t: any) => Number(t.transaction_id) === targetTxnId);
    if (!target) {
      return {
        success: false,
        target_txn_id: null,
        message: "The selected transaction is no longer eligible. Please refresh and try again.",
      };
    }
  } else {
    // Greedy Allocation: Pick the transaction with the highest outstanding amount
    target = txns[0];
  }
  
  const tid = Number(target.transaction_id);
  const oldPaid = Number(target.total_paid);
  const billDate = new Date(target.bill_date);
  const daysFromStart = getDaysBetween(billDate, pbDate);
  
  // 1. Insert allocated payment entry
  await client.query(`
    INSERT INTO payments 
      (transaction_id, payment_date, amount, method, note, days_from_start, interest_charged)
    VALUES ($1, $2, $3, 'Bank Transfer', $4, $5, 0)
  `, [tid, pbDateStr, pbAmount, `Auto-allocated from passbook #${entryId}`, daysFromStart]);
  
  // 2. Update customer transaction status
  const newTotalPaid = Math.round((oldPaid + pbAmount) * 100) / 100;
  const newStatus = newTotalPaid > 0 ? "Partial" : "Pending";
  
  await client.query(`
    UPDATE customer_transactions
    SET payment_status = $1,
        payment_received = $2,
        calc_status = 'Pending',
        final_settlement = NULL,
        interest_amount = 0
    WHERE transaction_id = $3
  `, [newStatus, newTotalPaid, tid]);
  
  // 3. Link passbook entry to customer and transaction
  await client.query(`
    UPDATE passbook_entries
    SET details = $1,
        source_type = 'CustomerAllocation',
        source_id = $2
    WHERE entry_id = $3
  `, [customerName, tid, entryId]);
  
  return {
    success: true,
    target_txn_id: tid,
    message: `Allocated to '${customerName}' (Txn #${tid}).`,
  };
}

/**
 * Reverses a CustomerAllocation matching:
 * Removes linked payment, resets transaction status to Pending/Partial, and reverts bank entry to Suspense.
 */
export async function unlinkAllocation(
  client: any,
  entryId: number
): Promise<{ success: boolean; message: string }> {
  // Fetch passbook entry
  const { rows: pbRows } = await client.query(
    "SELECT * FROM passbook_entries WHERE entry_id = $1 FOR UPDATE",
    [entryId]
  );
  if (pbRows.length === 0) {
    return { success: false, message: "Entry not found." };
  }
  
  const entry = pbRows[0];
  const tid = entry.source_id ? Number(entry.source_id) : null;
  
  if (tid) {
    // 1. Delete linked payment
    const likeNote = `Auto-allocated from passbook #${entryId}%`;
    await client.query(
      "DELETE FROM payments WHERE transaction_id = $1 AND note LIKE $2",
      [tid, likeNote]
    );
    
    // 2. Fetch updated payments total
    const { rows: pmtSum } = await client.query(
      "SELECT COALESCE(SUM(amount), 0) AS total_paid FROM payments WHERE transaction_id = $1",
      [tid]
    );
    const newPaid = Math.round(Number(pmtSum[0].total_paid) * 100) / 100;
    const newStatus = newPaid > 0 ? "Partial" : "Pending";
    
    // 3. Revert transaction status
    await client.query(`
      UPDATE customer_transactions
      SET payment_status = $1,
          payment_received = $2,
          calc_status = 'Pending',
          final_settlement = NULL,
          interest_amount = 0
      WHERE transaction_id = $3
    `, [newStatus, newPaid, tid]);
  }
  
  // 4. Reset passbook details back to Suspense pool
  await client.query(`
    UPDATE passbook_entries
    SET details = 'Suspense',
        source_type = 'Manual',
        source_id = NULL
    WHERE entry_id = $1
  `, [entryId]);
  
  return { success: true, message: "Entry unlinked and reverted to Suspense successfully." };
}
