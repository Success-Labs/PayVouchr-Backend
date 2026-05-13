import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import morgan from 'morgan';
import { rateLimiter } from './middleware/rateLimiter';
import { errorHandler } from './middleware/errorHandler';
import { voucherRouter } from './routes/voucher.routes';
import { healthRouter } from './routes/health.routes';

const app = express();

// ─── Security & parsing ───────────────────────────────────────────────────────
app.use(helmet());
app.use(cors());
app.use(express.json());
app.use(morgan('combined'));
app.use(rateLimiter);

// ─── Routes ───────────────────────────────────────────────────────────────────
app.use('/health', healthRouter);
app.use('/api/v1/vouchers', voucherRouter);

// ─── Error handler (must be last) ────────────────────────────────────────────
app.use(errorHandler);

export { app };
