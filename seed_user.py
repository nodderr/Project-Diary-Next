#!/usr/bin/env python3
"""
S P Spices Diary — Neon database user-seeding helper.
Generates a secure cryptographically hashed user account inside your Neon Cloud Database,
allowing you to login immediately.
"""

import os
import sys

try:
    import bcrypt
except ImportError:
    print("⚠ bcrypt not found. Attempting to install bcrypt automatically...")
    import subprocess
    try:
        subprocess.check_call([sys.executable, "-m", "pip", "install", "bcrypt"])
        import bcrypt
        print("✓ bcrypt installed successfully!")
    except Exception as e:
        print(f"❌ Failed to auto-install bcrypt: {e}")
        print("Please run: pip install bcrypt")
        sys.exit(1)

try:
    import psycopg2
except ImportError:
    print("⚠ psycopg2 not found. Attempting to install psycopg2-binary automatically...")
    import subprocess
    try:
        subprocess.check_call([sys.executable, "-m", "pip", "install", "psycopg2-binary"])
        import psycopg2
        print("✓ psycopg2-binary installed successfully!")
    except Exception as e:
        print(f"❌ Failed to auto-install psycopg2-binary: {e}")
        sys.exit(1)


def load_db_url():
    env_path = os.path.join(os.path.dirname(__file__), ".env.local")
    if not os.path.exists(env_path):
        print(f"❌ Error: {env_path} not found.")
        sys.exit(1)
        
    db_url = None
    with open(env_path, "r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line.startswith("DATABASE_URL="):
                db_url = line.split("=", 1)[1].strip("'\"")
                break
                
    if not db_url or "username:password" in db_url:
        print("❌ DATABASE_URL is not set in .env.local.")
        sys.exit(1)
        
    return db_url


def main():
    print("🚀 S P Spices — Database User Seeding Wizard...")
    
    db_url = load_db_url()
    
    # Prompt for admin credentials
    email = input("Enter email [default: admin@spspices.com]: ").strip() or "admin@spspices.com"
    name = input("Enter full name [default: S P Spices Admin]: ").strip() or "S P Spices Admin"
    password = input("Enter password [default: admin123]: ").strip() or "admin123"
    role = input("Enter role (admin / editor / viewer) [default: admin]: ").strip().lower() or "admin"
    
    if role not in ["admin", "editor", "viewer"]:
        print("❌ Invalid role. Choose from: admin, editor, viewer.")
        sys.exit(1)
        
    print("\n🔒 Hashing password securely via bcrypt...")
    # Next-Auth credentials uses standard bcrypt hashing
    salt = bcrypt.gensalt(rounds=10)
    password_hash = bcrypt.hashpw(password.encode("utf-8"), salt).decode("utf-8")
    
    print("🔌 Connecting to Neon Database...")
    try:
        conn = psycopg2.connect(db_url)
        cur = conn.cursor()
    except Exception as e:
        print(f"❌ Connection to Neon failed: {e}")
        sys.exit(1)
        
    try:
        cur.execute(
            "INSERT INTO users (name, email, password_hash, role) VALUES (%s, %s, %s, %s) "
            "ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash, "
            "role = EXCLUDED.role, name = EXCLUDED.name",
            (name, email.lower(), password_hash, role)
        )
        conn.commit()
        print(f"\n🎉 USER SEEDED SUCCESSFULLY!")
        print(f"  Name:     {name}")
        print(f"  Email:    {email}")
        print(f"  Password: {password}")
        print(f"  Role:     {role}")
        
    except Exception as e:
        conn.rollback()
        print(f"❌ Seeding transaction aborted due to database error: {e}")
    finally:
        cur.close()
        conn.close()


if __name__ == "__main__":
    main()
