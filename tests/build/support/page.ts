import path from 'node:path';
import { getSim } from '@/lib/sim/registry';
import type { SimDefinition, SimParams, SimQuantities } from '@/lib/sim/types';
import { CONCEPTS as SIM_FIXTURES } from '../../e2e/support/concepts';
import { loadConcepts, NOT_TEXT, stringsIn, type ConceptEntry } from './content';

/**
 * İçerik testlerinin ortak yardımcıları: bütün sayfalarda koşan kurallar (`content.test.ts`) ve sayfaya özgü
 * iddialar (`pages/<slug>.test.ts`) aynı ızgarayı, aynı sayı taramasını kullanır.
 */

export const CONCEPTS = loadConcepts();
export const conceptOf = (canonicalId: string): ConceptEntry => {
  const concept = CONCEPTS.find((entry) => entry.data.canonical_id === canonicalId);
  if (!concept) throw new Error(`${canonicalId}: içerik dosyası yok`);
  return concept;
};

/** Okunan ve yapılan çekirdek [s]: canlı anlatımın izleme süresi (`BUDGET.story`) sayılmaz. Sayfa hedefi 420 s'dir. */
export const readingCore = ({ time }: ConceptEntry): number => time.core.seconds - (time.core.contributors.find(({ id }) => id === 'story')?.seconds ?? 0);

/**
 * Sayfaya bağlanan gerçek dünya kartlarının metni, hangi sayfada durursa dursun. "Ayrıntısı" bağı öğrenciyi karttan
 * doğrudan sayfanın kapısına getirir: kapının cevabı bu metinlerde de geçemez.
 */
export const incomingCards = (canonicalId: string): string[] => {
  const texts = CONCEPTS.flatMap(({ data }) => data.applications.filter(({ see }) => see === canonicalId).map(({ description }) => squash(description)));
  if (texts.length === 0) throw new Error(`${canonicalId}: sayfaya bağlanan kart yok`);
  return texts;
};
/**
 * Sayfanın yanında durması gereken test dosyalarının eksikleri ve fazlaları. Yayımlanan her sayfanın fikstürü ve
 * kendi kimliğini anan derleme testi vardır. Taslak derlemede yoktur: fikstürü olamaz, derleme testi isteğe bağlıdır.
 */
export function pageFileProblems(
  concepts: ReadonlyArray<{ file: string; data: { canonical_id: string; status: string } }>,
  fixtureIds: readonly string[],
  tests: ReadonlyArray<{ name: string; source: string }>,
): string[] {
  const testName = (file: string) => `${path.basename(file, '.mdx')}.test.ts`;
  const problems = concepts.flatMap(({ file, data: { canonical_id: id, status } }) => {
    const own = tests.find(({ name }) => name === testName(file));
    const draft = status === 'draft';
    return [
      ...(draft && fixtureIds.includes(id) ? [`${file}: taslağın fikstürü olmaz; fikstür \`status: review\` ile birlikte eklenir`] : []),
      ...(!draft && !fixtureIds.includes(id) ? [`${file}: fikstürü yok`] : []),
      ...(!draft && !own ? [`${file}: derleme testi yok`] : []),
      // Başka sayfanınkinden kopyalanıp kimliği değiştirilmeyen dosya bu sayfada hiçbir şey sınamaz.
      ...(own && !own.source.includes(`'${id}'`) ? [`${file}: derleme testi sayfanın kimliğini anmıyor`] : []),
    ];
  });
  const known = new Set(concepts.map(({ file }) => testName(file)));
  return [...problems, ...tests.filter(({ name }) => !known.has(name)).map(({ name }) => `${name}: sayfası olmayan derleme testi`)];
}
// Sayfanın kendi tanımı: çizim seçeneği bir aralığı yalnızca o sayfada değiştirebilir (fark göstergesinde p₁).
export const simOf = (concept: ConceptEntry): SimDefinition => getSim(concept.data.sim?.component ?? '', concept.data.sim?.view);

/** "Sıra sende" alanının modelden okuduğu büyüklük; simülasyonlu sayfada zorunludur (içerik doğrulayıcı). */
export const quantityOf = (field: { id: string; quantity?: string }): string => {
  if (field.quantity === undefined) throw new Error(`worked.faded.${field.id}: quantity yok`);
  return field.quantity;
};

