import { describe, expect, it } from 'vitest';
import { BOLT, layoutOf, PLATE_INSET, REACTION_ARC, sceneOf, turnArc, type Layout } from '@/components/sims/couple/geometry';
import { GLYPH, labelBox, lockedLabels, placeLabels } from '@/components/sims/couple/labels';
import { HIDDEN, LEGEND, readoutRows, rowTexts, stageLabel } from '@/components/sims/couple/text';
import type { Box, Measure } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { STAGES } from '@/components/sims/views';
import type { Plate } from '@/lib/physics/couple';
import { coupleSim } from '@/lib/sim/couple.sim';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

const steps = (min: number, count: number, step: number) => Array.from({ length: count }, (_, i) => Math.round((min + i * step) * 100) / 100);
const PLACES = steps(-0.6, 25, 0.05);
const ARMS = steps(0.2, 5, 0.1);
const GRID: Plate[] = PLACES.flatMap((x) => ARMS.flatMap((d) => [true, false].map((pair) => ({ x, d, pair }))));
const solve = (plate: Plate) => coupleSim.solve({ ...plate });
/** Elle: sağdaki 50 N yukarı, soldaki 50 N aşağı; saat yönünün tersi artı. */
const byHand = ({ x, d, pair }: Plate) => {
  const right = 50 * (d / 2 - x);
  const left = pair ? 50 * (d / 2 + x) : 0;
  return { right, left, total: right + left };
};
const signOf = (value: number) => (Math.abs(value) < 1e-9 ? 0 : Math.sign(value));

/** 262: 320 px telefon; 332: 390 px; 519/520: eşiğin iki yanı; 842: 1280 px */
const LAYOUTS = [262, 332, 372, 519, 520, 700, 842].map((width) => layoutOf(width, Math.floor(stageBoxHeight(STAGES.couple!, width))));
const MEASURES: Array<[string, Measure]> = [['geniş yazı', dejavuMeasure], ['dar yazı', narrowMeasure], ['geniş aralık', wideSpacingMeasure]];
const plain = (text: string) => text.replace(/\s/g, ' ');

const hits = (a: Box, b: Box, slack = 0.5) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > slack && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > slack;
/** Çizilen parçalar, ürünün yerleşim listesinden bağımsız kurulur: oklar (uçları 11 px geniş), levha, şeritler, toplam. */
function obstacles(l: Layout, p: Plate): Array<{ name: string; box: Box }> {
  const at = (x: number) => l.width / 2 + x * l.metre;
  const force = 50 * l.newton;
  const arrow = (x: number, top: number): Box => ({ left: x - 5.5, right: x + 5.5, top, bottom: top + force });
  const between = (a: number, b: number, top: number): Box => ({ left: Math.min(a, b), right: Math.max(a, b), top, bottom: top + force });
  const [line, bolt] = [at(p.d / 2), at(p.x)];
  const above = l.plate.top - force;
  return [
    { name: 'sağ ok', box: arrow(line, above) },
    { name: p.pair ? 'sol ok' : 'karşı kuvvet', box: arrow(p.pair ? at(-p.d / 2) : bolt, l.plate.bottom) },
    { name: 'levha', box: { left: 0, right: l.width, top: l.plate.top, bottom: l.plate.bottom } },
    { name: 'üst kat', box: between(line, bolt, above) },
    { name: 'alt kat', box: p.pair ? between(at(-p.d / 2), bolt, l.plate.bottom) : between(bolt, bolt, l.plate.bottom) },
    { name: 'toplam', box: { left: 0, right: l.width, top: l.total.top, bottom: l.total.bottom } },
  ];
}

function clashes(l: Layout, p: Plate, measure: Measure): string[] {
  const labels = placeLabels(l, sceneOf(l, p), rowTexts(solve(p)), measure);
  const parts = obstacles(l, p);
  const found: string[] = [];
  labels.forEach((label, i) => {
    const box = labelBox(label);
    if (box.left < 2 || box.right > l.width - 2 || box.top < 2 || box.bottom > l.height - 2) found.push(`${label.id} taşıyor`);
    if (label.size < 12) found.push(`${label.id} küçük`);
    for (const other of labels.slice(i + 1)) if (hits(box, labelBox(other))) found.push(`${label.id} ile ${other.id}`);
    for (const part of parts) {
      // İşaret kendi şeridinin, F·d toplam çubuğunun içindedir.
      if (label.id === 'sign-right' && part.name === 'üst kat') continue;
      if (label.id === 'sign-left' && part.name === 'alt kat') continue;
      if (label.id === 'product' && part.name === 'toplam') continue;
      if (hits(box, part.box)) found.push(`${label.id} ${part.name} üstünde`);
    }
  });
  return found;
}

