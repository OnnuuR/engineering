import { conditionProblem, conditionQuantities, evaluateConditions, type Condition } from '@/lib/sim/conditions';
import { liveTokens } from '@/lib/sim/display';
import { getSim, hasSim } from '@/lib/sim/registry';
import { TERM_MACROS, termKindsIn, unbracedTermsIn } from '@/lib/sim/terms';
import type { NumberRange, ParamValue, SimDefinition, SimParams, SimQuantities } from '@/lib/sim/types';
import { PASSES, answersOf, type ClassifyData } from './classify';
import { findCycle } from './graph';
import { UNCOUNTED_CAPS, countWords } from './reading-time';

/**
 * Dosyalar arası içerik kuralları. Zod şeması tek dosyanın biçimini denetler;
 * burası dosyalar ve simülasyon arasındaki tutarlılığı denetler. Saf fonksiyondur:
 * derleme sırasında çağrılır (ihlal derlemeyi durdurur) ve birim testlerinde
 * sahte veriyle sınanır.
 *
 * Girdi tipleri bilinçli olarak dardır: Astro'nun koleksiyon tiplerine değil,
 * yalnızca kuralların ihtiyaç duyduğu alanlara bağlıdır.
 */
interface Ref {
  id: string;
}

type NumericAnswer = { value: number } | { quantity: string; given: Record<string, ParamValue> | 'live' };

type QuizItem =
  | { id: string; type: 'choice'; prompt: string; options: { id: string }[]; correct: string; misconception?: Ref }
  | { id: string; type: 'numeric'; prompt: string; answer: NumericAnswer; misconception?: Ref };

export interface ConceptForValidation {
  canonical_id: string;
  listing?: { after: string };
  tier: 'A' | 'B' | 'C';
  status: 'draft' | 'review' | 'published';
  reviewedBy: string[];
  requires: string[];
  predict: { figure?: string; options: { id: string; correct: boolean; misconception?: Ref }[] };
  sim?: {
    component: string;
    defaults: Record<string, ParamValue>;
    primary: string[];
    secondary: string[];
    /** `values` bir yamadır: sayfadaki bir kontrolü atlayabilir (bkz. hazır ayar kuralı). */
    presets: { id: string; description?: string; values: Record<string, ParamValue> }[];
    demo?: { param: string; to: number };
    view?: Record<string, boolean | undefined>;
    challenges: {
      id: string;
      hint?: string;
      conditions: Condition[];
      ask?: { options: { id: string }[]; correct: string };
      unlocks?: string;
    }[];
  };
  classify?: ClassifyData;
  formulas: { id: string; depth: boolean }[];
  applications: { id: string; preset?: string; see?: string }[];
  misconceptions: Ref[];
  /** Sayfadaki bütün LaTeX kaynakları: formüller, türetim ve örnek adımları, MDX gövdesi */
  latex: string[];
  worked: {
    intro: string;
    steps: { text: string }[];
    faded: { given: Record<string, ParamValue>; fields: { id: string; quantity?: string; value?: number; hint?: string }[] };
  };
}

export interface CardsForValidation {
  sticky: { id: string; kind: string }[];
  flashcards: { id: string }[];
  quiz: QuizItem[];
}

export interface ValidationContext {
  /** Kavramın dosya konumundan çıkan konu kimliği */
  topicIdFromPath: string;
  /** Ön bilgideki `topic` alanı */
  topicIdDeclared: string;
  /** O konunun taksonomide listelenen kavram kimlikleri */
  topicConceptIds: ReadonlyArray<string>;
  /** Taksonomideki tüm kavram kimlikleri (planlananlar dahil) */
  knownConceptIds: ReadonlySet<string>;
  /** Kayıtlı yanılgı kimlikleri */
  knownMisconceptionIds: ReadonlySet<string>;
  /** Tahmin kapısı figürlerinin kayıtlı anahtarları (figürler Svelte bileşenidir; doğrulayıcı onları içe aktarmaz) */
  knownGateFigures: ReadonlySet<string>;
  /** Sınıflandırma şemalarının kayıtlı anahtarları */
  knownClassifyFigures: ReadonlySet<string>;
}

/** Taksonominin, bağlantı kurallarının ihtiyaç duyduğu kadarı (koleksiyon girdileriyle aynı biçimde). */
export interface TaxonomyForValidation {
  disciplines: ReadonlyArray<{ id: string }>;
  courses: ReadonlyArray<{ id: string; data: { discipline: Ref; requires: ReadonlyArray<Ref> } }>;
  topics: ReadonlyArray<{ id: string; data: { course: Ref } }>;
}

const MIN_STICKY_KINDS = 3;

/** Atlanan kontrollerin denenen değer birleşimi bundan çoksa her sayısal kontrolün yalnızca uçları ve açılış değeri denenir. */
const LEARNER_GRID_LIMIT = 20_000;

