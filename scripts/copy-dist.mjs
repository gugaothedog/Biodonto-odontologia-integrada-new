import fs from 'node:fs';

if (!fs.existsSync('dist/index.html')) {
  throw new Error('Build do Vite não gerou dist/index.html.');
}

fs.rmSync('public/assets', { recursive: true, force: true });
fs.cpSync('dist', 'public', { recursive: true });
console.log('Arquivos do site copiados para public/ para entrega pelo CDN da Vercel.');
