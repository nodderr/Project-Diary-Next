/**
 * S P Spices — Brokers Directory API Endpoint
 * Handles GET listings and POST creation of brokers.
 */

import { NextResponse } from "next/server";
import { dbQuery } from "@/utils/db";

export async function GET() {
  try {
    const { rows } = await dbQuery("SELECT * FROM brokers ORDER BY broker_name ASC");
    return NextResponse.json({ success: true, data: rows });
  } catch (error: any) {
    console.error("[Brokers GET API Error]", error);
    return NextResponse.json(
      { success: false, error: error.message || "An error occurred fetching brokers." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { broker_name } = body;

    if (!broker_name || !broker_name.trim()) {
      return NextResponse.json(
        { success: false, error: "Broker name is required." },
        { status: 400 }
      );
    }

    const { rows } = await dbQuery(
      "INSERT INTO brokers (broker_name) VALUES ($1) ON CONFLICT (broker_name) DO UPDATE SET broker_name = EXCLUDED.broker_name RETURNING broker_id",
      [broker_name.trim()]
    );

    return NextResponse.json({
      success: true,
      message: "Broker created successfully.",
      broker_id: rows[0].broker_id,
    });
  } catch (error: any) {
    console.error("[Brokers POST API Error]", error);
    return NextResponse.json(
      { success: false, error: error.message || "An error occurred adding broker." },
      { status: 500 }
    );
  }
}
