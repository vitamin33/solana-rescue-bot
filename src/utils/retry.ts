/**
 * Retry logic with exponential backoff
 */

import { RetryOptions } from '../types';
import { Logger } from './logger';

/**
 * Default retry options
 */
export const DEFAULT_RETRY_OPTIONS: RetryOptions = {
  maxRetries: 3,
  initialDelayMs: 100,
  maxDelayMs: 5000,
  backoffMultiplier: 2,
};

/**
 * Sleep for specified milliseconds
 */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Calculate delay with exponential backoff
 */
function calculateDelay(attempt: number, options: RetryOptions): number {
  const delay = options.initialDelayMs * Math.pow(options.backoffMultiplier, attempt);
  return Math.min(delay, options.maxDelayMs);
}

/**
 * Retry a function with exponential backoff
 * @param fn Function to retry
 * @param options Retry configuration
 * @param logger Optional logger for retry attempts
 * @param context Context string for logging
 * @returns Result of the function
 */
export async function withRetry<T>(
  fn: () => Promise<T>,
  options: RetryOptions = DEFAULT_RETRY_OPTIONS,
  logger?: Logger,
  context?: string
): Promise<T> {
  let lastError: Error | undefined;

  for (let attempt = 0; attempt <= options.maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error as Error;

      // Don't retry on last attempt
      if (attempt === options.maxRetries) {
        break;
      }

      const delay = calculateDelay(attempt, options);

      if (logger && context) {
        logger.warn(`${context} failed, retrying`, {
          attempt: attempt + 1,
          maxRetries: options.maxRetries,
          delayMs: delay,
          error: lastError.message,
        });
      }

      await sleep(delay);
    }
  }

  // All retries exhausted
  throw lastError || new Error('Retry failed with unknown error');
}

/**
 * Retry a function until it succeeds or timeout is reached
 * @param fn Function to retry
 * @param timeoutMs Maximum time to retry in milliseconds
 * @param intervalMs Interval between retries
 * @param logger Optional logger
 * @param context Context string for logging
 * @returns Result of the function or undefined if timeout
 */
export async function retryUntilTimeout<T>(
  fn: () => Promise<T>,
  timeoutMs: number,
  intervalMs: number,
  logger?: Logger,
  context?: string
): Promise<T | undefined> {
  const startTime = Date.now();
  let attempt = 0;

  while (Date.now() - startTime < timeoutMs) {
    try {
      return await fn();
    } catch (error) {
      attempt++;

      if (logger && context) {
        logger.debug(`${context} attempt ${attempt} failed`, {
          error: (error as Error).message,
          elapsedMs: Date.now() - startTime,
        });
      }

      await sleep(intervalMs);
    }
  }

  if (logger && context) {
    logger.warn(`${context} timed out after ${timeoutMs}ms`);
  }

  return undefined;
}

/**
 * Execute multiple promises in parallel with retry logic
 * @param fns Array of functions to execute
 * @param options Retry options
 * @returns Array of settled results
 */
export async function retryAllSettled<T>(
  fns: Array<() => Promise<T>>,
  options: RetryOptions = DEFAULT_RETRY_OPTIONS
): Promise<PromiseSettledResult<T>[]> {
  const promises = fns.map((fn) => withRetry(fn, options));
  return Promise.allSettled(promises);
}
