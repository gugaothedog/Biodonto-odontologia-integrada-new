import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';

interface TeamMember {
  id: string;
  name: string;
  role: string;
}

interface BusinessHour {
  id: string;
  day: string;
  time: string;
  closed: boolean;
}

interface SiteImages {
  logoUrl: string;
  faviconUrl: string;
  heroBackground: string;
  aboutImage: string;
}

interface SiteConfig {
  images: SiteImages;
  team: TeamMember[];
  hours: BusinessHour[];
}

interface StoredAuth {
  salt: string;
  hash: string;
  updatedAt: string;
}

const DEFAULT_CONFIG: SiteConfig = {
  images: {
    logoUrl: '',
    faviconUrl: '',
    heroBackground:
      'https://images.unsplash.com/photo-1629909613654-28e377c37b09?auto=format&fit=crop&q=80&w=2000',
    aboutImage:
      'https://images.unsplash.com/photo-1606811841689-23dfddce3e95?auto=format&fit=crop&q=80&w=800',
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

const DATA_DIR = path.resolve(process.cwd(), 'data');
const CONFIG_FILE = path.join(DATA_DIR, 'site-config.json');
const AUTH_FILE = path.join(DATA_DIR, 'auth.json');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const PUBLIC_DIR = path.resolve(process.cwd(), 'public');
const PUBLIC_CONFIG_FILE = path.join(PUBLIC_DIR, 'site-config.json');
const PUBLIC_BRAND_DIR = path.join(PUBLIC_DIR, 'brand');

const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

const TOKEN_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours

const loginAttempts = new Map<string, { count: number; resetAt: number }>();

function ensureDataDirs(): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

function getEnvPassword(): string | null {
  const val = process.env.DEV_ADMIN_PASSWORD;
  if (typeof val === 'string' && val.length > 0) {
    return val;
  }
  return null;
}

function readStoredAuth(): StoredAuth | null {
  try {
    if (!fs.existsSync(AUTH_FILE)) return null;
    const raw = fs.readFileSync(AUTH_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoredAuth>;
    if (typeof parsed.salt === 'string' && typeof parsed.hash === 'string') {
      return {
        salt: parsed.salt,
        hash: parsed.hash,
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
      };
    }
    return null;
  } catch {
    return null;
  }
}

function hashPassword(password: string, saltHex?: string): { salt: string; hash: string } {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash: derived };
}

function verifySecretConstantTime(input: string, expected: string): boolean {
  const a = crypto.createHash('sha256').update(input).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

function verifyPassword(password: string): boolean {
  const envPwd = getEnvPassword();
  if (envPwd !== null) {
    return verifySecretConstantTime(password, envPwd);
  }
  const stored = readStoredAuth();
  if (!stored) return false;
  const candidate = hashPassword(password, stored.salt).hash;
  const bufA = Buffer.from(candidate, 'hex');
  const bufB = Buffer.from(stored.hash, 'hex');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function signToken(): string {
  const payload = Buffer.from(
    JSON.stringify({
      role: 'dev',
      exp: Date.now() + TOKEN_TTL_MS,
      nonce: crypto.randomBytes(8).toString('hex'),
    })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifyToken(token: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  if (!payload || !sig) return false;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return false;
  }

  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      role?: string;
      exp?: number;
    };
    return decoded.role === 'dev' && typeof decoded.exp === 'number' && decoded.exp > Date.now();
  } catch {
    return false;
  }
}

function requireDevAuth(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Não autorizado.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  if (!verifyToken(token)) {
    res.status(401).json({ error: 'Sessão inválida ou expirada.' });
    return;
  }
  next();
}

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || entry.resetAt <= now) {
    return true;
  }
  return entry.count < 10;
}

function recordFailedAttempt(ip: string): void {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || entry.resetAt <= now) {
    loginAttempts.set(ip, { count: 1, resetAt: now + 15 * 60 * 1000 });
  } else {
    entry.count += 1;
  }
}

function clearAttempts(ip: string): void {
  loginAttempts.delete(ip);
}

function isSafeImageUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > 2048) return false;
  if (/^\/(uploads|brand)\/[0-9a-f-]+\.(png|jpg|webp|ico)$/.test(trimmed)) {
    return true;
  }
  if (/^\/api\/dev\/image\?key=site-assets%2F[0-9a-f-]+\.(png|jpg|webp|ico)$/i.test(trimmed)) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function sanitizeConfig(raw: unknown): SiteConfig | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  const imagesRaw = obj.images as Record<string, unknown> | undefined;
  if (!imagesRaw || typeof imagesRaw !== 'object') return null;

  const logoUrl =
    typeof imagesRaw.logoUrl === 'string' ? imagesRaw.logoUrl.trim() : '';
  const faviconUrl =
    typeof imagesRaw.faviconUrl === 'string' ? imagesRaw.faviconUrl.trim() : '';
  const heroBackground =
    typeof imagesRaw.heroBackground === 'string' ? imagesRaw.heroBackground.trim() : '';
  const aboutImage =
    typeof imagesRaw.aboutImage === 'string' ? imagesRaw.aboutImage.trim() : '';

  if (
    (logoUrl !== '' && !isSafeImageUrl(logoUrl)) ||
    (faviconUrl !== '' && !isSafeImageUrl(faviconUrl)) ||
    !isSafeImageUrl(heroBackground) ||
    !isSafeImageUrl(aboutImage)
  ) {
    return null;
  }

  if (!Array.isArray(obj.team) || obj.team.length > 50) return null;
  const team: TeamMember[] = [];
  for (const item of obj.team) {
    if (!item || typeof item !== 'object') return null;
    const m = item as Record<string, unknown>;
    const id = typeof m.id === 'string' && m.id.trim() ? m.id.trim().slice(0, 64) : crypto.randomUUID();
    const name = typeof m.name === 'string' ? m.name.trim().slice(0, 100) : '';
    const role = typeof m.role === 'string' ? m.role.trim().slice(0, 100) : '';
    if (!name || !role) return null;
    team.push({ id, name, role });
  }

  if (!Array.isArray(obj.hours) || obj.hours.length > 20) return null;
  const hours: BusinessHour[] = [];
  for (const item of obj.hours) {
    if (!item || typeof item !== 'object') return null;
    const h = item as Record<string, unknown>;
    const id = typeof h.id === 'string' && h.id.trim() ? h.id.trim().slice(0, 64) : crypto.randomUUID();
    const day = typeof h.day === 'string' ? h.day.trim().slice(0, 100) : '';
    const time = typeof h.time === 'string' ? h.time.trim().slice(0, 100) : '';
    const closed = Boolean(h.closed);
    if (!day || !time) return null;
    hours.push({ id, day, time, closed });
  }

  return {
    images: { logoUrl, faviconUrl, heroBackground, aboutImage },
    team,
    hours,
  };
}

function readSiteConfig(): SiteConfig {
  const candidates = [CONFIG_FILE, PUBLIC_CONFIG_FILE];
  for (const file of candidates) {
    try {
      if (!fs.existsSync(file)) continue;
      const raw = fs.readFileSync(file, 'utf8');
      const parsed = sanitizeConfig(JSON.parse(raw));
      if (parsed) return parsed;
    } catch {
      // Try next candidate
    }
  }
  return DEFAULT_CONFIG;
}

