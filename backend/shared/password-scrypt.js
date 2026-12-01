import { scrypt as derive } from 'node:crypto';
import { promisify } from 'node:util';
const scrypt = promisify(derive);
const profiles = Object.freeze({
  LEGACY: Object.freeze({ N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }),
  STAFF: Object.freeze({ N: 131072, r: 8, p: 1, maxmem: 192 * 1024 * 1024 }),
});
const formats = [
  ['LEGACY', /^scrypt\$32768\$8\$1\$([A-Za-z0-9_-]{22})\$([A-Za-z0-9_-]{43})$/],
  ['STAFF', /^\$scrypt\$v=1\$N=131072,r=8,p=1\$([A-Za-z0-9_-]{22})\$([A-Za-z0-9_-]{43})$/],
];
// Per process: preserve four legacy operations, allow at most two 192 MiB Staff reservations.
// Reserve maxmem, not a caller-provided estimate. No wait queue retains password inputs.
const maxOperations = 4, memoryBudget = 384 * 1024 * 1024;
let active = 0, reserved = 0;
export class ScryptCapacityError extends Error {
  constructor() {
    super('Có nhiều yêu cầu xác thực. Vui lòng thử lại.');
    this.name = 'ScryptCapacityError'; this.status = 429; this.code = 'AUTH_BUSY';
  }
}
export function parsePasswordHash(encoded) {
  if (typeof encoded !== 'string' || encoded.length > 160) return null;
  for (const [profile, expression] of formats) {
    const match = expression.exec(encoded);
    if (!match || match[0] !== encoded) continue;
    const salt = Buffer.from(match[1], 'base64url'), expected = Buffer.from(match[2], 'base64url');
    if (salt.length !== 16 || expected.length !== 32 || salt.toString('base64url') !== match[1] || expected.toString('base64url') !== match[2]) return null;
    return { profile, salt, expected };
  }
  return null;
}
export async function derivePasswordKey(password, salt, profile) {
  if (typeof password !== 'string' || Buffer.byteLength(password, 'utf8') > 512 || !Buffer.isBuffer(salt) || salt.length !== 16 || typeof profile !== 'string' || !Object.hasOwn(profiles, profile)) throw new TypeError('PASSWORD_DERIVATION_INPUT_INVALID');
  const options = profiles[profile];
  if (active >= maxOperations || reserved + options.maxmem > memoryBudget) throw new ScryptCapacityError();
  active++; reserved += options.maxmem;
  try { return await scrypt(password, salt, 32, options); }
  finally { active--; reserved -= options.maxmem; }
}
