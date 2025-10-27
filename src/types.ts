/**
 * Core type definitions for Solana Token Rescue Bot
 */

import { PublicKey, VersionedTransaction } from '@solana/web3.js';

/**
 * Token program types supported by the bot
 */
export enum TokenProgramType {
  TOKEN_PROGRAM = 'TOKEN_PROGRAM',
  TOKEN_2022_PROGRAM = 'TOKEN_2022_PROGRAM',
}

/**
 * Log levels for structured logging
 */
export enum LogLevel {
  DEBUG = 'debug',
  INFO = 'info',
  WARN = 'warn',
  ERROR = 'error',
}

/**
 * Detected token information from balance changes
 */
export interface TokenDetection {
  /** Token mint address */
  mint: PublicKey;
  /** Amount detected (raw amount without decimals) */
  amount: bigint;
  /** Token program type (Token or Token-2022) */
  programType: TokenProgramType;
  /** Transaction signature where token was detected */
  signature: string;
  /** Slot number */
  slot: number;
  /** Token account address */
  tokenAccount: PublicKey;
}

/**
 * Result of a token forwarding operation
 */
export interface ForwardResult {
  /** Whether the forward was successful */
  success: boolean;
  /** Transaction signature if successful */
  signature?: string;
  /** Jito bundle ID if using bundles */
  bundleId?: string;
  /** Error message if failed */
  error?: string;
  /** Number of retry attempts made */
  attempts: number;
  /** Time taken in milliseconds */
  durationMs: number;
}

/**
 * Configuration for the rescue bot
 */
export interface BotConfig {
  /** Compromised wallet public key to monitor */
  compromisedWallet: PublicKey;
  /** Compromised wallet keypair for signing */
  compromisedKeypair: Uint8Array;
  /** Safe destination wallet public key */
  safeWallet: PublicKey;
  /** Primary RPC URL */
  rpcUrl: string;
  /** Backup RPC URLs for failover */
  backupRpcUrls: string[];
  /** Priority fee in SOL */
  priorityFeeSol: number;
  /** Jito tip amount in SOL */
  jitoTipSol: number;
  /** Minimum SOL balance required for operations */
  minSolBalance: number;
  /** Maximum retry attempts */
  maxRetries: number;
  /** Log level */
  logLevel: LogLevel;
  /** Monitor mode: websocket or polling */
  monitorMode: 'websocket' | 'polling';
  /** Polling interval in milliseconds (for polling mode) */
  pollIntervalMs: number;
  /** Whether to use Jito bundles for transaction submission */
  useJito: boolean;
  /** Jito bundle timeout in seconds before falling back to regular RPC */
  jitoTimeoutSec: number;
}

/**
 * Jito bundle submission result
 */
export interface JitoBundleResult {
  /** Bundle UUID from Jito */
  bundleId: string;
  /** Which endpoint accepted the bundle */
  endpoint: string;
  /** Response time in milliseconds */
  responseTimeMs: number;
}

/**
 * Retry configuration options
 */
export interface RetryOptions {
  /** Maximum number of retry attempts */
  maxRetries: number;
  /** Initial delay in milliseconds */
  initialDelayMs: number;
  /** Maximum delay in milliseconds */
  maxDelayMs: number;
  /** Backoff multiplier */
  backoffMultiplier: number;
}

/**
 * Log entry structure
 */
export interface LogEntry {
  /** ISO timestamp */
  timestamp: string;
  /** Log level */
  level: LogLevel;
  /** Component/module name */
  component: string;
  /** Log message */
  message: string;
  /** Additional metadata */
  metadata?: Record<string, unknown>;
}

/**
 * WebSocket subscription status
 */
export interface SubscriptionStatus {
  /** Whether connected */
  connected: boolean;
  /** Current subscription ID */
  subscriptionId?: number;
  /** Last connection time */
  lastConnectedAt?: Date;
  /** Reconnection attempts */
  reconnectAttempts: number;
}

/**
 * Token account information
 */
export interface TokenAccountInfo {
  /** Token mint */
  mint: PublicKey;
  /** Owner */
  owner: PublicKey;
  /** Token amount */
  amount: bigint;
  /** Token program */
  programId: PublicKey;
}

/**
 * Transaction performance metrics
 */
export interface PerformanceMetrics {
  /** Detection time in ms */
  detectionMs: number;
  /** Transaction building time in ms */
  buildingMs: number;
  /** Submission time in ms */
  submissionMs: number;
  /** Total time in ms */
  totalMs: number;
}
