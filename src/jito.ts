/**
 * Jito MEV bundle sender
 * Submits transactions via Jito bundles for atomic execution
 */

import { VersionedTransaction } from '@solana/web3.js';
import bs58 from 'bs58';
import { JitoBundleResult } from './types';
import { Logger } from './utils/logger';

/**
 * Jito block engine endpoints
 */
const JITO_ENDPOINTS = [
  'https://mainnet.block-engine.jito.wtf/api/v1/bundles',
  'https://amsterdam.mainnet.block-engine.jito.wtf/api/v1/bundles',
  'https://frankfurt.mainnet.block-engine.jito.wtf/api/v1/bundles',
  'https://ny.mainnet.block-engine.jito.wtf/api/v1/bundles',
  'https://tokyo.mainnet.block-engine.jito.wtf/api/v1/bundles',
];

/**
 * Jito bundle sender class
 */
export class JitoSender {
  private logger: Logger;
  private endpoints: string[];

  constructor(logger: Logger, customEndpoints?: string[]) {
    this.logger = logger.child('jito');
    this.endpoints = customEndpoints || JITO_ENDPOINTS;
  }

  /**
   * Send bundle to Jito block engines
   * @param transaction Signed transaction to send
   * @returns Bundle result from first successful submission
   */
  async sendBundle(transaction: VersionedTransaction): Promise<JitoBundleResult> {
    const serialized = transaction.serialize();
    const encoded = bs58.encode(serialized);

    this.logger.info('Submitting bundle to Jito endpoints', {
      endpointCount: this.endpoints.length,
      txSize: serialized.length,
    });

    // Submit to all endpoints in parallel
    const promises = this.endpoints.map((endpoint) =>
      this.submitToEndpoint(endpoint, encoded)
    );

    const results = await Promise.allSettled(promises);

    // Find first successful result
    for (let i = 0; i < results.length; i++) {
      const result = results[i];
      if (result.status === 'fulfilled') {
        this.logger.info('Bundle accepted by Jito', {
          endpoint: this.endpoints[i],
          bundleId: result.value.bundleId,
          responseTimeMs: result.value.responseTimeMs,
        });
        return result.value;
      }
    }

    // All failed - log all errors
    const errors = results
      .map((r, i) => {
        if (r.status === 'rejected') {
          return `${this.endpoints[i]}: ${r.reason}`;
        }
        return null;
      })
      .filter((e): e is string => e !== null);

    this.logger.error('All Jito endpoints failed', { errors });

    throw new Error(`All Jito endpoints failed: ${errors.join('; ')}`);
  }

  /**
   * Submit bundle to a single endpoint
   */
  private async submitToEndpoint(
    endpoint: string,
    encodedTx: string
  ): Promise<JitoBundleResult> {
    const startTime = Date.now();

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'sendBundle',
          params: [[encodedTx]],
        }),
      });

      const responseTimeMs = Date.now() - startTime;

      if (!response.ok) {
        const text = await response.text();
        throw new Error(`HTTP ${response.status}: ${text}`);
      }

      const data = await response.json();

      if (data.error) {
        throw new Error(
          `Jito error: ${data.error.message || JSON.stringify(data.error)}`
        );
      }

      if (!data.result) {
        throw new Error('No result in Jito response');
      }

      return {
        bundleId: data.result,
        endpoint,
        responseTimeMs,
      };
    } catch (error) {
      this.logger.debug('Jito endpoint failed', {
        endpoint,
        error: (error as Error).message,
      });
      throw error;
    }
  }

  /**
   * Get bundle status from Jito
   * @param bundleId Bundle UUID to check
   * @returns Bundle status response
   */
  async getBundleStatus(bundleId: string): Promise<unknown> {
    const endpoint = this.endpoints[0].replace('/bundles', '/bundle_statuses');

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'getBundleStatuses',
          params: [[bundleId]],
        }),
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const data = await response.json();

      if (data.error) {
        throw new Error(data.error.message || JSON.stringify(data.error));
      }

      return data.result;
    } catch (error) {
      this.logger.error('Failed to get bundle status', {
        bundleId,
        error: (error as Error).message,
      });
      throw error;
    }
  }

  /**
   * Get list of Jito tip accounts
   * @returns Array of tip account public keys
   */
  async getTipAccounts(): Promise<string[]> {
    const endpoint = this.endpoints[0].replace('/bundles', '/tip_accounts');

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'getTipAccounts',
          params: [],
        }),
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const data = await response.json();

      if (data.error) {
        throw new Error(data.error.message || JSON.stringify(data.error));
      }

      return data.result || [];
    } catch (error) {
      this.logger.error('Failed to get tip accounts', {
        error: (error as Error).message,
      });
      // Return fallback tip accounts
      return [
        'Cw8CFyM9FkoMi7K7Crf6HNQqf4uEMzpKw6QNghXLvLkY',
        'DttWaMuVvTiduZRnguLF7jNxTgiMBZ1hyAumKUiL2KRL',
        '96gYZGLnJYVFmbjzopPSU6QiEV5fGqZNyN9nmNhvrZU5',
        '3AVi9Tg9Uo68tJfuvoKvqKNWKkC5wPdSSdeBnizKZ6jT',
        'HFqU5x63VTqvQss8hp11i4wVV8bD44PvwucfZ2bU7gRe',
        'ADaUMid9yfUytqMBgopwjb2DTLSokTSzL1zt6iGPaS49',
        'ADuUkR4vqLUMWXxW9gh6D6L8pMSawimctcNZ5pGwDcEt',
        'DfXygSm4jCyNCybVYYK6DwvWqjKee8pbDmJGcLWNDXjh',
      ];
    }
  }
}
