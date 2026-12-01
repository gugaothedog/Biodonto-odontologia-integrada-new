import express, { type Request, type Response, type NextFunction } from 'express';
import crypto from 'node:crypto';
import { Redis } from '@upstash/redis';
import { put } from '@vercel/blob';

type TeamMember = { id: string; name: string; role: string };
type BusinessHour = { id: string; day: string; time: string; closed: boolean };
type SiteConfig = {
  images: { logoUrl: string; faviconUrl: string; heroBackground: string; aboutImage: string };
  team: TeamMember[];
  hours: BusinessHour[];
};
type StoredAuth = { salt: string; hash: string; updatedAt: string };

const DEFAULT_CONFIG: SiteConfig = {
  images: {
    logoUrl: '',
    faviconUrl: '',
    heroBackground: 'https://images.unsplash.com/photo-1629909613654-28e377c37b09?auto=format&fit=crop&q=80&w=2000',
    aboutImage: 'https://images.unsplash.com/photo-1606811841689-23dfddce3e95?auto=format&fit=crop&q=80&w=800',
  },
  team: [
    { id: '1', name: 'Dra. Mily', role: 'Biomedicina & Estética' },
    { id: '2', name: 'Dr. Anderson', role: 'Implantodontia' },
    { id: '3', name: 'Dr. Ramon', role: 'Implantodontista' },
    { id: '4', name: 'Chaiane', role: 'Assistente Odontológica' },
    { id: '5', name: 'Luiz Gustavo', role: 'T.I' },
  ],
  hours: [
    { id: 'h1', day: 'Segunda a Sexta', time: '09h às 17h', closed: false },
    { id: 'h2', day: 'Sábado', time: '09h às 13h', closed: false },
    { id: 'h3', day: 'Domingo', time: 'Fechado', closed: true },
  ],
};

const app = express();
app.set('trust proxy', true);
app.use(express.json({ limit: '4.3mb' }));

