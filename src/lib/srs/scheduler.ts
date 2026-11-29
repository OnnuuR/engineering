import { DefaultScheduler, Rating, type DefaultSchedulerCard } from 'ts-fsrs';

/**
 * Aralıklı tekrar zamanlaması (FSRS). Kart durumu saklanmaz: her kartın durumu,
 * sadece-ekle (append-only) tekrar günlüğünün baştan oynatılmasıyla hesaplanır.
 * Böylece planlayıcı parametreleri değişirse geçmiş kaybolmaz, veri dışa
 * aktarımı tek tablodur ve eşitleme çakışması olmaz.
 *
 * Belirlenimcilik şarttır (aynı günlük -> aynı durum); bu yüzden aralık
 * bulanıklaştırma (fuzz) kapalıdır.
 */
export const GRADES = [
  { grade: Rating.Again, label: 'Tekrar', hint: 'Hatırlayamadım' },
  { grade: Rating.Hard, label: 'Zor', hint: 'Zorlanarak hatırladım' },
  { grade: Rating.Good, label: 'İyi', hint: 'Hatırladım' },
  { grade: Rating.Easy, label: 'Kolay', hint: 'Anında hatırladım' },
] as const;

export type Grade = (typeof GRADES)[number]['grade'];

export function isGrade(value: unknown): value is Grade {
  return GRADES.some((g) => g.grade === value);
}

export interface ReviewEvent {
  cardKey: string;
  grade: Grade;
  /** Epoch ms */
  ts: number;
}

export interface CardState {
  cardKey: string;
  /** Epoch ms: kartın yeniden sorulacağı an */
  dueAt: number;
  reps: number;
  lapses: number;
  /** Hiç tekrar edilmemiş mi? */
  isNew: boolean;
}

/**
 * Model sürümü açıkça sabitlenir. Kütüphanenin varsayılanı ileride değişirse,
 * günlük baştan oynatıldığı için herkesin kartları sessizce yeniden zamanlanırdı;
 * sürüm değişikliği bilinçli bir karar (ve bir ADR) olmalı.
 */
const FSRS_VERSION = 'FSRS-7';

type FsrsScheduler = DefaultScheduler<typeof FSRS_VERSION>;
type FsrsCard = DefaultSchedulerCard<typeof FSRS_VERSION>;

let schedulerPromise: Promise<FsrsScheduler> | null = null;

function scheduler(): Promise<FsrsScheduler> {
  schedulerPromise ??= DefaultScheduler({ version: FSRS_VERSION, enableFuzz: false });
  return schedulerPromise;
}

/**
 * Yeni tekrar kaydının zaman damgası: kartın günlüğündeki son kayıttan hep ileridedir.
 * Günlük zaman damgasına göre oynatılır (bkz. `replay`); kart ekrandayken cihazın saati
 * geri alınırsa `now` önceki kaydın gerisine düşer ve öğrencinin son cevabı
 * öncekilerden önce oynatılırdı.
 */
export function nextReviewTs(history: ReadonlyArray<ReviewEvent>, now: number): number {
  return history.reduce((ts, event) => Math.max(ts, event.ts + 1), now);
}

function replay(s: FsrsScheduler, cardKey: string, enrolledAt: number, events: ReadonlyArray<ReviewEvent>): FsrsCard {
  let card = s.newCard({ now: new Date(enrolledAt), cardId: cardKey });
  let lastTs = enrolledAt;
  // Sıra zaman damgasından gelir, girdi sırasından değil: aynı günlük hangi sırayla okunursa
  // okunsun aynı durumu verir. Damgaların kart içinde artması yazarken sağlanır (`nextReviewTs`).
  for (const event of [...events].sort((a, b) => a.ts - b.ts)) {
    // Kayıt anından önce damgalanmış tekrar (saat geri alınmış) kayıt anına sabitlenir;
    // FSRS geçen süreyi eksi göremez.
    const ts = Math.max(event.ts, lastTs);
    card = s.review({ card, grade: event.grade, now: new Date(ts) }).card;
    lastTs = ts;
  }
  return card;
}

