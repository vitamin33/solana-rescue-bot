#!/usr/bin/env node
/**
 * Solana Token Rescue Bot
 * Main entry point - orchestrates all components
 */

import { Connection, PublicKey } from '@solana/web3.js';
import { config as loadEnv } from 'dotenv';
import { loadConfig, getConfigSummary } from './config';
import { Logger } from './utils/logger';
import { WalletMonitor } from './monitor';
import { PollingMonitor } from './monitor-polling';
import { TokenDetector } from './detector';
import { TokenForwarder } from './forwarder';
import { JitoSender } from './jito';
import { PerformanceMetrics, TokenDetection, BotConfig } from './types';

// Load environment variables
loadEnv();

/**
 * Main bot class
 */
class RescueBot {
  private logger: Logger;
  private connection: Connection;
  private monitor: WalletMonitor | PollingMonitor;
  private detector: TokenDetector;
  private forwarder: TokenForwarder;
  private jitoSender: JitoSender;
  private config: BotConfig;
  private isRunning = false;
  private stats = {
    tokensDetected: 0,
    tokensForwarded: 0,
    tokensFailed: 0,
    uptime: Date.now(),
  };

  constructor() {
    // Load configuration
    this.config = loadConfig();

    // Initialize logger
    this.logger = new Logger('RescueBot', this.config.logLevel);

    // Log startup
    this.logger.info('Initializing Solana Token Rescue Bot', {
      config: getConfigSummary(this.config),
    });

    // Initialize connection with WebSocket support
    this.connection = new Connection(this.config.rpcUrl, {
      commitment: 'confirmed',
      wsEndpoint: this.config.rpcUrl.replace('https://', 'wss://').replace('http://', 'ws://'),
    });

    // Initialize components
    this.jitoSender = new JitoSender(this.logger);

    // Initialize monitor based on mode
    if (this.config.monitorMode === 'polling') {
      this.logger.info('Using POLLING mode for token detection', {
        intervalMs: this.config.pollIntervalMs,
      });
      this.monitor = new PollingMonitor(
        this.connection,
        this.config.compromisedWallet,
        this.logger,
        this.config.pollIntervalMs
      );
    } else {
      this.logger.info('Using WEBSOCKET mode for token detection');
      this.monitor = new WalletMonitor(
        this.connection,
        this.config.compromisedWallet,
        this.logger
      );
    }

    this.detector = new TokenDetector(this.connection, this.config.compromisedWallet, this.logger);
    this.forwarder = new TokenForwarder(this.connection, this.config, this.jitoSender, this.logger);

    // Set up event handlers
    this.setupEventHandlers();

    // Set up graceful shutdown
    this.setupShutdownHandlers();
  }

  /**
   * Set up event handlers for monitor
   */
  private setupEventHandlers(): void {
    if (this.config.monitorMode === 'websocket') {
      // WebSocket monitor events
      const wsMonitor = this.monitor as WalletMonitor;

      wsMonitor.on('transaction', async (signature, logs, slot) => {
        await this.handleTransaction(signature, logs, slot);
      });

      wsMonitor.on('connected', () => {
        this.logger.info('Monitor connected');
      });

      wsMonitor.on('disconnected', () => {
        this.logger.warn('Monitor disconnected');
      });

      wsMonitor.on('error', (error) => {
        this.logger.error('Monitor error', { error: error.message });
      });
    } else {
      // Polling monitor events
      const pollMonitor = this.monitor as PollingMonitor;

      pollMonitor.on('tokenFound', async (tokenAccount, mint) => {
        await this.handlePollingTokenFound(tokenAccount, mint);
      });

      pollMonitor.on('error', (error) => {
        this.logger.error('Monitor error', { error: error.message });
      });
    }
  }

  /**
   * Handle detected transaction
   */
  private async handleTransaction(
    signature: string,
    logs: string[],
    slot: number
  ): Promise<void> {
    const startTime = Date.now();

    try {
      // Detect tokens
      const detectionStart = Date.now();
      const detections = await this.detector.detectFromLogs(signature, logs, slot);
      const detectionMs = Date.now() - detectionStart;

      if (detections.length === 0) {
        return;
      }

      this.stats.tokensDetected += detections.length;

      // Process each detection sequentially
      for (const detection of detections) {
        await this.processDetection(detection, detectionMs, startTime);
      }
    } catch (error) {
      this.logger.error('Error handling transaction', {
        signature,
        error: (error as Error).message,
      });
    }
  }