function duplicates(ids: ReadonlyArray<string>): string[] {
  const seen = new Set<string>();
  const dup = new Set<string>();
  for (const id of ids) (seen.has(id) ? dup : seen).add(id);
  return [...dup];
}

function checkUnique(label: string, ids: ReadonlyArray<string>, errors: string[]): void {
  const dup = duplicates(ids);
  if (dup.length > 0) errors.push(`${label}: yinelenen kimlik(ler): ${dup.join(', ')}`);
}

function validateSim(concept: ConceptForValidation, sim: SimDefinition, errors: string[]): void {
  const config = concept.sim;
  if (!config) return;

  const paramIds = new Set(sim.params.map((p) => p.id));
  const numberParamIds = new Set(sim.params.filter((p) => p.kind === 'number').map((p) => p.id));
  const contextIds = new Set([...paramIds, ...Object.keys(sim.quantities)]);
  /** Sayfa açıldığında simülasyonun durduğu durum. */
  const start = sim.normalize(config.defaults);

  const requireParams = (label: string, ids: Iterable<string>) => {
    for (const id of ids) {
      if (!paramIds.has(id)) errors.push(`${label}: "${id}" ${sim.key} simülasyonunun parametresi değil`);
    }
  };

  /**
   * Arayüze yüklenen değerler (varsayılanlar, hazır ayarlar) kaydırıcıda aynen
   * görünebilmeli: aralık dışındaki değeri `normalize` sessizce kırpar, adıma
   * oturmayan değerde ise kaydırıcı saklanan değerden başka bir sayı gösterir.
   */
  const requireLoadable = (label: string, values: Record<string, ParamValue>) => {
    const applied = sim.normalize(values);
    for (const [id, value] of Object.entries(values)) {
      if (!paramIds.has(id)) continue; // ayrıca raporlanıyor
      if (applied[id] !== value) {
        errors.push(`${label}: "${id}" = ${String(value)} arayüz aralığının dışında (${String(applied[id])} olarak kırpılır)`);
      } else if (typeof value === 'number' && numberParamIds.has(id)) {
        const range = sim.range(id, applied);
        if (!isOnStep(value, range)) errors.push(`${label}: "${id}" = ${value} ${offStep(range)}`);
      }
    }
  };

  requireParams('sim.defaults', Object.keys(config.defaults));
  requireLoadable('sim.defaults', config.defaults);
  requireParams('sim.primary', config.primary);
  requireParams('sim.secondary', config.secondary);
  checkUnique('sim.primary + sim.secondary', [...config.primary, ...config.secondary], errors);

  // Sayfa düzeyindeki çizim seçenekleri: görünüm tanımalı; sabit kalması gereken parametre
  // kontrol olamaz, hazır ayar da onu açılış değerinden başka bir değere götüremez.
  for (const [option, on] of Object.entries(config.view ?? {})) {
    if (on !== true) continue;
    const declared = sim.viewOptions?.[option];
    if (!declared) {
      errors.push(`sim.view.${option}: ${sim.key} simülasyonunun görünümü bu seçeneği tanımıyor`);
      continue;
    }
    for (const other of declared.excludes ?? []) {
      if (config.view?.[other] === true) {
        errors.push(`sim.view.${option}: "${other}" seçeneğiyle birlikte açılamaz (ikisi de çizimin aynı yerini alır)`);
      }
    }
    for (const id of declared.fixed) {
      if ([...config.primary, ...config.secondary].includes(id)) {
        errors.push(`sim.view.${option}: "${id}" bu seçenekle sabit kalmalı, kontrol olamaz`);
      }
      for (const preset of config.presets) {
        const value = preset.values[id];
        if (value !== undefined && value !== start[id]) {
          errors.push(
            `sim.presets.${preset.id}: "${id}" = ${String(value)}; sim.view.${option} açıkken açılış değerinde (${String(start[id])}) kalmalı`,
          );
        }
      }
    }
  }

  /**
   * Öğrencinin, verilen kontrolleri oynatarak bulunabileceği durumlar (sayfa açılışından). Seçenek ve
   * anahtar parametrelerinin her değeri, sayısal parametrelerin kaydırıcı ızgarasındaki her değer;
   * birleşim sayısı `LEARNER_GRID_LIMIT`i aşarsa sayısal parametrelerin yalnızca alt ucu, üst ucu ve
   * açılış değeri. Seçenekler önce kurulur: sayısal aralık onlara bağlı olabilir (giriş basıncı akışkana).
   */
  const learnerStates = (ids: ReadonlyArray<string>): SimParams[] => {
    const metas = sim.params.filter((p) => ids.includes(p.id));
    let bases: SimParams[] = [start];
    for (const meta of metas) {
      if (meta.kind === 'number') continue;
      const values: ParamValue[] = meta.kind === 'choice' ? meta.options.map((o) => o.value) : [false, true];
      bases = bases.flatMap((base) => values.map((value) => sim.normalize({ [meta.id]: value }, base)));
    }
    const numbers = metas.filter((meta) => meta.kind === 'number').map((meta) => meta.id);
    const size = (r: NumberRange) => Math.round((r.max - r.min) / r.step) + 1;
    const count = bases.reduce((n, base) => n + numbers.reduce((m, id) => m * size(sim.range(id, base)), 1), 0);
    const values = (id: string, state: SimParams): number[] => {
      const r = sim.range(id, state);
      if (count > LEARNER_GRID_LIMIT) return [...new Set([r.min, r.max, Number(state[id])])];
      return Array.from({ length: size(r) }, (_, i) => Math.round((r.min + i * r.step) * 1e9) / 1e9);
    };
    return numbers.reduce(
      (states, id) => states.flatMap((state) => values(id, state).map((value) => sim.normalize({ [id]: value }, state))),
      bases,
    );
  };

  /**
   * Hazır ayar o anki duruma yama olarak uygulanır (`setParams`): vermediği parametre öğrencinin son
   * değerinde kalır. Bunu yalnızca sayfadaki bir kontrol için yapabilir: öğrenci onun değerini görür ve
   * kendisi ayarlar ("Hat basıncı iki katı" debiye dokunmaz, ibre yerinde kalır). Kontrol olmayan
   * parametrenin değerini öğrenci göremez; atlanırsa hazır ayarın sonucu, hangi hazır ayardan ya da
   * gösteriden gelindiğine göre görünmeden değişirdi, bu yüzden verilmeli. Atlanan kontrol, verilen
   * değeri kırpabilir (akışkan hava iken 100 kPa giriş basıncı 2 kPa olur): verilen her değer, atlanan
   * kontrollerin her değerinde (bkz. `learnerStates`) kırpılmadan ve kaydırıcı adımında yüklenmeli.
   * Izgara sınırının üstündeki yedek yol her aralığın yalnızca iki ucunu ve açılış değerini dener, yani
   * kırpmanın atlanan kontrole tekdüze bağlı olduğunu varsayar; atlanan kontrolün kendi değeri ise
   * hazır ayardan sonra yeniden denetlenmez.
   */
  const controls = new Set([...config.primary, ...config.secondary]);
  checkUnique('sim.presets', config.presets.map((p) => p.id), errors);
  for (const preset of config.presets) {
    const label = `sim.presets.${preset.id}`;
    requireParams(label, Object.keys(preset.values));
    const omitted = [...paramIds].filter((id) => !Object.hasOwn(preset.values, id));
    const hidden = omitted.filter((id) => !controls.has(id));
    if (hidden.length > 0) {
      errors.push(
        `${label}: eksik parametre(ler): ${hidden.join(', ')} (sayfada kontrol değil; öğrenci değerini göremez, ` +
          'hazır ayar o anki duruma yama olarak uygulanır: yalnızca sim.primary ya da sim.secondary içindeki bir parametre atlanabilir)',
      );
    }
    const owned = omitted.filter((id) => controls.has(id));
    if (owned.length === 0) {
      requireLoadable(label, preset.values);
      continue;
    }
    // Her verilen parametre için ilk kırpan durum raporlanır; aynı hata yüzlerce kez yazılmaz.
    const reported = new Set<string>();
    for (const previous of learnerStates(owned)) {
      const applied = sim.normalize(preset.values, previous);
      const where = owned.map((id) => `${id} = ${String(previous[id])}`).join(', ');
      for (const [id, value] of Object.entries(preset.values)) {
        if (!paramIds.has(id) || reported.has(id)) continue; // bilinmeyen parametre ayrıca raporlanıyor
        if (applied[id] !== value) {
          reported.add(id);
          errors.push(
            `${label}: "${id}" = ${String(value)}, atlanan kontrol ${where} iken arayüz aralığının dışında (${String(applied[id])} olarak kırpılır)`,
          );
        } else if (typeof value === 'number' && numberParamIds.has(id)) {
          const range = sim.range(id, applied);
          if (!isOnStep(value, range)) {
            reported.add(id);
            errors.push(`${label}: "${id}" = ${value}, atlanan kontrol ${where} iken ${offStep(range)}`);
          }
        }
      }
    }
  }

  /** Öğrenci bir şey yapmadan simülasyonun durduğu durumlar: sayfa açılışı ve gösterinin sonu. */
  const idleStates: Array<[label: string, params: SimParams]> = [['sim.defaults', start]];
  if (config.demo) {
    const { param, to } = config.demo;
    if (!numberParamIds.has(param)) {
      errors.push(`sim.demo: "${param}" sayısal bir parametre değil`);
    } else {
      const range = sim.range(param, start);
      if (to < range.min || to > range.max) {
        errors.push(`sim.demo: hedef ${to}, "${param}" aralığının (${range.min}-${range.max}) dışında`);
      } else if (!isOnStep(to, range)) {
        errors.push(`sim.demo: hedef ${to} ${offStep(range)}`);
      }
      idleStates.push(['sim.demo', sim.normalize({ [param]: to }, start)]);
    }
  }

  checkUnique('sim.challenges', config.challenges.map((c) => c.id), errors);
  const applicationIds = new Set(concept.applications.map((a) => a.id));
  for (const challenge of config.challenges) {
    const label = `sim.challenges.${challenge.id}`;
    for (const id of conditionQuantities(challenge.conditions)) {
      if (!contextIds.has(id)) errors.push(`${label}: koşuldaki "${id}" bilinmiyor`);
    }
    for (const condition of challenge.conditions) {
      const problem = conditionProblem(condition, sim);
      if (problem) errors.push(`${label}: ${problem}`);
    }
    if (challenge.ask && !challenge.ask.options.some((o) => o.id === challenge.ask?.correct)) {
      errors.push(`${label}.ask: doğru cevap "${challenge.ask.correct}" seçeneklerde yok`);
    }
    if (challenge.unlocks && !applicationIds.has(challenge.unlocks)) {
      errors.push(`${label}: unlocks "${challenge.unlocks}" bir uygulama kartı değil`);
    }
  }

  // Görev, öğrencinin kendi yaptığı bir değişiklikle tamamlanmalı. Koşul boştaki bir
  // durumda zaten sağlanıyorsa, öğrenci simülasyona ilk dokunduğunda (ya da görevin
  // tahmin sorusunu cevapladığında) görev hiçbir şey yapılmadan tamamlanmış sayılır.
  for (const [label, params] of idleStates) {
    const quantities = solveOrReport(label, sim, params, errors);
    if (!quantities) continue;
    // Çalışma anındaki koşul bağlamıyla aynı birleşim (store.ts, `simContext`).
    const context = { ...params, ...quantities };
    for (const challenge of config.challenges) {
      if (evaluateConditions(challenge.conditions, context)) {
        errors.push(
          `sim.challenges.${challenge.id}: koşul ${label} durumunda zaten sağlanıyor (öğrenci bir şey yapmadan tamamlanır)`,
        );
      }
    }
  }

  const presetIds = new Set(config.presets.map((p) => p.id));
  for (const app of concept.applications) {
    if (app.preset && !presetIds.has(app.preset)) {
      errors.push(`applications.${app.id}: preset "${app.preset}" tanımlı değil`);
    }
  }

  const liveTexts: Array<[string, string]> = [
    ['worked.intro', concept.worked.intro],
    ...concept.worked.steps.map((step, i): [string, string] => [`worked.steps[${i}]`, step.text]),
  ];
  for (const [label, text] of liveTexts) {
    for (const token of liveTokens(text)) requireNumericQuantity(`${label} içindeki {{${token}}}`, sim, token, errors);
  }

  errors.push(...termProblems(concept.latex, sim));

  requireParams('worked.faded.given', Object.keys(concept.worked.faded.given));
  checkUnique('worked.faded.fields', concept.worked.faded.fields.map((f) => f.id), errors);
  for (const field of concept.worked.faded.fields) {
    const label = `worked.faded.fields.${field.id}`;
    if (field.quantity === undefined || field.value !== undefined) {
      errors.push(`${label}: simülasyonlu sayfada cevap modelden gelir (quantity), elle yazılmaz (value)`);
      continue;
    }
    if (requireNumericQuantity(label, sim, field.quantity, errors)) {
      requireSolvable(label, sim, concept.worked.faded.given, field.quantity, errors);
    }
  }
}

