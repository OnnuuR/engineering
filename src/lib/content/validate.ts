import { conditionQuantities, type Condition } from '@/lib/sim/conditions';
import { liveTokens } from '@/lib/sim/display';
import { getSim, hasSim } from '@/lib/sim/registry';
import type { ParamValue, SimDefinition } from '@/lib/sim/types';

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
  tier: 'A' | 'B' | 'C';
  status: 'draft' | 'review' | 'published';
  reviewedBy: string[];
  requires: string[];
  predict: { options: { id: string; correct: boolean }[] };
  sim?: {
    component: string;
    defaults: Record<string, ParamValue>;
    primary: string[];
    secondary: string[];
    presets: { id: string; values: Record<string, ParamValue> }[];
    demo?: { param: string; to: number };
    challenges: {
      id: string;
      conditions: Condition[];
      ask?: { options: { id: string }[]; correct: string };
      unlocks?: string;
    }[];
  };
  applications: { id: string; preset?: string }[];
  misconceptions: Ref[];
  worked: {
    intro: string;
    steps: { text: string }[];
    faded: { given: Record<string, ParamValue>; fields: { id: string; quantity: string }[] };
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
}

const MIN_STICKY_KINDS = 3;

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
  const quantityIds = new Set(Object.keys(sim.quantities));
  const contextIds = new Set([...paramIds, ...quantityIds]);

  const requireParams = (label: string, ids: Iterable<string>) => {
    for (const id of ids) {
      if (!paramIds.has(id)) errors.push(`${label}: "${id}" ${sim.key} simülasyonunun parametresi değil`);
    }
  };

  /**
   * Arayüze yüklenen değerler (varsayılanlar, hazır ayarlar) kaydırıcı aralığında
   * olmalı; yoksa `normalize` onları sessizce kırpar ve içerik başka bir şey gösterir.
   */
  const requireWithinRanges = (label: string, values: Record<string, ParamValue>) => {
    const applied = sim.normalize(values);
    for (const [id, value] of Object.entries(values)) {
      if (paramIds.has(id) && applied[id] !== value) {
        errors.push(`${label}: "${id}" = ${String(value)} arayüz aralığının dışında (${String(applied[id])} olarak kırpılır)`);
      }
    }
  };

  requireParams('sim.defaults', Object.keys(config.defaults));
  requireWithinRanges('sim.defaults', config.defaults);
  requireParams('sim.primary', config.primary);
  requireParams('sim.secondary', config.secondary);
  checkUnique('sim.primary + sim.secondary', [...config.primary, ...config.secondary], errors);

  checkUnique('sim.presets', config.presets.map((p) => p.id), errors);
  for (const preset of config.presets) {
    requireParams(`sim.presets.${preset.id}`, Object.keys(preset.values));
    requireWithinRanges(`sim.presets.${preset.id}`, preset.values);
  }

  if (config.demo) {
    if (!numberParamIds.has(config.demo.param)) {
      errors.push(`sim.demo: "${config.demo.param}" sayısal bir parametre değil`);
    } else {
      const { min, max } = sim.range(config.demo.param, sim.normalize(config.defaults));
      if (config.demo.to < min || config.demo.to > max) {
        errors.push(`sim.demo: hedef ${config.demo.to}, "${config.demo.param}" aralığının (${min}-${max}) dışında`);
      }
    }
  }

  checkUnique('sim.challenges', config.challenges.map((c) => c.id), errors);
  const applicationIds = new Set(concept.applications.map((a) => a.id));
  for (const challenge of config.challenges) {
    for (const id of conditionQuantities(challenge.conditions)) {
      if (!contextIds.has(id)) {
        errors.push(`sim.challenges.${challenge.id}: koşuldaki "${id}" bilinmiyor`);
      }
    }
    if (challenge.ask && !challenge.ask.options.some((o) => o.id === challenge.ask?.correct)) {
      errors.push(`sim.challenges.${challenge.id}.ask: doğru cevap "${challenge.ask.correct}" seçeneklerde yok`);
    }
    if (challenge.unlocks && !applicationIds.has(challenge.unlocks)) {
      errors.push(`sim.challenges.${challenge.id}: unlocks "${challenge.unlocks}" bir uygulama kartı değil`);
    }
  }

  const presetIds = new Set(config.presets.map((p) => p.id));
  for (const app of concept.applications) {
    if (app.preset && !presetIds.has(app.preset)) {
      errors.push(`applications.${app.id}: preset "${app.preset}" tanımlı değil`);
    }
  }

  const requireQuantity = (label: string, id: string) => {
    if (!quantityIds.has(id)) errors.push(`${label}: "${id}" ${sim.key} simülasyonunun bir büyüklüğü değil`);
  };

  const liveTexts: Array<[string, string]> = [
    ['worked.intro', concept.worked.intro],
    ...concept.worked.steps.map((step, i): [string, string] => [`worked.steps[${i}]`, step.text]),
  ];
  for (const [label, text] of liveTexts) {
    for (const token of liveTokens(text)) requireQuantity(`${label} içindeki {{${token}}}`, token);
  }

  requireParams('worked.faded.given', Object.keys(concept.worked.faded.given));
  checkUnique('worked.faded.fields', concept.worked.faded.fields.map((f) => f.id), errors);
  for (const field of concept.worked.faded.fields) {
    requireQuantity(`worked.faded.fields.${field.id}`, field.quantity);
    requireSolvable(`worked.faded.fields.${field.id}`, sim, concept.worked.faded.given, field.quantity, errors);
  }
}

