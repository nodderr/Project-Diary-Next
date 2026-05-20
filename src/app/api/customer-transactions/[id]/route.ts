/**
 * S P Spices — Customer Transaction Individual API Endpoint
 * Handles PUT (details updates or settlement locking) and DELETE (reversing stock deductions).
 */

import { NextResponse } from "next/server";
import { dbQuery, dbTransaction } from "@/utils/db";
import { logStockChange } from "@/utils/stock";

export async function PUT(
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
      action,
      // Lock settlement payload
      final_settlement,
      interest_amount,
      discount_amount,
      brokerage_amount,
      days_overdue,
      // General update payload
      customer_name,
      date,
      interest_rate_pct,
      discount_pct,
      grace_days,
      bill_sent,
      cheque_number,
      cheque_date,
      deposit_firm,
    } = body;

    if (action === "lock-settlement") {
      const lockQuery = `
        UPDATE customer_transactions
        SET final_settlement = $1,
            interest_amount = $2,
            discount_amount = $3,
            brokerage_amount = $4,
            days_overdue = $5,
            calc_status = 'Calculated'
        WHERE transaction_id = $6
      `;
      await dbQuery(lockQuery, [
        Number(final_settlement),
        Number(interest_amount),
        Number(discount_amount || 0),
        Number(brokerage_amount || 0),
        Number(days_overdue || 0),
        txnId,
      ]);

      return NextResponse.json({
        success: true,
        message: "Settlement values locked and calculated successfully.",
      });
    }

    // General field updates
    const updates: string[] = [];
    const dbParams: any[] = [];

    if (customer_name !== undefined) {
      dbParams.push(customer_name.trim());
      updates.push(`customer_name = $${dbParams.length}`);
    }
    if (date !== undefined) {
      dbParams.push(date);
      updates.push(`date = $${dbParams.length}`);
    }
    if (interest_rate_pct !== undefined) {
      dbParams.push(Number(interest_rate_pct));
      updates.push(`interest_rate_pct = $${dbParams.length}`);
    }
    if (discount_pct !== undefined) {
      dbParams.push(Number(discount_pct));
      updates.push(`discount_pct = $${dbParams.length}`);
    }
    if (grace_days !== undefined) {
      dbParams.push(Number(grace_days));
      updates.push(`grace_days = $${dbParams.length}`);
    }
    if (bill_sent !== undefined) {
      dbParams.push(bill_sent === null ? null : Number(bill_sent));
      updates.push(`bill_sent = $${dbParams.length}`);
    }
    if (cheque_number !== undefined) {
      dbParams.push(cheque_number || null);
      updates.push(`cheque_number = $${dbParams.length}`);
    }
    if (cheque_date !== undefined) {
      dbParams.push(cheque_date || null);
      updates.push(`cheque_date = $${dbParams.length}`);
    }
    if (deposit_firm !== undefined) {
      dbParams.push(deposit_firm || null);
      updates.push(`deposit_firm = $${dbParams.length}`);
    }

    if (updates.length === 0) {
      return NextResponse.json(
        { success: false, error: "No fields to update." },
        { status: 400 }
      );
    }

    // Since details are modified, reset calc status to Pending
    dbParams.push(txnId);
    const updateQuery = `
      UPDATE customer_transactions
      SET ${updates.join(", ")}, calc_status = 'Pending', final_settlement = NULL
      WHERE transaction_id = $${dbParams.length}
    `;

    await dbQuery(updateQuery, dbParams);

    return NextResponse.json({
      success: true,
      message: "Customer transaction updated successfully.",
    });

  } catch (error: any) {
    console.error("[Customer PUT Sub-resource Error]", error);
    return NextResponse.json(
      { success: false, error: error.message || "An error occurred updating transaction." },
      { status: 500 }
    );
  }
}

export async function DELETE(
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

    const result = await dbTransaction(async (client) => {
      // 1. Fetch transaction and items to reverse stock
      const { rows: txnRows } = await client.query(
        "SELECT customer_name, date FROM customer_transactions WHERE transaction_id = $1 FOR UPDATE",
        [txnId]
      );
      if (txnRows.length === 0) {
        throw new Error("Customer transaction not found.");
      }

      const txn = txnRows[0];

      const { rows: itemRows } = await client.query(`
        SELECT ti.*, sg.good_name, sc.category_name
        FROM transaction_items ti
        JOIN stock_goods sg ON ti.type_of_goods = sg.good_name
        JOIN stock_categories sc ON sg.category_id = sc.category_id
        WHERE ti.transaction_id = $1
      `, [txnId]);

      // 2. Transactionally reverse stock levels
      const warnings: string[] = [];
      for (const item of itemRows) {
        const loc = item.collection_point;
        if (!loc) continue;

        const bagsReversed = Number(item.bags || 0);
        const kgReversed = Number(item.quantity || 0);

        // Fetch current levels for audit logging
        const { rows: lvlRows } = await client.query(`
          SELECT bags, quantity_kg FROM stock_levels
          WHERE good_id = (SELECT good_id FROM stock_goods WHERE good_name = $1)
            AND location = $2
          FOR UPDATE
        `, [item.good_name, loc]);

        const currentBags = lvlRows.length > 0 ? Number(lvlRows[0].bags || 0) : 0;
        const currentKg = lvlRows.length > 0 ? Number(lvlRows[0].quantity_kg || 0) : 0;

        // Re-add stock
        await client.query(`
          UPDATE stock_levels
          SET bags = bags + $1,
              quantity_kg = quantity_kg + $2
          WHERE good_id = (SELECT good_id FROM stock_goods WHERE good_name = $3)
            AND location = $4
        `, [bagsReversed, kgReversed, item.good_name, loc]);

        // Audit log the reversal transfer
        await client.query(`
          INSERT INTO stock_transfers (transfer_date, good_id, from_location, to_location, bags_moved, kg_moved, note)
          VALUES (CURRENT_DATE, (SELECT good_id FROM stock_goods WHERE good_name = $1), 'Sold', $2, $3, $4, $5)
        `, [loc, bagsReversed, kgReversed, `Sale Reversal — ${txn.customer_name}`]);

        // Audit log chronological history
        try {
          await logStockChange(
            client,
            item.category_name,
            item.good_name,
            loc,
            "Sale Reversal",
            currentBags,
            currentBags + bagsReversed,
            currentKg,
            currentKg + kgReversed,
            `Customer: ${txn.customer_name}`
          );
        } catch (auditErr) {
          console.warn("[Stock Reversal Audit Err]", auditErr);
        }
      }

      // 3. Delete linked payments
      await client.query("DELETE FROM payments WHERE transaction_id = $1", [txnId]);

      // 4. Delete transaction (cascades to items automatically due to REFERENCES ... ON DELETE CASCADE)
      await client.query("DELETE FROM customer_transactions WHERE transaction_id = $1", [txnId]);

      return { success: true, warnings };
    });

    return NextResponse.json({
      success: true,
      message: "Customer transaction deleted successfully and inventory levels reversed.",
      warnings: result.warnings,
    });

  } catch (error: any) {
    console.error("[Customer DELETE Sub-resource Error]", error);
    return NextResponse.json(
      { success: false, error: error.message || "An error occurred deleting transaction." },
      { status: 500 }
    );
  }
}