/** Metin soru numarası anıyor mu ("2. soruda")? Numarayı ve sonucu yalnızca bileşen yazar. */
const NAMES_QUESTION = /\d\.\s*soru/;
/** Metin yön ya da sonuç söylüyor mu ("sıradaki soruya bak", "ilk soruda takılır", "üç soruyu da geçer")? */
const NAMES_RESULT = /(?:[iİ]lk|önceki|sıradaki|sonraki|öbür)\s+soru|soru\p{L}*\s+(?:da\s+)?geç|takıl/iu;

/**
 * Sınıflandırma alıştırması. Cevabın kendisi içeriğindir; burada içeriğin kendi içinde çelişmediği,
 * her seçimin bir karşılığı olduğu ve ölçüte bakmadan verilen tek bir cevabın işe yaramadığı denetlenir.
 */
function validateClassify(concept: ConceptForValidation, ctx: ValidationContext, errors: string[]): void {
  const { classify } = concept;
  if (!classify) return;
  const { criteria, items } = classify;
  const ids = criteria.map((c) => c.id);
  checkUnique('classify.criteria', ids, errors);
  checkUnique('classify.items', items.map((item) => item.id), errors);
  if (ids.includes(PASSES)) errors.push(`classify.criteria: "${PASSES}" kimliği "takılmaz" seçeneğine ayrılmıştır`);
  // Ağır hüküm önce sorulur: denklemin yazılamadığı yerde "kısmen" denmez.
  if (criteria.some((c, i) => c.verdict === 'misattributed' && criteria[i - 1]?.verdict === 'partial')) {
    errors.push('classify.criteria: "partial" sorusu "misattributed" sorusundan önce gelemez');
  }

  for (const item of items) {
    const label = `classify.items.${item.id}`;
    checkUnique(`${label}.stops`, item.stops, errors);
    for (const id of item.stops) if (!ids.includes(id)) errors.push(`${label}.stops: "${id}" ölçütün sorusu değil`);
    const verdicts = new Set(criteria.filter((c) => item.stops.includes(c.id)).map((c) => c.verdict));
    if (verdicts.size > 1) errors.push(`${label}.stops: doğru sayılan sorular farklı hükümler veriyor`);
    checkUnique(`${label}.laterNo`, item.laterNo, errors);
    // Sıra şarttır: takılınan sorudan önceki bir "hayır", ilk "hayır"ın kendisi olurdu.
    const lastStop = Math.max(...item.stops.map((id) => ids.indexOf(id)));
    for (const id of item.laterNo) {
      if (item.stops.length === 0 || ids.indexOf(id) <= lastStop) errors.push(`${label}.laterNo: "${id}" takılınan sorudan sonraki bir soru değil`);
    }
    for (const id of ids) if (!item.reasons[id]) errors.push(`${label}.reasons: "${id}" sorusunun gerekçesi yok`);
    for (const id of Object.keys(item.reasons)) {
      if (!ids.includes(id)) errors.push(`${label}.reasons: "${id}" ölçütün sorusu değil`);
    }
    // Başlık, iddia, şemanın anlatımı ve yer adları seçimden önce, gerekçe ise ilk yanlıştan sonra okunur.
    const { title, claim, alt, places, between, why, reasons } = item;
    const texts = { title, claim, alt, 'places.0': places[0], 'places.1': places[1], between, why };
    for (const [at, text = ''] of [...Object.entries(texts), ...Object.entries(reasons).map(([id, reason]) => [`reasons.${id}`, reason])] as [string, string?][]) {
      if (NAMES_QUESTION.test(text)) errors.push(`${label}.${at}: soru numarası yazılamaz (numarayı bileşen yazar)`);
      else if (NAMES_RESULT.test(text)) errors.push(`${label}.${at}: hangi soruya bakılacağı ya da takılınan yer yazılamaz (sonucu bileşen yazar)`);
    }
    if (!ctx.knownClassifyFigures.has(item.figure)) errors.push(`${label}: "${item.figure}" kayıtlı bir şema değil`);
    if (item.see === concept.canonical_id) errors.push(`${label}: see kavramın kendisini gösteremez`);
    else if (item.see !== undefined && !ctx.knownConceptIds.has(item.see)) {
      errors.push(`${label}: see "${item.see}" taksonomide tanımlı değil`);
    }
  }

  // Her soru en az bir örneği düşürür; yoksa öğrenci onu hiç kullanmadan bitirir.
  for (const id of ids) {
    if (!items.some((item) => item.stops.includes(id))) errors.push(`classify.criteria.${id}: bu soruda takılan örnek yok`);
  }
  // En az iki örnek geçer ("hepsi yanlış" ezberi tutmaz); hiçbir tek cevap örneklerin yarısından çoğunda doğru değildir.
  if (items.filter((item) => item.stops.length === 0).length < 2) errors.push('classify.items: en az iki örnek bütün sorulardan geçmeli');
  for (const id of [...ids, PASSES]) {
    const right = items.filter((item) => answersOf(criteria, item).includes(id)).length;
    if (right > items.length / 2) {
      errors.push(`classify.items: hep "${id}" diyen öğrenci ${items.length} örneğin ${right} tanesini bilir; en çok yarısı olabilir`);
    }
  }
}

