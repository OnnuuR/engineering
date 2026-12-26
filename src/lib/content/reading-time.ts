/**
 * Kavram sayfasının süresi: içerikten, derleme anında, iki katman için tek yöntemle hesaplanır.
 * Çekirdek her zaman açık olan kısımdır (tahmin kapısı, görevler ya da sınıflandırma, metin, çekirdek formüller, quiz,
 * akılda kalsın); derinleş katmanı kapalı kapıların ardındaki kısımdır (yanılgılar, gerçek dünya,
 * çözümlü örnek ve "Sıra sende", derinleş formülleri, türetim, varsayımlar, "Nerede bozulur?").
 *
 * Sayı bir tahmindir: dakikada 160 sözcük okuyan ve her etkileşimi bir kez, takılmadan yapan bir
 * öğrencinin süresi. Sabitler ölçümle ayarlanmadı. Hepsi aşağıdaki `READING` içindedir.
 *
 * Saf modüldür ve başka bir modüle bağlı değildir: derleme (`queries.ts`), doğrulayıcı
 * (`validate.ts`) ve birim testleri aynı hesabı kullanır. Girdi tipleri dardır; Astro'nun
 * koleksiyon verisi olduğu gibi verilebilir.
 */

/** Okuma hızı ve etkileşimlerin sabit süreleri [s]. */
export const READING = {
  wordsPerMinute: 160,
  /** Canlı anlatımın her adımı: altyazının okunması ve çizimin izlenmesi (oynatıcının beklemesi, Story.svelte) */
  storyStep: 1.6,
  storyWord: 0.36,
  /** Tahmin kapısı (gösterinin süresi ayrıca eklenir) */
  gate: 15,
  /** Her görev; tahmin sorusu varsa `taskAsk` de eklenir */
  task: 60,
  taskAsk: 15,
  /**
   * Sınıflandırmanın her örneği. Tek bir seçimdir ve öbür tek seçimlerle (`gate`, `taskAsk`, `quizChoice`) aynı
   * payı alır; `task` payı değildir, çünkü görevin 60 saniyesi simülasyonda bir ayarı arama süresidir.
   */
  classifyItem: 15,
  /** Çekirdekteki her formül */
  coreFormula: 10,
  quizChoice: 15,
  quizNumeric: 40,
  /** Quizin altındaki "kendi kelimelerinle yaz" alanı */
  selfExplain: 30,
  /** Derinleş katmanında formül taşıyan her öğe: derinleş formülü, türetim adımı, formüllü örnek adımı */
  depthFormula: 10,
  derivationStep: 10,
  workedStepWithFormula: 10,
  /** "Sıra sende" alanı başına */
  fadedField: 60,
} as const;

/** Katman bütçeleri [s]; ham saniyelerle karşılaştırılır. Canlı anlatım okunmaz, izlenir: çekirdeğe kendi payını (`story`) getirir. */
export const BUDGET = { core: 480, depth: 720, story: 60 } as const;

/**
 * Süreye sayılmayan metnin üst sınırları [sözcük]. İpuçları istenince, hazır ayar açıklamaları
 * yalnızca ipucu balonunda görünür; sınırsız kalsalardı metin sayılmayan yere kayabilirdi.
 */
export const UNCOUNTED_CAPS = { hint: 35, presetDescription: 25 } as const;

/** Bütçe iletisinde adı geçen en büyük katkı sayısı. */
const TOP_CONTRIBUTORS = 3;

// ---------------------------------------------------------------- sözcük

/** Canlı değerin yerine konan tek sözcük. */
const LIVE_WORD = ' canli ';

const LIVE_TOKEN = /\{\{\s*[A-Za-z][A-Za-z0-9]*\s*\}\}/g;
const HAS_WORD_CHAR = /[\p{L}\p{N}]/u;

