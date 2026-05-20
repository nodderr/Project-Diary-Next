/**
 * S P Spices — Stock Register API Endpoint
 * Handles GET live inventory breakdowns and POST multiplex actions (add category, add good, transfer, bulk update, reset negatives).
 */

import { NextResponse } from "next/server";
import { dbQuery, dbTransaction } from "@/utils/db";
import { logStockChange } from "@/utils/stock";

const LOCATIONS = ["Transport", "Shop", "Anandpuri"];

/**
 * GET — Fetch live inventory dashboard, category breakdown, or specific category details
 */
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const categoryId = searchParams.get("category_id");

    if (categoryId) {
      const catId = Number(categoryId);

      // 1. Fetch category name
      const { rows: catRows } = await dbQuery(
        "SELECT category_name FROM stock_categories WHERE category_id = $1",
        [catId]
      );
      if (catRows.length === 0) {
        return NextResponse.json({ success: false, error: "Category not found." }, { status: 440 });
      }
      const categoryName = catRows[0].category_name;

      // 2. Fetch breakdown levels of all goods in this category across all locations
      const { rows: levelRows } = await dbQuery(`
        SELECT sg.good_id, sg.good_name, sl.location,
               COALESCE(sl.bags, 0) AS bags, 
               COALESCE(sl.quantity_kg, 0) AS quantity_kg
        FROM stock_goods sg
        LEFT JOIN stock_levels sl ON sg.good_id = sl.good_id
        WHERE sg.category_id = $1
        ORDER BY sg.good_name ASC, sl.location ASC
      `, [catId]);

      // 3. Fetch stock transfers history (past 30 days) for this category
      const { rows: historyRows } = await dbQuery(`
        SELECT recorded_at, good_name, location, change_type,
               bags_before, bags_after, bags_change,
               kg_before, kg_after, kg_change, source
        FROM stock_history
        WHERE category_name = $1
          AND recorded_at >= CURRENT_TIMESTAMP - INTERVAL '30 days'
        ORDER BY recorded_at DESC
      `, [categoryName]);

      return NextResponse.json({
        success: true,
        category_name: categoryName,
        levels: levelRows,
        history: historyRows,
      });
    }

    // Default: Return dashboard master summaries & category cards
    // 1. Global totals
    const totalStatsQuery = `
      SELECT
        (SELECT COUNT(*) FROM stock_categories) AS total_categories,
        (SELECT COUNT(*) FROM stock_goods) AS total_goods,
        COALESCE(SUM(bags), 0) AS total_bags,
        COALESCE(SUM(quantity_kg), 0) AS total_kg
      FROM stock_levels
    `;
    const { rows: statRows } = await dbQuery(totalStatsQuery);
    const stats = statRows[0];

    // 2. Negative stock list
    const negativeStockQuery = `
      SELECT sg.good_id, sg.good_name, sc.category_id, sc.category_name, 
             sl.location, sl.bags, sl.quantity_kg
      FROM stock_levels sl
      JOIN stock_goods sg ON sl.good_id = sg.good_id
      JOIN stock_categories sc ON sg.category_id = sc.category_id
      WHERE sl.bags < 0 OR sl.quantity_kg < 0
      ORDER BY sc.category_name ASC, sg.good_name ASC
    `;
    const { rows: negRows } = await dbQuery(negativeStockQuery);

    // 3. List of categories with their nested summaries
    const categoriesQuery = `
      SELECT sc.category_id, sc.category_name,
             COUNT(DISTINCT sg.good_id) AS total_goods,
             COALESCE(SUM(sl.bags), 0) AS total_bags,
             COALESCE(SUM(sl.quantity_kg), 0) AS total_kg
      FROM stock_categories sc
      LEFT JOIN stock_goods sg ON sc.category_id = sg.category_id
      LEFT JOIN stock_levels sl ON sg.good_id = sl.good_id
      GROUP BY sc.category_id, sc.category_name
      ORDER BY sc.category_name ASC
    `;
    const { rows: catList } = await dbQuery(categoriesQuery);

    // 4. Detailed location totals per category card
    const catLocationQuery = `
      SELECT sg.category_id, sl.location,
             COALESCE(SUM(sl.bags), 0) AS bags,
             COALESCE(SUM(sl.quantity_kg), 0) AS quantity_kg
      FROM stock_goods sg
      JOIN stock_levels sl ON sg.good_id = sl.good_id
      GROUP BY sg.category_id, sl.location
    `;
    const { rows: locSummaries } = await dbQuery(catLocationQuery);

    // Construct maps for rapid binding on UI client
    const locationMap: Record<number, Record<string, { bags: number; kg: number }>> = {};
    locSummaries.forEach((row) => {
      const cid = Number(row.category_id);
      if (!locationMap[cid]) locationMap[cid] = {};
      locationMap[cid][row.location] = {
        bags: Number(row.bags),
        kg: Number(row.quantity_kg),
      };
    });

    const categoryCards = catList.map((cat) => {
      const cid = Number(cat.category_id);
      const locBreakdowns: Record<string, { bags: number; kg: number }> = {};
      LOCATIONS.forEach((l) => {
        locBreakdowns[l] = locationMap[cid]?.[l] || { bags: 0, kg: 0 };
      });

      return {
        category_id: cid,
        category_name: cat.category_name,
        total_goods: Number(cat.total_goods),
        total_bags: Number(cat.total_bags),
        total_kg: Number(cat.total_kg),
        locations: locBreakdowns,
      };
    });

    return NextResponse.json({
      success: true,
      stats: {
        total_categories: Number(stats.total_categories),
        total_goods: Number(stats.total_goods),
        total_bags: Number(stats.total_bags),
        total_kg: Number(stats.total_kg),
      },
      negatives: negRows,
      categories: categoryCards,
    });

  } catch (error: any) {
    console.error("[Stock GET API Error]", error);
    return NextResponse.json(
      { success: false, error: error.message || "An error occurred fetching stock information." },
      { status: 500 }
    );
  }
}

