import { pool } from '../db/pool';
import { Voucher, VoucherStatus } from '../types';

export async function createVoucher(data: {
  code: string;
  creator_address: string;
  token_address: string;
  amount: string;
  expires_at: number | null;
  tx_hash: string | null;
}): Promise<Voucher> {
  const { rows } = await pool.query<Voucher>(
    `INSERT INTO vouchers (code, creator_address, token_address, amount, expires_at, tx_hash)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING *`,
    [data.code, data.creator_address, data.token_address, data.amount, data.expires_at, data.tx_hash],
  );
  return rows[0];
}

export async function getVoucherByCode(code: string): Promise<Voucher | null> {
  const { rows } = await pool.query<Voucher>('SELECT * FROM vouchers WHERE code = $1', [code]);
  return rows[0] ?? null;
}

export async function getVouchersByCreator(creator_address: string): Promise<Voucher[]> {
  const { rows } = await pool.query<Voucher>(
    'SELECT * FROM vouchers WHERE creator_address = $1 ORDER BY created_at DESC',
    [creator_address],
  );
  return rows;
}

export async function updateVoucherStatus(
  code: string,
  status: VoucherStatus,
  extra: { redeemer_address?: string; redeem_tx_hash?: string } = {},
): Promise<Voucher | null> {
  const { rows } = await pool.query<Voucher>(
    `UPDATE vouchers
     SET status = $2, redeemer_address = COALESCE($3, redeemer_address),
         redeem_tx_hash = COALESCE($4, redeem_tx_hash), updated_at = NOW()
     WHERE code = $1
     RETURNING *`,
    [code, status, extra.redeemer_address ?? null, extra.redeem_tx_hash ?? null],
  );
  return rows[0] ?? null;
}
