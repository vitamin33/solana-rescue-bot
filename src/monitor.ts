/**
 * WebSocket monitor for real-time transaction detection
 * Subscribes to logs for the compromised wallet
 */

import { Connection, PublicKey, Context, LogsFilter } from '@solana/web3.js';
import { EventEmitter } from 'events';
import { Logger } from './utils/logger';
import { SubscriptionStatus } from './types';

/**
 * Events emitted by the monitor
 */
export interface MonitorEvents {
  transaction: (signature: string, logs: string[], slot: number) => void;
  connected: () => void;
  disconnected: () => void;
  error: (error: Error) => void;
}

/**
 * Wallet monitor using WebSocket subscriptions
 */
export class WalletMonitor extends EventEmitter {
  private connection: Connection;
  private walletAddress: PublicKey;
  private logger: Logger;
  private subscriptionId: number | null = null;
  private status: SubscriptionStatus;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private reconnectDelayMs = 1000;
  private maxReconnectDelayMs = 30000;
  private isShuttingDown = false;

  constructor(connection: Connection, walletAddress: PublicKey, logger: Logger) {
    super();
    this.connection = connection;
    this.walletAddress = walletAddress;
    this.logger = logger.child('monitor');
    this.status = {
      connected: false,
      reconnectAttempts: 0,
    };
  }

  /**
   * Start monitoring the wallet
   */
  async start(): Promise<void> {
    this.logger.info('Starting wallet monitor', {
      wallet: this.walletAddress.toBase58(),
    });

    await this.subscribe();
  }

  /**
   * Stop monitoring
   */
  async stop(): Promise<void> {
    this.isShuttingDown = true;

    this.logger.info('Stopping wallet monitor');

    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    if (this.subscriptionId !== null) {
      try {
        await this.connection.removeOnLogsListener(this.subscriptionId);
        this.logger.info('Unsubscribed from logs');
      } catch (error) {
        this.logger.error('Error unsubscribing', {
          error: (error as Error).message,
        });
      }
      this.subscriptionId = null;
    }

    this.status.connected = false;
  }

  /**
   * Subscribe to wallet logs
   * Note: Using 'all' filter instead of 'mentions' because many RPC providers
   * (including Helius free tier and public RPC) don't support mentions filter
   */
  private async subscribe(): Promise<void> {
    if (this.isShuttingDown) {
      return;
    }

    try {
      // Subscribe to all logs and filter manually
      // This is less efficient but works with all RPC providers
      this.subscriptionId = this.connection.onLogs(
        'all',
        (logs, ctx) => this.handleLogs(logs, ctx),
        'confirmed'
      );

      this.status.connected = true;
      this.status.lastConnectedAt = new Date();
      this.status.subscriptionId = this.subscriptionId;
      this.status.reconnectAttempts = 0;
      this.reconnectDelayMs = 1000; // Reset delay

      this.logger.info('WebSocket connected (monitoring all logs)', {
        subscriptionId: this.subscriptionId,
        wallet: this.walletAddress.toBase58(),
      });

      this.emit('connected');
    } catch (error) {
      this.logger.error('Failed to subscribe', {
        error: (error as Error).message,
      });

      this.status.connected = false;
      this.emit('error', error as Error);

      // Schedule reconnection
      this.scheduleReconnect();
    }
  }

  /**
   * Handle incoming log events
   * Filters for transactions mentioning our wallet address
   */
  private handleLogs(
    logs: { logs: string[]; err: unknown; signature: string },
    context: Context
  ): void {
    // DEBUG: Count all logs received
    if (!this.logCounter) {
      this.logCounter = 0;
      this.lastLogCountReport = Date.now();
    }
    this.logCounter++;

    // Report every 10 seconds
    if (Date.now() - this.lastLogCountReport > 10000) {
      this.logger.debug(`WebSocket received ${this.logCounter} log events in last 10s`);
      this.logCounter = 0;
      this.lastLogCountReport = Date.now();
    }

    try {
      // Only process successful transactions (no error)
      if (logs.err) {
        return; // Skip failed transactions silently
      }

      // Check if any log line mentions our wallet address
      const walletString = this.walletAddress.toBase58();
      const mentionsWallet = logs.logs.some((log) => log.includes(walletString));

      if (!mentionsWallet) {
        return; // Skip transactions that don't involve our wallet
      }

      this.logger.info('🔔 Transaction detected for monitored wallet!', {
        signature: logs.signature,
        slot: context.slot,
        logCount: logs.logs.length,
      });

      // Emit transaction event for processing
      this.emit('transaction', logs.signature, logs.logs, context.slot);
    } catch (error) {
      this.logger.error('Error handling logs', {
        signature: logs.signature,
        error: (error as Error).message,
      });
    }
  }

  private logCounter = 0;
  private lastLogCountReport = 0;

  /**
   * Schedule reconnection with exponential backoff
   */
  private scheduleReconnect(): void {
    if (this.isShuttingDown || this.reconnectTimer) {
      return;
    }

    this.status.reconnectAttempts++;

    this.logger.warn('Scheduling reconnection', {
      attempt: this.status.reconnectAttempts,
      delayMs: this.reconnectDelayMs,
    });

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.subscribe();
    }, this.reconnectDelayMs);

    // Exponential backoff
    this.reconnectDelayMs = Math.min(
      this.reconnectDelayMs * 2,
      this.maxReconnectDelayMs
    );
  }

  /**
   * Get subscription status
   */
  getStatus(): SubscriptionStatus {
    return { ...this.status };
  }

  /**
   * Type-safe event listener methods
   */
  on<K extends keyof MonitorEvents>(event: K, listener: MonitorEvents[K]): this {
    return super.on(event, listener);
  }

  once<K extends keyof MonitorEvents>(event: K, listener: MonitorEvents[K]): this {
    return super.once(event, listener);
  }

  emit<K extends keyof MonitorEvents>(
    event: K,
    ...args: Parameters<MonitorEvents[K]>
  ): boolean {
    return super.emit(event, ...args);
  }
}
