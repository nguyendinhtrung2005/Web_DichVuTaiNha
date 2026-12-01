import { randomBytes, timingSafeEqual } from 'node:crypto';
import { HttpError } from './http.js';
import { derivePasswordKey, parsePasswordHash, ScryptCapacityError } from './password-scrypt.js';
let dummyHashPromise;
async function deriveKey(password, salt, profile = 'LEGACY') {
  try { return await derivePasswordKey(password, salt, profile); }
  catch (error) {
    if (error instanceof ScryptCapacityError) throw new HttpError(429, error.code, error.message);
    throw error;
  }
}
export function validatePassword(value, minimum = 8) {
  if (typeof value !== 'string' || value.length < minimum || value.length > 128 || Buffer.byteLength(value) > 256 || value.includes('\0')) {
    throw new HttpError(400, 'INVALID_INPUT', 'Mật khẩu phải từ ' + minimum + ' đến 128 ký tự.', { password: 'Mật khẩu không hợp lệ.' });
  }
  return value;
}
export async function hashPassword(password) {
  const salt = randomBytes(16), key = await deriveKey(password, salt);
  try { return 'scrypt$32768$8$1$' + salt.toString('base64url') + '$' + key.toString('base64url'); }
  finally { key.fill(0); }
}
async function dummyHash() {
  if (!dummyHashPromise) dummyHashPromise = hashPassword(randomBytes(32).toString('base64url')).catch(error => { dummyHashPromise = undefined; throw error; });
  return dummyHashPromise;
}
export async function verifyPassword(password, encoded) {
  if (typeof password !== 'string' || Buffer.byteLength(password, 'utf8') > 512) return false;
  const parsed = parsePasswordHash(encoded), work = parsed ?? parsePasswordHash(await dummyHash());
  const actual = await deriveKey(password, work.salt, work.profile);
  try { const equal = timingSafeEqual(actual, work.expected); return parsed !== null && equal; }
  finally { actual.fill(0); }
}