/** Simülasyonsuz sayfa (Katman C): modele dayanan hiçbir alan yazılamaz, sayısal cevap `value`dan gelir. */
function validateWithoutSim(concept: ConceptForValidation, ctx: ValidationContext, errors: string[]): void {
  if (concept.tier !== 'C') errors.push(`sim: Katman ${concept.tier} kavramın simülasyonu olmalı`);
  else if (!concept.classify) errors.push('classify: simülasyonsuz sayfanın sınıflandırma alıştırması olmalı');
  validateClassify(concept, ctx, errors);

  const { faded, intro, steps } = concept.worked;
  if (Object.keys(faded.given).length > 0) errors.push('worked.faded.given: simülasyonsuz sayfada modele verilecek değer yok');
  checkUnique('worked.faded.fields', faded.fields.map((f) => f.id), errors);
  for (const field of faded.fields) {
    if (field.value === undefined || field.quantity !== undefined) {
      errors.push(`worked.faded.fields.${field.id}: simülasyonsuz sayfada cevap value ile yazılır, quantity ile değil`);
    }
  }
  for (const text of [intro, ...steps.map((step) => step.text)]) {
    for (const token of liveTokens(text)) errors.push(`worked: {{${token}}} için kavramın simülasyonu olmalı`);
  }
  for (const app of concept.applications) {
    if (app.preset) errors.push(`applications.${app.id}: simülasyonsuz sayfada hazır ayar (preset) yok`);
  }
  errors.push(...termProblems(concept.latex, null));
}

