import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { isWithinTolerance, parseUserNumber } from '@/lib/format';
import { formatById } from '@/lib/sim/display';
import { G } from '@/lib/physics/constants';
import { HYDRO_BASE_AREA_M2 } from '@/lib/sim/hydrostatic.sim';
import { getSim } from '@/lib/sim/registry';
import { evaluateConditions } from '@/lib/sim/conditions';
import { modelState } from '@/lib/sim/validity';
import type { SimDefinition, SimParams, SimQuantities } from '@/lib/sim/types';
import { loadConcepts, loadMisconceptions, stringsIn, type ConceptEntry } from './support/content';
import { ROOT } from './support/dist';

/**
 * Gerçek içeriğin, şemanın tek tek alanlara bakarak göremediği kuralları: elle yazılmış metnin
 * biçimi (değer-birim bağı, tire), giriş cümlesinin tahmin kapısını boşa çıkarmaması ve metindeki
 * sabit sayıların fizik modelinin o durumda verdiği sayılar olması. Bütün sayfalarda koşar; sayfaya
 * özgü iddialar en altta, sayfanın kimliğiyle durur.
 */

const BERNOULLI = 'me.fluid-mechanics.bernoulli.bernoulli-equation';
const HIDROSTATIK = 'me.fluid-mechanics.fluid-statics.hydrostatic-pressure';
const SUREKLILIK = 'me.fluid-mechanics.kinematics.continuity';
const UC_BASINC = 'me.fluid-mechanics.bernoulli.three-pressures';

const CONCEPTS = loadConcepts();
const conceptOf = (canonicalId: string): ConceptEntry => {
  const concept = CONCEPTS.find((entry) => entry.data.canonical_id === canonicalId);
  if (!concept) throw new Error(`${canonicalId}: içerik dosyası yok`);
  return concept;
};
const simOf = (concept: ConceptEntry): SimDefinition => getSim(concept.data.sim?.component ?? '');

/** Boşlukları tek tipe indirir: bölünemez ve dar boşluklar da boşluktur. */
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();

/** Satır sonunda sayısından ayrılmaması gereken birimler (`tieUnits` ile aynı liste). */
const PLAIN_UNIT = /\d (?:[kMG]?Pa|bar|atm|mmHg|k?N(?:\/m³)?|kg\/m³|m\/s²?|[ckm]?m[²³]?|ton|litre|L(?:\/s)?)(?!\p{L})/u;
const PLAIN_MULTIPLE = /\d katı(?:na|yla|ndan|dır)?(?!\p{L})/u;
const PLAIN_COMPARISON = /\S [=≈<>≤≥] \d/;

/**
 * Şemadan bağlanmadan geçen alanlar. Başlık, SEO başlığı, açıklama ve giriş cümlesi `<title>` ve
 * meta etiketlerine de gider (bkz. `src/content.config.ts`); formüller KaTeX'tir.
 */
const UNTIED_FIELDS = /^(?:title|seo_title|description|hook)$|latex(?:Narrow)?$/;
/** Tire taramasının dışındaki alanlar: formüller KaTeX'tir, kimlikler ve adresler metin değildir. */
const NOT_PROSE = /latex(?:Narrow)?$|(?:^|\.)(?:url|canonical_id|short_id)$/;

/** Her içerik dosyasının şemadan geçmiş dizgeleri, dosyası ve yoluyla. */
function contentStrings(): Array<{ file: string; at: string; text: string }> {
  const concepts = CONCEPTS.flatMap((concept) => [
    ...stringsIn(concept.data).map((entry) => ({ file: concept.file, ...entry })),
    ...stringsIn(concept.cards).map((entry) => ({ file: concept.cardsFile, ...entry })),
  ]);
  const misconceptions = loadMisconceptions().flatMap((entry) =>
    stringsIn(entry.data).map((item) => ({ file: entry.file, ...item })),
  );
  return [...concepts, ...misconceptions];
}

/** MDX gövdesinin düz metni: formüller (`$…$`), bileşen etiketleri ve yorumlar çıkarılmış. */
function bodyProse(body: string): string {
  return body
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, ' ')
    .replace(/\$\$[\s\S]*?\$\$/g, ' ')
    .replace(/\$[^$\n]*\$/g, ' ')
    .replace(/<[^>]+>/g, ' ');
}