  /**
   * Handle token found from polling monitor
   */
  private async handlePollingTokenFound(tokenAccount: PublicKey, mint: PublicKey): Promise<void> {
    const startTime = Date.now();

    try {
      this.stats.tokensDetected++;

      this.logger.info('New token detected via polling!', {
        tokenAccount: tokenAccount.toBase58(),
        mint: mint.toBase58(),
      });

      // Get token account info to determine amount
      const accountInfo = await this.connection.getParsedAccountInfo(tokenAccount);

      if (!accountInfo.value || !('parsed' in accountInfo.value.data)) {
        throw new Error('Invalid token account data');
      }

      const parsed = accountInfo.value.data.parsed;
      const amount = BigInt(parsed.info.tokenAmount.amount);
      const programId = accountInfo.value.owner;

      // Create detection object
      const detection: TokenDetection = {
        mint,
        amount,
        programId,
        tokenAccount,
      };

      // Forward the token
      await this.processDetection(detection, Date.now() - startTime, startTime);
    } catch (error) {
      this.stats.tokensFailed++;
      this.logger.error('Error handling polling token detection', {
        tokenAccount: tokenAccount.toBase58(),
        mint: mint.toBase58(),
        error: (error as Error).message,
      });
    }
  }

  /**
   * Process a single token detection
   */
  private async processDetection(
    detection: TokenDetection,
    detectionMs: number,
    startTime: number
  ): Promise<void> {
    try {
      const buildStart = Date.now();
      const result = await this.forwarder.forwardToken(detection);
      const buildMs = Date.now() - buildStart;

      const metrics: PerformanceMetrics = {
        detectionMs,
        buildingMs: buildMs,
        submissionMs: result.durationMs - buildMs,
        totalMs: Date.now() - startTime,
      };

      if (result.success) {
        this.stats.tokensForwarded++;
        this.logger.info('✅ Token rescued successfully', {
          mint: detection.mint.toBase58(),
          amount: detection.amount.toString(),
          bundleId: result.bundleId,
          metrics,
        });
      } else {
        this.stats.tokensFailed++;
        this.logger.error('❌ Token rescue failed', {
          mint: detection.mint.toBase58(),
          amount: detection.amount.toString(),
          error: result.error,
          metrics,
        });
      }

      // Log performance warning if too slow
      if (metrics.totalMs > 2000) {
        this.logger.warn('Slow processing detected', { metrics });
      }
    } catch (error) {
      this.stats.tokensFailed++;
      this.logger.error('Fatal error processing detection', {
        mint: detection.mint.toBase58(),
        error: (error as Error).message,
      });
    }
  }

  /**
   * Start the bot
   */
  async start(): Promise<void> {
    if (this.isRunning) {
      this.logger.warn('Bot already running');
      return;
    }

    this.logger.info('🚀 Starting Solana Token Rescue Bot');

    try {
      // Check connection
      const version = await this.connection.getVersion();
      this.logger.info('Connected to Solana RPC', { version });

      // Check SOL balance
      const solBalance = await this.forwarder.getSolBalance();
      this.logger.info('Compromised wallet SOL balance', { balance: solBalance });

      // Start monitoring
      await this.monitor.start();

      this.isRunning = true;
      this.logger.info('✅ Bot is now active and monitoring for tokens');

      // Log stats periodically
      this.startStatsReporting();
    } catch (error) {
      this.logger.error('Failed to start bot', {
        error: (error as Error).message,
      });
      throw error;
    }
  }

  /**
   * Stop the bot
   */
  async stop(): Promise<void> {
    if (!this.isRunning) {
      return;
    }

    this.logger.info('Stopping bot...');

    this.isRunning = false;
    await this.monitor.stop();

    this.logger.info('Bot stopped', { finalStats: this.stats });
  }

  /**
   * Report stats periodically
   */
  private startStatsReporting(): void {
    setInterval(() => {
      if (!this.isRunning) {
        return;
      }

      const uptimeMs = Date.now() - this.stats.uptime;
      const uptimeHours = (uptimeMs / (1000 * 60 * 60)).toFixed(2);

      this.logger.info('Bot statistics', {
        uptime: `${uptimeHours} hours`,
        tokensDetected: this.stats.tokensDetected,
        tokensForwarded: this.stats.tokensForwarded,
        tokensFailed: this.stats.tokensFailed,
        successRate:
          this.stats.tokensDetected > 0
            ? `${((this.stats.tokensForwarded / this.stats.tokensDetected) * 100).toFixed(1)}%`
            : 'N/A',
      });
    }, 60000); // Every minute
  }

  /**
   * Set up graceful shutdown handlers
   */
  private setupShutdownHandlers(): void {
    const shutdown = async (signal: string) => {
      this.logger.info(`Received ${signal}, shutting down gracefully...`);
      await this.stop();
      process.exit(0);
    };

    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));

    process.on('uncaughtException', (error) => {
      this.logger.error('Uncaught exception', {
        error: error.message,
        stack: error.stack,
      });
      shutdown('uncaughtException');
    });

    process.on('unhandledRejection', (reason) => {
      this.logger.error('Unhandled rejection', {
        reason: String(reason),
      });
    });
  }
}

/**
 * Main execution
 */
async function main(): Promise<void> {
  try {
    const bot = new RescueBot();
    await bot.start();

    // Keep process alive
    await new Promise(() => {});
  } catch (error) {
    console.error('Fatal error:', error);
    process.exit(1);
  }
}

// Run if executed directly
if (require.main === module) {
  main();
}

export { RescueBot };
