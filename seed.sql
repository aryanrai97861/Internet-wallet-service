-- ============================================================
-- seed.sql — Standalone seed script for the Wallet Service
-- Run this AFTER the migration has created the tables.
-- Usage: psql $DATABASE_URL -f seed.sql
-- ============================================================

-- 1. Asset Types
INSERT INTO asset_types (id, name, symbol, description) VALUES
  (1, 'Gold Coins', 'GC', 'Primary in-game currency'),
  (2, 'Diamonds', 'DM', 'Premium currency for rare items'),
  (3, 'Loyalty Points', 'LP', 'Reward points earned through engagement')
ON CONFLICT (id) DO NOTHING;

-- 2. System Accounts (Treasury)
INSERT INTO accounts (id, user_id, account_type, account_name, asset_type_id, balance) VALUES
  (1, 'SYSTEM', 'SYSTEM', 'Treasury - Gold Coins',     1, 1000000.0000),
  (2, 'SYSTEM', 'SYSTEM', 'Treasury - Diamonds',        2, 500000.0000),
  (3, 'SYSTEM', 'SYSTEM', 'Treasury - Loyalty Points',  3, 1000000.0000)
ON CONFLICT (user_id, asset_type_id) DO NOTHING;

-- 3. User Accounts
INSERT INTO accounts (id, user_id, account_type, account_name, asset_type_id, balance) VALUES
  -- Alice (user_1)
  (4,  'user_1', 'USER', 'Alice - Gold Coins',     1, 500.0000),
  (5,  'user_1', 'USER', 'Alice - Diamonds',        2, 50.0000),
  (6,  'user_1', 'USER', 'Alice - Loyalty Points',  3, 0.0000),
  -- Bob (user_2)
  (7,  'user_2', 'USER', 'Bob - Gold Coins',        1, 300.0000),
  (8,  'user_2', 'USER', 'Bob - Diamonds',           2, 0.0000),
  (9,  'user_2', 'USER', 'Bob - Loyalty Points',     3, 100.0000)
ON CONFLICT (user_id, asset_type_id) DO NOTHING;

-- 4. Initial Balance Ledger Entries (for auditability)
-- These record the seeded balances as proper BONUS transactions from the treasury.

-- Alice: 500 Gold Coins
INSERT INTO transactions (id, idempotency_key, type, status, user_id, asset_type_id, amount, description)
VALUES ('a0000001-0000-0000-0000-000000000001', 'seed-user_1-1', 'BONUS', 'COMPLETED', 'user_1', 1, 500.0000, 'Initial grant: 500 Gold Coins for Alice');

INSERT INTO ledger_entries (transaction_id, account_id, asset_type_id, entry_type, amount, balance_after) VALUES
  ('a0000001-0000-0000-0000-000000000001', 1, 1, 'DEBIT',  500.0000, 999500.0000),
  ('a0000001-0000-0000-0000-000000000001', 4, 1, 'CREDIT', 500.0000, 500.0000);

-- Alice: 50 Diamonds
INSERT INTO transactions (id, idempotency_key, type, status, user_id, asset_type_id, amount, description)
VALUES ('a0000002-0000-0000-0000-000000000002', 'seed-user_1-2', 'BONUS', 'COMPLETED', 'user_1', 2, 50.0000, 'Initial grant: 50 Diamonds for Alice');

INSERT INTO ledger_entries (transaction_id, account_id, asset_type_id, entry_type, amount, balance_after) VALUES
  ('a0000002-0000-0000-0000-000000000002', 2, 2, 'DEBIT',  50.0000, 499950.0000),
  ('a0000002-0000-0000-0000-000000000002', 5, 2, 'CREDIT', 50.0000, 50.0000);

-- Bob: 300 Gold Coins
INSERT INTO transactions (id, idempotency_key, type, status, user_id, asset_type_id, amount, description)
VALUES ('a0000003-0000-0000-0000-000000000003', 'seed-user_2-1', 'BONUS', 'COMPLETED', 'user_2', 1, 300.0000, 'Initial grant: 300 Gold Coins for Bob');

INSERT INTO ledger_entries (transaction_id, account_id, asset_type_id, entry_type, amount, balance_after) VALUES
  ('a0000003-0000-0000-0000-000000000003', 1, 1, 'DEBIT',  300.0000, 999200.0000),
  ('a0000003-0000-0000-0000-000000000003', 7, 1, 'CREDIT', 300.0000, 300.0000);

-- Bob: 100 Loyalty Points
INSERT INTO transactions (id, idempotency_key, type, status, user_id, asset_type_id, amount, description)
VALUES ('a0000004-0000-0000-0000-000000000004', 'seed-user_2-3', 'BONUS', 'COMPLETED', 'user_2', 3, 100.0000, 'Initial grant: 100 Loyalty Points for Bob');

INSERT INTO ledger_entries (transaction_id, account_id, asset_type_id, entry_type, amount, balance_after) VALUES
  ('a0000004-0000-0000-0000-000000000004', 3, 3, 'DEBIT',  100.0000, 999900.0000),
  ('a0000004-0000-0000-0000-000000000004', 9, 3, 'CREDIT', 100.0000, 100.0000);

-- Reset sequences to avoid conflicts with auto-increment IDs
SELECT setval('asset_types_id_seq', (SELECT MAX(id) FROM asset_types));
SELECT setval('accounts_id_seq', (SELECT MAX(id) FROM accounts));
SELECT setval('ledger_entries_id_seq', (SELECT MAX(id) FROM ledger_entries));