/**
 * Formül, çizimin gösteremediği bir terimi renklendiremez: renkli terim "simülasyonda aynı
 * renkli öğe öne çıkar" sözünü verir ve vurgu düğmesi yalnızca görünümün çizdiği terimler
 * için vardır. Simülasyonu olmayan kavramda (`sim` yok) hiçbir terim makrosu kullanılamaz.
 * Makro bağımsız değişkenini her zaman `{…}` içinde alır: KaTeX parantezsiz biçimi de çözer
 * (`\dy v`) ama o yazım okunaksızdır ve terimin nerede bittiğini gizler.
 */
export function termProblems(latex: ReadonlyArray<string>, sim: SimDefinition | null): string[] {
  const source = latex.join('\n');
  const drawn = new Set(sim?.highlights.map((highlight) => highlight.kind));
  const undrawn = termKindsIn(source)
    .filter((kind) => !drawn.has(kind))
    .map((kind) => {
      const reason = sim ? `${sim.key} simülasyonu "${kind}" vurgusunu çizmiyor` : 'kavramın simülasyonu yok';
      return `formüllerdeki "${TERM_MACROS[kind]}" terimi: ${reason}`;
    });
  const unbraced = unbracedTermsIn(source).map(
    (kind) => `formüllerdeki "${TERM_MACROS[kind]}" terimi süslü parantezsiz yazılmış; "${TERM_MACROS[kind]}{…}" biçiminde yaz`,
  );
  return [...undrawn, ...unbraced];
}

