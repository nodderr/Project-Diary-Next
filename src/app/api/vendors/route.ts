/**
 * S P Spices — Vendors directory API Endpoint
 * Handles fetching all vendors (with aggregated balances) and adding new vendors.
 */

import { NextResponse } from "next/server";
import { dbQuery } from "@/utils/db";

/**
 * GET — Fetch all vendors with their net balance aggregates
 */
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search") || "";

    // Query vendors list
    let vendorsQuery = `
      SELECT v.vendor_id, v.vendor_name,
             COALESCE(SUM(ve.amount), 0) AS balance,
             COALESCE(SUM(CASE WHEN ve.amount < 0 THEN ve.amount ELSE 0 END), 0) AS total_bills,
             COALESCE(SUM(CASE WHEN ve.amount > 0 THEN ve.amount ELSE 0 END), 0) AS total_payments
      FROM vendors v
      LEFT JOIN vendor_entries ve ON v.vendor_id = ve.vendor_id
    `;

    const params: any[] = [];
    if (search) {
      params.push(`%${search}%`);
      vendorsQuery += ` WHERE v.vendor_name ILIKE $1`;
    }

    vendorsQuery += `
      GROUP BY v.vendor_id, v.vendor_name
      ORDER BY v.vendor_name ASC
    `;

    const { rows } = await dbQuery(vendorsQuery, params);
    
    // Calculate global stats
    const statsQuery = `
      SELECT 
        COUNT(DISTINCT vendor_id) AS total_vendors,
        COALESCE(SUM(CASE WHEN amount < 0 THEN amount ELSE 0 END), 0) AS global_bills,
        COALESCE(SUM(CASE WHEN amount > 0 THEN amount ELSE 0 END), 0) AS global_payments,
        COALESCE(SUM(amount), 0) AS global_balance
      FROM vendor_entries
    `;
    const { rows: statsRows } = await dbQuery(statsQuery);
    const stats = statsRows[0] || { total_vendors: 0, global_bills: 0, global_payments: 0, global_balance: 0 };

    return NextResponse.json({
      success: true,
      data: rows,
      stats: {
        total_vendors: Number(stats.total_vendors),
        global_bills: Number(stats.global_bills),
        global_payments: Number(stats.global_payments),
        global_balance: Number(stats.global_balance),
      }
    });
  } catch (error: any) {
    console.error("[Vendors GET API Error]", error);
    return NextResponse.json(
      { success: false, error: error.message || "An error occurred fetching vendors." },
      { status: 500 }
    );
  }
}

/**
 * POST — Add a new vendor to the directory
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { vendor_name } = body;

    if (!vendor_name || !vendor_name.trim()) {
      return NextResponse.json(
        { success: false, error: "Vendor name is required." },
        { status: 400 }
      );
    }

    const trimmedName = vendor_name.trim();

    // Check if vendor already exists
    const checkQuery = `SELECT vendor_id FROM vendors WHERE vendor_name = $1`;
    const { rows: checkRows } = await dbQuery(checkQuery, [trimmedName]);
    
    if (checkRows.length > 0) {
      return NextResponse.json(
        { success: false, error: `Vendor '${trimmedName}' already exists.` },
        { status: 400 }
      );
    }

    // Insert new vendor
    const insertQuery = `
      INSERT INTO vendors (vendor_name)
      VALUES ($1)
      RETURNING vendor_id, vendor_name
    `;
    const { rows } = await dbQuery(insertQuery, [trimmedName]);

    return NextResponse.json({
      success: true,
      message: "Vendor created successfully.",
      data: rows[0],
    });
  } catch (error: any) {
    console.error("[Vendors POST API Error]", error);
    return NextResponse.json(
      { success: false, error: error.message || "An error occurred saving vendor." },
      { status: 500 }
    );
  }
}
