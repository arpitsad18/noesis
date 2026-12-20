/**
 * Deterministic SHA-256 cryptographic commitment scheme.
 * Runs identically in modern browsers and Node 22 via globalThis.crypto.subtle.
 * Zero external dependencies.
 */

const TEXT_ENCODER = new TextEncoder();

/**
 * Recursively canonicalizes a value so object keys are sorted lexicographically.
 * Produces deterministic serialization regardless of caller key insertion order.
 *
 * @param {unknown} value
 * @returns {unknown}
 */
function canonicalizeValue(value) {
  if (value === null || typeof value !== 'object') {
    if (typeof value === 'number' && !Number.isFinite(value)) {
      return null;
    }
    return value;
  }

  if (Array.isArray(value)) {
    return value.map((item) => (item === undefined ? null : canonicalizeValue(item)));
  }

  if (typeof value.toJSON === 'function') {
    return canonicalizeValue(value.toJSON());
  }

  const sorted = {};
  const keys = Object.keys(value).sort();
  for (const key of keys) {
    const entry = value[key];
    if (entry !== undefined && typeof entry !== 'function' && typeof entry !== 'symbol') {
      sorted[key] = canonicalizeValue(entry);
    }
  }
  return sorted;
}

/**
 * Serializes any JSON-compatible value with deterministic sorted object keys.
 *
 * @param {unknown} value
 * @returns {string}
 */
export function canonicalStringify(value) {
  return JSON.stringify(canonicalizeValue(value));
}

/**
 * Converts a byte array into a lowercase hexadecimal string.
 *
 * @param {Uint8Array} bytes
 * @returns {string}
 */
function bytesToHex(bytes) {
  let hex = '';
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

/**
 * Constant-time equality comparison for ASCII hex digests.
 *
 * @param {string} a
 * @param {string} b
 * @returns {boolean}
 */
function constantTimeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Computes a SHA-256 hex digest using Web Crypto.
 *
 * @param {string} message
 * @returns {Promise<string>}
 */
async function sha256Hex(message) {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('Web Crypto subtle.digest is unavailable in this runtime.');
  }
  const digest = await subtle.digest('SHA-256', TEXT_ENCODER.encode(message));
  return bytesToHex(new Uint8Array(digest));
}

/**
 * Generates a cryptographically strong random salt encoded as lowercase hex.
 *
 * @param {number} [bytes=16]
 * @returns {string}
 */
export function randomSalt(bytes = 16) {
  const cryptoObj = globalThis.crypto;
  if (!cryptoObj?.getRandomValues) {
    throw new Error('Web Crypto getRandomValues is unavailable in this runtime.');
  }
  const size = Math.max(1, Math.floor(Number(bytes) || 16));
  const buffer = new Uint8Array(size);
  cryptoObj.getRandomValues(buffer);
  return bytesToHex(buffer);
}

/**
 * Creates a deterministic SHA-256 commitment binding a payload object and salt.
 *
 * @param {object} payloadObj
 * @param {string} [customSalt]
 * @returns {Promise<{ hash: string, salt: string, payload: object, serialized: string, algorithm: 'SHA-256' }>}
 */
export async function createCommitment(payloadObj, customSalt) {
  const salt = customSalt !== undefined && customSalt !== null ? String(customSalt) : randomSalt(16);
  const canonicalPayload = canonicalizeValue(payloadObj ?? {});
  const serialized = canonicalStringify({ salt, payload: canonicalPayload });
  const hash = await sha256Hex(serialized);
  const payloadCopy = JSON.parse(canonicalStringify(canonicalPayload));

  return {
    hash,
    salt,
    payload: payloadCopy,
    serialized,
    algorithm: 'SHA-256',
  };
}

/**
 * Verifies that a payload object and salt hash to the expected SHA-256 digest.
 *
 * @param {string} hash
 * @param {object} payloadObj
 * @param {string} salt
 * @returns {Promise<boolean>}
 */
export async function verifyCommitment(hash, payloadObj, salt) {
  if (typeof hash !== 'string' || typeof salt !== 'string' || hash.length === 0) {
    return false;
  }
  const normalizedHash = hash.trim().toLowerCase();
  const canonicalPayload = canonicalizeValue(payloadObj ?? {});
  const serialized = canonicalStringify({ salt, payload: canonicalPayload });
  const expected = await sha256Hex(serialized);
  return constantTimeEqual(normalizedHash, expected);
}