/** Değer, kaydırıcının adımlarından birine denk geliyor mu? (kayan nokta payıyla) */
function isOnStep(value: number, { min, step }: NumberRange): boolean {
  const steps = (value - min) / step;
  return Math.abs(steps - Math.round(steps)) < 1e-9;
}

function offStep({ step }: NumberRange): string {
  return `kaydırıcı adımına (${step}) oturmuyor; kaydırıcı başka bir değer gösterir`;
}

/**
 * Metinde gösterilen ya da sayısal cevap olarak beklenen büyüklük: tanımlı olmalı
 * ve bayrak olmamalı. Bayrak metinde "—" olarak çıkar; sayısal quiz maddesinde
 * ise öğrenci ne yazarsa yazsın "bir sayı yaz" yanıtını alır.
 *
 * @returns büyüklük sayısal olarak kullanılabiliyorsa `true`
 */
function requireNumericQuantity(label: string, sim: SimDefinition, id: string, errors: string[]): boolean {
  const meta = Object.hasOwn(sim.quantities, id) ? sim.quantities[id] : undefined;
  if (!meta) errors.push(`${label}: "${id}" ${sim.key} simülasyonunun bir büyüklüğü değil`);
  else if (meta.kind === 'flag') errors.push(`${label}: "${id}" bir bayrak (doğru/yanlış); sayı olarak kullanılamaz`);
  return meta !== undefined && meta.kind !== 'flag';
}

/** Modeli verilen parametrelerle çözer; çözülemiyorsa nedeni raporlayıp `null` döner. */
function solveOrReport(label: string, sim: SimDefinition, params: SimParams, errors: string[]): SimQuantities | null {
  try {
    return sim.solve(params);
  } catch (error) {
    errors.push(`${label}: model bu değerlerle çözülemiyor (${error instanceof Error ? error.message : String(error)})`);
    return null;
  }
}

/** Verilen parametrelerle model çözülebilmeli ve istenen (sayısal) büyüklük sonlu bir sayı çıkmalı. */
function requireSolvable(label: string, sim: SimDefinition, given: SimParams, quantity: string, errors: string[]): void {
  const solved = solveOrReport(label, sim, given, errors);
  if (!solved) return;
  const value = solved[quantity];
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    errors.push(`${label}: "${quantity}" bu değerlerle sayısal bir sonuç vermiyor`);
  }
}