/** LaTeX kaynağındaki `\text{…}` içerikleri (iç içe süslü parantezler dengelenir). */
export function latexTextParts(latex: string): string[] {
  const parts: string[] = [];
  const opener = /\\text\s*\{/g;
  let match: RegExpExecArray | null;
  while ((match = opener.exec(latex)) !== null) {
    let depth = 1;
    let i = opener.lastIndex;
    const start = i;
    for (; i < latex.length && depth > 0; i++) {
      if (latex[i] === '{') depth++;
      else if (latex[i] === '}') depth--;
    }
    parts.push(latex.slice(start, depth === 0 ? i - 1 : i));
    opener.lastIndex = i;
  }
  return parts;
}

/**
 * Düz metindeki sözcük sayısı. Sözcük, boşlukla ayrılmış ve en az bir harf ya da rakam taşıyan
 * parçadır: "58,86", "kPa'dır" ve "(gösterge)" birer sözcüktür; "×", "=", "≈" değildir. Canlı
 * değer (`{{h}}`) tek sözcüktür ve noktalamaya bitişik yazılsa da öyle kalır ("{{F}}.",
 * "({{h}})"); ona bitişik harfler ise ayrı bir sözcüktür ("{{h}}m" iki sözcük). Bölünmez
 * boşluklar da (`tieUnits`) boşluktur.
 */
export function countWords(text: string): number {
  return text
    .replace(LIVE_TOKEN, LIVE_WORD)
    .split(/\s+/)
    .filter((token) => HAS_WORD_CHAR.test(token)).length;
}

/** Formül kaynağında sayılan sözcükler: yalnızca `\text{…}` içindekiler. */
export function countLatexWords(latex: string | undefined): number {
  return latex === undefined ? 0 : latexTextParts(latex).reduce((sum, part) => sum + countWords(part), 0);
}

/** Kaçışlı dolar (`\$`) için yer tutucu: matematik sınırlayıcısı sayılmasın, sözcük karakteri de değil. */
const ESCAPED_DOLLAR = '\uE000';
/** Bir JSX etiketinin öznitelikleri: tırnak ya da süslü parantez içindeki `>` etiketi bitirmez. */
const TAG_ATTRS = String.raw`(?:[^>"'{]|"[^"]*"|'[^']*'|\{[^{}]*\})*`;
const LIVE_TAG = new RegExp(String.raw`<Canli\b${TAG_ATTRS}?(?:\/>|>[\s\S]*?<\/Canli\s*>)`, 'g');
const ANY_TAG = new RegExp(String.raw`<\/?[A-Za-z]${TAG_ATTRS}>`, 'g');

/**
 * MDX gövdesindeki sözcük sayısı. `<Canli … />` tek sözcüktür, içerik taşıyan
 * `<Canli …>…</Canli>` de (içerik yerine canlı değer görünür). Satır içi ve blok matematik
 * (`$…$`, `$$…$$`) sözcük değildir, içindeki `\text{…}` sözcükleri hariç; kaçışlı dolar (`\$5`)
 * matematik başlatmaz. Bağlantının yalnızca metni, bileşen etiketlerinin yalnızca içeriği sayılır
 * (öznitelikler, değerlerinde `>` olsa da sayılmaz). JSX ifadeleri (`{props.x}`), MDX yorumları ve
 * import/export satırları sayılmaz.
 */
export function countMdxWords(body: string): number {
  const text = body
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, ' ')
    .replace(/^(?:import|export)\s.*$/gm, ' ')
    .replace(/\\\$/g, ESCAPED_DOLLAR)
    .replace(/\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g, (_, block?: string, inline?: string) => ` ${latexTextParts(block ?? inline ?? '').join(' ')} `)
    .replace(LIVE_TAG, LIVE_WORD)
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(ANY_TAG, ' ')
    .replace(/\{[^{}]*\}/g, ' ');
  return countWords(text);
}

// ---------------------------------------------------------------- girdi

interface Step {
  title: string;
  latex?: string;
  text: string;
}

interface Formula {
  id: string;
  label: string;
  latex: string;
  note?: string;
  says?: string;
  depth?: boolean;
}

