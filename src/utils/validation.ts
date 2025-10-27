/**
 * Input validation utilities
 */

import { PublicKey } from '@solana/web3.js';
import bs58 from 'bs58';

/**
 * Validate a Solana public key string
 * @param key Public key string to validate
 * @returns Valid PublicKey or throws error
 */
export function validatePublicKey(key: string, fieldName: string): PublicKey {
  try {
    return new PublicKey(key);
  } catch (error) {
    throw new Error(`Invalid ${fieldName}: ${key}. Must be a valid base58-encoded public key.`);
  }
}

/**
 * Validate and decode a base58-encoded private key
 * @param key Private key string to validate
 * @returns Decoded private key bytes
 */
export function validatePrivateKey(key: string, fieldName: string): Uint8Array {
  try {
    const decoded = bs58.decode(key);
    if (decoded.length !== 64) {
      throw new Error(`${fieldName} must be 64 bytes when decoded`);
    }
    return decoded;
  } catch (error) {
    throw new Error(`Invalid ${fieldName}: ${(error as Error).message}`);
  }
}

/**
 * Validate a URL string
 * @param url URL to validate
 * @param fieldName Field name for error messages
 * @returns Validated URL string
 */
export function validateUrl(url: string, fieldName: string): string {
  try {
    const parsed = new URL(url);
    if (!['http:', 'https:', 'ws:', 'wss:'].includes(parsed.protocol)) {
      throw new Error('Protocol must be http, https, ws, or wss');
    }
    return url;
  } catch (error) {
    throw new Error(`Invalid ${fieldName}: ${url}. ${(error as Error).message}`);
  }
}

/**
 * Validate a positive number
 * @param value Value to validate
 * @param fieldName Field name for error messages
 * @returns Validated number
 */
export function validatePositiveNumber(value: number, fieldName: string): number {
  if (typeof value !== 'number' || isNaN(value) || value <= 0) {
    throw new Error(`${fieldName} must be a positive number, got: ${value}`);
  }
  return value;
}

/**
 * Validate a non-negative number
 * @param value Value to validate
 * @param fieldName Field name for error messages
 * @returns Validated number
 */
export function validateNonNegativeNumber(value: number, fieldName: string): number {
  if (typeof value !== 'number' || isNaN(value) || value < 0) {
    throw new Error(`${fieldName} must be a non-negative number, got: ${value}`);
  }
  return value;
}

/**
 * Validate an integer
 * @param value Value to validate
 * @param fieldName Field name for error messages
 * @returns Validated integer
 */
export function validateInteger(value: number, fieldName: string): number {
  if (typeof value !== 'number' || isNaN(value) || !Number.isInteger(value)) {
    throw new Error(`${fieldName} must be an integer, got: ${value}`);
  }
  return value;
}

/**
 * Validate a string is not empty
 * @param value Value to validate
 * @param fieldName Field name for error messages
 * @returns Validated string
 */
export function validateNonEmptyString(value: string, fieldName: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(`${fieldName} must be a non-empty string`);
  }
  return value;
}

/**
 * Validate environment variable exists
 * @param name Environment variable name
 * @returns Environment variable value
 */
export function validateEnvVar(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

/**
 * Get optional environment variable with default
 * @param name Environment variable name
 * @param defaultValue Default value if not set
 * @returns Environment variable value or default
 */
export function getEnvVar(name: string, defaultValue: string): string {
  return process.env[name] || defaultValue;
}

/**
 * Parse and validate a number from environment variable
 * @param name Environment variable name
 * @param defaultValue Default value if not set
 * @returns Parsed number
 */
export function parseEnvNumber(name: string, defaultValue: number): number {
  const value = process.env[name];
  if (!value) {
    return defaultValue;
  }

  const parsed = parseFloat(value);
  if (isNaN(parsed)) {
    throw new Error(`Environment variable ${name} must be a valid number, got: ${value}`);
  }

  return parsed;
}

/**
 * Validate a transaction signature
 * @param signature Transaction signature to validate
 * @returns True if valid
 */
export function isValidSignature(signature: string): boolean {
  try {
    const decoded = bs58.decode(signature);
    return decoded.length === 64;
  } catch {
    return false;
  }
}