function validateQuiz(
  concept: ConceptForValidation,
  cards: CardsForValidation,
  sim: SimDefinition | null,
  errors: string[],
): void {
  checkUnique('quiz', cards.quiz.map((q) => q.id), errors);

  for (const item of cards.quiz) {
    const label = `quiz.${item.id}`;
    if (item.type === 'choice') {
      checkUnique(`${label}.options`, item.options.map((o) => o.id), errors);
      if (!item.options.some((o) => o.id === item.correct)) {
        errors.push(`${label}: doğru cevap "${item.correct}" seçeneklerde yok`);
      }
    } else if ('quantity' in item.answer) {
      if (!sim) {
        errors.push(`${label}: modelden hesaplanan cevap için kavramın simülasyonu olmalı`);
      } else {
        const numeric = requireNumericQuantity(label, sim, item.answer.quantity, errors);
        if (item.answer.given !== 'live') {
          const paramIds = new Set(sim.params.map((p) => p.id));
          for (const id of Object.keys(item.answer.given)) {
            if (!paramIds.has(id)) errors.push(`${label}.answer.given: "${id}" parametre değil`);
          }
          if (numeric) requireSolvable(label, sim, item.answer.given, item.answer.quantity, errors);
        }
      }
    }
    for (const token of liveTokens(item.prompt)) {
      if (sim) requireNumericQuantity(`${label} sorusundaki {{${token}}}`, sim, token, errors);
      else errors.push(`${label}: sorudaki {{${token}}} için kavramın simülasyonu olmalı`);
    }
  }

  // Her yanılgı en az bir quiz maddesiyle sınanmalı: çürütme, geri çağırma olmadan kalıcı olmaz.
  const tested = new Set(cards.quiz.flatMap((q) => (q.misconception ? [q.misconception.id] : [])));
  for (const ref of concept.misconceptions) {
    if (!tested.has(ref.id)) errors.push(`misconceptions: "${ref.id}" yanılgısını sınayan quiz maddesi yok`);
  }
  for (const id of tested) {
    if (!concept.misconceptions.some((m) => m.id === id)) {
      errors.push(`quiz: "${id}" yanılgısı kavramın misconceptions listesinde yok`);
    }
  }
}

export function validateConcept(
  concept: ConceptForValidation,
  cards: CardsForValidation | undefined,
  ctx: ValidationContext,
): string[] {
  const errors: string[] = [];

  // --- taksonomi tutarlılığı
  if (ctx.topicIdDeclared !== ctx.topicIdFromPath) {
    errors.push(`topic: "${ctx.topicIdDeclared}" dosya konumuyla ("${ctx.topicIdFromPath}") uyuşmuyor`);
  }
  const listed = ctx.topicConceptIds.includes(concept.canonical_id);
  if (!concept.listing && !listed) {
    errors.push(`canonical_id "${concept.canonical_id}" konusunun kavram listesinde (topics/*.yaml) yok; yeni kavramsa yerini \`listing\` ile bildir`);
  }
  if (concept.listing && listed) {
    errors.push(`listing: "${concept.canonical_id}" konusunun kavram listesinde (topics/*.yaml) zaten var; alanı kaldır`);
  }
  if (concept.listing && !listed && !ctx.knownConceptIds.has(concept.canonical_id)) {
    errors.push(`listing.after: "${concept.listing.after}" bu konunun kavramlarından biri değil`);
  }
  for (const id of concept.requires) {
    if (id === concept.canonical_id) errors.push('requires: kavram kendisini ön koşul gösteremez');
    else if (!ctx.knownConceptIds.has(id)) errors.push(`requires: "${id}" taksonomide tanımlı değil`);
  }
  for (const ref of concept.misconceptions) {
    if (!ctx.knownMisconceptionIds.has(ref.id)) errors.push(`misconceptions: "${ref.id}" kayıtlı değil`);
  }
  checkUnique('misconceptions', concept.misconceptions.map((m) => m.id), errors);
  checkUnique('applications', concept.applications.map((a) => a.id), errors);
  for (const app of concept.applications) {
    if (app.see === undefined) continue;
    if (app.see === concept.canonical_id) errors.push(`applications.${app.id}: see kavramın kendisini gösteremez`);
    else if (!ctx.knownConceptIds.has(app.see)) errors.push(`applications.${app.id}: see "${app.see}" taksonomide tanımlı değil`);
  }

  // --- yayın kapıları
  if (concept.status === 'published' && concept.reviewedBy.length === 0) {
    errors.push('status: "published" için en az bir hakem (reviewedBy) gerekli');
  }

  // --- tahmin kapısı
  checkUnique('predict.options', concept.predict.options.map((o) => o.id), errors);
  for (const option of concept.predict.options) {
    if (option.misconception && !ctx.knownMisconceptionIds.has(option.misconception.id)) {
      errors.push(`predict.options.${option.id}: misconception "${option.misconception.id}" kayıtlı değil`);
    }
  }
  if (concept.predict.figure !== undefined && !ctx.knownGateFigures.has(concept.predict.figure)) {
    errors.push(`predict.figure: "${concept.predict.figure}" kayıtlı bir kapı figürü değil`);
  }
  const correctCount = concept.predict.options.filter((o) => o.correct).length;
  if (correctCount !== 1) errors.push(`predict: tam olarak bir doğru seçenek olmalı (bulunan: ${correctCount})`);

  // --- formüller: ilk formül sayfanın ana bağıntısıdır, her zaman çekirdekte durur
  const [first] = concept.formulas;
  if (first?.depth) errors.push(`formulas.${first.id}: ilk formül her zaman çekirdektedir; depth: true yazılamaz`);

  // --- süreye sayılmayan metin (istenince açılan ipuçları, hazır ayar açıklamaları) kısa kalır
  const capWords = (label: string, text: string | undefined, cap: number) => {
    const count = text === undefined ? 0 : countWords(text);
    if (count > cap) errors.push(`${label}: ${count} sözcük, en çok ${cap} olabilir (bu metin süreye sayılmaz)`);
  };
  for (const challenge of concept.sim?.challenges ?? []) {
    capWords(`sim.challenges.${challenge.id}.hint`, challenge.hint, UNCOUNTED_CAPS.hint);
  }
  for (const field of concept.worked.faded.fields) {
    capWords(`worked.faded.fields.${field.id}.hint`, field.hint, UNCOUNTED_CAPS.hint);
  }
  for (const preset of concept.sim?.presets ?? []) {
    capWords(`sim.presets.${preset.id}.description`, preset.description, UNCOUNTED_CAPS.presetDescription);
  }

  // --- etkileşim: simülasyon ya da (Katman C) sınıflandırma
  let sim: SimDefinition | null = null;
  if (concept.sim) {
    if (!hasSim(concept.sim.component)) {
      errors.push(`sim.component: "${concept.sim.component}" kayıtlı bir simülasyon değil`);
    } else {
      sim = getSim(concept.sim.component, concept.sim.view);
      validateSim(concept, sim, errors);
    }
    if (concept.classify) errors.push('classify: simülasyonlu sayfada yazılamaz');
  } else {
    validateWithoutSim(concept, ctx, errors);
  }

  // --- kartlar
  if (!cards) {
    errors.push('cards: kavramın kart dosyası (aynı yolda .yaml) yok');
    return errors;
  }
  checkUnique('sticky', cards.sticky.map((s) => s.id), errors);
  checkUnique('flashcards', cards.flashcards.map((f) => f.id), errors);
  const kinds = new Set(cards.sticky.map((s) => s.kind));
  if (kinds.size < Math.min(MIN_STICKY_KINDS, cards.sticky.length)) {
    errors.push(`sticky: en az ${MIN_STICKY_KINDS} farklı türde veri olmalı (bulunan: ${[...kinds].join(', ')})`);
  }
  validateQuiz(concept, cards, sim, errors);

  return errors;
}

