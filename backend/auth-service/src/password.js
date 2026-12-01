import { randomBytes, timingSafeEqual } from 'node:crypto';
import { derivePasswordKey, parsePasswordHash, ScryptCapacityError } from '../../shared/password-scrypt.js';
const PREFIX = '$scrypt$v=1$N=131072,r=8,p=1$';
let dummyHashPromise;

function hasPasswordLength(password, minimum) {
  if (typeof password !== 'string' || Buffer.byteLength(password, 'utf8') > 512) return false;
  const count = Array.from(password).length;
  return count >= minimum && count <= 128;
}

export function passwordIsAcceptable(password) {
  return hasPasswordLength(password, 16);
}

function parseHash(storedHash) { return parsePasswordHash(storedHash); }

export function isSupportedPasswordHash(storedHash) {
  return parseHash(storedHash) !== null;
}

export async function hashPassword(password) {
  if (!passwordIsAcceptable(password)) throw new Error('PASSWORD_POLICY_NOT_MET');
  const salt = randomBytes(16);
  const derived = await derivePasswordKey(password, salt, 'STAFF');
  try {
    return `${PREFIX}${salt.toString('base64url')}$${derived.toString('base64url')}`;
  } finally {
    derived.fill(0);
  }
}

export async function getDummyHash() {
  if (!dummyHashPromise) {
    dummyHashPromise = hashPassword(randomBytes(32).toString('base64url')).catch(error => {
      dummyHashPromise = undefined;
      if (error instanceof ScryptCapacityError) throw error;
      throw new Error('PASSWORD_HASH_UNAVAILABLE');
    });
  }
  return dummyHashPromise;
}

export async function verifyPassword(password, storedHash) {
  if (!hasPasswordLength(password, 1)) return false;
  const parsed = parseHash(storedHash);
  // Unsupported/seed hashes take the same expensive path as an unknown account.
  const { salt, expected, profile } = parsed ?? parseHash(await getDummyHash());
  const actual = await derivePasswordKey(password, salt, profile);
  try {
    return timingSafeEqual(actual, expected) && parsed !== null;
  } finally {
    actual.fill(0);
  }
}
