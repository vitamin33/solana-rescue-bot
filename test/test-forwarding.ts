/**
 * Test suite for token forwarding functionality
 * Run with: npm test
 */

import { Connection, PublicKey, LAMPORTS_PER_SOL } from '@solana/web3.js';
import { config as loadEnv } from 'dotenv';
import { loadConfig } from '../src/config';
import { Logger } from '../src/utils/logger';
import { LogLevel } from '../src/types';
import { JitoSender } from '../src/jito';

// Load environment variables
loadEnv();

/**
 * Test configuration
 */
interface TestResult {
  name: string;
  passed: boolean;
  error?: string;
  duration?: number;
}

/**
 * Run all tests
 */
async function runTests(): Promise<void> {
  const results: TestResult[] = [];

  console.log('🧪 Starting Solana Token Rescue Bot Test Suite\n');

  // Test 1: Configuration loading
  results.push(await testConfigLoading());

  // Test 2: RPC connection
  results.push(await testRpcConnection());

  // Test 3: WebSocket connectivity
  results.push(await testWebSocketConnection());

  // Test 4: SOL balance check
  results.push(await testSolBalance());

  // Test 5: Jito endpoints
  results.push(await testJitoEndpoints());

  // Print results
  console.log('\n📊 Test Results:');
  console.log('═'.repeat(60));

  let passed = 0;
  let failed = 0;

  for (const result of results) {
    const icon = result.passed ? '✅' : '❌';
    const duration = result.duration ? ` (${result.duration}ms)` : '';
    console.log(`${icon} ${result.name}${duration}`);

    if (result.error) {
      console.log(`   Error: ${result.error}`);
    }

    if (result.passed) {
      passed++;
    } else {
      failed++;
    }
  }

  console.log('═'.repeat(60));
  console.log(`Total: ${results.length} | Passed: ${passed} | Failed: ${failed}\n`);

  if (failed > 0) {
    process.exit(1);
  }
}

/**
 * Test configuration loading
 */
async function testConfigLoading(): Promise<TestResult> {
  const startTime = Date.now();

  try {
    const config = loadConfig();

    // Validate config fields
    if (!config.compromisedWallet) {
      throw new Error('Missing compromised wallet');
    }

    if (!config.safeWallet) {
      throw new Error('Missing safe wallet');
    }

    if (!config.rpcUrl) {
      throw new Error('Missing RPC URL');
    }

    if (config.compromisedWallet.equals(config.safeWallet)) {
      throw new Error('Compromised and safe wallets must be different');
    }

    return {
      name: 'Configuration Loading',
      passed: true,
      duration: Date.now() - startTime,
    };
  } catch (error) {
    return {
      name: 'Configuration Loading',
      passed: false,
      error: (error as Error).message,
      duration: Date.now() - startTime,
    };
  }
}

/**
 * Test RPC connection
 */
async function testRpcConnection(): Promise<TestResult> {
  const startTime = Date.now();

  try {
    const config = loadConfig();
    const connection = new Connection(config.rpcUrl, 'confirmed');

    // Get version to test connection
    const version = await connection.getVersion();

    if (!version) {
      throw new Error('Failed to get RPC version');
    }

    // Get recent blockhash to test functionality
    const { blockhash } = await connection.getLatestBlockhash();

    if (!blockhash) {
      throw new Error('Failed to get latest blockhash');
    }

    return {
      name: 'RPC Connection',
      passed: true,
      duration: Date.now() - startTime,
    };
  } catch (error) {
    return {
      name: 'RPC Connection',
      passed: false,
      error: (error as Error).message,
      duration: Date.now() - startTime,
    };
  }
}

/**
 * Test WebSocket connection
 */
async function testWebSocketConnection(): Promise<TestResult> {
  const startTime = Date.now();

  try {
    const config = loadConfig();
    const wsUrl = config.rpcUrl.replace('https://', 'wss://').replace('http://', 'ws://');

    const connection = new Connection(config.rpcUrl, {
      commitment: 'confirmed',
      wsEndpoint: wsUrl,
    });

    // Test WebSocket by subscribing to slot changes
    return new Promise((resolve) => {
      const timeout = setTimeout(() => {
        resolve({
          name: 'WebSocket Connection',
          passed: false,
          error: 'Timeout waiting for WebSocket response',
          duration: Date.now() - startTime,
        });
      }, 10000);

      connection.onSlotChange(() => {
        clearTimeout(timeout);
        // WebSocket cleanup happens automatically

        resolve({
          name: 'WebSocket Connection',
          passed: true,
          duration: Date.now() - startTime,
        });
      });
    });
  } catch (error) {
    return {
      name: 'WebSocket Connection',
      passed: false,
      error: (error as Error).message,
      duration: Date.now() - startTime,
    };
  }
}

/**
 * Test SOL balance
 */
async function testSolBalance(): Promise<TestResult> {
  const startTime = Date.now();

  try {
    const config = loadConfig();
    const connection = new Connection(config.rpcUrl, 'confirmed');

    const balance = await connection.getBalance(config.compromisedWallet);
    const balanceSol = balance / LAMPORTS_PER_SOL;

    if (balanceSol < config.minSolBalance) {
      return {
        name: 'SOL Balance Check',
        passed: false,
        error: `Insufficient balance: ${balanceSol} SOL (min: ${config.minSolBalance} SOL)`,
        duration: Date.now() - startTime,
      };
    }

    return {
      name: `SOL Balance Check (${balanceSol.toFixed(4)} SOL)`,
      passed: true,
      duration: Date.now() - startTime,
    };
  } catch (error) {
    return {
      name: 'SOL Balance Check',
      passed: false,
      error: (error as Error).message,
      duration: Date.now() - startTime,
    };
  }
}

/**
 * Test Jito endpoints connectivity
 */
async function testJitoEndpoints(): Promise<TestResult> {
  const startTime = Date.now();

  try {
    const logger = new Logger('test', LogLevel.ERROR); // Suppress logs
    const jitoSender = new JitoSender(logger);

    // Try to get tip accounts
    const tipAccounts = await jitoSender.getTipAccounts();

    if (!tipAccounts || tipAccounts.length === 0) {
      throw new Error('No tip accounts received from Jito');
    }

    // Validate tip accounts are valid public keys
    for (const account of tipAccounts) {
      new PublicKey(account); // Will throw if invalid
    }

    return {
      name: `Jito Endpoints (${tipAccounts.length} tip accounts)`,
      passed: true,
      duration: Date.now() - startTime,
    };
  } catch (error) {
    return {
      name: 'Jito Endpoints',
      passed: false,
      error: (error as Error).message,
      duration: Date.now() - startTime,
    };
  }
}

/**
 * Main execution
 */
runTests().catch((error) => {
  console.error('Fatal error running tests:', error);
  process.exit(1);
});
