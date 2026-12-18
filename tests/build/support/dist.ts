import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseHtml, type Html } from './html';

/**
 * Derleme çıktısı (`dist/`). Bu katmanın testleri derlenmiş sayfaları okur; çıktı yoksa ya da
 * kaynaktan eskiyse boş bir klasörde "geçmek" yerine açık bir iletiyle düşerler (bkz.
 * `requireFreshDist`, `vitest.build.config.ts` her koşudan önce çağırır).
 */
export const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
export const DIST = path.join(ROOT, 'dist');

/** Değişince derlemenin de yinelenmesi gereken kaynaklar. */
const SOURCES = ['src', 'integrations', 'public', 'astro.config.ts'];

function newestMtime(target: string): { file: string; mtime: number } {
  const stat = statSync(target);
  if (!stat.isDirectory()) return { file: target, mtime: stat.mtimeMs };
  let newest = { file: target, mtime: 0 };
  for (const entry of readdirSync(target, { recursive: true, encoding: 'utf8' })) {
    const file = path.join(target, entry);
    const mtime = statSync(file).mtimeMs;
    if (mtime > newest.mtime) newest = { file, mtime };
  }
  return newest;
}

/** `dist/` yoksa ya da bir kaynak dosyası derlemeden sonra değiştiyse hata fırlatır. */
export function requireFreshDist(): void {
  const index = path.join(DIST, 'index.html');
  if (!existsSync(index)) {
    throw new Error(
      'dist/ bulunamadı: derleme testleri derlenmiş siteyi okur. Önce `pnpm build`, sonra `pnpm test:dist` çalıştır.',
    );
  }
  const built = statSync(index).mtimeMs;
  for (const source of SOURCES) {
    const target = path.join(ROOT, source);
    if (!existsSync(target)) continue;
    const newest = newestMtime(target);
    if (newest.mtime > built) {
      throw new Error(
        `dist/ eski: ${path.relative(ROOT, newest.file)} son derlemeden sonra değişti. ` +
          'Önce `pnpm build`, sonra `pnpm test:dist` çalıştır.',
      );
    }
  }
}

/** Derlenmiş bütün HTML sayfalarının adresleri (`/`, `/tekrar/`, `/404.html`…). */
export function distUrls(): string[] {
  return readdirSync(DIST, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.html'))
    .map((file) => {
      const url = `/${file.split(path.sep).join('/')}`;
      return url.endsWith('/index.html') ? url.slice(0, -'index.html'.length) : url;
    })
    .sort();
}

/** Adresin derlenmiş HTML kaynağı. */
export function distSource(url: string): string {
  const file = url.endsWith('/') ? path.join(DIST, url, 'index.html') : path.join(DIST, url);
  if (!existsSync(file)) throw new Error(`${url}: dist/ içinde sayfa yok (${path.relative(ROOT, file)})`);
  return readFileSync(file, 'utf8');
}

const parsed = new Map<string, Html>();

/** Adresin ayrıştırılmış sayfası; her sayfa bir kez ayrıştırılır. */
export function distPage(url: string): Html {
  let html = parsed.get(url);
  if (!html) {
    html = parseHtml(distSource(url), url);
    parsed.set(url, html);
  }
  return html;
}

/** `dist/` altındaki herhangi bir dosya (ör. `robots.txt`, `veri/kartlar.json`). */
export function distFile(relative: string): string {
  const file = path.join(DIST, relative);
  if (!existsSync(file)) throw new Error(`dist/${relative} yok`);
  return readFileSync(file, 'utf8');
}
