import { describe, expect, it } from 'vitest';
import { AUTO_REFRESH_MAX_MS, autoRefreshDelay, buildQueue, groupEvents, type Enrollment } from '@/lib/srs/queue';
import {
  FIRST_REVIEW_DELAY_MS,
  computeState,
  formatAfter,
  formatDueIn,
  formatInterval,
  isGrade,
  nextReviewTs,
  previewGrades,
  type ReviewEvent,
} from '@/lib/srs/scheduler';

const T0 = Date.UTC(2026, 0, 1);
const MIN = 60_000;
const DAY = 24 * 60 * MIN;
const KEY = 'me.fluid-mechanics.bernoulli.bernoulli-equation#f1';

describe('computeState', () => {
  it('yeni kartın ilk tekrarı kayıttan yaklaşık 20 saat sonradır, kayıt anında değil', async () => {
    const state = await computeState(KEY, T0, []);
    expect(state).toEqual({ cardKey: KEY, dueAt: T0 + FIRST_REVIEW_DELAY_MS, reps: 0, lapses: 0, isNew: true });
    expect(FIRST_REVIEW_DELAY_MS).toBe(20 * 60 * MIN);
    // Kart ekleme onayındaki "yaklaşık 20 saat sonra" (Quiz.svelte) bu sabitle aynı şeyi söyler.
    expect(formatDueIn(FIRST_REVIEW_DELAY_MS)).toBe('yaklaşık 20 saat sonra');
  });

  it('ilk tekrar ertelense de ilk notun sonucu notun verildiği andan ölçülür', async () => {
    const at = T0 + FIRST_REVIEW_DELAY_MS;
    const good = await computeState(KEY, T0, [{ cardKey: KEY, grade: 3, ts: at }]);
    expect(good.dueAt - at).toBeGreaterThan(DAY);
    const again = await computeState(KEY, T0, [{ cardKey: KEY, grade: 1, ts: at }]);
    expect(again.dueAt - at).toBe(MIN);
  });

  it('"İyi" notu kartı günler sonraya, "Tekrar" dakikalar sonraya erteler', async () => {
    const good = await computeState(KEY, T0, [{ cardKey: KEY, grade: 3, ts: T0 }]);
    expect(good.isNew).toBe(false);
    expect(good.reps).toBe(1);
    expect(good.dueAt - T0).toBeGreaterThan(DAY);

    const again = await computeState(KEY, T0, [{ cardKey: KEY, grade: 1, ts: T0 }]);
    expect(again.dueAt - T0).toBeLessThan(30 * MIN);
  });

  it('art arda başarılı tekrarlar aralığı uzatır', async () => {
    const first = await computeState(KEY, T0, [{ cardKey: KEY, grade: 3, ts: T0 }]);
    const second = await computeState(KEY, T0, [
      { cardKey: KEY, grade: 3, ts: T0 },
      { cardKey: KEY, grade: 3, ts: first.dueAt },
    ]);
    expect(second.dueAt - first.dueAt).toBeGreaterThan(first.dueAt - T0);
  });

  it('unutma (lapse) sayılır ve aralığı kısaltır', async () => {
    const first = await computeState(KEY, T0, [{ cardKey: KEY, grade: 3, ts: T0 }]);
    const lapsed = await computeState(KEY, T0, [
      { cardKey: KEY, grade: 3, ts: T0 },
      { cardKey: KEY, grade: 1, ts: first.dueAt },
    ]);
    expect(lapsed.lapses).toBe(1);
    expect(lapsed.dueAt - first.dueAt).toBeLessThan(DAY);
  });

  it('belirlenimcidir: aynı günlük, sırası karışık olsa da aynı durumu verir', async () => {
    const events: ReviewEvent[] = [
      { cardKey: KEY, grade: 3, ts: T0 },
      { cardKey: KEY, grade: 2, ts: T0 + 5 * DAY },
      { cardKey: KEY, grade: 4, ts: T0 + 20 * DAY },
    ];
    const a = await computeState(KEY, T0, events);
    const b = await computeState(KEY, T0, [...events].reverse());
    expect(b).toEqual(a);
  });

  it('saat geri alınmışsa (kayıttan önceki zaman damgası) çökmez', async () => {
    const state = await computeState(KEY, T0, [{ cardKey: KEY, grade: 3, ts: T0 - DAY }]);
    expect(state.reps).toBe(1);
    expect(state.dueAt).toBeGreaterThan(T0);
  });
});

