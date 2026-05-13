-- Migration: 001_initial_schema
-- Creates the vouchers and notifications tables

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ─── vouchers ─────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS vouchers (
  id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  code            TEXT        NOT NULL UNIQUE,          -- hashed voucher code
  creator_address TEXT        NOT NULL,                 -- Stellar public key
  token_address   TEXT        NOT NULL,                 -- SAC contract address
  amount          NUMERIC(38,7) NOT NULL,
  expires_at      BIGINT,                               -- Unix timestamp, NULL = no expiry
  status          TEXT        NOT NULL DEFAULT 'active' -- active | redeemed | cancelled | expired
                  CHECK (status IN ('active','redeemed','cancelled','expired')),
  redeemer_address TEXT,                                -- set on redemption
  tx_hash         TEXT,                                 -- on-chain tx hash of creation
  redeem_tx_hash  TEXT,                                 -- on-chain tx hash of redemption
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_vouchers_creator  ON vouchers (creator_address);
CREATE INDEX IF NOT EXISTS idx_vouchers_status   ON vouchers (status);
CREATE INDEX IF NOT EXISTS idx_vouchers_expires  ON vouchers (expires_at) WHERE expires_at IS NOT NULL;

-- ─── notifications ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS notifications (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  voucher_id  UUID        NOT NULL REFERENCES vouchers(id) ON DELETE CASCADE,
  channel     TEXT        NOT NULL CHECK (channel IN ('sms','email')),
  recipient   TEXT        NOT NULL,                     -- phone or email address
  status      TEXT        NOT NULL DEFAULT 'pending'
              CHECK (status IN ('pending','sent','failed')),
  error       TEXT,
  sent_at     TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_voucher ON notifications (voucher_id);

-- ─── chain_events ─────────────────────────────────────────────────────────────
-- Stores raw on-chain events polled from Soroban RPC for idempotent processing
CREATE TABLE IF NOT EXISTS chain_events (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type  TEXT        NOT NULL,                     -- VoucherCreated | VoucherRedeemed | VoucherCancelled
  tx_hash     TEXT        NOT NULL UNIQUE,
  ledger      BIGINT      NOT NULL,
  payload     JSONB       NOT NULL,
  processed   BOOLEAN     NOT NULL DEFAULT FALSE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_chain_events_processed ON chain_events (processed) WHERE processed = FALSE;
