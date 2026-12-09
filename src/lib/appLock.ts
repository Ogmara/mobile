/**
 * App Lock — PIN code and biometric authentication.
 *
 * PIN-derived key (PBKDF2-SHA256) encrypts the private key via AES-256-GCM
 * before storing in SecureStore.
 * Per spec 05-clients.md sections 5.6.1–5.6.3.
 *
 * Iteration count: 10,000 (v2). Pure-JS PBKDF2 in Hermes is ~100x slower
 * than native — 600k iterations took 83s on test device. 10k ≈ 1.4s.
 * Security is maintained by: SecureStore hardware backing, escalating
 * cooldowns (30s→600s) after 5 failures, and 6-digit PIN-only local entry.
 *
 * Uses @noble/hashes and @noble/ciphers (pure JS, React Native compatible)
 * instead of crypto.subtle which is NOT available in Hermes.
 */

import * as SecureStore from 'expo-secure-store';
import * as LocalAuthentication from 'expo-local-authentication';
import { pbkdf2 } from '@noble/hashes/pbkdf2.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { gcm } from '@noble/ciphers/aes.js';

const SALT_KEY = 'ogmara.app_lock.salt';
const PIN_VERIFY_KEY = 'ogmara.app_lock.pin_verify';
const LOCK_ENABLED_KEY = 'ogmara.app_lock.enabled';
const LOCK_TIMEOUT_KEY = 'ogmara.app_lock.timeout_seconds';
const FAILED_ATTEMPTS_KEY = 'ogmara.app_lock.failed_attempts';
const COOLDOWN_UNTIL_KEY = 'ogmara.app_lock.cooldown_until';
const BIOMETRIC_KEY = 'ogmara.app_lock.biometric_enabled';
const ITERATIONS_KEY = 'ogmara.app_lock.kdf_iterations';

/** Current target iterations for new PINs and migrations. */
const PBKDF2_ITERATIONS = 10_000;
/** Legacy iteration count from v1 (before mobile performance tuning). */
const PBKDF2_ITERATIONS_V1 = 600_000;

// --- Crypto helpers (pure JS, works in Hermes) ---

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < hex.length; i += 2) {
    bytes[i / 2] = parseInt(hex.substring(i, i + 2), 16);
  }
  return bytes;
}

/**
 * Derive a 32-byte AES key from a PIN using PBKDF2-SHA256.
 * Runs in a setTimeout to avoid blocking the UI thread.
 *
 * @param iterations — override for migration (reads stored count by default).
 */
export function deriveKeyFromPin(
  pin: string,
  salt: Uint8Array,
  iterations: number = PBKDF2_ITERATIONS,
): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    // Yield to UI thread before starting heavy computation
    setTimeout(() => {
      // pbkdf2 throws on invalid options (e.g. a corrupt stored iteration
      // count); without the reject the caller's await never settles and the
      // lock screen stays stuck in "checking".
      try {
        const encoder = new TextEncoder();
        const key = pbkdf2(sha256, encoder.encode(pin), salt, {
          c: iterations,
          dkLen: 32,
        });
        resolve(key);
      } catch (e) {
        reject(e);
      }
    }, 50);
  });
}

/** Bounds a stored iteration count must fall in; anything else is corrupt. */
const MIN_ITERATIONS = 1_000;
const MAX_ITERATIONS = 10_000_000;

/**
 * Read the stored iteration count (v1 PINs default to 600k). `null` = the
 * stored value is corrupt (not a whole number in bounds): the caller then
 * tries the known counts instead of failing every unlock (mobile 0.62.0, N4).
 */
async function getStoredIterations(): Promise<number | null> {
  const val = await SecureStore.getItemAsync(ITERATIONS_KEY).catch(() => null);
  if (!val) return PBKDF2_ITERATIONS_V1; // legacy PIN
  const n = Number(val);
  return Number.isInteger(n) && n >= MIN_ITERATIONS && n <= MAX_ITERATIONS ? n : null;
}