describe('nextReviewTs', () => {
  const at = (ts: number): ReviewEvent => ({ cardKey: KEY, grade: 3, ts });

  it('saat ilerideyse şimdiki zamanı verir', () => {
    expect(nextReviewTs([], T0)).toBe(T0);
    expect(nextReviewTs([at(T0), at(T0 + DAY)], T0 + 2 * DAY)).toBe(T0 + 2 * DAY);
  });

  it('saat geri alınmışsa kartın son kaydının hemen sonrasını verir (günlük sırası karışık olsa da)', () => {
    expect(nextReviewTs([at(T0 + 10 * DAY), at(T0)], T0 + 5 * DAY)).toBe(T0 + 10 * DAY + 1);
    expect(nextReviewTs([at(T0)], T0)).toBe(T0 + 1);
  });

  it('saat geri alınsa da öğrencinin son cevabı en son oynatılır', async () => {
    const earlier: ReviewEvent[] = [
      { cardKey: KEY, grade: 3, ts: T0 },
      { cardKey: KEY, grade: 3, ts: T0 + 10 * DAY },
    ];
    // Kart ekrandayken saat beş gün geri alındı ve öğrenci "Tekrar" dedi.
    const clock = T0 + 5 * DAY;
    const again: ReviewEvent = { cardKey: KEY, grade: 1, ts: nextReviewTs(earlier, clock) };
    const state = await computeState(KEY, T0, [...earlier, again]);
    expect(state.lapses).toBe(1);
    // Son cevap "Tekrar": kart dakikalar içinde geri gelir, ikinci "İyi"nin günler sonrasına kalmaz.
    expect(state.dueAt - again.ts).toBeLessThan(30 * MIN);

    // Damga saatten olduğu gibi alınsaydı "Tekrar", ikinci "İyi"den önce oynatılır ve kart
    // son cevap "İyi" imiş gibi günler sonraya kalırdı.
    const naive = await computeState(KEY, T0, [...earlier, { ...again, ts: clock }]);
    expect(naive.dueAt - state.dueAt).toBeGreaterThan(12 * 60 * MIN);
  });
});

describe('previewGrades', () => {
  it('dört not için artan sırada tarih verir', async () => {
    const preview = await previewGrades(KEY, T0, [], T0);
    expect(Object.keys(preview).map(Number).sort()).toEqual([1, 2, 3, 4]);
    expect(preview[1]).toBeLessThan(preview[2]);
    expect(preview[2]).toBeLessThan(preview[3]);
    expect(preview[3]).toBeLessThan(preview[4]);
    expect(preview[1]).toBeGreaterThanOrEqual(T0);
  });

  it('önizleme, gerçekten verilen notun sonucuyla aynıdır', async () => {
    const preview = await previewGrades(KEY, T0, [], T0);
    const actual = await computeState(KEY, T0, [{ cardKey: KEY, grade: 3, ts: T0 }]);
    expect(preview[3]).toBe(actual.dueAt);
  });

  it('saat geri alınmışken de önizleme, kaydın alacağı damgayla hesaplanır', async () => {
    const history: ReviewEvent[] = [{ cardKey: KEY, grade: 3, ts: T0 + 10 * DAY }];
    const clock = T0 + 5 * DAY;
    const preview = await previewGrades(KEY, T0, history, clock);
    const again: ReviewEvent = { cardKey: KEY, grade: 1, ts: nextReviewTs(history, clock) };
    const actual = await computeState(KEY, T0, [...history, again]);
    expect(preview[1]).toBe(actual.dueAt);
  });
});

describe('buildQueue', () => {
  const enrollments: Enrollment[] = ['f1', 'f2', 'f3'].map((id) => ({
    cardKey: `c#${id}`,
    conceptId: 'c',
    enrolledAt: T0,
  }));

  it('yeni kartlar eklendiği gün sıraya girmez; ilk tekrar süresi dolunca hepsi sıradadır', async () => {
    const sameDay = await buildQueue(enrollments, [], T0 + 5 * MIN);
    expect(sameDay.due).toEqual([]);
    expect(sameDay.upcoming.map((c) => c.cardKey)).toEqual(['c#f1', 'c#f2', 'c#f3']);
    expect(sameDay.total).toBe(3);

    const queue = await buildQueue(enrollments, [], T0 + FIRST_REVIEW_DELAY_MS);
    expect(queue.due.map((c) => c.cardKey)).toEqual(['c#f1', 'c#f2', 'c#f3']);
    expect(queue.upcoming).toEqual([]);
    expect(queue.total).toBe(3);
  });

  it('tekrar edilen kart sıradan çıkar, vadesi gelince geri döner', async () => {
    const events: ReviewEvent[] = [{ cardKey: 'c#f1', grade: 3, ts: T0 + DAY }];
    const now = await buildQueue(enrollments, events, T0 + DAY + MIN);
    expect(now.due.map((c) => c.cardKey)).toEqual(['c#f2', 'c#f3']);
    expect(now.upcoming.map((c) => c.cardKey)).toEqual(['c#f1']);

    const later = await buildQueue(enrollments, events, (now.upcoming[0]?.dueAt ?? 0) + 1);
    expect(later.due).toHaveLength(3);
    // En çok geciken (hiç çalışılmamış) kartlar önce gelir
    expect(later.due.at(-1)?.cardKey).toBe('c#f1');
  });

  it('boş kuyruk', async () => {
    expect(await buildQueue([], [], T0)).toEqual({ due: [], upcoming: [], total: 0 });
  });
});

