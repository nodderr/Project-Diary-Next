-- S P Spices — Neon PostgreSQL Relational Schema Setup

-- ── 1. Next-Auth & Security Tables ─────────────────────────────
CREATE TABLE IF NOT EXISTS users (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name          VARCHAR(255),
    email         VARCHAR(255) UNIQUE,
    password_hash VARCHAR(255), -- Securely hashed via bcrypt
    role          VARCHAR(50) DEFAULT 'viewer', -- 'admin', 'editor', 'viewer'
    email_verified TIMESTAMP WITH TIME ZONE,
    image         TEXT,
    created_at    TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS accounts (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID REFERENCES users(id) ON DELETE CASCADE,
    type                VARCHAR(255) NOT NULL,
    provider            VARCHAR(255) NOT NULL,
    provider_account_id VARCHAR(255) NOT NULL,
    refresh_token       TEXT,
    access_token        TEXT,
    expires_at          INTEGER,
    token_type          VARCHAR(255),
    scope               VARCHAR(255),
    id_token            TEXT,
    session_state       TEXT
);

CREATE TABLE IF NOT EXISTS sessions (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_token VARCHAR(255) UNIQUE NOT NULL,
    user_id             UUID REFERENCES users(id) ON DELETE CASCADE,
    expires       TIMESTAMP WITH TIME ZONE NOT NULL
);

-- ── 2. Business Logic Master & Child Tables ─────────────────────
CREATE TABLE IF NOT EXISTS brokers (
    broker_id   SERIAL PRIMARY KEY,
    broker_name TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS customer_transactions (
    transaction_id     SERIAL PRIMARY KEY,
    broker_id          INTEGER REFERENCES brokers(broker_id) ON DELETE SET NULL,
    customer_name      TEXT NOT NULL,
    date               DATE NOT NULL,
    type_of_goods      TEXT,
    bags               INTEGER DEFAULT 0,
    quantity           NUMERIC(15, 2) DEFAULT 0,
    rate               NUMERIC(15, 2) DEFAULT 0,
    total_amount       NUMERIC(15, 2) DEFAULT 0,
    payment_status     TEXT DEFAULT 'Pending',
    payment_method     TEXT DEFAULT 'Cash',
    interest_rate_pct  NUMERIC(6, 3) DEFAULT 0,
    discount_pct       NUMERIC(6, 3) DEFAULT 0,
    discount_amount    NUMERIC(15, 2) DEFAULT 0,
    brokerage_applied  INTEGER DEFAULT 0,
    brokerage_amount   NUMERIC(15, 2) DEFAULT 0,
    final_settlement   NUMERIC(15, 2) DEFAULT NULL,
    calc_status        TEXT DEFAULT 'Pending',
    brokerage_paid     TEXT DEFAULT 'Unpaid',
    payment_received   NUMERIC(15, 2) DEFAULT 0,
    grace_days         INTEGER DEFAULT 0,
    days_overdue       INTEGER DEFAULT 0,
    interest_amount    NUMERIC(15, 2) DEFAULT 0,
    bill_sent          NUMERIC(15, 2) DEFAULT NULL,
    cheque_number      TEXT DEFAULT NULL,
    cheque_date        DATE DEFAULT NULL,
    deposit_firm       TEXT DEFAULT NULL
);

CREATE TABLE IF NOT EXISTS transaction_items (
    item_id           SERIAL PRIMARY KEY,
    transaction_id    INTEGER NOT NULL REFERENCES customer_transactions(transaction_id) ON DELETE CASCADE,
    type_of_goods     TEXT,
    bags              INTEGER DEFAULT 0,
    bag_rate          NUMERIC(15, 2) DEFAULT 0,
    quantity          NUMERIC(15, 2) DEFAULT 0,
    rate              NUMERIC(15, 2) DEFAULT 0,
    freight           NUMERIC(15, 2) DEFAULT 0,
    collection_point  TEXT DEFAULT '',
    line_total        NUMERIC(15, 2) DEFAULT 0
);

CREATE TABLE IF NOT EXISTS payments (
    payment_id       SERIAL PRIMARY KEY,
    transaction_id   INTEGER NOT NULL REFERENCES customer_transactions(transaction_id) ON DELETE CASCADE,
    payment_date     DATE NOT NULL,
    amount           NUMERIC(15, 2) NOT NULL,
    method           TEXT DEFAULT 'Cash',
    note             TEXT DEFAULT '',
    days_from_start  INTEGER DEFAULT 0,
    interest_charged NUMERIC(15, 2) DEFAULT 0,
    cheque_number    TEXT DEFAULT NULL,
    cheque_date      DATE DEFAULT NULL,
    deposit_firm     TEXT DEFAULT NULL
);

CREATE TABLE IF NOT EXISTS audit_log (
    log_id     SERIAL PRIMARY KEY,
    ts         TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    table_name TEXT NOT NULL,
    record_id  INTEGER NOT NULL,
    action     TEXT NOT NULL,
    old_value  TEXT,
    new_value  TEXT
);

-- ── 3. Stock Register Tables ─────────────────────────────────────
CREATE TABLE IF NOT EXISTS stock_categories (
    category_id   SERIAL PRIMARY KEY,
    category_name TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS stock_goods (
    good_id     SERIAL PRIMARY KEY,
    category_id INTEGER NOT NULL REFERENCES stock_categories(category_id) ON DELETE CASCADE,
    good_name   TEXT NOT NULL,
    UNIQUE(category_id, good_name)
);

CREATE TABLE IF NOT EXISTS stock_levels (
    level_id    SERIAL PRIMARY KEY,
    good_id     INTEGER NOT NULL REFERENCES stock_goods(good_id) ON DELETE CASCADE,
    location    TEXT NOT NULL,
    bags        INTEGER DEFAULT 0,
    quantity_kg NUMERIC(15, 2) DEFAULT 0,
    UNIQUE(good_id, location)
);

CREATE TABLE IF NOT EXISTS stock_transfers (
    transfer_id   SERIAL PRIMARY KEY,
    transfer_date DATE NOT NULL,
    good_id       INTEGER NOT NULL REFERENCES stock_goods(good_id) ON DELETE CASCADE,
    from_location TEXT,
    to_location   TEXT,
    bags_moved    INTEGER DEFAULT 0,
    kg_moved      NUMERIC(15, 2) DEFAULT 0,
    note          TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS stock_history (
    history_id    SERIAL PRIMARY KEY,
    recorded_at   TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    category_name TEXT NOT NULL,
    good_name     TEXT NOT NULL,
    location      TEXT NOT NULL,
    change_type   TEXT NOT NULL,
    bags_before   NUMERIC(15, 2) NOT NULL DEFAULT 0,
    bags_after    NUMERIC(15, 2) NOT NULL DEFAULT 0,
    bags_change   NUMERIC(15, 2) NOT NULL DEFAULT 0,
    kg_before     NUMERIC(15, 2) NOT NULL DEFAULT 0,
    kg_after      NUMERIC(15, 2) NOT NULL DEFAULT 0,
    kg_change     NUMERIC(15, 2) NOT NULL DEFAULT 0,
    source        TEXT DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_stock_history_date ON stock_history(recorded_at DESC);

-- ── 4. Vendor Ledger Tables ──────────────────────────────────────
CREATE TABLE IF NOT EXISTS vendors (
    vendor_id   SERIAL PRIMARY KEY,
    vendor_name TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS vendor_entries (
    entry_id    SERIAL PRIMARY KEY,
    vendor_id   INTEGER NOT NULL REFERENCES vendors(vendor_id) ON DELETE CASCADE,
    entry_date  DATE NOT NULL,
    ledger_type TEXT NOT NULL,
    firm        TEXT,
    entry_kind  TEXT NOT NULL,
    particulars TEXT NOT NULL,
    amount      NUMERIC(15, 2) NOT NULL,
    good_id     INTEGER REFERENCES stock_goods(good_id) ON DELETE SET NULL,
    bags        INTEGER DEFAULT 0,
    quantity_kg NUMERIC(15, 2) DEFAULT 0,
    created_at  TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- ── 5. Passbook & Cash Book Tables ────────────────────────────────
CREATE TABLE IF NOT EXISTS passbook_entries (
    entry_id      SERIAL PRIMARY KEY,
    firm          TEXT NOT NULL,
    entry_date    DATE NOT NULL,
    details       TEXT NOT NULL,
    amount        NUMERIC(15, 2) NOT NULL,
    txn_type      TEXT NOT NULL,
    cheque_number TEXT DEFAULT NULL,
    cheque_status TEXT DEFAULT NULL,
    source_type   TEXT DEFAULT 'Manual',
    source_id     INTEGER DEFAULT NULL,
    created_at    TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS passbook_opening_balance (
    firm           TEXT PRIMARY KEY,
    opening_amount NUMERIC(15, 2) NOT NULL DEFAULT 0,
    opening_date   DATE NOT NULL,
    notes          TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS cash_in_hand_entries (
    entry_id      SERIAL PRIMARY KEY,
    entry_date    DATE NOT NULL,
    details       TEXT NOT NULL,
    amount        NUMERIC(15, 2) NOT NULL,
    txn_type      TEXT NOT NULL,
    source_type   TEXT DEFAULT 'Manual',
    source_id     INTEGER DEFAULT NULL,
    created_at    TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS cash_in_hand_opening (
    id             INTEGER PRIMARY KEY CHECK (id = 1),
    opening_amount NUMERIC(15, 2) NOT NULL DEFAULT 0,
    opening_date   DATE NOT NULL,
    notes          TEXT DEFAULT ''
);

-- ── 6. Partial Indexes for Auto-Reconciliation Integrity ──────────
CREATE UNIQUE INDEX IF NOT EXISTS uq_cih_source
ON cash_in_hand_entries(source_type, source_id)
WHERE source_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_pb_source
ON passbook_entries(source_type, source_id)
WHERE source_id IS NOT NULL;


-- ── 7. Advanced Database PL/pgSQL Triggers (PostgreSQL Dialect) ──

-- A. Trigger function for checking payment_status domain validation
CREATE OR REPLACE FUNCTION fn_chk_payment_status()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.payment_status NOT IN ('Pending', 'Paid', 'Partial') AND NEW.payment_status IS NOT NULL THEN
        RAISE EXCEPTION 'payment_status must be Pending, Paid, or Partial';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE TRIGGER trg_chk_payment_status_insert
BEFORE INSERT ON customer_transactions
FOR EACH ROW EXECUTE FUNCTION fn_chk_payment_status();

CREATE OR REPLACE TRIGGER trg_chk_payment_status_update
BEFORE UPDATE OF payment_status ON customer_transactions
FOR EACH ROW EXECUTE FUNCTION fn_chk_payment_status();


-- B. Trigger function for validating total_amount >= 0
CREATE OR REPLACE FUNCTION fn_chk_total_amount()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.total_amount < 0 THEN
        RAISE EXCEPTION 'total_amount cannot be negative';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE TRIGGER trg_chk_total_amount_insert
BEFORE INSERT ON customer_transactions
FOR EACH ROW EXECUTE FUNCTION fn_chk_total_amount();

CREATE OR REPLACE TRIGGER trg_chk_total_amount_update
BEFORE UPDATE OF total_amount ON customer_transactions
FOR EACH ROW EXECUTE FUNCTION fn_chk_total_amount();


-- C. Trigger function for validating bill_sent > 0
CREATE OR REPLACE FUNCTION fn_chk_bill_sent()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.bill_sent IS NOT NULL AND NEW.bill_sent <= 0 THEN
        RAISE EXCEPTION 'bill_sent must be > 0 when set';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE TRIGGER trg_chk_bill_sent_insert
BEFORE INSERT ON customer_transactions
FOR EACH ROW EXECUTE FUNCTION fn_chk_bill_sent();

CREATE OR REPLACE TRIGGER trg_chk_bill_sent_update
BEFORE UPDATE OF bill_sent ON customer_transactions
FOR EACH ROW EXECUTE FUNCTION fn_chk_bill_sent();


-- D. Trigger function for validating passbook txn_type
CREATE OR REPLACE FUNCTION fn_chk_pb_txn_type()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.txn_type NOT IN ('Credit', 'Debit') THEN
        RAISE EXCEPTION 'txn_type must be Credit or Debit';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE TRIGGER trg_chk_pb_txn_type_insert
BEFORE INSERT ON passbook_entries
FOR EACH ROW EXECUTE FUNCTION fn_chk_pb_txn_type();

CREATE OR REPLACE TRIGGER trg_chk_pb_txn_type_update
BEFORE UPDATE OF txn_type ON passbook_entries
FOR EACH ROW EXECUTE FUNCTION fn_chk_pb_txn_type();


-- E. Trigger function for validating cash_in_hand txn_type
CREATE OR REPLACE FUNCTION fn_chk_cih_txn_type()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.txn_type NOT IN ('Credit', 'Debit') THEN
        RAISE EXCEPTION 'txn_type must be Credit or Debit';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE TRIGGER trg_chk_cih_txn_type_insert
BEFORE INSERT ON cash_in_hand_entries
FOR EACH ROW EXECUTE FUNCTION fn_chk_cih_txn_type();

CREATE OR REPLACE TRIGGER trg_chk_cih_txn_type_update
BEFORE UPDATE OF txn_type ON cash_in_hand_entries
FOR EACH ROW EXECUTE FUNCTION fn_chk_cih_txn_type();


-- F. Trigger function for validating supplier entries sign conventions
CREATE OR REPLACE FUNCTION fn_chk_vendor_amounts()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.entry_kind = 'Bill' AND NEW.amount >= 0 THEN
        RAISE EXCEPTION 'Bill entries must have negative amount';
    ELSIF NEW.entry_kind = 'Payment' AND NEW.amount <= 0 THEN
        RAISE EXCEPTION 'Payment entries must have positive amount';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE TRIGGER trg_chk_vendor_amounts_insert
BEFORE INSERT ON vendor_entries
FOR EACH ROW EXECUTE FUNCTION fn_chk_vendor_amounts();

CREATE OR REPLACE TRIGGER trg_chk_vendor_amounts_update
BEFORE UPDATE OF amount ON vendor_entries
FOR EACH ROW EXECUTE FUNCTION fn_chk_vendor_amounts();
