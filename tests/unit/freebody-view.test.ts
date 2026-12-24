import { describe, expect, it } from 'vitest';
import { bodyOf, DROP, HANGER, layoutOf, MARGIN, sceneCuts, segmentOf, SLIDE, type Layout } from '@/components/sims/freebody/geometry';
import { CAPTION_SIZE, captions, labelBox, LABEL_SIZE, placeLabels, signBox } from '@/components/sims/freebody/labels';
import { newtons, readoutRows, stageLabel, verdictOf } from '@/components/sims/freebody/text';
import type { Box, Measure } from '@/components/sims/shared/canvas';
import { solveArm } from '@/lib/physics/arm';
import { COMPLETE, faultOf, FAULTS, freebodySim, parseFreebody, SITES, type Fault, type FreebodyParams } from '@/lib/sim/freebody.sim';
import { STAGES } from '@/components/sims/views';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

const places = Array.from({ length: 15 }, (_, i) => Math.round((0.4 + i * 0.1) * 10) / 10);
const picksList = (() => {
  let list: Array<Record<string, string>> = [{}];
  for (const site of SITES) list = list.flatMap((picks) => ['none', ...site.options.map((o) => o.value)].map((value) => ({ ...picks, [site.id]: value })));
  return list;
})();
const state = (patch: Record<string, string | number | boolean>): FreebodyParams => parseFreebody(freebodySim.normalize({ pull: 6, ...patch }));
/** Bütün ayrılmış durumlar: 240 seçim × 15 yer, tutulurken ve bırakılmışken */
const states = picksList.flatMap((picks) => places.flatMap((d) => [false, true].map((release) => state({ ...picks, d, release }))));

/** Görünümün kutusu: sayfanın 320, 390 ve 430 px telefonda, dar ve geniş tezgâhta verdiği genişlikler */
const box = STAGES.freebody!;
const layouts = [262, 332, 372, 478, 560, 700, 842].map((width) => {
  const rule = width < 520 ? box.compact! : box;
  return layoutOf(width, Math.min(rule.max!, Math.max(rule.min, width * rule.ratio)));
});
const MEASURES: Array<[string, Measure]> = [['geniş yazı', dejavuMeasure], ['dar yazı', narrowMeasure], ['geniş aralık', wideSpacingMeasure]];

const hits = (a: Box, b: Box) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;
/** Doğru parçası kutunun içinden geçiyor mu (okun yarı kalınlığı 1,75 px) */
function crosses(b: Box, from: { x: number; y: number }, to: { x: number; y: number }): boolean {
  for (let i = 0; i <= 40; i++) {
    const [x, y] = [from.x + ((to.x - from.x) * i) / 40, from.y + ((to.y - from.y) * i) / 40];
    if (x > b.left - 1.5 && x < b.right + 1.5 && y > b.top - 1.5 && y < b.bottom + 1.5) return true;
  }
  return false;
}

/** Bir durumun bütün çakışmaları; engeller ürünün listesinden değil çizilen parçalardan kurulur. */
function clashes(l: Layout, p: FreebodyParams, measure: Measure): string[] {
  const body = bodyOf(l, p);
  const labels = [...placeLabels(l, body, newtons, measure), ...captions(l, true, measure)];
  const sign = signBox(l.scene.x + p.d * l.metre, l.scene.y + HANGER);
  const found: string[] = [];
  labels.forEach((label, i) => {
    const b = labelBox(label);
    const name = label.text;
    if (b.left < 1 || b.right > l.width - 1 || b.top < 1 || b.bottom > l.height - 1) found.push(`${name} taşıyor`);
    for (const other of labels.slice(i + 1)) if (hits(b, labelBox(other))) found.push(`${name} ile ${other.text}`);
    for (const m of body.marks) {
      if (m.id === 'm') continue;
      const { from, to } = segmentOf(m);
      if (crosses(b, from, to)) found.push(`${name} ${m.id} okunda`);
    }
    if (crosses(b, body.a, body.b)) found.push(`${name} kolda`);
    if (hits(b, sign)) found.push(`${name} tabelada`);
  });
  for (const m of body.marks) {
    if (m.id === 'm') continue;
    const { from, to } = segmentOf(m);
    for (const end of [from, to]) if (end.x < 2 || end.x > l.width - 2 || end.y < 2 || end.y > l.height - 2) found.push(`${m.id} oku tuvalden taşıyor`);
    if (m.id !== 'pUp' && crosses(sign, from, to)) found.push(`${m.id} oku tabelada`);
  }
  return found;
}