describe('moment ve kuvvet çifti: yerleşim', () => {
  it.each(MEASURES)('%s: 250 durum, yedi genişlikte yazılar birbirine, oklara, levhaya, şeritlere ve toplam çubuğuna binmez; taşmaz', (_name, measure) => {
    const found = new Set<string>();
    for (const l of LAYOUTS) for (const p of GRID) for (const text of clashes(l, p, measure)) if (found.size < 12) found.add(`${l.width}: ${text} ${JSON.stringify(p)}`);
    expect([...found]).toEqual([]);
  });

  it('uçtaki cıvata, altıgeni ve karşı momentin yayı levhanın içindedir; ana etki telefonda en az 60, 320 px ekranda en az 48 px', () => {
    for (const l of LAYOUTS) {
      for (const x of [-0.6, 0.6]) {
        const { bolt } = sceneOf(l, { x, d: 0.4, pair: true });
        expect(Math.min(bolt.x, l.width - bolt.x) - Math.max(BOLT, REACTION_ARC + 1.5)).toBeGreaterThanOrEqual(PLATE_INSET);
      }
      expect((l.plate.bottom - l.plate.top) / 2).toBeGreaterThan(REACTION_ARC + 1.5);
    }
    // Gösteri cıvatayı 0,6 m taşır; soldaki şerit o kadar uzar.
    expect(0.6 * LAYOUTS[1]!.metre).toBeGreaterThanOrEqual(60);
    expect(0.6 * LAYOUTS[0]!.metre).toBeGreaterThanOrEqual(48);
  });
});