/**
 * Yeni kartın ilk tekrarına kadar geçen süre. Kart quizin hemen ardından eklenir; o an verilen
 * not hafızayı değil az önce okunanı ölçer, ama ilk aralığı o belirler ("Kolay" kartı yaklaşık
 * iki ay sonraya atar). Quiz aynı günün geri çağırması sayılır, ilk tekrar ertesi güne kalır.
 * 24 değil 20 saat: ertesi gün aynı saatten biraz önce oturan öğrencinin kartları da hazır olur.
 */
export const FIRST_REVIEW_DELAY_MS = 20 * 60 * 60_000;

function toState(cardKey: string, card: FsrsCard, hasEvents: boolean, enrolledAt: number): CardState {
  return {
    cardKey,
    dueAt: hasEvents ? new Date(card.dueAt).getTime() : enrolledAt + FIRST_REVIEW_DELAY_MS,
    reps: card.reps,
    lapses: card.lapses,
    isNew: !hasEvents,
  };
}

/** Günlükten kartın güncel durumunu hesaplar. */
export async function computeState(
  cardKey: string,
  enrolledAt: number,
  events: ReadonlyArray<ReviewEvent>,
): Promise<CardState> {
  const s = await scheduler();
  return toState(cardKey, replay(s, cardKey, enrolledAt, events), events.length > 0, enrolledAt);
}

/** Her not için kartın bir sonraki tekrar zamanı (düğmelerde "3 gün" gibi göstermek için). */
export async function previewGrades(
  cardKey: string,
  enrolledAt: number,
  events: ReadonlyArray<ReviewEvent>,
  now: number,
): Promise<Record<Grade, number>> {
  const s = await scheduler();
  const card = replay(s, cardKey, enrolledAt, events);
  // Not verilirse kaydın alacağı damgayla aynı an: önizleme ile gerçek sonuç ayrışmaz.
  const at = new Date(Math.max(nextReviewTs(events, now), enrolledAt));
  const result = {} as Record<Grade, number>;
  for (const item of s.preview({ card, now: at })) {
    if (isGrade(item.grade)) result[item.grade] = new Date(item.card.dueAt).getTime();
  }
  return result;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const YEAR = 365 * DAY;
const MONTH = YEAR / 12;

/**
 * "10 dk", "5 saat", "3 gün", "2 ay" gibi kısa Türkçe süre. Birim yuvarlanmış değere
 * göre seçilir: 59,7 dakika "60 dk" değil "1 saat", 29,6 gün "30 gün" değil "1 ay" olur.
 */
export function formatInterval(ms: number): string {
  if (ms < MINUTE) return '1 dk içinde';
  const minutes = Math.round(ms / MINUTE);
  if (minutes < 60) return `${minutes} dk`;
  const hours = Math.round(ms / HOUR);
  if (hours < 24) return `${hours} saat`;
  const days = Math.round(ms / DAY);
  if (days < 30) return `${days} gün`;
  const months = Math.round(ms / MONTH);
  if (months < 12) return `${months} ay`;
  return `${(ms / YEAR).toFixed(1).replace('.', ',')} yıl`;
}

/**
 * Not düğmesindeki süre: "5 gün sonra". Tek başına "5 gün" neyin süresi olduğunu söylemez;
 * "sonra" ile kartın o kadar zaman sonra yeniden sorulacağı okunur.
 */
export function formatAfter(ms: number): string {
  return ms < MINUTE ? formatInterval(ms) : `${formatInterval(ms)} sonra`;
}

/**
 * Bir kartın ne zaman hazır olacağı, cümle içinde: "bir dakika içinde", "yaklaşık 5 gün sonra".
 * Bir dakikadan kısa süre ayrı söylenir; `formatInterval` orada süre değil hazır bir ifade
 * ("1 dk içinde") döndürdüğü için "sonra" ile birleşmez.
 */
export function formatDueIn(ms: number): string {
  return ms < MINUTE ? 'bir dakika içinde' : `yaklaşık ${formatInterval(ms)} sonra`;
}
