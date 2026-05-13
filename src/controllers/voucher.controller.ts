import { Response, NextFunction } from 'express';
import { AuthRequest } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import * as voucherService from '../services/voucher.service';
import { getOnChainVoucher } from '../services/stellar.service';
import { sendNotification } from '../services/notification.service';
import { ApiResponse, Voucher } from '../types';

// POST /api/v1/vouchers
export async function registerVoucher(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const { code, token_address, amount, expires_at, tx_hash, notify } = req.body as {
      code: string;
      token_address: string;
      amount: string;
      expires_at?: number;
      tx_hash?: string;
      notify?: { channel: 'sms' | 'email'; recipient: string };
    };

    const creator_address = req.stellarPublicKey!;

    // Prevent duplicate registration
    const existing = await voucherService.getVoucherByCode(code);
    if (existing) throw new AppError(409, 'Voucher code already registered');

    const voucher = await voucherService.createVoucher({
      code,
      creator_address,
      token_address,
      amount,
      expires_at: expires_at ?? null,
      tx_hash: tx_hash ?? null,
    });

    // Optionally send notification to recipient
    if (notify) {
      await sendNotification({ voucher_id: voucher.id, ...notify, code });
    }

    res.status(201).json({ success: true, data: voucher } as ApiResponse<Voucher>);
  } catch (err) {
    next(err);
  }
}

// GET /api/v1/vouchers/:code
export async function getVoucher(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const { code } = req.params;
    const voucher = await voucherService.getVoucherByCode(code);
    if (!voucher) throw new AppError(404, 'Voucher not found');

    res.json({ success: true, data: voucher } as ApiResponse<Voucher>);
  } catch (err) {
    next(err);
  }
}

// GET /api/v1/vouchers/:code/status
export async function getVoucherStatus(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const { code } = req.params;
    const [dbVoucher, onChain] = await Promise.all([
      voucherService.getVoucherByCode(code),
      getOnChainVoucher(code),
    ]);

    if (!dbVoucher && !onChain) throw new AppError(404, 'Voucher not found');

    res.json({
      success: true,
      data: {
        db: dbVoucher,
        onChain,
      },
    } as ApiResponse);
  } catch (err) {
    next(err);
  }
}

// GET /api/v1/vouchers  (creator's own vouchers)
export async function listMyVouchers(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const vouchers = await voucherService.getVouchersByCreator(req.stellarPublicKey!);
    res.json({ success: true, data: vouchers } as ApiResponse<Voucher[]>);
  } catch (err) {
    next(err);
  }
}

// PATCH /api/v1/vouchers/:code/cancel
export async function cancelVoucher(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const { code } = req.params;
    const voucher = await voucherService.getVoucherByCode(code);
    if (!voucher) throw new AppError(404, 'Voucher not found');
    if (voucher.creator_address !== req.stellarPublicKey) throw new AppError(403, 'Not your voucher');
    if (voucher.status !== 'active') throw new AppError(400, `Cannot cancel a ${voucher.status} voucher`);

    const updated = await voucherService.updateVoucherStatus(code, 'cancelled');
    res.json({ success: true, data: updated } as ApiResponse<Voucher>);
  } catch (err) {
    next(err);
  }
}
