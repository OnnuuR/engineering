import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { isWithinTolerance, parseUserNumber } from '@/lib/format';
import { formatById } from '@/lib/sim/display';
import { HYDRO_BASE_AREA_M2 } from '@/lib/sim/hydrostatic.sim';
import { getSim } from '@/lib/sim/registry';
import { evaluateConditions } from '@/lib/sim/conditions';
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
});
