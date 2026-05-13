/**
 * Stellar wallet-based auth.
 * Clients sign a challenge message with their Stellar keypair.
 * The signed payload is sent as: Authorization: Stellar <base64(JSON)>
 *
 * Payload shape: { publicKey: string, message: string, signature: string }
 * message must be: "vouchr:<publicKey>:<ISO-timestamp-within-5min>"
 */
import { Request, Response, NextFunction } from 'express';
import { Keypair } from '@stellar/stellar-sdk';
import { AppError } from './errorHandler';

export interface AuthRequest extends Request {
  stellarPublicKey?: string;
}

export function requireAuth(req: AuthRequest, _res: Response, next: NextFunction): void {
  try {
    const header = req.headers.authorization;
    if (!header?.startsWith('Stellar ')) throw new AppError(401, 'Missing Stellar auth header');

    const raw = Buffer.from(header.slice(8), 'base64').toString('utf8');
    const { publicKey, message, signature } = JSON.parse(raw) as {
      publicKey: string;
      message: string;
      signature: string;
    };

    // Validate message format and freshness
    const parts = message.split(':');
    if (parts.length !== 3 || parts[0] !== 'vouchr' || parts[1] !== publicKey) {
      throw new AppError(401, 'Invalid auth message format');
    }
    const ts = new Date(parts[2]).getTime();
    if (isNaN(ts) || Math.abs(Date.now() - ts) > 5 * 60 * 1000) {
      throw new AppError(401, 'Auth message expired');
    }

    // Verify signature
    const keypair = Keypair.fromPublicKey(publicKey);
    const valid = keypair.verify(Buffer.from(message), Buffer.from(signature, 'hex'));
    if (!valid) throw new AppError(401, 'Invalid signature');

    req.stellarPublicKey = publicKey;
    next();
  } catch (err) {
    next(err instanceof AppError ? err : new AppError(401, 'Authentication failed'));
  }
}