/**
 * POST — Perform a stock mutation action
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { action } = body;

    if (!action) {
      return NextResponse.json({ success: false, error: "Action is required." }, { status: 400 });
    }

    switch (action) {
      case "add-category": {
        const { category_name } = body;
        if (!category_name || !category_name.trim()) {
          return NextResponse.json({ success: false, error: "Category name is required." }, { status: 400 });
        }
        const cleanName = category_name.trim();

        const { rows: check } = await dbQuery("SELECT category_id FROM stock_categories WHERE category_name = $1", [cleanName]);
        if (check.length > 0) {
          return NextResponse.json({ success: false, error: `Category '${cleanName}' already exists.` }, { status: 400 });
        }

        const { rows } = await dbQuery("INSERT INTO stock_categories (category_name) VALUES ($1) RETURNING *", [cleanName]);
        return NextResponse.json({ success: true, message: `Added category '${cleanName}'.`, data: rows[0] });
      }

      case "add-good": {
        const { category_id, good_name, initial_levels } = body; // initial_levels = { Transport: { bags, kg }, Shop: { bags, kg }, Anandpuri: { bags, kg } }
        
        if (!category_id || !good_name || !good_name.trim()) {
          return NextResponse.json({ success: false, error: "category_id and good_name are required." }, { status: 400 });
        }
        const cleanGoodName = good_name.trim();
        const cid = Number(category_id);

        const result = await dbTransaction(async (client) => {
          // Check if category exists
          const { rows: catRows } = await client.query("SELECT category_name FROM stock_categories WHERE category_id = $1", [cid]);
          if (catRows.length === 0) throw new Error("Parent category not found.");
          const categoryName = catRows[0].category_name;

          // Check if good already exists in this category
          const { rows: check } = await client.query("SELECT good_id FROM stock_goods WHERE category_id = $1 AND good_name = $2", [cid, cleanGoodName]);
          if (check.length > 0) throw new Error(`Good '${cleanGoodName}' already exists in this category.`);

          // 1. Insert good
          const { rows: newGoodRows } = await client.query(
            "INSERT INTO stock_goods (category_id, good_name) VALUES ($1, $2) RETURNING good_id",
            [cid, cleanGoodName]
          );
          const gid = newGoodRows[0].good_id;

          // 2. Insert stock levels for each location
          for (const loc of LOCATIONS) {
            const bags = Number(initial_levels?.[loc]?.bags || 0);
            const kg = Number(initial_levels?.[loc]?.kg || 0);

            await client.query(
              "INSERT INTO stock_levels (good_id, location, bags, quantity_kg) VALUES ($1, $2, $3, $4)",
              [gid, loc, bags, kg]
            );

            // Log initial level to history if not zero
            if (bags > 0 || kg > 0) {
              await logStockChange(
                client,
                categoryName,
                cleanGoodName,
                loc,
                "Update",
                0, // before
                bags, // after
                0, // before
                kg, // after
                "Initial stock setup"
              );
            }
          }

          return gid;
        });

        return NextResponse.json({ success: true, message: `Added good '${cleanGoodName}' and initialized location levels.`, good_id: result });
      }

      case "transfer": {
        const { good_id, from_location, to_location, transfer_date, bags_moved, kg_moved, note } = body;

        if (!good_id || !from_location || !to_location || !transfer_date || bags_moved === undefined || kg_moved === undefined) {
          return NextResponse.json({ success: false, error: "Missing required transfer fields." }, { status: 400 });
        }

        const gid = Number(good_id);
        const bags = Number(bags_moved);
        const kg = Number(kg_moved);

        if (bags === 0 && kg === 0) {
          return NextResponse.json({ success: false, error: "Cannot transfer zero stock." }, { status: 400 });
        }

        const result = await dbTransaction(async (client) => {
          // Verify source levels
          const { rows: srcRows } = await client.query(`
            SELECT sl.bags, sl.quantity_kg, sg.good_name, sc.category_name
            FROM stock_levels sl
            JOIN stock_goods sg ON sl.good_id = sg.good_id
            JOIN stock_categories sc ON sg.category_id = sc.category_id
            WHERE sl.good_id = $1 AND sl.location = $2
            FOR UPDATE
          `, [gid, from_location]);

          if (srcRows.length === 0) {
            throw new Error(`Stock levels for good not initialized at ${from_location}.`);
          }

          const srcBags = Number(srcRows[0].bags || 0);
          const srcKg = Number(srcRows[0].quantity_kg || 0);
          const goodName = srcRows[0].good_name;
          const categoryName = srcRows[0].category_name;

          if (bags > srcBags) {
            throw new Error(`Insufficient bags at ${from_location} (have ${srcBags}, wanted ${bags}).`);
          }
          if (kg > srcKg) {
            throw new Error(`Insufficient Kg at ${from_location} (have ${srcKg.toFixed(1)}, wanted ${kg.toFixed(1)}).`);
          }

          // Verify destination levels (initialize if missing)
          await client.query(`
            INSERT INTO stock_levels (good_id, location, bags, quantity_kg)
            VALUES ($1, $2, 0, 0)
            ON CONFLICT (good_id, location) DO NOTHING
          `, [gid, to_location]);

          const { rows: dstRows } = await client.query(
            "SELECT bags, quantity_kg FROM stock_levels WHERE good_id = $1 AND location = $2 FOR UPDATE",
            [gid, to_location]
          );
          const dstBags = Number(dstRows[0].bags || 0);
          const dstKg = Number(dstRows[0].quantity_kg || 0);

          // 1. Deduct from source
          await client.query(`
            UPDATE stock_levels 
            SET bags = bags - $1, quantity_kg = quantity_kg - $2
            WHERE good_id = $3 AND location = $4
          `, [bags, kg, gid, from_location]);

          // 2. Add to destination
          await client.query(`
            UPDATE stock_levels 
            SET bags = bags + $1, quantity_kg = quantity_kg + $2
            WHERE good_id = $3 AND location = $4
          `, [bags, kg, gid, to_location]);

          // 3. Log transfer audit
          await client.query(`
            INSERT INTO stock_transfers (transfer_date, good_id, from_location, to_location, bags_moved, kg_moved, note)
            VALUES ($1, $2, $3, $4, $5, $6, $7)
          `, [transfer_date, gid, from_location, to_location, bags, kg, (note || "").trim()]);

          // 4. Log chronological stock history logs
          await logStockChange(
            client,
            categoryName,
            goodName,
            from_location,
            "Transfer Out",
            srcBags,
            srcBags - bags,
            srcKg,
            srcKg - kg,
            `Transferred to ${to_location}`
          );

          await logStockChange(
            client,
            categoryName,
            goodName,
            to_location,
            "Transfer In",
            dstBags,
            dstBags + bags,
            dstKg,
            dstKg + kg,
            `Transferred from ${from_location}`
          );

          return { bags: srcBags - bags, kg: srcKg - kg };
        });

        return NextResponse.json({ success: true, message: `Transferred stock successfully.`, data: result });
      }

      case "update": {
        const { location, category_id, updates } = body; // updates = Array of { good_id, bags, quantity_kg }

        if (!location || !category_id || !updates || !Array.isArray(updates)) {
          return NextResponse.json({ success: false, error: "Missing required parameters." }, { status: 400 });
        }

        const cid = Number(category_id);

        await dbTransaction(async (client) => {
          for (const item of updates) {
            const gid = Number(item.good_id);
            const newBags = Number(item.bags);
            const newKg = Number(item.quantity_kg);

            // Fetch level before update
            const { rows: levelRows } = await client.query(`
              SELECT sl.bags, sl.quantity_kg, sg.good_name, sc.category_name
              FROM stock_levels sl
              JOIN stock_goods sg ON sl.good_id = sg.good_id
              JOIN stock_categories sc ON sg.category_id = sc.category_id
              WHERE sl.good_id = $1 AND sl.location = $2
              FOR UPDATE
            `, [gid, location]);

            const currentBags = levelRows.length > 0 ? Number(levelRows[0].bags || 0) : 0;
            const currentKg = levelRows.length > 0 ? Number(levelRows[0].quantity_kg || 0) : 0.0;
            const goodName = levelRows.length > 0 ? levelRows[0].good_name : "";
            const categoryName = levelRows.length > 0 ? levelRows[0].category_name : "";

            // Update level
            await client.query(`
              INSERT INTO stock_levels (good_id, location, bags, quantity_kg)
              VALUES ($1, $2, $3, $4)
              ON CONFLICT (good_id, location) 
              DO UPDATE SET bags = EXCLUDED.bags, quantity_kg = EXCLUDED.quantity_kg
            `, [gid, location, newBags, newKg]);

            // Log change only if actual numbers modified
            if (Math.abs(currentBags - newBags) > 0.001 || Math.abs(currentKg - newKg) > 0.001) {
              await logStockChange(
                client,
                categoryName,
                goodName,
                location,
                "Update",
                currentBags,
                newBags,
                currentKg,
                newKg,
                "Manual update"
              );
            }
          }
        });

        return NextResponse.json({ success: true, message: `Stock updated successfully at location '${location}'.` });
      }

      case "reset-negatives": {
        const { location } = body;
        if (!location) {
          return NextResponse.json({ success: false, error: "Location is required." }, { status: 400 });
        }

        await dbQuery(`
          UPDATE stock_levels
          SET bags = CASE WHEN bags < 0 THEN 0 ELSE bags END,
              quantity_kg = CASE WHEN quantity_kg < 0 THEN 0.0 ELSE quantity_kg END
          WHERE location = $1
        `, [location]);

        return NextResponse.json({ success: true, message: `Reset negative stock levels to 0 at ${location}.` });
      }

      default:
        return NextResponse.json({ success: false, error: "Unknown action." }, { status: 400 });
    }

  } catch (error: any) {
    console.error("[Stock POST API Error]", error);
    return NextResponse.json(
      { success: false, error: error.message || "An error occurred executing stock action." },
      { status: 500 }
    );
  }
}
