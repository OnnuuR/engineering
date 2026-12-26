import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { isWithinTolerance, parseUserNumber } from '@/lib/format';
import { formatById } from '@/lib/sim/display';
import type { SimDefinition } from '@/lib/sim/types';
import { UNIT_PATTERN } from '@/lib/units';
import { PAGES as FIXTURES } from '../e2e/support/concepts';
import { loadMisconceptions, stringsIn } from './support/content';
import { ROOT } from './support/dist';
import { bodyProse, CONCEPTS, latexOf, pageFileProblems, presetStates, quantityOf, scanNumbers, simOf, squash, writtenTexts } from './support/page';
import { joinedSymbols, SAME_AS_WORD } from './support/symbols';

/**
 * Gerçek içeriğin, şemanın tek tek alanlara bakarak göremediği kuralları: elle yazılmış metnin
 * biçimi (değer-birim bağı, tire), giriş cümlesinin tahmin kapısını boşa çıkarmaması ve metindeki
 * sabit sayıların fizik modelinin o durumda verdiği sayılar olması. Bütün sayfalarda koşar; sayfaya
 * özgü iddialar sayfanın kendi dosyasındadır (`pages/<slug>.test.ts`).
 */

/** Birimi sayısından sıradan boşlukla ayrılmış ve dar bölünemez boşlukla bağlanmış yazım (liste: `src/lib/units.ts`). */
const PLAIN_UNIT = new RegExp(`\\d ${UNIT_PATTERN}`, 'u');
const TIED_UNIT = new RegExp(`\\d\\u202f${UNIT_PATTERN}`, 'u');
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

  it('şemanın bağladığı metin bağlı birimleri gerçekten taşır', () => {
    // Bağ bozulursa (ör. `tieUnits` boşluğu değiştirmezse) yukarıdaki tarama sıradan boşluğu bulur;
    // burada da bağın kendisi aranır: her sayfanın metninde en az bir bağlı değer-birim çifti vardır.
    for (const concept of CONCEPTS) {
      const text = stringsIn(concept.data).concat(stringsIn(concept.cards)).map((entry) => entry.text).join('\n');
      expect(text, concept.file).toMatch(TIED_UNIT);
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

  it('formülde ya da metinde alt simgeli yazılan büyüklük sayfanın hiçbir yerinde bitişik yazılmaz', () => {
    // Öğrenci formülde `T_H`, kartta "TH" görmesin. Sayfanın kendi LaTeX'i ve yazıları hangi büyüklüğün alt simgeli olduğunu söyler.
    const joined = CONCEPTS.flatMap((concept) =>
      joinedSymbols(writtenTexts(concept), latexOf(concept), SAME_AS_WORD[path.basename(concept.id)]).map((problem) => `${concept.file}: ${problem}`),
    );
    expect(joined).toEqual([]);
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

it('her kavramın kendi derleme testi vardır', () => {
  // Ortak kurallar bir sayfanın iddialarının doğruluğunu göremez (tahmin kapısının doğru seçeneği, hazır ayarlar,
  // görevler): dosyası yazılmamış ya da silinmiş sayfa burada görünür. Boş dosyayı koşucunun kendisi düşürür.
  const directory = path.join(ROOT, 'tests/build/pages');
  const own = readdirSync(directory).map((name) => ({ name, source: readFileSync(path.join(directory, name), 'utf8') }));
  expect(own.length).toBeGreaterThan(0);
  expect(pageFileProblems(CONCEPTS, FIXTURES.map((fixture) => fixture.id), own)).toEqual([]);
});

it('taslağın fikstürü ve derleme testi istenmez; yayımlanan sayfada ikisi de istenir ve test kendi sayfasınındır', () => {
  const page = (status: string) => [{ file: 'a/b/kaldirma.mdx', data: { canonical_id: 'me.x.y.buoyancy', status } }];
  const own = (id: string, name = 'kaldirma') => [{ name: `${name}.test.ts`, source: `const SAYFA = '${id}';` }];
  const ID = 'me.x.y.buoyancy';
  expect(pageFileProblems(page('draft'), [], [])).toEqual([]);
  expect(pageFileProblems(page('draft'), [], own(ID))).toEqual([]);
  expect(pageFileProblems(page('review'), [ID], own(ID))).toEqual([]);
  expect(pageFileProblems(page('draft'), [ID], [])).toEqual([expect.stringContaining('taslağın fikstürü olmaz')]);
  expect(pageFileProblems(page('review'), [], [])).toEqual([expect.stringContaining('fikstürü yok'), expect.stringContaining('derleme testi yok')]);
  expect(pageFileProblems(page('review'), [ID], own('me.x.y.buoyancy-2'))).toEqual([expect.stringContaining('kimliğini anmıyor')]);
  expect(pageFileProblems([], [], own(ID, 'silinmis'))).toEqual([expect.stringContaining('sayfası olmayan')]);
});

/*
 * Giriş cümlesinin taşımaması gereken sözcükler: kapının seçeneklerindeki cevap sözcükleri. Her
 * sayfada seçeneklerin beş harften uzun sözcüklerinin kökü (ilk beş harf) aranır; elle seçilmiş
 * sözcükler ve cümlenin kurduğu soru sayfanın fikstüründedir (`lede`).
 *
 * Canlı anlatımı olan sayfada soru anlatımdan sonra gelir: tahmin değil, izleneni hatırlama sorusudur. Orada giriş
 * cümlesi konuyu düz söyler.
 */
describe.each(CONCEPTS.map((concept) => [concept.file, concept] as const))('%s', (_file, concept) => {
  if (concept.data.story) {
    it('giriş cümlesi konuyu düz söyler: kısadır, soru sormaz', () => {
      const lede = squash(concept.data.hook);
      expect(lede.length).toBeLessThanOrEqual(200);
      expect(lede).not.toContain('?');
    });
    return;
  }
  it('giriş cümlesi tahmin sorusunun cevabını önceden söylemez', () => {
    // Cevabı okuyan öğrenci tahmin etmez, tekrar eder; gösteriyi akılda tutan şaşkınlık da oluşmaz.
    const lede = squash(concept.data.hook).toLocaleLowerCase('tr');
    const stems = concept.data.predict.options.flatMap((option) =>
      (option.label.toLocaleLowerCase('tr').match(/\p{L}{5,}/gu) ?? []).map((word) => word.slice(0, 5)),
    );
    expect(stems.length).toBeGreaterThan(0);
    for (const stem of stems) expect(lede, stem).not.toContain(stem);
    // Taslağın fikstürü yoktur: sayfaya özgü sözcükler yayımlanınca sınanır. Fikstürü olmayan öbür sayfa sessizce geçmez.
    if (concept.data.status === 'draft') return;
    const own = FIXTURES.find((fixture) => fixture.id === concept.data.canonical_id)?.lede;
    if (!own) throw new Error(`${concept.data.canonical_id}: fikstürü yok`);
    expect(own.forbidden.length).toBeGreaterThan(0);
    for (const verdict of own.forbidden) expect(lede, verdict).not.toContain(verdict);
    // Cümle yine de soruyu kurar ve cevabı kapıya bırakır.
    expect(lede).toContain(own.asks);
  });
});

// Modele bağlı denetimler: simülasyonsuz sayfanın sayıları kendi dosyasında. Hangi sayfanın simülasyonlu olduğunu dist.test.ts tutar.
describe.each(CONCEPTS.filter((concept) => concept.data.sim).map((concept) => [concept.file, concept] as const))('%s (simülasyonlu)', (_file, concept) => {
  it('hazır ayarların açıklamalarındaki sayılar, simülasyonun o ayarda gösterdikleridir', () => {
    const sim = simOf(concept);
    const config = concept.data.sim!;
    const defaults = sim.normalize(config.defaults);
    for (const [index, preset] of config.presets.entries()) {
      if (!preset.description) continue;
      // Hazır ayarın atladığı kontrol öğrencinin değerinde kalır: açıklamanın sayıları onun her değerinde tutmalı.
      for (const params of presetStates(sim, defaults, preset)) {
        const solved = sim.solve(params);
        const where = `sim.presets[${index}].description ${JSON.stringify(params)}`;
        const { matched, missing } = scanNumbers(sim, [solved], preset.description, `${concept.data.canonical_id} ${where}`);
        expect(missing, where).toEqual([]);
        // Rakam taşıyan açıklamada tarama en az bir sayıyı tutar; hiçbirini tutmayan kalıp boş liste verir.
        if (/\d/.test(preset.description)) expect(matched, where).not.toEqual([]);
      }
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
      const answer = solved[quantityOf(field)];
      expect(typeof answer === 'number' && Number.isFinite(answer), field.id).toBe(true);
      const printed = parseUserNumber(formatById(sim, solved, quantityOf(field)).replace(/[^\d,.−-]/g, ''));
      expect(printed !== null && isWithinTolerance(printed, answer as number, field.tolerance), field.id).toBe(true);
    }
    for (const item of concept.cards.quiz) {
      if (item.type !== 'numeric' || 'value' in item.answer || item.answer.given === 'live') continue;
      const value = sim.solve(item.answer.given)[item.answer.quantity];
      expect(typeof value === 'number' && Number.isFinite(value), item.id).toBe(true);
    }
  });
});
