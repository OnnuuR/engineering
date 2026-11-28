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

function replay(s: FsrsScheduler, cardKey: string, enrolledAt: number, events: ReadonlyArray<ReviewEvent>): FsrsCard {
  let card = s.newCard({ now: new Date(enrolledAt), cardId: cardKey });
  let lastTs = enrolledAt;
  for (const event of [...events].sort((a, b) => a.ts - b.ts)) {
    // Saat geri alınmış cihazlarda zaman geriye gidebilir; günlüğü bozmadan ileri sabitle.
    const ts = Math.max(event.ts, lastTs);
    card = s.review({ card, grade: event.grade, now: new Date(ts) }).card;
    lastTs = ts;
  }
  return card;
}

function toState(cardKey: string, card: FsrsCard, hasEvents: boolean, enrolledAt: number): CardState {
  return {
    cardKey,
    // Yeni kart hemen sorulur.
    dueAt: hasEvents ? new Date(card.dueAt).getTime() : enrolledAt,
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
  const at = new Date(Math.max(now, enrolledAt, ...events.map((e) => e.ts)));
  const result = {} as Record<Grade, number>;
  for (const item of s.preview({ card, now: at })) {
    if (isGrade(item.grade)) result[item.grade] = new Date(item.card.dueAt).getTime();
  }
  return result;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** "10 dk", "5 saat", "3 gün", "2 ay" gibi kısa Türkçe süre. */
export function formatInterval(ms: number): string {
  if (ms < MINUTE) return '1 dk içinde';
  if (ms < HOUR) return `${Math.round(ms / MINUTE)} dk`;
  if (ms < DAY) return `${Math.round(ms / HOUR)} saat`;
  const days = ms / DAY;
  if (days < 30) return `${Math.round(days)} gün`;
  if (days < 365) return `${Math.round(days / 30)} ay`;
  return `${(days / 365).toFixed(1).replace('.', ',')} yıl`;
}