/**
 * The iteration counts to try, in order: the stored one, then the current
 * target — `migrateIterations` writes the new verify token BEFORE the new
 * count, so a migration cut off between the two writes leaves a token only
 * the current count opens. A corrupt count tries the current target, then the
 * legacy one.
 */
function iterationCandidates(stored: number | null): number[] {
  if (stored === null) return [PBKDF2_ITERATIONS, PBKDF2_ITERATIONS_V1];
  return stored === PBKDF2_ITERATIONS ? [stored] : [stored, PBKDF2_ITERATIONS];
}

/** Encrypt data with AES-256-GCM. Returns "ivHex:ciphertextHex". */
export function encryptWithKey(key: Uint8Array, plaintext: string): string {
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const encoder = new TextEncoder();
  const aes = gcm(key, iv);
  const ciphertext = aes.encrypt(encoder.encode(plaintext));
  return bytesToHex(iv) + ':' + bytesToHex(ciphertext);
}

/** Decrypt AES-256-GCM data. Input format: "ivHex:ciphertextHex". */
export function decryptWithKey(key: Uint8Array, encrypted: string): string {
  const parts = encrypted.split(':');
  if (parts.length !== 2) throw new Error('Invalid encrypted format');
  const iv = hexToBytes(parts[0]);
  const ciphertext = hexToBytes(parts[1]);
  const aes = gcm(key, iv);
  const plaintext = aes.decrypt(ciphertext);
  return new TextDecoder().decode(plaintext);
}

// --- PIN Management ---

/** Check if app lock (PIN) is enabled. */
/** Check if stored PIN needs iteration migration (for UI hint). */
export async function needsIterationMigration(): Promise<boolean> {
  const stored = await getStoredIterations();
  return stored !== PBKDF2_ITERATIONS;
}

/** Check if app lock (PIN) is enabled. */
export async function isLockEnabled(): Promise<boolean> {
  const val = await SecureStore.getItemAsync(LOCK_ENABLED_KEY).catch(() => null);
  return val === 'true';
}

/** Check if a PIN has been set up. */
export async function hasPinSetup(): Promise<boolean> {
  const verify = await SecureStore.getItemAsync(PIN_VERIFY_KEY).catch(() => null);
  return !!verify;
}

/**
 * Set up a new PIN. Stores a verification token, the salt, and iteration count.
 * Returns the derived key bytes for encrypting the private key.
 */
export async function setupPin(pin: string): Promise<Uint8Array> {
  if (!/^\d{6,}$/.test(pin)) throw new Error('PIN must be at least 6 digits');

  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const key = await deriveKeyFromPin(pin, salt, PBKDF2_ITERATIONS);

  // Encrypt a known token to verify PIN on unlock
  const verifyToken = encryptWithKey(key, 'ogmara-pin-ok');

  await SecureStore.setItemAsync(SALT_KEY, bytesToHex(salt));
  await SecureStore.setItemAsync(PIN_VERIFY_KEY, verifyToken);
  await SecureStore.setItemAsync(LOCK_ENABLED_KEY, 'true');
  await SecureStore.setItemAsync(FAILED_ATTEMPTS_KEY, '0');
  // Clear any lockout left over from failed attempts on the OLD PIN — otherwise
  // "Change PIN" mid-cooldown leaves a stale `cooldown_until` that bites the
  // user at the next unlock even though the PIN they'd enter is now valid.
  await SecureStore.deleteItemAsync(COOLDOWN_UNTIL_KEY).catch(() => {});
  await SecureStore.setItemAsync(ITERATIONS_KEY, PBKDF2_ITERATIONS.toString());

  return key;
}

/**
 * Verify the entered PIN. Returns the derived key on success,
 * null on a wrong PIN; rejects on derivation or secure-storage errors
 * (those never count as a failed attempt). The key can be used to decrypt the private key.
 *
 * If the PIN was created with legacy iterations (600k), verification
 * will be slow the first time. After success, the PIN is automatically
 * migrated to the current iteration count (10k) for fast future unlocks.
 */
