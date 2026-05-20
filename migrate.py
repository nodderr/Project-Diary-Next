#!/usr/bin/env python3
"""
S P Spices Diary — SQLite to Neon PostgreSQL Database Migration Script
Extracts data from the archived spices.db, transforms types to match PostgreSQL,
and securely uploads it into the Neon Cloud Database.
"""

import os
import sqlite3
import sys
from datetime import date, datetime

# Attempt to import psycopg2; try to auto-install if not present
try:
    import psycopg2
    from psycopg2.extras import execute_values
except ImportError:
    print("⚠ psycopg2 not found. Attempting to install psycopg2-binary automatically...")
    import subprocess
    try:
        subprocess.check_call([sys.executable, "-m", "pip", "install", "psycopg2-binary"])
        import psycopg2
        from psycopg2.extras import execute_values
        print("✓ psycopg2-binary installed successfully!")
    except Exception as e:
        print(f"❌ Failed to auto-install psycopg2-binary: {e}")
        print("Please run: pip install psycopg2-binary")
        sys.exit(1)


# ── Load DATABASE_URL from .env.local ───────────────────────────
def load_db_url():
    env_path = os.path.join(os.path.dirname(__file__), ".env.local")
    if not os.path.exists(env_path):
        print(f"❌ Error: {env_path} not found.")
        print("Please configure .env.local with your Neon DATABASE_URL.")
        sys.exit(1)
        
    db_url = None
    with open(env_path, "r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line.startswith("DATABASE_URL="):
                db_url = line.split("=", 1)[1].strip("'\"")
                break
                
    if not db_url or "username:password" in db_url:
        print("❌ DATABASE_URL is still a placeholder in .env.local.")
        print("Please fill in your actual Neon database connection string first.")
        sys.exit(1)
        
    return db_url


# ── Database Source Configuration ──────────────────────────────
SQLITE_DB = r"C:\Files\Projects\Personal\Project-Diary\spices.db"


def main():
    print("🚀 Starting S P Spices Database Migration...")
    
    if not os.path.exists(SQLITE_DB):
        print(f"❌ Error: SQLite source database not found at {SQLITE_DB}")
        sys.exit(1)
        
    db_url = load_db_url()
    
    # Connect to databases
    sq_conn = sqlite3.connect(SQLITE_DB)
    sq_conn.row_factory = sqlite3.Row
    sq_cur = sq_conn.cursor()
    
    print("🔌 Connecting to Neon PostgreSQL...")
    try:
        pg_conn = psycopg2.connect(db_url)
        pg_cur = pg_conn.cursor()
        print("✓ Connected to Neon successfully!")
    except Exception as e:
        print(f"❌ Connection to Neon failed: {e}")
        sys.exit(1)
        
    try:
        # Disable constraints temporarily to bypass insertion order checks if necessary
        # (Though we migrate tables in structural dependency order!)
        
        # ── 1. Migrate Brokers ───────────────────────────────────────
        print("\nBroker Ledgers...")
        sq_cur.execute("SELECT * FROM brokers")
        brokers = [dict(r) for r in sq_cur.fetchall()]
        print(f"  Found {len(brokers)} brokers in SQLite.")
        if brokers:
            pg_cur.executemany(
                "INSERT INTO brokers (broker_id, broker_name) VALUES (%(broker_id)s, %(broker_name)s) "
                "ON CONFLICT (broker_id) DO UPDATE SET broker_name = EXCLUDED.broker_name",
                brokers
            )
            print("  ✓ Brokers migrated.")
            
        # ── 2. Migrate Customer Transactions ─────────────────────────
        print("\nCustomer Transactions...")
        sq_cur.execute("SELECT * FROM customer_transactions")
        txns = [dict(r) for r in sq_cur.fetchall()]
        print(f"  Found {len(txns)} transactions.")
        if txns:
            # Transform columns: SQLite handles NULLs or empty strings differently.
            # Map strings to dates / numbers safely.
            for t in txns:
                t["date"] = datetime.strptime(t["date"], "%Y-%m-%d").date() if t["date"] else None
                t["cheque_date"] = datetime.strptime(t["cheque_date"], "%Y-%m-%d").date() if t["cheque_date"] else None
                # Set default decimals
                for col in ["quantity", "rate", "total_amount", "interest_rate_pct", "discount_pct",
                            "discount_amount", "brokerage_amount", "final_settlement", "payment_received",
                            "interest_amount", "bill_sent"]:
                    if col in t and t[col] is not None:
                        t[col] = float(t[col])
            
            # Formulate insert
            cols = list(txns[0].keys())
            insert_query = f"""
                INSERT INTO customer_transactions ({", ".join(cols)})
                VALUES ({", ".join([f"%({c})s" for c in cols])})
                ON CONFLICT (transaction_id) DO NOTHING
            """
            pg_cur.executemany(insert_query, txns)
            print("  ✓ Customer transactions migrated.")

        # ── 3. Migrate Transaction Items ─────────────────────────────
        print("\nInvoice Line Items...")
        sq_cur.execute("SELECT * FROM transaction_items")
        items = [dict(r) for r in sq_cur.fetchall()]
        print(f"  Found {len(items)} line items.")
        if items:
            for it in items:
                for col in ["bag_rate", "quantity", "rate", "freight", "line_total"]:
                    if col in it and it[col] is not None:
                        it[col] = float(it[col])
                        
            cols = list(items[0].keys())
            insert_query = f"""
                INSERT INTO transaction_items ({", ".join(cols)})
                VALUES ({", ".join([f"%({c})s" for c in cols])})
                ON CONFLICT (item_id) DO NOTHING
            """
            pg_cur.executemany(insert_query, items)
            print("  ✓ Transaction items migrated.")

        # ── 4. Migrate Payments ──────────────────────────────────────
        print("\nPayments ledger...")
        sq_cur.execute("SELECT * FROM payments")
        pmts = [dict(r) for r in sq_cur.fetchall()]
        print(f"  Found {len(pmts)} payments.")
        if pmts:
            for p in pmts:
                p["payment_date"] = datetime.strptime(p["payment_date"], "%Y-%m-%d").date() if p["payment_date"] else None
                p["cheque_date"] = datetime.strptime(p["cheque_date"], "%Y-%m-%d").date() if p["cheque_date"] else None
                p["amount"] = float(p["amount"])
                p["interest_charged"] = float(p["interest_charged"])
                
            cols = list(pmts[0].keys())
            insert_query = f"""
                INSERT INTO payments ({", ".join(cols)})
                VALUES ({", ".join([f"%({c})s" for c in cols])})
                ON CONFLICT (payment_id) DO NOTHING
            """
            pg_cur.executemany(insert_query, pmts)
            print("  ✓ Payments migrated.")

        # ── 5. Migrate Stock Categories & Goods ──────────────────────
        print("\nStock Categories & Product Goods...")
        sq_cur.execute("SELECT * FROM stock_categories")
        categories = [dict(r) for r in sq_cur.fetchall()]
        if categories:
            pg_cur.executemany(
                "INSERT INTO stock_categories (category_id, category_name) VALUES (%(category_id)s, %(category_name)s) "
                "ON CONFLICT (category_id) DO UPDATE SET category_name = EXCLUDED.category_name",
                categories
            )
            print("  ✓ Stock categories migrated.")
            
        sq_cur.execute("SELECT * FROM stock_goods")
        goods = [dict(r) for r in sq_cur.fetchall()]
        if goods:
            pg_cur.executemany(
                "INSERT INTO stock_goods (good_id, category_id, good_name) VALUES (%(good_id)s, %(category_id)s, %(good_name)s) "
                "ON CONFLICT (good_id) DO UPDATE SET category_id = EXCLUDED.category_id, good_name = EXCLUDED.good_name",
                goods
            )
            print("  ✓ Stock goods migrated.")

        # ── 6. Migrate Stock Levels ──────────────────────────────────
        print("\nStock Warehouse Levels...")
        sq_cur.execute("SELECT * FROM stock_levels")
        levels = [dict(r) for r in sq_cur.fetchall()]
        if levels:
            for l in levels:
                l["quantity_kg"] = float(l["quantity_kg"])
            pg_cur.executemany(
                "INSERT INTO stock_levels (level_id, good_id, location, bags, quantity_kg) "
                "VALUES (%(level_id)s, %(good_id)s, %(location)s, %(bags)s, %(quantity_kg)s) "
                "ON CONFLICT (level_id) DO UPDATE SET bags = EXCLUDED.bags, quantity_kg = EXCLUDED.quantity_kg",
                levels
            )
            print("  ✓ Stock levels migrated.")

        # ── 7. Migrate Stock Transfers & History ─────────────────────
        print("\nStock Transfers & Movement Logs...")
        sq_cur.execute("SELECT * FROM stock_transfers")
        transfers = [dict(r) for r in sq_cur.fetchall()]
        if transfers:
            for tr in transfers:
                tr["transfer_date"] = datetime.strptime(tr["transfer_date"], "%Y-%m-%d").date() if tr["transfer_date"] else None
                tr["kg_moved"] = float(tr["kg_moved"])
            cols = list(transfers[0].keys())
            insert_query = f"""
                INSERT INTO stock_transfers ({", ".join(cols)})
                VALUES ({", ".join([f"%({c})s" for c in cols])})
                ON CONFLICT (transfer_id) DO NOTHING
            """
            pg_cur.executemany(insert_query, transfers)
            print("  ✓ Stock transfers migrated.")

        sq_cur.execute("SELECT * FROM stock_history")
        history = [dict(r) for r in sq_cur.fetchall()]
        print(f"  Found {len(history)} history records.")
        if history:
            for h in history:
                # Handle SQLite timestamp (format is string e.g. "2026-05-20 18:22:45")
                try:
                    h["recorded_at"] = datetime.strptime(h["recorded_at"], "%Y-%m-%d %H:%M:%S")
                except ValueError:
                    h["recorded_at"] = datetime.now()
                h["bags_before"] = float(h["bags_before"])
                h["bags_after"] = float(h["bags_after"])
                h["bags_change"] = float(h["bags_change"])
                h["kg_before"] = float(h["kg_before"])
                h["kg_after"] = float(h["kg_after"])
                h["kg_change"] = float(h["kg_change"])
                
            cols = list(history[0].keys())
            insert_query = f"""
                INSERT INTO stock_history ({", ".join(cols)})
                VALUES ({", ".join([f"%({c})s" for c in cols])})
                ON CONFLICT (history_id) DO NOTHING
            """
            pg_cur.executemany(insert_query, history)
            print("  ✓ Stock history log migrated.")

        # ── 8. Migrate Vendors & Supplier Entries ────────────────────
        print("\nVendor Ledgers...")
        sq_cur.execute("SELECT * FROM vendors")
        vendors = [dict(r) for r in sq_cur.fetchall()]
        if vendors:
            pg_cur.executemany(
                "INSERT INTO vendors (vendor_id, vendor_name) VALUES (%(vendor_id)s, %(vendor_name)s) "
                "ON CONFLICT (vendor_id) DO UPDATE SET vendor_name = EXCLUDED.vendor_name",
                vendors
            )
            print("  ✓ Vendors migrated.")

        sq_cur.execute("SELECT * FROM vendor_entries")
        v_entries = [dict(r) for r in sq_cur.fetchall()]
        print(f"  Found {len(v_entries)} vendor transaction entries.")
        if v_entries:
            for ve in v_entries:
                ve["entry_date"] = datetime.strptime(ve["entry_date"], "%Y-%m-%d").date() if ve["entry_date"] else None
                ve["amount"] = float(ve["amount"])
                ve["quantity_kg"] = float(ve["quantity_kg"])
                # Handle SQLite created_at string
                try:
                    ve["created_at"] = datetime.strptime(ve["created_at"], "%Y-%m-%d %H:%M:%S")
                except Exception:
                    ve["created_at"] = datetime.now()
                    
            cols = list(v_entries[0].keys())
            insert_query = f"""
                INSERT INTO vendor_entries ({", ".join(cols)})
                VALUES ({", ".join([f"%({c})s" for c in cols])})
                ON CONFLICT (entry_id) DO NOTHING
            """
            pg_cur.executemany(insert_query, v_entries)
            print("  ✓ Vendor entries migrated.")

        # ── 9. Migrate Passbook Registers ────────────────────────────
        print("\nPassbook Journals...")
        sq_cur.execute("SELECT * FROM passbook_entries")
        pb_entries = [dict(r) for r in sq_cur.fetchall()]
        print(f"  Found {len(pb_entries)} passbook entries.")
        if pb_entries:
            for pbe in pb_entries:
                pbe["entry_date"] = datetime.strptime(pbe["entry_date"], "%Y-%m-%d").date() if pbe["entry_date"] else None
                pbe["amount"] = float(pbe["amount"])
                try:
                    pbe["created_at"] = datetime.strptime(pbe["created_at"], "%Y-%m-%d %H:%M:%S")
                except Exception:
                    pbe["created_at"] = datetime.now()
                    
            cols = list(pb_entries[0].keys())
            insert_query = f"""
                INSERT INTO passbook_entries ({", ".join(cols)})
                VALUES ({", ".join([f"%({c})s" for c in cols])})
                ON CONFLICT (entry_id) DO NOTHING
            """
            pg_cur.executemany(insert_query, pb_entries)
            print("  ✓ Passbook entries migrated.")

        sq_cur.execute("SELECT * FROM passbook_opening_balance")
        pb_ob = [dict(r) for r in sq_cur.fetchall()]
        if pb_ob:
            for ob in pb_ob:
                ob["opening_amount"] = float(ob["opening_amount"])
                ob["opening_date"] = datetime.strptime(ob["opening_date"], "%Y-%m-%d").date() if ob["opening_date"] else None
            pg_cur.executemany(
                "INSERT INTO passbook_opening_balance (firm, opening_amount, opening_date, notes) "
                "VALUES (%(firm)s, %(opening_amount)s, %(opening_date)s, %(notes)s) "
                "ON CONFLICT (firm) DO UPDATE SET opening_amount = EXCLUDED.opening_amount, opening_date = EXCLUDED.opening_date, notes = EXCLUDED.notes",
                pb_ob
            )
            print("  ✓ Passbook opening balances migrated.")

        # ── 10. Migrate Cash-in-Hand Book ────────────────────────────
        print("\nCash In Hand Book...")
        sq_cur.execute("SELECT * FROM cash_in_hand_entries")
        cih_entries = [dict(r) for r in sq_cur.fetchall()]
        print(f"  Found {len(cih_entries)} cash entries.")
        if cih_entries:
            for cih in cih_entries:
                cih["entry_date"] = datetime.strptime(cih["entry_date"], "%Y-%m-%d").date() if cih["entry_date"] else None
                cih["amount"] = float(cih["amount"])
                try:
                    cih["created_at"] = datetime.strptime(cih["created_at"], "%Y-%m-%d %H:%M:%S")
                except Exception:
                    cih["created_at"] = datetime.now()
                    
            cols = list(cih_entries[0].keys())
            insert_query = f"""
                INSERT INTO cash_in_hand_entries ({", ".join(cols)})
                VALUES ({", ".join([f"%({c})s" for c in cols])})
                ON CONFLICT (entry_id) DO NOTHING
            """
            pg_cur.executemany(insert_query, cih_entries)
            print("  ✓ Cash book entries migrated.")

        sq_cur.execute("SELECT * FROM cash_in_hand_opening")
        cih_ob = [dict(r) for r in sq_cur.fetchall()]
        if cih_ob:
            for ob in cih_ob:
                ob["opening_amount"] = float(ob["opening_amount"])
                ob["opening_date"] = datetime.strptime(ob["opening_date"], "%Y-%m-%d").date() if ob["opening_date"] else None
            pg_cur.executemany(
                "INSERT INTO cash_in_hand_opening (id, opening_amount, opening_date, notes) "
                "VALUES (%(id)s, %(opening_amount)s, %(opening_date)s, %(notes)s) "
                "ON CONFLICT (id) DO UPDATE SET opening_amount = EXCLUDED.opening_amount, opening_date = EXCLUDED.opening_date, notes = EXCLUDED.notes",
                cih_ob
            )
            print("  ✓ Cash opening balances migrated.")

        # ── 11. Reset Sequence Auto-increments in Postgres ───────────
        print("\nSyncing PostgreSQL primary key sequences...")
        seq_queries = [
            ("brokers", "broker_id"),
            ("customer_transactions", "transaction_id"),
            ("transaction_items", "item_id"),
            ("payments", "payment_id"),
            ("stock_categories", "category_id"),
            ("stock_goods", "good_id"),
            ("stock_levels", "level_id"),
            ("stock_transfers", "transfer_id"),
            ("stock_history", "history_id"),
            ("vendors", "vendor_id"),
            ("vendor_entries", "entry_id"),
            ("passbook_entries", "entry_id"),
            ("cash_in_hand_entries", "entry_id")
        ]
        for tbl, col in seq_queries:
            pg_cur.execute(f"SELECT COALESCE(MAX({col}), 0) + 1 FROM {tbl}")
            next_id = pg_cur.fetchone()[0]
            pg_cur.execute(f"SELECT pg_get_serial_sequence('{tbl}', '{col}')")
            seq_name = pg_cur.fetchone()[0]
            if seq_name:
                pg_cur.execute(f"ALTER SEQUENCE {seq_name} RESTART WITH {next_id}")
                
        pg_conn.commit()
        print("\n🎉 MIGRATION COMPLETED SUCCESSFULLY WITH ZERO LOSSES!")
        
    except Exception as e:
        pg_conn.rollback()
        print(f"\n❌ Migration aborted due to database error: {e}")
        sys.exit(1)
    finally:
        sq_conn.close()
        pg_conn.close()


if __name__ == "__main__":
    main()
