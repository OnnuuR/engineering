import { formatNumber, formatPressure, joinValue } from '@/lib/format';
import type { QuantityMeta, SimDefinition, SimQuantities } from './types';

/** Bir büyüklüğü birimiyle birlikte Türkçe biçimlendirir. */
export function formatQuantity(meta: QuantityMeta, value: number | boolean | undefined): string {
  if (typeof value !== 'number') return '—';
  if (meta.kind === 'pressure') return joinValue(formatPressure(value));
  return joinValue({ value: formatNumber(value, meta.digits ?? 2, meta.trimZeros), unit: meta.unit ?? '' });
}

export function formatById(sim: SimDefinition, quantities: SimQuantities, id: string): string {
  const meta = sim.quantities[id];
  if (!meta) throw new Error(`${sim.key}: "${id}" adında bir büyüklük yok`);
  return formatQuantity(meta, quantities[id]);
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const TOKEN = /\{\{\s*([A-Za-z][A-Za-z0-9]*)\s*\}\}/g;

/** Metindeki `{{id}}` belirteçlerinin kimlikleri (içerik doğrulaması için). */
export function liveTokens(text: string): string[] {
  return [...text.matchAll(TOKEN)].map((m) => m[1] as string);
}

/**
 * Canlı değer span'ı. Derleme anında, sayfanın verdiği durumla hesaplanan değer
 * yazılır (JS'siz ve arama motorunda gerçek sayı görünür); tarayıcıda
 * `src/scripts/concept-page.ts` aynı biçimlendirmeyle günceller.
 *
 * Bayraklar (doğru/yanlış) reddedilir: `formatQuantity` onları "—" yazar ve
 * metinde anlamsız bir tire kalır. MDX gövdesindeki `<Canli />` de buradan geçer.
 */
export function liveSpan(sim: SimDefinition, quantities: SimQuantities, id: string): string {
  if (sim.quantities[id]?.kind === 'flag') {
    throw new Error(`${sim.key}: "${id}" bir bayrak (doğru/yanlış); metinde canlı değer olarak gösterilemez`);
  }
  const text = formatById(sim, quantities, id);
  return `<span class="live" data-live="${escapeHtml(id)}">${escapeHtml(text)}</span>`;
}

/**
 * İçerik metnini güvenli HTML'e çevirir: metin kaçışlanır, `{{id}}` belirteçleri
 * canlı değer span'larına dönüşür. YAML'daki düz metin alanları için kullanılır.
 */
export function renderLiveText(text: string, sim: SimDefinition, quantities: SimQuantities): string {
  let html = '';
  let cursor = 0;
  for (const match of text.matchAll(TOKEN)) {
    const index = match.index ?? 0;
    html += escapeHtml(text.slice(cursor, index));
    html += liveSpan(sim, quantities, match[1] as string);
    cursor = index + match[0].length;
  }
  return html + escapeHtml(text.slice(cursor));
}