describe('moment ve kuvvet çifti: çizim', () => {
  it('her şeridin eni kol, boyu kuvvet okunun boyudur; şeritlerin ve toplam çubuğunun alanı aynı ölçekte momenttir, işareti momentin işareti', () => {
    const wrong: string[] = [];
    for (const l of LAYOUTS) {
      const perMoment = l.metre * l.newton;
      const area = (box: Box) => (box.right - box.left) * (box.bottom - box.top);
      for (const p of GRID) {
        const scene = sceneOf(l, p);
        const hand = byHand(p);
        const strips = Object.fromEntries(scene.strips.map((strip) => [strip.id, strip]));
        const expected = [['right', strips.right!, hand.right], ...(p.pair ? [['left', strips.left!, hand.left] as const] : []), ['total', scene.total, hand.total]] as const;
        for (const [id, box, moment] of expected) {
          if (Math.abs(area(box) - Math.abs(moment) * perMoment) > 1e-6 * perMoment || box.sign !== signOf(moment)) wrong.push(`${l.width} ${id} ${JSON.stringify(p)}`);
          if (Math.abs(box.bottom - box.top - scene.marks[0]!.length) > 1e-9) wrong.push(`${l.width} ${id} boyu ${JSON.stringify(p)}`);
        }
        if (Object.keys(strips).length !== (p.pair ? 2 : 1)) wrong.push(`${l.width} şerit sayısı ${JSON.stringify(p)}`);
        // Şerit, etki çizgisi ile cıvatanın arasındadır.
        const at = (x: number) => l.width / 2 + x * l.metre;
        for (const [strip, line] of [[strips.right!, p.d / 2], [strips.left, -p.d / 2]] as const) {
          if (strip && (Math.abs(strip.line - at(line)) > 1e-6 || Math.abs(strip.bolt - at(p.x)) > 1e-6)) wrong.push(`${l.width} ${strip.id} yeri ${JSON.stringify(p)}`);
        }
      }
    }
    expect(wrong.slice(0, 8)).toEqual([]);
  });

  it('çiftte cıvata gezerken toplam çubuğu kıpırdamaz ve iki çizginin tam arasındadır; tek kuvvette cıvatayla değişir', () => {
    for (const l of LAYOUTS) {
      for (const d of ARMS) {
        const bars = PLACES.map((x) => sceneOf(l, { x, d, pair: true }).total);
        for (const bar of bars) {
          expect(bar.left).toBeCloseTo(l.width / 2 - (d / 2) * l.metre, 6);
          expect(bar.right).toBeCloseTo(l.width / 2 + (d / 2) * l.metre, 6);
        }
        const single = PLACES.map((x) => sceneOf(l, { x, d, pair: false }).total);
        expect(new Set(single.map((bar) => (bar.sign * (bar.right - bar.left)).toFixed(3))).size).toBe(PLACES.length);
      }
    }
  });

  it('düşülen parça yalnızca cıvata çizgilerin dışındayken vardır: eksi şeridin altındadır, toplam çubuğuyla birlikte artı şeridi tamamlar', () => {
    const l = LAYOUTS[1]!;
    for (const p of GRID) {
      const { cancelled, strips, total } = sceneOf(l, p);
      const outside = p.pair && Math.abs(p.x) > p.d / 2 + 1e-9;
      expect(cancelled !== null, JSON.stringify(p)).toBe(outside);
      if (!cancelled) continue;
      const [minus, plus] = [strips.find((strip) => strip.sign < 0)!, strips.find((strip) => strip.sign > 0)!];
      expect([cancelled.left, cancelled.right]).toEqual([minus.left, minus.right]);
      expect(Math.min(cancelled.left, total.left)).toBeCloseTo(plus.left, 6);
      expect(Math.max(cancelled.right, total.right)).toBeCloseTo(plus.right, 6);
      expect(cancelled.right - cancelled.left + total.right - total.left).toBeCloseTo(plus.right - plus.left, 6);
    }
  });

  it('sağdaki ok yukarı, soldaki aşağı bakar; tek kuvvette soldaki yerine cıvatada aşağı bakan karşı kuvvet çizilir; ok boyları eşit', () => {
    for (const p of GRID) {
      const scene = sceneOf(LAYOUTS[1]!, p);
      expect(scene.marks.map(({ id, uy }) => [id, uy]), JSON.stringify(p)).toEqual([['right', -1], [p.pair ? 'left' : 'reaction', 1]]);
      expect(scene.marks[1]!.length).toBe(scene.marks[0]!.length);
      if (!p.pair) expect(scene.marks[1]!.at.x).toBe(scene.bolt.x);
      // Cıvatanın karşı momenti toplamın tersidir.
      expect(scene.reaction + signOf(byHand(p).total), JSON.stringify(p)).toBe(0);
    }
  });

  it('dönme yayı ekranda gerçekten işaretinin yönünde döner ve ucu ileriyi gösterir', () => {
    /** SVG yayının dönüşü [derece], saat yönünün tersi artı: uç noktalardan ve bayraklardan, ürünün açılarına bakmadan */
    const spin = (d: string, c: { x: number; y: number }) => {
      const [, x1, y1, , , , , sweep, x2, y2] = /^M([\d.-]+) ([\d.-]+)A([\d.-]+) ([\d.-]+) ([01]) ([01]) ([01]) ([\d.-]+) ([\d.-]+)$/.exec(d)!.map(Number) as number[];
      const angle = (x: number, y: number) => (Math.atan2(-(y - c.y), x - c.x) * 180) / Math.PI;
      const turned = angle(x2!, y2!) - angle(x1!, y1!);
      return sweep === 1 ? -((((-turned % 360) + 360) % 360)) : ((turned % 360) + 360) % 360;
    };
    for (const [r, head] of [[GLYPH, 6], [REACTION_ARC, 10]] as const) {
      const c = { x: 40, y: 50 };
      for (const sign of [1, -1] as const) {
        const { arc, head: [tip, a, b] } = turnArc(c, r, sign, head);
        expect(spin(arc, c)).toBeCloseTo(sign * 270, 0);
        // Uç üsttedir: tersine dönüşte sola, saat yönünde sağa bakar.
        const base = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        expect(Math.sign(tip.x - base.x)).toBe(-sign);
        expect(base.y).toBeLessThan(c.y - r * 0.9);
      }
    }
  });

  it('satırlardaki ve toplamdaki yayın ve işaretin yönü momentin işaretidir; sıfır momentte yay yoktur', () => {
    for (const p of GRID) {
      const hand = byHand(p);
      const labels = new Map(placeLabels(LAYOUTS[6]!, sceneOf(LAYOUTS[6]!, p), rowTexts(solve(p)), dejavuMeasure).map((label) => [label.id, label]));
      const turns = { right: hand.right, total: hand.total, ...(p.pair ? { left: hand.left } : {}) };
      for (const [id, moment] of Object.entries(turns)) expect(labels.get(id as 'right')!.turn?.sign ?? 0, `${id} ${JSON.stringify(p)}`).toBe(signOf(moment));
      for (const [id, moment] of [['sign-right', hand.right], ['sign-left', hand.left]] as const) {
        if (labels.has(id)) expect(labels.get(id)!.text, JSON.stringify(p)).toBe(moment > 0 ? '+' : '−');
      }
      expect(labels.has('product')).toBe(p.pair);
    }
  });

  it('kilitli çizimin yazısı yalnızca kuvvetlerin adıdır', () => {
    for (const p of GRID) {
      const labels = lockedLabels(placeLabels(LAYOUTS[1]!, sceneOf(LAYOUTS[1]!, p), rowTexts(solve(p)), dejavuMeasure));
      expect(new Set(labels.map(({ text }) => text))).toEqual(new Set(['F']));
    }
  });
});

