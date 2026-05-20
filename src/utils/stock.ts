/**
 * S P Spices — Stock Deductions & Inventory History Logger
 * Ported from Python to TypeScript. Integrates with Neon PostgreSQL.
 */

export interface BillItem {
  goods: string;
  bags: number;
  qty: number;
  collection_point: string;
}

/**
 * Inserts a single row into the stock_history log inside an active client transaction.
 */
export async function logStockChange(
  client: any,
  categoryName: string,
  goodName: string,
  location: string,
  changeType: string,
  bagsBefore: number,
  bagsAfter: number,
  kgBefore: number,
  kgAfter: number,
  source: string = ""
): Promise<void> {
  const queryText = `
    INSERT INTO stock_history
      (recorded_at, category_name, good_name, location,
       change_type, bags_before, bags_after, bags_change,
       kg_before, kg_after, kg_change, source)
    VALUES (CURRENT_TIMESTAMP, $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
  `;
  
  const bagsChange = Math.round((bagsAfter - bagsBefore) * 100) / 100;
  const kgChange = Math.round((kgAfter - kgBefore) * 100) / 100;
  
  await client.query(queryText, [
    categoryName,
    goodName,
    location,
    changeType,
    Math.round(bagsBefore * 100) / 100,
    Math.round(bagsAfter * 100) / 100,
    bagsChange,
    Math.round(kgBefore * 100) / 100,
    Math.round(kgAfter * 100) / 100,
    kgChange,
    source,
  ]);
}

/**
 * Deducts sold goods from the stock register.
 * Writes stock_transfers audits and history logs.
 * Returns a list of warning strings (e.g. if stock dropped below zero).
 */
export async function deductStockForSale(
  client: any,
  billItems: BillItem[],
  saleDateStr: string,
  customerName: string
): Promise<string[]> {
  const validLocs = new Set(["Transport", "Shop", "Anandpuri"]);
  const warnings: string[] = [];
  
  for (const it of billItems) {
    // 1. Fetch good_id from stock_goods
    const { rows: goodRows } = await client.query(
      "SELECT good_id FROM stock_goods WHERE good_name = $1",
      [it.goods]
    );
    
    if (goodRows.length === 0) {
      warnings.push(
        `'${it.goods}' not found in Stock Register — stock levels not updated.`
      );
      continue;
    }
    
    const gid = Number(goodRows[0].good_id);
    const loc = it.collection_point;
    
    if (!loc) {
      throw new Error(
        `Cannot deduct stock for '${it.goods}': Collection point is empty. Data integrity error.`
      );
    }
    
    if (!validLocs.has(loc)) {
      warnings.push(
        `'${it.goods}': Unknown collection point '${loc}' — stock levels not updated.`
      );
      continue;
    }
    
    const bagsSold = Number(it.bags);
    const kgSold = Number(it.qty);
    
    // 2. Fetch current stock levels inside the transaction
    const { rows: levelRows } = await client.query(`
      SELECT sl.bags, sl.quantity_kg,
             sg.good_name, sc.category_name
      FROM stock_levels sl
      JOIN stock_goods sg ON sl.good_id = sg.good_id
      JOIN stock_categories sc ON sg.category_id = sc.category_id
      WHERE sl.good_id = $1 AND sl.location = $2
      FOR UPDATE
    `, [gid, loc]);
    
    const currentBags = levelRows.length > 0 ? Number(levelRows[0].bags || 0) : 0;
    const currentKg = levelRows.length > 0 ? Number(levelRows[0].quantity_kg || 0.0) : 0.0;
    const catName = levelRows.length > 0 ? levelRows[0].category_name : "";
    const goodName = levelRows.length > 0 ? levelRows[0].good_name : "";
    
    // 3. Update stock levels
    await client.query(`
      UPDATE stock_levels 
      SET bags = bags - $1, 
          quantity_kg = quantity_kg - $2
      WHERE good_id = $3 AND location = $4
    `, [bagsSold, kgSold, gid, loc]);
    
    // 4. Log the audit movement to stock_transfers
    await client.query(`
      INSERT INTO stock_transfers
        (transfer_date, good_id, from_location, to_location, bags_moved, kg_moved, note)
      VALUES ($1, $2, $3, 'Sold', $4, $5, $6)
    `, [saleDateStr, gid, loc, bagsSold, kgSold, `Bill sale — ${customerName}`]);
    
    // 5. Append chronological stock history log
    try {
      await logStockChange(
        client,
        catName,
        goodName,
        loc,
        "Customer Sale",
        currentBags,
        currentBags - bagsSold,
        currentKg,
        currentKg - kgSold,
        `Customer: ${customerName}`
      );
    } catch (historyErr) {
      console.warn("[Stock History Alert] Could not log history", historyErr);
    }
    
    // 6. Raise warning if stock dropped negative
    const { rows: updatedRows } = await client.query(
      "SELECT bags, quantity_kg FROM stock_levels WHERE good_id = $1 AND location = $2",
      [gid, loc]
    );
    if (updatedRows.length > 0) {
      const updatedBags = Number(updatedRows[0].bags);
      const updatedKg = Number(updatedRows[0].quantity_kg);
      
      if (updatedBags < 0 || updatedKg < 0) {
        warnings.push(
          `⚠ ${it.goods} at ${loc} is now below zero (bags: ${updatedBags}, kg: ${updatedKg.toFixed(1)}) — update stock register.`
        );
      }
    }
  }
  
  return warnings;
}

/**
 * Subtracts bags and kg from Transport stock when reversing or updating a vendor bill.
 * Allows values to go negative (the Stock Register handles negative levels visually).
 * Returns a warning string if stock levels became negative, or null if clear.
 */
export async function reverseBillStock(
  client: any,
  goodId: number,
  bags: number,
  kg: number
): Promise<string | null> {
  const { rows } = await client.query(
    "SELECT bags, quantity_kg FROM stock_levels WHERE good_id = $1 AND location = 'Transport'",
    [goodId]
  );
  
  if (rows.length === 0) {
    return `Stock row not found for good_id=${goodId} — stock not reversed.`;
  }
  
  const currentBags = Number(rows[0].bags || 0);
  const currentKg = Number(rows[0].quantity_kg || 0);
  
  const newBags = currentBags - bags;
  const newKg = currentKg - kg;
  
  await client.query(
    "UPDATE stock_levels SET bags = $1, quantity_kg = $2 WHERE good_id = $3 AND location = 'Transport'",
    [newBags, newKg, goodId]
  );
  
  if (newBags < 0 || newKg < 0) {
    return `Reversal produced negative stock (bags: ${newBags}, kg: ${newKg.toFixed(1)}).`;
  }
  
  return null;
}

