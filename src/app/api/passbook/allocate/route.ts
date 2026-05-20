/**
 * S P Spices — Bank Passbook Reconciler Allocation API Route
 * Handles linking suspense deposits to customer invoices inside single database transactions.
 */

import { NextResponse } from "next/server";
import { dbTransaction } from "@/utils/db";
import { allocateToCustomer } from "@/utils/passbook";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { entry_id, customer_name, target_txn_id } = body;
    
    if (!entry_id || !customer_name) {
      return NextResponse.json(
        { success: false, error: "entry_id and customer_name are required." },
        { status: 400 }
      );
    }
    
    const result = await dbTransaction(async (client) => {
      return await allocateToCustomer(
        client,
        Number(entry_id),
        customer_name,
        target_txn_id ? Number(target_txn_id) : undefined
      );
    });
    
    if (result.success) {
      return NextResponse.json({
        success: true,
        message: result.message,
        target_txn_id: result.target_txn_id,
      });
    } else {
      return NextResponse.json(
        { success: false, error: result.message },
        { status: 422 }
      );
    }
    
  } catch (error: any) {
    console.error("[Passbook Allocation Error]", error);
    return NextResponse.json(
      { success: false, error: error.message || "An error occurred during payment matching." },
      { status: 500 }
    );
  }
}
