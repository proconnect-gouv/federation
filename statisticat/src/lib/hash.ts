import { blake2b } from "@noble/hashes/blake2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";

/**
 * Keyed BLAKE2b with a 16-byte digest, hex encoded.
 *
 * Byte-for-byte equivalent of Python's
 * `hashlib.blake2b(value.encode(), key=salt.encode(), digest_size=16).hexdigest()`,
 * which produced the historical stats files: changing it would break the
 * continuity of the anonymized identifiers.
 */
export function hashWithSalt(value: string, salt: string): string {
  return bytesToHex(
    blake2b(utf8ToBytes(value), { key: utf8ToBytes(salt), dkLen: 16 }),
  );
}
