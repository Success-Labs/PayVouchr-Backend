import './config/env'; // validate env vars at startup
import { app } from './app';
import { env } from './config/env';
import { logger } from './utils/logger';
import { pool } from './db/pool';
import { startChainPoller } from './services/chainPoller';

async function main() {
  // Verify DB connection
  await pool.query('SELECT 1');
  logger.info('Database connected');

  app.listen(env.PORT, () => {
    logger.info(`PayVouchr API running on port ${env.PORT} [${env.NODE_ENV}]`);
  });

  // Start on-chain event poller
  startChainPoller();
}

main().catch(err => {
  logger.error('Failed to start server', { err });
  process.exit(1);
});
