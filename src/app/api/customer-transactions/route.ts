/**
 * S P Spices — Customer Transactions API Endpoint
 * Handles GET listings and nested POST transactions with transactional stock deductions.
 */

import { NextResponse } from "next/server";
import { dbQuery, dbTransaction } from "@/utils/db";
import { deductStockForSale } from "@/utils/stock";

/**
 * GET — Fetch all customer transactions
 */
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search") || "";
    const broker = searchParams.get("broker_id") || "";
    
    let queryText = `
      SELECT ct.*, b.broker_name 
      FROM customer_transactions ct
      LEFT JOIN brokers b ON ct.broker_id = b.broker_id
    `;
    
    const params: any[] = [];
    const conditions: string[] = [];
    
    if (search) {
      params.push(`%${search}%`);
      conditions.push(`ct.customer_name ILIKE $${params.length}`);
    }
    
    if (broker) {
      params.push(Number(broker));
      conditions.push(`ct.broker_id = $${params.length}`);
    }
    
    if (conditions.length > 0) {
      queryText += ` WHERE ${conditions.join(" AND ")}`;
    }
    
    queryText += ` ORDER BY ct.date DESC, ct.transaction_id DESC`;
    
    const { rows } = await dbQuery(queryText, params);
    return NextResponse.json({ success: true, data: rows });
  } catch (error: any) {
    console.error("[Customer GET API Error]", error);
    return NextResponse.json(
      { success: false, error: error.message || "An error occurred fetching transactions." },
      { status: 500 }
    );
  }
}

/**
 * POST — Insert a new billing transaction with item lines and stock deduction
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const {
      broker_id,
      customer_name,
      date,
      type_of_goods,
      bags,
      quantity,
      rate,
      total_amount,
      payment_method,
      interest_rate_pct,
      discount_pct,
      grace_days,
      bill_sent,
      items, // Expecting array of { goods, bags, bag_rate, qty, rate, freight, collection_point }
    } = body;
    
    if (!customer_name || !date || !items || !Array.isArray(items) || items.length === 0) {
      return NextResponse.json(
        { success: false, error: "Missing required fields or item list." },
        { status: 400 }
      );
    }
    
    const result = await dbTransaction(async (client) => {
      // 1. Insert master transaction row
      const txnQuery = `
        INSERT INTO customer_transactions (
          broker_id, customer_name, date, type_of_goods, bags, quantity, rate,
          total_amount, payment_status, payment_method, interest_rate_pct,
          discount_pct, grace_days, bill_sent, calc_status, payment_received
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'Pending', $9, $10, $11, $12, $13, 'Pending', 0)
        RETURNING transaction_id
      `;
      
      const { rows } = await client.query(txnQuery, [
        broker_id ? Number(broker_id) : null,
        customer_name.trim(),
        date,
        type_of_goods || "",
        Number(bags || 0),
        Number(quantity || 0),
        Number(rate || 0),
        Number(total_amount || 0),
        payment_method || "Cash",
        Number(interest_rate_pct || 0),
        Number(discount_pct || 0),
        Number(grace_days || 0),
        bill_sent ? Number(bill_sent) : null,
      ]);
      
      const transactionId = rows[0].transaction_id;
      
      // 2. Insert item line details
      const itemInsertQuery = `
        INSERT INTO transaction_items (
          transaction_id, type_of_goods, bags, bag_rate, quantity, rate, freight,
          collection_point, line_total
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      `;
      
      const stockItemsToDeduct = [];
      
      for (const item of items) {
        const lineTotal = Number(item.bags || 0) * Number(item.bag_rate || 0) + Number(item.qty || 0) * Number(item.rate || 0);
        await client.query(itemInsertQuery, [
          transactionId,
          item.goods,
          Number(item.bags || 0),
          Number(item.bag_rate || 0),
          Number(item.qty || 0),
          Number(item.rate || 0),
          Number(item.freight || 0),
          item.collection_point || "",
          lineTotal,
        ]);
        
        stockItemsToDeduct.push({
          goods: item.goods,
          bags: Number(item.bags || 0),
          qty: Number(item.qty || 0),
          collection_point: item.collection_point,
        });
      }
      
      // 3. Deduct stock and record audit history
      const warnings = await deductStockForSale(client, stockItemsToDeduct, date, customer_name);
      
      return { transactionId, warnings };
    });
    
    return NextResponse.json({
      success: true,
      message: "Transaction and nested items created successfully.",
      transaction_id: result.transactionId,
      warnings: result.warnings,
    });
    
  } catch (error: any) {
    console.error("[Customer POST API Error]", error);
    return NextResponse.json(
      { success: false, error: error.message || "An error occurred writing transaction." },
      { status: 500 }
    );
  }
}
