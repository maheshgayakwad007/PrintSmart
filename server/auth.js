import crypto from 'node:crypto';

const FALLBACK_SECRET = crypto
  .createHash('sha256')
  .update(
    `${process.env.ADMIN_SECRET || ''}:${process.env.ADMIN_PIN || '591315'}:${process.env.VERCEL_PROJECT_ID || 'sms-printing-591315-local-secret'}`
  )
  .digest('hex');

export function signAdminToken(shopId = 'sms-printing-591315') {
  const payload = {
    role: 'admin',
    shopId,
    iat: Date.now(),
    exp: Date.now() + 1000 * 60 * 60 * 24 * 7 // 7 days
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', FALLBACK_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyAdminToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expected = crypto.createHmac('sha256', FALLBACK_SECRET).update(encoded).digest('base64url');
  if (sig.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;

  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (payload.role !== 'admin' || Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

export function extractBearerToken(req) {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) return header.slice(7).trim();
  if (typeof req.query?.adminToken === 'string') return req.query.adminToken.trim();
  return '';
}

export function requireAdmin(req, res, next) {
  const token = extractBearerToken(req);
  const verified = verifyAdminToken(token);
  if (!verified) {
    return res.status(401).json({ error: 'Admin login required to access customer orders' });
  }
  req.admin = verified;
  next();
}