describe('autoRefreshDelay', () => {
  it('yakın vadeyi olduğu gibi bekler', () => {
    expect(autoRefreshDelay(T0 + MIN, T0)).toBe(MIN);
  });

  it('vadesi geçmiş kart için beklemez', () => {
    expect(autoRefreshDelay(T0 - DAY, T0)).toBe(0);
  });

  it('uzak vadede en çok bir saat bekler: setTimeout 2^31 ms üstünü hemen ateşler', () => {
    expect(AUTO_REFRESH_MAX_MS).toBe(60 * MIN);
    // 40 gün 2^31 ms'yi aşar; kırpılmasaydı zamanlayıcı durmadan yeniden kurulurdu.
    expect(40 * DAY).toBeGreaterThan(2 ** 31);
    expect(autoRefreshDelay(T0 + 40 * DAY, T0)).toBe(AUTO_REFRESH_MAX_MS);
    expect(autoRefreshDelay(T0 + 2 * 60 * MIN, T0)).toBe(AUTO_REFRESH_MAX_MS);
  });
});

describe('yardımcılar', () => {
  it('groupEvents kart bazında gruplar', () => {
    const grouped = groupEvents([
      { cardKey: 'a', grade: 3, ts: 1 },
      { cardKey: 'b', grade: 1, ts: 2 },
      { cardKey: 'a', grade: 4, ts: 3 },
    ]);
    expect(grouped.get('a')).toHaveLength(2);
    expect(grouped.get('b')).toHaveLength(1);
  });

  it('isGrade yalnızca 1-4 kabul eder', () => {
    expect([1, 2, 3, 4].every(isGrade)).toBe(true);
    expect([0, 5, '3', null].some(isGrade)).toBe(false);
  });

  it('formatInterval', () => {
    expect(formatInterval(10_000)).toBe('1 dk içinde');
    expect(formatInterval(10 * MIN)).toBe('10 dk');
    expect(formatInterval(5 * 60 * MIN)).toBe('5 saat');
    expect(formatInterval(3 * DAY)).toBe('3 gün');
    expect(formatInterval(60 * DAY)).toBe('2 ay');
    expect(formatInterval(730 * DAY)).toBe('2,0 yıl');
  });

  it('formatInterval birimi yuvarlanmış değere göre seçer: "60 dk", "24 saat", "30 gün", "12 ay" yazmaz', () => {
    expect(formatInterval(89_000)).toBe('1 dk');
    expect(formatInterval(59.4 * MIN)).toBe('59 dk');
    expect(formatInterval(59.7 * MIN)).toBe('1 saat');
    expect(formatInterval(23.4 * 60 * MIN)).toBe('23 saat');
    expect(formatInterval(23.6 * 60 * MIN)).toBe('1 gün');
    expect(formatInterval(29.4 * DAY)).toBe('29 gün');
    expect(formatInterval(29.6 * DAY)).toBe('1 ay');
    expect(formatInterval(345 * DAY)).toBe('11 ay');
    expect(formatInterval(364.9 * DAY)).toBe('1,0 yıl');
  });

  it('formatAfter not düğmesindeki süreyi "… sonra" diye verir; bir dakikadan kısası "sonra" almaz', () => {
    expect(formatAfter(MIN)).toBe('1 dk sonra');
    expect(formatAfter(14 * 60 * MIN)).toBe('14 saat sonra');
    expect(formatAfter(5 * DAY)).toBe('5 gün sonra');
    expect(formatAfter(60 * DAY)).toBe('2 ay sonra');
    expect(formatAfter(30_000)).toBe('1 dk içinde');
  });

  it('formatDueIn cümleye oturur: bir dakikadan kısa süre "sonra" ile birleşmez', () => {
    expect(formatDueIn(30_000)).toBe('bir dakika içinde');
    // Vadesi geçmiş ama ekran henüz yenilenmemiş kart
    expect(formatDueIn(-5_000)).toBe('bir dakika içinde');
    expect(formatDueIn(10 * MIN)).toBe('yaklaşık 10 dk sonra');
    expect(formatDueIn(5 * DAY)).toBe('yaklaşık 5 gün sonra');
    for (const ms of [0, 59_999, 60_000, 90_000, 3 * DAY]) expect(formatDueIn(ms)).not.toMatch(/içinde sonra/);
  });
});