describe('serbest cisim diyagramının çizimi', () => {
  it.each(MEASURES)('%s: 240 seçim, 15 yer, yedi genişlikte yazılar birbirine, oklara, kola ve tabelaya binmez; hiçbir ok taşmaz', (_name, measure) => {
    const found = new Set<string>();
    for (const l of layouts) for (const p of states) for (const text of clashes(l, p, measure)) if (found.size < 12 && ![...found].some((entry) => entry.startsWith(`${l.width}: ${text}`))) found.add(`${l.width}: ${text} ${Object.values(p).join()}`);
    expect([...found]).toEqual([]);
  }, 60_000);

  it('alt simge dışında en küçük yazı 12 px; numaralar sınırın dışında, birbirinden ve tabeladan ayrıdır', () => {
    expect(Math.min(LABEL_SIZE, CAPTION_SIZE)).toBeGreaterThanOrEqual(12);
    for (const l of layouts) {
      for (const d of places) {
        const cuts = sceneCuts(l, d);
        cuts.forEach((a, i) => {
          for (const b of cuts.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.y - b.y), `${l.width} ${d}`).toBeGreaterThan(18);
          expect(Math.abs(a.y - l.scene.y)).toBeGreaterThan(MARGIN + 2);
          expect(a.x + 10, `${l.width}`).toBeLessThan(l.width);
          expect(hits({ left: a.x - 9, right: a.x + 9, top: a.y - 9, bottom: a.y + 9 }, signBox(l.scene.x + d * l.metre, l.scene.y + HANGER))).toBe(false);
        });
      }
    }
  });

  it('oklar pikselle orantılı ve ölçek sabit; T oku halatın çizimiyle aynı eğimde; büyüklüğü bilinmeyen ok aynı boyda', () => {
    for (const l of layouts) {
      for (const d of places) {
        const marks = bodyOf(l, state({ ...COMPLETE, d, release: true })).marks;
        const q = solveArm(d);
        const expected = { ax: q.ax, ay: q.ay, t: q.tension, p: 240, g: 120 };
        expect(Object.fromEntries(marks.map((m) => [m.id, Math.round((m.length / l.newton) * 1e6) / 1e6]))).toEqual(
          Object.fromEntries(Object.entries(expected).map(([id, v]) => [id, Math.round(v * 1e6) / 1e6])),
        );
        const { from, to } = segmentOf(marks.find((m) => m.id === 't')!);
        // Halat (0, 1,5 m)'den (2 m, 0)'a iner.
        expect((from.y - to.y) / (from.x - to.x)).toBeCloseTo(1.5 / 2, 9);
      }
      const held = bodyOf(l, state({ ...COMPLETE })).marks.filter((m) => m.value === null);
      expect(held.map((m) => m.id)).toEqual(['ax', 'ay', 't']);
      expect(new Set(held.map((m) => m.length)).size).toBe(1);
    }
    // Telefonda ana etki: açılış durumunda (d = 1,2 m) T oku en az 60 px.
    expect(340 * layouts[0]!.newton).toBeGreaterThanOrEqual(60);
  });

  it('halatsız kolun boştaki ucu, mafsalsız kolun mafsal ucu, ikisi de yoksa iki ucu iner; yatay bileşensiz kol duvara kayar; öbürleri yerinde kalır', () => {
    const l = layouts[1]!;
    const base = bodyOf(l, state({ ...COMPLETE }));
    const drop = (patch: Record<string, string>) => {
      const { a, b } = bodyOf(l, state({ ...COMPLETE, ...patch, release: true }));
      return [a.x - base.a.x, a.y - base.a.y, b.x - base.b.x, b.y - base.b.y].map(Math.round);
    };
    const [, ropeA, , ropeB] = drop({ rope: 'none' });
    expect([ropeA, ropeB! > 15]).toEqual([0, true]);
    const [, pinA, , pinB] = drop({ pin: 'none' });
    expect([pinA! > 15, pinB]).toEqual([true, 0]);
    for (const loads of [{}, { other: 'none' }, { hang: 'none' }] as Array<Record<string, string>>) {
      expect(drop({ pin: 'none', rope: 'none', ...loads })).toEqual([0, DROP, 0, DROP]);
    }
    expect(verdictOf(state({ ...COMPLETE, pin: 'none', rope: 'none', release: true }), true).why).toMatch(/Kesim 1 ve 2 boş/u);
    expect(drop({ pin: 'up' })).toEqual([-SLIDE, 0, -SLIDE, 0]);
    for (const patch of [{}, { other: 'none' }, { hang: 'none' }, { rope: 'push' }, { pin: 'moment' }] as Array<Record<string, string>>) expect(drop(patch)).toEqual([0, 0, 0, 0]);
  });
});

