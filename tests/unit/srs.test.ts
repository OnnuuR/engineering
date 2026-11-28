import { describe, expect, it } from 'vitest';
import { buildQueue, groupEvents, type Enrollment } from '@/lib/srs/queue';
import { computeState, formatInterval, isGrade, previewGrades, type ReviewEvent } from '@/lib/srs/scheduler';

const T0 = Date.UTC(2026, 0, 1);
const MIN = 60_000;
const DAY = 24 * 60 * MIN;
const KEY = 'me.fluid-mechanics.bernoulli.bernoulli-equation#f1';

describe('computeState', () => {
  it('yeni kart hemen sorulur', async () => {
    const state = await computeState(KEY, T0, []);
    expect(state).toEqual({ cardKey: KEY, dueAt: T0, reps: 0, lapses: 0, isNew: true });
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
});

describe('buildQueue', () => {
  const enrollments: Enrollment[] = ['f1', 'f2', 'f3'].map((id) => ({
    cardKey: `c#${id}`,
    conceptId: 'c',
    enrolledAt: T0,
  }));

  it('yeni kartların hepsi sıradadır', async () => {
    const queue = await buildQueue(enrollments, [], T0);
    expect(queue.due.map((c) => c.cardKey)).toEqual(['c#f1', 'c#f2', 'c#f3']);
    expect(queue.upcoming).toEqual([]);
    expect(queue.total).toBe(3);
  });

  it('tekrar edilen kart sıradan çıkar, vadesi gelince geri döner', async () => {
    const events: ReviewEvent[] = [{ cardKey: 'c#f1', grade: 3, ts: T0 }];
    const now = await buildQueue(enrollments, events, T0 + MIN);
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
});
