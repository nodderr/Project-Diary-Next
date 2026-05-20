/**
 * S P Spices — Bank Passbook Reconciler Unlinking API Route
 * Reverses a customer payment matching and rolls back bank entries to Suspense.
 */

import { NextResponse } from "next/server";
import { dbTransaction } from "@/utils/db";
import { unlinkAllocation } from "@/utils/passbook";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { entry_id } = body;
    
    if (!entry_id) {
      return NextResponse.json(
        { success: false, error: "entry_id is required." },
        { status: 400 }
      );
    }
    
    const result = await dbTransaction(async (client) => {
      return await unlinkAllocation(client, Number(entry_id));
    });
    
    if (result.success) {
      return NextResponse.json({
        success: true,
        message: result.message,
      });
    } else {
      return NextResponse.json(
        { success: false, error: result.message },
        { status: 422 }
      );
    }
    
  } catch (error: any) {
    console.error("[Passbook Unlink Error]", error);
    return NextResponse.json(
      { success: false, error: error.message || "An error occurred during unlinking." },
      { status: 500 }
    );
  }
}