describe('serbest cisim diyagramının metni', () => {
  const byFault = new Map<Fault | null, FreebodyParams>(states.filter((p) => p.d === 1.2 && p.release).map((p) => [faultOf(p), p]));

  it('ilk bırakışta yalnızca kusurun türü söylenir, kesim ve düğme adı geçmez; ikincisinde kesim ya da neden yazar', () => {
    const first = new Map<string, Set<string>>();
    for (const [fault, p] of byFault) {
      if (!fault) continue;
      const verdict = verdictOf(p, false);
      const kind = FAULTS[fault].kind;
      first.set(kind, (first.get(kind) ?? new Set()).add(verdict.title));
      expect(`${verdict.title} ${verdict.why}`).not.toMatch(/Kesim \d|mafsal|askı|tabela|ağırlı|moment/iu);
      expect(verdictOf(p, true)).not.toEqual(verdict);
    }
    expect([...first].map(([kind, titles]) => [kind, titles.size]).sort()).toEqual([['missing', 1], ['silent', 1], ['wrong', 1]]);
    expect(verdictOf(byFault.get(null)!, false).tone).toBe('ok');
  });

  it('unutulan yükün sayıları: ağırlıksız 240 N, tabelasız 100 N, yüksüz 0 N; gerçekte 340 N', () => {
    const p = (patch: Record<string, string>) => verdictOf(state({ ...COMPLETE, ...patch, release: true }), false).why.replace(/\s/g, ' ');
    expect(p({ other: 'none' })).toContain('halat 240 N çıkar, gerçekte 340 N');
    expect(p({ hang: 'none' })).toContain('halat 100 N çıkar, gerçekte 340 N');
    expect(p({ hang: 'none', other: 'none' })).toContain('halat 0 N çıkar, gerçekte 340 N');
  });

  it('tablo yalnızca doğru diyagram bırakılınca dolar ve her toplam sıfırdır', () => {
    for (const p of states) {
      const rows = readoutRows(p);
      const done = faultOf(p) === null && p.release;
      expect(rows.every((row) => (row.value !== null) === done)).toBe(true);
      if (!done) continue;
      for (const row of rows.slice(3)) {
        const [left, right] = row.value!.replace(/\s/g, '').replace(/N(?:·m)?$/u, '').split('=') as [string, string];
        const terms = left.replaceAll('−', '-').replace(/(?!^)([+-])/g, ' $1').split(' ').map(Number);
        expect(terms.reduce((a, b) => a + b, 0), row.value!).toBe(0);
        expect(right).toBe('0');
      }
    }
  });

  it('özet her kontrolle değişir; kilitliyken kuvvet ve sayı vermez', () => {
    const done = state({ ...COMPLETE, release: true });
    const text = stageLabel(done, false);
    expect(text.replace(/\s/g, ' ')).toContain('Halat 340 N, mafsal yatay 272 N, düşey 156 N.');
    expect(stageLabel(state({ ...COMPLETE, release: true, d: 1.3 }), false)).not.toBe(text);
    for (const site of SITES) expect(stageLabel(state({ ...COMPLETE, [site.id]: 'none' }), false)).not.toBe(stageLabel(state({ ...COMPLETE }), false));
    const pulls = [0, 1, 2, 3, 6].map((pull) => stageLabel(parseFreebody(freebodySim.normalize({ pull })), false));
    expect(new Set(pulls).size).toBe(5);
    expect(stageLabel(done, true)).not.toMatch(/Halat \d|kuvvet/u);
  });
});