/** Verilen parametrelerle model çözülebilmeli ve istenen büyüklük sonlu bir sayı çıkmalı. */
function requireSolvable(
  label: string,
  sim: SimDefinition,
  given: Record<string, ParamValue>,
  quantity: string,
  errors: string[],
): void {
  if (!Object.hasOwn(sim.quantities, quantity)) return; // ayrıca raporlanıyor
  try {
    const value = sim.solve(given)[quantity];
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      errors.push(`${label}: "${quantity}" bu değerlerle sayısal bir sonuç vermiyor`);
    }
  } catch (error) {
    errors.push(`${label}: model bu değerlerle çözülemiyor (${error instanceof Error ? error.message : String(error)})`);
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
        if (!Object.hasOwn(sim.quantities, item.answer.quantity)) {
          errors.push(`${label}: "${item.answer.quantity}" ${sim.key} simülasyonunun bir büyüklüğü değil`);
        }
        if (item.answer.given !== 'live') {
          const paramIds = new Set(sim.params.map((p) => p.id));
          for (const id of Object.keys(item.answer.given)) {
            if (!paramIds.has(id)) errors.push(`${label}.answer.given: "${id}" parametre değil`);
          }
          requireSolvable(label, sim, item.answer.given, item.answer.quantity, errors);
        }
      }
    }
    for (const token of liveTokens(item.prompt)) {
      if (!sim || !Object.hasOwn(sim.quantities, token)) {
        errors.push(`${label}: sorudaki {{${token}}} bilinmeyen bir büyüklük`);
      }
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
  if (!ctx.topicConceptIds.includes(concept.canonical_id)) {
    errors.push(`canonical_id "${concept.canonical_id}" konusunun kavram listesinde (topics/*.yaml) yok`);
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

  // --- yayın kapıları
  if (concept.status === 'published' && concept.reviewedBy.length === 0) {
    errors.push('status: "published" için en az bir hakem (reviewedBy) gerekli');
  }

  // --- tahmin kapısı
  checkUnique('predict.options', concept.predict.options.map((o) => o.id), errors);
  const correctCount = concept.predict.options.filter((o) => o.correct).length;
  if (correctCount !== 1) errors.push(`predict: tam olarak bir doğru seçenek olmalı (bulunan: ${correctCount})`);

  // --- simülasyon
  let sim: SimDefinition | null = null;
  if (concept.sim) {
    if (!hasSim(concept.sim.component)) {
      errors.push(`sim.component: "${concept.sim.component}" kayıtlı bir simülasyon değil`);
    } else {
      sim = getSim(concept.sim.component);
      validateSim(concept, sim, errors);
    }
  } else if (concept.tier !== 'C') {
    errors.push(`sim: Katman ${concept.tier} kavramın simülasyonu olmalı`);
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