describe('moment ve kuvvet çifti: metin', () => {
  const at = (x: number, d = 0.4, pair = true): Plate => ({ x, d, pair });
  const rowsOf = (p: Plate) => Object.values(rowTexts(solve(p))).map(([text]) => plain(text));
  const table = (p: Plate, locked = false) => readoutRows(p, solve(p), locked).map(({ name, force, way, arm, moment }) => [name, force, way, arm, moment].map(plain).join('|'));

  it('satırlar kuvvet × kol = moment, toplam işaretli toplamadır (elle yazılmış)', () => {
    expect(rowsOf(at(0))).toEqual(['50 N × 0,20 m = 10 N·m', '50 N × 0,20 m = 10 N·m', 'M = 10 + 10 = 20 N·m']);
    expect(rowsOf(at(0.6))).toEqual(['50 N × 0,40 m = 20 N·m', '50 N × 0,80 m = 40 N·m', 'M = −20 + 40 = 20 N·m']);
    expect(rowsOf(at(-0.6, 0.6))).toEqual(['50 N × 0,90 m = 45 N·m', '50 N × 0,30 m = 15 N·m', 'M = 45 − 15 = 30 N·m']);
    expect(rowsOf(at(0.05))).toEqual(['50 N × 0,15 m = 7,5 N·m', '50 N × 0,25 m = 12,5 N·m', 'M = 7,5 + 12,5 = 20 N·m']);
    expect(rowsOf(at(0.6, 0.4, false))).toEqual(['50 N × 0,40 m = 20 N·m', 'cıvatanın karşı kuvveti: 50 N', 'M = −20 N·m']);
  });

  it('tablo aynı sayıları işaretiyle yazar; kilitliyken kolu, momenti ve bileşkeyi gizler', () => {
    expect(table(at(0.6))).toEqual(['Sağdaki|50 N|yukarı|0,40 m|−20 N·m', 'Soldaki|50 N|aşağı|0,80 m|40 N·m', 'Toplam|0 N|||20 N·m']);
    expect(table(at(0.2, 0.4, false))).toEqual(['Sağdaki|50 N|yukarı|0,00 m|0 N·m', 'Soldaki|—||—|—', 'Toplam|50 N|yukarı||0 N·m']);
    for (const row of table(at(0.6), true)) expect(row).not.toMatch(/ m|N·m|0 N\|\|/u);
    expect(table(at(0), true)).toEqual(['Sağdaki|50 N|yukarı|—|—', 'Soldaki|50 N|aşağı|—|—', 'Toplam|—|||—']);
    expect(HIDDEN).toBe('—');
  });

  it('özet her kontrolle değişir, eksi sayı yerine yön söyler; kilitliyken moment vermez', () => {
    const label = (p: Plate, locked = false) => plain(stageLabel(p, solve(p), locked));
    expect(label(at(0.6))).toBe(
      "Duvara tek cıvatayla tutturulmuş levha. Sağında yukarı, solunda aşağı 50 N'luk iki eşit kuvvet var; etki çizgilerinin arası 0,40 m. " +
        'Cıvata ortanın 0,60 m sağında. Cıvataya göre momentler: sağdakinin 20 N·m saat yönünde, soldakinin 40 N·m saat yönünün tersine; ' +
        'toplam 20 N·m saat yönünün tersine. Cıvata kuvvet karşılamaz, yalnızca bu momenti karşılar.',
    );
    expect(label(at(0.2, 0.4, false))).toContain("Tek kuvvet var: ortanın 0,20 m sağında, yukarı 50 N. Cıvata ortanın 0,20 m sağında. Kuvvetin cıvataya göre momenti sıfır. Cıvata ayrıca 50 N'luk kuvveti karşılar.");
    expect(new Set([at(0), at(0.05), at(0, 0.5), at(0, 0.4, false)].map((p) => label(p))).size).toBe(4);
    for (const p of GRID) {
      expect(label(p)).not.toContain('−');
      expect(label(p, true)).not.toMatch(/N·m|karşıla/u);
    }
  });

  it('açıklama listesi işaretlerin yönünü çizimdeki gibi söyler', () => {
    const [plus, minus] = ['plus', 'minus'].map((swatch) => LEGEND.find((item) => item.swatch === swatch)!.text);
    expect(plus).toMatch(/^\+ saat yönünün tersine/u);
    expect(minus).toMatch(/^− saat yönünde/u);
  });
});