export interface ConceptForTiming {
  hook: string;
  story?: ReadonlyArray<{ say: string }>;
  predict: { prompt: string; options: ReadonlyArray<{ label: string; feedback: string }> };
  sim?: {
    demo?: { durationMs: number };
    challenges: ReadonlyArray<{
      id: string;
      short?: string;
      goal: string;
      ask?: { prompt: string; options: ReadonlyArray<{ label: string }>; explanation: string };
      success: string;
    }>;
  };
  classify?: {
    before: string;
    after: string;
    criteria: ReadonlyArray<{ title: string; question: string }>;
    items: ReadonlyArray<{
      id: string;
      title: string;
      claim: string;
      places: ReadonlyArray<string>;
      between: string;
      stops: ReadonlyArray<string>;
      reasons: Readonly<Record<string, string>>;
      why: string;
    }>;
  };
  formulas: ReadonlyArray<Formula>;
  assumptions: ReadonlyArray<string>;
  derivation: ReadonlyArray<Step>;
  breaks: ReadonlyArray<{ condition: string; why: string }>;
  applications: ReadonlyArray<{ id: string; title: string; description: string }>;
  worked: {
    intro: string;
    steps: ReadonlyArray<Step>;
    faded: { prompt: string; fields: ReadonlyArray<{ label: string }> };
  };
}

export interface CardsForTiming {
  sticky: ReadonlyArray<{ text: string }>;
  quiz: ReadonlyArray<
    | { id: string; type: 'choice'; prompt: string; options: ReadonlyArray<{ label: string }>; explanation: string }
    | { id: string; type: 'numeric'; prompt: string; explanation: string }
  >;
  selfExplainPrompt: string;
}

/** Sayfada gösterilen yanılgı kartı; kaynak satırları sayılmaz. */
export interface MisconceptionForTiming {
  id: string;
  title: string;
  claim: string;
  whyWrong: string;
  correct: string;
}

export interface PageForTiming {
  concept: ConceptForTiming;
  /** MDX gövdesi (ham kaynak) */
  body: string;
  cards: CardsForTiming;
  misconceptions: ReadonlyArray<MisconceptionForTiming>;
}

// ---------------------------------------------------------------- çıktı

export type Layer = 'core' | 'depth';

/** Süreye katkı yapan bir öğe (bir görev, bir quiz maddesi, gövde metni …). */
export interface Contributor {
  /** Makinece okunur kimlik, ör. `task:cap-yari`, `quiz:q2`, `body` */
  id: string;
  /** İletide görünen ad */
  label: string;
  words: number;
  /** Okuma süresi [s] */
  reading: number;
  /** Sabit süre [s] */
  fixed: number;
  /** reading + fixed [s] */
  seconds: number;
}

export interface LayerTime {
  /** Ham süre [s] */
  seconds: number;
  /** Yukarı yuvarlanmış dakika */
  minutes: number;
  words: number;
  /** Sayfadaki sırasıyla */
  contributors: Contributor[];
}

export interface ReadingTime {
  core: LayerTime;
  depth: LayerTime;
}

/** Ara hesap milisaniye tamsayısıyla yapılır: 480 s sınırında kayan nokta artığı kalmaz. */
interface Part {
  id: string;
  label: string;
  words: number;
  fixedMs: number;
}

const MS_PER_WORD = 60_000 / READING.wordsPerMinute;

const sumWords = (texts: ReadonlyArray<string | undefined>): number =>
  texts.reduce((sum, text) => sum + (text === undefined ? 0 : countWords(text)), 0);

function layerOf(parts: ReadonlyArray<Part>): LayerTime {
  const contributors = parts.map((part): Contributor => {
    const readingMs = Math.round(part.words * MS_PER_WORD);
    return {
      id: part.id,
      label: part.label,
      words: part.words,
      reading: readingMs / 1000,
      fixed: part.fixedMs / 1000,
      seconds: (readingMs + part.fixedMs) / 1000,
    };
  });
  const totalMs = parts.reduce((sum, part) => sum + Math.round(part.words * MS_PER_WORD) + part.fixedMs, 0);
  return {
    seconds: totalMs / 1000,
    minutes: Math.ceil(totalMs / 60_000),
    words: parts.reduce((sum, part) => sum + part.words, 0),
    contributors,
  };
}

const formulaWords = (formula: Formula) => sumWords([formula.label, formula.says, formula.note]) + countLatexWords(formula.latex);
const stepWords = (step: Step) => sumWords([step.title, step.text]) + countLatexWords(step.latex);
const s = (seconds: number) => Math.round(seconds * 1000);

