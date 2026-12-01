const INVITE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

/**
 * Generates a high-entropy 16-character cryptographic invite code (XXXX-XXXX-XXXX-XXXX)
 * using Web Crypto CSPRNG (~80 bits of entropy, excluding ambiguous 0/O/1/I).
 */
export function generateSecureInviteCode(): string {
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const chars = Array.from(bytes, (b) => INVITE_ALPHABET[b % INVITE_ALPHABET.length]);
  return `${chars.slice(0, 4).join('')}-${chars.slice(4, 8).join('')}-${chars.slice(8, 12).join('')}-${chars.slice(12, 16).join('')}`;
}

export function normalizeInviteCodeInput(raw: string): string {
  return (raw || '').trim();
}

const INVITE_WINDOW_MS = 5 * 60 * 1000; // 5 minutes
const MAX_INVITE_ATTEMPTS = 8;
const MAX_TRACKED_KEYS = 400;
const inviteAttemptBuckets = new Map<string, number[]>();

export function resetInviteRateLimiterForTests(): void {
  inviteAttemptBuckets.clear();
}

export function checkInviteJoinRateLimit(
  keyInput: string,
  nowMs: number = Date.now()
): { allowed: boolean; retryAfterSec: number } {
  const key = (keyInput || 'unknown').trim().slice(0, 96);
  if (!inviteAttemptBuckets.has(key) && inviteAttemptBuckets.size >= MAX_TRACKED_KEYS) {
    const oldest = inviteAttemptBuckets.keys().next().value;
    if (oldest !== undefined) inviteAttemptBuckets.delete(oldest);
  }
  const cutoff = nowMs - INVITE_WINDOW_MS;
  const active = (inviteAttemptBuckets.get(key) || []).filter((t) => t > cutoff);
  if (active.length >= MAX_INVITE_ATTEMPTS) {
    const retryMs = Math.max(1000, active[0] + INVITE_WINDOW_MS - nowMs);
    inviteAttemptBuckets.set(key, active);
    return { allowed: false, retryAfterSec: Math.ceil(retryMs / 1000) };
  }
  active.push(nowMs);
  inviteAttemptBuckets.set(key, active);
  return { allowed: true, retryAfterSec: 0 };
}