type PresetEntry = NonNullable<ConceptEntry['data']['sim']>['presets'][number];

/**
 * Hazır ayarın tıklandığında varabildiği durumlar. Hazır ayar o anki duruma yama olarak uygulanır ve
 * yalnızca sayfadaki bir kontrolü atlayabilir (içerik doğrulayıcı): atladığı her parametrenin her değeri
 * (sayısalın kaydırıcı ızgarası, seçeneğin her seçeneği) açılış durumuna yazılır, hazır ayar onun üstüne
 * uygulanır. Her parametreyi veren hazır ayarın tek durumu vardır.
 */
export const presetStates = (sim: SimDefinition, defaults: SimParams, preset: PresetEntry): SimParams[] => {
  let previous: SimParams[] = [defaults];
  for (const meta of sim.params) {
    if (Object.hasOwn(preset.values, meta.id)) continue;
    previous = previous.flatMap((state) => {
      const values =
        meta.kind === 'choice'
          ? meta.options.map((option) => option.value)
          : meta.kind === 'toggle'
            ? [false, true]
            : gridOf(sim.range(meta.id, state));
      return values.map((value) => sim.normalize({ [meta.id]: value }, state));
    });
  }
  return previous.map((state) => sim.normalize(preset.values, state));
};

/** Kaydırıcının bütün adımları, kayan nokta artığı temizlenmiş. */
export const gridOf = ({ min, max, step }: { min: number; max: number; step: number }): number[] =>
  Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => Math.round((min + i * step) * 1e6) / 1e6);

/** Boşlukları tek tipe indirir: bölünemez ve dar boşluklar da boşluktur. */
export const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();

/** MDX gövdesinin düz metni: formüller (`$…$`), bileşen etiketleri ve yorumlar çıkarılmış. */
export function bodyProse(body: string): string {
  return body
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, ' ')
    .replace(/\$\$[\s\S]*?\$\$/g, ' ')
    .replace(/\$[^$\n]*\$/g, ' ')
    .replace(/<[^>]+>/g, ' ');
}

/** Sayfanın kendi LaTeX'i: formül alanları ve gövdedeki `$…$`. */
export const latexOf = ({ raw, body }: ConceptEntry): string =>
  [
    ...stringsIn(raw).flatMap(({ at, text }) => (/latex(?:Narrow)?$/.test(at) ? [text] : [])),
    ...Array.from(body.matchAll(/\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g), ([, block, inline]) => block ?? inline ?? ''),
  ].join('\n');

/**
 * Sayfanın öğrenciye yazdıkları, kaynaktaki yazımıyla: ön bilgi, gövde, kartlar, yanılgılar ve simülasyonun kaydırıcılarda ve
 * tabloda çıkan adları. Şemadan geçmemiş hâli okunur: şema meta açıklamasındaki `T_L`yi "TL" yapar.
 */
export const writtenTexts = (concept: ConceptEntry): string[] => [
  ...[concept.raw, concept.cardsRaw, ...concept.misconceptions.map(({ raw }) => raw)].flatMap((raw) =>
    stringsIn(raw).flatMap(({ at, text }) => (NOT_TEXT.test(at) ? [] : [text])),
  ),
  // MDX'te süslü parantez kaçışla yazılır: `σ_\{x′\}`.
  bodyProse(concept.body).replace(/\\([{}])/g, '$1'),
  ...(concept.data.sim ? stringsIn(simOf(concept)).flatMap(({ at, text }) => (/(?:^|\.)(?:label|symbol|hint|note)$/.test(at) ? [text] : [])) : []),
];

/** Ondalık virgülle sabit basamak. */
export const comma = (value: number, digits: number) => value.toFixed(digits).replace('.', ',');

/** Sayfanın öğrenciye yazdığı düz metin alanları (kimlikler, koşullar, parametre değerleri ve formüller dışında). */
export const PROSE_KEY =
  /(?:^|\.)(?:title|seo_title|description|hook|prompt|label|feedback|goal|short|hint|success|note|text|condition|why|intro|claim|whyWrong|explanation|front|back|selfExplainPrompt)$|^assumptions\[\d+\]$/;

/** Kart dosyasında metin olmayan alanlar: kimlikler, doğru seçeneğin kimliği, kart türü, yanılgı bağı. */
export const CARD_KEY = /(?:^|\.)(?:id|correct|kind|type|misconception)$/;

