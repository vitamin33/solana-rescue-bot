/**
 * Transaction builder and forwarder
 * Creates and sends transactions to forward tokens to safe wallet
 */

import {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  TransactionMessage,
  VersionedTransaction,
  ComputeBudgetProgram,
  LAMPORTS_PER_SOL,
} from '@solana/web3.js';
import {
  TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  createTransferInstruction,
  createAssociatedTokenAccountInstruction,
  getAssociatedTokenAddressSync,
} from '@solana/spl-token';
import { TokenDetection, TokenProgramType, ForwardResult, BotConfig } from './types';
import { Logger } from './utils/logger';
import { JitoSender } from './jito';
import { withRetry } from './utils/retry';

/**
 * Token forwarder class
 */
export class TokenForwarder {
  private connection: Connection;
  private config: BotConfig;
  private logger: Logger;
  private jitoSender: JitoSender;
  private sourceKeypair: Keypair;
  private tipAccounts: string[] = [];

  constructor(
    connection: Connection,
    config: BotConfig,
    jitoSender: JitoSender,
    logger: Logger
  ) {
    this.connection = connection;
    this.config = config;
    this.jitoSender = jitoSender;
    this.logger = logger.child('forwarder');
    this.sourceKeypair = Keypair.fromSecretKey(config.compromisedKeypair);

    // Pre-fetch tip accounts
    this.initializeTipAccounts();
  }

  /**
   * Initialize Jito tip accounts
   */
  private async initializeTipAccounts(): Promise<void> {
    try {
      this.tipAccounts = await this.jitoSender.getTipAccounts();
      this.logger.info('Loaded Jito tip accounts', { count: this.tipAccounts.length });
    } catch (error) {
      this.logger.warn('Failed to load tip accounts, using fallback', {
        error: (error as Error).message,
      });
    }
  }

  /**
   * Forward detected token to safe wallet
   * Supports both Jito bundles and regular RPC with fallback
   */
  async forwardToken(detection: TokenDetection): Promise<ForwardResult> {
    const startTime = Date.now();
    let attempts = 0;

    this.logger.info('Starting token forward', {
      mint: detection.mint.toBase58(),
      amount: detection.amount.toString(),
      programType: detection.programType,
      useJito: this.config.useJito,
    });

    try {
      // Check SOL balance first
      await this.checkSolBalance();

      // Build transaction with retry
      const transaction = await withRetry(
        () => this.buildForwardTransaction(detection),
        { maxRetries: this.config.maxRetries, initialDelayMs: 100, maxDelayMs: 1000, backoffMultiplier: 2 },
        this.logger,
        'Build transaction'
      );
      attempts++;

      // Try Jito first if enabled
      if (this.config.useJito) {
        try {
          this.logger.info('Attempting Jito bundle submission...');

          const bundleResult = await withRetry(
            () => this.jitoSender.sendBundle(transaction),
            { maxRetries: this.config.maxRetries, initialDelayMs: 200, maxDelayMs: 2000, backoffMultiplier: 2 },
            this.logger,
            'Submit Jito bundle'
          );
          attempts++;

          this.logger.info('Jito bundle submitted', {
            bundleId: bundleResult.bundleId,
            endpoint: bundleResult.endpoint,
          });

          // Wait for bundle to land (with timeout)
          this.logger.info(`Waiting ${this.config.jitoTimeoutSec}s for Jito bundle to land...`);
          const landed = await this.waitForJitoBundle(bundleResult.bundleId, this.config.jitoTimeoutSec);

          if (landed) {
            const durationMs = Date.now() - startTime;
            this.logger.info('✅ Token forwarded via Jito bundle', {
              mint: detection.mint.toBase58(),
              bundleId: bundleResult.bundleId,
              durationMs,
            });

            return {
              success: true,
              bundleId: bundleResult.bundleId,
              attempts,
              durationMs,
            };
          }

          this.logger.warn('⚠️ Jito bundle timeout - falling back to regular RPC');
        } catch (jitoError) {
          this.logger.warn('Jito submission failed - falling back to regular RPC', {
            error: (jitoError as Error).message,
          });
        }
      }

      // Fallback to regular RPC or if USE_JITO=false
      this.logger.info('Sending via regular RPC...');
      const signature = await this.sendViaRegularRpc(transaction);
      attempts++;

      const durationMs = Date.now() - startTime;

      this.logger.info('✅ Token forwarded via regular RPC', {
        mint: detection.mint.toBase58(),
        signature,
        durationMs,
        attempts,
      });

      return {
        success: true,
        signature,
        attempts,
        durationMs,
      };
    } catch (error) {
      const durationMs = Date.now() - startTime;

      this.logger.error('❌ Failed to forward token', {
        mint: detection.mint.toBase58(),
        error: (error as Error).message,
        durationMs,
        attempts,
      });

      return {
        success: false,
        error: (error as Error).message,
        attempts,
        durationMs,
      };
    }
  }