function writeFileAtomic(targetPath: string, content: string, mode = 0o600): void {
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  const tmpPath = `${targetPath}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, content, { encoding: 'utf8', mode });
  fs.renameSync(tmpPath, targetPath);
}

function promoteUploadsToPublicBrand(config: SiteConfig): SiteConfig {
  const imageFields: Array<keyof SiteImages> = ['logoUrl', 'faviconUrl', 'heroBackground', 'aboutImage'];
  const nextImages: SiteImages = { ...config.images };

  fs.mkdirSync(PUBLIC_BRAND_DIR, { recursive: true });

  for (const field of imageFields) {
    const val = nextImages[field];
    const match = /^\/uploads\/([0-9a-f-]+\.(png|jpg|webp|ico))$/.exec(val);
    if (!match) continue;

    const filename = match[1];
    const srcPath = path.resolve(UPLOADS_DIR, filename);
    const destPath = path.resolve(PUBLIC_BRAND_DIR, filename);

    if (
      srcPath.startsWith(UPLOADS_DIR + path.sep) &&
      destPath.startsWith(PUBLIC_BRAND_DIR + path.sep) &&
      fs.existsSync(srcPath)
    ) {
      fs.copyFileSync(srcPath, destPath);
      fs.chmodSync(destPath, 0o644);
      nextImages[field] = `/brand/${filename}`;
    }
  }

  // Clean up unreferenced files in public/brand so only active permanent assets remain
  try {
    const activeBrandFiles = new Set(
      Object.values(nextImages)
        .map((url) => /^\/brand\/([0-9a-f-]+\.(png|jpg|webp|ico))$/.exec(url)?.[1])
        .filter((f): f is string => Boolean(f))
    );
    for (const entry of fs.readdirSync(PUBLIC_BRAND_DIR)) {
      if (!activeBrandFiles.has(entry)) {
        const orphan = path.resolve(PUBLIC_BRAND_DIR, entry);
        if (orphan.startsWith(PUBLIC_BRAND_DIR + path.sep)) {
          fs.unlinkSync(orphan);
        }
      }
    }
  } catch {
    // Non-fatal cleanup error
  }

  return {
    ...config,
    images: nextImages,
  };
}

function detectImageType(buf: Buffer): { ext: 'png' | 'jpg' | 'webp' | 'ico'; mime: string } | null {
  if (buf.length < 12) return null;
  // PNG
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { ext: 'png', mime: 'image/png' };
  }
  // JPEG
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }
  // WEBP (RIFF....WEBP)
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ext: 'webp', mime: 'image/webp' };
  }
  // ICO
  if (buf[0] === 0x00 && buf[1] === 0x00 && buf[2] === 0x01 && buf[3] === 0x00) {
    return { ext: 'ico', mime: 'image/x-icon' };
  }
  return null;
}

async function startServer(): Promise<void> {
  ensureDataDirs();

  const app = express();
  app.use(express.json({ limit: '7mb' }));

  app.get('/api/site-config', (_req: Request, res: Response) => {
    res.json(readSiteConfig());
  });

  app.get('/api/dev/status', (_req: Request, res: Response) => {
    const envManaged = getEnvPassword() !== null;
    const hasClaimed = readStoredAuth() !== null;
    res.json({
      configured: envManaged || hasClaimed,
      envManaged,
      requiresSetupKey: false,
    });
  });

  app.post('/api/dev/claim', (req: Request, res: Response) => {
    const ip = req.ip || 'unknown';
    if (!checkRateLimit(ip)) {
      res.status(429).json({ error: 'Muitas tentativas. Tente novamente mais tarde.' });
      return;
    }

    if (getEnvPassword() !== null || readStoredAuth() !== null) {
      res.status(409).json({ error: 'A senha já foi configurada.' });
      return;
    }

    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (password.length < 4 || password.length > 128) {
      res.status(400).json({ error: 'A senha deve ter entre 4 e 128 caracteres.' });
      return;
    }

    const { salt, hash } = hashPassword(password);
    const payload: StoredAuth = {
      salt,
      hash,
      updatedAt: new Date().toISOString(),
    };

    try {
      ensureDataDirs();
      fs.writeFileSync(AUTH_FILE, JSON.stringify(payload, null, 2), {
        encoding: 'utf8',
        flag: 'wx',
        mode: 0o600,
      });
    } catch {
      res.status(409).json({ error: 'A senha já foi configurada.' });
      return;
    }

    clearAttempts(ip);
    res.json({ token: signToken() });
  });

  app.post('/api/dev/login', (req: Request, res: Response) => {
    const ip = req.ip || 'unknown';
    if (!checkRateLimit(ip)) {
      res.status(429).json({ error: 'Muitas tentativas.' });
      return;
    }

    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!password || !verifyPassword(password)) {
      recordFailedAttempt(ip);
      res.status(401).json({ error: 'Senha incorreta.' });
      return;
    }

    clearAttempts(ip);
    res.json({ token: signToken() });
  });

  app.post('/api/dev/change-password', requireDevAuth, (req: Request, res: Response) => {
    if (getEnvPassword() !== null) {
      res.status(400).json({ error: 'Senha gerenciada por variável de ambiente.' });
      return;
    }

    const currentPassword =
      typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

    if (!verifyPassword(currentPassword)) {
      res.status(401).json({ error: 'Senha atual incorreta.' });
      return;
    }
    if (newPassword.length < 4 || newPassword.length > 128) {
      res.status(400).json({ error: 'A nova senha deve ter entre 4 e 128 caracteres.' });
      return;
    }

    const { salt, hash } = hashPassword(newPassword);
    const payload: StoredAuth = {
      salt,
      hash,
      updatedAt: new Date().toISOString(),
    };
    writeFileAtomic(AUTH_FILE, JSON.stringify(payload, null, 2));
    res.json({ ok: true });
  });

  app.put('/api/site-config', requireDevAuth, (req: Request, res: Response) => {
    const sanitized = sanitizeConfig(req.body);
    if (!sanitized) {
      res.status(400).json({ error: 'Dados inválidos. Verifique URLs de imagem e campos.' });
      return;
    }

    let finalConfig = sanitized;
    if (process.env.NODE_ENV !== 'production') {
      try {
        finalConfig = promoteUploadsToPublicBrand(sanitized);
        writeFileAtomic(PUBLIC_CONFIG_FILE, JSON.stringify(finalConfig, null, 2), 0o644);
      } catch {
        // Fallback to writing data/site-config.json only if public/ is read-only
      }
    }

    writeFileAtomic(CONFIG_FILE, JSON.stringify(finalConfig, null, 2));
    res.json(finalConfig);
  });

  app.post('/api/dev/upload', requireDevAuth, (req: Request, res: Response) => {
    const dataBase64 = typeof req.body?.dataBase64 === 'string' ? req.body.dataBase64 : '';
    if (!dataBase64 || dataBase64.length > 7_000_000) {
      res.status(400).json({ error: 'Imagem inválida ou maior que 5MB.' });
      return;
    }

    const cleanedBase64 = dataBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
    const buffer = Buffer.from(cleanedBase64, 'base64');
    if (buffer.length === 0 || buffer.length > 5 * 1024 * 1024) {
      res.status(400).json({ error: 'Imagem excede o limite de 5MB.' });
      return;
    }

    const detected = detectImageType(buffer);
    if (!detected) {
      res.status(400).json({ error: 'Formato inválido. Use PNG, JPG, WEBP ou ICO.' });
      return;
    }

    const safeFilename = `${crypto.randomUUID()}.${detected.ext}`;
    const targetPath = path.resolve(UPLOADS_DIR, safeFilename);
    if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
      res.status(400).json({ error: 'Caminho inválido.' });
      return;
    }

    ensureDataDirs();
    fs.writeFileSync(targetPath, buffer, { mode: 0o644 });
    res.json({ url: `/uploads/${safeFilename}` });
  });

  app.get('/uploads/:filename', (req: Request, res: Response) => {
    const filename = req.params.filename;
    if (typeof filename !== 'string' || !/^[0-9a-f-]+\.(png|jpg|webp|ico)$/.test(filename)) {
      res.status(404).end();
      return;
    }

    const resolved = path.resolve(UPLOADS_DIR, filename);
    if (!resolved.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).end();
      return;
    }

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.sendFile(resolved);
  });

  app.get('/favicon.ico', (_req: Request, res: Response) => {
    const staticFavicon = path.join(PUBLIC_DIR, 'favicon.ico');
    if (fs.existsSync(staticFavicon)) {
      res.sendFile(staticFavicon);
      return;
    }

    const activeFavicon = readSiteConfig().images.faviconUrl;
    const brandMatch = /^\/brand\/([0-9a-f-]+\.(png|jpg|webp|ico))$/.exec(activeFavicon);
    if (brandMatch) {
      const target = path.resolve(PUBLIC_BRAND_DIR, brandMatch[1]);
      if (target.startsWith(PUBLIC_BRAND_DIR + path.sep) && fs.existsSync(target)) {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.sendFile(target);
        return;
      }
    }

    const uploadMatch = /^\/uploads\/([0-9a-f-]+\.(png|jpg|webp|ico))$/.exec(activeFavicon);
    if (uploadMatch) {
      const target = path.resolve(UPLOADS_DIR, uploadMatch[1]);
      if (target.startsWith(UPLOADS_DIR + path.sep) && fs.existsSync(target)) {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.sendFile(target);
        return;
      }
    }

    res.status(204).end();
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('{*path}', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
