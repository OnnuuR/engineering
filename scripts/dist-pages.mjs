// Derlenmiş kavram sayfalarının listesi. Ayrılan yerin ölçümü (measure-reserve.mjs) ile telefon sınaması
// (phone-check.mjs) aynı listeyi, aynı bayatlık denetimiyle okur.
import { readdir, readFile, stat } from 'node:fs/promises';

/** Hata iletisiyle çıkmak için: yığın izi yazılmaz. */
export class DistError extends Error {}

const DIST = new URL('../dist/', import.meta.url);
const SRC = new URL('../src/', import.meta.url);

/**
 * Derlenmiş kavram sayfaları, kimlik sırasıyla: `data-concept-root` taşıyan her `index.html`.
 * @returns {Promise<[id: string, path: string][]>}
 */
export async function conceptPages() {
  const files = await readdir(DIST, { recursive: true }).catch(() => {
    throw new DistError('dist/ bulunamadı. Önce `pnpm build` çalıştır.');
  });
  /** @type {Map<string, string>} kimlik -> sayfanın yolu */
  const pages = new Map();
  let oldestBuild = Infinity;
  for (const file of files.map((name) => name.replaceAll('\\', '/')).filter((name) => /(^|\/)index\.html$/.test(name))) {
    const html = await readFile(new URL(file, DIST), 'utf8');
    if (!html.includes('data-concept-root')) continue;
    const id = /data-concept-id="([^"]+)"/.exec(html)?.[1];
    if (!id) throw new DistError(`dist/${file}: kavram sayfasında data-concept-id yok.`);
    if (pages.has(id)) throw new DistError(`${id}: iki sayfa aynı kimliği taşıyor.`);
    pages.set(id, `/${file.replace(/index\.html$/, '')}`);
    oldestBuild = Math.min(oldestBuild, (await stat(new URL(file, DIST))).mtimeMs);
  }
  if (pages.size === 0) throw new DistError('dist/ içinde kavram sayfası yok. Önce `pnpm build` çalıştır.');
  await assertFresh(oldestBuild);
  return [...pages].sort(([a], [b]) => a.localeCompare(b));
}

/**
 * dist/ kaynaktan eskiyse betik bir önceki derlemenin sayfalarını okur ve makul görünen ama yanlış
 * sonuçlar yazardı. Ölçümün çıktısı olan dosyalar hariç, src/ altındaki en yeni dosya derlemeden sonra
 * değiştiyse çalışmayı reddeder.
 */
async function assertFresh(oldestBuild) {
  let newest = { time: 0, name: '' };
  for (const name of await readdir(SRC, { recursive: true })) {
    const path = name.replaceAll('\\', '/');
    if (/^data\/island-reserve(\.json$|\/|$)/.test(path)) continue;
    const info = await stat(new URL(path, SRC));
    if (info.isFile() && info.mtimeMs > newest.time) newest = { time: info.mtimeMs, name: path };
  }
  if (newest.time > oldestBuild) {
    throw new DistError(`dist/ eski: src/${newest.name} derlemeden sonra değişti. Önce \`pnpm build\` çalıştır.`);
  }
}
