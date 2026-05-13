import { Router } from 'express';
import { body, param } from 'express-validator';
import { requireAuth } from '../middleware/auth';
import { validate } from '../middleware/validate';
import {
  registerVoucher,
  getVoucher,
  getVoucherStatus,
  listMyVouchers,
  cancelVoucher,
} from '../controllers/voucher.controller';

export const voucherRouter = Router();

const codeParam = param('code').isString().notEmpty().withMessage('code is required');

// Register a voucher after on-chain creation
voucherRouter.post(
  '/',
  requireAuth,
  body('code').isString().notEmpty(),
  body('token_address').isString().notEmpty(),
  body('amount').isNumeric(),
  body('expires_at').optional().isInt({ min: 0 }),
  body('tx_hash').optional().isString(),
  body('notify.channel').optional().isIn(['sms', 'email']),
  body('notify.recipient').optional().isString().notEmpty(),
  validate,
  registerVoucher,
);

// Get full voucher record
voucherRouter.get('/', requireAuth, listMyVouchers);
voucherRouter.get('/:code', codeParam, validate, getVoucher);
voucherRouter.get('/:code/status', codeParam, validate, getVoucherStatus);

// Cancel (auth required — only creator)
voucherRouter.patch('/:code/cancel', requireAuth, codeParam, validate, cancelVoucher);