describe('elle yazılmış metnin biçimi', () => {
  it('değer ile birimi, katsayı ve karşılaştırma işleci sayısından satır sonunda ayrılmaz', () => {
    // İçerik dosyalarında sıradan boşlukla yazılır ("≈ 0,5 kPa"); şema bağlar. Bağlamadan geçen bir
    // alana (ör. kartlardaki `selfExplainPrompt`) yazılan değer-birim çifti de burada yakalanır.
    const loose = contentStrings()
      .filter(({ at }) => !UNTIED_FIELDS.test(at))
      .filter(({ text }) => PLAIN_UNIT.test(text) || PLAIN_MULTIPLE.test(text) || PLAIN_COMPARISON.test(text))
      .map(({ file, at, text }) => `${file} ${at}: ${text}`);
    expect(loose).toEqual([]);
  });

  it('MDX gövdesinde değer ile birim, katsayı ve karşılaştırma işleci sıradan boşlukla ayrılmaz', () => {
    // Gövde ("Ne oluyor?") şemadan geçmez, `tieUnits` onu bağlamaz; derlenmiş sayfanın taraması da
    // `#aciklama`yı dışarıda bırakır (dist.test.ts, `authoredText`). Gövdeye yeni yazılan "5 kPa" bu
    // yüzden yalnızca burada yakalanır. Bağ elle yazılır (U+202F dar bölünemez boşluk; işleçte U+00A0).
    const loose = CONCEPTS.flatMap((concept) =>
      (bodyProse(concept.body).match(/[^.!?\n]+/g) ?? []).flatMap((sentence) =>
        [PLAIN_UNIT, PLAIN_MULTIPLE, PLAIN_COMPARISON].flatMap((pattern) =>
          [...sentence.matchAll(new RegExp(pattern.source, `${pattern.flags}g`))].map(
            (match) => `${path.basename(concept.file)}: ${squash(sentence)}: ${match[0]}`,
          ),
        ),
      ),
    );
    expect(loose).toEqual([]);
  });

  it('şemanın bağladığı metin bağlı birimleri gerçekten taşır', () => {
    // Bağ bozulursa (ör. `tieUnits` boşluğu değiştirmezse) yukarıdaki tarama sıradan boşluğu bulur;
    // burada da bağın kendisi aranır: her sayfanın metninde en az bir bağlı değer-birim çifti vardır.
    for (const concept of CONCEPTS) {
      const text = stringsIn(concept.data).concat(stringsIn(concept.cards)).map((entry) => entry.text).join('\n');
      expect(text, concept.file).toMatch(/\d\u202f(?:[kMG]?Pa|bar|atm|k?N|kg\/m³|m\/s²?|[ckm]?m[²³]?|ton|litre)(?!\p{L})/u);
    }
  });

  it('içerik dosyalarında uzun tire ve kısa tire yoktur', () => {
    const dashed = [
      ...contentStrings()
        .filter(({ at }) => !NOT_PROSE.test(at))
        .filter(({ text }) => /[–—]/.test(text))
        .map(({ file, at, text }) => `${file} ${at}: ${text}`),
      ...CONCEPTS.flatMap((concept) =>
        (bodyProse(concept.body).match(/[^.!?\n]*[–—][^.!?\n]*/g) ?? []).map((sentence) => `${concept.file}: ${sentence}`),
      ),
    ];
    expect(dashed).toEqual([]);
  });

  it('oran "saniyede" ile iki kez söylenmez ("saniyede 2 L/s", "saniyede {{q}}")', () => {
    // L/s ve m/s zaten "saniyede"dir; ikisi yan yana bir profesörün kırmızı kalemle düzelteceği tekrardır.
    // Canlı değerin birimi simülasyonun tanımından okunur. "saniyede 2 litre" doğrudur.
    const rate = (unit: string | undefined) => unit !== undefined && /\/s$/.test(unit);
    const twice = (text: string, sim: SimDefinition | null): string[] =>
      [...text.matchAll(/(?:saniyede|her saniye)\s+(?:(\d+(?:,\d+)?\s*\S+)|\{\{\s*(\w+)\s*\}\}|<Canli id="(\w+)")/gu)]
        .filter(([, value, token, tag]) =>
          value !== undefined ? /\/s(?!\p{L})/u.test(value) : rate(sim?.quantities[(token ?? tag)!]?.unit),
        )
        .map(([match]) => match);
    const found = [
      ...CONCEPTS.flatMap((concept) => {
        const sim = concept.data.sim ? simOf(concept) : null;
        return [...stringsIn(concept.data), ...stringsIn(concept.cards), { at: 'body', text: concept.body }].flatMap(({ at, text }) =>
          twice(text, sim).map((match) => `${concept.file} ${at}: ${match}`),
        );
      }),
      ...loadMisconceptions().flatMap((entry) =>
        stringsIn(entry.data).flatMap(({ at, text }) => twice(text, null).map((match) => `${entry.file} ${at}: ${match}`)),
      ),
    ];
    expect(found).toEqual([]);
  });

  it('simülasyonların, adaların ve şablonların öğrenciye yazdığı metinde uzun tire ve kısa tire yoktur', () => {
    // Uyarılar, ipuçları, etiketler ve tablo adları simülasyon tanımlarında, görünümlerinde, adalarda
    // ve sayfa şablonlarında yazılır; bir kısmı yalnızca tarayıcıda, bir durumda görünür.
    // Yorumlar taranmaz. Var olmayan değer için yazılan tek başına "—" işareti (`formatQuantity`)
    // metin değil, boş hücrenin işaretidir; yalnızca o tek karakterlik dizge atlanır.
    const directories = ['src/lib', 'src/components', 'src/pages', 'src/layouts', 'src/scripts'];
    const dashed: string[] = [];
    for (const directory of directories) {
      for (const name of readdirSync(path.join(ROOT, directory), { recursive: true, encoding: 'utf8' })) {
        if (!/\.(ts|svelte|astro)$/.test(name)) continue;
        const file = path.join(directory, name);
        const code = readFileSync(path.join(ROOT, file), 'utf8')
          .replace(/\/\*[\s\S]*?\*\//g, ' ')
          .replace(/<!--[\s\S]*?-->/g, ' ')
          .replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1')
          .replace(/(['"`])—\1/g, "''");
        for (const line of code.split('\n')) if (/[–—]/.test(line)) dashed.push(`${file}: ${line.trim()}`);
      }
    }
    expect(dashed).toEqual([]);
  });
});

/**
 * Giriş cümlesinin taşımaması gereken sözcükler: kapının seçeneklerindeki cevap sözcükleri. Her
 * sayfada seçeneklerin beş harften uzun sözcüklerinin kökü (ilk beş harf) aranır; elle seçilmiş
 * sözcükler ve cümlenin kurduğu soru aşağıdaki tabloda, sayfanın kimliğiyle durur.
 */
const LEDE: Readonly<Record<string, { forbidden: readonly string[]; asks: string }>> = {
  [BERNOULLI]: { forbidden: ['artar', 'azalır', 'değişmez', 'düşer'], asks: 'basıncına ne olur?' },
  [HIDROSTATIK]: { forbidden: ['ağırlı', 'miktar', 'şekl', 'şekil', 'yüksek', 'derin', 'kalın'], asks: 'aynı kısa bağıntı' },
  // Doğru cevabın sözcükleri: debi aynı kalır, su hızlanır.
  [SUREKLILIK]: { forbidden: ['aynı', 'eşit', 'değiş', 'korun', 'hızlan', 'dört'], asks: 'ne kadar su geçer' },
  // Doğru cevap (aynı yükseklikte) ve yanlış seçeneklerin yeri (boğaz); giriş cümlesi iki tüpü anar, kesitleri değil.
  [UC_BASINC]: { forbidden: ['aynı', 'eşit', 'yüksek', 'boğaz'], asks: 'neyi okur' },
};

describe.each(CONCEPTS.map((concept) => [concept.file, concept] as const))('%s', (_file, concept) => {
  it('giriş cümlesi tahmin sorusunun cevabını önceden söylemez', () => {
    // Cevabı okuyan öğrenci tahmin etmez, tekrar eder; gösteriyi akılda tutan şaşkınlık da oluşmaz.
    const lede = squash(concept.data.hook).toLocaleLowerCase('tr');
    const stems = concept.data.predict.options.flatMap((option) =>
      (option.label.toLocaleLowerCase('tr').match(/\p{L}{5,}/gu) ?? []).map((word) => word.slice(0, 5)),
    );
    expect(stems.length).toBeGreaterThan(0);
    for (const stem of stems) expect(lede, stem).not.toContain(stem);
    const own = LEDE[concept.data.canonical_id];
    if (own) {
      expect(own.forbidden.length).toBeGreaterThan(0);
      for (const verdict of own.forbidden) expect(lede, verdict).not.toContain(verdict);
      // Cümle yine de soruyu kurar ve cevabı kapıya bırakır.
      expect(lede).toContain(own.asks);
    }
  });

  it('hazır ayarların açıklamalarındaki sayılar, simülasyonun o ayarda gösterdikleridir', () => {
    const sim = simOf(concept);
    const config = concept.data.sim!;
    const defaults = sim.normalize(config.defaults);
    for (const [index, preset] of config.presets.entries()) {
      if (!preset.description) continue;
      const solved = sim.solve(sim.normalize(preset.values, defaults));
      const where = `sim.presets[${index}].description`;
      const { matched, missing } = scanNumbers(sim, [solved], preset.description, `${concept.data.canonical_id} ${where}`);
      expect(missing, where).toEqual([]);
      // Rakam taşıyan açıklamada tarama en az bir sayıyı tutar; hiçbirini tutmayan kalıp boş liste verir.
      if (/\d/.test(preset.description)) expect(matched, where).not.toEqual([]);
    }
  });

  it('tahmin kapısının sorusu, seçenekleri ve açıklamaları modelin sayılarını yazar', () => {
    // Soru iki depoyu karşılaştırır: biri varsayılan durum, öteki gösterinin bittiği durum.
    const sim = simOf(concept);
    const config = concept.data.sim!;
    const defaults = sim.normalize(config.defaults);
    const shown = config.demo ? sim.normalize({ [config.demo.param]: config.demo.to }, defaults) : defaults;
    const states = [sim.solve(defaults), sim.solve(shown)];
    const { predict } = concept.data;
    const texts = [
      { at: 'predict.prompt', text: predict.prompt },
      ...predict.options.flatMap((option, index) => [
        { at: `predict.options[${index}].label`, text: option.label },
        { at: `predict.options[${index}].feedback`, text: option.feedback },
      ]),
    ];
    for (const { at, text } of texts) {
      const { matched, missing } = scanNumbers(sim, states, text, `${concept.data.canonical_id} ${at}`);
      expect(missing, at).toEqual([]);
      if (/\d/.test(text)) expect(matched, at).not.toEqual([]);
    }
  });

  it('"Sıra sende" ve quizin sayısal cevapları modelden gelir; modelin yazdığı cevap kabul edilir', () => {
    const sim = simOf(concept);
    const { faded } = concept.data.worked;
    const solved = sim.solve(faded.given);
    for (const field of faded.fields) {
      const answer = solved[field.quantity];
      expect(typeof answer === 'number' && Number.isFinite(answer), field.id).toBe(true);
      const printed = parseUserNumber(formatById(sim, solved, field.quantity).replace(/[^\d,.−-]/g, ''));
      expect(printed !== null && isWithinTolerance(printed, answer as number, field.tolerance), field.id).toBe(true);
    }
    for (const item of concept.cards.quiz) {
      if (item.type !== 'numeric' || 'value' in item.answer || item.answer.given === 'live') continue;
      const value = sim.solve(item.answer.given)[item.answer.quantity];
      expect(typeof value === 'number' && Number.isFinite(value), item.id).toBe(true);
    }
  });
});

/**
 * Metindeki sabit sayılar: modelin bir durumda yazdıkları (`matched`) ve hiçbir durumda yazmadıkları
 * (`missing`). Sayının ardından birim geliyorsa aynı birimli büyüklüklerle, "N katı", "oranı N" ya da
 * "≈ N" ise birimsiz büyüklüklerle karşılaştırılır; metnin yazdığı basamağa yuvarlanmış değer eşit
 * olmalıdır ("yaklaşık 29 kN" = 29,43 kN). "N litre", bir saniyede geçen hacimdir ("her saniye 2 litre"):
 * L/s birimli büyüklüklerle karşılaştırılır; sayfalar litreyi yalnızca böyle yazar. Birimsiz çıplak sayılar (ör. "1000 × 9,81 × 6") ve sözle
 * yazılan kesirler ("üçte bir") taranmaz; sayfaya özgü olanlar aşağıda elle sınanır. `EXCEPTIONS`
 * taranmayan sayıları adıyla verir; onlar `matched`a yazılır. `matched` taramanın boş geçmediğini
 * gösterir: bağ karakteri ya da birim listesi değişip kalıp hiçbir sayıyı tutmazsa `missing` de boş kalırdı.
 */
function scanNumbers(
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

  const exceptions = EXCEPTIONS.filter((exception) => where.startsWith(exception.where)).map((exception) => exception.token);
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

/** Modelin büyüklük olarak yazmadığı, elle sınanan sayılar. */
const EXCEPTIONS: ReadonlyArray<{ where: string; token: string; why: string }> = [
  {
    where: `${HIDROSTATIK} sim.presets[2].description`,
    token: '2 katı',
    why: 'Üst bölümün kesitinin tabana oranı (A₂/A₁); simülasyon bunu büyüklük olarak yazmaz. Aşağıda elle sınanır.',
  },
  // Kapının iki yanlış seçeneği iki yanlış kuralın sayısıdır; model onları yazmaz. Aşağıda elle sınanır.
  { where: `${SUREKLILIK} predict.options[0].label`, token: '0,5 litre', why: 'Debi alanla küçülseydi: 2 × 5/20.' },
  { where: `${SUREKLILIK} predict.options[2].label`, token: '8 litre', why: 'Debi hızla büyüseydi: 2 × 4.' },
];

describe('sayfaya özgü iddialar', () => {
  it('Hidrostatik: hazır ayarların andığı oran ve kesir modelin verdiğidir', () => {
    const concept = conceptOf(HIDROSTATIK);
    const sim = simOf(concept);
    const presets = new Map(concept.data.sim!.presets.map((preset) => [preset.id, preset]));
    // "Üst bölüm tabanın 2 katı genişlikte."
    const reservoir = presets.get('genis-hazne')!;
    expect(reservoir.description).toContain('2\u00a0katı genişlikte');
    expect(Number(reservoir.values.a2) / HYDRO_BASE_AREA_M2).toBe(2);
    // "Benzin, 8 m. Taban basıncı 6 m suyunkiyle aynı": 58,86 kPa (gösterge). "Aynı yükseklikteki su
    // üçte bir daha fazla basınç yapar": 78,48 / 58,86 = 4/3.
    const tank = presets.get('yakit-tanki')!;
    expect(tank.description).toContain('üçte bir daha fazla');
    expect(tank.values).toMatchObject({ fluid: 'gasoline', h: 8 });
    const gasoline = sim.solve(tank.values);
    const water = sim.solve({ ...tank.values, fluid: 'water' });
    expect(squash(formatById(sim, gasoline, 'pBottom'))).toBe('58,86 kPa');
    expect(squash(formatById(sim, water, 'pBottom'))).toBe('78,48 kPa');
    expect(squash(formatById(sim, sim.solve({ fluid: 'water', h: 6, a2: 2 }), 'pBottom'))).toBe('58,86 kPa');
    expect((water.pBottom as number) / (gasoline.pBottom as number)).toBeCloseTo(4 / 3, 12);
    // "Depo ve ince boru" ile "Geniş hazne"nin sayılarını yalnızca genel tarama sınar; taramanın onları
    // gerçekten tuttuğu burada adıyla yazılır (eski uçtan uca test her birini ayrı ayrı arardı).
    const defaults = sim.normalize(concept.data.sim!.defaults);
    const scanned = (id: string) => {
      const preset = presets.get(id)!;
      const solved = sim.solve(sim.normalize(preset.values, defaults));
      const index = concept.data.sim!.presets.indexOf(preset);
      return scanNumbers(sim, [solved], preset.description!, `${HIDROSTATIK} sim.presets[${index}].description`);
    };
    expect(scanned('ince-boru')).toEqual({ matched: ['12 m', '4,2 ton', '235,44 kN'], missing: [] });
    expect(scanned('genis-hazne')).toEqual({ matched: ['22 ton', '215,82 kN', '117,72 kN', '2 katı'], missing: [] });
  });

  it('Hidrostatik: gösteri sonunda kapının açıklaması tablonun sayılarını verir; soru ağırlığı yuvarlak verir', () => {
    const concept = conceptOf(HIDROSTATIK);
    const sim = simOf(concept);
    const config = concept.data.sim!;
    const shown = sim.solve(sim.normalize({ [config.demo!.param]: config.demo!.to }, sim.normalize(config.defaults)));
    expect(squash(formatById(sim, shown, 'stepForce'))).toBe('88,29 kN');
    expect(squash(formatById(sim, shown, 'forceRatio'))).toBe('4,00');
    expect(squash(formatById(sim, shown, 'mass'))).toBe('3 ton');
    // Kapının doğru seçeneğinin açıklaması: taban basıncı, tabandaki kuvvet ve tavanın karşıladığı fark.
    const correct = concept.data.predict.options.find((option) => option.correct)!;
    const feedback = squash(correct.feedback);
    for (const id of ['pBottom', 'force', 'stepForce']) expect(feedback, id).toContain(squash(formatById(sim, shown, id)));
    // Kapının sorusu ağırlığı yuvarlak verir: "yaklaşık 29 kN" ve "yaklaşık 118 kN".
    expect(Math.round(shown.weight as number)).toBe(29);
    expect(Math.round(shown.force as number)).toBe(118);
  });

  it('Hidrostatik "Sıra sende": g = 10 ile bulunan sonuç kabul edilir, kuvvet yerine ağırlık edilmez', () => {
    const concept = conceptOf(HIDROSTATIK);
    const sim = simOf(concept);
    const { faded } = concept.data.worked;
    const solved = sim.solve(faded.given);
    const [force, weight] = faded.fields;
    const accepts = (field: typeof force, raw: string) =>
      isWithinTolerance(parseUserNumber(raw)!, solved[field!.quantity] as number, field!.tolerance);
    // 750 × 9,81 × 10 × 2 = 147,15 kN; g = 10 ile 150 kN (%1,9 fazla) kabul edilir.
    expect(squash(formatById(sim, solved, force!.quantity))).toBe('147,15 kN');
    expect(accepts(force, '150')).toBe(true);
    // Kuvvet yerine benzinin ağırlığını (27,96 kN) yazan öğrenci geçmez.
    expect(accepts(force, '27,96')).toBe(false);
    expect(squash(formatById(sim, solved, weight!.quantity))).toBe('27,96 kN');
    expect(accepts(weight, '27.9')).toBe(true);
  });

  it('Hidrostatik quizin sabit maddesi: 4 atm de 3,9 atm de kabul edilir', () => {
    // q3: (101,325 + 3 × 98,1) / 101,325 = 3,9 atm; "yaklaşık 4" de kabul edilir.
    const item = conceptOf(HIDROSTATIK).cards.quiz.find((entry) => entry.id === 'q3');
    if (item?.type !== 'numeric' || !('value' in item.answer)) throw new Error('q3 sabit değerli sayısal madde olmalı');
    for (const raw of ['4', '3,9']) expect(isWithinTolerance(parseUserNumber(raw)!, item.answer.value, item.tolerance), raw).toBe(true);
  });

  it('Süreklilik: kapının üç seçeneği üç kuralın sayısıdır; açıklamalar nedeni söyler', () => {
    const concept = conceptOf(SUREKLILIK);
    const sim = simOf(concept);
    const config = concept.data.sim!;
    const shown = sim.solve(sim.normalize({ [config.demo!.param]: config.demo!.to }, sim.normalize(config.defaults)));
    // Soru gösterinin vardığı boruyu anlatır: 20 cm²'den 5 cm²'ye, girişte 2 L/s.
    expect([shown.a1, shown.a2, shown.q]).toEqual([20, 5, 2]);
    const { predict } = concept.data;
    const label = (id: string) => squash(predict.options.find((option) => option.id === id)!.label);
    // Debi alanla küçülseydi 2 × 5/20; korunursa A₂·v₂; hızla büyüseydi 2 × v₂/v₁.
    const litres = (value: number) => `${String(value).replace('.', ',')} litre`;
    expect(label('az')).toBe(litres(((shown.q as number) * (shown.a2 as number)) / (shown.a1 as number)));
    expect(label('ayni')).toBe(litres(Math.round((shown.q2 as number) * 1e9) / 1e9));
    expect(label('cok')).toBe(litres((shown.q as number) * (shown.velRatio as number)));
    expect(predict.options.find((option) => option.correct)?.id).toBe('ayni');
    // "litre" bir saniyede geçen hacim olarak taranır: doğru seçenek modelle tutar, ötekiler istisnadır.
    const scan = (index: number) =>
      scanNumbers(sim, [shown], predict.options[index]!.label, `${SUREKLILIK} predict.options[${index}].label`);
    expect([0, 1, 2].map(scan)).toEqual([
      { matched: ['0,5 litre'], missing: [] },
      { matched: ['2 litre'], missing: [] },
      { matched: ['8 litre'], missing: [] },
    ]);
    // Açıklama sonucu yinelemez, nedenini verir: su birikemez ve sıkışmaz (az, aynı); hız dört kat, kesit
    // dörtte bir, çarpım değişmez (çok).
    const feedback = (id: string) => squash(predict.options.find((option) => option.id === id)!.feedback);
    for (const id of ['az', 'ayni']) expect(feedback(id), id).toMatch(/birikemez ve sıkışmaz.*dört kat/);
    expect(feedback('cok')).toMatch(/dört kat hızlı.*dörtte bire.*çarpımı\s+değişmez/);
  });

  it('Süreklilik: çekirdekte basınç ve çap yoktur; hazır ayar adları Bernoulli ile ortak değildir', () => {
    const concept = conceptOf(SUREKLILIK);
    const { data, cards } = concept;
    const core = [
      data.hook,
      ...stringsIn(data.predict).map((entry) => entry.text),
      ...stringsIn(data.sim!.challenges).map((entry) => entry.text),
      ...stringsIn(data.sim!.presets).map((entry) => entry.text),
      data.formulas[0]!.label,
      data.formulas[0]!.note ?? '',
      bodyProse(concept.body),
      ...stringsIn(cards.quiz).map((entry) => entry.text),
      ...stringsIn(cards.sticky).map((entry) => entry.text),
      cards.selfExplainPrompt,
    ].join('\n');
    expect(core).not.toMatch(/basın|Pa\b|Bernoulli|(?<!\p{L})çap/u);
    // Çap derinleşte tek yerde geçer: alan çapın karesiyle büyür.
    const diameter = stringsIn(data).filter((entry) => /(?<!\p{L})çap/u.test(entry.text));
    expect(diameter.map((entry) => entry.at)).toEqual([expect.stringMatching(/^applications\[\d\]\.description$/)]);
    expect(data.formulas.filter((formula) => !formula.depth).map((formula) => formula.id)).toEqual(['continuity']);
    const bernoulli = conceptOf(BERNOULLI).data.sim!.presets;
    for (const preset of data.sim!.presets) {
      expect(bernoulli.map((other) => other.label), preset.label).not.toContain(preset.label);
      expect(bernoulli.map((other) => other.id), preset.id).not.toContain(preset.id);
    }
  });

  it('Süreklilik: hazır ayarlar ve gösteri hiçbir görevin hedefinde durmaz; hedefler kaydırıcı adımlarındadır', () => {
    const concept = conceptOf(SUREKLILIK);
    const sim = simOf(concept);
    const config = concept.data.sim!;
    const defaults = sim.normalize(config.defaults);
    const holds = (params: SimParams, challenge: (typeof config.challenges)[number]) =>
      evaluateConditions(challenge.conditions, { ...params, ...sim.solve(params) });
    const states = [
      defaults,
      sim.normalize({ [config.demo!.param]: config.demo!.to }, defaults),
      ...config.presets.map((preset) => sim.normalize(preset.values, defaults)),
    ];
    for (const challenge of config.challenges) {
      for (const state of states) expect(holds(state, challenge), `${challenge.id} ${JSON.stringify(state)}`).toBe(false);
    }
    // Her görev suda kaydırıcıların adımlarıyla tam bir noktada tamamlanır.
    const sweep = (id: string) => {
      const { min, max, step } = sim.range(id, defaults);
      return Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => Math.round((min + i * step) * 1e6) / 1e6);
    };
    const reached = (challenge: (typeof config.challenges)[number]) =>
      sweep('q').flatMap((q) => sweep('a2').map((a2) => ({ ...defaults, q, a2 }))).filter((state) => holds(state, challenge));
    const [twice, bucket] = config.challenges;
    expect(new Set(reached(twice!).map((state) => state.a2))).toEqual(new Set([10]));
    expect(reached(bucket!).map((state) => [state.q, state.a2])).toEqual([[2.5, 12.5]]);
    // İkiz görevin onayı hızları karşılaştırır (F3): "girişin 2 katı" kesit mi hız mı belli değildi.
    expect(squash(twice!.success)).toContain('hızı girişteki hızın 2 katı');
    // Kova görevinin onayı debiyi işe, hızı kesite bağlar.
    expect(squash(bucket!.success)).toContain('Debiyi iş belirler, hızı kesit');
    expect(squash(bucket!.goal)).toContain('10 litrelik kova 4 saniyede dolsun');
  });

  it('Süreklilik: yazım düzeltmeleri: çeperde hız sıfırdır, kolu olmayan boru', () => {
    const concept = conceptOf(SUREKLILIK);
    const text = [...stringsIn(concept.data), ...stringsIn(concept.cards)].map((entry) => squash(entry.text)).join('\n');
    const misconceptions = concept.misconceptions.flatMap((entry) => stringsIn(entry.data)).map((entry) => entry.text);
    const all = [text, bodyProse(concept.body), ...misconceptions].join('\n');
    expect(all).toContain('Çeperde hız sıfırdır');
    expect(all).not.toMatch(/neredeyse durur|kolsuz/u);
    expect(all).toMatch(/kolu olmayan/u);
  });

  it('Bernoulli: alıntılanan tam cümle büyük harfle başlar, noktası tırnağın içindedir; hızlanan sudur', () => {
    const artar = conceptOf(BERNOULLI).data.predict.options.find((option) => option.id === 'artar');
    expect(squash(artar?.feedback ?? '')).toContain(
      'Sezgi böyle der: "Sıkışan akışkanın basıncı artar." Oysa su pratikte sıkışmaz; dar yerden aynı debiyle geçebilmek için hızlanmak zorundadır.',
    );
  });

  it('Bernoulli: kendi cümlenle açıklama sorusu çizimde görülen büyüklüğü adıyla sorar', () => {
    expect(conceptOf(BERNOULLI).cards.selfExplainPrompt).toMatch(/^Boğazda statik basınç neden düştü\?/);
  });

  it('Üç basınç: çekirdekte gaz ve hava yoktur; çeper deliği tek biçimde anlatılır; kontroller yalnızca A₂ ve v₁', () => {
    const concept = conceptOf(UC_BASINC);
    const { data, cards } = concept;
    const core = [
      data.hook,
      ...stringsIn(data.predict).map((entry) => entry.text),
      ...stringsIn(data.sim!.challenges).map((entry) => entry.text),
      ...stringsIn(data.sim!.presets).map((entry) => entry.text),
      data.formulas[0]!.label,
      data.formulas[0]!.note ?? '',
      bodyProse(concept.body),
      ...stringsIn(cards.quiz).map((entry) => entry.text),
      ...stringsIn(cards.sticky).map((entry) => entry.text),
      cards.selfExplainPrompt,
    ].join('\n');
    // Sayfa yalnızca suyu gösterir; sıkıştırılabilirlik derinleşte, "Nerede bozulur?" altında anılır.
    const gas = /(?<!\p{L})(?:gaz|hava)/iu;
    expect(core).not.toMatch(gas);
    expect(data.formulas.filter((formula) => !formula.depth).map((formula) => formula.id)).toEqual(['stagnation']);
    const outside = stringsIn(data).filter((entry) => gas.test(entry.text) && !entry.at.startsWith('breaks['));
    expect(outside).toEqual([]);
    expect(data.breaks.some((entry) => /Ma > 0,3/u.test(squash(entry.condition)))).toBe(true);
    // Sayfanın bütün metni: ön bilgi, gövde, kartlar ve iki yanılgı.
    const all = [
      ...stringsIn(data).map((entry) => entry.text),
      bodyProse(concept.body),
      ...stringsIn(cards).map((entry) => entry.text),
      ...concept.misconceptions.flatMap((entry) => stringsIn(entry.data)).map((entry) => entry.text),
    ];
    // Çeper deliği "paralel" ya da "dik" diye anlatılmaz; "su önünden akıp geçer" biçimi çekirdekte durur.
    expect(all.filter((text) => /(?<!\p{L})(?:paralel|dik)(?!\p{L})/iu.test(text))).toEqual([]);
    expect(squash(bodyProse(concept.body))).toContain('çepere açılan küçük bir deliğe bağlı: su deliğin önünden akıp geçer');
    // "Bağlı" yönelme durumu ister: "delikten bağlı" yazılmaz.
    expect(all.filter((text) => /delikten bağlı/u.test(text))).toEqual([]);
    // "Sıra sende" çizimin adlarını kullanır (sol tüp); sayfada geçmeyen "çeper tüpü" terimi yoktur.
    expect(all.filter((text) => /çeper tüp/iu.test(text))).toEqual([]);
    // "Piyezometre" yalnızca "üstü açık tüp" ile birlikte geçer; dinamik basıncı okuyan ölçer yok denmez.
    const piezometer = all.filter((text) => /piyezometre/iu.test(text));
    expect(piezometer.length).toBeGreaterThan(0);
    for (const text of piezometer) expect(squash(text)).toContain('üstü açık tüp');
    expect(all.join('\n')).not.toMatch(/tek başına okuyan/u);
    // Formülde p₀ renksizdir: durma basıncı statik ya da dinamik dilimin rengini taşımaz.
    for (const formula of data.formulas) expect(formula.latex, formula.id).not.toMatch(/\\(?:st|dy|el)\{p_0/);
    // Yalnızca su, p₁ = 50 kPa ve kayıp kapalı: akışkan, p₁ ve kayıp kontrol değildir.
    const config = data.sim!;
    expect([...config.primary, ...config.secondary]).toEqual(['a2', 'v1']);
    expect(config.view?.probes).toBe(true);
    for (const values of [config.defaults, ...config.presets.map((preset) => preset.values)]) {
      expect(values).toMatchObject({ fluid: 'water', p1: 50000, loss: false });
    }
    const others = [BERNOULLI, SUREKLILIK, HIDROSTATIK].flatMap((id) => conceptOf(id).data.sim!.presets);
    for (const preset of config.presets) {
      expect(others.map((other) => other.label), preset.label).not.toContain(preset.label);
      expect(others.map((other) => other.id), preset.id).not.toContain(preset.id);
    }
  });

  /** Üç basınç sayfasında ulaşılabilen bütün durumlar: kaydırıcıların her adımı (59 × 97). */
  const threePressureStates = () => {
    const concept = conceptOf(UC_BASINC);
    const sim = simOf(concept);
    const defaults = sim.normalize(concept.data.sim!.defaults);
    const sweep = (id: string) => {
      const { min, max, step } = sim.range(id, defaults);
      return Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => Math.round((min + i * step) * 1e6) / 1e6);
    };
    const states = sweep('v1').flatMap((v1) => sweep('a2').map((a2) => ({ ...defaults, v1, a2 })));
    return { concept, sim, defaults, states, solve: (params: SimParams) => sim.solve(params) as Record<string, number> };
  };

  it('Üç basınç: hazır ayarlar vakumsuz ve kavitasyonsuz; görevler kaydırıcıyla ulaşılır, onay cümleleri her çözümde doğrudur', () => {
    const { concept, sim, defaults, states, solve } = threePressureStates();
    const config = concept.data.sim!;
    const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, defaults);
    const presets = config.presets.map((preset) => sim.normalize(preset.values, defaults));
    for (const params of [defaults, shown, ...presets]) {
      const solved = sim.solve(params);
      expect([solved.belowAtmosphere, solved.cavitating], JSON.stringify(params)).toEqual([false, false]);
    }
    const holds = (params: SimParams, challenge: (typeof config.challenges)[number]) =>
      evaluateConditions(challenge.conditions, { ...params, ...sim.solve(params) });
    for (const challenge of config.challenges) {
      for (const params of [defaults, shown, ...presets]) {
        expect(holds(params, challenge), `${challenge.id} ${JSON.stringify(params)}`).toBe(false);
      }
    }
    const [speed, empty] = config.challenges;
    // "Fark 18 kPa, hız 6 m/s": görevi tamamlayan her durumda tablo tam bu değerleri gösterir (17,7 kPa değil).
    const measured = states.filter((params) => holds(params, speed!));
    expect(measured.length).toBeGreaterThan(0);
    for (const params of measured) {
      const solved = sim.solve(params);
      expect(['dyn2', 'v2'].map((id) => squash(formatById(sim, solved, id))), JSON.stringify(params)).toEqual(['18,0 kPa', '6,00 m/s']);
    }
    expect(squash(speed!.success)).toContain('Fark 18 kPa, hız 6 m/s.');
    // İpucundaki örnek görevi tamamlar: sayılar ipucu metninden okunur.
    const hinted = (challenge: (typeof config.challenges)[number]) => {
      const match = /giriş(?:te| hızı) (\d+(?:,\d+)?) m\/s.*boğaz(?:ı)? (\d+(?:,\d+)?) cm²/iu.exec(squash(challenge.hint ?? ''));
      if (!match) throw new Error(`${challenge.id}: ipucunda giriş hızı ve boğaz kesiti yok`);
      const number = (text: string) => Number(text.replace(',', '.'));
      return { ...defaults, v1: number(match[1]!), a2: number(match[2]!) };
    };
    expect(hinted(speed!)).toMatchObject({ v1: 3, a2: 25 });
    expect(holds(hinted(speed!), speed!)).toBe(true);
    // "p₂ ≈ 0 … durma basıncının neredeyse hepsi artık dinamik basınç": görevi tamamlayan her durumda boğazda
    // dinamik basınç durma basıncının %95-105'idir (p₂ < 0 iken %100'ü aşar); model kavitasyon ya da geçersiz
    // durum bildirmez, çünkü sol tüpün boş göründüğü vakum dışında çizimde bir uyarı yoktur.
    const emptied = states.filter((params) => holds(params, empty!));
    expect(emptied.length).toBeGreaterThan(0);
    for (const params of emptied) {
      const solved = sim.solve(params);
      const n = solved as Record<string, number>;
      const ratio = n.dyn2! / (n.p2! + n.dyn2!);
      expect(ratio, JSON.stringify(params)).toBeGreaterThanOrEqual(0.95);
      expect(ratio, JSON.stringify(params)).toBeLessThanOrEqual(1.05);
      expect([solved.cavitating, modelState(sim, solved)], JSON.stringify(params)).toEqual([false, 'ok']);
    }
    expect(squash(empty!.success)).toContain('durma basıncının neredeyse hepsi artık dinamik basınç');
    // İpucundaki örnek: giriş hızı 2 m/s, boğaz 10 cm² (p₂ = 2,0 kPa); gösteri 12,5 cm²'de biter.
    expect(hinted(empty!)).toMatchObject({ v1: 2, a2: 10 });
    expect(holds(hinted(empty!), empty!)).toBe(true);
    expect(squash(formatById(sim, sim.solve(hinted(empty!)), 'p2'))).toBe('2,0 kPa');
    // Hedef yalnızca boğazı anar: p₂'nin A₂ ızgarasında işaret değiştirdiği her giriş hızında görevi
    // tamamlayan bir A₂ vardır (yalnızca A₂'yi oynatan öğrenci de bitirir, varsayılan 2 m/s dahil).
    const speeds = [...new Set(states.map((params) => params.v1))];
    const crossing = speeds.filter((v1) => {
      const throat = states.filter((params) => params.v1 === v1).map((params) => solve(params).p2!);
      return Math.min(...throat) < 0 && Math.max(...throat) > 0;
    });
    expect(crossing).toContain(defaults.v1);
    for (const v1 of crossing) {
      expect(emptied.some((params) => params.v1 === v1), `v₁ = ${v1}`).toBe(true);
    }
  });

  it('Üç basınç: çekirdek cümleleri ulaşılabilen her durumda doğrudur (düz boru, vakum ve kavitasyon dahil)', () => {
    const { concept, sim, defaults, states, solve } = threePressureStates();
    const body = squash(bodyProse(concept.body));
    // Cümleler koşullarıyla yazılır; aşağıdaki denetimler bu koşulları sınar.
    for (const phrase of ['Boğaz daraldıkça su orada hızlanır', 'Atmosferin altına inerse üstü açık tüp onu okuyamaz; sol tüp boş kalır', 'Kavitasyon uyarısı yokken sağdaki üç tüpte su aynı yüksekliktedir', 'Sol tüpte su varken iki tüpün düzey farkı']) {
      expect(body).toContain(phrase);
    }
    let vacuum = 0;
    let cavitation = 0;
    for (const v1 of new Set(states.map((params) => params.v1))) {
      // A₂ küçülürken (boğaz daralırken) boğazdaki statik basınç her adımda düşer; düz boruda girişinkine eşittir.
      const row = states.filter((params) => params.v1 === v1).sort((a, b) => Number(b.a2) - Number(a.a2));
      const throat = row.map((params) => solve(params).p2!);
      expect(throat[0], `v₁ = ${v1}`).toBe(solve(row[0]!).p1);
      for (let i = 1; i < throat.length; i++) expect(throat[i]!, `v₁ = ${v1}, A₂ = ${row[i]!.a2}`).toBeLessThan(throat[i - 1]!);
    }
    for (const params of states) {
      const solved = sim.solve(params);
      const n = solved as Record<string, number>;
      const where = JSON.stringify(params);
      if (solved.belowAtmosphere) vacuum++;
      if (solved.cavitating) cavitation++;
      // Girişte ve çıkışta sol tüpte hep su vardır: yalnızca boğaz atmosferin altına inebilir.
      expect(n.p1! > 0 && n.p3! > 0, where).toBe(true);
      expect(n.p2! < 0, where).toBe(solved.belowAtmosphere);
      // Durma basıncı her kesitte p + ½ρv²; kavitasyon yokken (vakumda da) üç kesitte aynı, hep atmosferin üstünde.
      const totals = [n.p1! + n.dyn1!, n.p2! + n.dyn2!, n.p3! + n.dyn3!];
      if (!solved.cavitating) for (const total of totals) expect(total, where).toBeCloseTo(n.total!, 6);
      expect(n.total, where).toBeGreaterThan(0);
      expect(n.total3, where).toBe(n.total);
      // Kendi kelimelerinle sorusu: boğazda iki tüpün düzeyi her durumda farklıdır.
      expect(n.dyn2, where).toBeGreaterThan(0);
    }
    // Koşullar boş değildir: ızgarada vakum da kavitasyon da var.
    expect(vacuum).toBeGreaterThan(cavitation);
    expect(cavitation).toBeGreaterThan(0);
    // "Suda 2 kPa fark 2 m/s, 32 kPa fark 8 m/s eder": varsayılan durumun girişi ve gösteri sonunun boğazı.
    const shown = sim.solve(sim.normalize({ a2: concept.data.sim!.demo!.to }, defaults));
    const start = sim.solve(defaults);
    expect([formatById(sim, start, 'dyn1'), formatById(sim, start, 'v1')].map(squash)).toEqual(['2,0 kPa', '2,00 m/s']);
    expect([formatById(sim, shown, 'dyn2'), formatById(sim, shown, 'v2')].map(squash)).toEqual(['32,0 kPa', '8,00 m/s']);
    expect(body).toContain('suda 2 kPa fark 2 m/s, 32 kPa fark 8 m/s eder');
    expect(squash(concept.cards.sticky.find((entry) => entry.kind === 'magnitude')!.text)).toContain(
      'Suda 2 kPa fark 2 m/s, 32 kPa fark 8 m/s eder.',
    );
  });

  it('Üç basınç: quizin, kartların ve "Sıra sende"nin sayıları modelden gelir', () => {
    const { concept, sim, defaults } = threePressureStates();
    const { cards } = concept;
    const label = (item: string, option: string) => {
      const entry = cards.quiz.find((quiz) => quiz.id === item);
      if (entry?.type !== 'choice') throw new Error(`${item} seçmeli madde olmalı`);
      return squash(entry.options.find((choice) => choice.id === option)!.label);
    };
    const correctOf = (item: string) => {
      const entry = cards.quiz.find((quiz) => quiz.id === item);
      if (entry?.type !== 'choice') throw new Error(`${item} seçmeli madde olmalı`);
      return entry.correct;
    };
    const show = (params: SimParams, id: string) => squash(formatById(sim, sim.solve(params), id));
    // q1: delik 20 kPa, tüp 24,5 kPa → 4,5 kPa (girişte 3 m/s, p₁ = 20 kPa). Çeldiriciler: deliğin okuması, toplam.
    const q1 = { ...defaults, v1: 3, p1: 20000 };
    expect([show(q1, 'p1'), show(q1, 'total'), show(q1, 'dyn1')]).toEqual(['20,0 kPa', '24,5 kPa', '4,5 kPa']);
    expect([label('q1', 'a'), label('q1', 'b'), label('q1', 'c'), correctOf('q1')]).toEqual(['4,5 kPa', '20 kPa', '44,5 kPa', 'a']);
    // q2: 2 kPa fark → 2 m/s; 1,4 m/s ½'deki 2 unutulunca (√2), 4 m/s karekök unutulunca.
    expect(show({ ...defaults, v1: 2 }, 'dyn1')).toBe('2,0 kPa');
    expect(Math.sqrt(2000 / 1000).toFixed(1)).toBe('1.4');
    expect([label('q2', 'a'), label('q2', 'b'), label('q2', 'c'), correctOf('q2')]).toEqual(['1,4 m/s', '2 m/s', '4 m/s', 'b']);
    // q3: boğazda 44 kPa ve 4 m/s → akışa bakan tüp 52 kPa (girişte 2 m/s, boğaz 25 cm²); 8 kPa dinamik basınçtır.
    const q3 = { ...defaults, a2: 25 };
    expect(['p2', 'v2', 'dyn2', 'total'].map((id) => show(q3, id))).toEqual(['44,0 kPa', '4,00 m/s', '8,0 kPa', '52,0 kPa']);
    expect([label('q3', 'a'), label('q3', 'b'), label('q3', 'c'), correctOf('q3')]).toEqual(['44 kPa', '52 kPa', '8 kPa', 'b']);
    // q4: hız 4 kat → dinamik basınç 16 kat, durma basıncı aynı.
    const q4 = sim.solve({ ...defaults, a2: 12.5 });
    expect([q4.velRatio, q4.dynRatio]).toEqual([4, 16]);
    expect((q4.p2 as number) + (q4.dyn2 as number)).toBeCloseTo(q4.total as number, 9);
    expect(correctOf('q4')).toBe('a');
    // f4: suda 8 kPa fark → 4 m/s.
    expect(show(q3, 'dyn2')).toBe('8,0 kPa');
    expect(squash(cards.flashcards.find((card) => card.id === 'f4')!.back)).toBe('v = √(2 × 8000 / 1000) = 4 m/s.');
    // "Sıra sende": soru modelin çözdüğü boruyu anlatır; cevap ekranda görünen basamakla 0,61 m.
    const { faded } = concept.data.worked;
    const solved = sim.solve(faded.given);
    expect([solved.a1, solved.a2, solved.v1, solved.p1]).toEqual([50, 25, 2, 50000]);
    const prompt = squash(faded.prompt);
    for (const text of ['giriş kesiti 50 cm²', 'boğazı 25 cm²', '2 m/s', 'statik basınç 50 kPa']) expect(prompt).toContain(text);
    expect(faded.fields.map((field) => squash(formatById(sim, solved, field.quantity)))).toEqual(['4,00 m/s', '0,61 m']);
    // Quiz açıklamalarının aritmetiği: açıklamadaki her sayı yukarıda modelle sınanan değerdir.
    const explanation = (item: string) => squash(cards.quiz.find((quiz) => quiz.id === item)!.explanation ?? '');
    const kpa = (params: SimParams, id: string) => show(params, id).replace(/\s?kPa$/u, '');
    expect(explanation('q1')).toContain(`${kpa(q1, 'total')} − ${kpa(q1, 'p1').replace(/,0$/u, '')} = ${show(q1, 'dyn1')}.`);
    expect(explanation('q2')).toContain('v = √(2 × 2000 / 1000) = 2 m/s.');
    expect(explanation('q3')).toContain(
      `½ × 1000 × 4² = ${show(q3, 'dyn2').replace(',0', '')}, ${kpa(q3, 'p2').replace(/,0$/u, '')} + ${kpa(q3, 'dyn2').replace(/,0$/u, '')} = ${show(q3, 'total').replace(',0', '')}.`,
    );
    // "Sıra sende"nin ipucundaki g sitenin tek değeridir (`G`).
    const gText = String(G).replace('.', ',');
    expect(squash(faded.fields.find((field) => field.id === 'dh')!.hint ?? '')).toContain(`g = ${gText} m/s²`);
    // Akarsu kartı: akıntı hızı cümleden okunur; v²/2g hem santimetre hem metre olarak tutar.
    const river = squash(concept.data.applications.find((entry) => entry.id === 'akarsu')!.description);
    const current = Number(/Akıntı (\d+(?:,\d+)?) m\/s ise/u.exec(river)?.[1]?.replace(',', '.'));
    const rise = current ** 2 / (2 * G);
    const decimal = (value: number, digits: number) => value.toFixed(digits).replace('.', ',');
    expect(river).toContain(`fark yaklaşık ${decimal(rise * 100, 1)} cm'dir`);
    expect(river).toContain(`(${decimal(current, 0)}² / (2 × ${gText}) ≈ ${decimal(rise, 3)} m)`);
  });
});
