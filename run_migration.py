#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Quick migration: spices.db (SQLite) -> Neon PostgreSQL
"""
import os, sys, sqlite3, psycopg2
from datetime import datetime

SQLITE_DB = r"C:\Files\Projects\Personal\Project-Diary\spices.db"

def load_db_url():
    env_path = r"C:\Files\Projects\Personal\project-diary-next\.env.local"
    with open(env_path, encoding="utf-8") as f:
        for line in f:
            if line.startswith("DATABASE_URL="):
                return line.split("=", 1)[1].strip().strip("'\"")
    print("DATABASE_URL not found")
    sys.exit(1)

def safe_date(val):
    if not val:
        return None
    try:
        return datetime.strptime(val, "%Y-%m-%d").date()
    except:
        return None

def safe_dt(val):
    if not val:
        return None
    for fmt in ["%Y-%m-%d %H:%M:%S", "%Y-%m-%dT%H:%M:%S"]:
        try:
            return datetime.strptime(val, fmt)
        except:
            pass
    return datetime.now()

def main():
    print("Connecting to SQLite...")
    sq = sqlite3.connect(SQLITE_DB)
    sq.row_factory = sqlite3.Row
    cur = sq.cursor()

    print("Connecting to Neon PostgreSQL...")
    url = load_db_url()
    # Ensure SSL and timeout to avoid hanging on Neon serverless
    if "sslmode" not in url:
        url += "?sslmode=require&connect_timeout=10"
    pg = psycopg2.connect(url)
    pg.autocommit = False
    pgc = pg.cursor()

    try:
        # 1. Brokers
        cur.execute("SELECT broker_id, broker_name FROM brokers")
        rows = cur.fetchall()
        print(f"Brokers: {len(rows)}")
        for r in rows:
            pgc.execute(
                "INSERT INTO brokers (broker_id, broker_name) VALUES (%s, %s) ON CONFLICT DO NOTHING",
                (r['broker_id'], r['broker_name'])
            )

        # 2. Customer Transactions
        cur.execute("SELECT * FROM customer_transactions")
        rows = cur.fetchall()
        print(f"Customer transactions: {len(rows)}")
        for r in rows:
            d = dict(r)
            pgc.execute("""
                INSERT INTO customer_transactions (
                    transaction_id, broker_id, customer_name, date, type_of_goods, bags, quantity,
                    rate, total_amount, payment_status, payment_method, interest_rate_pct,
                    discount_pct, discount_amount, brokerage_applied, brokerage_amount,
                    final_settlement, calc_status, brokerage_paid, payment_received,
                    grace_days, days_overdue, interest_amount, bill_sent,
                    cheque_number, cheque_date, deposit_firm
                ) VALUES (
                    %s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s
                ) ON CONFLICT DO NOTHING
            """, (
                d.get('transaction_id'), d.get('broker_id'), d.get('customer_name'),
                safe_date(d.get('date')), d.get('type_of_goods'), d.get('bags'),
                d.get('quantity'), d.get('rate'), d.get('total_amount'),
                d.get('payment_status'), d.get('payment_method'), d.get('interest_rate_pct'),
                d.get('discount_pct'), d.get('discount_amount'), d.get('brokerage_applied'),
                d.get('brokerage_amount'), d.get('final_settlement'), d.get('calc_status'),
                d.get('brokerage_paid'), d.get('payment_received'), d.get('grace_days'),
                d.get('days_overdue'), d.get('interest_amount'), d.get('bill_sent'),
                d.get('cheque_number'), safe_date(d.get('cheque_date')), d.get('deposit_firm')
            ))

        # 3. Transaction Items
        cur.execute("SELECT * FROM transaction_items")
        rows = cur.fetchall()
        print(f"Transaction items: {len(rows)}")
        for r in rows:
            d = dict(r)
            pgc.execute("""
                INSERT INTO transaction_items (item_id, transaction_id, type_of_goods, bags, bag_rate, quantity, rate, freight, collection_point, line_total)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) ON CONFLICT DO NOTHING
            """, (d.get('item_id'), d.get('transaction_id'), d.get('type_of_goods'),
                  d.get('bags'), d.get('bag_rate'), d.get('quantity'), d.get('rate'),
                  d.get('freight'), d.get('collection_point'), d.get('line_total')))

        # 4. Payments
        cur.execute("SELECT * FROM payments")
        rows = cur.fetchall()
        print(f"Payments: {len(rows)}")
        for r in rows:
            d = dict(r)
            pgc.execute("""
                INSERT INTO payments (payment_id, transaction_id, payment_date, amount, method, note, days_from_start, interest_charged, cheque_number, cheque_date, deposit_firm)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) ON CONFLICT DO NOTHING
            """, (d.get('payment_id'), d.get('transaction_id'), safe_date(d.get('payment_date')),
                  d.get('amount'), d.get('method'), d.get('note'), d.get('days_from_start'),
                  d.get('interest_charged'), d.get('cheque_number'),
                  safe_date(d.get('cheque_date')), d.get('deposit_firm')))

        # 5. Stock Categories
        cur.execute("SELECT * FROM stock_categories")
        rows = cur.fetchall()
        print(f"Stock categories: {len(rows)}")
        for r in rows:
            pgc.execute(
                "INSERT INTO stock_categories (category_id, category_name) VALUES (%s,%s) ON CONFLICT DO NOTHING",
                (r['category_id'], r['category_name'])
            )

        # 6. Stock Goods
        cur.execute("SELECT * FROM stock_goods")
        rows = cur.fetchall()
        print(f"Stock goods: {len(rows)}")
        for r in rows:
            pgc.execute(
                "INSERT INTO stock_goods (good_id, category_id, good_name) VALUES (%s,%s,%s) ON CONFLICT DO NOTHING",
                (r['good_id'], r['category_id'], r['good_name'])
            )

        # 7. Stock Levels
        cur.execute("SELECT * FROM stock_levels")
        rows = cur.fetchall()
        print(f"Stock levels: {len(rows)}")
        for r in rows:
            pgc.execute(
                "INSERT INTO stock_levels (level_id, good_id, location, bags, quantity_kg) VALUES (%s,%s,%s,%s,%s) ON CONFLICT DO NOTHING",
                (r['level_id'], r['good_id'], r['location'], r['bags'], r['quantity_kg'])
            )

        # 8. Stock Transfers
        cur.execute("SELECT * FROM stock_transfers")
        rows = cur.fetchall()
        print(f"Stock transfers: {len(rows)}")
        for r in rows:
            d = dict(r)
            pgc.execute(
                "INSERT INTO stock_transfers (transfer_id, transfer_date, good_id, from_location, to_location, bags_moved, kg_moved, note) VALUES (%s,%s,%s,%s,%s,%s,%s,%s) ON CONFLICT DO NOTHING",
                (d.get('transfer_id'), safe_date(d.get('transfer_date')), d.get('good_id'),
                 d.get('from_location'), d.get('to_location'), d.get('bags_moved'),
                 d.get('kg_moved'), d.get('note'))
            )

        # 9. Vendors
        cur.execute("SELECT * FROM vendors")
        rows = cur.fetchall()
        print(f"Vendors: {len(rows)}")
        for r in rows:
            pgc.execute(
                "INSERT INTO vendors (vendor_id, vendor_name) VALUES (%s,%s) ON CONFLICT DO NOTHING",
                (r['vendor_id'], r['vendor_name'])
            )

        # 10. Vendor Entries
        cur.execute("SELECT * FROM vendor_entries")
        rows = cur.fetchall()
        print(f"Vendor entries: {len(rows)}")
        for r in rows:
            d = dict(r)
            pgc.execute("""
                INSERT INTO vendor_entries (entry_id, vendor_id, entry_date, ledger_type, firm, entry_kind, particulars, amount, good_id, bags, quantity_kg, created_at)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) ON CONFLICT DO NOTHING
            """, (d.get('entry_id'), d.get('vendor_id'), safe_date(d.get('entry_date')),
                  d.get('ledger_type'), d.get('firm'), d.get('entry_kind'),
                  d.get('particulars'), d.get('amount'), d.get('good_id'),
                  d.get('bags'), d.get('quantity_kg'), safe_dt(d.get('created_at'))))

        # 11. Passbook Entries
        cur.execute("SELECT * FROM passbook_entries")
        rows = cur.fetchall()
        print(f"Passbook entries: {len(rows)}")
        for r in rows:
            d = dict(r)
            pgc.execute("""
                INSERT INTO passbook_entries (entry_id, firm, entry_date, details, amount, txn_type, cheque_number, cheque_status, source_type, source_id, created_at)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) ON CONFLICT DO NOTHING
            """, (d.get('entry_id'), d.get('firm'), safe_date(d.get('entry_date')),
                  d.get('details'), d.get('amount'), d.get('txn_type'),
                  d.get('cheque_number'), d.get('cheque_status'), d.get('source_type'),
                  d.get('source_id'), safe_dt(d.get('created_at'))))

        # 12. Passbook Opening Balance
        cur.execute("SELECT * FROM passbook_opening_balance")
        rows = cur.fetchall()
        print(f"Passbook opening balances: {len(rows)}")
        for r in rows:
            d = dict(r)
            pgc.execute("""
                INSERT INTO passbook_opening_balance (firm, opening_amount, opening_date, notes)
                VALUES (%s,%s,%s,%s) ON CONFLICT DO NOTHING
            """, (d.get('firm'), d.get('opening_amount'),
                  safe_date(d.get('opening_date')), d.get('notes')))

        # 13. Cash In Hand Entries
        cur.execute("SELECT * FROM cash_in_hand_entries")
        rows = cur.fetchall()
        print(f"Cash entries: {len(rows)}")
        for r in rows:
            d = dict(r)
            pgc.execute("""
                INSERT INTO cash_in_hand_entries (entry_id, entry_date, details, amount, txn_type, source_type, source_id, created_at)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s) ON CONFLICT DO NOTHING
            """, (d.get('entry_id'), safe_date(d.get('entry_date')), d.get('details'),
                  d.get('amount'), d.get('txn_type'), d.get('source_type'),
                  d.get('source_id'), safe_dt(d.get('created_at'))))

        # 14. Cash Opening Balance
        cur.execute("SELECT * FROM cash_in_hand_opening")
        rows = cur.fetchall()
        print(f"Cash opening balance: {len(rows)}")
        for r in rows:
            d = dict(r)
            pgc.execute("""
                INSERT INTO cash_in_hand_opening (id, opening_amount, opening_date, notes)
                VALUES (%s,%s,%s,%s) ON CONFLICT DO NOTHING
            """, (d.get('id'), d.get('opening_amount'),
                  safe_date(d.get('opening_date')), d.get('notes')))

        # Reset sequences
        print("Syncing PK sequences...")
        seqs = [
            ("brokers", "broker_id"), ("customer_transactions", "transaction_id"),
            ("transaction_items", "item_id"), ("payments", "payment_id"),
            ("stock_categories", "category_id"), ("stock_goods", "good_id"),
            ("stock_levels", "level_id"), ("stock_transfers", "transfer_id"),
            ("vendors", "vendor_id"), ("vendor_entries", "entry_id"),
            ("passbook_entries", "entry_id"), ("cash_in_hand_entries", "entry_id"),
        ]
        for tbl, col in seqs:
            pgc.execute(f"SELECT pg_get_serial_sequence('{tbl}', '{col}')")
            seq = pgc.fetchone()[0]
            if seq:
                pgc.execute(f"SELECT COALESCE(MAX({col}), 0) + 1 FROM {tbl}")
                nxt = pgc.fetchone()[0]
                pgc.execute(f"ALTER SEQUENCE {seq} RESTART WITH {nxt}")

        pg.commit()
        print("\nMIGRATION COMPLETE!")

    except Exception as e:
        pg.rollback()
        print(f"\nERROR - rolled back: {e}")
        import traceback; traceback.print_exc()
    finally:
        sq.close()
        pg.close()

if __name__ == "__main__":
    main()
