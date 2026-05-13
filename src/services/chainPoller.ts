/**
 * Polls Soroban RPC for contract events and syncs voucher state to the DB.
 * Runs on a configurable interval. Idempotent — skips already-processed tx hashes.
 *
 * Soroban event types handled:
 *   VoucherCreated  → status: active
 *   VoucherRedeemed → status: redeemed
 *   VoucherCancelled → status: cancelled
 */
import { SorobanRpc, scValToNative } from '@stellar/stellar-sdk';
import { env } from '../config/env';
import { pool } from '../db/pool';
import { updateVoucherStatus } from './voucher.service';
import { logger } from '../utils/logger';

const server = new SorobanRpc.Server(env.STELLAR_RPC_URL);

let lastLedger = 0;

async function pollEvents() {
  try {
    const latestLedger = (await server.getLatestLedger()).sequence;
    if (lastLedger === 0) { lastLedger = latestLedger - 1; }
    if (latestLedger <= lastLedger) return;

    const response = await server.getEvents({
      startLedger: lastLedger + 1,
      filters: [{ type: 'contract', contractIds: [env.VOUCHR_CONTRACT_ID] }],
      limit: 100,
    });

    for (const event of response.events) {
      await processEvent(event);
    }

    lastLedger = latestLedger;
  } catch (err) {
    logger.error('Chain poller error', { err });
  }
}

async function processEvent(event: SorobanRpc.Api.EventResponse) {
  const txHash = event.txHash;

  // Idempotency check
  const { rows } = await pool.query(
    'SELECT 1 FROM chain_events WHERE tx_hash = $1',
    [txHash],
  );
  if (rows.length) return;

  const topics = event.topic.map(t => scValToNative(t));
  const eventType = String(topics[0]);
  const payload = { topics, value: scValToNative(event.value) };

  // Persist raw event
  await pool.query(
    `INSERT INTO chain_events (event_type, tx_hash, ledger, payload)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (tx_hash) DO NOTHING`,
    [eventType, txHash, event.ledger, JSON.stringify(payload)],
  );

  // Sync voucher status
  const code = String(topics[1] ?? '');
  if (!code) return;

  switch (eventType) {
    case 'VoucherCreated':
      logger.info('Chain: VoucherCreated', { code, txHash });
      break;
    case 'VoucherRedeemed': {
      const redeemer = String(topics[2] ?? '');
      await updateVoucherStatus(code, 'redeemed', { redeemer_address: redeemer, redeem_tx_hash: txHash });
      logger.info('Chain: VoucherRedeemed', { code, redeemer, txHash });
      break;
    }
    case 'VoucherCancelled':
      await updateVoucherStatus(code, 'cancelled');
      logger.info('Chain: VoucherCancelled', { code, txHash });
      break;
    default:
      logger.debug('Chain: unknown event', { eventType });
  }

  // Mark processed
  await pool.query('UPDATE chain_events SET processed = TRUE WHERE tx_hash = $1', [txHash]);
}

export function startChainPoller() {
  logger.info(`Chain poller started (interval: ${env.CHAIN_POLL_INTERVAL_MS}ms)`);
  setInterval(pollEvents, env.CHAIN_POLL_INTERVAL_MS);
  pollEvents(); // run immediately on startup
}