export async function verifyPin(pin: string): Promise<Uint8Array | null> {
  const saltHex = await SecureStore.getItemAsync(SALT_KEY);
  const verifyToken = await SecureStore.getItemAsync(PIN_VERIFY_KEY);
  if (!saltHex || !verifyToken) return null;

  const salt = hexToBytes(saltHex);
  const storedIterations = await getStoredIterations();

  // Only the token decryption decides "wrong PIN" (one failed attempt per
  // call, however many counts were tried). A failure after a correct PIN (the
  // counter-reset write) must not be counted as a failed attempt — it
  // propagates to the caller instead. migrateIterations catches its own errors.
  let key: Uint8Array | null = null;
  let opened = 0;
  for (const c of iterationCandidates(storedIterations)) {
    const k = await deriveKeyFromPin(pin, salt, c);
    let correct = false;
    try {
      correct = decryptWithKey(k, verifyToken) === 'ogmara-pin-ok';
    } catch {
      // Decryption failed = not this count / wrong PIN
    }
    if (correct) {
      key = k;
      opened = c;
      break;
    }
  }

  if (!key) {
    await incrementFailedAttempts();
    return null;
  }

  await SecureStore.setItemAsync(FAILED_ATTEMPTS_KEY, '0');

  if (opened === PBKDF2_ITERATIONS) {
    // Opened with the current count: repair a corrupt or torn stored count.
    if (storedIterations !== PBKDF2_ITERATIONS) {
      await SecureStore.setItemAsync(ITERATIONS_KEY, PBKDF2_ITERATIONS.toString()).catch(() => {});
    }
  } else {
    // Auto-migrate from legacy iterations to current target
    await migrateIterations(pin, salt);
  }

  return key;
}

/**
 * Migrate PIN from old iteration count to current target: re-derive with the
 * new count and re-encrypt the verify token. The token is written BEFORE the
 * count, and `verifyPin` also tries the current count, so a migration cut off
 * between the two writes still unlocks (and repairs the count).
 *
 * The PIN gates the UI only: no wallet key is encrypted under it. (A vault
 * re-encrypt that used to live here re-encrypted a never-written legacy
 * PIN-at-rest slot under a key `verifyPin` did not return — removed in
 * 0.62.0, see vault.ts.)
 */
async function migrateIterations(pin: string, salt: Uint8Array): Promise<void> {
  try {
    // Derive new key with target iterations
    const newKey = await deriveKeyFromPin(pin, salt, PBKDF2_ITERATIONS);

    // Re-encrypt the verification token, then record the new count.
    const newVerifyToken = encryptWithKey(newKey, 'ogmara-pin-ok');
    await SecureStore.setItemAsync(PIN_VERIFY_KEY, newVerifyToken);
    await SecureStore.setItemAsync(ITERATIONS_KEY, PBKDF2_ITERATIONS.toString());
  } catch {
    // Migration failed — not critical, will retry on next unlock.
    // Old iterations still work, so no data loss.
  }
}

/**
 * Remove the PIN and disable app lock (requires the current PIN).
 *
 * Order matters. The gate flag is cleared FIRST, before any delete that could
 * throw (a locked iOS keychain, an Android Keystore fault after an OS update).
 * The PIN only gates the UI — it does not wrap the vault key — so a partial
 * wipe must fail OPEN: clearing `SALT_KEY` while `LOCK_ENABLED_KEY` stayed
 * `true` would strand the user at a lock screen whose `verifyPin` can never
 * succeed (no salt), with the wallet key physically present but unreachable.
 */
export async function removePin(currentPin: string): Promise<boolean> {
  const key = await verifyPin(currentPin);
  if (!key) return false;

  await SecureStore.setItemAsync(LOCK_ENABLED_KEY, 'false');
  await SecureStore.setItemAsync(BIOMETRIC_KEY, 'false').catch(() => {});
  // Best-effort from here — the gate is already down, so a failed delete just
  // leaves a harmless orphan that the next setupPin/setLockTimeout overwrites.
  for (const k of [
    SALT_KEY,
    PIN_VERIFY_KEY,
    ITERATIONS_KEY,
    FAILED_ATTEMPTS_KEY,
    COOLDOWN_UNTIL_KEY,
  ]) {
    await SecureStore.deleteItemAsync(k).catch(() => {});
  }
  return true;
}