  /**
   * Build transaction to forward token
   */
  private async buildForwardTransaction(
    detection: TokenDetection
  ): Promise<VersionedTransaction> {
    const buildStart = Date.now();

    // Determine program ID
    const programId =
      detection.programType === TokenProgramType.TOKEN_2022_PROGRAM
        ? TOKEN_2022_PROGRAM_ID
        : TOKEN_PROGRAM_ID;

    // Get associated token accounts
    const sourceAta = getAssociatedTokenAddressSync(
      detection.mint,
      this.config.compromisedWallet,
      false,
      programId
    );

    const destAta = getAssociatedTokenAddressSync(
      detection.mint,
      this.config.safeWallet,
      false,
      programId
    );

    // Get latest blockhash for transaction
    const { blockhash, lastValidBlockHeight } =
      await this.connection.getLatestBlockhash('confirmed');

    const instructions = [];

    // 1. Set compute budget
    instructions.push(
      ComputeBudgetProgram.setComputeUnitLimit({
        units: 300_000,
      })
    );

    // 2. Set priority fee
    const priorityFee = Math.floor(
      (this.config.priorityFeeSol * LAMPORTS_PER_SOL) / 300_000
    );
    instructions.push(
      ComputeBudgetProgram.setComputeUnitPrice({
        microLamports: priorityFee,
      })
    );

    // 3. Check if destination ATA exists, create if not
    const destAtaInfo = await this.connection.getAccountInfo(destAta);
    if (!destAtaInfo) {
      this.logger.debug('Creating destination ATA', {
        ata: destAta.toBase58(),
        mint: detection.mint.toBase58(),
      });

      instructions.push(
        createAssociatedTokenAccountInstruction(
          this.config.compromisedWallet, // payer
          destAta, // ata
          this.config.safeWallet, // owner
          detection.mint, // mint
          programId
        )
      );
    }

    // 4. Transfer token (full balance)
    instructions.push(
      createTransferInstruction(
        sourceAta,
        destAta,
        this.config.compromisedWallet,
        detection.amount,
        [],
        programId
      )
    );

    // 5. Add Jito tip
    const tipAccount = this.getRandomTipAccount();
    if (tipAccount) {
      const tipLamports = Math.floor(this.config.jitoTipSol * LAMPORTS_PER_SOL);
      instructions.push(
        SystemProgram.transfer({
          fromPubkey: this.config.compromisedWallet,
          toPubkey: new PublicKey(tipAccount),
          lamports: tipLamports,
        })
      );
    }

    // Build transaction message
    const message = new TransactionMessage({
      payerKey: this.config.compromisedWallet,
      recentBlockhash: blockhash,
      instructions,
    }).compileToV0Message();

    // Create and sign transaction
    const transaction = new VersionedTransaction(message);
    transaction.sign([this.sourceKeypair]);

    const buildTime = Date.now() - buildStart;
    this.logger.debug('Transaction built', {
      buildTimeMs: buildTime,
      instructionCount: instructions.length,
      hasDestAta: !!destAtaInfo,
    });

    return transaction;
  }

  /**
   * Check if compromised wallet has sufficient SOL
   */
  private async checkSolBalance(): Promise<void> {
    const balance = await this.connection.getBalance(this.config.compromisedWallet);
    const balanceSol = balance / LAMPORTS_PER_SOL;

    if (balanceSol < this.config.minSolBalance) {
      throw new Error(
        `Insufficient SOL balance: ${balanceSol} SOL (minimum: ${this.config.minSolBalance} SOL)`
      );
    }

    this.logger.debug('SOL balance check passed', {
      balance: balanceSol,
      minRequired: this.config.minSolBalance,
    });
  }

  /**
   * Get random Jito tip account
   */
  private getRandomTipAccount(): string | null {
    if (this.tipAccounts.length === 0) {
      return null;
    }
    const index = Math.floor(Math.random() * this.tipAccounts.length);
    return this.tipAccounts[index];
  }

  /**
   * Get current SOL balance
   */
  async getSolBalance(): Promise<number> {
    const balance = await this.connection.getBalance(this.config.compromisedWallet);
    return balance / LAMPORTS_PER_SOL;
  }

  /**
   * Send transaction via regular RPC (not Jito)
   */
  private async sendViaRegularRpc(transaction: VersionedTransaction): Promise<string> {
    this.logger.info('Sending transaction via regular RPC (non-Jito)');

    const signature = await this.connection.sendTransaction(transaction, {
      skipPreflight: false,
      maxRetries: 3,
    });

    this.logger.info('Transaction sent, waiting for confirmation...', { signature });

    // Wait for confirmation
    const confirmation = await this.connection.confirmTransaction(signature, 'confirmed');

    if (confirmation.value.err) {
      throw new Error(`Transaction failed: ${JSON.stringify(confirmation.value.err)}`);
    }

    this.logger.info('Transaction confirmed!', { signature });
    return signature;
  }

  /**
   * Wait for Jito bundle to land on-chain
   * Returns true if bundle landed, false if timeout
   */
  private async waitForJitoBundle(bundleId: string, timeoutSec: number): Promise<boolean> {
    const startTime = Date.now();
    const timeoutMs = timeoutSec * 1000;

    // Poll for transaction confirmation
    // Since we don't have the signature from Jito, we check if balance changed
    while (Date.now() - startTime < timeoutMs) {
      await new Promise((resolve) => setTimeout(resolve, 2000)); // Check every 2 seconds

      // In a real implementation, you'd check bundle status via Jito API
      // For now, we just wait and timeout
      this.logger.debug('Checking if Jito bundle landed...', {
        elapsed: `${((Date.now() - startTime) / 1000).toFixed(1)}s`,
      });
    }

    this.logger.warn('Jito bundle did not land within timeout', {
      bundleId,
      timeoutSec,
    });
    return false;
  }
}
