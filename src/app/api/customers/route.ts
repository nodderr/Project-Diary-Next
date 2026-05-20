/**
 * S P Spices — Customers Directory API Endpoint
 * Computes unique customer directories and their total outstanding balances from the transactions table.
 */

import { NextResponse } from "next/server";
import { dbQuery } from "@/utils/db";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search") || "";

    let queryText = `
      SELECT 
        customer_name,
        COUNT(*) as total_bills,
        COALESCE(SUM(total_amount), 0) as total_billed,
        COALESCE(SUM(payment_received), 0) as total_received,
        COALESCE(SUM(total_amount - payment_received), 0) as balance
      FROM customer_transactions
    `;

    const params: any[] = [];
    if (search) {
      params.push(`%${search}%`);
      queryText += ` WHERE customer_name ILIKE $1`;
    }

    queryText += ` GROUP BY customer_name ORDER BY balance DESC, customer_name ASC`;

    const { rows } = await dbQuery(queryText, params);

    // Compute global directory stats
    const statsQuery = `
      SELECT 
        COUNT(DISTINCT customer_name) as total_customers,
        COALESCE(SUM(total_amount), 0) as global_billed,
        COALESCE(SUM(payment_received), 0) as global_received,
        COALESCE(SUM(total_amount - payment_received), 0) as global_balance
      FROM customer_transactions
    `;
    const { rows: statsRows } = await dbQuery(statsQuery);
    const stats = statsRows[0] || {
      total_customers: 0,
      global_billed: 0,
      global_received: 0,
      global_balance: 0,
    };

    return NextResponse.json({
      success: true,
      data: rows.map(r => ({
        customer_name: r.customer_name,
        total_bills: Number(r.total_bills),
        total_billed: Number(r.total_billed),
        total_received: Number(r.total_received),
        balance: Number(r.balance),
      })),
      stats: {
        total_customers: Number(stats.total_customers),
        global_billed: Number(stats.global_billed),
        global_received: Number(stats.global_received),
        global_balance: Number(stats.global_balance),
      }
    });

  } catch (error: any) {
    console.error("[Customers API GET Error]", error);
    return NextResponse.json(
      { success: false, error: error.message || "An error occurred fetching customer list." },
      { status: 500 }
    );
  }
}