function redisClient(): Redis {
  if (!process.env.UPSTASH_REDIS_REST_URL || !process.env.UPSTASH_REDIS_REST_TOKEN) {
    throw new Error('Configure a integração Upstash Redis na Vercel.');
  }
  return Redis.fromEnv();
}
function sessionSecret(): string {
  const value = process.env.SESSION_SECRET;
  if (!value || value.length < 32) throw new Error('Configure SESSION_SECRET com pelo menos 32 caracteres.');
  return value;
}
function envPassword(): string | null {
  return process.env.DEV_ADMIN_PASSWORD || null;
}
function hashPassword(password: string, salt = crypto.randomBytes(16).toString('hex')) {
  return { salt, hash: crypto.scryptSync(password, salt, 64).toString('hex') };
}
function verifyPassword(password: string, stored: StoredAuth): boolean {
  const candidate = Buffer.from(hashPassword(password, stored.salt).hash, 'hex');
  const expected = Buffer.from(stored.hash, 'hex');
  return candidate.length === expected.length && crypto.timingSafeEqual(candidate, expected);
}
function signToken(): string {
  const payload = Buffer.from(JSON.stringify({
    role: 'dev',
    exp: Date.now() + 12 * 60 * 60 * 1000,
    nonce: crypto.randomBytes(8).toString('hex'),
  })).toString('base64url');
  const signature = crypto.createHmac('sha256', sessionSecret()).update(payload).digest('base64url');
  return payload + '.' + signature;
}
function verifyToken(token: string): boolean {
  const [payload, signature, extra] = token.split('.');
  if (!payload || !signature || extra) return false;
  const expected = crypto.createHmac('sha256', sessionSecret()).update(payload).digest('base64url');
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return data.role === 'dev' && typeof data.exp === 'number' && data.exp > Date.now();
  } catch { return false; }
}
function requireDevAuth(req: Request, res: Response, next: NextFunction) {
  try {
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ') || !verifyToken(header.slice(7).trim())) {
      res.status(401).json({ error: 'Sessão inválida ou expirada.' });
      return;
    }
    next();
  } catch {
    res.status(503).json({ error: 'A autenticação ainda não está configurada no servidor.' });
  }
}
async function allowedAttempt(ip: string): Promise<boolean> {
  const redis = redisClient();
  const key = 'biodonto:login-attempts:' + ip;
  const count = await redis.get<number>(key);
  return (count ?? 0) < 10;
}
async function recordFailedAttempt(ip: string) {
  const redis = redisClient();
  const key = 'biodonto:login-attempts:' + ip;
  const count = await redis.incr(key);
  if (count === 1) await redis.expire(key, 900);
}
function safeImageUrl(value: string): boolean {
  if (!value || value.length > 2048) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch { return false; }
}
function sanitizeConfig(raw: unknown): SiteConfig | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, any>;
  const images = obj.images;
  if (!images || typeof images !== 'object') return null;
  const cleanImages = {
    logoUrl: typeof images.logoUrl === 'string' ? images.logoUrl.trim() : '',
    faviconUrl: typeof images.faviconUrl === 'string' ? images.faviconUrl.trim() : '',
    heroBackground: typeof images.heroBackground === 'string' ? images.heroBackground.trim() : '',
    aboutImage: typeof images.aboutImage === 'string' ? images.aboutImage.trim() : '',
  };
  if ([cleanImages.logoUrl, cleanImages.faviconUrl].some((v) => v && !safeImageUrl(v)) ||
      !safeImageUrl(cleanImages.heroBackground) || !safeImageUrl(cleanImages.aboutImage)) return null;
  if (!Array.isArray(obj.team) || obj.team.length > 50 || !Array.isArray(obj.hours) || obj.hours.length > 20) return null;
  const team: TeamMember[] = [];
  for (const member of obj.team) {
    if (!member || typeof member !== 'object') return null;
    const name = typeof member.name === 'string' ? member.name.trim().slice(0, 100) : '';
    const role = typeof member.role === 'string' ? member.role.trim().slice(0, 100) : '';
    if (!name || !role) return null;
    team.push({ id: typeof member.id === 'string' ? member.id.slice(0, 64) : crypto.randomUUID(), name, role });
  }
  const hours: BusinessHour[] = [];
  for (const hour of obj.hours) {
    if (!hour || typeof hour !== 'object') return null;
    const day = typeof hour.day === 'string' ? hour.day.trim().slice(0, 100) : '';
    const time = typeof hour.time === 'string' ? hour.time.trim().slice(0, 100) : '';
    if (!day || !time) return null;
    hours.push({ id: typeof hour.id === 'string' ? hour.id.slice(0, 64) : crypto.randomUUID(), day, time, closed: Boolean(hour.closed) });
  }
  return { images: cleanImages, team, hours };
}
async function getAuth(): Promise<StoredAuth | null> {
  return await redisClient().get<StoredAuth>('biodonto:admin-auth');
}
function getIp(req: Request): string {
  return (req.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim() || req.ip || 'unknown';
}

app.get('/api/site-config', async (_req, res) => {
  try {
    const config = await redisClient().get<SiteConfig>('biodonto:site-config');
    res.json(config || DEFAULT_CONFIG);
  } catch (error) {
    console.error('site-config read failed', error);
    res.status(503).json({ error: 'Armazenamento não configurado. Conclua a integração do banco.' });
  }
});

app.get('/api/dev/status', async (_req, res) => {
  try {
    res.json({ configured: Boolean(envPassword() || await getAuth()), envManaged: Boolean(envPassword()) });
  } catch (error) {
    console.error('auth status failed', error);
    res.status(503).json({ error: 'Armazenamento não configurado.' });
  }
});

app.post('/api/dev/claim', async (req, res) => {
  try {
    const ip = getIp(req);
    if (!(await allowedAttempt(ip))) { res.status(429).json({ error: 'Muitas tentativas. Tente novamente mais tarde.' }); return; }
    if (envPassword() || await getAuth()) { res.status(409).json({ error: 'A senha já foi configurada.' }); return; }
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (password.length < 10 || password.length > 128) { res.status(400).json({ error: 'A senha deve ter entre 10 e 128 caracteres.' }); return; }
    const auth = { ...hashPassword(password), updatedAt: new Date().toISOString() };
    const saved = await redisClient().set('biodonto:admin-auth', auth, { nx: true });
    if (saved !== 'OK') { res.status(409).json({ error: 'A senha já foi configurada.' }); return; }
    await redisClient().del('biodonto:login-attempts:' + ip);
    res.json({ token: signToken() });
  } catch (error) {
    console.error('claim failed', error);
    res.status(503).json({ error: 'Não foi possível configurar o painel. Verifique as variáveis do servidor.' });
  }
});

app.post('/api/dev/login', async (req, res) => {
  try {
    const ip = getIp(req);
    if (!(await allowedAttempt(ip))) { res.status(429).json({ error: 'Muitas tentativas.' }); return; }
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    let valid = false;
    if (envPassword()) {
      const a = crypto.createHash('sha256').update(password).digest();
      const b = crypto.createHash('sha256').update(envPassword()!).digest();
      valid = a.length === b.length && crypto.timingSafeEqual(a, b);
    } else {
      const stored = await getAuth();
      valid = Boolean(stored && password && verifyPassword(password, stored));
    }
    if (!valid) {
      await recordFailedAttempt(ip);
      res.status(401).json({ error: 'Senha incorreta.' });
      return;
    }
    await redisClient().del('biodonto:login-attempts:' + ip);
    res.json({ token: signToken() });
  } catch (error) {
    console.error('login failed', error);
    res.status(503).json({ error: 'Serviço de autenticação não configurado.' });
  }
});

app.post('/api/dev/change-password', requireDevAuth, async (req, res) => {
  try {
    if (envPassword()) { res.status(400).json({ error: 'Senha gerenciada pela variável DEV_ADMIN_PASSWORD.' }); return; }
    const current = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const next = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    const stored = await getAuth();
    if (!stored || !verifyPassword(current, stored)) { res.status(401).json({ error: 'Senha atual incorreta.' }); return; }
    if (next.length < 10 || next.length > 128) { res.status(400).json({ error: 'A nova senha deve ter entre 10 e 128 caracteres.' }); return; }
    await redisClient().set('biodonto:admin-auth', { ...hashPassword(next), updatedAt: new Date().toISOString() });
    res.json({ ok: true });
  } catch (error) {
    console.error('password update failed', error);
    res.status(503).json({ error: 'Não foi possível atualizar a senha.' });
  }
});

app.put('/api/site-config', requireDevAuth, async (req, res) => {
  try {
    const config = sanitizeConfig(req.body);
    if (!config) { res.status(400).json({ error: 'Dados inválidos. Verifique URLs de imagem e campos.' }); return; }
    await redisClient().set('biodonto:site-config', config);
    res.json(config);
  } catch (error) {
    console.error('site-config save failed', error);
    res.status(503).json({ error: 'Não foi possível salvar. Verifique a integração de armazenamento.' });
  }
});

app.post('/api/dev/upload', requireDevAuth, async (req, res) => {
  try {
    const data = typeof req.body?.dataBase64 === 'string' ? req.body.dataBase64 : '';
    if (!data || data.length > 4_300_000) { res.status(400).json({ error: 'Imagem inválida ou maior que 5MB.' }); return; }
    const cleaned = data.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
    const buffer = Buffer.from(cleaned, 'base64');
    if (!buffer.length || buffer.length > 3 * 1024 * 1024) { res.status(400).json({ error: 'Imagem excede o limite de 3MB.' }); return; }
    let contentType = '';
    if (buffer.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') contentType = 'image/png';
    else if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) contentType = 'image/jpeg';
    else if (buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP') contentType = 'image/webp';
    else if (buffer.subarray(0, 4).toString('hex') === '00000100') contentType = 'image/x-icon';
    if (!contentType) { res.status(400).json({ error: 'Formato inválido. Use PNG, JPG, WEBP ou ICO.' }); return; }
    const ext = contentType === 'image/jpeg' ? 'jpg' : contentType.split('/')[1];
    const blob = await put('biodonto/' + crypto.randomUUID() + '.' + ext, buffer, {
      access: 'public', addRandomSuffix: false, contentType, cacheControlMaxAge: 31536000,
    });
    res.json({ url: blob.url });
  } catch (error) {
    console.error('image upload failed', error);
    res.status(503).json({ error: 'Upload indisponível. Verifique a integração Vercel Blob.' });
  }
});

app.use((_req, res) => res.status(404).json({ error: 'Rota não encontrada.' }));

export default app;
