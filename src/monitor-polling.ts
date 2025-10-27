/**
 * Polling-based monitor for token detection (no WebSocket required)
 * Checks for new token accounts every few seconds
 */

import { Connection, PublicKey, GetProgramAccountsFilter } from '@solana/web3.js';
import { TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID } from '@solana/spl-token';
import { EventEmitter } from 'events';
import { Logger } from './utils/logger';

/**
 * Events emitted by the polling monitor
 */
export interface PollingMonitorEvents {
  tokenFound: (tokenAccount: PublicKey, mint: PublicKey) => void;
  error: (error: Error) => void;
}

/**
 * Polling monitor that checks for new token accounts
 */
export class PollingMonitor extends EventEmitter {
  private connection: Connection;
  private walletAddress: PublicKey;
  private logger: Logger;
  private isRunning = false;
  private pollIntervalMs: number;
  private knownTokenAccounts: Set<string> = new Set();
  private tokenBalances: Map<string, string> = new Map(); // Track balances
  private pollTimer: NodeJS.Timeout | null = null;

  constructor(
    connection: Connection,
    walletAddress: PublicKey,
    logger: Logger,
    pollIntervalMs: number = 5000 // Check every 5 seconds
  ) {
    super();
    this.connection = connection;
    this.walletAddress = walletAddress;
    this.logger = logger.child('monitor-polling');
    this.pollIntervalMs = pollIntervalMs;
  }

  /**
   * Start monitoring for tokens
   */
  async start(): Promise<void> {
    if (this.isRunning) {
      this.logger.warn('Monitor already running');
      return;
    }

    this.isRunning = true;
    this.logger.info('Starting polling monitor', {
      wallet: this.walletAddress.toBase58(),
      pollIntervalMs: this.pollIntervalMs,
    });

    // Load existing token accounts to avoid false positives
    await this.loadExistingTokens();

    // Start polling loop
    this.poll();
  }

  /**
   * Stop monitoring
   */
  async stop(): Promise<void> {
    this.isRunning = false;

    if (this.pollTimer) {
      clearTimeout(this.pollTimer);
      this.pollTimer = null;
    }

    this.logger.info('Stopped polling monitor');
  }

  /**
   * Load existing token accounts and their balances to baseline
   */
  private async loadExistingTokens(): Promise<void> {
    try {
      const [tokenAccounts, token2022Accounts] = await Promise.all([
        this.getTokenAccountsWithBalances(TOKEN_PROGRAM_ID),
        this.getTokenAccountsWithBalances(TOKEN_2022_PROGRAM_ID),
      ]);

      const allAccounts = [...tokenAccounts, ...token2022Accounts];

      allAccounts.forEach(({ pubkey, balance }) => {
        this.knownTokenAccounts.add(pubkey.toBase58());
        this.tokenBalances.set(pubkey.toBase58(), balance);
      });

      this.logger.info('Loaded existing token accounts with balances', {
        count: this.knownTokenAccounts.size,
      });
    } catch (error) {
      this.logger.error('Failed to load existing tokens', {
        error: (error as Error).message,
      });
    }
  }

  /**
   * Poll for new token accounts and balance changes
   */
  private async poll(): Promise<void> {
    if (!this.isRunning) {
      return;
    }

    try {
      this.logger.debug('Polling for token accounts and balances...', {
        knownAccounts: this.knownTokenAccounts.size,
      });

      // Get current token accounts with balances
      const [tokenAccounts, token2022Accounts] = await Promise.all([
        this.getTokenAccountsWithBalances(TOKEN_PROGRAM_ID),
        this.getTokenAccountsWithBalances(TOKEN_2022_PROGRAM_ID),
      ]);

      const allAccounts = [...tokenAccounts, ...token2022Accounts];

      this.logger.debug('Poll complete', {
        currentAccounts: allAccounts.length,
        knownAccounts: this.knownTokenAccounts.size,
      });

      // Check for new accounts or balance increases
      for (const { pubkey, balance, mint } of allAccounts) {
        const accountKey = pubkey.toBase58();
        const isNewAccount = !this.knownTokenAccounts.has(accountKey);
        const oldBalance = this.tokenBalances.get(accountKey) || '0';
        const balanceIncreased = BigInt(balance) > BigInt(oldBalance);

        if (isNewAccount) {
          // New token account found!
          this.knownTokenAccounts.add(accountKey);
          this.tokenBalances.set(accountKey, balance);

          this.logger.info('🎉 NEW TOKEN ACCOUNT DETECTED!', {
            account: accountKey,
            mint: mint.toBase58(),
            balance,
          });

          // Emit event for token forwarding
          this.emit('tokenFound', pubkey, mint);
        } else if (balanceIncreased) {
          // Balance increased in existing account!
          const increase = BigInt(balance) - BigInt(oldBalance);
          this.tokenBalances.set(accountKey, balance);

          this.logger.info('💰 TOKEN BALANCE INCREASED!', {
            account: accountKey,
            mint: mint.toBase58(),
            oldBalance,
            newBalance: balance,
            increase: increase.toString(),
          });

          // Emit event for token forwarding
          this.emit('tokenFound', pubkey, mint);
        }
      }
    } catch (error) {
      this.logger.error('Error during polling', {
        error: (error as Error).message,
      });
      this.emit('error', error as Error);
    }

    // Schedule next poll
    if (this.isRunning) {
      this.pollTimer = setTimeout(() => this.poll(), this.pollIntervalMs);
    }
  }

  /**
   * Get all token accounts with balances and mint info
   */
  private async getTokenAccountsWithBalances(
    programId: PublicKey
  ): Promise<Array<{ pubkey: PublicKey; balance: string; mint: PublicKey }>> {
    try {
      const response = await this.connection.getParsedTokenAccountsByOwner(
        this.walletAddress,
        { programId }
      );

      return response.value.map((account) => {
        const parsed = account.account.data.parsed;
        return {
          pubkey: account.pubkey,
          balance: parsed.info.tokenAmount.amount,
          mint: new PublicKey(parsed.info.mint),
        };
      });
    } catch (error) {
      this.logger.debug('Error fetching token accounts', {
        programId: programId.toBase58(),
        error: (error as Error).message,
      });
      return [];
    }
  }

  /**
   * Type-safe event listener methods
   */
  on<K extends keyof PollingMonitorEvents>(
    event: K,
    listener: PollingMonitorEvents[K]
  ): this {
    return super.on(event, listener);
  }

  emit<K extends keyof PollingMonitorEvents>(
    event: K,
    ...args: Parameters<PollingMonitorEvents[K]>
  ): boolean {
    return super.emit(event, ...args);
  }
}