// --- Failed Attempts & Cooldown ---

export async function getFailedAttempts(): Promise<number> {
  const val = await SecureStore.getItemAsync(FAILED_ATTEMPTS_KEY).catch(() => null);
  return val ? parseInt(val, 10) || 0 : 0;
}

async function incrementFailedAttempts(): Promise<void> {
  const current = await getFailedAttempts();
  const next = current + 1;
  await SecureStore.setItemAsync(FAILED_ATTEMPTS_KEY, next.toString());

  const cd = getCooldownSeconds(next);
  if (cd > 0) {
    const until = Date.now() + cd * 1000;
    await SecureStore.setItemAsync(COOLDOWN_UNTIL_KEY, until.toString());
  }
}

export function getCooldownSeconds(failedAttempts: number): number {
  if (failedAttempts < 5) return 0;
  const cooldowns = [30, 60, 120, 300, 600];
  const idx = Math.min(failedAttempts - 5, cooldowns.length - 1);
  return cooldowns[idx];
}

export async function getRemainingCooldown(): Promise<number> {
  const until = await SecureStore.getItemAsync(COOLDOWN_UNTIL_KEY).catch(() => null);
  if (!until) return 0;
  const remaining = Math.ceil((parseInt(until, 10) - Date.now()) / 1000);
  return Math.max(0, remaining);
}

// --- Biometric ---

export async function isBiometricAvailable(): Promise<boolean> {
  const compatible = await LocalAuthentication.hasHardwareAsync();
  if (!compatible) return false;
  return LocalAuthentication.isEnrolledAsync();
}

export type BiometricModality = 'fingerprint' | 'face' | 'iris';

/**
 * Biometric modalities this device's hardware reports, as stable tokens the UI
 * can localize.
 *
 * `supportedAuthenticationTypesAsync()` describes the HARDWARE, not what the
 * user has enrolled, and on many Android devices returns both fingerprint and
 * face. It is only good enough for an informational hint — the OS, not the app,
 * decides which modality the unlock prompt actually uses. That is why the UI
 * says "Biometric unlock" rather than naming one method.
 */
export async function getBiometricModalities(): Promise<BiometricModality[]> {
  const types = await LocalAuthentication.supportedAuthenticationTypesAsync();
  const out: BiometricModality[] = [];
  if (types.includes(LocalAuthentication.AuthenticationType.FINGERPRINT)) out.push('fingerprint');
  if (types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION)) out.push('face');
  if (types.includes(LocalAuthentication.AuthenticationType.IRIS)) out.push('iris');
  return out;
}

export async function isBiometricEnabled(): Promise<boolean> {
  const val = await SecureStore.getItemAsync(BIOMETRIC_KEY).catch(() => null);
  return val === 'true';
}

export async function setBiometricEnabled(enabled: boolean): Promise<void> {
  await SecureStore.setItemAsync(BIOMETRIC_KEY, enabled ? 'true' : 'false');
}

export async function authenticateBiometric(
  prompt: string,
  cancelLabel = 'Use PIN',
): Promise<boolean> {
  const result = await LocalAuthentication.authenticateAsync({
    promptMessage: prompt,
    cancelLabel,
    disableDeviceFallback: true,
  });
  return result.success;
}

// --- Auto-Lock ---

/** Auto-lock delay in seconds. `0` means "lock on every return from background". */
export async function getLockTimeout(): Promise<number> {
  const val = await SecureStore.getItemAsync(LOCK_TIMEOUT_KEY).catch(() => null);
  if (val == null) return 300;
  // `parseInt('0') || 300` would coerce a deliberate "Immediately" back to 5 min,
  // so test the parsed number explicitly rather than its truthiness.
  const n = parseInt(val, 10);
  return Number.isFinite(n) && n >= 0 ? n : 300;
}

export async function setLockTimeout(seconds: number): Promise<void> {
  await SecureStore.setItemAsync(LOCK_TIMEOUT_KEY, seconds.toString());
}
