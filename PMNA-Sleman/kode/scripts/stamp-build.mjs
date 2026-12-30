// Menulis public/build.json berisi waktu build. Panel CMS membacanya untuk tahu kapan build ulang (Tayangkan ke situs) selesai.
import fs from 'node:fs/promises';
await fs.mkdir('public', { recursive: true });
await fs.writeFile('public/build.json', JSON.stringify({ builtAt: new Date().toISOString() }) + '\n');
console.log('[stamp-build] build.json ditulis');
