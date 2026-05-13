export type VoucherStatus = 'active' | 'redeemed' | 'cancelled' | 'expired';
export type NotificationChannel = 'sms' | 'email';
export type NotificationStatus = 'pending' | 'sent' | 'failed';

export interface Voucher {
  id: string;
  code: string;
  creator_address: string;
  token_address: string;
  amount: string;
  expires_at: number | null;
  status: VoucherStatus;
  redeemer_address: string | null;
  tx_hash: string | null;
  redeem_tx_hash: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface Notification {
  id: string;
  voucher_id: string;
  channel: NotificationChannel;
  recipient: string;
  status: NotificationStatus;
  error: string | null;
  sent_at: Date | null;
  created_at: Date;
}

export interface ChainEvent {
  id: string;
  event_type: string;
  tx_hash: string;
  ledger: number;
  payload: Record<string, unknown>;
  processed: boolean;
  created_at: Date;
}

export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
}