/**
 * Taksonomi bağlantıları: konu -> ders -> disiplin ve ders ön koşulları.
 *
 * Astro'nun `reference()` alanı hedefin var olduğunu denetlemez. Tek harflik bir
 * yazım hatası (`course: makine/akiskanlar-mekanigii`) o dalın bütün sayfalarını
 * ve tekrar kartlarını hata vermeden yayından düşürür; bu yüzden her bağlantı
 * burada açıkça aranır. Kimlik dosya yolundan geldiği için bağlantı yolla da
 * uyuşmalıdır: `courses/makine/x.yaml` başka bir disipline bağlanamaz.
 */
export function validateTaxonomy({ disciplines, courses, topics }: TaxonomyForValidation): string[] {
  const problems: string[] = [];
  const disciplineIds = new Set(disciplines.map((d) => d.id));
  const courseIds = new Set(courses.map((c) => c.id));

  const checkParent = (where: string, id: string, field: string, parent: string, known: ReadonlySet<string>) => {
    if (!known.has(parent)) problems.push(`${where}: ${field} "${parent}" bulunamadı`);
    else if (!id.startsWith(`${parent}/`)) problems.push(`${where}: ${field} "${parent}" dosya konumuyla uyuşmuyor`);
  };

  for (const course of courses) {
    const where = `src/content/courses/${course.id}.yaml`;
    checkParent(where, course.id, 'discipline', course.data.discipline.id, disciplineIds);
    for (const ref of course.data.requires) {
      if (!courseIds.has(ref.id)) problems.push(`${where}: requires "${ref.id}" bulunamadı`);
    }
  }
  for (const topic of topics) {
    checkParent(`src/content/topics/${topic.id}.yaml`, topic.id, 'course', topic.data.course.id, courseIds);
  }

  // Döngü bütün derslerde aranır: ön koşul başka bir disiplinin dersi olabilir.
  const cycle = findCycle(new Map(courses.map((c) => [c.id, c.data.requires.map((r) => r.id)])));
  if (cycle) problems.push(`Ders ön koşullarında döngü var: ${cycle.join(' -> ')}`);

  return problems;
}