/** İlk formül her zaman çekirdektedir; öbürleri `depth: true` değilse. */
export function isDepthFormula(formula: { depth?: boolean }, index: number): boolean {
  return index > 0 && formula.depth === true;
}

export function readingTime({ concept, body, cards, misconceptions }: PageForTiming): ReadingTime {
  const core: Part[] = [];
  const depth: Part[] = [];

  core.push({ id: 'hook', label: 'Açılış cümlesi', words: countWords(concept.hook), fixedMs: 0 });

  // Anlatım okunmaz, izlenir: süresi oynatıcının kendisidir. Sembol listesi sayılmaz; başvuru içindir, takılan bakar.
  if (concept.story) {
    const seconds = concept.story.reduce((sum, { say }) => sum + READING.storyStep + READING.storyWord * countWords(say), 0);
    core.push({ id: 'story', label: 'Canlı anlatım', words: 0, fixedMs: s(seconds) });
  }

  const { predict } = concept;
  const longestFeedback = Math.max(0, ...predict.options.map((option) => countWords(option.feedback)));
  core.push({
    id: 'gate',
    label: 'Tahmin kapısı',
    words: sumWords([predict.prompt, ...predict.options.map((option) => option.label)]) + longestFeedback,
    fixedMs: s(READING.gate) + (concept.sim?.demo?.durationMs ?? 0),
  });

  for (const task of concept.sim?.challenges ?? []) {
    const ask = task.ask;
    core.push({
      id: `task:${task.id}`,
      label: `Görev ${task.id}`,
      words: sumWords([
        task.short,
        task.goal,
        ask?.prompt,
        ...(ask?.options.map((option) => option.label) ?? []),
        ask?.explanation,
        task.success,
      ]),
      fixedMs: s(READING.task + (ask ? READING.taskAsk : 0)),
    });
  }

  // Sorular ve koşulları düğmelerde her örnekte yeniden durur; bir kez okunur, sonra yalnızca bakılır.
  // Yanlış seçimin geri bildirimi, quizdeki gibi, sayılmaz: süre her etkileşimi bir kez yapanındır.
  const { classify } = concept;
  if (classify) {
    core.push({
      id: 'classify',
      label: 'Alıştırmanın soruları',
      words: sumWords([classify.before, classify.after, ...classify.criteria.flatMap((c) => [c.title, c.question])]),
      fixedMs: 0,
    });
    for (const item of classify.items) {
      // Birden çok doğru cevabı olan örnekte hepsinin gerekçesi okunur (`resultOf`).
      const reasons = item.stops.map((id) => item.reasons[id]);
      core.push({
        id: `classify:${item.id}`,
        label: `Örnek ${item.id}`,
        words: sumWords([item.title, item.claim, ...item.places, item.between, item.why, ...reasons]),
        fixedMs: s(READING.classifyItem),
      });
    }
  }

  core.push({ id: 'body', label: 'Metin (Ne oluyor?)', words: countMdxWords(body), fixedMs: 0 });

  concept.formulas.forEach((formula, index) => {
    const inDepth = isDepthFormula(formula, index);
    (inDepth ? depth : core).push({
      id: `formula:${formula.id}`,
      label: `Formül ${formula.id}`,
      words: formulaWords(formula),
      fixedMs: s(inDepth ? READING.depthFormula : READING.coreFormula),
    });
  });

  for (const item of cards.quiz) {
    const options = item.type === 'choice' ? item.options.map((option) => option.label) : [];
    core.push({
      id: `quiz:${item.id}`,
      label: `Quiz ${item.id}`,
      words: sumWords([item.prompt, ...options, item.explanation]),
      fixedMs: s(item.type === 'choice' ? READING.quizChoice : READING.quizNumeric),
    });
  }

  core.push({
    id: 'self-explain',
    label: 'Kendi kelimelerinle',
    words: countWords(cards.selfExplainPrompt),
    fixedMs: s(READING.selfExplain),
  });
  core.push({
    id: 'sticky',
    label: 'Akılda kalsın',
    words: sumWords(cards.sticky.map((fact) => fact.text)),
    fixedMs: 0,
  });

  // ---- derinleş (formüller yukarıda eklendi; sayfadaki sıraları kapıların sırasıdır)
  for (const m of misconceptions) {
    depth.push({
      id: `misconception:${m.id}`,
      label: `Yanılgı ${m.id}`,
      words: sumWords([m.title, m.claim, m.whyWrong, m.correct]),
      fixedMs: 0,
    });
  }
  for (const app of concept.applications) {
    depth.push({
      id: `application:${app.id}`,
      label: `Gerçek dünya ${app.id}`,
      words: sumWords([app.title, app.description]),
      fixedMs: 0,
    });
  }
  const { worked } = concept;
  depth.push({
    id: 'worked',
    label: 'Çözümlü örnek',
    words: countWords(worked.intro) + worked.steps.reduce((sum, step) => sum + stepWords(step), 0),
    fixedMs: s(READING.workedStepWithFormula * worked.steps.filter((step) => step.latex !== undefined).length),
  });
  depth.push({
    id: 'faded',
    label: 'Sıra sende',
    words: sumWords([worked.faded.prompt, ...worked.faded.fields.map((field) => field.label)]),
    fixedMs: s(READING.fadedField * worked.faded.fields.length),
  });
  depth.push({
    id: 'derivation',
    label: 'Türetim',
    words: concept.derivation.reduce((sum, step) => sum + stepWords(step), 0),
    fixedMs: s(READING.derivationStep * concept.derivation.length),
  });
  depth.push({ id: 'assumptions', label: 'Varsayımlar', words: sumWords(concept.assumptions), fixedMs: 0 });
  depth.push({
    id: 'breaks',
    label: 'Nerede bozulur?',
    words: sumWords(concept.breaks.flatMap((item) => [item.condition, item.why])),
    fixedMs: 0,
  });

  // Derinleş formülleri kapı 4'te türetimden önce durur; listede de orada görünsünler.
  const formulas = depth.filter((part) => part.id.startsWith('formula:'));
  const rest = depth.filter((part) => !part.id.startsWith('formula:'));
  const derivationAt = rest.findIndex((part) => part.id === 'derivation');
  rest.splice(derivationAt, 0, ...formulas);

  return { core: layerOf(core), depth: layerOf(rest) };
}

