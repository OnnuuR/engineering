import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { isWithinTolerance, parseUserNumber } from '@/lib/format';
import { formatById } from '@/lib/sim/display';
import { G, P_ATM } from '@/lib/physics/constants';
import { HYDRO_BASE_AREA_M2 } from '@/lib/sim/hydrostatic.sim';
import { getSim } from '@/lib/sim/registry';
import { evaluateConditions } from '@/lib/sim/conditions';
import { modelState } from '@/lib/sim/validity';
import { PITOT_ALTITUDE_KM, PITOT_CAL_DENSITY, VENTURI_LOSS_FRACTION, parseVenturiParams, toVenturiInput } from '@/lib/sim/venturi.sim';
import { AIR_GAMMA, AIR_R, ISA_EXPONENT, ISA_LAPSE_PER_KM, ISA_P0, ISA_T0, isa } from '@/lib/physics/atmosphere';
import { MACH_LIMIT } from '@/lib/physics/venturi';
import { lossFraction, meterScale } from '@/components/sims/venturi/meter';
import { solveVenturi } from '@/lib/physics/venturi';
import { limitHeight, solveSiphon, torricelliSpeed } from '@/lib/physics/siphon';
import { FLUIDS } from '@/lib/physics/fluids';
import { SIPHON_NOTICES, siphonText } from '@/lib/sim/siphon.sim';
import { ARC_LENGTH, JET_THICKNESS, JET_WIDTH, irrotationalProfileDrop, solveWallJet, uniformProfileDrop } from '@/lib/physics/walljet';
import {
  CHORD as AIRFOIL_CHORD,
  SPEED as AIRFOIL_SPEED,
  circulation as airfoilCirculation,
  equalTransitLiftCoefficient as airfoilEqualTransitCl,
  farArrivalGap as airfoilFarGap,
  pathRatio as airfoilPathRatio,
  pressureForce as airfoilPressureForce,
  rad as airfoilRad,
  surfaceArrivalGap as airfoilSurfaceGap,
  thicknessRatio as airfoilThickness,
  upperSurfaceSpeeds as airfoilUpperSurface,
  type ProfileId,
} from '@/lib/physics/airfoil';
import { readoutRows as airfoilReadoutRows } from '@/components/sims/airfoil/text';
import type { SimDefinition, SimParams, SimQuantities } from '@/lib/sim/types';
import { bodyOf, layoutOf } from '@/components/sims/freebody/geometry';
import { readoutRows as freebodyRows, verdictOf } from '@/components/sims/freebody/text';
import { ARM, solveArm } from '@/lib/physics/arm';
import { COMPLETE, faultOf, parseFreebody, SITES } from '@/lib/sim/freebody.sim';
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
const VENTURI = 'me.fluid-mechanics.bernoulli.venturi-effect';
const PITOT = 'me.fluid-mechanics.bernoulli.pitot-tube';
const SIFON = 'me.fluid-mechanics.bernoulli.torricelli-and-siphon';
const EGRI = 'me.fluid-mechanics.bernoulli.normal-pressure-gradient';
const KANAT = 'me.fluid-mechanics.bernoulli.airfoil-lift';
const MOHR = 'me.mechanics-of-materials.stress-transformation.mohrs-circle';
const REZONANS = 'me.vibrations.forced.resonance-and-phase';
const SERBEST = 'me.statics.equilibrium.free-body-diagram';
const EULER = 'me.mechanics-of-materials.buckling.euler-buckling';
const GUNLUK = 'me.fluid-mechanics.bernoulli.everyday-gallery';

const CONCEPTS = loadConcepts();
const conceptOf = (canonicalId: string): ConceptEntry => {
  const concept = CONCEPTS.find((entry) => entry.data.canonical_id === canonicalId);
  if (!concept) throw new Error(`${canonicalId}: içerik dosyası yok`);
  return concept;
};
// Sayfanın kendi tanımı: çizim seçeneği bir aralığı yalnızca o sayfada değiştirebilir (fark göstergesinde p₁).
const simOf = (concept: ConceptEntry): SimDefinition => getSim(concept.data.sim?.component ?? '', concept.data.sim?.view);

/** "Sıra sende" alanının modelden okuduğu büyüklük; simülasyonlu sayfada zorunludur (içerik doğrulayıcı). */
const quantityOf = (field: { id: string; quantity?: string }): string => {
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
const presetStates = (sim: SimDefinition, defaults: SimParams, preset: PresetEntry): SimParams[] => {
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
const gridOf = ({ min, max, step }: { min: number; max: number; step: number }): number[] =>
  Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => Math.round((min + i * step) * 1e6) / 1e6);

/** Boşlukları tek tipe indirir: bölünemez ve dar boşluklar da boşluktur. */
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();

/** Satır sonunda sayısından ayrılmaması gereken birimler (`tieUnits` ile aynı liste). */
const PLAIN_UNIT = /\d (?:[kMG]?Pa|bar|atm|mmHg|[mk]?N(?:\/m³)?|kg\/m³|g\/m²|m\/s²?|rad\/s|ms|[ckm]?m[²³]?|ton|litre|L(?:\/s)?)(?!\p{L})/u;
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
  [SERBEST]: { forbidden: ['yukarı', 'duvar', 'iter', 'çeker'], asks: 'ona tam olarak ne yapıyor?' },
  [BERNOULLI]: { forbidden: ['artar', 'azalır', 'değişmez', 'düşer'], asks: 'basıncına ne olur?' },
  [HIDROSTATIK]: { forbidden: ['ağırlı', 'miktar', 'şekl', 'şekil', 'yüksek', 'derin', 'kalın'], asks: 'aynı kısa bağıntı' },
  // Doğru cevabın sözcükleri: debi aynı kalır, su hızlanır.
  [SUREKLILIK]: { forbidden: ['aynı', 'eşit', 'değiş', 'korun', 'hızlan', 'dört'], asks: 'ne kadar su geçer' },
  // Doğru cevap (aynı yükseklikte) ve yanlış seçeneklerin yeri (boğaz); giriş cümlesi iki tüpü anar, kesitleri değil.
  [UC_BASINC]: { forbidden: ['aynı', 'eşit', 'yüksek', 'boğaz'], asks: 'neyi okur' },
  // Doğru cevabın sözcükleri: fark dört katına çıkar, debinin karesiyle büyür.
  [VENTURI]: { forbidden: ['dört', 'kare', 'kat'], asks: 'ölçebilir misin' },
  // Doğru cevabın ve yanlış seçeneklerin sözcükleri. "az" yok: "yazar"ın içinde geçer, alt dize olarak aranır.
  // Cümle bir hız yazıldığını söyler, hangi hız olduğunu kapıya bırakır.
  [PITOT]: { forbidden: ['fazla', 'yine', 'aynı', 'seyrek', 'küçük', 'düşük'], asks: 'bir hız yazar' },
  // Doğru cevabın sözcükleri (hız aynı kalır) ve iki yanlışın yönü; cümle yalnızca soruyu kurar.
  [SIFON]: { forbidden: ['değiş', 'aynı', 'sabit', 'azal', 'artar', 'yavaş', 'hızlan'], asks: 'hızını hangi yükseklik belirler?' },
  // Doğru cevabın (aynı, fark yok, çevre basıncı) ve iki yanlışın (düşük, yüksek) sözcükleri; cümle yalnızca gözlemi
  // söyler, nedeni (basınç) kapıya bırakır (S6).
  [EGRI]: { forbidden: ['aynı', 'eşit', 'çevre', 'fark', 'düşük', 'yüksek', 'basınç', 'bastır', 'emer', 'çeker'], asks: 'şeridi ne kaldırır?' },
  // Doğru cevabın (üstteki önce, erken) ve iki yanlışın (aynı anda, alttaki) sözcükleri; kopukluk ve buluşma da yok.
  // Cümle duman çizgisinin ikiye ayrıldığını söyler, firar kenarındaki sonucu kapıya bırakır.
  [KANAT]: { forbidden: ['önce', 'aynı', 'erken', 'buluş', 'birleş', 'kopa', 'kopu', 'üstte', 'altta'], asks: 'firar kenarında ne olur?' },
  // Kapının sorduğu büyüklük, açı ve değer; cümle yalnızca kareyi döndürmeyi anlatır.
  [MOHR]: { forbidden: ['kayma', '45', '50', 'yarı', 'çekil'], asks: 'tek bir çizimde görebilir misin?' },
  // Doğru cevabın (küçük genlikle, zıt) ve iki yanlışın sözcükleri; cümle yalnızca itişlerin sıklaştığını söyler.
  [REZONANS]: { forbidden: ['zıt', 'ters yön', 'küçü', 'büyü', 'birlikte', 'azal', 'genlik'], asks: 'salıncak ne yapar?' },
  // Kapının sorduğu değişiklik (dayanım) ve seçeneklerin yönleri; cümle yükü neyin belirlediğini sorar.
  [EULER]: { forbidden: ['aynı', 'değiş', 'dayan', 'akma', 'iki kat', 'artar', 'rijit'], asks: 'o yükü ne belirler?' },
  // Doğru cevabın ve iki yanlışın sözcükleri; cümle sayfanın sorusunu kurar, ölçütü anmaz.
  [GUNLUK]: { forbidden: ['düşük', 'yüksek', 'aynı', 'basınç'], asks: 'hangisinde bu doğru?' },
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
    // Satırı olmayan sayfa sessizce geçmez.
    const own = LEDE[concept.data.canonical_id];
    if (!own) throw new Error(`${concept.data.canonical_id}: LEDE satırı yok`);
    expect(own.forbidden.length).toBeGreaterThan(0);
    for (const verdict of own.forbidden) expect(lede, verdict).not.toContain(verdict);
    // Cümle yine de soruyu kurar ve cevabı kapıya bırakır.
    expect(lede).toContain(own.asks);
  });
});

