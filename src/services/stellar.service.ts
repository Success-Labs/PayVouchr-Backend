/**
 * Read-only Soroban RPC helpers.
 * The backend never signs transactions — all mutations happen in the user's wallet.
 * This service is used to verify on-chain state and sync events.
 */
import { SorobanRpc, Contract, scValToNative, xdr } from '@stellar/stellar-sdk';
import { env } from '../config/env';
import { logger } from '../utils/logger';

const server = new SorobanRpc.Server(env.STELLAR_RPC_URL);
const contract = new Contract(env.VOUCHR_CONTRACT_ID);

export interface OnChainVoucher {
  creator: string;
  token: string;
  amount: bigint;
  expires_at: bigint;
  redeemed: boolean;
  cancelled: boolean;
}

export async function getOnChainVoucher(code: string): Promise<OnChainVoucher | null> {
  try {
    const codeScVal = xdr.ScVal.scvString(code);
    const result = await server.simulateTransaction(
      // We build a read-only simulation — no source account needed for get_voucher
      // Using a dummy account for simulation purposes
      await buildReadTx('get_voucher', [codeScVal]),
    );

    if (SorobanRpc.Api.isSimulationError(result)) {
      logger.warn('get_voucher simulation error', { code, error: result.error });
      return null;
    }

    const val = (result as SorobanRpc.Api.SimulateTransactionSuccessResponse).result?.retval;
    if (!val) return null;

    return scValToNative(val) as OnChainVoucher;
  } catch (err) {
    logger.error('getOnChainVoucher failed', { err });
    return null;
  }
}

async function buildReadTx(method: string, args: xdr.ScVal[]) {
  const { TransactionBuilder, Networks, Account, BASE_FEE, Operation } = await import('@stellar/stellar-sdk');
  // Dummy account for simulation — no real signing
  const dummyAccount = new Account('GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN', '0');
  return new TransactionBuilder(dummyAccount, {
    fee: BASE_FEE,
    networkPassphrase: env.STELLAR_NETWORK_PASSPHRASE === 'testnet'
      ? Networks.TESTNET
      : Networks.PUBLIC,
  })
    .addOperation(contract.call(method, ...args))
    .setTimeout(30)
    .build();
}
