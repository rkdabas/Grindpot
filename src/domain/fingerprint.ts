// Duplicate-photo detection. The browser computes a 256-bit "difference hash" of each proof
// (a 17x16 grayscale thumbnail, one bit per horizontal brightness step). Re-posting the same
// picture, even re-compressed or slightly resized, gives a hash within a few bits of the original.

export const FINGERPRINT_HEX_LENGTH = 64; // 256 bits
/** Up to this many differing bits (about 5%) counts as the same picture. */
export const DUPLICATE_MAX_DISTANCE = 12;

export const isFingerprint = (s: unknown): s is string => typeof s === "string" && /^[0-9a-f]{64}$/.test(s);

export function hammingDistance(a: string, b: string): number {
  let d = 0;
  for (let i = 0; i < a.length; i += 8) {
    let x = (parseInt(a.slice(i, i + 8), 16) ^ parseInt(b.slice(i, i + 8), 16)) >>> 0;
    while (x) {
      x &= x - 1;
      d++;
    }
  }
  return d;
}

/** Turns a 17x16 grayscale grid (row-major, 272 values) into the hex fingerprint. */
export function differenceHash(gray: ArrayLike<number>): string {
  let hex = "";
  let nibble = 0;
  let bits = 0;
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      nibble = (nibble << 1) | (gray[y * 17 + x] > gray[y * 17 + x + 1] ? 1 : 0);
      if (++bits === 4) {
        hex += nibble.toString(16);
        nibble = 0;
        bits = 0;
      }
    }
  }
  return hex;
}

export function findDuplicate<T extends { proof_hash: string | null }>(hash: string, previous: T[]): T | undefined {
  return previous.find((p) => p.proof_hash && hammingDistance(hash, p.proof_hash) <= DUPLICATE_MAX_DISTANCE);
}