// ---------------------------------------------------------------- bütçe

/** Saniye, Türkçe yazımla ve en çok bir ondalıkla ("586,4"). */
export function formatSeconds(seconds: number): string {
  return new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 1, useGrouping: false }).format(seconds);
}

const LAYER_NAMES: Record<Layer, string> = { core: 'çekirdek', depth: 'derinleş' };

export interface BudgetResult {
  errors: string[];
  warnings: string[];
}

/**
 * Bütçe denetimi. Bütçeyi aşan katman hatadır ve derlemeyi durdurur; ileti dosyayı, aşımı ve
 * en büyük katkıları söyler. Taslak (`status: draft`) sayfada aynı bulgu yalnızca uyarıdır.
 */
export function checkBudget(time: ReadingTime, page: { file: string; status: string }): BudgetResult {
  const findings: string[] = [];
  for (const layer of ['core', 'depth'] as const) {
    const { seconds, contributors } = time[layer];
    const limit = BUDGET[layer] + (contributors.some(({ id }) => id === 'story') ? BUDGET.story : 0);
    if (seconds <= limit) continue;
    const largest = [...contributors]
      .sort((a, b) => b.seconds - a.seconds)
      .slice(0, TOP_CONTRIBUTORS)
      .map((c) => `${c.label} ${formatSeconds(c.seconds)} s`)
      .join(', ');
    findings.push(
      `${page.file}: ${LAYER_NAMES[layer]} süresi bütçeyi ${formatSeconds(seconds - limit)} s aşıyor ` +
        `(${formatSeconds(seconds)} s; sınır ${limit} s). En büyük katkılar: ${largest}.`,
    );
  }
  return page.status === 'draft'
    ? { errors: [], warnings: findings.map((finding) => `${finding} (Taslak: yalnızca uyarı.)`) }
    : { errors: findings, warnings: [] };
}

