// `pnpm reserve` komutunun saf yarısı: bayraklar, hangi sayfanın ölçüleceği ve ölçüm dosyasının biçimi.
// Tarayıcı istemez; tests/unit/reserve-pages.test.ts sınar.
import { parseArgs } from 'node:util';

/** Hata iletisiyle çıkmak için: yığın izi yazılmaz. */
export class MeasureError extends Error {}

/**
 * Komut satırının işi: `missing` (bayraksız), `page` (bir sayfa), `all` ya da `check`. `--check` tek başına bütün
 * sayfaları, `--page` ile yalnızca o sayfayı denetler; başka bayraklar birlikte verilemez.
 * @param {string[]} args
 * @returns {{ mode: 'missing' | 'page' | 'all' | 'check', page?: string }}
 */
export function modeOf(args) {
  let values;
  try {
    ({ values } = parseArgs({ args, options: { page: { type: 'string' }, all: { type: 'boolean' }, check: { type: 'boolean' } } }));
  } catch (error) {
    throw new MeasureError(error instanceof Error ? error.message : String(error));
  }
  const { page, all, check } = values;
  if (all && (check || page !== undefined)) throw new MeasureError('--all, --page ya da --check ile birlikte verilemez.');
  if (page !== undefined) return { mode: check ? 'check' : 'page', page };
  return { mode: all ? 'all' : check ? 'check' : 'missing' };
}

/** Sayfa adresinin son parçası: "/makine/…/mohr-dairesi/" -> "mohr-dairesi". */
const slugOf = (path) => path.split('/').filter(Boolean).at(-1);

/**
 * Ölçülecek sayfalar. Bayraksız koşu yalnızca dosyası olmayanları seçer: yeniden ölçüm yük altında
 * birkaç rem oynayabilir ve öbür sayfaların değerlerini nedensiz değiştirirdi.
 * @param {ReturnType<typeof modeOf>} mode
 * @param {[id: string, path: string][]} pages derlenmiş kavram sayfaları
 * @param {readonly string[]} stored dosyası olan kavramların kimlikleri
 * @returns {[id: string, path: string][]}
 */
export function pagesToMeasure({ mode, page }, pages, stored) {
  if (mode === 'missing') return pages.filter(([id]) => !stored.includes(id));
  if (page === undefined) return pages;
  const found = pages.filter(([id, path]) => id === page || slugOf(path) === page);
  if (found.length === 1) return found;
  throw new MeasureError(
    found.length === 0
      ? `"${page}" adlı kavram sayfası yok. Sayfalar: ${pages.map(([, path]) => slugOf(path)).join(', ')}`
      : `"${page}" birden çok sayfanın adı; kimliğini ver: ${found.map(([id]) => id).join(', ')}`,
  );
}

/** Sayı dizileri tek satırda yazılır: dosyada her ada bir satır, her kademe bir sütundur. */
export function serialize(data) {
  const json = JSON.stringify(data, null, 2);
  return `${json.replace(/\[[^[\]{}]+\]/g, (list) => list.replace(/\s+/g, ' ').replace('[ ', '[').replace(' ]', ']'))}\n`;
}
