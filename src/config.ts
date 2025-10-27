/**
 * Configuration loader and validator
 * Loads environment variables and validates bot configuration
 */

import { BotConfig, LogLevel } from './types';
import {
  validatePublicKey,
  validatePrivateKey,
  validateUrl,
  validatePositiveNumber,
  validateNonNegativeNumber,
  validateEnvVar,
  getEnvVar,
  parseEnvNumber,
} from './utils/validation';

/**
 * Load and validate bot configuration from environment variables
 * @returns Validated BotConfig
 */
export function loadConfig(): BotConfig {
  // Required variables
  const compromisedWalletStr = validateEnvVar('COMPROMISED_WALLET');
  const compromisedPrivateKeyStr = validateEnvVar('COMPROMISED_PRIVATE_KEY');
  const safeWalletStr = validateEnvVar('SAFE_WALLET');
  const rpcUrl = validateUrl(validateEnvVar('RPC_URL'), 'RPC_URL');

  // Parse and validate public keys
  const compromisedWallet = validatePublicKey(compromisedWalletStr, 'COMPROMISED_WALLET');
  const safeWallet = validatePublicKey(safeWalletStr, 'SAFE_WALLET');

  // Ensure wallets are different
  if (compromisedWallet.equals(safeWallet)) {
    throw new Error('COMPROMISED_WALLET and SAFE_WALLET must be different addresses');
  }

  // Parse and validate private key
  const compromisedKeypair = validatePrivateKey(
    compromisedPrivateKeyStr,
    'COMPROMISED_PRIVATE_KEY'
  );

  // Optional variables with defaults
  const priorityFeeSol = validatePositiveNumber(
    parseEnvNumber('PRIORITY_FEE_SOL', 0.02),
    'PRIORITY_FEE_SOL'
  );

  const jitoTipSol = validatePositiveNumber(
    parseEnvNumber('JITO_TIP_SOL', 0.01),
    'JITO_TIP_SOL'
  );

  const minSolBalance = validatePositiveNumber(
    parseEnvNumber('MIN_SOL_BALANCE', 0.03),
    'MIN_SOL_BALANCE'
  );

  const maxRetries = validateNonNegativeNumber(
    parseEnvNumber('MAX_RETRIES', 3),
    'MAX_RETRIES'
  );

  // Parse backup RPC URLs (comma-separated)
  const backupRpcUrlsStr = getEnvVar('BACKUP_RPC_URLS', '');
  const backupRpcUrls = backupRpcUrlsStr
    .split(',')
    .map((url) => url.trim())
    .filter((url) => url.length > 0)
    .map((url) => validateUrl(url, 'BACKUP_RPC_URLS'));

  // Parse log level
  const logLevelStr = getEnvVar('LOG_LEVEL', 'info').toLowerCase();
  const logLevel = parseLogLevel(logLevelStr);

  // Parse monitor mode
  const monitorModeStr = getEnvVar('MONITOR_MODE', 'polling').toLowerCase();
  const monitorMode = parseMonitorMode(monitorModeStr);

  // Parse polling interval (only used in polling mode)
  const pollIntervalMs = validatePositiveNumber(
    parseEnvNumber('POLL_INTERVAL_MS', 5000),
    'POLL_INTERVAL_MS'
  );

  // Parse Jito settings
  const useJito = getEnvVar('USE_JITO', 'true').toLowerCase() === 'true';
  const jitoTimeoutSec = validatePositiveNumber(
    parseEnvNumber('JITO_TIMEOUT_SEC', 10),
    'JITO_TIMEOUT_SEC'
  );

  // Validate minimum SOL balance covers fees
  const totalFees = priorityFeeSol + jitoTipSol;
  if (minSolBalance < totalFees) {
    throw new Error(
      `MIN_SOL_BALANCE (${minSolBalance}) must be >= priority fee + Jito tip (${totalFees})`
    );
  }

  return {
    compromisedWallet,
    compromisedKeypair,
    safeWallet,
    rpcUrl,
    backupRpcUrls,
    priorityFeeSol,
    jitoTipSol,
    minSolBalance,
    maxRetries,
    logLevel,
    monitorMode,
    pollIntervalMs,
    useJito,
    jitoTimeoutSec,
  };
}

/**
 * Parse log level string to enum
 */
function parseLogLevel(level: string): LogLevel {
  switch (level) {
    case 'debug':
      return LogLevel.DEBUG;
    case 'info':
      return LogLevel.INFO;
    case 'warn':
      return LogLevel.WARN;
    case 'error':
      return LogLevel.ERROR;
    default:
      throw new Error(
        `Invalid LOG_LEVEL: ${level}. Must be one of: debug, info, warn, error`
      );
  }
}

/**
 * Parse monitor mode string
 */
function parseMonitorMode(mode: string): 'websocket' | 'polling' {
  switch (mode) {
    case 'websocket':
    case 'ws':
      return 'websocket';
    case 'polling':
    case 'poll':
      return 'polling';
    default:
      throw new Error(
        `Invalid MONITOR_MODE: ${mode}. Must be one of: websocket, polling`
      );
  }
}

/**
 * Get configuration summary for logging (with sensitive data redacted)
 */
export function getConfigSummary(config: BotConfig): Record<string, unknown> {
  return {
    compromisedWallet: config.compromisedWallet.toBase58(),
    safeWallet: config.safeWallet.toBase58(),
    rpcUrl: config.rpcUrl,
    backupRpcCount: config.backupRpcUrls.length,
    priorityFeeSol: config.priorityFeeSol,
    jitoTipSol: config.jitoTipSol,
    minSolBalance: config.minSolBalance,
    maxRetries: config.maxRetries,
    logLevel: config.logLevel,
    monitorMode: config.monitorMode,
    pollIntervalMs: config.pollIntervalMs,
    useJito: config.useJito,
    jitoTimeoutSec: config.jitoTimeoutSec,
  };
}
