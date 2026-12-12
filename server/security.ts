import crypto from 'node:crypto';
import { isSafeImageUrl } from '../src/utils/domain';

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export interface SignedTokenPayload {
  type: 'session' | 'mfa' | 'gate' | 'apps_script';
  uid: string;
  username: string;
  fullName: string;
  role: 'super_admin' | 'admin' | 'operator' | 'member';
  memberId: string | null;
  exp: number;
  jti: string;
  meta?: Record<string, unknown>;
}

export function getTokenSigningSecret(): string {
  return (
    process.env.SESSION_SECRET?.trim() ||
    process.env.ADMIN_PASSCODE?.trim() ||
    process.env.ADMIN_MFA_PASSWORD?.trim() ||
    'albayan-tpq-identity-hmac-signing-key-2026'
  );
}

export function signAuthToken(
  payload: Omit<SignedTokenPayload, 'jti'>,
  secret = getTokenSigningSecret()
): string {
  const fullPayload: SignedTokenPayload = {
    ...payload,
    jti: crypto.randomBytes(12).toString('hex'),
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');
  return `alb1.${encoded}.${sig}`;
}

export function verifyAuthToken(
  token: string,
  expectedType: SignedTokenPayload['type'],
  secret = getTokenSigningSecret()
): SignedTokenPayload | null {
  if (!token || !token.startsWith('alb1.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');
  if (!timingSafeStringEqual(sig, expectedSig)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SignedTokenPayload;
    if (
      !parsed ||
      parsed.type !== expectedType ||
      !parsed.uid ||
      !parsed.username ||
      typeof parsed.exp !== 'number' ||
      parsed.exp < Date.now()
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function generateVerificationToken(): string {
  return crypto.randomBytes(16).toString('hex');
}

export function generateId(prefix: string): string {
  return `${prefix}-${crypto.randomBytes(6).toString('hex')}`;
}

export function sanitizeText(value: unknown, maxLength = 500): string {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLength);
}

export function validateImagePayload(value: unknown): string {
  const url = typeof value === 'string' ? value.trim() : '';
  if (!url) return '';
  if (!isSafeImageUrl(url)) {
    throw new Error('Format gambar tidak valid atau melebihi batas 2MB (hanya PNG, JPG, WEBP).');
  }
  return url;
}
