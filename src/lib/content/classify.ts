/**
 * Sınıflandırma alıştırmasının saf çekirdeği. Simülasyonsuz sayfada (Katman C) öğrenci her örnekte tek
 * bir şey seçer: iddia ölçütün hangi sorusunda takılıyor?
 *
 * İçerikte cevabı tek bir alan söyler (`stops`); hüküm ondan türetilir, metin ile hüküm ayrışamaz. Şablon,
 * ada ve içerik doğrulayıcı aynı işlevleri kullanır. Bileşen (`ClassifyLab.svelte`) yalnızca durumu çizer;
 * hak sayısı, sayaç ve kaydın biçimi burada durur ve burada sınanır.
 */
export type Verdict = 'genuine' | 'partial' | 'misattributed';

export interface Criterion {
  id: string;
  title: string;
  /** Cevabı "evet" olan soruyu iddia geçer, "hayır" olanda takılır. */
  question: string;
  /** Bu soruda takılan iddianın hükmü */
  verdict: Exclude<Verdict, 'genuine'>;
}

export interface ClassifyItem {
  id: string;
  title: string;
  claim: string;
  figure: string;
  /** Şemanın sözle anlatımı; cevabı söylemez */
  alt: string;
  /** 1 ve 2 numaralı yerlerin şemadaki adları */
  places: ReadonlyArray<string>;
  /** Hükümden sonra şemaya yazılır: arada ne var? */
  between: string;
  /** İddianın takıldığı sorular; boşsa hiçbirinde takılmaz. Birden çoksa hepsi doğru cevaptır. */
  stops: ReadonlyArray<string>;
  /**
   * Takıldığı sorudan sonra gelen ve cevabı yine "hayır" olan sorular. Doğru cevap değildirler (aranan ilk
   * "hayır"dır), ama öğrenciye cevaplarının "evet" olduğu da söylenemez.
   */
  laterNo: ReadonlyArray<string>;
  /** Her sorunun bu örnekte neden o cevabı aldığı (soru kimliği -> cümle) */
  reasons: Readonly<Record<string, string>>;
  /** Hükümden sonra, hangi doğru cevap verilmiş olursa olsun okunan açıklama */
  why: string;
  see?: string;
}

export interface ClassifyData {
  /** Ön adım: sorulardan önce yapılacak iş */
  before: string;
  /** Bütün sorulardan geçen iddiada yapılacak iş */
  after: string;
  criteria: ReadonlyArray<Criterion>;
  items: ReadonlyArray<ClassifyItem>;
}

type Criteria = ClassifyData['criteria'];
/** Cevabı belirleyen alanlar; işlevler örneğin geri kalanına bağlı değildir. */
type Judged = Pick<ClassifyItem, 'stops'>;

/** "Hiçbirinde takılmaz" seçeneğinin kimliği. */
export const PASSES = 'hicbiri';
/** Örnek başına seçim hakkı: ilki yanlışsa geri bildirimle bir kez daha. */
export const MAX_PICKS = 2;
/** Kayıttaki seçimlerin ayracı; soru kimliğinde geçemez (şema). */
const SEPARATOR = '/';

export const VERDICTS: Readonly<Record<Verdict, { label: string; tone: string }>> = {
  genuine: { label: 'Gerçekten bu ilke', tone: 'tag--ok' },
  partial: { label: 'Kısmen', tone: 'tag--warn' },
  misattributed: { label: 'Yanlış atfedilir', tone: 'tag--bad' },
};

/** Doğru sayılan seçenekler, soruların sırasıyla. */
export function answersOf(criteria: Criteria, item: Judged): string[] {
  if (item.stops.length === 0) return [PASSES];
  return criteria.filter((c) => item.stops.includes(c.id)).map((c) => c.id);
}

/** Sorunun bu örnekteki cevabı; öğrencinin seçiminin doğru olup olmadığından ayrıdır. */
export const replyOf = (item: Pick<ClassifyItem, 'stops' | 'laterNo'>, id: string): 'Evet' | 'Hayır' =>
  item.stops.includes(id) || item.laterNo.includes(id) ? 'Hayır' : 'Evet';

/** Örneğin hükmü. Doğrulayıcı, bir örneğin bütün `stops` sorularının aynı hükmü taşımasını ister. */
export function verdictOf(criteria: Criteria, item: Judged): Verdict {
  return criteria.find((c) => item.stops.includes(c.id))?.verdict ?? 'genuine';
}