// Modele bağlı denetimler: simülasyonsuz sayfanın sayıları classify.test.ts'te. Sayfaların sayısını dist.test.ts tutar.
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
      isWithinTolerance(parseUserNumber(raw)!, solved[quantityOf(field!)] as number, field!.tolerance);
    // 750 × 9,81 × 10 × 2 = 147,15 kN; g = 10 ile 150 kN (%1,9 fazla) kabul edilir.
    expect(squash(formatById(sim, solved, quantityOf(force!)))).toBe('147,15 kN');
    expect(accepts(force, '150')).toBe(true);
    // Kuvvet yerine benzinin ağırlığını (27,96 kN) yazan öğrenci geçmez.
    expect(accepts(force, '27,96')).toBe(false);
    expect(squash(formatById(sim, solved, quantityOf(weight!)))).toBe('27,96 kN');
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
    expect(faded.fields.map((field) => squash(formatById(sim, solved, quantityOf(field))))).toEqual(['4,00 m/s', '0,61 m']);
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

  /** Ondalık virgülle sabit basamak. */
  const comma = (value: number, digits: number) => value.toFixed(digits).replace('.', ',');

  /**
   * Venturi Etkisi sayfasında ulaşılabilen bütün durumlar: giriş hızının her adımı, sayfanın getirebildiği
   * her (p₁, kayıp) çiftiyle. Giriş hızı tek kontroldür; hattın basıncını ve kaybı yalnızca hazır ayarlar
   * (ve varsayılan durum) değiştirir: bu çiftler varsayılandan ve hazır ayarlardan okunur. Hazır ayar
   * giriş hızını atlayabilir (o anki debide kalır); çiftleri bu yüzden onun her değerinde okunur.
   */
  const venturiStates = () => {
    const concept = conceptOf(VENTURI);
    const sim = simOf(concept);
    const config = concept.data.sim!;
    const defaults = sim.normalize(config.defaults);
    const speeds = gridOf(sim.range('v1', defaults));
    const starts = [defaults, ...config.presets.flatMap((preset) => presetStates(sim, defaults, preset))];
    const lines = [...new Map(starts.map((params) => [`${params.p1}/${params.loss}`, { p1: Number(params.p1), loss: params.loss === true }])).values()];
    const states = lines.flatMap((line) => speeds.map((v1) => ({ ...defaults, ...line, v1 })));
    const solve = (params: SimParams) => sim.solve(params) as Record<string, number>;
    const full = meterScale(toVenturiInput(parseVenturiParams(defaults))).full;
    return { concept, sim, config, defaults, speeds, lines, states, solve, full };
  };

  it('Venturi: çekirdekte gaz ve hava yoktur; boşaltma katsayısına sayı verilmez; tek kontrol v₁, göstergeli çizim', () => {
    const { concept, config } = venturiStates();
    const { data, cards } = concept;
    const core = [
      data.hook,
      ...stringsIn(data.predict).map((entry) => entry.text),
      ...stringsIn(config.challenges).map((entry) => entry.text),
      ...stringsIn(config.presets).map((entry) => entry.text),
      data.formulas[0]!.label,
      data.formulas[0]!.note ?? '',
      bodyProse(concept.body),
      ...stringsIn(cards.quiz).map((entry) => entry.text),
      ...stringsIn(cards.sticky).map((entry) => entry.text),
      cards.selfExplainPrompt,
    ].join('\n');
    // Sayfa yalnızca suyu gösterir; hava yalnızca derinleşte (karbüratör, maske, "Nerede bozulur?") geçer.
    expect(core).not.toMatch(/(?<!\p{L})(?:gaz|hava)/iu);
    expect(data.formulas.filter((formula) => !formula.depth).map((formula) => formula.id)).toEqual(['venturimeter']);
    // Modelde olmayan boşaltma katsayısı adıyla anılır, sayıyla verilmez: onu anan hiçbir cümlede rakam yoktur.
    const all = [
      ...stringsIn(data).map((entry) => entry.text),
      bodyProse(concept.body),
      ...stringsIn(cards).map((entry) => entry.text),
      ...concept.misconceptions.flatMap((entry) => stringsIn(entry.data)).map((entry) => entry.text),
    ];
    const sentences = all.flatMap((text) => squash(text).split(/(?<=[.!?])\s+/u));
    const coefficient = sentences.filter((sentence) => /boşaltma katsayı|debi katsayı|C_d|C_\{?d|\bC\s*=/u.test(sentence));
    expect(coefficient.length).toBeGreaterThan(0);
    expect(coefficient.filter((sentence) => /\d/.test(sentence))).toEqual([]);
    expect(data.formulas.map((formula) => formula.latex).join(' ')).not.toMatch(/C_/);
    // Tek kontrol giriş hızıdır; boğaz ve akışkan göstergenin ölçeği için sabittir, hazır ayarlar da onları değiştirmez.
    expect([...config.primary, ...config.secondary]).toEqual(['v1']);
    expect(config.view?.meter).toBe(true);
    for (const values of [config.defaults, ...config.presets.map((preset) => preset.values)]) {
      expect(values).toMatchObject({ fluid: 'water', a2: 12.5 });
    }
    expect(config.defaults).toMatchObject({ v1: 2, p1: 200000, loss: false });
    const others = [BERNOULLI, SUREKLILIK, HIDROSTATIK, UC_BASINC].flatMap((id) => conceptOf(id).data.sim!.presets);
    for (const preset of config.presets) {
      expect(others.map((other) => other.label), preset.label).not.toContain(preset.label);
      expect(others.map((other) => other.id), preset.id).not.toContain(preset.id);
    }
  });

  it('Venturi: "%10" yalnızca kayıplı ölçerin açıklamasında geçer ve modelin kayıp sabitidir', () => {
    const { concept, config, solve, defaults, sim } = venturiStates();
    const texts = [
      ...stringsIn(concept.data).map((entry) => ({ at: entry.at, text: entry.text })),
      { at: 'body', text: bodyProse(concept.body) },
      ...stringsIn(concept.cards).map((entry) => ({ at: `cards.${entry.at}`, text: entry.text })),
      ...concept.misconceptions.flatMap((entry) => stringsIn(entry.data).map((item) => ({ at: entry.id, text: item.text }))),
    ];
    const percent = texts.filter(({ text }) => /%\s*\d/u.test(text));
    const index = config.presets.findIndex((preset) => preset.id === 'kayipli-olcer');
    expect(percent.map(({ at }) => at)).toEqual([`sim.presets[${index}].description`]);
    const lossy = config.presets[index]!;
    expect(lossy.values.loss).toBe(true);
    expect(squash(lossy.description ?? '')).toContain(`Model kalıcı kaybı farkın %${VENTURI_LOSS_FRACTION * 100}'u sayar`);
    // Açıklamadaki kayıp, modelin o ayarda verdiği farkın aynı kesridir: 120 kPa'nın %10'u, 12 kPa.
    const solved = solve(sim.normalize(lossy.values, defaults));
    expect(solved.lossPressure! / solved.deltaP!).toBeCloseTo(VENTURI_LOSS_FRACTION, 12);
    expect(solved.p1! - solved.p3!).toBeCloseTo(solved.lossPressure!, 9);
    expect(squash(lossy.description ?? '')).toContain('çıkışta basınç girişten yalnızca 12 kPa düşük');
    expect(squash(formatById(sim, solved, 'lossPressure'))).toBe('12,0 kPa');
  });

  it('Venturi: her hazır ayarın hattı ve kaybı, her giriş hızında kavitasyonsuz ve model geçerli', () => {
    const { sim, defaults, lines, states, speeds } = venturiStates();
    // Varsayılan 200 kPa, "Hat basıncı iki katı" 400 kPa, "Kayıplı ölçer" 200 kPa ve kayıp açık.
    expect(lines).toEqual([
      { p1: 200000, loss: false },
      { p1: 400000, loss: false },
      { p1: 200000, loss: true },
    ]);
    expect(states).toHaveLength(lines.length * speeds.length);
    // Sayfada bulunan her hat basıncı kayıp açık da kapalı da sınanır (400 kPa ve kayıp açık bugün
    // ulaşılmaz; bir hazır ayar onu getirirse de güvenli olmalı).
    const pressures = [...new Set(lines.map((line) => line.p1))];
    const covered = pressures.flatMap((p1) => [false, true].flatMap((loss) => speeds.map((v1) => ({ ...defaults, p1, loss, v1 }))));
    expect(pressures).toEqual([200000, 400000]);
    expect(covered).toHaveLength(4 * speeds.length);
    let vacuum = 0;
    for (const params of covered) {
      const solved = sim.solve(params);
      expect([solved.cavitating, solved.unphysical, modelState(sim, solved)], JSON.stringify(params)).toEqual([false, false, 'ok']);
      if (solved.belowAtmosphere) vacuum++;
    }
    // Vakum ulaşılır (200 kPa'lık hatta 5,2 m/s'den başlar); uyarısı kapalı göstergenin okumaya devam ettiğini söyler.
    expect(vacuum).toBeGreaterThan(0);
  });

  it('Venturi: görevler kaydırıcı ızgarasında en az iki komşu adımda tamamlanır; hedef koşulu, onay her çözümü anlatır', () => {
    const { sim, config, defaults, speeds, lines, states, solve, full } = venturiStates();
    const holds = (params: SimParams, challenge: (typeof config.challenges)[number]) =>
      evaluateConditions(challenge.conditions, { ...params, ...sim.solve(params) });
    const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, defaults);
    // Hazır ayar o anki duruma uygulanır: öğrenci bir şey yapmadan durduğu iki durumdan, açılıştan ve gösterinin sonundan.
    const presets = config.presets.flatMap((preset) => [defaults, shown].map((idle) => sim.normalize(preset.values, idle)));
    for (const challenge of config.challenges) {
      for (const params of [defaults, shown, ...presets]) {
        expect(holds(params, challenge), `${challenge.id} ${JSON.stringify(params)}`).toBe(false);
      }
    }
    const [twice, small] = config.challenges;
    const start = solve(defaults);
    const completing = (challenge: (typeof config.challenges)[number]) => states.filter((params) => holds(params, challenge));
    // Her (p₁, kayıp) çiftinde aynı, komşu adımlar: fark ve debi hattın basıncına ve kayba bağlı değildir.
    const stepsOf = (challenge: (typeof config.challenges)[number]) =>
      lines.map((line) => completing(challenge).filter((params) => params.p1 === line.p1 && params.loss === line.loss).map((params) => params.v1));
    const adjacent = (values: unknown[]) => values.every((value, i) => i === 0 || speeds.indexOf(value as number) === speeds.indexOf(values[i - 1] as number) + 1);
    for (const found of stepsOf(twice!)) expect(found).toEqual([2.8, 2.9]);
    for (const found of stepsOf(small!)) expect(found).toEqual([0.5, 0.6, 0.7]);
    for (const challenge of [twice!, small!]) for (const found of stepsOf(challenge)) expect(adjacent(found)).toBe(true);

    // T1: hedef "yaklaşık 60 kPa: açılıştaki 30 kPa'nın iki katı"; 60 kPa açılış farkının iki katıdır ve koşulun
    // ortasındadır. Hedef, ipucu ve onay açılış durumuna göre yazılır, o anki duruma göre değil: gösteri kaydırıcıyı
    // 120 kPa'da bırakır ve oradan görev farkı yarıya indirtir ("iki katına çıkar" o yolda yanlıştı).
    const kpa0 = squash(formatById(sim, start as never, 'deltaP')).replace(/,0 kPa$/u, ' kPa');
    const q0 = `${comma(start.q!, 0)} L/s`;
    expect([kpa0, q0]).toEqual(['30 kPa', '10 L/s']);
    expect(squash(twice!.goal)).toBe(`Göstergeyi yaklaşık 60 kPa'ya getir: açılıştaki ${kpa0}'nın iki katı.`);
    const target = 2 * start.deltaP!;
    expect(target).toBe(60000);
    const bounds = twice!.conditions.map((condition) => Number('value' in condition ? condition.value : NaN));
    expect(bounds).toEqual([55000, 65000]);
    expect((bounds[0]! + bounds[1]!) / 2).toBe(target);
    expect(squash(twice!.hint ?? '')).toBe(`Debi açılıştaki ${q0}'nin √2 ≈ ${Math.SQRT2.toFixed(2).replace('.', ',')} katı olmalı.`);
    for (const text of [twice!.goal, twice!.hint ?? '', twice!.success]) expect(text).not.toMatch(/çıkar|çıktı|artır|indir/u);
    // Onay: fark açılışın yaklaşık iki katı (1,8-2,2), debi yaklaşık 1,4 katı (1,35-1,45), tamamlayan her durumda.
    expect(squash(twice!.success)).toBe(`Fark açılıştaki ${kpa0}'nın yaklaşık iki katı; debi ise açılıştaki ${q0}'nin yalnızca yaklaşık 1,4 katı.`);
    for (const params of completing(twice!)) {
      const solved = solve(params);
      const where = JSON.stringify(params);
      expect(solved.deltaP! / start.deltaP!, where).toBeGreaterThanOrEqual(1.8);
      expect(solved.deltaP! / start.deltaP!, where).toBeLessThanOrEqual(2.2);
      expect(solved.q! / start.q!, where).toBeGreaterThanOrEqual(1.35);
      expect(solved.q! / start.q!, where).toBeLessThanOrEqual(1.45 + 1e-9);
    }

    // T2: en büyük debi giriş hızı aralığının ucundadır; onda biri 3 L/s.
    const largest = solve({ ...defaults, v1: speeds.at(-1)! }).q!;
    expect(largest).toBeCloseTo(30, 9);
    expect(squash(small!.goal)).toBe(`Debiyi en büyük değerin yaklaşık onda birine indir: Q ≈ ${largest / 10} L/s.`);
    expect(small!.conditions.map((condition) => Number('value' in condition ? condition.value : NaN))).toEqual([2.5, 3.5]);
    expect(squash(small!.hint ?? '')).toBe(`Q = A₁v₁ ve A₁ = ${start.a1} cm².`);
    // Onay: debi en büyüğün onda biri dolayında (%8-12), fark tam ölçeğin yaklaşık yüzde biri (%0,5-1,5).
    expect(squash(small!.success)).toContain('Debi en büyüğün onda biri dolayında, fark ise tam ölçeğin yaklaşık yüzde biri');
    expect(full).toBe(300000);
    for (const params of completing(small!)) {
      const solved = solve(params);
      const where = JSON.stringify(params);
      expect(solved.q! / largest, where).toBeGreaterThanOrEqual(0.08);
      expect(solved.q! / largest, where).toBeLessThanOrEqual(0.12);
      expect(solved.deltaP! / full, where).toBeGreaterThanOrEqual(0.005);
      expect(solved.deltaP! / full, where).toBeLessThanOrEqual(0.015);
    }
  });

  it('Venturi: çekirdek cümleleri ulaşılabilen her durumda doğrudur (vakum, iki hat basıncı ve kayıp dahil)', () => {
    const { concept, defaults, states, solve, full, speeds } = venturiStates();
    const body = squash(bodyProse(concept.body));
    // Gövdede elle yazılmış sayı yoktur: farkı ve debiyi canlı değerler yazar.
    expect(body).not.toMatch(/\d/);
    for (const phrase of [
      'Gösterge iki basıncı değil, farklarını okur',
      'Hattın basıncı iki deliğe de aynı biçimde biner ve farkta sadeleşir',
      'fark debinin karesiyle büyür: debi yarıya inince fark dörtte bire iner. Kesikli ibre tam bunu gösterir',
      'Küçük debide gösterge neredeyse kördür',
      'basıncın çoğu geri gelir',
      '"Kayıplı ölçer" ayarında kırmızı işaret, geri gelmeyen kısmı aynı ölçekte gösterir',
    ]) {
      expect(body).toContain(phrase);
    }
    const sticky = concept.cards.sticky.map((entry) => squash(entry.text));
    expect(sticky).toContain('Göstergedeki fark kayıp değildir: boğazdan sonra genişleyen bölümde basıncın çoğu geri gelir.');
    // Kilitli kapının altında görünen metin kapının cevabını yazmaz: ne "iki katı → dört katı" çifti ne de
    // derlemede gösterinin sonuyla yazılan fark (120 kPa, doğru seçeneğin açıklamasındaki sayı).
    for (const text of [body, ...sticky]) expect(text).not.toMatch(/dört kat/u);
    expect(concept.body).not.toMatch(/<Canli id="deltaP"/u);
    const byLine = new Map<string, number>();
    for (const params of states) {
      const n = solve(params);
      const where = JSON.stringify(params);
      // Δp = p₁ − p₂ = ½ρ(v₂² − v₁²): kayıp ve hattın basıncı farkı değiştirmez.
      expect(n.deltaP, where).toBeCloseTo(n.p1! - n.p2!, 6);
      expect(n.deltaP, where).toBeCloseTo(n.dyn2! - n.dyn1!, 6);
      const same = byLine.get(String(params.v1));
      if (same === undefined) byLine.set(String(params.v1), n.deltaP!);
      else expect(n.deltaP, where).toBeCloseTo(same, 6);
      // Basıncın çoğu geri gelir: boğazdan çıkışa yükseliş farkın en az yarısı (kayıpla %90, kayıpsız %100).
      expect((n.p3! - n.p2!) / n.deltaP!, where).toBeGreaterThanOrEqual(0.9 - 1e-12);
      // Kırmızı işaret yalnızca kayıp açıkken: kayıplı ölçer ayarı.
      const result = solveVenturi(toVenturiInput(parseVenturiParams(params)));
      expect(lossFraction(result, { full } as never) !== null, where).toBe(params.loss === true);
    }
    // Debi yarıya inince fark dörtte bire: ızgarada yarısı bulunan her hız; kesikli ibre de Δp/4'tedir.
    let halves = 0;
    for (const v1 of speeds) {
      const half = speeds.find((other) => Math.abs(other - v1 / 2) < 1e-9);
      if (half === undefined) continue;
      halves++;
      expect(solve({ ...defaults, v1: half }).deltaP! / solve({ ...defaults, v1 }).deltaP!).toBeCloseTo(0.25, 9);
    }
    expect(halves).toBeGreaterThan(20);
    // Küçük debide gösterge neredeyse kör: en küçük debide fark tam ölçeğin binde birinden azdır.
    expect(solve({ ...defaults, v1: speeds[0]! }).deltaP! / full).toBeLessThan(0.002);
  });

  it('Venturi: kapının, quizin, kartların, yanılgının ve "Sıra sende"nin sayıları modelden gelir', () => {
    const { concept, sim, config, defaults, solve, speeds } = venturiStates();
    const { cards } = concept;
    const show = (params: SimParams, id: string) => squash(formatById(sim, sim.solve(params), id));
    const kpa = (params: SimParams) => show(params, 'deltaP').replace(/,0 kPa$/u, ' kPa');
    const choice = (item: string) => {
      const entry = cards.quiz.find((quiz) => quiz.id === item);
      if (entry?.type !== 'choice') throw new Error(`${item} seçmeli madde olmalı`);
      return { ...entry, labels: entry.options.map((option) => squash(option.label)), prompt: squash(entry.prompt), explanation: squash(entry.explanation ?? '') };
    };
    // Kapı: "debi Q iken 30 kPa, debi 2Q olursa": gösteri giriş hızını, dolayısıyla debiyi iki katına çıkarır.
    const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, defaults);
    expect(solve(shown).q! / solve(defaults).q!).toBe(2);
    expect(squash(concept.data.predict.prompt)).toContain(`gösterge ${kpa(defaults)} okuyor. Debi 2Q olursa`);
    // q1: 30 kPa'dan 270 kPa'ya (varsayılan ve en büyük hız): fark 9, debi 3 katı; 81, farkın karesi.
    const fastest = { ...defaults, v1: speeds.at(-1)! };
    const q1 = choice('q1');
    expect(q1.prompt).toBe(`Gösterge ${kpa(defaults)}'dan ${kpa(fastest)}'ya çıktı. Debi kaç katına çıktı?`);
    const dpRatio = solve(fastest).deltaP! / solve(defaults).deltaP!;
    const qRatio = solve(fastest).q! / solve(defaults).q!;
    expect([dpRatio, qRatio]).toEqual([9, 3]);
    expect(q1.labels).toEqual([`${qRatio} katına`, `${dpRatio} katına`, `${dpRatio ** 2} katına`]);
    expect(q1.correct).toBe('a');
    expect(q1.explanation).toBe(`Fark ${dpRatio} katına çıktı; debi farkın karekökü gibi değişir: √${dpRatio} = ${qRatio}.`);
    // q2: iki hat, biri varsayılan hattın (200 kPa), öbürü "Hat basıncı iki katı" ayarının (400 kPa) basıncında;
    // özdeş ölçerlerde aynı fark aynı debidir. Hazır ayar giriş hızına dokunmaz: o anki debide kalır.
    const line = config.presets.find((preset) => preset.id === 'hat-basinci')!;
    expect(Object.keys(line.values)).not.toContain('v1');
    const doubled = sim.normalize(line.values, defaults);
    const [low, high] = [Number(defaults.p1) / 1000, Number(doubled.p1) / 1000];
    expect([low, high]).toEqual([200, 400]);
    const q2 = choice('q2');
    expect(q2.prompt).toBe(
      `Özdeş iki ölçer iki ayrı su hattına takılı ve ikisi de aynı farkı okuyor. Hatlardan birinin basıncı ${low} kPa, ` +
        `öbürününki ${high} kPa. Hangi hatta debi daha büyük?`,
    );
    expect(q2.labels).toEqual(['İkisinde aynı', `${high} kPa'lık hatta`, `${low} kPa'lık hatta`]);
    expect(q2.correct).toBe('a');
    // Hazır ayarın açıklaması: hattın basıncı 400 kPa; her giriş hızında giriş ve boğaz 200 kPa'lık hattakinden
    // aynı kadar yüksek, fark (ibre) ve debi aynı.
    expect(squash(line.description ?? '')).toBe(
      `Hattın basıncı ${high} kPa: tabloda giriş ve boğaz basıncı aynı kadar yüksek okunur. İbre yerinden oynamaz; ` +
        'aynı debide fark hattın basıncından bağımsızdır.',
    );
    for (const v1 of speeds) {
      const before = solve({ ...defaults, v1 });
      const after = solve(sim.normalize(line.values, { ...defaults, v1 }));
      const where = `v₁ = ${v1}`;
      expect(after.v1, where).toBe(v1);
      expect(after.p1! - after.p2!, where).toBeCloseTo(before.p1! - before.p2!, 6);
      expect(after.deltaP, where).toBe(before.deltaP);
      expect(after.q, where).toBe(before.q);
      expect(after.p1! - before.p1!, where).toBeCloseTo((high - low) * 1000, 6);
      expect(after.p2! - before.p2!, where).toBeCloseTo((high - low) * 1000, 6);
    }
    // q3: 120 kPa gösterinin farkı; kayıplı ölçerde çıkış girişten farkın küçük bir kesri (%10) kadar düşük.
    const q3 = choice('q3');
    expect(q3.prompt).toContain(`venturimetre ${kpa(shown)} okuyor`);
    expect(q3.labels[0]).toBe(`${kpa(shown)}'ya yakın`);
    const lossy = solve({ ...shown, loss: true });
    expect((lossy.p1! - lossy.p3!) / lossy.deltaP!).toBeLessThan(0.2);
    expect(lossy.p3!).toBeLessThan(lossy.p1!);
    expect(q3.correct).toBe('b');
    // q4: aynı debide daha dar boğaz: fark da kayıp da büyür.
    const narrow = solve({ ...shown, loss: true, a2: 10 });
    expect(narrow.deltaP!).toBeGreaterThan(lossy.deltaP!);
    expect(narrow.lossPressure!).toBeGreaterThan(lossy.lossPressure!);
    expect(narrow.q).toBe(lossy.q);
    expect(choice('q4').correct).toBe('a');
    // Kartlar: debi üçte birine inince fark dokuzda birine (s2'nin "yarıya → dörtte bire"sinden başka bir oran);
    // fark 4 katına çıkınca debi 2 katına.
    expect(solve({ ...defaults, v1: 1 }).deltaP! / solve({ ...defaults, v1: 3 }).deltaP!).toBeCloseTo(1 / 9, 12);
    expect(solve({ ...defaults, v1: 1 }).q! / solve({ ...defaults, v1: 3 }).q!).toBeCloseTo(1 / 3, 12);
    const card = (id: string) => squash(cards.flashcards.find((entry) => entry.id === id)!.back);
    const front = (id: string) => squash(cards.flashcards.find((entry) => entry.id === id)!.front);
    expect(front('f2')).toBe('Debi üçte birine inerse venturimetrenin farkı ne olur?');
    expect(card('f2')).toBe('Dokuzda birine iner: fark debinin karesiyle büyür.');
    expect(solve(shown).deltaP! / solve(defaults).deltaP!).toBe(4);
    expect(card('f3')).toMatch(/^2 katına/u);
    // Yanılgı: "120 kPa okuyorsa" gösterinin farkıdır.
    const loss = concept.misconceptions.find((entry) => entry.id === 'meter-reading-is-loss')!;
    expect(squash(loss.data.claim)).toContain(`${kpa(shown)} okuyorsa akış, ölçerden geçerken ${kpa(shown)} basınç kaybeder`);
    // "Sıra sende": soru modelin çözdüğü ölçeri ve farkı yazar; cevaplar 3,00 m/s ve 15,00 L/s.
    const { faded } = concept.data.worked;
    const given = sim.normalize(faded.given, defaults);
    const solved = solve(given);
    const prompt = squash(faded.prompt);
    for (const text of [`giriş kesiti ${solved.a1} cm²`, `boğaz ${show(given, 'a2')}`, `göstergesi ${show(given, 'deltaP')} okuyor`]) {
      expect(prompt).toContain(text);
    }
    expect(faded.fields.map((field) => show(given, quantityOf(field)))).toEqual(['3,00 m/s', '15,00 L/s']);
    // Çözümlü örnek ve "Sıra sende" Bernoulli'nin venturimetre durumunu (30 kPa) tekrar etmez.
    expect(solved.deltaP).not.toBe(solve(defaults).deltaP);
    // Çözümlü örneğin sayıları sabittir (canlı değil; açılışta canlı örnek 30 kPa yazardı) ve modelin v₁ = 5 m/s
    // durumundan gelir: 187,5 kPa → 5,00 m/s → 25,00 L/s.
    const worked = concept.data.worked;
    const used = [worked.intro, ...worked.steps.map((step) => step.text)].map(squash);
    expect(used.join(' ')).not.toMatch(/\{\{/u);
    const example = { ...defaults, v1: 5 };
    const ex = solve(example);
    const area1 = ex.a1! / 1e4;
    expect([show(example, 'deltaP'), show(example, 'v1'), show(example, 'q'), show(example, 'rho'), show(example, 'a1'), show(example, 'a2')]).toEqual([
      '187,5 kPa',
      '5,00 m/s',
      '25,00 L/s',
      '1000 kg/m³',
      '50,0 cm²',
      '12,5 cm²',
    ]);
    // Giriş varsayımdır, o anki okuma değil: simülasyondaki gösterge çoğu durumda başka bir sayı okur.
    expect(used[0]).toBe(`Simülasyondakiyle aynı ölçerde gösterge ${show(example, 'deltaP')} okuyor. Debiyi bu farktan geri hesaplayalım.`);
    expect(used[1]).toBe(`ρ = ${show(example, 'rho')}, A₁ = ${ex.a1} cm², A₂ = ${show(example, 'a2')}, göstergenin okuduğu fark Δp = ${show(example, 'deltaP')}.`);
    expect(used[2]).toBe(`A₁/A₂ = ${ex.areaRatio}, (A₁/A₂)² − 1 = ${ex.areaRatio! ** 2 - 1}`);
    const inside = (2 * ex.deltaP!) / (ex.rho! * (ex.areaRatio! ** 2 - 1));
    expect(used[3]).toBe(`v₁ = √(2 × 187 500 Pa / (${ex.rho} kg/m³ × ${ex.areaRatio! ** 2 - 1})) = √${inside} m/s = ${show(example, 'v1')}`);
    expect(ex.deltaP).toBe(187500);
    expect(used[4]).toBe(
      `Q = ${comma(area1, 3)} m² × ${show(example, 'v1')} = ${comma(ex.q! / 1000, 3)} m³/s = ${show(example, 'q')}`,
    );
    expect(squash(faded.fields[0]!.hint ?? '')).toContain(`A₁/A₂ = ${solved.areaRatio}`);
  });

  /**
   * Pitot Tüpü sayfasında ulaşılabilen bütün durumlar: üç irtifa × gerçek hava hızının her adımı (10-80 m/s,
   * adım 1). Başka kontrol yoktur; kesit, dış basınç ve kayıp sabittir (`viewOptions.pitot.fixed`), tek hazır
   * ayar da her parametreyi verir.
   */
  const pitotStates = () => {
    const concept = conceptOf(PITOT);
    const sim = simOf(concept);
    const config = concept.data.sim!;
    const defaults = sim.normalize(config.defaults);
    const speeds = gridOf(sim.range('v1', defaults));
    const fluid = sim.params.find((param) => param.id === 'fluid');
    if (fluid?.kind !== 'choice') throw new Error('Pitot: irtifa bir seçim olmalı');
    const altitudes = fluid.options.map((option) => option.value);
    const states = altitudes.flatMap((altitude) => speeds.map((v1) => sim.normalize({ fluid: altitude, v1 }, defaults)));
    const solve = (params: SimParams) => sim.solve(params) as Record<string, number>;
    const show = (params: SimParams, id: string) => squash(formatById(sim, sim.solve(params), id));
    const at = (altitude: string, v1: number) => sim.normalize({ fluid: altitude, v1 }, defaults);
    const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, defaults);
    return { concept, sim, config, defaults, speeds, altitudes, states, solve, show, at, shown };
  };

  /** Sayfanın öğrenciye yazdığı düz metin alanları (kimlikler, koşullar, parametre değerleri ve formüller dışında). */
  const PROSE_KEY =
    /(?:^|\.)(?:title|seo_title|description|hook|prompt|label|feedback|goal|short|hint|success|note|text|condition|why|intro|claim|whyWrong|explanation|front|back|selfExplainPrompt)$|^assumptions\[\d+\]$/;

  /** Kart dosyasında metin olmayan alanlar: kimlikler, doğru seçeneğin kimliği, kart türü, yanılgı bağı. */
  const CARD_KEY = /(?:^|\.)(?:id|correct|kind|type|misconception)$/;

  it('Pitot: her durumda Ma < 0,3, uyarı yok ve model geçerli; kontroller hız ve irtifa, tek hazır ayar', () => {
    const { sim, config, defaults, speeds, altitudes, states, solve, at } = pitotStates();
    expect(altitudes).toEqual(['isa0', 'isa3', 'isa6']);
    expect(altitudes.map((altitude) => PITOT_ALTITUDE_KM[altitude as keyof typeof PITOT_ALTITUDE_KM])).toEqual([0, 3, 6]);
    expect([speeds[0], speeds.at(-1), speeds.length]).toEqual([10, 80, 71]);
    expect(states).toHaveLength(213);
    let largest = 0;
    for (const params of states) {
      const n = solve(params);
      const where = JSON.stringify(params);
      expect([n.cavitating, n.unphysical, n.belowAtmosphere, n.compressibilityWarning, modelState(sim, n as never)], where).toEqual([
        false,
        false,
        false,
        false,
        'ok',
      ]);
      expect(n.lossPressure, where).toBe(0);
      // Ma o irtifanın ses hızıyla: v₁/a. Düz akımda v₂ = v₁.
      expect(n.mach2, where).toBeCloseTo(n.v1! / isa(PITOT_ALTITUDE_KM[params.fluid as keyof typeof PITOT_ALTITUDE_KM]).soundSpeed, 12);
      expect(n.mach2!, where).toBeLessThan(MACH_LIMIT);
      // Gösterge farkı deniz seviyesi yoğunluğuyla hıza çevirir: V_g = V·√(ρ/ρ₀); V − V_g ve oran aynı modelden.
      expect(n.vIndicated, where).toBeCloseTo(n.v1! * Math.sqrt(n.rho! / PITOT_CAL_DENSITY), 9);
      expect(n.vLag, where).toBeCloseTo(n.v1! - n.vIndicated!, 9);
      expect(n.indicatedRatio, where).toBeCloseTo(n.vIndicated! / n.v1!, 12);
      largest = Math.max(largest, n.mach2!);
    }
    // En büyük Ma 6 km ve 80 m/s'de, 0,26'nın altında (sim yorumu "Ma < 0,26").
    expect(largest).toBeCloseTo(solve(at('isa6', 80)).mach2!, 12);
    expect(largest).toBeLessThan(0.26);
    // Kontroller yalnızca gerçek hava hızı ve irtifa; çizim Pitot sondası.
    expect(config.primary).toEqual(['v1', 'fluid']);
    expect(config.secondary).toEqual([]);
    expect(config.view).toEqual({ pitot: true });
    expect(config.defaults).toEqual({ fluid: 'isa6', v1: 50, a2: 50, p1: 0, loss: false });
    // Tek hazır ayar: deniz seviyesinde 50 m/s, ibre ile pembe işaret çakışır (gösterge hızı = gerçek hız).
    expect(config.presets.map((preset) => preset.id)).toEqual(['deniz']);
    const sea = sim.normalize(config.presets[0]!.values, defaults);
    expect(sea).toEqual({ ...defaults, fluid: 'isa0', v1: 50 });
    expect(solve(sea).vIndicated).toBeCloseTo(50, 9);
    expect(solve(sea).vLag).toBeCloseTo(0, 9);
    const others = CONCEPTS.filter((entry) => entry.data.canonical_id !== PITOT).flatMap((entry) => entry.data.sim?.presets ?? []);
    expect(others.map((other) => other.id)).not.toContain('deniz');
  });

  it('Pitot: görevler ızgarada komşu adımlarda tamamlanır; hedefler mutlak, onaylar tamamlayan her durumda doğru', () => {
    const { sim, config, defaults, speeds, altitudes, states, solve, show, at, shown } = pitotStates();
    type Challenge = (typeof config.challenges)[number];
    const holds = (params: SimParams, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...params, ...sim.solve(params) });
    // Açılıştan, gösterinin sonundan ve hazır ayardan (ikisinin üstüne uygulanmış) hiçbir görev tamamlanmaz.
    const presets = config.presets.flatMap((preset) => [defaults, shown].map((idle) => sim.normalize(preset.values, idle)));
    expect(shown).toEqual({ ...defaults, v1: 74 });
    for (const challenge of config.challenges) {
      for (const params of [defaults, shown, ...presets]) expect(holds(params, challenge), `${challenge.id} ${JSON.stringify(params)}`).toBe(false);
    }
    const [indicated, lag] = config.challenges as [Challenge, Challenge];
    expect([indicated.id, lag.id]).toEqual(['gosterge-50', 'aciklik-20']);
    const completing = (challenge: Challenge) => states.filter((params) => holds(params, challenge));
    const byAltitude = (challenge: Challenge) =>
      Object.fromEntries(altitudes.map((altitude) => [altitude, completing(challenge).filter((p) => p.fluid === altitude).map((p) => p.v1)]));
    expect(byAltitude(indicated)).toEqual({ isa0: [], isa3: [], isa6: [67, 68, 69] });
    expect(byAltitude(lag)).toEqual({ isa0: [], isa3: [], isa6: [76, 77, 78, 79, 80] });
    // 3 km'de ve deniz seviyesinde ikinci görev fiziksel olarak ulaşılamaz: en büyük açıklık 20 m/s'nin altında.
    expect(solve(at('isa3', 80)).vLag).toBeLessThan(20);
    for (const challenge of [indicated, lag]) {
      const found = byAltitude(challenge).isa6 as number[];
      expect(found.length).toBeGreaterThanOrEqual(2);
      expect(found.every((v, i) => i === 0 || speeds.indexOf(v) === speeds.indexOf(found[i - 1]!) + 1), challenge.id).toBe(true);
    }

    // T1: hedef koşulu aynen anlatır (6 km, 49 ≤ V_g ≤ 51); ipucu yön vermez (açılıştan artırılır, gösteri sonundan azaltılır).
    expect(indicated.conditions).toEqual([
      { quantity: 'fluid', op: 'is', value: 'isa6' },
      { quantity: 'vIndicated', op: 'gte', value: 49 },
      { quantity: 'vIndicated', op: 'lte', value: 51 },
    ]);
    expect(squash(indicated.goal)).toBe("6 km'de gösterge hızını 49-51 m/s arasına getir.");
    expect(solve(defaults).vIndicated).toBeLessThan(49);
    expect(solve(shown).vIndicated).toBeGreaterThan(51);
    expect(squash(indicated.hint ?? '')).toBe('Gösterge hızı okuması 50 m/s dolayına gelene kadar hızı ayarla; pembe işaret nerede duruyor?');
    for (const text of [indicated.goal, indicated.hint ?? '', indicated.success, lag.goal, lag.hint ?? '', lag.success]) {
      expect(text).not.toMatch(/artır|azalt|indir|yükselt|çıkar|katına/u);
    }
    // Onay: gösterge 50 dolayında (49-51), gerçek hız 67-69 m/s; fark deniz seviyesinde 50 m/s'nin farkının ±%5'inde.
    const solvedT1 = completing(indicated).map((params) => solve(params));
    const [low, high] = [Math.min(...solvedT1.map((n) => n.v1!)), Math.max(...solvedT1.map((n) => n.v1!))];
    expect(squash(indicated.success)).toBe(
      `Gösterge 50 dolayında, uçak havaya göre ${low}-${high} m/s ile gidiyor. Okunan fark, deniz seviyesinde yaklaşık 50 m/s'nin farkı.`,
    );
    const sea50 = solve(at('isa0', 50)).dyn1!;
    for (const n of solvedT1) {
      expect(Math.abs(n.vIndicated! - 50)).toBeLessThanOrEqual(1);
      expect(Math.abs(n.dyn1! / sea50 - 1)).toBeLessThan(0.05);
    }
    // Kanat yalnızca gövdede ve "Akılda kalsın"da: başarı cümlesi onu tekrar etmez.
    expect(indicated.success).not.toMatch(/kanat/u);

    // T2: V − V_g > 20 (kesin büyük, hedef "geçsin" der); onay "20 m/s'yi geçti" ve 6 km'de oran 0,73: tamamlayan her durumda.
    expect(lag.conditions).toEqual([{ quantity: 'vLag', op: 'gt', value: 20 }]);
    expect(squash(lag.goal)).toBe("Gerçek hava hızı ile gösterge hızı arasındaki açıklık 20 m/s'yi geçsin.");
    expect(squash(lag.success)).toBe(`Açıklık 20 m/s'yi geçti, ama oran aynı: 6 km'de gösterge her hızda gerçek hızın yaklaşık ${show(at('isa6', 50), 'indicatedRatio')}'ü.`);
    for (const params of completing(lag)) {
      const n = solve(params);
      expect(n.vLag!).toBeGreaterThan(20);
      expect(params.fluid).toBe('isa6');
      expect(show(params, 'indicatedRatio')).toBe('0,73');
    }
    // "her hızda": 6 km'de oran hızdan bağımsız.
    expect(new Set(speeds.map((v1) => show(at('isa6', v1), 'indicatedRatio')))).toEqual(new Set(['0,73']));

    // Öğrenci koşulu tabloda okur: her durumda, tablonun yuvarladığı değer koşulu ham değerle aynı biçimde
    // karşılar ya da karşılamaz. (75 m/s'de açıklık 19,96, tabloda "20,0": "en az 20" deseydi tamamlanmamış
    // bir görevin hedefini tablo karşılanmış gösterirdi; "20'yi geçsin" demek, 20,0'ı dışarıda bırakır.)
    const compare = (op: string, a: number, b: number) => (op === 'lt' ? a < b : op === 'lte' ? a <= b : op === 'gt' ? a > b : a >= b);
    const mismatched: string[] = [];
    const numeric = (condition: Challenge['conditions'][number]) =>
      'op' in condition && typeof condition.value === 'number' && ['lt', 'lte', 'gt', 'gte'].includes(condition.op);
    for (const challenge of config.challenges) {
      expect(challenge.conditions.some(numeric), challenge.id).toBe(true);
      for (const params of states) {
        const read = challenge.conditions.every((condition) =>
          numeric(condition)
            ? compare(
                condition.op,
                Number(show(params, condition.quantity).replace(/\s.*$/u, '').replace(',', '.')),
                condition.value as number,
              )
            : evaluateConditions([condition], { ...params, ...sim.solve(params) }),
        );
        if (read !== holds(params, challenge)) mismatched.push(`${challenge.id} ${JSON.stringify(params)}: tabloya göre ${read}`);
      }
    }
    expect(mismatched).toEqual([]);
  });

  it('Pitot: çekirdekte Mach sayısı, yolcu uçağı ve kapının yönü yok; kanat iddiası bir kez gövdede, bir kez "Akılda kalsın"da', () => {
    const { concept, config } = pitotStates();
    const { data, cards } = concept;
    const body = squash(bodyProse(concept.body));
    const sticky = cards.sticky.map((entry) => squash(entry.text));
    const core = [
      data.hook,
      data.predict.prompt,
      ...data.predict.options.map((option) => option.label),
      ...stringsIn(config.challenges).map((entry) => entry.text),
      ...stringsIn(config.presets).map((entry) => entry.text),
      data.formulas[0]!.label,
      data.formulas[0]!.note ?? '',
      body,
      ...stringsIn(cards.quiz).map((entry) => entry.text),
      ...sticky,
      cards.selfExplainPrompt,
    ].map(squash);
    const coreText = core.join('\n');
    // Mach sayısı çekirdekte yazılmaz (ne sayı ne canlı değer); yolcu uçağı yalnızca Derinleş'te, sayısız.
    expect(coreText).not.toMatch(/Mach|(?<!\p{L})Ma(?!\p{L})/u);
    expect(concept.body).not.toMatch(/<Canli id="mach2"/u);
    expect(coreText).not.toMatch(/yolcu/iu);
    expect(data.formulas.filter((formula) => !formula.depth).map((formula) => formula.id)).toEqual(['pitot']);
    const everything = [
      ...stringsIn(data).filter((entry) => PROSE_KEY.test(entry.at)).map((entry) => entry.text),
      body,
      ...stringsIn(cards).map((entry) => entry.text),
      ...concept.misconceptions.flatMap((entry) => stringsIn(entry.data)).map((entry) => entry.text),
    ];
    const sentences = everything.flatMap((text) => squash(text).split(/(?<=[.!?])\s+/u));
    const airliner = sentences.filter((sentence) => /yolcu/iu.test(sentence));
    expect(airliner.length).toBeGreaterThan(0);
    expect(airliner.filter((sentence) => /\d/.test(sentence))).toEqual([]);

    // Kilitli kapının altındaki gövde kapının cevabının yönünü söylemez: gövdede elle yazılmış sayı yok,
    // kapının cevabı olan büyüklük (gösterge hızı) ve ondan türeyenler canlı yazılmaz, yön sözcükleri yok.
    expect(body).not.toMatch(/\d/);
    expect(concept.body).not.toMatch(/<Canli id="(?:vIndicated|vLag|indicatedRatio|dyn1|rho)"/u);
    expect(body.toLocaleLowerCase('tr')).not.toMatch(/yüksekte|yanlış|küçü|düşük|(?<!\p{L})az(?!\p{L})|azal|fazla|seyrek|büyü/u);
    // Delikler lejanttaki terimlerle; "durma deliği durma basıncını" tekrarı yok.
    expect(body).not.toMatch(/durma deliği durma/u);
    for (const phrase of [
      "Sondanın ucundaki durma deliği p₀'ı, yanındaki statik delikler p'yi alır;",
      'gösterge yalnızca farkı, ½ρV²\'yi okur',
      'Hız yazıları bu farkın deniz seviyesi standart havasıyla',
      'pembe işaret gerçek hava hızını',
      'ibre mi kıpırdıyor, işaret mi, hiçbiri mi?',
      'Kanadın taşıması da, aynı hücum açısında, ½ρV² ile orantılıdır. Gösterge kanadın hissettiği farkı okur; tutunma ve kalkış hızları bu yüzden gösterge hızıyla izlenir.',
    ]) {
      expect(body).toContain(phrase);
    }
    // Kanadın taşıması modelde yoktur: iddia çekirdekte iki kez (gövde, "Akılda kalsın"); "pilot gösterge hızıyla uçar" yok.
    expect(core.filter((text) => /taşıması da/u.test(text))).toHaveLength(2);
    expect(sticky.filter((text) => /taşıması da/u.test(text))).toHaveLength(1);
    expect(everything.join('\n')).not.toMatch(/gösterge hızıyla uçar/u);
    // Quizin hiçbir cevabı gövdede ya da "Akılda kalsın"da aynen yazmaz; hiçbir madde kapının sorusunu tekrar etmez.
    for (const item of cards.quiz) {
      if (item.type !== 'choice') continue;
      const answer = squash(item.options.find((option) => option.id === item.correct)!.label);
      for (const text of [body, ...sticky]) expect(text, item.id).not.toContain(answer);
      expect(squash(item.prompt)).not.toBe(squash(data.predict.prompt));
    }
  });

  it('Pitot: metindeki her sayı modelden, standart atmosferden ya da görevlerin sınırlarından gelir (0,73 dahil)', () => {
    const { concept, sim, config, defaults, speeds, show, at, solve } = pitotStates();
    const { data, cards } = concept;
    const texts = [
      ...stringsIn(data).filter((entry) => PROSE_KEY.test(entry.at)).map((entry) => ({ at: entry.at, text: entry.text })),
      { at: 'body', text: bodyProse(concept.body) },
      ...stringsIn(cards)
        .filter((entry) => !CARD_KEY.test(entry.at))
        .map((entry) => ({ at: `cards.${entry.at}`, text: entry.text })),
      ...concept.misconceptions.flatMap((entry) => stringsIn(entry.data).map((item) => ({ at: `${entry.id}.${item.at}`, text: item.text }))),
    ];
    const isa0 = isa(0);
    const isa3 = isa(3);
    const isa6 = isa(6);
    const c = (value: number, digits: number) => comma(value, digits);
    // Çözümlü örnek: 3 km'de gösterge 45 m/s. Gerçek hız modelde vIndicated = 45 olan hızdır.
    const shown45 = 45 / Math.sqrt(isa3.density / PITOT_CAL_DENSITY);
    // Normalleştirme hızı kaydırıcının adımına yuvarlardı: örnek ızgarada olmayan bir hızdır, doğrudan çözülür.
    const example: SimParams = { ...defaults, fluid: 'isa3', v1: shown45 };
    expect(solve(example).vIndicated).toBeCloseTo(45, 9);
    const known = new Map<string, string>([
      // Standart atmosfer (atmosphere.ts) ve sayfadaki irtifalar
      [c(ISA_T0, 2), 'T₀'],
      [c(ISA_LAPSE_PER_KM, 1), 'L'],
      [String(ISA_P0).replace(/(\d)(?=(\d{3})+$)/u, '$1 '), 'p₀'],
      [c(ISA_EXPONENT, 4), 'basınç üssü'],
      [c(AIR_R, 2), 'R'],
      [c(AIR_GAMMA, 1), 'γ'],
      [c(isa3.temperature, 2), 'T (3 km)'],
      [c(isa3.pressure / 1000, 1), 'p (3 km) [kPa]'],
      [c(isa3.density, 3), 'ρ (3 km)'],
      [c(isa3.soundSpeed, 1), 'a (3 km)'],
      [c(isa6.density, 3), 'ρ (6 km)'],
      [c(isa6.soundSpeed, 1), 'a (6 km)'],
      [c(isa0.density, 3), 'ρ₀'],
      ['0', 'irtifa'],
      ['3', 'irtifa'],
      ['6', 'irtifa'],
      [c(MACH_LIMIT, 1), 'Ma sınırı'],
      ['1', 'oran 1 (deniz seviyesi)'],
      ['2', 'farktan hız bağıntısındaki 2'],
      // Model: kapı (açılış), hazır ayar, görevler, quiz, çözümlü örnek ve "Sıra sende"
      [show(defaults, 'vIndicated').replace(/ m\/s$/u, ''), 'açılışta gösterge hızı'],
      [show(at('isa0', 50), 'vIndicated').replace(/ m\/s$/u, ''), 'deniz seviyesinde 50 m/s'],
      [String(Math.round(solve(at('isa0', 50)).dyn1!)), 'deniz seviyesinde 50 m/s farkı [Pa]'],
      [show(at('isa6', 50), 'indicatedRatio'), 'gösterge oranı (6 km)'],
      [show(at('isa3', 50), 'indicatedRatio'), 'gösterge oranı (3 km)'],
      [show(at('isa3', 40), 'vLag').replace(/ m\/s$/u, ''), 'q2: 3 km, 40 m/s açıklığı'],
      [show(at('isa3', 80), 'vLag').replace(/ m\/s$/u, ''), 'q2: 3 km, 80 m/s açıklığı'],
      [c(50 / Math.sqrt(isa6.density / PITOT_CAL_DENSITY), 1), 'q3: 6 km, gösterge 50 m/s için gerçek hız'],
      [c(50 * (PITOT_CAL_DENSITY / isa6.density), 1), 'q3: karekökü unutulmuş çeldirici'],
      [String(Math.round(0.5 * PITOT_CAL_DENSITY * 45 * 45)), 'çözümlü örnek: fark [Pa]'],
      [c(solve(example).v1!, 1), 'çözümlü örnek: gerçek hız'],
      [show(example, 'mach2'), 'çözümlü örnek: Ma'],
      // Kaynaklar ve kaza (fizik değil)
      ['1996', 'Birgenair kaza yılı'],
      ['301', 'Birgenair sefer numarası'],
      ['7488', 'ICAO belge numarası'],
      ['5', 'Çengel ve Cimbala bölüm numarası'],
    ]);
    // Kaydırıcının değerleri ve görev sınırları (hepsi ızgarada ya da koşulda)
    const bounds = config.challenges.flatMap((challenge) => challenge.conditions.map((condition) => ('value' in condition ? condition.value : null)));
    for (const value of bounds) if (typeof value === 'number') known.set(String(value), 'görev sınırı');
    const used = new Set<string>();
    const unknown: string[] = [];
    for (const { at: where, text } of texts) {
      for (const match of squash(text).matchAll(/\d+(?: \d{3})*(?:,\d+)?/gu)) {
        const token = match[0];
        const integer = /^\d+$/u.test(token) && speeds.includes(Number(token));
        if (known.has(token)) used.add(token);
        else if (!integer) unknown.push(`${where}: ${token}`);
      }
    }
    expect(unknown).toEqual([]);
    // Tablo boş geçmesin: özel sayılar gerçekten metinde.
    for (const token of ['0,73', '1,225', '0,660', '316,4', '36,7', '1531', '5,5', '11,1', '68,1', '92,8', '1240', '52,2', '0,86', '328,6', '0,16']) {
      expect(used.has(token), token).toBe(true);
    }
    // 0,73: gösterge oranı √(ρ/ρ₀), 6 km'de; her yazıldığı yerde bu değer.
    expect(c(Math.sqrt(isa6.density / PITOT_CAL_DENSITY), 2)).toBe('0,73');
    expect(texts.filter(({ text }) => text.includes('0,73')).map(({ at: where }) => where)).toEqual([
      'sim.challenges[1].success',
      'cards.sticky[1].text',
    ]);

    // Çözümlü örneğin adımları, modelin ve standart atmosferin sayılarıyla, aynen.
    const steps = data.worked.steps.map((step) => squash(step.text));
    expect(squash(data.worked.intro)).toBe("Küçük bir uçak standart atmosferde 3 km'de uçuyor; hız göstergesi 45 m/s okuyor. Gerçek hava hızı nedir?");
    expect(steps[0]).toBe(
      `T = ${c(ISA_T0, 2)} − ${c(ISA_LAPSE_PER_KM, 1)} × 3 = ${c(isa3.temperature, 2)} K; p = 101 325 × (${c(isa3.temperature, 2)}/${c(ISA_T0, 2)})^${c(ISA_EXPONENT, 4)} ≈ ${c(isa3.pressure / 1000, 1)} kPa; ` +
        `ρ = p/(${c(AIR_R, 2)} × ${c(isa3.temperature, 2)}) ≈ ${c(isa3.density, 3)} kg/m³.`,
    );
    const dp45 = 0.5 * PITOT_CAL_DENSITY * 45 * 45;
    expect(steps[1]).toBe(`p₀ − p = ½ × ${c(PITOT_CAL_DENSITY, 3)} × 45² ≈ ${Math.round(dp45)} Pa`);
    // Yuvarlanmış ara değerlerle de, modelin kendi değeriyle de aynı sonuç.
    expect(c(Math.sqrt((2 * Math.round(dp45)) / Number(c(isa3.density, 3).replace(',', '.'))), 1)).toBe(c(solve(example).v1!, 1));
    expect(steps[2]).toBe(
      `V = √(2 × ${Math.round(dp45)} / ${c(isa3.density, 3)}) ≈ ${c(solve(example).v1!, 1)} m/s. Gösterge gerçek hızın √(${c(isa3.density, 3)}/${c(PITOT_CAL_DENSITY, 3)}) ≈ ${show(example, 'indicatedRatio')}'sını okuyor.`,
    );
    expect(steps[3]).toBe(
      `a = √(${c(AIR_GAMMA, 1)} × ${c(AIR_R, 2)} × ${c(isa3.temperature, 2)}) ≈ ${c(isa3.soundSpeed, 1)} m/s; Ma ≈ ${show(example, 'mach2')} < ${c(MACH_LIMIT, 1)}: sıkıştırılamaz bağıntı geçerli.`,
    );
    expect(solve(example).soundSpeed).toBeCloseTo(isa3.soundSpeed, 9);

    // "Sıra sende": 6 km'nin yoğunluğu ve ses hızı soruda, cevaplar modelden (44,0 m/s ve 0,19).
    const { faded } = data.worked;
    const given = sim.normalize(faded.given, defaults);
    expect(given).toEqual(at('isa6', 60));
    expect(squash(faded.prompt)).toBe(
      `Standart atmosferde 6 km'de (ρ ≈ ${show(given, 'rho')}, a ≈ ${show(given, 'soundSpeed')}) bir uçak havaya göre 60 m/s ile uçuyor. ` +
        'Hız göstergesi ne okur, Mach sayısı kaçtır?',
    );
    expect(faded.fields.map((field) => show(given, quantityOf(field)))).toEqual(['44,0 m/s', '0,19']);

    // Quiz: q1'in "yarısı" 6 km'nin dış basıncı; q2'nin dört sayısı modelden.
    const choice = (id: string) => {
      const entry = cards.quiz.find((quiz) => quiz.id === id);
      if (entry?.type !== 'choice') throw new Error(`${id} seçmeli madde olmalı`);
      return entry;
    };
    expect(squash(choice('q1').prompt)).toContain("6 km'de dış basınç deniz seviyesindekinin yaklaşık yarısı");
    expect(isa6.pressure / ISA_P0).toBeGreaterThan(0.4);
    expect(isa6.pressure / ISA_P0).toBeLessThan(0.6);
    // Dış basınç modelde farkı değiştirmez: aynı yoğunluk ve hızda fark ½ρV² (p₁ farkta sadeleşir).
    for (const v1 of [10, 50, 80]) expect(solve(at('isa6', v1)).dyn1).toBeCloseTo(0.5 * isa6.density * v1 * v1, 6);
    // q2 (pitot-reads-speed): 3 km'de 40 ve 80 m/s'nin açıklıkları modelden; çeldiriciler yanılgının cevabı
    // (sıfır: gösterge gerçek hızı okur) ve sabit eksik. Kapının irtifası (6 km) ve yönü soruda yazmaz.
    const q2 = choice('q2');
    const lag40 = show(at('isa3', 40), 'vLag');
    const lag80 = show(at('isa3', 80), 'vLag');
    expect([lag40, lag80]).toEqual(['5,5 m/s', '11,1 m/s']);
    expect(squash(q2.prompt)).toBe(
      "Uçak 3 km'de önce 40 m/s, sonra 80 m/s gerçek hava hızıyla uçuyor. Gerçek hız ile gösterge hızı arasındaki açıklık?",
    );
    expect(q2.misconception).toMatchObject({ id: 'pitot-reads-speed' });
    expect(q2.options.map((option) => squash(option.label))).toEqual([
      'İkisinde de sıfır',
      `İkisinde de yaklaşık ${lag40}`,
      `Yaklaşık ${lag40.replace(/ m\/s$/u, '')} ve ${lag80}`,
    ]);
    expect(q2.correct).toBe('c');
    // Seçeneklerin uzunluğu dengeli: doğru seçenek en uzun değil (uzunluk ipucu vermez).
    const lengths = q2.options.map((option) => [...squash(option.label)].length);
    const correctLength = lengths[q2.options.findIndex((option) => option.id === q2.correct)]!;
    expect(correctLength).toBeLessThan(Math.max(...lengths));
    expect(Math.max(...lengths) / Math.min(...lengths)).toBeLessThan(2);
    expect(squash(q2.explanation ?? '')).toContain(`3 km'de bu oran yaklaşık ${show(at('isa3', 40), 'indicatedRatio')}`);
    expect(squash(q2.prompt)).not.toMatch(/6 km|(?<!\p{L})az(?!\p{L})|düşük|küçük/u);
    // q3 (ias-is-wrong): aynı taşıma aynı gösterge hızı; cevap gerçek hızdır, çekirdekte yazmaz. Çeldiriciler
    // yanılgının cevabı (gerçek hız 50 m/s) ve karekökü unutmak.
    const q3 = choice('q3');
    const true50 = 50 / Math.sqrt(isa6.density / PITOT_CAL_DENSITY);
    expect(solve({ ...defaults, fluid: 'isa6', v1: true50 }).vIndicated).toBeCloseTo(50, 9);
    expect(q3.misconception).toMatchObject({ id: 'ias-is-wrong' });
    expect(q3.options.map((option) => squash(option.label))).toEqual(['50 m/s', `${c(true50, 1)} m/s`, `${c(50 * (PITOT_CAL_DENSITY / isa6.density), 1)} m/s`]);
    expect(q3.correct).toBe('b');
    expect(squash(q3.explanation ?? '')).toContain(`${c(50 * (PITOT_CAL_DENSITY / isa6.density), 1)} karekökü unutur.`);
  });

  /**
   * Torricelli Yasası ve Sifon. Ulaşılabilen bütün durumlar iki kaydırıcının ızgarasıdır: h −0,5..2,5 ve
   * H 1..10, adım 0,1 (31 × 91 = 2821). Akışkan sudur, başka kontrol yoktur. Modelin dört bölgesi: akıyor,
   * sınıra yakın (şüpheli), geçersiz (formül tepeyi buhar basıncının altına indiriyor) ve akış yok (h ≤ 0).
   */
  describe('Torricelli ve sifon', () => {
    const concept = conceptOf(SIFON);
    const sim = simOf(concept);
    const config = concept.data.sim!;
    const defaults = sim.normalize(config.defaults);
    const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, defaults);
    // Izgara yalnızca sayfada kontrolü olan parametrelerde döner; kontrolü olmayan parametre açılış
    // değerinde kalır. Bir kaydırıcı sayfadan kalkarsa görev pencereleri ve sayımlar buna göre düşer.
    const controls = new Set<string>([...config.primary, ...config.secondary]);
    const grid = (id: string) => (controls.has(id) ? gridOf(sim.range(id, defaults)) : [Number(defaults[id])]);
    const states = grid('drop').flatMap((drop) => grid('crest').map((crest) => sim.normalize({ drop, crest }, defaults)));
    type Solved = Record<'crest' | 'drop' | 'vHole' | 'vSiphon' | 'pCrest' | 'pCrestGauge' | 'crestAboveOutlet', number> & {
      flowing: boolean;
      running: boolean;
      vaporAtCrest: boolean;
      nearLimit: boolean;
    };
    const n = (params: SimParams) => sim.solve(params) as unknown as Solved;
    type Challenge = (typeof config.challenges)[number];
    const holds = (params: SimParams, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...params, ...sim.solve(params) });
    const [fast, high] = config.challenges as [Challenge, Challenge];
    // Tablonun, tuvalin ve özetin yazdığı metin: sayı yoksa birimsiz "—".
    const show = (params: SimParams, id: string) => squash(siphonText(sim.solve(params), id));
    const comma = (value: number, digits: number) => value.toFixed(digits).replace('.', ',');
    const limit = limitHeight();
    const rho = FLUIDS.water.density;
    const pv = FLUIDS.water.vaporPressure!;
    const region = (q: Solved) => (!q.flowing ? 'yok' : q.vaporAtCrest ? 'geçersiz' : q.nearLimit ? 'yakın' : 'akıyor');
    const close = (a: number, b: number, digits = 9) => Math.abs(a - b) < 10 ** -digits;
    /** Metnin cümleleri; gövdede formüller ($…$) yerinde, canlı değer etiketi `{id}` yer tutucusuna iner. */
    const sentencesOf = (text: string) => squash(text).split(/(?<=[.!?])\s+/u);
    const bodySentences = concept.body
      .trim()
      .split(/\n\s*\n/u)
      .flatMap((paragraph) => sentencesOf(paragraph.replace(/<Canli id="(\w+)" \/>/gu, '{$1}')));

    it('çekirdek süresi en çok 420 s (deponun okuma süresi işleviyle)', () => {
      expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
    });

    it('dört bölge: 2821 durum (1700 akıyor, 250 sınıra yakın, 325 geçersiz, 546 akış yok); geçersizde ve akış yokken kesin sayı yok', () => {
      const count: Record<string, number> = {};
      for (const params of states) {
        const q = n(params);
        const key = region(q);
        count[key] = (count[key] ?? 0) + 1;
        const where = JSON.stringify(params);
        const written = ['vHole', 'vSiphon', 'pCrest'].map((id) => show(params, id));
        // Akış yok: iki hız 0 (doğru), tepe basıncı yok. Geçersiz: sifonun hızı ve tepe basıncı yok, delik akar.
        if (key === 'yok') expect(written, where).toEqual(['0,00 m/s', '0,00 m/s', '—']);
        if (key === 'geçersiz') {
          expect(written.slice(1), where).toEqual(['—', '—']);
          expect(q.vHole, where).toBeGreaterThan(0);
        }
        if (key === 'akıyor' || key === 'yakın') expect(written.every((text) => /\d/.test(text)), where).toBe(true);
        expect(q.running, where).toBe(key === 'akıyor' || key === 'yakın');
        expect(modelState(sim, q as never), where).toBe(key === 'geçersiz' ? 'invalid' : key === 'yakın' ? 'doubtful' : 'ok');
        // Uyarıların iddiaları kendi bölgelerinde: sınıra 1 m'den yakın; çıkış yüzeyden aşağıda değil.
        if (key === 'yakın') expect(q.pCrest - pv, where).toBeLessThan(rho * G * 1);
        if (key === 'yok') expect(Number(params.drop), where).toBeLessThanOrEqual(0);
      }
      expect(states).toHaveLength(2821);
      expect(count).toEqual({ akıyor: 1700, yakın: 250, geçersiz: 325, yok: 546 });
      // Geçersiz bölgenin uyarısı kesin olgu yazmaz ("0 m/s", "koptu"): T3 metni.
      expect(SIPHON_NOTICES.invalid).toBe(
        'Tepede basınç suyun buhar basıncına indi: √(2gh) hesabı burada geçerli değil. Gerçek sifon yavaşlar ya da kopar; ' +
          'model bu bölgeyi hesaplamaz. Delik akmayı sürdürür.',
      );
    });

    /**
     * Çekirdeğin her cümlesi (açılış, gövde, formül notları, "Akılda kalsın", kendi kelimelerinle, görevler) ve
     * her ulaşılabilen durumda sınanan iddiası. Tabloda olmayan bir cümle çekirdeğe eklenirse test düşer: yeni
     * cümle dört bölgede sınanmadan sayfaya girmez. `sabit` cümleler durumdan bağımsızdır (soru, tanım, varsayım).
     */
    it('çekirdeğin her cümlesi ulaşılabilen her durumda doğrudur (dört bölge)', () => {
      type Check = (params: SimParams, q: Solved, h: number, H: number) => boolean;
      const sabit: Check = () => true;
      const torricelli: Check = (_p, q, h) => !q.flowing || close(q.vHole, Math.sqrt(2 * G * h));
      // Sifonun hızı: akarken delikle aynı ve √(2gh); geçersizde sayı yok; akış yokken 0.
      const siphonSpeed: Check = (_p, q, h) =>
        q.running ? q.vSiphon === q.vHole && close(q.vSiphon, Math.sqrt(2 * G * h)) : q.flowing ? Number.isNaN(q.vSiphon) : q.vSiphon === 0;
      const crestPressure: Check = (_p, q, h, H) =>
        q.running ? close(q.pCrest, P_ATM - rho * G * (H + h), 6) && q.pCrestGauge < 0 : Number.isNaN(q.pCrest);
      const limitClaim: Check = (_p, q, h, H) =>
        !q.flowing || (q.vaporAtCrest === H + h > limit && (!q.vaporAtCrest || (Number.isNaN(q.vSiphon) && Number.isNaN(q.pCrest))));
      // Tepe hıza girmez: aynı h'de en alçak tepe aynı hızı verir.
      const crestFree: Check = (_p, q, h) => !q.running || n({ drop: h, crest: 1 }).vSiphon === q.vSiphon;
      const table: ReadonlyArray<[string, Check]> = [
        ['Depo delikten çok genişse serbest yüzey neredeyse durur.', sabit],
        [
          'Yüzeyde de jette de basınç atmosfer basıncıdır; Bernoulli yüzeyden çıkışa yazılınca yükseklik ile hızın takası kalır: $\\tfrac{1}{2}\\rho V^2 = \\rho g h$, yani $V = \\sqrt{2gh}$.',
          torricelli,
        ],
        ['Bu, $h$ kadar serbest düşen bir taşın hızıdır.', (_p, q, h) => !q.flowing || close((q.vHole * q.vHole) / (2 * G), h)],
        [
          '$h$, serbest yüzeyden çıkışa düşüdür; yoğunluk sadeleşir, deliğin kesiti girmez.',
          (_p, q, h, H) => q.drop === h && solveSiphon({ drop: h, crest: H, density: 800 }).vHole === q.vHole,
        ],
        ['Sifonun ucu da bir çıkıştır.', sabit],
        [
          'Hortum dolu akarken aynı denklem yüzeyden uca, aynı $h$ ile yazılır: uçtan, aynı derinlikteki delikle aynı hızla su çıkar.',
          (...args) => siphonSpeed(...args) && crestFree(...args),
        ],
        // Tepedeki hız çıkıştakidir: tepe basıncı p_atm − ρgH − ½ρV², V çıkış hızı.
        [
          'Akarken kesit her yerde aynı olduğundan su tepede de çıkış hızıyla akar.',
          (_p, q, _h, H) => !q.running || close(q.pCrest, P_ATM - rho * G * H - 0.5 * rho * q.vSiphon * q.vSiphon, 6),
        ],
        [
          'Bernoulli tepe ile çıkış arasında yazılınca $p_\\text{tepe} = p_\\text{atm} - \\rho g (H + h)$ çıkar: tepedeki basınç, tepe ile çıkış arasındaki su sütunu kadar atmosferin altındadır.',
          crestPressure,
        ],
        ['Bu uzaklık şu an {crestAboveOutlet}.', (_p, q, h, H) => close(q.crestAboveOutlet, H + h)],
        [
          'Basınç buhar basıncına (yaklaşık 2,3 kPa) inince su kaynar.',
          (_p, q, h, H) => comma(pv / 1000, 1) === '2,3' && q.vaporAtCrest === (q.flowing && P_ATM - rho * G * (H + h) < pv),
        ],
        [
          'Tepe çıkıştan yaklaşık 10,1 m yukarıda bu sınıra varır; ötesinde sifonun hesabı geçerli değildir: gerçek sifon yavaşlar ya da kopar.',
          (...args) => comma(limit, 1) === '10,1' && limitClaim(...args),
        ],
        // "Akılda kalsın"
        [
          'Delikten de dolu akan sifondan da çıkış hızı V = √(2gh): h kadar serbest düşen bir taşın hızı.',
          (...args) => torricelli(...args) && siphonSpeed(...args),
        ],
        ['h, yüzeyden çıkışa düşüdür.', (_p, q, h) => q.drop === h],
        [
          'Hortum dolu akarken tepe hızın değil basıncın hesabına girer: tepedeki basınç, tepe ile çıkış arasındaki su sütunu kadar atmosferin altındadır.',
          (...args) => crestFree(...args) && crestPressure(...args),
        ],
        [
          'Su için tepe çıkıştan yaklaşık 10 m yukarıda buhar basıncına iner; orada hesap geçerliliğini yitirir, sifon yavaşlar ya da kopar.',
          (...args) => Math.round(limit) === 10 && limitClaim(...args),
        ],
        ['Çıkış yüzeyden aşağıda değilse akış olmaz.', (_p, q, h) => h > 0 || (!q.flowing && q.vHole === 0 && q.vSiphon === 0)],
        // Açılış: uç yüzeyden aşağıda ve duvar sınırın altındaysa sifon akar.
        [
          'Suyla dolu bir hortumun bir ucu depoda, öbür ucu su yüzeyinden aşağıdaysa ve duvar çok yüksek değilse su, deponun duvarını aşıp akar.',
          (_p, q) => !(q.flowing && !q.vaporAtCrest) || q.running,
        ],
        ['Hızını hangi yükseklik belirler?', sabit],
        // Çekirdek formüllerin notları (tanım)
        ['h: serbest yüzeyden çıkışa düşü.', (_p, q, h) => q.drop === h],
        ['H: tepenin yüzeyden yüksekliği.', (_p, q, _h, H) => q.crest === H],
        // Kendi kelimelerinle: soru, hortum doluyken
        ['Hortum doluyken tepe neden hızı değil, basıncı değiştiriyor?', crestFree],
        ['Kendi kelimelerinle yaz.', sabit],
        // Görevler: hedefin ve kısa adın koşulu aynen anlattığı aşağıdaki görev testinde; ipuçları ve onaylar burada.
        ['Sifonun çıkış hızını en az 5,5 m/s yap.', sabit],
        ['V ≥ 5,5 m/s', sabit],
        ['V = √(2gh): hangi yükseklik h?', sabit],
        // "Uyarı çıkarsa tepeyi indir": uyarılı her durumda tepe en alta inince uyarı kalkar.
        ['Uyarı çıkarsa tepeyi indir.', (_p, q, h) => !q.flowing || (q.running && !q.nearLimit) || region(n({ drop: h, crest: 1 })) === 'akıyor'],
        [
          'Delikteki jet de aynı hızda: ikisinin hızını da aynı düşü belirliyor.',
          (p, q, h, H) => !holds(p, fast) || (q.vHole === q.vSiphon && crestFree(p, q, h, H)),
        ],
        // Görevi tamamlayan durumların bir kısmı sınıra yakın bölgededir; onay, aynı ekrandaki sarı uyarıyla
        // çelişmez: uyarı varsa onay da gerçek sifonun yavaşlayabileceğini söyler (bulgu: başarı ve uyarı).
        [
          'Uyarı varsa gerçek sifon yavaşlayabilir.',
          (p, q) => !holds(p, fast) || (q.running && (!q.nearLimit || SIPHON_NOTICES.nearLimit.includes('yavaşlayabilir'))),
        ],
        ["Tepeyi en az 8,5 m'ye çıkar; sifon akmayı sürdürsün.", sabit],
        ['H ≥ 8,5 m, akış var', sabit],
        // "Uyarı çıkarsa çıkışı biraz yükselt": aynı tepede yüzeyin altındaki daha küçük bir h uyarıyı kaldırır
        // (tepe en küçük h ile bile sınıra 1 m'den yakın değilse). Sınır tepe ile çıkış arasının (H + h) en büyük değeridir.
        [
          'Uyarı çıkarsa çıkışı biraz yükselt: tepe ile çıkış arası en çok yaklaşık 10 m olabilir.',
          (_p, q, h, H) =>
            Math.round(limit) === 10 &&
            (!(q.vaporAtCrest || q.nearLimit) ||
            region(n({ drop: 0.1, crest: H })) !== 'akıyor' ||
            grid('drop').some((lower) => lower > 0 && lower < h && region(n({ drop: lower, crest: H })) === 'akıyor')),
        ],
        [
          "Tepe en az 8,5 m; tepede basınç atmosferin 84 kPa'dan fazla altında.",
          (p, q) => !holds(p, high) || (q.crest >= 8.5 && q.pCrestGauge < -84_000),
        ],
        [
          'Uyarı varsa gerçek sifon kopabilir.',
          (p, q) => !holds(p, high) || (q.running && (!q.nearLimit || SIPHON_NOTICES.nearLimit.includes('kopabilir'))),
        ],
      ];
      const core = [
        ...sentencesOf(concept.data.hook),
        ...bodySentences,
        ...concept.data.formulas.filter((formula) => !formula.depth).flatMap((formula) => sentencesOf(formula.note ?? '')),
        ...concept.cards.sticky.flatMap((entry) => sentencesOf(entry.text)),
        ...sentencesOf(concept.cards.selfExplainPrompt),
        ...config.challenges.flatMap((challenge) =>
          [challenge.goal, challenge.short ?? '', challenge.hint ?? '', challenge.success].flatMap(sentencesOf),
        ),
      ];
      const checks = new Map(table.map(([sentence, check]) => [squash(sentence), check]));
      expect(core.filter((sentence) => !checks.has(sentence))).toEqual([]);
      expect([...checks.keys()].filter((sentence) => !core.includes(sentence))).toEqual([]);
      const wrong: string[] = [];
      const regions = new Set<string>();
      for (const params of states) {
        const q = n(params);
        regions.add(region(q));
        for (const [sentence, check] of checks) {
          if (!check(params, q, Number(params.drop), Number(params.crest))) wrong.push(`${region(q)} ${JSON.stringify(params)}: ${sentence}`);
        }
      }
      expect(wrong.slice(0, 10)).toEqual([]);
      expect(regions).toEqual(new Set(['akıyor', 'yakın', 'geçersiz', 'yok']));
      // Kapının doğru seçeneği ("Değişmez") ve "hızı değiştirmez" kalıbı çekirdekte yok; "koptu" hiç yok.
      for (const sentence of core) {
        expect(sentence.toLocaleLowerCase('tr')).not.toContain('değişmez');
        expect(sentence).not.toMatch(/hızı değiştirmez|koptu/u);
      }
      // "Sifon akarken" yerine "Hortum dolu akarken": gövde, s2 ve yanılgı kaydının doğrusu (T21).
      const everything = [
        concept.body,
        ...stringsIn(concept.cards).map((entry) => entry.text),
        ...concept.misconceptions.flatMap((entry) => stringsIn(entry.data).map((item) => item.text)),
      ].join('\n');
      expect(everything).not.toMatch(/Sifon akarken/u);
      expect(squash(concept.misconceptions.find((entry) => entry.id === 'siphon-crest-slows')!.data.correct)).toBe(
        'Hortum dolu akarken tepe hızın hesabına girmez; yükseldikçe yalnızca tepedeki basıncı düşürür.',
      );
      // Yanılgı kartı "derinlikle orantılı hız": dört katına çıkan gösterge basıncıdır; basınç farkı ½ρV²'ye
      // dönüşür, hız onun kareköküyle artar (hız ile enerji birbirinin seçeneği gibi sunulmaz).
      const proportional = concept.misconceptions.find((entry) => entry.id === 'speed-proportional-to-depth')!.data;
      expect(squash(proportional.claim)).toContain('oradaki gösterge basıncı dört katıdır');
      expect(squash(proportional.whyWrong)).toBe(
        "Dört katına çıkan şey gösterge basıncıdır (ρgh). Bu basınç farkı hareket enerjisine (½ρV²) dönüşür: ½ρV² de dört katına çıkar, hız ise bunun kareköküyle artar, yalnızca iki katına.",
      );
      expect(squash(proportional.whyWrong)).not.toMatch(/hızını değil|hızı değil/u);
      // Kilitli kapının altında açık duran metin kapının cevabını söylemez: "Derinleş"teki yanılgı özetinin
      // ilk satırı kapının bir çeldiricisinin yanılgısı değildir, sayfa açıklaması cevabı yazmaz, gövde "hortumun
      // nereden geçtiği" (q3'ün cevabı) demez.
      const gateMisconceptions = concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : []));
      expect(gateMisconceptions.length).toBeGreaterThan(0);
      expect(gateMisconceptions).not.toContain(concept.data.misconceptions[0]!.id);
      expect(squash(concept.data.description)).not.toMatch(/hızı değil/u);
      expect(squash(concept.body)).not.toMatch(/nereden geçtiği/u);
      // Gövdede hız canlı yazılmaz (kilitli kapının altında cevap olurdu); tek canlı değer tepe ile çıkış arası.
      expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['crestAboveOutlet']);
    });

    it('görevler mutlak hedefli; ızgarada açılıştan ve gösteri sonundan, tablonun yazdığıyla aynı koşulda tamamlanır', () => {
      expect(squash(fast.goal)).toBe('Sifonun çıkış hızını en az 5,5 m/s yap.');
      expect(squash(fast.hint ?? '')).toBe('V = √(2gh): hangi yükseklik h? Uyarı çıkarsa tepeyi indir.');
      expect(fast.conditions).toEqual([
        { quantity: 'vSiphon', op: 'gte', value: 5.5 },
        { quantity: 'running', op: 'is', value: true },
      ]);
      expect(squash(high.goal)).toBe("Tepeyi en az 8,5 m'ye çıkar; sifon akmayı sürdürsün.");
      expect(high.conditions).toEqual([
        { quantity: 'crest', op: 'gte', value: 8.5 },
        { quantity: 'running', op: 'is', value: true },
      ]);
      expect([defaults, shown]).toEqual([
        { drop: 1, crest: 2 },
        { drop: 1, crest: 8 },
      ]);
      // Görev 1, yalnızca h ile: açılıştan on değer, gösteri sonundan beş. V(1,5) = 5,42 tamamlamaz, V(1,6) = 5,60 tamamlar.
      const dropsFrom = (start: SimParams) => grid('drop').filter((drop) => holds(sim.normalize({ drop }, start), fast));
      const crestsFrom = (start: SimParams) => grid('crest').filter((crest) => holds(sim.normalize({ crest }, start), high));
      expect(dropsFrom(defaults)).toEqual([1.6, 1.7, 1.8, 1.9, 2, 2.1, 2.2, 2.3, 2.4, 2.5]);
      expect(dropsFrom(shown)).toEqual([1.6, 1.7, 1.8, 1.9, 2]);
      expect([comma(torricelliSpeed(1.5), 2), comma(torricelliSpeed(1.6), 2)]).toEqual(['5,42', '5,60']);
      // Görev 2, yalnızca H ile: iki başlangıçta da altı değer (h = 1: H + h ≤ 10,09).
      expect(crestsFrom(defaults)).toEqual([8.5, 8.6, 8.7, 8.8, 8.9, 9]);
      expect(crestsFrom(shown)).toEqual([8.5, 8.6, 8.7, 8.8, 8.9, 9]);
      // Izgarada görev 1'i 705, görev 2'yi 120 durum tamamlar. Görev 1, H'nin 91 değerinin 75'inde (H ≤ 8,4)
      // ulaşılır; H ≥ 8,5'te fiziksel olarak ulaşılamaz: h ≥ 5,5²/(2g) = 1,54 m gerekir, 8,5 + 1,6 > 10,09.
      expect(states.filter((params) => holds(params, fast))).toHaveLength(705);
      expect(states.filter((params) => holds(params, high))).toHaveLength(120);
      const crestsWithFast = grid('crest').filter((crest) => grid('drop').some((drop) => holds({ drop, crest }, fast)));
      expect([crestsWithFast.length, Math.max(...crestsWithFast)]).toEqual([75, 8.4]);
      expect(8.5 + 1.6).toBeGreaterThan(limit);
      expect(grid('drop').filter((drop) => grid('crest').some((crest) => holds({ drop, crest }, high)))).toHaveLength(15);
      // Gösteri bir görevi tamamlamaz.
      for (const challenge of config.challenges) for (const params of [defaults, shown]) expect(holds(params, challenge)).toBe(false);
      // Öğrenci koşulu tabloda okur: her durumda, tablonun yazdığı yuvarlanmış değer hedefi ham değerle aynı
      // biçimde karşılar ya da karşılamaz ("—" bir sayı değildir, karşılamaz).
      const compare = (op: string, a: number, b: number) => (op === 'lt' ? a < b : op === 'lte' ? a <= b : op === 'gt' ? a > b : a >= b);
      const numeric = (condition: Challenge['conditions'][number]) =>
        'op' in condition && typeof condition.value === 'number' && ['lt', 'lte', 'gt', 'gte'].includes(condition.op);
      const mismatched: string[] = [];
      for (const challenge of config.challenges) {
        expect(challenge.conditions.some(numeric), challenge.id).toBe(true);
        for (const params of states) {
          const read = challenge.conditions.every((condition) =>
            numeric(condition)
              ? compare(
                  condition.op,
                  Number(show(params, condition.quantity).replace(/\s.*$/u, '').replace(',', '.')),
                  condition.value as number,
                )
              : evaluateConditions([condition], { ...params, ...sim.solve(params) }),
          );
          if (read !== holds(params, challenge)) mismatched.push(`${challenge.id} ${JSON.stringify(params)}: tabloya göre ${read}`);
        }
      }
      expect(mismatched).toEqual([]);
    });

    it('iki hazır ayar; her biri 2821 durumun her birinden başlatılınca hiçbir görevi tamamlamaz', () => {
      expect(config.presets.map((preset) => [preset.id, preset.label])).toEqual([
        ['sinirda', 'Sınıra yakın'],
        ['yuzey-ustu', 'Çıkış yüzeyin üstünde'],
      ]);
      const completed: string[] = [];
      for (const preset of config.presets) {
        for (const start of states) {
          const after = sim.normalize(preset.values, start);
          for (const challenge of config.challenges) {
            if (holds(after, challenge)) completed.push(`${preset.id} ${JSON.stringify(start)} ${challenge.id}`);
          }
        }
      }
      expect(completed).toEqual([]);
      // "Sınıra yakın": 9,1 kPa ve şüpheli bölge; "Çıkış yüzeyin üstünde": akış yok, tepe basıncı yok.
      const near = sim.normalize(config.presets[0]!.values, defaults);
      expect(near).toEqual({ drop: 1, crest: 8.4 });
      expect([show(near, 'pCrest'), region(n(near))]).toEqual(['9,1 kPa', 'yakın']);
      const above = sim.normalize(config.presets[1]!.values, shown);
      expect([region(n(above)), show(above, 'vSiphon'), show(above, 'pCrest')]).toEqual(['yok', '0,00 m/s', '—']);
      // Kartın düğmesi akvaryum kartına bağlı (betiğin çalıştırdığı düğme); kartın adında sayı yok (T28).
      expect(concept.data.applications.filter((app) => app.preset).map((app) => [app.id, app.title, app.preset])).toEqual([
        ['akvaryum', 'Akvaryum sifonu', 'yuzey-ustu'],
      ]);
    });

    it('kapının, quizin, kartların ve çözümlü örneğin sayıları modelden; quizde doğru seçenek tek başına en uzun değil', () => {
      expect([show(defaults, 'vSiphon'), show(defaults, 'pCrest'), show(shown, 'vSiphon'), show(shown, 'pCrest')]).toEqual([
        '4,43 m/s',
        '71,9 kPa',
        '4,43 m/s',
        '13,0 kPa',
      ]);
      expect(region(n(shown))).toBe('akıyor');
      const choice = (id: string) => {
        const entry = concept.cards.quiz.find((quiz) => quiz.id === id);
        if (entry?.type !== 'choice') throw new Error(`${id} seçmeli olmalı`);
        return entry;
      };
      // q1: 10 → 5 m/s, h = V²/(2g): 5,1 m → 1,3 m (dörtte bir)
      expect([comma(100 / (2 * G), 1), comma(25 / (2 * G), 1)]).toEqual(['5,1', '1,3']);
      expect(squash(choice('q1').explanation ?? '')).toContain("yaklaşık 5,1 m'den 1,3 m'ye");
      // q2: tepe 3 m, uç 1,25 m: doğru 4,95; tepenin yüksekliği (3 m) 7,67; tepeden uca (4,25 m) 9,13
      const q2 = choice('q2');
      expect(q2.options.map((option) => squash(option.label))).toEqual(
        [torricelliSpeed(1.25), torricelliSpeed(3), torricelliSpeed(4.25)].map((v) => `${comma(v, 2)} m/s`),
      );
      expect(q2.correct).toBe('a');
      // q3 (T22): tepe sınırdan uzak (1 m); doğru cevap ucu indirmek.
      const q3 = choice('q3');
      expect(squash(q3.prompt)).toBe(
        'Bir duvarın üstünden aşan sifon yavaş akıyor; tepe yüzeyin yalnızca 1 m üstünde. Hızlandırmak için ne yaparsın?',
      );
      expect(q3.options.map((option) => [option.id, squash(option.label)])).toEqual([
        ['a', 'Hortumu daha alçaktan geçiririm'],
        ['b', 'Ucunu daha aşağı indiririm'],
        ['c', 'Daha ince hortum kullanırım'],
      ]);
      expect(q3.correct).toBe('b');
      // Sürtünmeli gerçek hortumda "a" (daha kısa hortum) hızı biraz artırır: açıklama bunu saklamaz.
      expect(squash(q3.explanation ?? '')).toContain('kısa hortumda sürtünme biraz azalır, ama asıl kazanç ucu indirmekten gelir');
      expect(new Set(concept.cards.quiz.map((item) => item.misconception?.id))).toEqual(
        new Set(concept.data.misconceptions.map((entry) => entry.id)),
      );
      // Doğru seçenek tek başına en uzun değil; quizin cevabı çekirdekte aynen yazmaz; kapı tekrar edilmez.
      const core = [squash(bodyProse(concept.body)), ...concept.cards.sticky.map((entry) => squash(entry.text))];
      for (const item of concept.cards.quiz) {
        if (item.type !== 'choice') continue;
        const lengths = item.options.map((option) => [...squash(option.label)].length);
        const longest = Math.max(...lengths);
        const correctLength = lengths[item.options.findIndex((option) => option.id === item.correct)]!;
        expect(correctLength < longest || lengths.filter((length) => length === longest).length > 1, item.id).toBe(true);
        const answer = squash(item.options.find((option) => option.id === item.correct)!.label).toLocaleLowerCase('tr');
        for (const text of core) expect(text.toLocaleLowerCase('tr'), item.id).not.toContain(answer);
        expect(squash(item.prompt)).not.toBe(squash(concept.data.predict.prompt));
      }
      // Kartlar: 10,1 m, 10,3 m su, 2,3 kPa, 0,24 m
      const back = (id: string) => squash(concept.cards.flashcards.find((entry) => entry.id === id)!.back);
      expect(back('f3')).toContain(`≈ ${comma(limit, 1)} m`);
      expect(comma(P_ATM / (rho * G), 1)).toBe('10,3');
      expect(back('f5')).toContain(`yaklaşık ${comma(pv / 1000, 1)} kPa, ${comma(pv / (rho * G), 2)} m su`);
      // Çözümlü örnek: H 2,5 m, h 1,5 m (T30: rapordaki "tepe 3 m, 57 180 Pa" değil)
      const worked = [concept.data.worked.intro, ...concept.data.worked.steps.map((step) => step.text ?? '')].map(squash).join(' ');
      const example = { crest: 2.5, drop: 1.5 };
      for (const text of [
        'yüzeyden 2,5 m yükseklikteki',
        'yüzeyin 1,5 m altında',
        `= ${show(example, 'vSiphon')}`,
        `101,3 kPa − 1000 kg/m³ × 9,81 m/s² × 4,0 m = 101,3 kPa − ${comma((rho * G * 4) / 1000, 1)} kPa = ${show(example, 'pCrest')} (mutlak)`,
        `½ρV² = ρgh = ${comma((0.5 * rho * n(example).vSiphon ** 2) / 1000, 1)} kPa`,
        // S28: her çarpan birimiyle; bölüm 99,0 kPa ve ρg = 9,81 kPa/m, sonuç metre.
        `(101,3 − 2,3) kPa / (1000 kg/m³ × 9,81 m/s²) = ${comma((P_ATM - pv) / 1000, 1)} kPa / (${comma((rho * G) / 1000, 2)} kPa/m) = ${comma(limit, 2)} m`,
        `⇒ H ≤ ${comma(limit, 2)} m − 1,5 m = ${comma(limit - 1.5, 2)} m`,
      ]) {
        expect(worked).toContain(text);
      }
      expect([show(example, 'vSiphon'), show(example, 'pCrest')]).toEqual(['5,42 m/s', '62,1 kPa']);
      expect(worked).not.toMatch(/57 ?180|tepe 3 m/u);
      // "Sıra sende": h 1,8 m, H 3,0 m: 5,94 m/s ve 54,2 kPa
      const faded = sim.normalize(concept.data.worked.faded.given, defaults);
      expect(faded).toEqual({ drop: 1.8, crest: 3 });
      expect([show(faded, 'vSiphon'), show(faded, 'pCrestKpa')]).toEqual(['5,94 m/s', '54,2 kPa']);
      // "Derinleş": ideal sıvıda buhar cebiyle hız √(2g(10,09 − H))
      const breaks = concept.data.breaks.map((entry) => squash(entry.why)).join(' ');
      expect(breaks).toContain(`√(2g(${comma(limit, 2)} − H))`);
      expect(breaks).toContain(`${comma(limit, 2)} m'den fazla üstündeyse akış durur`);
    });

    it('metindeki her sayı modelden, suyun sabitlerinden ya da kaydırıcıların ızgarasından gelir', () => {
      const texts = [
        ...stringsIn(concept.data)
          .filter((entry) => PROSE_KEY.test(entry.at))
          .map((entry) => ({ at: entry.at, text: entry.text })),
        { at: 'body', text: bodyProse(concept.body) },
        ...stringsIn(concept.cards)
          .filter((entry) => !CARD_KEY.test(entry.at))
          .map((entry) => ({ at: `cards.${entry.at}`, text: entry.text })),
        ...concept.misconceptions.flatMap((entry) => stringsIn(entry.data).map((item) => ({ at: `${entry.id}.${item.at}`, text: item.text }))),
      ];
      const example = n({ crest: 2.5, drop: 1.5 });
      const known = new Map<string, string>([
        // Suyun ve atmosferin sabitleri (constants.ts, fluids.ts) ve sınır
        [comma(G, 2), 'g'],
        [String(rho), 'ρ'],
        [comma(P_ATM / 1000, 1), 'p_atm [kPa]'],
        [comma(pv / 1000, 1), 'p_v [kPa]'],
        [comma(pv / (rho * G), 2), 'p_v [m su]'],
        [comma(P_ATM / (rho * G), 1), '1 atm [m su]'],
        [comma(limit, 2), 'sınır'],
        [comma(limit, 1), 'sınır'],
        [String(Math.round(limit)), 'sınır (yaklaşık 10 m)'],
        ['2', 'V = √(2gh) içindeki 2'],
        ['20', 'buhar basıncının sıcaklığı (20 °C)'],
        ['60', 'keskin kenarlı deliğin debisi (yüzde 60)'],
        // Kapı (açılış ve gösteri sonu), hazır ayar, görev 2'nin onayı
        [show(defaults, 'vSiphon').replace(/ m\/s$/u, ''), 'kapı: hız'],
        [show(defaults, 'pCrest').replace(/ kPa$/u, ''), 'açılışta tepe basıncı'],
        [show(shown, 'pCrest').replace(/ kPa$/u, ''), 'gösteri sonunda tepe basıncı'],
        [show({ crest: 8.4, drop: 1 }, 'pCrest').replace(/ kPa$/u, ''), '"Sınıra yakın": tepe basıncı'],
        [String(Math.floor((rho * G * (8.5 + 0.1)) / 1000)), 'görev 2: tamamlayan durumlarda en küçük basınç düşüşü [kPa]'],
        // Quiz, çözümlü örnek ve "Sıra sende"
        ['10', 'q1: 10 m/s'],
        ['5', 'q1: 5 m/s'],
        [comma(100 / (2 * G), 1), 'q1: 10 m/s için yükseklik'],
        [comma(25 / (2 * G), 1), 'q1: 5 m/s için yükseklik'],
        ['1,25', 'q2: çıkış derinliği'],
        [comma(torricelliSpeed(1.25), 2), 'q2'],
        [comma(torricelliSpeed(3), 2), 'q2: çeldirici'],
        [comma(torricelliSpeed(4.25), 2), 'q2: çeldirici'],
        [comma(example.vSiphon, 2), 'çözümlü örnek: hız'],
        [comma(2.5 + 1.5, 1), 'çözümlü örnek: H + h'],
        [comma(example.pCrest / 1000, 1), 'çözümlü örnek: tepe basıncı'],
        [comma((rho * G * 4) / 1000, 1), 'çözümlü örnek: ρg(H + h)'],
        [comma((0.5 * rho * example.vSiphon ** 2) / 1000, 1), 'çözümlü örnek: hız yükü'],
        [comma(limit - 1.5, 2), 'çözümlü örnek: en yüksek tepe'],
        [comma((P_ATM - pv) / 1000, 1), 'çözümlü örnek: p_atm − p_v [kPa]'],
        ['3,0', '"Sıra sende": tepe'],
      ]);
      // Kaydırıcıların değerleri ve görev sınırları (hepsi ızgarada)
      const sliders = new Set([...grid('drop'), ...grid('crest')].map((value) => comma(value, Number.isInteger(value) ? 0 : 1)));
      const used = new Set<string>();
      const unknown: string[] = [];
      for (const { at: where, text } of texts) {
        for (const match of squash(text).matchAll(/\d+(?: \d{3})*(?:,\d+)?/gu)) {
          const token = match[0];
          if (known.has(token)) used.add(token);
          else if (!sliders.has(token)) unknown.push(`${where}: ${token}`);
        }
      }
      expect(unknown).toEqual([]);
      for (const token of ['9,81', '101,3', '2,3', '0,24', '10,3', '10,09', '10,1', '4,43', '71,9', '13,0', '9,1', '84', '5,1', '1,3']) {
        expect(used.has(token), token).toBe(true);
      }
      for (const token of ['4,95', '7,67', '9,13', '5,42', '39,2', '62,1', '14,7', '8,59']) expect(used.has(token), token).toBe(true);
    });
  });

  describe('Eğri akım çizgileri', () => {
    const concept = conceptOf(EGRI);
    const sim = simOf(concept);
    const config = concept.data.sim!;
    const defaults = sim.normalize(config.defaults);
    const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, defaults);
    // Izgara yalnızca sayfada kontrolü olan parametrelerde döner (iki kaydırıcı: V ve R).
    const controls = new Set<string>([...config.primary, ...config.secondary]);
    const grid = (id: string) => (controls.has(id) ? gridOf(sim.range(id, defaults)) : [Number(defaults[id])]);
    const states = grid('v').flatMap((v) => grid('r').map((r) => sim.normalize({ v, r }, defaults)));
    type Solved = Record<'v' | 'r' | 't' | 'thinRatio' | 'turn' | 'deltaP' | 'deltaPFine' | 'waterMm' | 'force', number>;
    const n = (params: SimParams) => sim.solve(params) as unknown as Solved;
    type Challenge = (typeof config.challenges)[number];
    const holds = (params: SimParams, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...params, ...sim.solve(params) });
    const [flat, sharp] = config.challenges as [Challenge, Challenge];
    // Tablonun, tuvalin ve özetin yazdığı metin (görünümün `text.ts`i de `formatById` kullanır).
    const show = (params: SimParams, id: string) => squash(formatById(sim, sim.solve(params), id));
    /** Tablodaki sayı: "68 Pa" → 68 */
    const read = (params: SimParams, id: string) => Number(show(params, id).replace(/\s.*$/u, '').replace(',', '.'));
    const comma = (value: number, digits: number) => value.toFixed(digits).replace('.', ',');
    const rho = FLUIDS.air.density;
    const close = (a: number, b: number, digits = 9) => Math.abs(a - b) < 10 ** -digits;
    /** R → ∞: düz levha. Aynı jetin düz bölümdeki farkı (kapının cevabı). */
    const flatDrop = (v: number) => solveWallJet({ speed: v, radius: 1e9 }).deltaP;
    const sentencesOf = (text: string) => squash(text).split(/(?<=[.!?])\s+/u);
    const bodySentences = concept.body
      .trim()
      .split(/\n\s*\n/u)
      .flatMap((paragraph) => sentencesOf(paragraph.replace(/<Canli id="(\w+)" \/>/gu, '{$1}')));
    const choice = (id: string) => {
      const entry = concept.cards.quiz.find((quiz) => quiz.id === id);
      if (entry?.type !== 'choice') throw new Error(`${id} seçmeli olmalı`);
      return entry;
    };

    it('çekirdek süresi en çok 420 s (deponun okuma süresi işleviyle)', () => {
      expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
    });

    it('714 durum (21 hız × 34 yarıçap); hepsi ince jet sınırında, uyarısız ve her büyüklük bir sayı', () => {
      expect([grid('v').length, grid('r').length, states.length]).toEqual([21, 34, 714]);
      expect([Math.min(...grid('r')), Math.max(...grid('r')), Math.min(...grid('v')), Math.max(...grid('v'))]).toEqual([35, 200, 10, 30]);
      for (const params of states) {
        const q = n(params);
        const where = JSON.stringify(params);
        // S3: aralık t/R ≤ 5/35'te kesilir; geçersiz bölge, "≈" ve "—" yolu yok.
        expect(q.thinRatio, where).toBeLessThanOrEqual(JET_THICKNESS / 0.035 + 1e-12);
        expect(modelState(sim, q as never), where).toBe('ok');
        for (const id of ['deltaP', 'force', 'turn', 'thinRatio']) expect(show(params, id), `${where} ${id}`).toMatch(/^\d+(?:,\d+)?(?: \S+|°)?$/u);
      }
      expect(sim.validity).toBeUndefined();
    });

    /**
     * Çekirdeğin her cümlesi (açılış, kapının sorusu ve açıklamaları, gövde, formül notu, "Akılda kalsın", kendi
     * kelimelerinle, görevler) ve 714 durumun her birinde sınanan iddiası. Tabloda olmayan bir cümle çekirdeğe
     * eklenirse test düşer. `sabit` cümleler durumdan bağımsızdır (gözlem, soru, tanım, modelin sınırı).
     */
    it('çekirdeğin her cümlesi, kapının açıklamaları ve görev cümleleri ulaşılabilen her durumda doğrudur', () => {
      type Check = (params: SimParams, q: Solved) => boolean;
      const sabit: Check = () => true;
      // Akım çizgileri düzse dik yönde fark yok: her hızda R → ∞ limiti sıfır (kapının doğru cevabı).
      const straight: Check = (_p, q) => flatDrop(q.v) < 1e-6;
      const lower: Check = (_p, q) => q.deltaP > 0;
      const formula: Check = (_p, q) => close(q.deltaP, (rho * q.v ** 2 * JET_THICKNESS) / (q.r / 1000));
      const pulled: Check = (_p, q) =>
        q.force > 0 && close(q.force, 2 * rho * q.v ** 2 * JET_THICKNESS * JET_WIDTH * Math.sin(ARC_LENGTH / (q.r / 1000) / 2) * 1000);
      const demoEnd: Check = () => show({ v: 25, r: 55 }, 'deltaP') === '68 Pa';
      // ρV²t/R, iki uç hız profilinin arasında ve ikisinden de en çok %7,2 uzakta.
      const thin: Check = (_p, q) => {
        const input = { speed: q.v, radius: q.r / 1000 };
        const [low, high] = [uniformProfileDrop(input), irrotationalProfileDrop(input)];
        return q.thinRatio <= 5 / 35 + 1e-12 && low < q.deltaP && q.deltaP < high && high / q.deltaP - 1 < 0.072 && 1 - low / q.deltaP < 0.072;
      };
      // Bir adım keskin kıvrım (R − 5) farkı büyütür, bir adım geniş (R + 5) küçültür; dönme açısı da öyle.
      const monotone: Check = (_p, q) =>
        [q.r - 5, q.r + 5]
          .filter((r) => grid('r').includes(r))
          .every((r) => (r < q.r ? n({ v: q.v, r }).deltaP > q.deltaP && n({ v: q.v, r }).turn > q.turn : n({ v: q.v, r }).deltaP < q.deltaP));
      const faster: Check = (_p, q) => !grid('v').includes(q.v + 1) || n({ v: q.v + 1, r: q.r }).deltaP > q.deltaP;
      const live: (id: string, unit: string) => Check = (id, unit) => (p) => new RegExp(`^\\d+ ${unit}$`, 'u').test(show(p, id));
      const table: ReadonlyArray<[string, Check]> = [
        // Açılış: gerçek bir gözlem; nedenini söylemez (S6).
        ['Bir kâğıt şeridini alt dudağının hemen altına tut ve üstünden üfle: sarkan şerit kalkar.', sabit],
        ['Şeridi ne kaldırır?', sabit],
        // Kapı
        ['Yassı ağızlı bir üfleyici masaya dayalı; hava jeti masanın düz yüzeyi boyunca 25 m/s ile akıyor.', sabit],
        ['Jetin altında masaya açılmış küçük bir delik, çevredeki durgun havaya göre nasıl bir basınç okur?', sabit],
        ['Jet hızlı, akım çizgileri ise düz: masadaki delik çevre basıncını okur.', straight],
        ['Masa 55 mm yarıçapla kıvrılıp jet onu izlerse delik 68 Pa düşük okur.', demoEnd],
        ['Akım çizgileri düz: akışa dik yönde basınç değişmez.', straight],
        ['Jet masaya paralel akar, ona bastırmaz.', straight],
        [
          'Masa 55 mm yarıçapla kıvrılıp jet onu izlerse delik 68 Pa düşük okur: masa jete doğru çekilir.',
          (p) => demoEnd(p, n({ v: 25, r: 55 })) && pulled(p, n({ v: 25, r: 55 })),
        ],
        // Gövde
        ['Eğri yolda giden her akışkan parçacığı merkeze doğru $V^2/R$ ile ivmelenir.', formula],
        [
          "Newton'un ikinci yasası bunun için merkeze doğru net kuvvet ister; yerçekimi ihmal edilirse onu yalnızca basınç farkı verir: dış yandaki basınç iç yandakinden büyüktür.",
          lower,
        ],
        ['Bernoulli akım çizgisi boyunca konuşur; bu bağıntı ona dik yönde.', sabit],
        [
          'Jet eğri bölümü izlerken basınç dış kenarından yüzeye doğru düşer: yüzey çevreden {deltaP} düşük ($\\Delta p \\approx \\rho V^2 t/R$).',
          (p, q) => lower(p, q) && formula(p, q) && live('deltaP', 'Pa')(p, q),
        ],
        ['Kıvrım keskinleştikçe fark büyür; yarıçap büyüdükçe levha düzleşir.', monotone],
        [
          'Levhanın alt yüzünde durgun havanın basıncı vardır; aradaki fark levhayı jete doğru iter, yani levha jete çekilir: şu an {force}, jeti kıvıran kuvvetin tepkisi.',
          (p, q) => pulled(p, q) && live('force', 'mN')(p, q),
        ],
        // S29c: düz masa karşılaştırması kapı kilitliyken görünen gövdede yok (kapı açıklamasında, görev 1'in onayında ve kâğıt kartında).
        ['Kâğıt şeridi de böyledir: şerit aşağı kıvrıktır, jet onu izlerken kıvrılır ve üst yüzde basınç düşer.', lower],
        ['Sıradaki kavram, kanat, aynı bağıntıya yaslanır.', sabit],
        [
          'Model jetin yüzeyi izlediğini varsayar, nedenini ve nerede ayrılacağını hesaplamaz; jetin yakın bir yüzeyi izleme eğilimine Coanda etkisi denir.',
          sabit,
        ],
        // Çekirdek formülün notu
        ['n eğrilik merkezinden dışarı bakar: basınç kıvrımın dışına doğru artar.', lower],
        // "Akılda kalsın"
        ['Akım çizgileri kıvrılıyorsa basınç kıvrımın dışına doğru artar: ∂p/∂n = ρV²/R.', (p, q) => lower(p, q) && straight(p, q)],
        ['Bernoulli akım çizgisi boyunca, bu bağıntı ona dik yönde konuşur.', sabit],
        [
          'Eğri yüzeyi izleyen ince jette yüzey basıncı çevreden yaklaşık ρV²t/R düşüktür; yüzey jete doğru çekilir.',
          (p, q) => formula(p, q) && thin(p, q) && pulled(p, q),
        ],
        [
          'Hız iki katına çıkınca fark dört katına çıkar, yarıçap iki katına çıkınca yarıya iner.',
          (_p, q) =>
            (!grid('v').includes(q.v * 2) || close(n({ v: q.v * 2, r: q.r }).deltaP, 4 * q.deltaP)) &&
            (!grid('r').includes(q.r * 2) || close(n({ v: q.v, r: q.r * 2 }).deltaP, q.deltaP / 2)),
        ],
        ['Model jetin yüzeyi neden izlediğini ve nerede ayrıldığını hesaplamaz; izlediği sürece ne olduğunu söyler.', sabit],
        ['ρV²t/R ancak jet yarıçapa göre inceyse geçerlidir.', thin],
        // Kendi kelimelerinle: fark R ile ters orantılı, R → ∞'da sıfır.
        ['Levha düzleşince yüzeydeki fark neden sıfıra gidiyor?', (p, q) => monotone(p, q) && straight(p, q)],
        ['Kendi kelimelerinle yaz.', sabit],
        // Görevler: hedefin ve kısa adın koşulu aynen anlattığı aşağıdaki görev testinde; ipuçları ve onaylar burada.
        ["Jet en az 25 m/s iken yüzeydeki farkı 25 Pa'nın altına indir.", sabit],
        ['V ≥ 25 m/s, Δp < 25 Pa', sabit],
        ['Fark yarıçapla ters orantılı: levhayı düzleştir.', (_p, q) => close(q.deltaP * q.r, n({ v: q.v, r: 100 }).deltaP * 100) && monotone(_p, q)],
        // Onay: tablo 25'in altını yazar; "neredeyse düz": R ≥ 155 mm, jet en çok 15° döner.
        [
          "Jet hızlı, ama levha neredeyse düz: fark 25 Pa'nın altında ve düzleştikçe sıfıra gider.",
          (p, q) => !holds(p, flat) || (q.v >= 25 && read(p, 'deltaP') < 25 && q.r >= 155 && q.turn < 15 && straight(p, q)),
        ],
        ['Yüzeydeki farkı en az 70 Pa yap.', sabit],
        ['Δp ≥ 70 Pa', sabit],
        ['Δp ≈ ρV²t/R: yarıçapı küçült ya da jeti hızlandır.', (p, q) => formula(p, q) && monotone(p, q) && faster(p, q)],
        [
          'Fark en az 70 Pa; levhayı jete doğru çeken net kuvvet en az 136 mN.',
          (p, q) => !holds(p, sharp) || (q.deltaP >= 70 && read(p, 'deltaP') >= 70 && q.force >= 136 && read(p, 'force') >= 136 && pulled(p, q)),
        ],
      ];
      const { predict } = concept.data;
      const core = [
        ...sentencesOf(concept.data.hook),
        ...sentencesOf(predict.prompt),
        ...predict.options.flatMap((option) => sentencesOf(option.feedback)),
        ...bodySentences,
        ...concept.data.formulas.filter((formula) => !formula.depth).flatMap((formula) => sentencesOf(formula.note ?? '')),
        ...concept.cards.sticky.flatMap((entry) => sentencesOf(entry.text)),
        ...sentencesOf(concept.cards.selfExplainPrompt),
        ...config.challenges.flatMap((challenge) =>
          [challenge.goal, challenge.short ?? '', challenge.hint ?? '', challenge.success].flatMap(sentencesOf),
        ),
      ];
      const checks = new Map(table.map(([sentence, check]) => [squash(sentence), check]));
      expect(core.filter((sentence) => !checks.has(sentence))).toEqual([]);
      expect([...checks.keys()].filter((sentence) => !core.includes(sentence))).toEqual([]);
      const wrong: string[] = [];
      for (const params of states) {
        const q = n(params);
        for (const [sentence, check] of checks) if (!check(params, q)) wrong.push(`${JSON.stringify(params)}: ${sentence}`);
      }
      expect(wrong.slice(0, 10)).toEqual([]);
      // S7: kapının cevabı çekirdekte tekrarlanmaz: gövde ve "Akılda kalsın" düz bölümü çevre basıncıyla anlatmaz,
      // gövdede canlı yazılan iki değer eğri bölümün farkı ve kuvvettir. S19: "ve fark sıfıra gider" gövdede yok.
      const lockedText = [squash(bodyProse(concept.body)), ...concept.cards.sticky.map((entry) => squash(entry.text))];
      for (const text of lockedText) expect(text).not.toMatch(/çevre basıncında|çevre basıncını|fark yok|aynı basınç|sıfıra gider/u);
      // S29c: kilitli kapının altındaki gövde kapının düz masasını anmaz (cevabı sonucuyla vermez).
      expect(squash(bodyProse(concept.body))).not.toMatch(/masa/iu);
      expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['deltaP', 'force']);
      // S14: nedensellik dili; "hız basıncı düşürür" ve tek başına "düşük basınç kıvırır" yazılmaz.
      for (const sentence of core) expect(sentence).not.toMatch(/hız basıncı düşürür|düşük basınç (?:jeti )?kıvırır/iu);
    });

    it('görevler mutlak hedefli; ızgarada açılıştan ve gösteri sonundan en az dört değerle, tablonun yazdığıyla aynı koşulda tamamlanır', () => {
      expect(squash(flat.goal)).toBe("Jet en az 25 m/s iken yüzeydeki farkı 25 Pa'nın altına indir.");
      // S17: tablo tam sayı yazar; 24,5'in altı "24 Pa" ya da daha azdır, "25 Pa" yazan durum görevi tamamlamaz.
      expect(flat.conditions).toEqual([
        { quantity: 'v', op: 'gte', value: 25 },
        { quantity: 'deltaP', op: 'lt', value: 24.5 },
      ]);
      expect(squash(sharp.goal)).toBe('Yüzeydeki farkı en az 70 Pa yap.');
      expect(sharp.conditions).toEqual([{ quantity: 'deltaP', op: 'gte', value: 70 }]);
      expect([defaults, shown]).toEqual([
        { v: 25, r: 100 },
        { v: 25, r: 55 },
      ]);
      const along = (start: SimParams, id: 'v' | 'r', challenge: Challenge) =>
        grid(id).filter((value) => holds(sim.normalize({ [id]: value }, start), challenge));
      // Görev 1, yalnızca R ile: iki başlangıçtan da on değer (R 155…200); V tek başına tamamlamaz.
      const flatRadii = [155, 160, 165, 170, 175, 180, 185, 190, 195, 200];
      expect(along(defaults, 'r', flat)).toEqual(flatRadii);
      expect(along(shown, 'r', flat)).toEqual(flatRadii);
      expect([along(defaults, 'v', flat), along(shown, 'v', flat)]).toEqual([[], []]);
      // Görev 2: açılıştan R ile dört değer; gösteri sonundan R ile dört, V ile beş değer.
      expect(along(defaults, 'r', sharp)).toEqual([35, 40, 45, 50]);
      expect(along(defaults, 'v', sharp)).toEqual([]);
      expect(along(shown, 'r', sharp)).toEqual([35, 40, 45, 50]);
      expect(along(shown, 'v', sharp)).toEqual([26, 27, 28, 29, 30]);
      // Gösteri ve açılış bir görevi tamamlamaz.
      for (const challenge of config.challenges) for (const params of [defaults, shown]) expect(holds(params, challenge)).toBe(false);
      // Izgarada görev 1'i 24 durum (V 25: 10, V 26: 7, V 27: 5, V 28: 2), görev 2'yi 48 durum tamamlar.
      const done1 = states.filter((params) => holds(params, flat));
      const perSpeed: Record<number, number> = {};
      for (const params of done1) perSpeed[Number(params.v)] = (perSpeed[Number(params.v)] ?? 0) + 1;
      expect(done1).toHaveLength(24);
      expect(perSpeed).toEqual({ 25: 10, 26: 7, 27: 5, 28: 2 });
      expect(states.filter((params) => holds(params, sharp))).toHaveLength(48);
      // Tablonun "25 Pa" yazdığı üç durum (24,58, 24,99, 24,76 Pa) görev 1'i tamamlamaz.
      const rounded = states.filter((params) => Number(params.v) >= 25 && n(params).deltaP < 25 && n(params).deltaP >= 24.5);
      expect(rounded).toEqual([
        { v: 26, r: 165 },
        { v: 27, r: 175 },
        { v: 28, r: 190 },
      ]);
      for (const params of rounded) expect([show(params, 'deltaP'), holds(params, flat)]).toEqual(['25 Pa', false]);
      // Görev 2'nin sınırında tablo "70 Pa" yazıp görevi tamamlamayan durum yok (69,5 ≤ Δp < 70).
      expect(states.filter((params) => n(params).deltaP >= 69.5 && n(params).deltaP < 70)).toEqual([]);
      // Onay 2: tamamlayan durumlarda en küçük kuvvet V 23, R 45'te 136,5 mN; tablo "136 mN" yazar.
      const weakest = states.filter((params) => holds(params, sharp)).sort((a, b) => n(a).force - n(b).force)[0]!;
      expect([weakest, show(weakest, 'force')]).toEqual([{ v: 23, r: 45 }, '136 mN']);
      // Onay cümlesinin sınırı tam bu tablo değeridir: gevşek bir alt sınır (ör. "en az 135 mN") düşer.
      expect(squash(sharp.success)).toContain(`net kuvvet en az ${show(weakest, 'force')}.`);
      // T31a: öğrenci koşulu tabloda okur: her görev ve her durumda, tablonun yazdığı yuvarlanmış değer hedefi
      // ham değerle aynı biçimde karşılar ya da karşılamaz. Hedef cümlesi "25 Pa'nın altına" der: yuvarlanmış
      // değer 25'ten küçük olmalı; görev 2'de "en az 70 Pa".
      const compare = (op: string, a: number, b: number) => (op === 'lt' ? a < b : op === 'lte' ? a <= b : op === 'gt' ? a > b : a >= b);
      const sentence: Record<string, Record<string, number>> = { duzlestir: { v: 25, deltaP: 25 }, keskinlestir: { deltaP: 70 } };
      const mismatched: string[] = [];
      for (const challenge of config.challenges) {
        for (const params of states) {
          const byTable = challenge.conditions.every(
            (condition) => 'op' in condition && compare(condition.op, read(params, condition.quantity), condition.value as number),
          );
          const bySentence = challenge.conditions.every(
            (condition) => 'op' in condition && compare(condition.op, read(params, condition.quantity), sentence[challenge.id]![condition.quantity]!),
          );
          const raw = holds(params, challenge);
          if (byTable !== raw || bySentence !== raw) mismatched.push(`${challenge.id} ${JSON.stringify(params)}: tablo ${byTable}, cümle ${bySentence}, ham ${raw}`);
        }
      }
      expect(mismatched).toEqual([]);
    });

    it('iki hazır ayar; her biri 714 durumun her birinden başlatılınca hiçbir görevi tamamlamaz', () => {
      expect(config.presets.map((preset) => [preset.id, preset.label, preset.values])).toEqual([
        ['ufleme', 'Üflenen kâğıt', { v: 10, r: 60 }],
        ['duz-hizli', 'Hızlı jet, düz levha', { v: 30, r: 200 }],
      ]);
      const completed: string[] = [];
      let checked = 0;
      for (const preset of config.presets) {
        for (const start of states) {
          const after = sim.normalize(preset.values, start);
          for (const challenge of config.challenges) {
            checked += 1;
            if (holds(after, challenge)) completed.push(`${preset.id} ${JSON.stringify(start)} ${challenge.id}`);
          }
        }
      }
      expect(completed).toEqual([]);
      expect(checked).toBe(2 * 714 * 2);
      // Açıklamaların sayıları: 10 Pa ve 20 mN; en hızlı jet (V 30) neredeyse düz levhada 27 Pa.
      expect([show({ v: 10, r: 60 }, 'deltaP'), show({ v: 10, r: 60 }, 'force'), show({ v: 30, r: 200 }, 'deltaP')]).toEqual([
        '10 Pa',
        '20 mN',
        '27 Pa',
      ]);
      expect(Math.max(...grid('v'))).toBe(30);
      // Kartın düğmesi kâğıt kartına bağlı (betiğin çalıştırdığı düğme).
      expect(concept.data.applications.filter((app) => app.preset).map((app) => [app.id, app.preset])).toEqual([['uflenen-kagit', 'ufleme']]);
    });

    it('kapının, quizin, kartların ve çözümlü örneğin sayıları modelden; quizde doğru seçenek tek başına en uzun değil', () => {
      // Kapı: düz masa boyunca 25 m/s; masa 55 mm yarıçapla kıvrılınca (gösteri sonu) 68 Pa.
      expect([show(defaults, 'deltaP'), show(shown, 'deltaP'), show(shown, 'force')]).toEqual(['38 Pa', '68 Pa', '133 mN']);
      expect(concept.data.predict.options.map((option) => [option.id, option.label, option.correct])).toEqual([
        ['dusuk', 'Düşük', false],
        ['ayni', 'Aynı', true],
        ['yuksek', 'Yüksek', false],
      ]);
      // S18: "Düşük" seçeneğinin açıklaması deliğin okuduğunu söyler, jetin içini değil.
      const low = squash(concept.data.predict.options[0]!.feedback);
      expect(low).toContain('masadaki delik çevre basıncını okur');
      expect(low).not.toContain('jetin içi');
      // Quiz: q1 içbükey oluk (doğru "Yüksek"), q2 kaşık, q3 iki düzenekte fark (S29a: seçenekler dengeli).
      expect(choice('q1').options.find((option) => option.id === choice('q1').correct)!.label).toBe('Yüksek');
      expect(squash(choice('q1').prompt)).toContain("25 m/s'lik jet içbükey bir oluğun iç yüzünü");
      // q1'in açıklaması: içbükey yüzey ince jet farkı kadar (katsayısız ρV²t/R) yüksek okur.
      expect(squash(choice('q1').explanation)).toContain('yüzey yaklaşık ρV²t/R yüksek okur');
      // q3 (S29a) yeni bir durumda sorar: iki düzenek, ikisi de ızgarada ama hiçbiri açılış, gösteri sonu, hazır ayar ya
      // da görev hedefi değil. Test maddenin METNİNİ okur: sorudaki dört sayıdan iki fark modelden hesaplanır, doğru
      // seçenek büyük farkı veren düzeneği söyler, açıklamadaki iki sayı tablonun yazdığıdır.
      const q3 = choice('q3');
      const setup = squash(q3.prompt).match(/A: (\d+) m\/s, yarıçap (\d+) mm\. B: (\d+) m\/s, yarıçap (\d+) mm\./u);
      expect(setup, 'q3 sorusunda iki düzenek').not.toBeNull();
      // S30c: "A:" ve "B:" değerlerinden satır sonunda kopmaz (bölünemez boşluk).
      expect(q3.prompt).toMatch(/A:\u00a0\d.*B:\u00a0\d/su);
      const [vA, rA, vB, rB] = setup!.slice(1).map(Number) as [number, number, number, number];
      const [caseA, caseB] = [sim.normalize({ v: vA, r: rA }, defaults), sim.normalize({ v: vB, r: rB }, defaults)];
      expect([caseA, caseB]).toEqual([
        { v: vA, r: rA },
        { v: vB, r: rB },
      ]);
      for (const params of [caseA, caseB]) {
        expect(grid('v').includes(Number(params.v)) && grid('r').includes(Number(params.r)), JSON.stringify(params)).toBe(true);
        expect([defaults, shown, ...config.presets.map((preset) => sim.normalize(preset.values, defaults))]).not.toContainEqual(params);
        for (const challenge of config.challenges) expect(holds(params, challenge), `${JSON.stringify(params)} ${challenge.id}`).toBe(false);
      }
      // Yanılgı (velocity-causes-low-pressure): hızlı jetin farkı daha küçük; hız ve kıvrım ters yönde.
      expect(vA > vB && rA > rB).toBe(true);
      const [dpA, dpB] = [n(caseA).deltaP, n(caseB).deltaP];
      const winner = close(dpA, dpB, 6) ? 'Eşit' : dpA > dpB ? "A'da" : "B'de";
      expect(q3.options.map((option) => squash(option.label).split(':')[0])).toEqual(["A'da", "B'de", 'Eşit']);
      expect(q3.correct).toBe(q3.options.find((option) => squash(option.label).startsWith(`${winner}:`))?.id);
      expect(squash(q3.explanation ?? '')).toContain(`Fark ρV²t/R ile büyür: A'da ${show(caseA, 'deltaP')}, B'de ${show(caseB, 'deltaP')}.`);
      // S30a: açıklamanın yön cümlesi ve üç seçeneğin TAM metni modelden. Hızlı düzenek (A) zayıf kıvrımlıdır; farkı
      // küçükse "küçük", değilse "büyük". a'nın gerekçesi hız karşılaştırması, b'ninki V²/R karşılaştırması.
      const sizeWord = dpA < dpB ? 'küçük' : 'büyük';
      expect(squash(q3.explanation ?? '')).toContain(`Hızlı jet, kıvrım zayıfsa ${sizeWord} fark verir.`);
      const sharpness = (params: { v: number; r: number }) => params.v ** 2 / (params.r / 1000);
      const ratioWord = sharpness({ v: vB, r: rB }) > sharpness({ v: vA, r: rA }) ? 'daha büyük' : 'daha küçük';
      const speedWord = vA > vB ? 'daha hızlı' : 'daha yavaş';
      expect(q3.options.map((option) => squash(option.label))).toEqual([
        `A'da: jet ${speedWord} akıyor`,
        `B'de: V²/R oranı ${ratioWord}`,
        'Eşit: hız farkı kıvrımı dengeler',
      ]);
      // Kapının düz masasını anmaz ("düzenek" sözcüğü düz yüzey değildir).
      expect(squash(q3.prompt)).not.toMatch(/düz(?!enek)|masa/u);
      // S29b: q1, s1 ve f1'deki yön modelden: yüzeydeki (iç yandaki) basınç çevreden (dış kenardan) düşükse basınç
      // kıvrımın dışına doğru artar; dış yandaki oluk o zaman yüksek okur.
      const outward = states.every((params) => n(params).deltaP > 0);
      const [rises, falls, level] = outward ? ['dışına', 'içine', 'yüksek'] : ['içine', 'dışına', 'düşük'];
      const q1Text = squash(choice('q1').explanation ?? '');
      expect(q1Text).toContain(`Basınç kıvrımın ${rises} doğru artar ve oluk dış yandadır`);
      expect(q1Text).toContain(`yüzey yaklaşık ρV²t/R ${level} okur`);
      expect(q1Text).not.toContain(`kıvrımın ${falls} doğru artar`);
      expect(choice('q1').options.find((option) => option.id === choice('q1').correct)!.label.toLocaleLowerCase('tr')).toBe(level);
      const s1 = squash(concept.cards.sticky.find((entry) => entry.id === 's1')!.text);
      expect(s1).toContain(`basınç kıvrımın ${rises} doğru artar: ∂p/∂n = ρV²/R.`);
      const f1 = concept.cards.flashcards.find((card) => card.id === 'f1')!;
      expect(squash(f1.front)).toContain('basınç hangi yöne doğru artar?');
      expect(squash(f1.back)).toMatch(new RegExp(`^Kıvrımın ${rises} doğru: .*Kıvrımın ${falls} doğru basınç düşer\\.$`, 'u'));
      expect(new Set(concept.cards.quiz.map((item) => item.misconception?.id))).toEqual(
        new Set(concept.data.misconceptions.map((entry) => entry.id)),
      );
      // T31d: doğru seçenek tek başına en uzun değil; quizin cevabı çekirdekte aynen yazmaz; kapı tekrar edilmez.
      const core = [squash(bodyProse(concept.body)), ...concept.cards.sticky.map((entry) => squash(entry.text))];
      for (const item of concept.cards.quiz) {
        if (item.type !== 'choice') continue;
        const lengths = item.options.map((option) => [...squash(option.label)].length);
        const longest = Math.max(...lengths);
        const correctLength = lengths[item.options.findIndex((option) => option.id === item.correct)]!;
        expect(correctLength < longest || lengths.filter((length) => length === longest).length > 1, item.id).toBe(true);
        const answer = squash(item.options.find((option) => option.id === item.correct)!.label).toLocaleLowerCase('tr');
        for (const text of core) expect(text.toLocaleLowerCase('tr'), item.id).not.toContain(answer);
        expect(squash(item.prompt)).not.toBe(squash(concept.data.predict.prompt));
      }
      // Kilitli kapının altında açık duran "Derinleş" özetinin ilk yanılgısı kapının bir çeldiricisinin değildir.
      const gateMisconceptions = concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : []));
      expect(gateMisconceptions).toEqual(['free-jet-low-pressure', 'jet-presses-surface']);
      expect(gateMisconceptions).not.toContain(concept.data.misconceptions[0]!.id);
      // "Yaygın yanılgılar" kapı kilitliyken de açılabilir: "Jet yüzeye bastırır" kartı kapının düz masasını
      // (düz yüzeyde basıncın çevre basıncı olduğunu) yazmaz; kart dışbükey ve içbükey yüzeyi anlatır.
      const presses = concept.misconceptions.find((entry) => entry.id === 'jet-presses-surface')!;
      for (const item of stringsIn(presses.data)) expect(squash(item.text), item.at).not.toMatch(/düz|çevre basıncı|aynı/iu);
      // S29e/S30b: kart kapının "Yüksek" seçeneğine bağlıdır ve o seçeneği yanıtlar (cevabı, "aynı"yı yazmadan): yüzeye
      // paralel akan jet yüzeye çarpmaz; hızlı akması tek başına yüzeyi itmez (içbükey yüzeyin itildiğini kart söyler).
      expect(concept.data.predict.options.filter((option) => option.misconception?.id === presses.id).map((option) => option.label)).toEqual(['Yüksek']);
      expect(sentencesOf(presses.data.whyWrong)[0]).toBe('Yüzey boyunca ona paralel akan jet yüzeye çarpmaz; hızlı akması tek başına yüzeyi itmez.');
      // Çözümlü örnek: V 20 m/s, R 40 mm: 60 Pa ve 6,1 mm su; t/R = 0,125'te iki uç hız profili en çok %6,3 ayrılır (S21).
      const worked = [concept.data.worked.intro, ...concept.data.worked.steps.map((step) => step.text ?? '')].map(squash).join(' ');
      const example = { v: 20, r: 40 };
      expect([show(example, 'deltaP'), show(example, 'waterMm')]).toEqual(['60 Pa', '6,1 mm']);
      const deviation = (r: number) => {
        const input = { speed: 20, radius: r };
        const thinDrop = solveWallJet(input).deltaP;
        return [uniformProfileDrop(input) / thinDrop - 1, irrotationalProfileDrop(input) / thinDrop - 1] as const;
      };
      const percent = (x: number) => comma(Math.abs(x) * 100, 1);
      const [low40, high40] = deviation(0.04);
      expect(percent(Math.max(Math.abs(low40), Math.abs(high40)))).toBe('6,3');
      for (const text of [
        'iki uç hız profili bu değerde ρV²t/R\'den en çok yüzde 6,3 ayrılır',
        `1,2 kg/m³ × (20 m/s)² × 0,005 m / 0,040 m = ${show(example, 'deltaP')}`,
        `60 Pa / (1000 kg/m³ × 9,81 m/s²) = ${comma(n(example).waterMm / 1000, 4)} m ≈ ${show(example, 'waterMm')}`,
      ]) {
        expect(worked).toContain(text);
      }
      expect(worked).not.toContain('kesin model');
      // "Sıra sende": V 30, R 120: 45,0 Pa ve 90 mN.
      const faded = sim.normalize(concept.data.worked.faded.given, defaults);
      expect(faded).toEqual({ v: 30, r: 120 });
      expect([show(faded, 'deltaPFine'), show(faded, 'force')]).toEqual(['45,0 Pa', '90 mN']);
      // "Nerede bozulur?": en keskin kıvrımda t/R = 0,14; iki profil %6,5 aşağı, %7,1 yukarı.
      const [low35, high35] = deviation(0.035);
      expect([show({ v: 25, r: 35 }, 'thinRatio'), percent(low35), percent(high35)]).toEqual(['0,14', '6,5', '7,1']);
      const breaks = concept.data.breaks.map((entry) => squash(entry.why)).join(' ');
      expect(breaks).toContain("(R = 35 mm, t/R = 0,14) ikisi ρV²t/R'den yüzde 6,5 aşağı ve yüzde 7,1 yukarı ayrılır");
      // Kâğıt kartı (S21): 80 g/m² kâğıt metrekarede 0,785 N: 1 Pa'lık fark yeter.
      expect(comma(0.08 * G, 1)).toBe('0,8');
      expect(0.08 * G).toBeLessThan(1);
      const paper = squash(concept.data.applications.find((app) => app.id === 'uflenen-kagit')!.description);
      expect(paper).toContain("80 g/m²'lik kâğıdın ağırlığı metrekarede yaklaşık 0,8 N: 1 Pa'lık bir fark bile yeter.");
      expect(paper).not.toContain('birkaç pascal');
      // Kart f3: V ve R iki katına: fark iki katına (V² dört, 1/R yarı). Kartın cevabı modelden hesaplanan
      // oranların sözcüğüyle yazılır: oranı yanlış söyleyen bir kart burada düşer.
      const times: Record<number, string> = { 0.5: 'yarıya', 2: 'iki katına', 4: 'dört katına' };
      const base = { v: 15, r: 35 };
      const ratio = n({ v: 2 * base.v, r: 2 * base.r }).deltaP / n(base).deltaP;
      const vSquared = n({ v: 2 * base.v, r: base.r }).deltaP / n(base).deltaP;
      const inverseR = n({ v: base.v, r: 2 * base.r }).deltaP / n(base).deltaP;
      const word = (x: number) => times[Math.round(x * 1e9) / 1e9] ?? `oran ${x}`;
      const f3 = concept.cards.flashcards.find((card) => card.id === 'f3')!;
      expect(squash(f3.front)).toBe('Jetin hızı da yüzeyin yarıçapı da iki katına çıkarsa yüzeydeki fark ne olur?');
      const f3Sentence = `${word(ratio)} çıkar: V² ${word(vSquared)}, 1/R ${word(inverseR)}.`;
      expect(squash(f3.back)).toBe(f3Sentence.charAt(0).toLocaleUpperCase('tr') + f3Sentence.slice(1));
      // S22: kaynak listesi planın adlarıyla; Babinsky (2003) cilt ve sayfasız.
      expect(concept.data.sources.map((source) => source.title)).toContain('Babinsky, H. (2003). How do wings work?');
    });

    it('"Coanda" yalnızca başlıkta ve jetin yüzeyi izleme eğiliminin adı olarak geçer, basınç farkının adı olarak değil (S4)', () => {
      expect(concept.data.title).toBe('Eğri Akım Çizgileri ve Coanda Etkisi');
      expect(concept.data.seo_title).toBe('Akım Çizgisine Dik Basınç Gradyanı: Eğri Yüzeyi İzleyen Jet');
      expect(concept.url).toBe('/makine/akiskanlar-mekanigi/bernoulli/egri-akim-cizgileri/');
      const texts = [
        ...stringsIn(concept.data)
          .filter((entry) => PROSE_KEY.test(entry.at) && entry.at !== 'title')
          .map((entry) => entry.text),
        bodyProse(concept.body),
        ...stringsIn(concept.cards).map((entry) => entry.text),
        ...concept.misconceptions.flatMap((entry) => stringsIn(entry.data).map((item) => item.text)),
      ];
      const sentences = texts.flatMap(sentencesOf).filter((sentence) => /Coanda/u.test(sentence));
      expect(sentences).toEqual([
        // Gövdenin son cümlesi; "Nerede bozulur?" ve kaşık kartı ("Derinleş")
        'Model jetin yüzeyi izlediğini varsayar, nedenini ve nerede ayrılacağını hesaplamaz; jetin yakın bir yüzeyi izleme eğilimine Coanda etkisi denir.',
        'Jetin yakın bir yüzeyi izleme eğilimine Coanda etkisi denir; jetin çevre havasını sürüklemesi ve sürtünmeyle ilgilidir ve bu model onu hesaplamaz.',
        'Suyun kaşığa neden yapıştığında ıslatma ve yüzey gerilimi başroldedir (çaydanlık etkisi); buna Coanda etkisi demek tartışmalıdır.',
      ].sort((a, b) => texts.join(' ').indexOf(a) - texts.join(' ').indexOf(b)));
      for (const sentence of sentences) expect(sentence).not.toMatch(/basınç/u);
    });

    it('metindeki her sayı modelden, havanın ve suyun sabitlerinden ya da kaydırıcıların ızgarasından gelir', () => {
      const texts = [
        ...stringsIn(concept.data)
          .filter((entry) => PROSE_KEY.test(entry.at))
          .map((entry) => ({ at: entry.at, text: entry.text })),
        { at: 'body', text: bodyProse(concept.body) },
        ...stringsIn(concept.cards)
          .filter((entry) => !CARD_KEY.test(entry.at))
          .map((entry) => ({ at: `cards.${entry.at}`, text: entry.text })),
        ...concept.misconceptions.flatMap((entry) => stringsIn(entry.data).map((item) => ({ at: `${entry.id}.${item.at}`, text: item.text }))),
      ];
      const example = n({ v: 20, r: 40 });
      const known = new Map<string, string>([
        // Sabitler (fluids.ts, constants.ts, walljet.ts)
        [comma(rho, 1), 'ρ_hava'],
        [String(FLUIDS.water.density), 'ρ_su'],
        [comma(G, 2), 'g'],
        [String(JET_THICKNESS * 1000), 't [mm]'],
        [comma(JET_THICKNESS, 3), 't [m]'],
        [String(JET_WIDTH * 1000), 'b [mm]'],
        [String(ARC_LENGTH * 1000), 'L [mm]'],
        ['2', 'F = 2ρV²tb·sin(θ/2) içindeki 2'],
        ['1', 'ln(1 + t/R) ve (1 + t/R)² − 1 içindeki 1; "1 Pa\'lık bir fark"'],
        // Kapı, gösteri sonu, hazır ayarlar, görevler
        [show(shown, 'deltaP').replace(/ Pa$/u, ''), 'kapı: gösteri sonunda fark'],
        [show({ v: 30, r: 200 }, 'deltaP').replace(/ Pa$/u, ''), '"Hızlı jet, düz levha": fark'],
        [show({ v: 10, r: 60 }, 'force').replace(/ mN$/u, ''), '"Üflenen kâğıt": kuvvet'],
        ['136', 'görev 2: tamamlayan durumlarda en küçük kuvvet (136,5 mN), tablonun yazdığı tam sayı'],
        // q3: A (30 m/s, 150 mm) ve B (20 m/s, 50 mm) düzeneklerinin farkı
        [show({ v: 30, r: 150 }, 'deltaP').replace(/ Pa$/u, ''), 'q3: A düzeneğinde fark'],
        [show({ v: 20, r: 50 }, 'deltaP').replace(/ Pa$/u, ''), 'q3: B düzeneğinde fark'],
        // Çözümlü örnek ve "Nerede bozulur?"
        [comma(JET_THICKNESS / 0.04, 3), 'çözümlü örnek: t/R'],
        [comma(0.04, 3), 'çözümlü örnek: R [m]'],
        [comma(example.waterMm / 1000, 4), 'çözümlü örnek: su sütunu [m]'],
        [comma(example.waterMm, 1), 'çözümlü örnek: su sütunu [mm]'],
        ['6,3', 'çözümlü örnek: iki profilin en büyük sapması (%)'],
        [show({ v: 25, r: 35 }, 'thinRatio'), 'en keskin kıvrımda t/R'],
        ['6,5', 'R 35 mm: düzgün profil (%)'],
        ['7,1', 'R 35 mm: dönmesiz profil (%)'],
        // Kâğıt kartı
        ['80', 'kâğıdın yüzey kütlesi [g/m²]'],
        [comma(0.08 * G, 1), 'kâğıdın metrekaredeki ağırlığı [N]'],
        // Kaynak listesi
        ['2003', 'Babinsky, H. (2003)'],
      ]);
      // Kaydırıcıların değerleri (V 10…30, R 35…200) ve görev sınırları (25 m/s, 25 Pa, 70 Pa; hepsi ızgarada).
      const sliders = new Set([...grid('v'), ...grid('r')].map((value) => String(value)));
      const used = new Set<string>();
      const unknown: string[] = [];
      for (const { at: where, text } of texts) {
        for (const match of squash(text).matchAll(/\d+(?: \d{3})*(?:,\d+)?/gu)) {
          const token = match[0];
          if (known.has(token)) used.add(token);
          else if (!sliders.has(token)) unknown.push(`${where}: ${token}`);
        }
      }
      expect(unknown).toEqual([]);
      for (const token of ['1,2', '1000', '9,81', '68', '27', '20', '136', '36', '48', '0,125', '0,0061', '6,1', '6,3', '0,14', '6,5', '7,1', '0,8']) {
        expect(used.has(token), token).toBe(true);
      }
      // Sayı ile birim arasında dar bölünemez boşluk (U+202F): kapıda, hazır ayarda, görevde ve gövdenin metninde.
      for (const text of [
        concept.data.predict.options[0]!.feedback,
        config.presets[0]!.description ?? '',
        flat.goal,
        sharp.success,
        concept.data.applications[0]!.description,
      ]) {
        expect(text).toMatch(/\d\u202f(?:Pa|mN|m\/s|mm|N)(?!\p{L})/u);
        expect(text).not.toMatch(/\d (?:Pa|mN|m\/s|mm|N)(?!\p{L})/u);
      }
    });
  });

  /**
   * Kanat Nasıl Taşıma Üretir? Ulaşılabilen bütün durumlar hücum açısı ızgarası (−10..10°, adım 1) ile üç kanadın
   * (kamburlu, simetrik, sırtüstü) çarpımıdır: 21 × 3 = 63 (W25). Uyarı bölgesi yoktur. Taşıması aşağı olan 30 durum
   * ve üç sıfır taşıma durumu (kamburlu −4°, simetrik 0°, sırtüstü 4°) çekirdeğin koşullu cümlelerini sınar.
   */
  describe('Kanat taşıması', () => {
    const concept = conceptOf(KANAT);
    const sim = simOf(concept);
    const config = concept.data.sim!;
    const defaults = sim.normalize(config.defaults);
    const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, defaults);
    const alphas = gridOf(sim.range('alpha', defaults));
    const profileMeta = sim.params.find((meta) => meta.id === 'profile');
    const profiles = (profileMeta?.kind === 'choice' ? profileMeta.options.map((option) => option.value) : []) as ProfileId[];
    const states = profiles.flatMap((profile) => alphas.map((alpha) => sim.normalize({ alpha, profile }, defaults)));
    type Solved = Record<'alpha' | 'cl' | 'lift' | 'liftAbs' | 'liftEqualTransit' | 'gapMs' | 'gapAbsMs' | 'peakMach', number> & {
      symmetric: boolean;
      inverted: boolean;
    };
    const n = (params: SimParams) => sim.solve(params) as unknown as Solved;
    const profileOf = (params: SimParams) => params.profile as ProfileId;
    type Challenge = (typeof config.challenges)[number];
    const holds = (params: SimParams, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...params, ...sim.solve(params) });
    const [down, zero] = config.challenges as [Challenge, Challenge];
    const show = (params: SimParams, id: string) => squash(formatById(sim, sim.solve(params), id));
    /** Tablonun satırı (görünümün `text.ts`i): "516 N/m yukarı", "259 N/m aşağı", "0 N/m" */
    const row = (params: SimParams, id: 'gap' | 'lift' | 'equalTransit') =>
      squash(airfoilReadoutRows(sim.solve(params), false).find((entry) => entry.id === id)!.value);
    const comma = (value: number, digits: number) => value.toFixed(digits).replace('.', ',');
    const sentencesOf = (text: string) => squash(text).split(/(?<=[.!?])\s+/u);
    const bodySentences = concept.body
      .trim()
      .split(/\n\s*\n/u)
      .flatMap((paragraph) => sentencesOf(paragraph.replace(/<Canli id="(\w+)" \/>/gu, '{$1}')));
    const choice = (id: string) => {
      const entry = concept.cards.quiz.find((quiz) => quiz.id === id);
      if (entry?.type !== 'choice') throw new Error(`${id} seçmeli olmalı`);
      return entry;
    };
    /** Aynı kanatta bir adım komşu açı (ızgaradaysa) */
    const neighbour = (params: SimParams, step: number) =>
      alphas.includes(Number(params.alpha) + step) ? { alpha: Number(params.alpha) + step, profile: profileOf(params) } : null;
    /**
     * Veter boyunca ortalama basınç farkı (alt − üst), yüzey basıncının integralinden: vetere dik kuvvet
     * c_n = c_l·cos α + c_d·sin α. Artıysa üst yüzeyde basınç ortalamada alttakinden düşüktür.
     */
    const chordwise = (params: SimParams) => {
      const { cl, cd } = airfoilPressureForce(profileOf(params), Number(params.alpha));
      const a = airfoilRad(Number(params.alpha));
      return cl * Math.cos(a) + cd * Math.sin(a);
    };
    const gate = n(defaults);

    it('çekirdek süresi en çok 420 s (deponun okuma süresi işleviyle)', () => {
      expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
    });

    it('63 durum (21 açı × 3 kanat); uyarısız, her büyüklük bir sayı, yüzeyde Mach 0,3\'ün altında', () => {
      expect([alphas.length, profiles, states.length]).toEqual([21, ['cambered', 'symmetric', 'inverted'], 63]);
      expect([Math.min(...alphas), Math.max(...alphas)]).toEqual([-10, 10]);
      expect(sim.validity).toBeUndefined();
      for (const params of states) {
        const q = n(params);
        const where = JSON.stringify(params);
        expect(modelState(sim, q as never), where).toBe('ok');
        for (const id of ['lift', 'liftAbs', 'cl', 'gapAbsMs']) expect(show(params, id), `${where} ${id}`).toMatch(/^−?\d+(?:,\d+)?(?: \S+)?$/u);
        expect(q.peakMach, where).toBeLessThan(0.3);
      }
      // Taşıması aşağı 30 durum, sıfır taşıma 3 durum (W13'ün koşullu cümleleri bunlarda sınanır).
      expect(states.filter((params) => n(params).lift < 0)).toHaveLength(30);
      expect(states.filter((params) => n(params).lift === 0)).toEqual([
        { alpha: -4, profile: 'cambered' },
        { alpha: 0, profile: 'symmetric' },
        { alpha: 4, profile: 'inverted' },
      ]);
    });

    /**
     * Çekirdeğin her cümlesi (açılış, kapının sorusu ve açıklamaları, gövde, formül notu, "Akılda kalsın", kendi
     * kelimelerinle, görevler) ve 63 durumun her birinde sınanan iddiası. Tabloda olmayan bir cümle çekirdeğe
     * eklenirse ya da bir cümlenin tek sözcüğü değişirse test düşer. `sabit` cümleler durumdan bağımsızdır.
     * Kapının cümleleri kapının durumunu (kamburlu, 4°) anlatır; onlar o durumda sınanır.
     */
    it('çekirdeğin her cümlesi, kapının açıklamaları ve görev cümleleri ulaşılabilen her durumda doğrudur', () => {
      type Check = (params: SimParams, q: Solved) => boolean;
      const sabit: Check = () => true;
      // Kapı: kamburlu kanat 4°; üstteki 11,5 ms önce varır; üst yol daha uzundur.
      const gateUpperFirst: Check = () =>
        gate.gapMs > 0 && show(defaults, 'gapAbsMs') === '11,5 ms' && row(defaults, 'gap') === 'üstteki 11,5 ms önce';
      const gateUpperLonger: Check = () => airfoilPathRatio('cambered') > 1 && profileOf(defaults) === 'cambered';
      // Taşıma aşağıysa varış sırası ters: alttaki önce varır.
      const reversed: Check = (_p, q) => !(q.lift < 0) || q.gapMs < 0;
      const upLowPressure: Check = (p, q) => !(q.lift > 0) || chordwise(p) > 0;
      const downLowPressure: Check = (p, q) => !(q.lift < 0) || chordwise(p) < 0;
      // Basıncın integrali taşımayı verir (Bernoulli ile hız alanından hesaplanan basınç).
      const pressureSum: Check = (p, q) => Math.abs(airfoilPressureForce(profileOf(p), Number(p.alpha)).cl - q.cl) < 1e-3;
      const liveAbs: Check = (p, q) => show(p, 'liftAbs') === squash(row(p, 'lift').replace(/ (?:yukarı|aşağı)$/u, '')) && q.liftAbs >= 0;
      // Saptırma: bağlı girdabın kanadın arkasında indüklediği düşey hız taşımanın tersi yönündedir (Γ ile L′ aynı işaret).
      const deflects: Check = (p, q) => q.lift === 0 || Math.sign(airfoilCirculation(profileOf(p), Number(p.alpha))) === Math.sign(q.lift);
      // Kopukluk taşımayla birlikte büyür: aynı kanatta açı artınca ikisi de artar.
      const grows: Check = (p, q) => {
        const next = neighbour(p, 1);
        return next === null || (n(next).lift > q.lift && n(next).gapMs > q.gapMs);
      };
      // Taşıyan kanatta kopukluk taşımanın yönünde, sıfırdan büyük (en az 0,8 ms) ve tablonun yazdığı bir farktır; sıfır
      // taşımada kendiliğinden doğru sayılmaz: üç durumda da tablonun yazdığı en çok 0,4 ms (W35c). Kapanma ayrıca en büyüğün yüzde 3'ünden az.
      const maxGap = Math.max(...states.map((params) => n(params).gapAbsMs));
      const opens: Check = (p, q) =>
        q.lift === 0
          ? Number(show(p, 'gapAbsMs').replace(/ ms$/u, '').replace(',', '.')) <= 0.4
          : Math.sign(q.gapMs) === Math.sign(q.lift) && q.gapAbsMs >= 0.8 && !row(p, 'gap').startsWith('ikisi');
      const closes: Check = (_p, q) => q.lift !== 0 || (q.gapAbsMs <= 0.45 && q.gapAbsMs < 0.03 * maxGap);
      const sameDirection: Check = (_p, q) => q.lift === 0 || Math.sign(q.gapMs) === Math.sign(q.lift);
      // Eşit geçiş kuramı açıyı bilmez: aynı kanatta her açıda aynı sayı.
      const angleBlind: Check = (p, q) => alphas.every((alpha) => n({ alpha, profile: profileOf(p) }).liftEqualTransit === q.liftEqualTransit);
      // Uzaktaki kopukluk Γ/(V·c): dolaşım kopukluğun ölçüsüdür.
      const measure: Check = (p) =>
        Math.abs(airfoilFarGap(profileOf(p), Number(p.alpha)) - airfoilCirculation(profileOf(p), Number(p.alpha)) / (AIRFOIL_SPEED * AIRFOIL_CHORD)) < 1e-12;
      // "Yol farkından hesaplanan taşıma kamburlu kanatta 4°'de modelinkinin yüzde 3'ü": oranı modelden.
      const threePercent: Check = () =>
        Math.round((100 * n({ alpha: 4, profile: 'cambered' }).liftEqualTransit) / n({ alpha: 4, profile: 'cambered' }).lift) === 3;
      const symmetricZeroButLifts: Check = () =>
        alphas.every((alpha) => {
          const q = n({ alpha, profile: 'symmetric' });
          return q.liftEqualTransit === 0 && (alpha === 0 || q.liftAbs > 60);
        });
      const lowerAngleLess: Check = (p, q) => {
        const previous = neighbour(p, -1);
        return previous === null || n(previous).lift < q.lift;
      };
      const downDone: Check = (p, q) => !holds(p, down) || (q.gapMs < 0 && row(p, 'gap').startsWith('alttaki') && sameDirection(p, q));
      const zeroDone: Check = (p, q) =>
        !holds(p, zero) ||
        (Math.abs(airfoilPathRatio('symmetric') - 1) < 1e-9 &&
          alphas.every((alpha) => (n({ alpha, profile: 'symmetric' }).lift === 0) === (alpha === 0)) &&
          q.gapMs === 0 &&
          row(p, 'gap') === 'ikisi aynı anda');
      const onlyAtZero: Check = () => alphas.filter((alpha) => n({ alpha, profile: 'symmetric' }).lift === 0).length === 1;
      const table: ReadonlyArray<[string, Check]> = [
        // Açılış: gözlem ve soru.
        ['Rüzgâr tünelinde kanadın önüne, akışa dik bir duman çizgisi bırakılıyor.', sabit],
        ['Çizgi kanadın burnunda (hücum kenarında) ikiye ayrılıyor: bir parçası kanadın üzerinden, öbürü altından geçiyor.', sabit],
        ['Firar kenarında ne olur?', sabit],
        // Kapı
        ["Kamburlu bir kanat 30 m/s'lik hava akımında, 4° hücum açısıyla taşıma kuvveti (günlük dilde kaldırma) üretiyor.", sabit],
        ['Burunda ayrılan iki duman zerresinden biri üstünden, öbürü altından geçiyor.', sabit],
        ['Firar kenarına nasıl varırlar?', sabit],
        ['Böyle bir zorunluluk yok: üstteki zerre 11,5 ms önce varır ve alttakiyle bir daha buluşmaz.', gateUpperFirst],
        ['Üstteki 11,5 ms önce varır ve alttakiyle bir daha buluşmaz.', gateUpperFirst],
        ['Yolu daha uzun olsa da daha hızlıdır.', (p, q) => gateUpperLonger(p, q) && gateUpperFirst(p, q)],
        ['Üst yol daha uzun ama üstteki hava daha hızlıdır: 11,5 ms önce varır.', (p, q) => gateUpperLonger(p, q) && gateUpperFirst(p, q)],
        ['Taşıma aşağı dönünce sıra tersine döner.', reversed],
        // Gövde
        ['Taşıyan kanat çevresindeki havayı saptırır: akım çizgileri kıvrılır ve basınç kıvrımın dışına doğru artar.', deflects],
        [
          'Taşıma yukarıyken akış kanadın çevresinde aşağı kıvrılır; üst yüzeyde basınç, veter boyunca ortalamada alt yüzeydekinden düşüktür.',
          (p, q) => upLowPressure(p, q) && deflects(p, q),
        ],
        ['Taşıma aşağıyken bu sıra tersine döner.', downLowPressure],
        ['Şu an taşımanın büyüklüğü {liftAbs}.', liveAbs],
        ['Hız alanı bilinince Bernoulli denklemi yüzeydeki basınçları doğru verir, ama hızın nedenini söylemez.', pressureSum],
        [
          "Basınç alanı ile hız alanı birlikte kurulur: Newton'un ikinci yasasına göre hava parçasını hızlandıran da yolunu kıvıran da basınç farkıdır.",
          sabit,
        ],
        ['Duman çizgisindeki kopukluk, iki yolun hız farkının zamanla birikmiş hâlidir.', sameDirection],
        [
          'Eşit geçiş süresi bu hız farkına uydurma bir neden gösterir: iki zerrenin firar kenarında buluşması gerektiğini varsayar ve hücum açısını hiç bilmez.',
          angleBlind,
        ],
        [
          'Akışın yüzeyi neden izlediğini model söylemez: bunu sınır tabaka belirler; model akışın firar kenarından düzgünce ayrıldığını varsayar.',
          sabit,
        ],
        // Çekirdek formülün notu
        ['Γ (dolaşım) duman çizgisindeki kopukluğun ölçüsüdür; L′ açıklığın metresi başına taşımadır.', measure],
        // "Akılda kalsın"
        ['Taşıyan kanat havayı saptırır; taşıma saptırmanın ters yönündedir.', deflects],
        ['Aynı kuvvet, yüzeydeki basınçların toplamıdır.', pressureSum],
        [
          'Taşıyan kanatta duman çizgisi kopar ve bir daha birleşmez; kopukluk taşımayla birlikte büyür, taşıma sıfırken neredeyse kapanır, taşıma aşağı dönünce ters döner.',
          (p, q) => opens(p, q) && grows(p, q) && closes(p, q) && reversed(p, q),
        ],
        [
          "Eşit geçiş süresi diye bir yasa yoktur: yol farkından hesaplanan taşıma kamburlu kanatta 4°'de modelinkinin yüzde 3'ü kadardır; simetrik kanatta sıfırdır, oysa simetrik kanat hücum açısıyla taşır.",
          (p, q) => threePercent(p, q) && symmetricZeroButLifts(p, q),
        ],
        // Kendi kelimelerinle
        ['Kopukluğun yönü neden taşımanın yönüyle birlikte değişiyor?', sameDirection],
        ['Kendi kelimelerinle yaz.', sabit],
        // Görevler: hedefin ve kısa adın koşulu aynen anlattığı aşağıdaki görev testinde; ipuçları ve onaylar burada.
        ['Taşımayı aşağı çevir.', sabit],
        ['L′ aşağı', sabit],
        ['Hücum açısını azalt; kanadı da değiştirebilirsin.', lowerAngleLess],
        ['Taşıma aşağı döndü; duman çizgisinde artık alttaki parça önde.', downDone],
        ['Kopukluk taşımayla birlikte yön değiştirir.', (p, q) => downDone(p, q) && sameDirection(p, q)],
        ['Simetrik kanatta taşımayı sıfırla.', sabit],
        ['Simetrik, L′ = 0 N/m', sabit],
        ['Simetrik kanadı seç; taşıma hangi açıda kaybolur?', onlyAtZero],
        ['İki yüzün yolu her açıda eşitti; taşıma yalnızca açı sıfırken kayboldu ve duman parçaları hizalandı.', zeroDone],
        ['Taşımayı yol farkı değil, saptırılan hava belirler.', (p, q) => zeroDone(p, q) && symmetricZeroButLifts(p, q)],
      ];
      const { predict } = concept.data;
      const core = [
        ...sentencesOf(concept.data.hook),
        ...sentencesOf(predict.prompt),
        ...predict.options.flatMap((option) => sentencesOf(option.feedback)),
        ...bodySentences,
        ...concept.data.formulas.filter((formula) => !formula.depth).flatMap((formula) => sentencesOf(formula.note ?? '')),
        ...concept.cards.sticky.flatMap((entry) => sentencesOf(entry.text)),
        ...sentencesOf(concept.cards.selfExplainPrompt),
        ...config.challenges.flatMap((challenge) =>
          [challenge.goal, challenge.short ?? '', challenge.hint ?? '', challenge.success].flatMap(sentencesOf),
        ),
      ];
      const checks = new Map(table.map(([sentence, check]) => [squash(sentence), check]));
      expect(core.filter((sentence) => !checks.has(sentence))).toEqual([]);
      expect([...checks.keys()].filter((sentence) => !core.includes(sentence))).toEqual([]);
      const wrong: string[] = [];
      for (const params of states) {
        const q = n(params);
        for (const [sentence, check] of checks) if (!check(params, q)) wrong.push(`${JSON.stringify(params)}: ${sentence}`);
      }
      expect(wrong.slice(0, 10)).toEqual([]);
      // W34c: kilitli kapının altındaki gövde ve "Akılda kalsın" kapının cevabını sonucuyla vermez (kim önce varır).
      const lockedText = [squash(bodyProse(concept.body)), ...concept.cards.sticky.map((entry) => squash(entry.text))];
      for (const text of lockedText) expect(text).not.toMatch(/(?<!\p{L})(?:önce|erken|üstteki|alttaki)(?!\p{L})|öne geç|üst parça|alt parça/iu);
      expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['liftAbs']);
      // W14: nedensellik ve ikilik. "Coanda", yarım Venturi, alttan çarpan hava, "doğru açıklama" yazılmaz.
      const page = [
        ...core,
        ...stringsIn(concept.data).filter((entry) => PROSE_KEY.test(entry.at)).map((entry) => entry.text),
        ...stringsIn(concept.cards).map((entry) => entry.text),
        ...concept.misconceptions.flatMap((entry) => stringsIn(entry.data).map((item) => item.text)),
      ].join(' ');
      expect(page).not.toMatch(/Coanda|Venturi|çarpa|çarpt|doğru açıklama/u);
      for (const sentence of core) expect(sentence).not.toMatch(/hız basıncı düşürür|alt yüzeyde yüksek basınç|alt yüzeyde basınç yüksek/iu);
    });

    it('görevler: izgarayı sayar; açılıştan ve gösteri sonundan tamamlanır, tablonun yazdığıyla aynı koşulda (T31a)', () => {
      expect(squash(down.goal)).toBe('Taşımayı aşağı çevir.');
      expect(down.conditions).toEqual([{ quantity: 'lift', op: 'lt', value: -1 }]);
      expect(squash(zero.goal)).toBe('Simetrik kanatta taşımayı sıfırla.');
      expect(zero.conditions).toEqual([
        { quantity: 'symmetric', op: 'is', value: true },
        { quantity: 'lift', op: 'gt', value: -1 },
        { quantity: 'lift', op: 'lt', value: 1 },
      ]);
      expect([defaults, shown]).toEqual([
        { alpha: 4, profile: 'cambered' },
        { alpha: 8, profile: 'cambered' },
      ]);
      const alongAlpha = (start: SimParams, challenge: Challenge) =>
        alphas.filter((alpha) => holds(sim.normalize({ alpha }, start), challenge));
      const alongProfile = (start: SimParams, challenge: Challenge) =>
        profiles.filter((profile) => holds(sim.normalize({ profile }, start), challenge));
      // Görev 1, yalnızca kaydırıcıyla: iki başlangıçtan da altı değer (W26: −10..−5).
      const sixDown = [-10, -9, -8, -7, -6, -5];
      expect(alongAlpha(defaults, down)).toEqual(sixDown);
      expect(alongAlpha(shown, down)).toEqual(sixDown);
      expect([alongProfile(defaults, down), alongProfile(shown, down)]).toEqual([[], []]);
      // Görev 2: tek durum (simetrik, 0°). Kanat seçilip açı sıfırlanınca da, açı sıfırlanıp kanat seçilince de
      // tamamlanır; aradaki durumlar (simetrik 4° ya da 8°, kamburlu 0°) tamamlamaz.
      for (const start of [defaults, shown]) {
        expect(alongAlpha(start, zero)).toEqual([]);
        expect(alongProfile(start, zero)).toEqual([]);
        const symmetricFirst = sim.normalize({ profile: 'symmetric' }, start);
        const angleFirst = sim.normalize({ alpha: 0 }, start);
        expect([holds(symmetricFirst, zero), holds(angleFirst, zero)]).toEqual([false, false]);
        expect(alongAlpha(symmetricFirst, zero)).toEqual([0]);
        expect(alongProfile(angleFirst, zero)).toEqual(['symmetric']);
      }
      // Gösteri ve açılış bir görevi tamamlamaz.
      for (const challenge of config.challenges) for (const params of [defaults, shown]) expect(holds(params, challenge)).toBe(false);
      // Izgarada görev 1'i 30 durum (kamburlu 6, simetrik 10, sırtüstü 14), görev 2'yi 1 durum tamamlar.
      const done1 = states.filter((params) => holds(params, down));
      const perProfile: Record<string, number> = {};
      for (const params of done1) perProfile[String(params.profile)] = (perProfile[String(params.profile)] ?? 0) + 1;
      expect(done1).toHaveLength(30);
      expect(perProfile).toEqual({ cambered: 6, symmetric: 10, inverted: 14 });
      expect(states.filter((params) => holds(params, zero))).toEqual([{ alpha: 0, profile: 'symmetric' }]);
      // Sıfır olmayan en küçük |L′| 64,6 N/m: tablo yalnızca sıfır taşımada "0 N/m" yazar.
      const smallest = Math.min(...states.map((params) => n(params).liftAbs).filter((value) => value > 0));
      expect(comma(smallest, 1)).toBe('64,6');
      // T31a: öğrenci koşulu tabloda okur. Görev 1: tablonun taşıma satırı "… N/m aşağı"; görev 2: kanat simetrik ve
      // satır "0 N/m". Her durumda tablonun okunuşu ham koşulla aynı sonucu verir.
      const byTable: Record<string, (params: SimParams) => boolean> = {
        asagi: (params) => row(params, 'lift').endsWith(' aşağı'),
        sifirla: (params) => params.profile === 'symmetric' && row(params, 'lift') === '0 N/m',
      };
      const mismatched: string[] = [];
      for (const challenge of config.challenges) {
        for (const params of states) {
          const table = byTable[challenge.id]!(params);
          if (table !== holds(params, challenge)) mismatched.push(`${challenge.id} ${JSON.stringify(params)}: tablo ${table}`);
        }
      }
      expect(mismatched).toEqual([]);
      expect(Object.keys(byTable)).toEqual(config.challenges.map((challenge) => challenge.id));
    });

    it('üç hazır ayar; hiçbiri {simetrik, 0°} değil ve 63 durumun hiçbirinden bir görevi tamamlamaz', () => {
      expect(config.presets.map((preset) => [preset.id, preset.label, preset.values])).toEqual([
        ['simetrik', 'Simetrik kanat', { alpha: 4, profile: 'symmetric' }],
        ['sifir', 'Sıfır taşıma', { alpha: -4, profile: 'cambered' }],
        ['sirtustu', 'Sırtüstü kanat', { alpha: 8, profile: 'inverted' }],
      ]);
      const completed: string[] = [];
      let checked = 0;
      for (const preset of config.presets) {
        for (const start of states) {
          const after = sim.normalize(preset.values, start);
          expect(after, preset.id).not.toEqual({ alpha: 0, profile: 'symmetric' });
          for (const challenge of config.challenges) {
            checked += 1;
            if (holds(after, challenge)) completed.push(`${preset.id} ${JSON.stringify(start)} ${challenge.id}`);
          }
        }
      }
      expect(completed).toEqual([]);
      expect(checked).toBe(3 * 63 * 2);
      // Açıklamaların sayıları: simetrik 4° 258 N/m ve kuram 0 N/m; kamburlu −4° taşıma 0, kopukluk 0,4 ms;
      // sırtüstü 8° yine yukarı, 259 N/m.
      expect([row({ alpha: 4, profile: 'symmetric' }, 'lift'), row({ alpha: 4, profile: 'symmetric' }, 'equalTransit')]).toEqual([
        '258 N/m yukarı',
        '0 N/m',
      ]);
      expect([row({ alpha: -4, profile: 'cambered' }, 'lift'), show({ alpha: -4, profile: 'cambered' }, 'gapAbsMs')]).toEqual(['0 N/m', '0,4 ms']);
      expect(row({ alpha: 8, profile: 'inverted' }, 'lift')).toBe('259 N/m yukarı');
      expect(airfoilPathRatio('inverted')).toBeLessThan(1);
      // Kartın düğmesi sırtüstü uçuş kartına bağlı (betiğin çalıştırdığı düğme).
      expect(concept.data.applications.filter((app) => app.preset).map((app) => [app.id, app.preset])).toEqual([['sirtustu-ucus', 'sirtustu']]);
    });

    it('quiz maddeleri METİNLERİYLE modelden: yön sözcükleri ve sayılar; doğru seçenek en uzun değil (W34a, T31d)', () => {
      // W27: eşit geçiş kuramı ayna simetrik; sırtüstününki kamburlununkinin tam eksisi, tablo "17 N/m aşağı" yazar.
      const invertedEt = n({ alpha: 8, profile: 'inverted' }).liftEqualTransit;
      const camberedEt = n({ alpha: 8, profile: 'cambered' }).liftEqualTransit;
      expect(Math.abs(invertedEt + camberedEt)).toBeLessThan(1e-9);
      expect(row({ alpha: 8, profile: 'inverted' }, 'equalTransit')).toBe(`${row({ alpha: 8, profile: 'cambered' }, 'equalTransit').replace(/ yukarı$/u, '')} aşağı`);
      // Kuramın katsayısı modelde de (yol oranı)² − 1: q1 aynı tanımı başka bir kanada uygular.
      expect(Math.abs(airfoilEqualTransitCl('cambered') - (airfoilPathRatio('cambered') ** 2 - 1))).toBeLessThan(1e-12);
      // q1 (equal-transit-time): yeni bir kanat (W34b). Sorudaki sayılar ayrıştırılır; seçenek ve açıklama onlardan.
      const q1 = choice('q1');
      const q1Prompt = squash(q1.prompt);
      const longer = Number(/üst yolu alt yolundan %(\d+(?:,\d+)?) uzun/u.exec(q1Prompt)![1]!.replace(',', '.'));
      const realCl = Number(/(\d+(?:,\d+)?) taşıma katsayısıyla/u.exec(q1Prompt)![1]!.replace(',', '.'));
      const ratio = 1 + longer / 100;
      const theoryCl = ratio ** 2 - 1;
      const share = theoryCl / realCl;
      const shareWord = share < 0.1 ? 'Onda birinden azı' : share < 0.6 ? 'Yarısına yakın bir kısmı' : 'Tamamı';
      expect(q1.options.map((option) => squash(option.label))).toEqual(['Onda birinden azı', 'Yarısına yakın bir kısmı', 'Tamamı']);
      expect(squash(q1.options.find((option) => option.id === q1.correct)!.label)).toBe(shareWord);
      // Sorudaki kanadın yol farkı bu sayfanın kanadınınkinden büyük: payın küçüklüğü yalnızca bu kanadın özelliği değil.
      expect(ratio).toBeGreaterThan(airfoilPathRatio('cambered'));
      expect(squash(q1.explanation ?? '')).toBe(
        `Kurama göre üstteki hava %${longer} daha ${ratio > 1 ? 'hızlıdır' : 'yavaştır'}; Bernoulli ile cₗ = ${comma(ratio, 2)}² − 1 ≈ ${comma(theoryCl, 2)} çıkar: ` +
          `${comma(realCl, 1)}'in ${shareWord.toLocaleLowerCase('tr')} (yaklaşık %${Math.round(share * 100)}). ` +
          'Yol farkı taşımayı açıklamaz; taşımanın tamamı havanın saptırılmasından gelir.',
      );
      // W35a: q1 taşımanın bir kısmını yol farkına bırakmaz ("geri kalanını" yazılmaz).
      for (const text of [q1.prompt, ...q1.options.map((option) => option.label), q1.explanation ?? '']) expect(squash(text)).not.toMatch(/geri kalan/iu);
      // q2 (bernoulli-vs-newton): taşıma yukarıyken (kamburlu 4°) üst yüzeyde basınç alttakinden düşük, akış aşağı saptırılır.
      const q2 = choice('q2');
      const up = n(defaults).lift > 0;
      const lowerUpper = chordwise(defaults) > 0 ? 'düşük' : 'yüksek';
      expect(up).toBe(true);
      expect(squash(q2.explanation ?? '')).toBe(
        `Taşıma yukarıyken havayı aşağı saptıran basınç alanı, üst yüzeyde alttakinden ${lowerUpper} basınç demektir. ` +
          'Yüzey basınçlarının toplamı da saptırılan havanın tepkisi de aynı taşımadır.',
      );
      expect(q2.options.find((option) => option.id === q2.correct)!.label).toBe('İkisi de geçerli');
      // q2'nin doğru seçeneği Derinleş'teki bernoulli-vs-newton kartının cümlesini tekrar etmez.
      const dichotomy = concept.misconceptions.find((entry) => entry.id === 'bernoulli-vs-newton')!;
      expect(stringsIn(dichotomy.data).some((item) => squash(item.text).includes('İkisi de geçerli'))).toBe(false);
      // q3 (velocity-causes-low-pressure, W35b): yukarı taşıyan kamburlu kanadın (14 durum) üst yüzeyinde hız, en büyük
      // değerinden firar kenarına dek azalır (öncül) ve orada basınç akış yönünde artar (cevap). Sözcükler modelden.
      const q3 = choice('q3');
      const lifting = alphas.filter((alpha) => n({ alpha, profile: 'cambered' }).lift > 0);
      expect(lifting).toHaveLength(14);
      const speedTrends = new Set<string>();
      const pressureTrends = new Set<string>();
      for (const alpha of lifting) {
        const surface = airfoilUpperSurface('cambered', alpha, 2000);
        const speeds = surface.map(({ speed }) => speed);
        const pressure = speeds.map((speed) => 0.5 * FLUIDS.air.density * AIRFOIL_SPEED ** 2 * (1 - speed ** 2));
        const fastest = speeds.indexOf(Math.max(...speeds));
        for (let k = fastest + 1; k < surface.length; k++) {
          speedTrends.add(speeds[k]! < speeds[k - 1]! ? 'yavaşlar' : speeds[k]! > speeds[k - 1]! ? 'hızlanır' : 'hızı değişmez');
          pressureTrends.add(pressure[k]! > pressure[k - 1]! ? 'artıyor' : pressure[k]! < pressure[k - 1]! ? 'azalıyor' : 'değişmiyor');
        }
      }
      expect([[...speedTrends], [...pressureTrends]]).toEqual([['yavaşlar'], ['artıyor']]);
      const [slows] = [...speedTrends] as [string];
      const [rises] = [...pressureTrends] as [string];
      // Akış yönünde artan basınç parçayı frenler; azalan basınç hızlandırırdı.
      const pushes = rises === 'artıyor' ? 'frenler' : 'hızlandırır';
      expect(squash(q3.prompt)).toBe(
        `Sürtünmesiz modelde, yukarı taşıyan kamburlu kanadın üst yüzeyinde hava en hızlı noktadan sonra firar kenarına doğru ${slows}. ` +
          'Onu ne yavaşlatır?',
      );
      expect(q3.options.map((option) => [option.id, squash(option.label)])).toEqual([
        ['a', `Basınç: akış yönünde ${rises}`],
        ['b', 'Hiçbir kuvvet: yavaşladığı için basınç artar'],
        ['c', 'Eğrilik: kıvrılan hava yavaşlar'],
      ]);
      expect(q3.correct).toBe('a');
      expect(squash(q3.explanation ?? '')).toBe(
        `Bu bölgede basınç akış yönünde ${rises.replace(/ıyor$/u, 'ar')}: parçanın önündeki basınç arkasındakinden yüksektir, net kuvvet onu ${pushes}. ` +
          'Neden basınç farkıdır; hız değişimi sonuçtur.',
      );
      // Her yanılgıyı bir madde sınar; kapının "Aynı anda" seçeneği equal-transit-time'a bağlıdır.
      expect(new Set(concept.cards.quiz.map((item) => item.misconception?.id))).toEqual(new Set(concept.data.misconceptions.map((entry) => entry.id)));
      const gateMisconceptions = concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : []));
      expect(gateMisconceptions).toEqual(['equal-transit-time']);
      // Kilitli kapının altında açık duran "Derinleş" özetinin ilk yanılgısı kapının çeldiricisinin değildir.
      expect(concept.data.misconceptions[0]!.id).toBe('bernoulli-vs-newton');
      // W34c: kapının çeldiricisine bağlı kart kapının doğru seçeneğini (üstteki önce varır) yazmaz.
      const transit = concept.misconceptions.find((entry) => entry.id === 'equal-transit-time')!;
      for (const item of stringsIn(transit.data)) expect(squash(item.text), item.at).not.toMatch(/(?<!\p{L})(?:önce|erken|üstteki|alttaki)(?!\p{L})|öne geç/iu);
      // W29: paylaşılan kartın `correct` metni koşullu: taşıyan kanat, taşıma yukarıyken.
      expect(sentencesOf(transit.data.correct)[0]).toBe('Taşıyan kanat, akışı taşımanın ters yönüne saptırır.');
      expect(squash(transit.data.correct)).toContain('taşıma yukarıyken üst yüzeyde basınç ortalamada alttakinden düşüktür');
      // T31d: doğru seçenek tek başına en uzun değil; cevabı çekirdekte aynen yazmaz; kapı tekrar edilmez.
      const core = [squash(bodyProse(concept.body)), ...concept.cards.sticky.map((entry) => squash(entry.text))];
      for (const item of concept.cards.quiz) {
        if (item.type !== 'choice') continue;
        const lengths = item.options.map((option) => [...squash(option.label)].length);
        const longest = Math.max(...lengths);
        const correctLength = lengths[item.options.findIndex((option) => option.id === item.correct)]!;
        expect(correctLength < longest || lengths.filter((length) => length === longest).length > 1, item.id).toBe(true);
        const answer = squash(item.options.find((option) => option.id === item.correct)!.label).toLocaleLowerCase('tr');
        for (const text of core) expect(text.toLocaleLowerCase('tr'), item.id).not.toContain(answer);
        expect(squash(item.prompt)).not.toBe(squash(concept.data.predict.prompt));
      }
      // Kartlar: f1 (taşıma sıfırken uzakta kopukluk kapanır, kamburlu kanatta yakında 0,4 ms kalır), f2 (simetrik kanat).
      const f1 = squash(concept.cards.flashcards.find((card) => card.id === 'f1')!.back);
      const zeroLift = { alpha: -4, profile: 'cambered' };
      expect(airfoilFarGap('cambered', -4)).toBe(0);
      expect(f1).toContain(`Taşıma sıfırken uzaktaki kopukluk tamamen kapanır; kamburlu kanatta yüzeye yakın zerrelerde ${show(zeroLift, 'gapAbsMs')} kalır.`);
      const f2 = squash(concept.cards.flashcards.find((card) => card.id === 'f2')!.back);
      expect([row({ alpha: 5, profile: 'symmetric' }, 'equalTransit'), Math.abs(airfoilPathRatio('symmetric') - 1) < 1e-9]).toEqual(['0 N/m', true]);
      expect(f2).toBe('Sıfır: iki yüzün yolu eşittir. Oysa simetrik kanat hücum açısıyla taşır; taşımayı yol farkı değil, havanın saptırılması belirler.');
    });

    it('W3: terim "taşıma"; "kaldırma" yalnızca SEO başlığında ve kapıdaki ilk geçişte; ön koşul sekizinci sayfa (W32)', () => {
      expect(concept.data.title).toBe('Kanat Nasıl Taşıma Üretir? Eşit Geçiş Süresi Yanılgısı');
      expect(concept.data.seo_title).toContain('(Kaldırma)');
      expect(concept.url).toBe('/makine/akiskanlar-mekanigi/bernoulli/kanat-tasimasi/');
      expect(squash(concept.data.predict.prompt)).toContain('taşıma kuvveti (günlük dilde kaldırma)');
      const texts = [
        ...stringsIn(concept.data)
          .filter((entry) => PROSE_KEY.test(entry.at) && entry.at !== 'seo_title')
          .map((entry) => entry.text),
        bodyProse(concept.body),
        ...stringsIn(concept.cards).map((entry) => entry.text),
        ...concept.misconceptions.flatMap((entry) => stringsIn(entry.data).map((item) => item.text)),
      ].map(squash);
      expect(texts.flatMap((text) => text.match(/kaldırm\p{L}*/giu) ?? [])).toEqual(['kaldırma']);
      expect(concept.data.requires).toEqual([BERNOULLI, EGRI]);
      // Konu dosyası ve Bernoulli sayfasının kanat kartı yeni sayfaya bağlanır.
      const topic = readFileSync(path.join(ROOT, 'src/content/topics/makine/akiskanlar-mekanigi/bernoulli.yaml'), 'utf8');
      expect(topic).toContain('title: Kanat Nasıl Taşıma Üretir? Eşit Geçiş Süresi Yanılgısı');
      expect(topic).not.toContain('Kaldırma');
      const wing = conceptOf(BERNOULLI).data.applications.find((app) => app.id === 'kanat')!;
      expect([wing.see, squash(wing.description).startsWith('Taşıyan bir kanadın')]).toEqual([KANAT, true]);
    });

    it('metindeki her sayı modelden, havanın sabitlerinden ya da kaydırıcının ızgarasından gelir (0,72 ve %10 dahil)', () => {
      const texts = [
        ...stringsIn(concept.data)
          .filter((entry) => PROSE_KEY.test(entry.at))
          .map((entry) => ({ at: entry.at, text: entry.text })),
        { at: 'body', text: bodyProse(concept.body) },
        ...stringsIn(concept.cards)
          .filter((entry) => !CARD_KEY.test(entry.at))
          .map((entry) => ({ at: `cards.${entry.at}`, text: entry.text })),
        ...concept.misconceptions.flatMap((entry) =>
          stringsIn(entry.data)
            .filter((item) => PROSE_KEY.test(item.at))
            .map((item) => ({ at: `${entry.id}.${item.at}`, text: item.text })),
        ),
      ];
      const cambered4 = { alpha: 4, profile: 'cambered' };
      // Yakın/uzak oranı kamburlu 4°'de 0,72 (yaklaşık dörtte üç); oran açıya ve kanada göre değişir (W29).
      const nearFar = (profile: ProfileId, alpha: number) => airfoilSurfaceGap(profile, alpha) / airfoilFarGap(profile, alpha);
      expect(comma(nearFar('cambered', 4), 2)).toBe('0,72');
      expect(Math.abs(nearFar('cambered', 4) - 0.75)).toBeLessThan(0.04);
      const ratios = states.filter((params) => n(params).lift !== 0).map((params) => nearFar(profileOf(params), Number(params.alpha)));
      expect(Math.max(...ratios) - Math.min(...ratios)).toBeGreaterThan(0.3);
      // Yol oranı 1,0155: kaba ve sık ayrıklaştırma aynı yuvarlanmış sayıyı verir (W21).
      expect([comma(airfoilPathRatio('cambered', 20), 4), comma(airfoilPathRatio('cambered', 20000), 4)]).toEqual(['1,0155', '1,0155']);
      // Kalınlığın payı: Joukowski kanadının katsayısı ince kanat formülünden yaklaşık %10 büyük (her açıda aynı oran).
      const thin = (alpha: number) => 2 * Math.PI * Math.sin(airfoilRad(alpha + 4));
      const factor = n({ alpha: 4, profile: 'cambered' }).cl / thin(4);
      expect(Math.abs((factor - 1) * 100 - 10)).toBeLessThan(1);
      expect(Math.abs(n({ alpha: 9, profile: 'cambered' }).cl / thin(9) - factor)).toBeLessThan(1e-9);
      const maxMach = Math.max(...states.map((params) => n(params).peakMach));
      const example = { c: 0.8, v: 25, cl: 0.9 };
      const exampleLift = example.cl * 0.5 * FLUIDS.air.density * example.v ** 2 * example.c;
      const exampleGamma = exampleLift / (FLUIDS.air.density * example.v);
      const known = new Map<string, string>([
        // Sabitler (fluids.ts, physics/airfoil.ts)
        [comma(FLUIDS.air.density, 1), 'ρ_hava'],
        [String(AIRFOIL_SPEED), 'V∞'],
        [String(AIRFOIL_CHORD), 'veter [m]; "1 m"'],
        ['2', 'c_l = 2Γ/(Vc) içindeki 2; "İki boyutlu"'],
        ['0,3', 'sıkıştırılamazlık sınırı Mach 0,3'],
        [comma(airfoilThickness('cambered') * 100, 1), 'kalınlık / veter (%)'],
        [comma(maxMach, 2), 'en büyük Mach'],
        // Kapı, gösteri, hazır ayarlar
        [show(defaults, 'gapAbsMs').replace(/ ms$/u, ''), 'kapı: üstteki önce [ms]'],
        [show({ alpha: -4, profile: 'cambered' }, 'gapAbsMs').replace(/ ms$/u, ''), 'kamburlu sıfır taşımada yakın fark [ms]'],
        [show({ alpha: 4, profile: 'symmetric' }, 'liftAbs').replace(/ N\/m$/u, ''), '"Simetrik kanat": model'],
        [show({ alpha: 8, profile: 'inverted' }, 'liftAbs').replace(/ N\/m$/u, ''), '"Sırtüstü kanat": model'],
        // Eşit geçiş kuramı (W27) ve oranlar
        [show(cambered4, 'liftEqualTransit').replace(/ N\/m$/u, ''), 'eşit geçiş kuramı [N/m]'],
        [comma(airfoilEqualTransitCl('cambered'), 3), 'eşit geçiş kuramının katsayısı'],
        [comma(airfoilPathRatio('cambered'), 4), 'yol oranı'],
        [String(Math.round((100 * n(cambered4).liftEqualTransit) / n(cambered4).lift)), 'kuram / model, kamburlu 4° (%)'],
        [comma(nearFar('cambered', 4), 2), 'yakın / uzak, kamburlu 4°'],
        [String(Math.round((factor - 1) * 10) * 10), 'kalınlığın katsayıya payı (%)'],
        // q1: yolu %2 uzun bir kanat (soru metni; maddenin testi bu sayıları sorudan türetir)
        [comma(1.02, 2), 'q1: yol oranı'],
        [comma(1.02 ** 2 - 1, 2), 'q1: kuramın c_l'],
        // "Sıra sende": c_l 0,718 (kamburlu 2°)
        [comma(n({ alpha: 2, profile: 'cambered' }).cl, 3), '"Sıra sende": c_l'],
        // Çözümlü örnek: planör
        [comma(example.c, 1), 'örnek: veter'],
        [String(example.v), 'örnek: hız'],
        [comma(example.cl, 1), 'örnek: c_l'],
        [comma(0.5, 1), 'örnek: ½'],
        [String(0.5 * FLUIDS.air.density * example.v ** 2), 'örnek: dinamik basınç [Pa]'],
        [String(Math.round(exampleLift)), 'örnek: L′ [N/m]'],
        [comma(exampleGamma, 1), 'örnek: Γ [m²/s]'],
        [comma(exampleGamma / example.v, 2), 'örnek: Δx∞ [m]'],
        [String(Math.round((100 * exampleGamma) / example.v / example.c)), 'örnek: Δx∞ / c (%)'],
        // Kaynaklar
        ['1', 'NASA "Incorrect Lift Theory #1"'],
        ['2003', 'Babinsky, H. (2003)'],
        ['2012', 'University of Cambridge (2012)'],
        ['38', 'Physics Education, 38(6)'],
        ['6', 'Physics Education, 38(6)'],
        ['497', 'sayfa 497-503'],
        ['503', 'sayfa 497-503'],
      ]);
      expect(Math.round(exampleLift)).toBe(270);
      expect(comma(exampleGamma / example.v / example.c, 2)).toBe(comma(example.cl / 2, 2));
      // Kaydırıcının değerleri (α −10…10) ve görev sınırları.
      const sliders = new Set(alphas.map((value) => String(Math.abs(value))));
      const used = new Set<string>();
      const unknown: string[] = [];
      for (const { at: where, text } of texts) {
        for (const match of squash(text).matchAll(/\d+(?: \d{3})*(?:,\d+)?/gu)) {
          const token = match[0];
          if (known.has(token)) used.add(token);
          else if (!sliders.has(token)) unknown.push(`${where}: ${token}`);
        }
      }
      expect(unknown).toEqual([]);
      for (const token of ['11,5', '0,4', '258', '259', '17', '0,031', '1,0155', '3', '0,72', '10', '0,718', '11,8', '0,23', '270', '375', '9,0', '0,36', '45']) {
        expect(used.has(token) || sliders.has(token), token).toBe(true);
      }
      expect(used.has('0,72') && used.has('1,0155') && used.has('0,031') && used.has('11,8') && used.has('0,23')).toBe(true);
      // Sayı ile birim arasında dar bölünemez boşluk (U+202F): kapıda (ms), hazır ayarda ve görevin kısa adında (N/m).
      for (const text of [concept.data.predict.options[0]!.feedback, config.presets[0]!.description ?? '', zero.short ?? '']) {
        expect(text).toMatch(/\d\u202f(?:ms|N\/m)(?!\p{L})/u);
        expect(text).not.toMatch(/\d (?:ms|N\/m|m\/s)(?!\p{L})/u);
      }
    });
  });

  describe('Mohr dairesi', () => {
    const concept = conceptOf(MOHR);
    const sim = simOf(concept);
    const config = concept.data.sim!;
    const defaults = sim.normalize(config.defaults);
    const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, defaults);
    const controls = new Set<string>([...config.primary, ...config.secondary]);
    const grid = (id: string) => (controls.has(id) ? gridOf(sim.range(id, defaults)) : [Number(defaults[id])]);
    const loads = grid('sx').flatMap((sx) => grid('sy').flatMap((sy) => grid('txy').map((txy) => ({ sx, sy, txy }))));
    type Solved = Record<'theta' | 'twoTheta' | 'sx' | 'sy' | 'txy' | 'txyAbs' | 'sigmaN' | 'sigmaT' | 'tau' | 'tauAbs' | 'center' | 'radius' | 's1' | 's2', number> & { atMaxShear: boolean; isPoint: boolean };
    const n = (params: SimParams) => sim.solve(params) as unknown as Solved;
    type Challenge = (typeof config.challenges)[number];
    const holds = (params: SimParams, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...params, ...sim.solve(params) });
    const [principal, shear] = config.challenges as [Challenge, Challenge];
    const read = (q: Solved, id: string) => Number(squash(formatById(sim, q as never, id)).replace(/ .*$/u, '').replace('−', '-'));
    const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;
    const sentencesOf = (text: string) => squash(text).split(/(?<=[.!?])\s+/u);
    const choice = (id: string) => {
      const entry = concept.cards.quiz.find((quiz) => quiz.id === id);
      if (entry?.type !== 'choice') throw new Error(`${id} seçmeli olmalı`);
      return entry;
    };
    /** Bütün yükler; açılar yükten yüke kayar ve birlikte 0-180'i kaplar. */
    const sample = loads.flatMap((load, i) => Array.from({ length: 10 }, (_, k) => ({ ...load, theta: Math.min(180, k * 19 + (i % 19)) })));

    it('çekirdek süresi en çok 420 s (deponun okuma süresi işleviyle)', () => {
      expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
    });

    it('kapının doğru cevabı modelin verdiğidir: en büyük kayma, açısı ve değeriyle', () => {
      const turned = Array.from({ length: 91 }, (_, theta) => n({ sx: 100, sy: 0, txy: 0, theta }));
      const most = turned.reduce((a, b) => (b.tauAbs > a.tauAbs + 1e-9 ? b : a));
      expect(near(most.tauAbs, most.radius)).toBe(true);
      const { options } = concept.data.predict;
      expect(options.filter((option) => option.correct).map(({ id, label }) => [id, squash(label)])).toEqual([
        ['kirkbes', `${most.theta}°'de, ${Math.round(most.tauAbs)} MPa`],
      ]);
      expect(options.map(({ id }) => id)).toEqual(['yok', 'dik', 'kirkbes', 'tam']);
    });

    it('ızgara 11³ yük × 181 açı; model her durumda geçerli', () => {
      expect([loads.length, grid('theta').length]).toEqual([1331, 181]);
      expect(sim.validity).toBeUndefined();
      expect([defaults, shown]).toEqual([{ theta: 0, sx: 100, sy: 0, txy: 0 }, { theta: 45, sx: 100, sy: 0, txy: 0 }]);
    });

    it('çekirdeğin her cümlesi, kapının açıklamaları ve görev cümleleri ulaşılabilen her durumda doğrudur', () => {
      type Check = (q: Solved) => boolean;
      const sabit: Check = () => true;
      const at = (q: Solved, theta: number) => n({ sx: q.sx, sy: q.sy, txy: q.txy, theta });
      const onCircle: Check = (q) => near(Math.hypot(q.sigmaN - q.center, q.tau), q.radius) && near(q.center, (q.sx + q.sy) / 2);
      /** Noktanın ekrandaki açısı (τ aşağı artı), saat yönünün tersine artı */
      const screen = (q: Solved) => Math.atan2(-q.tau, q.sigmaN - q.center);
      const twice: Check = (q) => {
        if (q.isPoint) return true;
        const turned = screen(q) - screen(at(q, 0));
        return near(Math.cos(turned - (2 * q.theta * Math.PI) / 180), 1);
      };
      const opposite: Check = (q) => {
        const other = at(q, q.theta + 90);
        return near(other.sigmaN + q.sigmaN, 2 * q.center) && near(other.tau, -q.tau);
      };
      const thetaP = (q: Solved) => (Math.atan2(q.txy, (q.sx - q.sy) / 2) * 90) / Math.PI;
      const ends: Check = (q) => {
        const main = at(q, thetaP(q));
        return near(main.tau, 0) && near(main.sigmaN, q.center + q.radius) && near(main.sigmaT, q.center - q.radius) && near(q.s1, main.sigmaN) && near(q.s2, main.sigmaT);
      };
      const top: Check = (q) => {
        const most = at(q, thetaP(q) + 45);
        return near(Math.abs(most.tau), q.radius) && near(most.sigmaN, q.center) && q.tauAbs <= q.radius + 1e-9;
      };
      const pull: Check = () => near(Math.abs(n(shown).tau), 50) && near(n(defaults).tau, 0) && near(n(defaults).sigmaN, 100);
      const point: Check = (q) => q.isPoint === (q.sx === q.sy && q.txy === 0) && (!q.isPoint || (near(q.tau, 0) && near(q.sigmaN, q.center)));
      const table: ReadonlyArray<[string, Check]> = [
        ['Yük altındaki bir parçanın içinden küçük bir kare seç.', sabit],
        ['Yükü değiştirmeden kareyi döndür: yüzlerindeki gerilmeler değişebilir.', sabit],
        ['Bütün açıları tek bir çizimde görebilir misin?', sabit],
        ['Bir çubuk yalnızca çekiliyor: σx = 100 MPa.', sabit],
        ['En büyük kayma gerilmesi hangi düzlemde ve kaç MPa?', sabit],
        ['0°, çubuğa dik kesittir.', sabit],
        ["0°'de öyle; ama eğik kesitte kuvvetin yüzey boyunca bileşeni vardır: 45°'de 50 MPa.", pull],
        ["0°'de gerilmenin tamamı normaldir.", pull],
        ["Kayma 45°'de en büyüktür: 50 MPa.", pull],
        ["45°'de nokta dairenin tepesindedir: kayma yarıçap kadar, 50 MPa.", (q) => pull(q) && n(shown).tau < 0],
        ['Açı doğru.', sabit],
        ['Kayma ise dairenin çapı değil yarıçapı kadardır: 50 MPa.', pull],
        ['Her açıdaki normal gerilme ve kayma gerilmesi çifti (σx′, τx′y′) tek bir dairenin üstündedir: merkezi ortalama gerilme $C$, yarıçapı $R$.', onCircle],
        ['Eleman θ kadar dönünce nokta dairede aynı yöne 2θ döner; şu an {twoTheta}.', (q) => twice(q) && q.twoTheta === 2 * q.theta],
        ['Birbirine dik iki yüz bu yüzden dairenin karşılıklı iki ucudur.', opposite],
        ['Dairenin yatay ekseni kestiği uçlarda kayma yoktur; oradaki normal gerilmeler asal gerilmelerdir.', ends],
        ['Tepede ve dipte kayma en büyüktür, normal gerilme ise merkezdeki değerdir.', top],
        ['İki normal gerilme eşitse ve kayma yoksa daire bir noktaya iner: her düzlem asaldır, asal açı tanımsızdır.', point],
        ['İşaret kuralımız: sağ yüzde yukarı bakan kayma artıdır; dairede τ ekseninin artı ucu aşağıdadır.', twice],
        ['Bazı kitaplar başka kural seçer; çizim ve dönüş yönü değişir, asal gerilmeler değişmez.', sabit],
        ['R aynı zamanda düzlem içi en büyük kayma gerilmesidir.', top],
        ['Bu iki düzlemde kayma sıfırdır.', ends],
        ['Eleman θ döner, nokta 2θ döner.', twice],
        ['Dairede okuduğun açıyı ikiye böl.', twice],
        ['Asal gerilmeler dairenin yatay eksendeki iki ucudur: σ₁ = C + R, σ₂ = C − R.', ends],
        ['O düzlemlerde kayma yoktur.', ends],
        ["Düzlem içi en büyük kayma R'dir; o düzlemde normal gerilme C'dir, yalnızca C = 0 ise sıfırdır.", top],
        ['Eleman 180° dönünce nokta neden tam bir tur atmış olur?', (q) => near(at(q, 180).sigmaN, q.sx) && near(at(q, 180).tau, q.txy)],
        ['Kendi kelimelerinle yaz.', sabit],
        ['En az 20 MPa kayma uygula.', sabit],
        ["Sonra elemanı döndür ve x′ yüzündeki kaymayı en çok 2 MPa'ya indir.", sabit],
        ['τxy ≥ 20 MPa, τx′y′ ≈ 0', sabit],
        ['Noktayı yatay eksene getir.', ends],
        ['Tablodaki θp doğrudan bu açıyı verir.', ends],
        [
          'Nokta yatay eksenin yanında: x′ yüzünde kayma neredeyse yok, normal gerilme de asal gerilmelerden birine neredeyse eşit.',
          (q) => !holds(q as never, principal) || (q.tauAbs < 2.5 && Math.min(Math.abs(q.sigmaN - q.s1), Math.abs(q.sigmaN - q.s2)) < 0.2),
        ],
        ['σx en az 40 MPa, kayma en az 20 MPa iken x′ yüzünü kaymanın en büyük olduğu düzleme getir.', sabit],
        ['τx′y′ = ±R', sabit],
        ['Noktayı dairenin tepesine ya da dibine getir: asal düzlemden 45° daha döndür.', top],
        ['Kayma yarıçap kadar.', (q) => !holds(q as never, shear) || q.radius - q.tauAbs < 0.2],
        [
          'Normal gerilme ise tabloda ortalama gerilmenin yanı başında: onu merkez belirler.',
          (q) => !holds(q as never, shear) || (Math.abs(read(q, 'sigmaN') - read(q, 'center')) <= 2 && top(q)),
        ],
      ];
      const { predict } = concept.data;
      const core = [
        ...sentencesOf(concept.data.hook),
        ...sentencesOf(predict.prompt),
        ...predict.options.flatMap((option) => sentencesOf(option.feedback)),
        ...concept.body.trim().split(/\n\s*\n/u).flatMap((paragraph) => sentencesOf(paragraph.replace(/<Canli id="(\w+)" \/>/gu, '{$1}'))),
        ...concept.data.formulas.filter((formula) => !formula.depth).flatMap((formula) => sentencesOf(formula.note ?? '')),
        ...concept.cards.sticky.flatMap((entry) => sentencesOf(entry.text)),
        ...sentencesOf(concept.cards.selfExplainPrompt),
        ...config.challenges.flatMap((challenge) => [challenge.goal, challenge.short ?? '', challenge.hint, challenge.success].flatMap(sentencesOf)),
      ];
      const checks = new Map(table.map(([sentence, check]) => [squash(sentence), check]));
      expect(core.filter((sentence) => !checks.has(sentence))).toEqual([]);
      expect([...checks.keys()].filter((sentence) => !core.includes(sentence))).toEqual([]);
      const active = [...checks].filter(([, check]) => check !== sabit);
      const wrong: string[] = [];
      for (const params of sample) {
        const q = n(params);
        for (const [sentence, check] of active) if (!check(q)) wrong.push(`${JSON.stringify(params)}: ${sentence}`);
      }
      expect(wrong.slice(0, 5)).toEqual([]);
      // Kilitli kapının altında cevap yok: ne 45° ile kayma, ne çekilen çubuğun değeri, ne de kaymanın canlı değeri.
      const locked = [bodyProse(concept.body), ...concept.cards.sticky.map((entry) => entry.text), ...concept.data.formulas.map((formula) => formula.note ?? '')];
      for (const text of locked) expect(squash(text)).not.toMatch(/45|50 MPa|yalnızca çek|yarısı/u);
      expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['twoTheta']);
      // Derinleş kapısının özetinde ilk yanılgı görünür: kapının çeldiricisi orada durmaz, kartı da cevabı yazmaz.
      const gate = new Set(predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : [])));
      expect([...gate]).toEqual(['no-applied-shear']);
      expect(gate.has(concept.data.misconceptions[0]!.id)).toBe(false);
      const card = loadMisconceptions().find((entry) => entry.file.includes('no-applied-shear'))!;
      for (const { text } of stringsIn(card.data)) expect(text).not.toMatch(/45|\d MPa/u);
    });

    it('görevler: her yükte ulaşılabilir, tablonun yazdığıyla aynı koşul; açılış, gösteri sonu ve hazır ayarlar tamamlamaz', () => {
      const failures: string[] = [];
      for (const load of loads) {
        let [first, second] = [0, 0];
        for (const theta of grid('theta')) {
          const params = { ...load, theta };
          const q = n(params);
          // Tablo tam sayı yazar: "en çok 2 MPa" ve "σx′ ile C en çok 2 ayrı" ham koşulla aynı sonucu verir.
          const done = [holds(params, principal), holds(params, shear)];
          const byTable = [Math.abs(load.txy) >= 20 && Math.abs(read(q, 'tau')) <= 2, load.sx >= 40 && Math.abs(load.txy) >= 20 && Math.abs(read(q, 'sigmaN') - q.center) <= 2];
          if (done[0] !== byTable[0] || done[1] !== byTable[1]) failures.push(`tablo ${JSON.stringify(params)}`);
          if (done[0]) first++;
          if (done[1]) second++;
        }
        if (first > 0 !== Math.abs(load.txy) >= 20) failures.push(`görev 1 ${JSON.stringify(load)}: ${first}`);
        if (second > 0 !== (load.sx >= 40 && Math.abs(load.txy) >= 20)) failures.push(`görev 2 ${JSON.stringify(load)}: ${second}`);
      }
      expect(failures.slice(0, 5)).toEqual([]);
      // Hazır ayarlar bütün parametreleri verir: tek birer durumları vardır ve hiçbiri görev tamamlamaz.
      const starts = [defaults, shown, ...config.presets.flatMap((preset) => presetStates(sim, defaults, preset))];
      expect(starts).toHaveLength(2 + config.presets.length);
      for (const params of starts) for (const challenge of config.challenges) expect(holds(params, challenge), `${JSON.stringify(params)} ${challenge.id}`).toBe(false);
      // Gösteri sonundan tek kontrolle hiçbir görev bitmez.
      for (const id of controls) for (const value of grid(id)) for (const challenge of config.challenges) expect(holds(sim.normalize({ [id]: value }, shown), challenge)).toBe(false);
      // Çekme ve kayma ayarından θ ile: görev 1 θp = 18,4° ve 108,4° çevresinde, görev 2 63,4° ve 153,4° çevresinde.
      const mil = { sx: 80, sy: 0, txy: 30 };
      const along = (challenge: Challenge) => grid('theta').filter((theta) => holds({ ...mil, theta }, challenge));
      expect(along(principal)).toEqual([18, 19, 108, 109]);
      expect(along(shear)).toEqual([63, 64, 153, 154]);
    });

    it('quiz, çözümlü örnek, kartlar ve Derinleş sayıları modelden; doğru seçenek uzunluğuyla ayrılmaz', () => {
      // q1: dairede 70°, elemanda yarısı, aynı yön.
      expect(squash(choice('q1').options.find(({ id }) => id === choice('q1').correct)!.label)).toBe(`Saat yönünün tersine ${70 / 2}° döndürürüm`);
      // q2: σ₁ = 80, σ₂ = 20.
      const q2 = n({ sx: 80, sy: 20, txy: 0, theta: 45 });
      expect(squash(choice('q2').prompt)).toContain('σ₁ = 80 MPa ve σ₂ = 20 MPa');
      expect(squash(choice('q2').options.find(({ id }) => id === choice('q2').correct)!.label)).toBe(`Normal ${read(q2, 'sigmaN')} MPa, kayma ${read(q2, 'tauAbs')} MPa`);
      expect(squash(choice('q2').explanation)).toContain(`ortalaması, ${q2.center} MPa; yarıçap farkın yarısı, ${q2.radius} MPa. ${2 * q2.radius} MPa ise dairenin çapıdır`);
      // q3: x'te 60 çekme, y'de 60 basma, 45°.
      const q3 = n({ sx: 60, sy: -60, txy: 0, theta: 45 });
      expect([read(q3, 'sigmaN'), read(q3, 'tauAbs')]).toEqual([0, 60]);
      expect(squash(choice('q3').options.find(({ id }) => id === choice('q3').correct)!.label)).toBe('60 MPa kayma, normal gerilme yok');
      for (const id of ['q1', 'q2', 'q3']) {
        const { options, correct } = choice(id);
        const length = options.find((option) => option.id === correct)!.label.length;
        expect(length, id).toBeLessThanOrEqual(1.25 * Math.max(...options.filter((option) => option.id !== correct).map((option) => option.label.length)));
      }
      // Çözümlü örnek: 120, 0, 80.
      const mil = n({ sx: 120, sy: 0, txy: 80, theta: 0 });
      const steps = squash(concept.data.worked.steps.map((step) => step.text).join(' '));
      expect(squash(concept.data.worked.intro)).toContain('σx = 120 MPa, σy = 0 MPa, τxy = 80 MPa');
      expect(steps).toContain(`Ortalama gerilme ${mil.center} MPa.`);
      expect(steps).toContain(`en büyük kayma da budur: ${mil.radius} MPa.`);
      expect(steps).toContain(`σ₁ = 60 + 100 = ${mil.s1} MPa, σ₂ = 60 − 100 = −${-mil.s2} MPa.`);
      const thetaP = Number(sim.solve({ sx: 120, sy: 0, txy: 80 }).thetaP);
      expect(steps).toContain(`2θp = ${(2 * thetaP).toFixed(1).replace('.', ',')}°; eleman saat yönünün tersine bunun yarısı, ${thetaP.toFixed(1).replace('.', ',')}°`);
      const faded = n(concept.data.worked.faded.given);
      expect([faded.radius, faded.s1]).toEqual([50, 80]);
      expect(squash(concept.data.worked.faded.prompt)).toContain('σx = 60 MPa, σy = 0 MPa, τxy = 40 MPa');
      // Mutlak en büyük kayma: üçüncü asal gerilme sıfırken 60 MPa'lık eşit çekmede 60/2.
      const equal = n({ sx: 60, sy: 60, txy: 0, theta: 0 });
      expect(equal.radius).toBe(0);
      expect(squash(concept.data.breaks[0]!.why)).toContain(`60 MPa'lık eşit çekmede daire bir nokta olsa da ${(equal.s1 - 0) / 2} MPa eder`);
      // Hazır ayarların sözleri.
      const says = (id: string) => squash(config.presets.find((preset) => preset.id === id)!.description!);
      const values = (id: string) => sim.solve(config.presets.find((preset) => preset.id === id)!.values);
      expect(says('saf-kayma')).toContain('merkezi sıfırda, asal düzlemler 45° ötede');
      expect([values('saf-kayma').center, values('saf-kayma').thetaP]).toEqual([0, 45]);
      expect(says('mil')).toContain("merkez 40 MPa'da, yarıçap 50 MPa");
      expect([values('mil').center, values('mil').radius]).toEqual([40, 50]);
      expect(says('esit')).toContain('daire bir noktaya iner');
      expect(values('esit').isPoint).toBe(true);
    });
  });

  describe('Serbest cisim diyagramı', () => {
    const sentencesOf = (text: string) => squash(text).split(/(?<=[.!?])\s+/u);
    const concept = conceptOf(SERBEST);
    const config = concept.data.sim!;
    const sim = simOf(concept);
    const defaults = sim.normalize(config.defaults);
    const places = Array.from({ length: 15 }, (_, i) => Math.round((0.4 + i * 0.1) * 10) / 10);
    const picks = SITES.reduce<Array<Record<string, string>>>(
      (list, site) => list.flatMap((entry) => ['none', ...site.options.map((option) => option.value)].map((value) => ({ ...entry, [site.id]: value }))),
      [{}],
    );
    const states = picks.flatMap((entry) => places.flatMap((d) => [false, true].map((release) => sim.normalize({ ...entry, pull: 6, d, release }))));
    const met = (id: string, params: SimParams): boolean =>
      evaluateConditions(config.challenges.find((entry) => entry.id === id)!.conditions, sim.solve(params));
    const solved = (d: number) => solveArm(d);

    it('görevler: açılışta ve gösterinin sonunda açık; yalnızca doğru diyagramla, ikincisi yalnızca 1,4 m ve ötesinde tamamlanır', () => {
      const demoEnd = sim.normalize({ [config.demo!.param]: config.demo!.to }, defaults);
      expect(sim.solve(demoEnd)).toMatchObject({ cuts: 3, balanced: false });
      for (const params of [defaults, demoEnd]) for (const id of ['kur', 'gergin']) expect(met(id, params)).toBe(false);
      const second = new Set<number>();
      for (const params of states) {
        const right = SITES.every((site) => params[site.id] === COMPLETE[site.id]) && params.release === true;
        expect(met('kur', params)).toBe(right);
        // Tabloda yazan (yuvarlanmış) değer de aynı kararı verir.
        const shown = Number(freebodyRows(parseFreebody(params))[0]!.value?.replace(/\D/gu, '') ?? 0);
        expect(met('gergin', params)).toBe(right && shown > ARM.weight + ARM.load);
        if (met('gergin', params)) second.add(Number(params.d));
      }
      expect([...second]).toEqual([1.4, 1.5, 1.6, 1.7, 1.8]);
      expect(ARM.weight + ARM.load).toBe(360);
    });

    it('hazır ayar hiçbir durumdan görev tamamlamaz ve doğru diyagrama en az üç değişiklik uzaktır; tek oku eksik diyagram sunulmaz', () => {
      expect(config.presets.map((entry) => entry.id)).toEqual(['halatsiz']);
      const [preset] = config.presets;
      for (const start of states) {
        const params = sim.normalize(preset!.values, start);
        expect(met('kur', params) || met('gergin', params)).toBe(false);
        expect(SITES.filter((site) => params[site.id] !== COMPLETE[site.id]).length).toBeGreaterThanOrEqual(3);
        expect(faultOf(parseFreebody(params))).toBe('ropeNone');
      }
    });

    it('çekirdeğin her cümlesi modelin bütün durumlarında doğrudur; kapının cevabı kilitli metinde yoktur', () => {
      type Check = () => boolean;
      const sabit: Check = () => true;
      const every = (test: (d: number) => boolean): Check => () => places.every(test);
      const release = (patch: Record<string, string | number>) => parseFreebody(sim.normalize({ ...COMPLETE, ...patch, release: true }));
      const layout = layoutOf(332, 342);
      const still = bodyOf(layout, parseFreebody(sim.normalize({ ...COMPLETE })));
      /** Kolun iki ucunun bırakışta aldığı yol (px, sağ ve aşağı artı) */
      const moves = (patch: Record<string, string>) => {
        const body = bodyOf(layout, release(patch));
        return { ax: body.a.x - still.a.x, ay: body.a.y - still.a.y, by: body.b.y - still.b.y };
      };
      const title = (patch: Record<string, string>) => verdictOf(release(patch), true).title;
      const slanted: Check = () => ARM.rise > 0 && ARM.length > 0;
      /** Halat kolu yukarı ve duvara çeker; mafsalın iki bileşeni de artıdır (yukarı ve duvardan uzağa). */
      const pushesAway = every((d) => solved(d).ax > 0 && solved(d).ay > 0);
      const slides: Check = () => slanted() && moves({ pin: 'up' }).ax < 0;
      const cutsThree: Check = () => sim.solve(sim.normalize({ pull: 3 })).cuts === 3 && SITES.filter((site) => site.id !== 'other').length === 3;
      const pinTwo: Check = () => COMPLETE.pin === 'two' && title({ pin: 'moment' }).includes('moment uygulayamaz') && slides();
      const alongOnly: Check = () => ['vertical', 'axial', 'push'].every((rope) => /çekemez|itemez/u.test(title({ rope }))) && COMPLETE.rope === 'along';
      const remote: Check = () => COMPLETE.other === 'arm' && faultOf(release({ other: 'none' })) === 'armNone';
      const partner: Check = () => ['up', 'both'].every((hang) => title({ hang }).includes('kola etkimez'));
      const momentIsRope = every((d) => Math.abs(ARM.weight * 1 + ARM.load * d - 0.6 * solved(d).tension * 2) < 1e-9);
      const missingFalls: Check = () => moves({ rope: 'none' }).by > 0 && moves({ pin: 'none' }).ay > 0 && slides();
      const forgottenStands: Check = () =>
        ([{ other: 'none' }, { hang: 'none' }] as Array<Record<string, string>>).every((patch) => Object.values(moves(patch)).every((move) => move === 0) && title(patch) === 'Kol duruyor, ama sonuç yanlış.');
      const three: Check = () => bodyOf(layout, release({})).marks.filter((mark) => ['ax', 'ay', 't'].includes(mark.id)).length === 3;
      const five: Check = () => bodyOf(layout, release({})).marks.length === 5 && three();
      const grows: Check = () => solved(1.8).tension > solved(0.4).tension && momentIsRope();
      const strained = every((d) => solved(d).tension <= 360 || (solved(d).tension > ARM.weight + ARM.load && 0.6 * solved(d).tension < 360));

      const table: Array<[string, Check]> = [
        ['Bir kafenin tabelası yatay bir koldan sarkıyor; kolun boştaki ucunu eğik bir halat tutuyor.', slanted],
        ['Kolu yerinde tutan mafsal ona tam olarak ne yapıyor?', sabit],
        ['Kolu duvardaki mafsalından söktün; halat ve tabela yerinde kaldı.', sabit],
        ['Halat kolun boştaki ucundan duvarın yukarısına çıkıyor.', slanted],
        ['Kol kıpırdamasın diye söktüğün ucu elinle tutuyorsun.', sabit],
        ['Kola ne uygularsın?', sabit],
        ['Yetmez: halat eğik olduğu için kolu duvara doğru da çeker, kol elinden kayar.', slides],
        ['Onu duvardan uzağa da itmen gerekir.', pushesAway],
        ['Halat kolu yukarı ve duvara doğru çeker.', slanted],
        ['Elin eksik kalan yukarı kuvveti ve duvardan uzağa bir itmeyi verir.', pushesAway],
        ['Mafsal da tam olarak bunu yapar.', pushesAway],
        ['Kolu duvara doğru zaten halat çekiyor.', slides],
        ['Sen de çekersen onu karşılayan kalmaz; elin duvardan uzağa itmeli.', pushesAway],
        // "Ne oluyor?"
        ['Serbest cisim diyagramı, çevresinden ayrılmış tek bir cismi ve ona dışarıdan etkiyen kuvvetleri gösterir.', sabit],
        ['Önce ayırma sınırını çiz: kolun çevresinden geçen kapalı çizgi mafsalı, halatı ve tabelanın askısını keser.', cutsThree],
        ['Çizimdeki sınırın şu an kestiği bağ sayısı .', cutsThree],
        ['Kestiğin her bağın yerine bir kuvvet bırak; bağı artık çizme.', sabit],
        ['Bağın türü hangi kuvvetin gelebileceğini söyler; büyüklüğünü ve bağın belirlemediği yönü denge söyler.', () => pinTwo() && solved(0.4).ay / solved(0.4).ax !== solved(1.8).ay / solved(1.8).ax],
        ['Halat yalnızca kendi boyunca çeker.', alongOnly],
        ['Sabit mafsal ucun hiçbir yöne kaymasına izin vermez, bu yüzden iki bileşen bırakır; dönmeye karşı koymaz, moment bırakmaz.', pinTwo],
        ['Ağırlık için bir bağ kesmen gerekmez: kola uzaktan etkir.', remote],
        ['Her okta "kim, kime uyguluyor?" diye sor.', partner],
        ['Kolun duvara uyguladığı kuvvet duvarın diyagramındadır, kolunkinde değil.', partner],
        ['Şu an iki yükün mafsala göre momenti ; mafsal dönmeye karşı koymadığı için bu momenti yalnızca halat karşılar.', momentIsRope],
        ['Gerekli bir tepkiyi unutursan denge kurulamaz.', missingFalls],
        ['Bir yükü unutursan kurulur, ama başka bir cismin dengesidir.', forgottenStands],
        ['Toplamlara yalnızca diyagramdaki kuvvetler girer; A mafsaldır.', sabit],
        ['Tek cisim için üç denklemle en çok üç bilinmeyen çözülür.', three],
        // "Akılda kalsın"
        ['Cismi kes, kestiğin her yerde bir kuvvet bırak.', cutsThree],
        ['Diyagramda bağlar değil, yalnızca cisme etkiyen kuvvetler durur.', partner],
        ['Cismin çevresine uyguladığı kuvvet ve sınırın içinde kalan kuvvetler diyagrama girmez.', partner],
        ['Bağın türü hangi kuvvetin gelebileceğini söyler, gerisini denge verir: düzlemde tek cisim için üç denklemle en çok üç bilinmeyen çözülür.', three],
        ['Diyagrama koyacağın bir oku hangi soruyla sınarsın?', partner],
        ['Kendi kelimelerinle yaz.', sabit],
        // Görevler
        ['Kolun diyagramını kur ve kolu bırak: yerinde dursun, sonuç doğru olsun.', sabit],
        ['Diyagramı kur, bırak', sabit],
        ['Her kesimde sor: bu bağ kola hangi yönde kuvvet uygulayabilir?', sabit],
        ['Kesmeden etkiyen kuvveti de unutma.', remote],
        ['Diyagramda beş ok var.', five],
        ['İki yükü biliyordun; üç bilinmeyeni üç denge denklemi verdi.', five],
        ['Diyagram kuruluyken halatın çekmesini iki ağırlığın toplamından (360 N) büyük yap.', sabit],
        ['T > 360 N', sabit],
        ['Tabelayı kaydır: mafsala göre momenti hangi yönde büyür?', grows],
        ['Halat, taşınan bütün ağırlıktan çok geriliyor.', strained],
        ['Eğik çektiği için yükü çekmesinin yalnızca düşey bileşeni taşır.', strained],
      ];
      const { predict } = concept.data;
      const core = [
        ...sentencesOf(concept.data.hook),
        ...sentencesOf(predict.prompt),
        ...predict.options.flatMap((option) => sentencesOf(option.feedback)),
        ...sentencesOf(bodyProse(concept.body)),
        ...concept.data.formulas.filter((formula) => !formula.depth).flatMap((formula) => sentencesOf(formula.note ?? '')),
        ...concept.cards.sticky.flatMap((entry) => sentencesOf(entry.text)),
        ...sentencesOf(concept.cards.selfExplainPrompt),
        ...config.challenges.flatMap((task) => [task.goal, task.short ?? '', task.hint ?? '', task.success].flatMap(sentencesOf)),
      ].map(squash);
      const checks = new Map(table.map(([sentence, check]) => [squash(sentence), check]));
      expect(core.filter((sentence) => !checks.has(sentence))).toEqual([]);
      expect([...checks.keys()].filter((sentence) => !core.includes(sentence))).toEqual([]);
      expect([...checks].filter(([, check]) => !check()).map(([sentence]) => sentence)).toEqual([]);
      expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['cuts', 'moment']);
      // Kilitli kapının altındaki gövde ve "Akılda kalsın" mafsalın itme yönünü söylemez.
      const locked = [squash(bodyProse(concept.body)), ...concept.cards.sticky.map((entry) => entry.text)];
      for (const text of locked) expect(text).not.toMatch(/yukarı|duvardan uzağa|duvara doğru|iter(?!\p{L})/iu);
      // Kapının yanılgısı listede ilk sırada (açık başlıkta) durmaz: başlığı cevabı ele verir.
      expect(concept.data.misconceptions[0]).not.toBe(predict.options.find((option) => option.misconception)!.misconception);
      expect(concept.data.misconceptions).toHaveLength(3);
      const page = [...stringsIn(concept.data), ...stringsIn(concept.cards), ...concept.misconceptions.flatMap((entry) => stringsIn(entry.data))].map((entry) => entry.text).join(' ');
      // Çekirdek 7 dakikayı aşmaz.
      expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
      expect(page).not.toMatch(/beş kuvvet tutuyor|çiftin|atalet kuvveti|merkezkaç/iu);
    });

    it('quiz: doğru seçenek en uzun değildir; sayılar ve yönler dengeden çıkar', () => {
      const [ladder, crate, boxes] = concept.cards.quiz as Array<{ options: Array<{ id: string; label: string }>; correct: string; prompt: string; explanation: string }>;
      for (const item of [ladder!, crate!, boxes!]) {
        const right = item.options.find((option) => option.id === item.correct)!;
        expect(Math.max(...item.options.filter((option) => option !== right).map((option) => option.label.length))).toBeGreaterThanOrEqual(right.label.length);
      }
      const [weight, pull] = [...crate!.prompt.matchAll(/(\d+)\u202f?\s?N/gu)].map((match) => Number(match[1])) as [number, number];
      const values = crate!.options.map((option) => Number(option.label.replace(/\D/gu, '')));
      expect(values).toEqual([weight - pull, weight, weight + pull]);
      expect(squash(crate!.explanation)).toContain(`Zemin ${weight - pull} N ile iter`);
      expect(ladder!.options.find((option) => option.id === ladder!.correct)!.label).toBe('Yatay, duvardan odaya doğru');
      expect(boxes!.options.find((option) => option.id === boxes!.correct)!.label).toBe('Hiçbiri çizilmez, sınır onları kesmez');
    });

    it('sayfadaki her sayının kaynağı vardır; çözümlü örnek, "Sıra sende" ve uygulamalar elle hesapla aynıdır', () => {
      const { worked } = concept.data;
      // Kiriş: 6 m, A'dan 2 m uzakta 900 N
      const b = (900 * 2) / 6;
      expect([b, 900 - b]).toEqual([300, 600]);
      const steps = squash(worked!.steps.map((step) => step.text).join(' '));
      expect(steps).toContain(`= ${b} N, yukarı`);
      expect(steps).toContain(`900 N − ${b} N = ${900 - b} N`);
      const faded = sim.solve(sim.normalize({ ...defaults, ...worked!.faded!.given }));
      expect([faded.tension, faded.ax].map((value) => Math.round(Number(value)))).toEqual([400, 320]);
      expect(squash(worked!.faded!.prompt)).toContain('tabela mafsaldan 1,5 m uzağa');
      // İki yanda 5° açı: 2 T sin 5° = yük
      const rope = 1 / (2 * Math.sin((5 * Math.PI) / 180));
      const known = new Map([
        ['0', 'q2: toplam [N]'],
        ['5', 'ipin açısı (°)'],
        [comma(rope, 1), 'ip: çekme / yük'],
        ['2', 'kolun boyu ve kirişte yükün yeri [m]'],
        ['120', 'kolun ağırlığı [N]'],
        ['240', 'tabelanın ağırlığı [N]'],
        ['360', 'iki ağırlığın toplamı [N]'],
        ['0,6', 'sin θ'],
        ['0,8', 'cos θ'],
        ['3', 'üçüncü kesim'],
        ['6', 'kiriş [m]'],
        ['900', 'kirişin yükü [N]'],
        ['300', 'B [N]'],
        ['600', 'A düşey [N]'],
        ['1,5', '"Sıra sende": d [m]'],
        ['200', 'q2: ağırlık [N]'],
        ['50', 'q2: ip [N]'],
        ['150', 'q2: zemin [N]'],
        ['250', 'q2: toplanmış [N]'],
      ]);
      expect([ARM.weight, ARM.load, ARM.length, ARM.rise / Math.hypot(ARM.rise, ARM.length)]).toEqual([120, 240, 2, 0.6]);
      expect(comma(rope, 1)).toBe('5,7');
      const texts = [
        ...stringsIn(concept.data).filter((entry) => PROSE_KEY.test(entry.at)),
        ...stringsIn(concept.cards).filter((entry) => !CARD_KEY.test(entry.at)),
        ...concept.misconceptions.flatMap((entry) => stringsIn(entry.data)),
        { at: 'gövde', text: bodyProse(concept.body) },
      ];
      const unknown = texts.flatMap(({ at, text }) => [...squash(text).matchAll(/\d+(?:,\d+)?/gu)].filter((match) => !known.has(match[0])).map((match) => `${at}: ${match[0]}`));
      expect(unknown).toEqual([]);
    });
  });

  describe('Euler burkulması', () => {
    const concept = conceptOf(EULER);
    const sim = simOf(concept);
    const config = concept.data.sim!;
    const defaults = sim.normalize(config.defaults);
    const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, defaults);
    const controls = new Set<string>([...config.primary, ...config.secondary]);
    const valuesOf = (id: string): Array<string | number> => {
      const param = sim.params.find((entry) => entry.id === id)!;
      if (!controls.has(id)) return [defaults[id] as string | number];
      return param.kind === 'choice' ? param.options.map((option) => option.value) : gridOf(sim.range(id, defaults));
    };
    const columns = valuesOf('length').flatMap((length) =>
      valuesOf('ends').flatMap((ends) => valuesOf('section').flatMap((section) => valuesOf('material').map((material) => ({ length, ends, section, material })))),
    ) as SimParams[];
    const states = columns.flatMap((column) => valuesOf('load').map((load) => ({ ...column, load }) as SimParams));
    type Solved = Record<'load' | 'length' | 'effective' | 'slenderness' | 'limit' | 'critical' | 'ratio' | 'criticalStress' | 'crush' | 'growth' | 'yield' | 'modulus', number> &
      Record<'stocky' | 'buckled' | 'crushed' | 'stands', boolean>;
    const n = (params: SimParams) => sim.solve(params) as unknown as Solved;
    type Challenge = (typeof config.challenges)[number];
    const holds = (params: SimParams, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...params, ...sim.solve(params) });
    const [carry, long] = config.challenges as [Challenge, Challenge];
    const near = (a: number, b: number, slack = 1e-9) => Math.abs(a - b) <= slack * Math.max(1, Math.abs(b));
    const sentencesOf = (text: string) => squash(text).split(/(?<=[.!?])\s+/u);
    const choice = (id: string) => {
      const entry = concept.cards.quiz.find((quiz) => quiz.id === id);
      if (entry?.type !== 'choice') throw new Error(`${id} seçmeli olmalı`);
      return entry;
    };
    /** Ürünün fiziğinden bağımsız ikinci yol: kesit ve malzeme burada elle yazılır. */
    const K: Record<string, number> = { pinned: 1, cantilever: 2, fixedPinned: 0.7, fixed: 0.5 };
    const euler = (p: SimParams, change: { length?: number; ends?: string } = {}) => {
      const inertia = p.section === 'round' ? (Math.PI * 20 ** 4) / 64 : (40 * 8 ** 3) / 12;
      const e = p.material === 'aluminium' ? 70_000 : 200_000;
      return (Math.PI ** 2 * e * inertia) / (K[change.ends ?? String(p.ends)]! * (change.length ?? Number(p.length)) * 1000) ** 2 / 1000;
    };

    it('çekirdek süresi en çok 420 s; kapının cevabı modelden: dayanım iki kat olunca kritik yük aynı', () => {
      expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
      const before = n({ ...defaults, material: 'steel' });
      const after = n(defaults);
      expect([before.yield, after.yield]).toEqual([250, 500]);
      expect(after.critical).toBe(before.critical);
      expect(after.critical).toBeCloseTo(15.5, 2);
      const { options } = concept.data.predict;
      expect(options.filter((option) => option.correct).map(({ id, label }) => [id, label])).toEqual([['ayni', 'Aynı kalır']]);
      expect(options.map(({ label }) => label)).toEqual(['İki katına çıkar', 'Artar, ama iki katından az', 'Aynı kalır', 'Dört katına çıkar']);
      for (const option of options) expect(squash(option.feedback), option.id).toMatch(/yine 15,5 kN/u);
    });

    it('çekirdeğin her cümlesi, kapının açıklamaları ve görev cümleleri ulaşılabilen her durumda doğrudur', () => {
      type Check = (q: Solved, p: SimParams) => boolean;
      const sabit: Check = () => true;
      const formula: Check = (q, p) => (q.stocky ? Number.isNaN(q.critical) : near(q.critical, euler(p)));
      const square: Check = (q, p) => formula(q, p) && near(euler(p, { length: 2 * q.length }), euler(p) / 4);
      const elastic: Check = (q) => q.stocky || q.criticalStress <= q.yield;
      const kl: Check = (q, p) => near(q.effective, K[String(p.ends)]! * q.length);
      const ends: Check = (_q, p) => near(euler(p, { ends: 'cantilever' }), euler(p, { ends: 'pinned' }) / 4) && near(euler(p, { ends: 'fixed' }), 4 * euler(p, { ends: 'pinned' }));
      const weak: Check = (q, p) => p.section !== 'flat' || q.stocky || q.critical < (euler(p) * (8 * 40 ** 3)) / (40 * 8 ** 3);
      const stocky: Check = (q) => q.stocky === q.slenderness < q.limit && (!q.stocky || Number.isNaN(q.critical));
      const grows: Check = (q) => q.stocky || (q.buckled ? Number.isNaN(q.growth) : near(q.growth, 1 / (1 - q.load / q.critical)));
      const strength: Check = (_q, p) => p.material === 'aluminium' || near(euler({ ...p, material: 'steel' }), euler({ ...p, material: 'strong' }));
      const early: Check = () => n(defaults).crush > 5 * n(defaults).critical && n({ ...defaults, material: 'steel' }).crush > 5 * n(defaults).critical;
      const table: ReadonlyArray<[string, Check]> = [
        ['Plastik bir cetveli masaya dik koy, tepesinden bastır.', sabit],
        ['Kırılmadan yana kaçar ve yay gibi eğilir.', sabit],
        ['Bir kolonun da böyle bir yükü vardır; o yükü ne belirler?', sabit],
        ["Narin bir çelik kolon 15,5 kN'da burkuldu.", sabit],
        ['Yerine aynı ölçülerde, akma dayanımı iki kat yüksek (500 MPa) çelikten bir kolon kondu.', sabit],
        ['Burkulduğu yük ne olur?', sabit],
        ['Dayanım, çeliğin ne zaman akacağını söyler.', sabit],
        ["Bu kolon akmadan çok önce yana kaçar: yine 15,5 kN'da.", early],
        ['Hiç artmaz.', strength],
        ['Kolonu düz tutan rijitliktir ve E iki çelikte aynıdır: yine 15,5 kN.', strength],
        ['E, ölçüler ve uçlar aynı: kritik yük yine 15,5 kN.', strength],
        ["Yeni kolon 14 kN'da belirgin biçimde eğildi.", () => n(shown).load === 14 && n(shown).growth > 10 && !n(shown).buckled],
        ['Boyu yarıya indirseydin dört katına çıkardı.', () => !n({ ...defaults, length: 0.5 }).stocky && near(n({ ...defaults, length: 0.5 }).critical, 4 * n(defaults).critical)],
        ['Dayanım ise kritik yükü değiştirmez: yine 15,5 kN.', strength],
        ['Basılan narin kolon, yük kritik değere ulaşınca düz duramaz ve yana kaçar: buna burkulma denir.', (q) => q.stocky || q.buckled === q.load / q.critical >= 0.995],
        ['Bu bir kararlılık kaybıdır; ortalama gerilme o anda akma dayanımının altındadır.', elastic],
        ["Kritik yük, etkin boy KL'nin karesiyle ters orantılıdır.", square],
        ['KL, yarım dalga gibi eğilen parçanın boyudur; şu an {effective}.', kl],
        ['Mafsallı uç dönebilir, ankastre uç dönemez.', sabit],
        ['Bu yüzden etkin boy iki ucu mafsallı kolonda boyun kendisi, bir ucu serbest kolonda iki katı, iki ucu ankastre kolonda yarısıdır.', kl],
        ['Kolon, atalet momentinin en küçük olduğu eksen etrafında eğilir.', weak],
        ['Bir cetveli yassı yönünde bükmek de bu yüzden kolaydır.', sabit],
        ['Kolon kısa ve kalınsa, yani narinlik oranı sınırın altındaysa, önce akma gelir.', stocky],
        ['Bu bodur kolonda Euler formülü kullanılmaz.', stocky],
        ['Modelimizde kolon baştan çok az eğridir.', sabit],
        ['Yük (şu an {load}) kritik değere yaklaştıkça bu eğrilik büyür; burkulduktan sonrasını model hesaplamaz.', grows],
        ['E elastisite modülü, I kesitin en küçük atalet momenti, KL etkin boydur.', formula],
        ['Kritik yük boyun karesiyle düşer: boy iki katına çıkınca dörtte bire iner.', square],
        ['İki ucu mafsallı kolona göre: ucu serbest kolon yükün dörtte birini, iki ucu ankastre kolon dört katını taşır.', ends],
        ['Narin kolonu düz tutan rijitliktir: E ve en küçük I.', formula],
        ['Bodur kolonda ise önce akma gelir.', stocky],
        ['Bir kolonu ortasından yana bağlamak kritik yükünü neden artırır?', square],
        ['Kendi kelimelerinle yaz.', sabit],
        ['Kolona en az 30 kN yükle, ama ayakta kalsın.', sabit],
        ['P ≥ 30 kN, ayakta', sabit],
        ['Önce kritik yükü yükselt: etkin boyu kısaltan iki yol var, boy ve uç bağlantıları.', kl],
        // Bütün ızgarada: 30 kN'u taşıyan her kolonun etkin boyu açılıştaki 1 m'den kısadır.
        ['Etkin boy kısaldı, kolon bu yükte ayakta kalıyor.', (q, p) => !holds(p, carry) || (q.effective < n(defaults).effective && !q.buckled && !q.crushed)],
        ['Boyu 2,0 m yap.', sabit],
        ['Kolon yine en az 14 kN taşısın.', sabit],
        ['L = 2,0 m, P ≥ 14 kN', sabit],
        ['Boy iki katına çıkınca kritik yük dörtte bire iner.', square],
        ['Dört katını geri veren uç bağlantısını ara.', ends],
        ['Etkin boy yine 1,00 m: kritik yük, 1 m boyundaki iki ucu mafsallı kolonunkiyle aynı.', (q, p) => !holds(p, long) || (near(q.effective, 1) && near(q.critical, n(defaults).critical))],
      ];
      const { predict } = concept.data;
      const core = [
        ...sentencesOf(concept.data.hook),
        ...sentencesOf(predict.prompt),
        ...predict.options.flatMap((option) => sentencesOf(option.feedback)),
        ...concept.body.trim().split(/\n\s*\n/u).flatMap((paragraph) => sentencesOf(paragraph.replace(/<Canli id="(\w+)" \/>/gu, '{$1}'))),
        ...concept.data.formulas.filter((entry) => !entry.depth).flatMap((entry) => sentencesOf(entry.note ?? '')),
        ...concept.cards.sticky.flatMap((entry) => sentencesOf(entry.text)),
        ...sentencesOf(concept.cards.selfExplainPrompt),
        ...config.challenges.flatMap((challenge) => [challenge.goal, challenge.short ?? '', challenge.hint, challenge.success].flatMap(sentencesOf)),
      ];
      const checks = new Map(table.map(([sentence, check]) => [squash(sentence), check]));
      expect(core.filter((sentence) => !checks.has(sentence))).toEqual([]);
      expect([...checks.keys()].filter((sentence) => !core.includes(sentence))).toEqual([]);
      const active = [...checks].filter(([, check]) => check !== sabit);
      const wrong: string[] = [];
      for (const params of states) {
        const q = n(params);
        for (const [sentence, check] of active) if (!check(q, params)) wrong.push(`${JSON.stringify(params)}: ${sentence}`);
      }
      expect(wrong.slice(0, 5)).toEqual([]);
      // Kilitli kapının altında dayanım ile kritik yükün ilişkisi ve 15,5 kN yazmaz.
      const locked = [bodyProse(concept.body), ...concept.cards.sticky.map((entry) => entry.text), ...concept.data.formulas.map((entry) => entry.note ?? '')];
      for (const text of locked) expect(squash(text)).not.toMatch(/15,5|daha dayanıklı|dayanım[^.]*(?:değiştir|etkile|girmez|yoktur)/u);
      expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['effective', 'load']);
      const gate = new Set(predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : [])));
      expect([...gate]).toEqual(['strength-prevents-buckling']);
      expect(gate.has(concept.data.misconceptions[0]!.id)).toBe(false);
      const card = loadMisconceptions().find((entry) => entry.file.includes('strength-prevents-buckling'))!;
      for (const { text } of stringsIn(card.data)) expect(text).not.toMatch(/aynı kal|değişmez|değiştirmez/u);
    });

    it('görevler: birden çok çözüm, tablonun yazdığıyla aynı sonuç; açılış, gösteri sonu, hazır ayar ve tek dokunuş tamamlamaz', () => {
      const failures: string[] = [];
      const solvedBy = { carry: new Set<string>(), long: new Set<string>() };
      for (const params of states) {
        const q = n(params);
        // Tablonun oranı 1,00 ya da üstünü yazıyorsa kolon ayakta sayılmaz.
        const printed = Number(formatById(sim, q as never, 'ratio').replace(',', '.'));
        if (!q.stocky && q.stands !== printed < 1) failures.push(`tablo ${JSON.stringify(params)}`);
        if (holds(params, carry)) solvedBy.carry.add(`${String(params.length)} ${String(params.ends)}`);
        if (holds(params, long)) solvedBy.long.add(`${String(params.ends)} ${String(params.section)} ${String(params.load)}`);
      }
      expect(failures.slice(0, 5)).toEqual([]);
      expect(solvedBy.carry.size).toBeGreaterThan(15);
      expect([...solvedBy.long]).toEqual(['fixed round 14', 'fixed round 14.5', 'fixed round 15']);
      const starts = [defaults, shown, ...config.presets.flatMap((preset) => presetStates(sim, defaults, preset))];
      expect(starts).toHaveLength(2 + config.presets.length);
      for (const params of starts) for (const challenge of config.challenges) expect(holds(params, challenge), `${JSON.stringify(params)} ${challenge.id}`).toBe(false);
      for (const id of controls) for (const value of valuesOf(id)) for (const challenge of config.challenges) expect(holds(sim.normalize({ [id]: value }, shown), challenge), `${id} ${value}`).toBe(false);
    });

    it('quiz, çözümlü örnek, kartlar ve Derinleş sayıları modelden; doğru seçenek uzunluğuyla ayrılmaz', () => {
      const right = (id: string) => squash(choice(id).options.find((option) => option.id === choice(id).correct)!.label);
      expect(60 / 250).toBeLessThan(1 / 4);
      expect(squash(choice('q1').explanation)).toContain('60 MPa, akma dayanımının dörtte birinden azdır');
      expect(right('q1')).toBe('Çelik henüz akmamıştı; düz duruş kararsızlaştı');
      // q2: kritik yük E ile orantılı.
      const byModulus = (10 * n({ ...defaults, material: 'steel' }).critical) / n({ ...defaults, material: 'aluminium' }).critical;
      expect(right('q2')).toBe(`Yaklaşık ${Math.round(byModulus)} kN'da`);
      expect(squash(choice('q2').explanation)).toContain(`10 × 200/70 ≈ ${byModulus.toFixed(1).replace('.', ',')} kN`);
      // q3: I oranı (30/10)² = 9; ince kenar yönünde.
      expect((30 * 10 ** 3) / (10 * 30 ** 3)).toBeCloseTo(1 / 9, 12);
      expect(right('q3')).toBe("10 mm'lik kenarı yönünde");
      expect(squash(choice('q3').explanation)).toContain('dokuzda biridir; kritik yük de o yönde dokuzda birdir');
      for (const { id } of concept.cards.quiz) {
        const { options, correct } = choice(id);
        const length = options.find((option) => option.id === correct)!.label.length;
        expect(length, id).toBeLessThanOrEqual(1.25 * Math.max(...options.filter((option) => option.id !== correct).map((option) => option.label.length)));
      }
      // Çözümlü örnek: 50 × 100 mm ahşap, 3 m, E = 10 GPa.
      const inertia = (100 * 50 ** 3) / 12;
      const critical = (Math.PI ** 2 * 10_000 * inertia) / 3000 ** 2;
      const comma = (value: number, digits: number) => value.toFixed(digits).replace('.', ',');
      const { worked } = concept.data;
      expect(squash(worked.intro)).toBe('50 mm × 100 mm kesitli, 3 m boyunda, iki ucu mafsallı bir ahşap dikme. E = 10 GPa.');
      expect(worked.steps[0]!.latex).toContain(comma(inertia / 1e6, 2).replace(',', '{,}'));
      expect(squash(worked.steps[1]!.text)).toContain(`= ${comma(critical / 1000, 1)} kN`);
      expect(worked.steps[2]!.latex).toContain(comma(critical / 5000, 1).replace(',', '{,}'));
      const faded = n(worked.faded.given);
      expect(faded.slenderness).toBeCloseTo(320, 9);
      expect(faded.critical).toBeCloseTo((Math.PI ** 2 * 200_000 * 7854) / 1600 ** 2 / 1000, 3);
      expect(squash(concept.data.breaks[0]!.why)).toContain(`yaklaşık ${Math.round(Math.PI * Math.sqrt(200_000 / 250))}'dur`);
      // Lama ile çubuğun alanları yakındır (ezilme yükleri 80,0 ve 78,5 kN).
      expect(n({ ...defaults, section: 'flat' }).crush / n(defaults).crush).toBeCloseTo(1, 1);
      // Gösteri sonunda çeliğin en büyük gerilmesi akmanın altında: P/A + P·w·c/I, w = L/500 × büyüme.
      const end = n(shown);
      const bow = (1000 / 500) * end.growth;
      expect((14_000 / (Math.PI * 100)) + (14_000 * bow * 10) / ((Math.PI * 20 ** 4) / 64)).toBeLessThan(end.yield);
    });

    it('hazır ayarlar: durum, açıklamadaki sayılar ve akmanın altında kalan en büyük gerilme modelden', () => {
      const kn = (value: number) => `${value.toFixed(1).replace('.', ',')} kN`;
      const m = (value: number) => `${value.toFixed(2).replace('.', ',')} m`;
      // Beklenen durum ve açıklamanın sırasıyla yazdığı bütün kN ve m değerleri.
      const expected: Record<string, { stocky: boolean; says: (q: Solved) => string[] }> = {
        celik: { stocky: false, says: (q) => [kn(q.crush), kn(q.critical)] },
        konsol: { stocky: false, says: (q) => [m(q.effective), kn(q.critical)] },
        lama: { stocky: false, says: (q) => [kn(q.critical)] },
        bodur: { stocky: true, says: (q) => [m(q.effective), kn(q.crush)] },
      };
      expect(config.presets.map(({ id }) => id)).toEqual(Object.keys(expected));
      for (const preset of config.presets) {
        const params = sim.normalize(preset.values, defaults);
        const q = n(params);
        const { stocky, says } = expected[preset.id]!;
        expect([q.stocky, q.buckled, q.crushed, q.stands], preset.id).toEqual([stocky, false, false, true]);
        expect(squash(preset.description ?? '').match(/\d+(?:,\d+)? (?:kN|m)(?!\p{L})/gu), preset.id).toEqual(says(q));
        // P/A + P·w·c/I; w = L/500 × büyüme. Kesit ölçüleri elle: Ø20 mm ya da 40 × 8 mm.
        const [area, inertia, c] = params.section === 'round' ? [Math.PI * 100, (Math.PI * 20 ** 4) / 64, 10] : [320, (40 * 8 ** 3) / 12, 4];
        const bow = ((1000 * q.length) / 500) / (1 - q.load / euler(params));
        expect((1000 * q.load) / area + (1000 * q.load * bow * c) / inertia, preset.id).toBeLessThan(q.yield);
      }
    });
  });
});