/** Modelin büyüklük olarak yazmadığı, elle sınanan sayılar: her sayfanınki kendi fikstüründe. */
const UNMODELED = SIM_FIXTURES.flatMap(({ id, unmodeled = [] }) => unmodeled.map(({ at, token }) => ({ where: `${id} ${at}`, token })));

/**
 * Metindeki sabit sayılar: modelin bir durumda yazdıkları (`matched`) ve hiçbir durumda yazmadıkları
 * (`missing`). Sayının ardından birim geliyorsa aynı birimli büyüklüklerle, "N katı", "oranı N" ya da
 * "≈ N" ise birimsiz büyüklüklerle karşılaştırılır; metnin yazdığı basamağa yuvarlanmış değer eşit
 * olmalıdır ("yaklaşık 29 kN" = 29,43 kN). "N litre", bir saniyede geçen hacimdir ("her saniye 2 litre"):
 * L/s birimli büyüklüklerle karşılaştırılır; sayfalar litreyi yalnızca böyle yazar. Birimsiz çıplak sayılar (ör. "1000 × 9,81 × 6") ve sözle
 * yazılan kesirler ("üçte bir") taranmaz; sayfaya özgü olanlar sayfanın kendi dosyasında elle sınanır.
 * Fikstürün `unmodeled` alanı modelin yazmadığı sayıları adıyla verir; onlar `matched`a yazılır. `matched` taramanın boş geçmediğini
 * gösterir: bağ karakteri ya da birim listesi değişip kalıp hiçbir sayıyı tutmazsa `missing` de boş kalırdı.
 */
export function scanNumbers(
  sim: SimDefinition,
  states: SimQuantities[],
  text: string,
  where: string,
): { matched: string[]; missing: string[] } {
  const units = [
    ...new Set(
      [...Object.values(sim.quantities), ...sim.params]
        .map((meta) => ('unit' in meta ? meta.unit : undefined))
        .filter((unit): unit is string => Boolean(unit)),
    ),
    'Pa',
    'kPa',
    'MPa',
    'litre',
  ].sort((a, b) => b.length - a.length);
  const escaped = units.map((unit) => unit.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')).join('|');
  const withUnit = new RegExp(`(\\d+(?:,\\d+)?)\\u202f(${escaped})(?!\\p{L})`, 'gu');
  const ratio = /(\d+(?:,\d+)?)\u00a0katı|oranı (\d+(?:,\d+)?)|≈\u00a0(\d+(?:,\d+)?)(?![\d\u202f])/gu;

  const decimals = (token: string) => token.split(',')[1]?.length ?? 0;
  const round = (value: number, digits: number) => Math.round(value * 10 ** digits) / 10 ** digits;
  const toPascal: Record<string, number> = { Pa: 1, kPa: 1000, MPa: 1e6 };
  const matches = (token: string, unit: string | undefined): boolean => {
    const value = Number(token.replace(',', '.'));
    const digits = decimals(token);
    return states.some((state) =>
      Object.entries(sim.quantities).some(([id, meta]) => {
        const raw = state[id];
        if (typeof raw !== 'number' || meta.kind === 'flag') return false;
        if (unit === undefined) return meta.unit === undefined && round(raw, digits) === value;
        if (meta.kind === 'pressure') return unit in toPascal && round(raw / toPascal[unit]!, digits) === value;
        if (unit === 'litre') return meta.unit === 'L/s' && round(raw, digits) === value;
        return meta.unit === unit && round(raw, digits) === value;
      }),
    );
  };

  const exceptions = UNMODELED.filter((exception) => where.startsWith(exception.where)).map((exception) => exception.token);
  const matched: string[] = [];
  const missing: string[] = [];
  for (const match of text.matchAll(withUnit)) {
    const token = `${match[1]} ${match[2]}`;
    (exceptions.includes(token) || matches(match[1]!, match[2]) ? matched : missing).push(token);
  }
  for (const match of text.matchAll(ratio)) {
    const number = match[1] ?? match[2] ?? match[3] ?? '';
    const token = match[0].replace(/\s/g, ' ');
    (exceptions.includes(token) || matches(number, undefined) ? matched : missing).push(token);
  }
  return { matched, missing };
}
