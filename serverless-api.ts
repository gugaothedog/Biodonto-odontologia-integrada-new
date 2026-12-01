import fs from 'node:fs';
import pathModule from 'node:path';
import { createHash, createHmac, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { get, list, put } from '@vercel/blob';
import { DEFAULT_SITE_CONFIG, type SiteConfig } from './types.js';

const AUTH_PATH = 'admin/auth.json';
const CONFIG_PATH = 'admin/site-config.json';
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;
const attempts = new Map<string, { count: number; resetAt: number }>();

function json(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}
function safeEqual(a: string, b: string): boolean {
  const aa = createHash('sha256').update(a).digest();
  const bb = createHash('sha256').update(b).digest();
  return timingSafeEqual(aa, bb);
}
function hashPassword(password: string, salt = randomBytes(16).toString('hex')) {
  return { salt, hash: scryptSync(password, salt, 64).toString('hex') };
}
function verifyPassword(password: string, stored: { salt: string; hash: string }) {
  const candidate = Buffer.from(hashPassword(password, stored.salt).hash, 'hex');
  const expected = Buffer.from(stored.hash, 'hex');
  return candidate.length === expected.length && timingSafeEqual(candidate, expected);
}
function signToken() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) throw new Error('SESSION_SECRET não configurado.');
  const payload = Buffer.from(JSON.stringify({ role: 'dev', exp: Date.now() + TOKEN_TTL_MS, nonce: randomUUID() })).toString('base64url');
  const signature = createHmac('sha256', secret).update(payload).digest('base64url');
  return payload + '.' + signature;
}
function verifyToken(token: string) {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) return false;
  const [payload, signature, extra] = token.split('.');
  if (!payload || !signature || extra) return false;
  const expected = createHmac('sha256', secret).update(payload).digest('base64url');
  if (!safeEqual(signature, expected)) return false;
  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return decoded.role === 'dev' && Number(decoded.exp) > Date.now();
  } catch { return false; }
}
function authorized(request: Request) {
  const header = request.headers.get('authorization') || '';
  return header.startsWith('Bearer ') && verifyToken(header.slice(7).trim());
}
function ipOf(request: Request) {
  return request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
}
function allowAttempt(ip: string) {
  const item = attempts.get(ip);
  if (!item || item.resetAt <= Date.now()) return true;
  return item.count < 10;
}
function failAttempt(ip: string) {
  const now = Date.now();
  const item = attempts.get(ip);
  if (!item || item.resetAt <= now) attempts.set(ip, { count: 1, resetAt: now + 15 * 60 * 1000 });
  else item.count++;
}
function clearAttempts(ip: string) { attempts.delete(ip); }

async function readBlobJson<T>(pathname: string): Promise<T | null> {
  const found = await list({ prefix: pathname, limit: 10 });
  const blob = found.blobs.find((item) => item.pathname === pathname);
  if (!blob) return null;
  const result = await get(blob.url, { access: 'private' });
  if (!result || result.statusCode !== 200) return null;
  return JSON.parse(await new Response(result.stream).text()) as T;
}
async function writeBlobJson(pathname: string, value: unknown, overwrite = true) {
  return put(pathname, JSON.stringify(value), {
    access: 'private',
    addRandomSuffix: false,
    allowOverwrite: overwrite,
    contentType: 'application/json',
    cacheControlMaxAge: 60,
  });
}
function sanitizeConfig(raw: unknown): SiteConfig | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, any>;
  if (!obj.images || !Array.isArray(obj.team) || !Array.isArray(obj.hours)) return null;
  const fields = ['logoUrl', 'faviconUrl', 'heroBackground', 'aboutImage'];
  const images: Record<string, string> = {};
  for (const key of fields) {
    const value = typeof obj.images[key] === 'string' ? obj.images[key].trim() : '';
    if (value.length > 2048) return null;
    if (
      value &&
      !/^https?:\/\//i.test(value) &&
      !/^\/brand\/[0-9a-f-]+\.(png|jpg|webp|ico)$/i.test(value) &&
      !/^\/api\/dev\/image\?key=site-assets%2F[0-9a-f-]+\.(png|jpg|webp|ico)$/i.test(value)
    ) {
      return null;
    }
    images[key] = value;
  }
  if (!images.heroBackground || !images.aboutImage || obj.team.length > 50 || obj.hours.length > 20) return null;
  const team = obj.team.map((m: any) => ({ id: String(m?.id || randomUUID()).slice(0,64), name: String(m?.name || '').trim().slice(0,100), role: String(m?.role || '').trim().slice(0,100) }));
  const hours = obj.hours.map((h: any) => ({ id: String(h?.id || randomUUID()).slice(0,64), day: String(h?.day || '').trim().slice(0,100), time: String(h?.time || '').trim().slice(0,100), closed: Boolean(h?.closed) }));
  if (team.some((m: any) => !m.name || !m.role) || hours.some((h: any) => !h.day || !h.time)) return null;
  return { images: images as unknown as SiteConfig['images'], team, hours };
}