/**
 * `first`: ilk seçimde bilindi (yalnızca bu sayılır); `second`: ikinci seçimde bulundu; `missed`: iki
 * seçim de yanlış, cevap gösterilir; `open`: hâlâ hak var.
 */
export type Outcome = 'open' | 'first' | 'second' | 'missed';

export interface Attempt {
  /** Verilen seçimler, sırayla; ilki hiçbir zaman silinmez */
  picks: ReadonlyArray<string>;
  outcome: Outcome;
}

const attemptOf = (picks: ReadonlyArray<string>, answers: ReadonlyArray<string>): Attempt => {
  const hit = picks.findIndex((id) => answers.includes(id));
  if (hit >= 0) return { picks, outcome: hit === 0 ? 'first' : 'second' };
  return { picks, outcome: picks.length >= MAX_PICKS ? 'missed' : 'open' };
};

/** Bir seçim. Bitmiş örnekte, yinelenen ya da tanınmayan seçenekte durum olduğu gibi (aynı nesne) döner. */
export function pick(criteria: Criteria, item: Judged, attempt: Attempt, id: string): Attempt {
  const known = id === PASSES || criteria.some((c) => c.id === id);
  if (attempt.outcome !== 'open' || !known || attempt.picks.includes(id)) return attempt;
  return attemptOf([...attempt.picks, id], answersOf(criteria, item));
}

/** Kayda yazılan biçim: `"enerji/akis"`. */
export const serialize = (attempt: Attempt): string => attempt.picks.join(SEPARATOR);

/** Kayıttan deneme. İçerik değişmiş ya da kayıt bozulmuş olabilir: geçersiz seçimler atılır. */
export function readAttempt(criteria: Criteria, item: Judged, stored: string | undefined): Attempt {
  const start: Attempt = { picks: [], outcome: 'open' };
  return (stored ?? '').split(SEPARATOR).reduce((attempt, id) => pick(criteria, item, attempt, id), start);
}

/** Biten örnek sayısı ve ilk seçimde bilinenler (görev sayacı yalnızca ikincisidir). */
export function tally(attempts: ReadonlyArray<Attempt>): { done: number; first: number } {
  return {
    done: attempts.filter((a) => a.outcome !== 'open').length,
    first: attempts.filter((a) => a.outcome === 'first').length,
  };
}

const ordinal = (criteria: Criteria, id: string): string => `${criteria.findIndex((c) => c.id === id) + 1}.\u00a0soru`;

/**
 * Yanlış seçimden sonraki cümleler: seçilen sorunun bu örnekteki cevabı ve nedeni. Hangi soruya gidileceğini
 * söylemez; söyleseydi örnek, okunmadan bu cümleyi izleyerek bitirilebilirdi. Cevabı "hayır" olan ama ilk
 * "hayır" olmayan soruda bunun ilk olmadığı söylenir: yoksa gerekçe öğrenciyi haklı, işaret haksız çıkarırdı.
 */
export function feedbackOf(criteria: Criteria, item: Pick<ClassifyItem, 'stops' | 'laterNo' | 'reasons'>, id: string): string {
  if (id === PASSES) return 'Üç sorudan en az birinin cevabı “hayır”.';
  const reply = replyOf(item, id) === 'Evet' ? '“evet”' : '“hayır”, ama ilk “hayır” bu değil';
  return `“${criteria.find((c) => c.id === id)?.title}” sorusunun cevabı ${reply}. ${item.reasons[id] ?? ''}`;
}

/**
 * Biten örneğin sonuç cümlesi ve gerekçesi. Birden çok doğru soru varsa öğrencinin bulduğu başa yazılır
 * (bulamadıysa ilki), öbürünün de doğru olduğu söylenir ve bütün gerekçeler soruların sırasıyla verilir.
 */
export function resultOf(
  criteria: Criteria,
  item: Pick<ClassifyItem, 'stops' | 'reasons'>,
  picks: ReadonlyArray<string>,
): { headline: string; reason: string } {
  const answers = answersOf(criteria, item);
  const shown = answers.find((id) => picks.includes(id)) ?? answers[0]!;
  if (shown === PASSES) return { headline: 'Üç sorudan da geçiyor.', reason: '' };
  const others = answers.filter((id) => id !== shown).map((id) => ordinal(criteria, id));
  const also = others.length > 0 ? ` (${others.join(' ve ')} da doğru cevaptır)` : '';
  return { headline: `${ordinal(criteria, shown)}da takılıyor${also}.`, reason: answers.map((id) => item.reasons[id] ?? '').join(' ') };
}
