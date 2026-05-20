#!/usr/bin/env python3
"""
Applies schema.sql to the Neon PostgreSQL database.
"""
import os
import sys
import psycopg2

def load_db_url():
    env_path = os.path.join(os.path.dirname(__file__), ".env.local")
    with open(env_path, "r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line.startswith("DATABASE_URL="):
                return line.split("=", 1)[1].strip("'\"")
    print("❌ DATABASE_URL not found in .env.local")
    sys.exit(1)

def main():
    print("Applying schema.sql to Neon PostgreSQL...")

    db_url = load_db_url()
    schema_path = os.path.join(os.path.dirname(__file__), "schema.sql")

    with open(schema_path, "r", encoding="utf-8") as f:
        schema_sql = f.read()

    try:
        conn = psycopg2.connect(db_url)
        conn.autocommit = True
        cur = conn.cursor()
        cur.execute(schema_sql)
        print("SUCCESS: Schema applied! All tables created.")
    except Exception as e:
        print(f"FAILED: {e}")
        sys.exit(1)
    finally:
        cur.close()
        conn.close()

if __name__ == "__main__":
    main()
