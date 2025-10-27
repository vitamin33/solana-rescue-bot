/**
 * Token detection from transaction logs
 * Analyzes balance changes to identify incoming tokens
 */

import { PublicKey, Connection, ParsedTransactionWithMeta } from '@solana/web3.js';
import { TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID } from '@solana/spl-token';
import { TokenDetection, TokenProgramType } from './types';
import { Logger } from './utils/logger';

/**
 * Token detector class
 */
export class TokenDetector {
  private logger: Logger;
  private processedSignatures: Set<string>;
  private connection: Connection;
  private monitoredWallet: PublicKey;

  constructor(connection: Connection, monitoredWallet: PublicKey, logger: Logger) {
    this.connection = connection;
    this.monitoredWallet = monitoredWallet;
    this.logger = logger.child('detector');
    this.processedSignatures = new Set<string>();
  }

  /**
   * Detect tokens from transaction logs
   * @param signature Transaction signature
   * @param logs Transaction logs from WebSocket
   * @param slot Slot number
   * @returns Array of detected tokens
   */
  async detectFromLogs(
    signature: string,
    logs: string[],
    slot: number
  ): Promise<TokenDetection[]> {
    // Deduplicate
    if (this.processedSignatures.has(signature)) {
      this.logger.debug('Skipping already processed transaction', { signature });
      return [];
    }

    this.processedSignatures.add(signature);

    // Keep only recent signatures to prevent memory leak
    if (this.processedSignatures.size > 10000) {
      const signatures = Array.from(this.processedSignatures);
      this.processedSignatures = new Set(signatures.slice(-5000));
    }

    try {
      // Fetch full transaction details
      const tx = await this.connection.getParsedTransaction(signature, {
        maxSupportedTransactionVersion: 0,
        commitment: 'confirmed',
      });

      if (!tx) {
        this.logger.debug('Transaction not found', { signature });
        return [];
      }

      return this.analyzeTransaction(tx, signature, slot);
    } catch (error) {
      this.logger.error('Failed to detect tokens', {
        signature,
        error: (error as Error).message,
      });
      return [];
    }
  }

  /**
   * Analyze transaction for token balance changes
   */
  private analyzeTransaction(
    tx: ParsedTransactionWithMeta,
    signature: string,
    slot: number
  ): TokenDetection[] {
    const detections: TokenDetection[] = [];

    if (!tx.meta) {
      return detections;
    }

    const preBalances = tx.meta.preTokenBalances || [];
    const postBalances = tx.meta.postTokenBalances || [];

    // Build map of post balances for comparison
    const postBalanceMap = new Map<string, typeof postBalances[0]>();
    for (const balance of postBalances) {
      const key = `${balance.accountIndex}-${balance.mint}`;
      postBalanceMap.set(key, balance);
    }

    // Find accounts owned by monitored wallet with increased balances
    for (const postBalance of postBalances) {
      if (postBalance.owner !== this.monitoredWallet.toBase58()) {
        continue;
      }

      const key = `${postBalance.accountIndex}-${postBalance.mint}`;
      const preBalance = preBalances.find(
        (b) => b.accountIndex === postBalance.accountIndex && b.mint === postBalance.mint
      );

      const preAmount = preBalance?.uiTokenAmount?.amount
        ? BigInt(preBalance.uiTokenAmount.amount)
        : BigInt(0);
      const postAmount = BigInt(postBalance.uiTokenAmount.amount);

      // Check if balance increased
      if (postAmount > preAmount) {
        const amount = postAmount - preAmount;
        const mint = new PublicKey(postBalance.mint);

        // Determine program type from transaction
        const programType = this.detectProgramType(tx, mint);

        // Get token account address
        const tokenAccount = this.getTokenAccountFromTransaction(
          tx,
          postBalance.accountIndex
        );

        if (tokenAccount) {
          detections.push({
            mint,
            amount,
            programType,
            signature,
            slot,
            tokenAccount,
          });

          this.logger.info('Token detected', {
            mint: mint.toBase58(),
            amount: amount.toString(),
            programType,
            signature,
            slot,
            tokenAccount: tokenAccount.toBase58(),
          });
        }
      }
    }

    return detections;
  }

  /**
   * Detect which token program (Token or Token-2022) is being used
   */
  private detectProgramType(
    tx: ParsedTransactionWithMeta,
    mint: PublicKey
  ): TokenProgramType {
    const accountKeys = tx.transaction.message.accountKeys;

    // Check if Token-2022 program is involved
    const hasToken2022 = accountKeys.some((key) => {
      const pubkey = 'pubkey' in key ? key.pubkey : key;
      return pubkey.equals(TOKEN_2022_PROGRAM_ID);
    });

    if (hasToken2022) {
      return TokenProgramType.TOKEN_2022_PROGRAM;
    }

    // Default to standard Token program
    return TokenProgramType.TOKEN_PROGRAM;
  }

  /**
   * Extract token account public key from transaction
   */
  private getTokenAccountFromTransaction(
    tx: ParsedTransactionWithMeta,
    accountIndex: number
  ): PublicKey | null {
    const accountKeys = tx.transaction.message.accountKeys;

    if (accountIndex >= 0 && accountIndex < accountKeys.length) {
      const key = accountKeys[accountIndex];
      const pubkey = 'pubkey' in key ? key.pubkey : key;
      return pubkey;
    }

    return null;
  }

  /**
   * Clear processed signatures cache
   */
  clearCache(): void {
    this.processedSignatures.clear();
    this.logger.debug('Cleared processed signatures cache');
  }

  /**
   * Get cache statistics
   */
  getCacheStats(): { size: number; maxSize: number } {
    return {
      size: this.processedSignatures.size,
      maxSize: 10000,
    };
  }
}
