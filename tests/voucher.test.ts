/**
 * Voucher API integration tests.
 * Uses supertest against the Express app with mocked DB and services.
 */
import request from 'supertest';
import { app } from '../src/app';

// ─── Mock DB pool ─────────────────────────────────────────────────────────────
jest.mock('../src/db/pool', () => ({
  pool: { query: jest.fn() },
}));

// ─── Mock auth middleware (bypass Stellar sig verification) ───────────────────
jest.mock('../src/middleware/auth', () => ({
  requireAuth: (req: { stellarPublicKey: string }, _res: unknown, next: () => void) => {
    req.stellarPublicKey = 'GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN';
    next();
  },
}));

// ─── Mock stellar service ─────────────────────────────────────────────────────
jest.mock('../src/services/stellar.service', () => ({
  getOnChainVoucher: jest.fn().mockResolvedValue(null),
}));

// ─── Mock notification service ────────────────────────────────────────────────
jest.mock('../src/services/notification.service', () => ({
  sendNotification: jest.fn().mockResolvedValue(undefined),
}));

import { pool } from '../src/db/pool';
const mockQuery = pool.query as jest.Mock;

const MOCK_VOUCHER = {
  id: 'uuid-1',
  code: 'TEST-CODE-001',
  creator_address: 'GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN',
  token_address: 'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC',
  amount: '100.0000000',
  expires_at: null,
  status: 'active',
  redeemer_address: null,
  tx_hash: 'abc123',
  redeem_tx_hash: null,
  created_at: new Date(),
  updated_at: new Date(),
};

describe('GET /health', () => {
  it('returns 200 when DB is connected', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ '?column?': 1 }] });
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
  });

  it('returns 503 when DB is down', async () => {
    mockQuery.mockRejectedValueOnce(new Error('connection refused'));
    const res = await request(app).get('/health');
    expect(res.status).toBe(503);
  });
});

describe('POST /api/v1/vouchers', () => {
  it('creates a voucher and returns 201', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [] })           // duplicate check
      .mockResolvedValueOnce({ rows: [MOCK_VOUCHER] }); // insert

    const res = await request(app)
      .post('/api/v1/vouchers')
      .send({
        code: 'TEST-CODE-001',
        token_address: 'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC',
        amount: '100',
        tx_hash: 'abc123',
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.code).toBe('TEST-CODE-001');
  });

  it('returns 409 for duplicate code', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [MOCK_VOUCHER] }); // duplicate found

    const res = await request(app)
      .post('/api/v1/vouchers')
      .send({
        code: 'TEST-CODE-001',
        token_address: 'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC',
        amount: '100',
      });

    expect(res.status).toBe(409);
    expect(res.body.success).toBe(false);
  });

  it('returns 400 for missing required fields', async () => {
    const res = await request(app)
      .post('/api/v1/vouchers')
      .send({ code: 'X' }); // missing token_address and amount

    expect(res.status).toBe(400);
  });
});

describe('GET /api/v1/vouchers/:code', () => {
  it('returns voucher when found', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [MOCK_VOUCHER] });

    const res = await request(app).get('/api/v1/vouchers/TEST-CODE-001');
    expect(res.status).toBe(200);
    expect(res.body.data.code).toBe('TEST-CODE-001');
  });

  it('returns 404 when not found', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });

    const res = await request(app).get('/api/v1/vouchers/NONEXISTENT');
    expect(res.status).toBe(404);
  });
});

describe('PATCH /api/v1/vouchers/:code/cancel', () => {
  it('cancels an active voucher owned by the caller', async () => {
    const cancelled = { ...MOCK_VOUCHER, status: 'cancelled' };
    mockQuery
      .mockResolvedValueOnce({ rows: [MOCK_VOUCHER] })   // getVoucherByCode
      .mockResolvedValueOnce({ rows: [cancelled] });      // updateVoucherStatus

    const res = await request(app).patch('/api/v1/vouchers/TEST-CODE-001/cancel');
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('cancelled');
  });

  it('returns 400 when voucher is already redeemed', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ ...MOCK_VOUCHER, status: 'redeemed' }] });

    const res = await request(app).patch('/api/v1/vouchers/TEST-CODE-001/cancel');
    expect(res.status).toBe(400);
  });
});