export async function handleApi(request: Request, forcedPath?: string): Promise<Response> {
  try {
    const url = new URL(request.url);
    const path = forcedPath || url.pathname.replace(/^\/api\/?/, '');
    const body = ['POST', 'PUT', 'PATCH'].includes(request.method) ? await request.json().catch(() => ({})) as Record<string, any> : {};
    if (path === 'dev/status' && request.method === 'GET') {
      const auth = await readBlobJson(AUTH_PATH);
      return json({
        configured: Boolean(auth),
        envManaged: false,
        requiresSetupKey: Boolean(process.env.DEV_ADMIN_SETUP_KEY),
      });
    }
    if (path === 'dev/claim' && request.method === 'POST') {
      const ip = ipOf(request);
      if (!allowAttempt(ip)) return json({ error: 'Muitas tentativas. Aguarde 15 minutos.' }, 429);
      const password = typeof body.password === 'string' ? body.password : '';
      const setupKey = typeof body.setupKey === 'string' ? body.setupKey : '';
      const expectedKey = process.env.DEV_ADMIN_SETUP_KEY || '';
      if (!expectedKey || !safeEqual(setupKey, expectedKey)) {
        failAttempt(ip);
        return json({ error: 'Código inicial incorreto.' }, 401);
      }
      if (password.length < 8 || password.length > 128) return json({ error: 'A senha deve ter entre 8 e 128 caracteres.' }, 400);
      const existing = await readBlobJson(AUTH_PATH);
      if (existing) return json({ error: 'A senha já foi cadastrada. Use a opção de entrar.' }, 409);
      const hashed = hashPassword(password);
      try {
        await writeBlobJson(AUTH_PATH, { ...hashed, updatedAt: new Date().toISOString() }, false);
      } catch {
        return json({ error: 'O cadastro já foi realizado ou não foi possível salvar. Tente entrar.' }, 409);
      }
      clearAttempts(ip);
      return json({ token: signToken() });
    }
    if (path === 'dev/login' && request.method === 'POST') {
      const ip = ipOf(request);
      if (!allowAttempt(ip)) return json({ error: 'Muitas tentativas. Aguarde 15 minutos.' }, 429);
      const password = typeof body.password === 'string' ? body.password : '';
      const stored = await readBlobJson<{ salt: string; hash: string }>(AUTH_PATH);
      if (!stored || !password || !verifyPassword(password, stored)) {
        failAttempt(ip);
        return json({ error: 'Senha incorreta.' }, 401);
      }
      clearAttempts(ip);
      return json({ token: signToken() });
    }
    if (path === 'dev/change-password' && request.method === 'POST') {
      if (!authorized(request)) return json({ error: 'Sessão inválida ou expirada.' }, 401);
      const current = typeof body.currentPassword === 'string' ? body.currentPassword : '';
      const next = typeof body.newPassword === 'string' ? body.newPassword : '';
      const stored = await readBlobJson<{ salt: string; hash: string }>(AUTH_PATH);
      if (!stored || !verifyPassword(current, stored)) return json({ error: 'Senha atual incorreta.' }, 401);
      if (next.length < 8 || next.length > 128) return json({ error: 'A nova senha deve ter entre 8 e 128 caracteres.' }, 400);
      await writeBlobJson(AUTH_PATH, { ...hashPassword(next), updatedAt: new Date().toISOString() });
      return json({ ok: true });
    }
    if (path === 'site-config' && request.method === 'GET') {
      const config = await readBlobJson<SiteConfig>(CONFIG_PATH);
      if (config) return json(config);
      try {
        const publicConfigPath = pathModule.resolve(process.cwd(), 'public', 'site-config.json');
        if (fs.existsSync(publicConfigPath)) {
          const parsed = sanitizeConfig(JSON.parse(fs.readFileSync(publicConfigPath, 'utf8')));
          if (parsed) return json(parsed);
        }
      } catch {
        // Fallback to default config
      }
      return json(DEFAULT_SITE_CONFIG);
    }
    if (path === 'site-config' && request.method === 'PUT') {
      if (!authorized(request)) return json({ error: 'Sessão inválida ou expirada.' }, 401);
      const config = sanitizeConfig(body);
      if (!config) return json({ error: 'Dados inválidos. Verifique imagens, colaboradores e horários.' }, 400);
      await writeBlobJson(CONFIG_PATH, config);
      return json(config);
    }
    if (path === 'dev/upload' && request.method === 'POST') {
      if (!authorized(request)) return json({ error: 'Sessão inválida ou expirada.' }, 401);
      const data = typeof body.dataBase64 === 'string' ? body.dataBase64 : '';
      const cleaned = data.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
      if (!cleaned || cleaned.length > 7_000_000) return json({ error: 'Imagem inválida ou maior que 5MB.' }, 400);
      const bytes = Buffer.from(cleaned, 'base64');
      if (!bytes.length || bytes.length > 5 * 1024 * 1024) return json({ error: 'Imagem excede 5MB.' }, 400);
      let ext: string, mime: string;
      if (bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) { ext='png'; mime='image/png'; }
      else if (bytes[0]===255 && bytes[1]===216 && bytes[2]===255) { ext='jpg'; mime='image/jpeg'; }
      else if (bytes.subarray(0,4).toString()==='RIFF' && bytes.subarray(8,12).toString()==='WEBP') { ext='webp'; mime='image/webp'; }
      else if (bytes[0]===0 && bytes[1]===0 && bytes[2]===1 && bytes[3]===0) { ext='ico'; mime='image/x-icon'; }
      else return json({ error: 'Formato inválido. Use PNG, JPG, WEBP ou ICO.' }, 400);
      const pathname = 'site-assets/' + randomUUID() + '.' + ext;
      await put(pathname, bytes, { access: 'private', addRandomSuffix: false, contentType: mime });
      return json({ url: '/api/dev/image?key=' + encodeURIComponent(pathname) });
    }
    if (path === 'dev/image' && request.method === 'GET') {
      const key = url.searchParams.get('key') || '';
      if (!/^site-assets\/[0-9a-f-]+\.(png|jpg|webp|ico)$/.test(key)) return new Response('Not found', { status: 404 });
      const found = await list({ prefix: key, limit: 5 });
      const blob = found.blobs.find((item) => item.pathname === key);
      if (!blob) return new Response('Not found', { status: 404 });
      const result = await get(blob.url, { access: 'private' });
      if (!result || result.statusCode !== 200) return new Response('Not found', { status: 404 });
      return new Response(result.stream, { headers: { 'Content-Type': result.blob.contentType, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'public, max-age=86400' } });
    }
    return json({ error: 'Rota não encontrada.' }, 404);
  } catch (error) {
    console.error('API failure:', error);
    return json({ error: 'Falha interna da API. Confira as variáveis e o armazenamento do projeto.' }, 500);
  }
}
