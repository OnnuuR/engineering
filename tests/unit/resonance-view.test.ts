import { describe, expect, it } from 'vitest';
import {
  MASS_HAND,
  MAX_RATIO,
  RATIO_AXIS,
  computeLayout,
  curvesOf,
  handTip,
  motionAt,
  stillAngle,
  type Layout,
} from '@/components/sims/resonance/geometry';
import { labelBox, sceneLabels } from '@/components/sims/resonance/labels';
import { drawScene } from '@/components/sims/resonance/renderer';
import { phaseWords, readoutRows, sceneTexts, stageLabel, summaryText } from '@/components/sims/resonance/text';
import { overlaps, type Box, type Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { STAGES } from '@/components/sims/views';
import { RESONANCE_R_RANGE, RESONANCE_ZETA_RANGE, resonanceSim } from '@/lib/sim/resonance.sim';
import { recordingCanvas } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

const layoutFor = (width: number): Layout => computeLayout(width, Math.floor(stageBoxHeight(STAGES.resonance!, width)));
/** 320, 390 ve 480 px'lik telefon, dar sahne eşiğinin iki yanı, 1024 ve 1280 px'lik pencere */
const WIDTHS = [262, 332, 420, 519, 520, 600, 842];
const grid = ({ min, max, step }: { min: number; max: number; step: number }) =>
  Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => Math.round((min + i * step) * 1e6) / 1e6);
const RS = grid(RESONANCE_R_RANGE);
const ZETAS = grid(RESONANCE_ZETA_RANGE);
const solve = (r: number, zeta: number) => resonanceSim.solve({ r, zeta });
const THEME: Theme = {
  text: '#e8edf7', muted: '#a3b0cb', border: '#2a3757', surface: '#121a2e', staticColor: '#6aa8ff', staticDeep: '#1d4ed8',
  staticPale: '#cfe1ff', dynamic: '#ff9d4d', elevation: '#5fd38d', loss: '#8e9bb5', mark: '#f472b6', warn: '#fbbf24', bad: '#ff7b7b',
};

function draw(l: Layout, r: number, zeta: number, locked: boolean) {
  const q = solve(r, zeta);
  const phase = ((q.phase as number) * Math.PI) / 180;
  const { ctx, recording } = recordingCanvas();
  const live = { r, ratio: q.ratio as number, phase: q.phase as number, motion: motionAt(l, q.ratio as number, phase, stillAngle(phase)), curves: curvesOf(l, zeta) };
  drawScene(ctx, l, { labels: sceneLabels(l, locked ? null : sceneTexts(q)), live: locked ? null : live, zeta }, THEME);
  return recording;
}

describe('rezonans sahnesi', () => {
  it('ölçek sabittir ve genlikle orantılıdır; en büyük genlikte kütle, ok ve yay tuvalin içinde kalır', () => {
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      // 390 px telefonda en büyük genlik en az 40 px (tepeden tepeye 80); 320 px'te de okunur kalır.
      expect(l.reach, `${width}`).toBeGreaterThanOrEqual(40);
      expect(motionAt(l, MAX_RATIO, 0, 0).displacement).toBeCloseTo(l.reach, 9);
      expect(motionAt(l, MAX_RATIO / 5, 0, 0).displacement).toBeCloseTo(l.reach / 5, 9);
      expect(l.mass.eq - l.reach - l.mass.halfH).toBeGreaterThan(10);
      expect(l.mass.ground - (l.mass.eq + l.reach + l.mass.halfH)).toBeGreaterThanOrEqual(20);
      expect(l.mass.ground + 6).toBeLessThanOrEqual(l.compact ? l.amplitude.y : l.height);
      expect(l.mass.cx - l.mass.arm - 12).toBeGreaterThanOrEqual(0);
      expect(l.mass.cx + l.mass.arm + 12).toBeLessThan(l.dial.cx - l.dial.radius);
      expect(l.dial.cx + l.dial.radius).toBeLessThan(l.compact ? l.width : l.amplitude.x - 30);
      expect(MAX_RATIO).toBeLessThan(RATIO_AXIS);
      expect(Math.max(...RS.flatMap((r) => ZETAS.map((z) => solve(r, z).ratio as number)))).toBeLessThanOrEqual(MAX_RATIO);
    }
  });

  it('kütlenin ibresi kuvvetinkinin φ kadar gerisindedir ve oklar ibrelerin düşey izdüşümüdür', () => {
    const l = layoutFor(332);
    for (const [r, zeta] of [[0.5, 0.1], [1, 0.3], [3, 0.1]] as const) {
      const q = solve(r, zeta);
      const phase = ((q.phase as number) * Math.PI) / 180;
      for (const angle of [0, 1, 2.5, 4]) {
        const m = motionAt(l, q.ratio as number, phase, angle);
        expect(m.forceHand - m.massHand).toBeCloseTo(phase, 12);
        const up = (hand: number, scale: number) => (l.dial.cy - handTip(l, hand, scale)[1]) / (l.dial.radius * scale);
        expect(m.force).toBeCloseTo(up(m.forceHand, 1) * l.force, 9);
        expect(m.displacement).toBeCloseTo(up(m.massHand, MASS_HAND) * m.envelope, 9);
      }
    }
    // Saat yönü: çeyrek tur sonra ibre sağdadır.
    expect(handTip(l, Math.PI / 2, 1)[0]).toBeCloseTo(l.dial.cx + l.dial.radius, 9);
    // Gösteri sonu (r = 3): durağan karede kuvvet aşağı, kütle yukarı; r = 0,5'te ikisi birlikte.
    const still = (r: number) => {
      const q = solve(r, 0.1);
      const phase = ((q.phase as number) * Math.PI) / 180;
      return motionAt(l, q.ratio as number, phase, stillAngle(phase));
    };
    expect([Math.sign(still(3).force), Math.sign(still(3).displacement)]).toEqual([-1, 1]);
    expect([Math.sign(still(0.5).force), Math.sign(still(0.5).displacement)]).toEqual([1, 1]);
  });

  it('yazılar bütün ızgarada birbirine, eğriye, noktaya, kütleye, oklara ve kadrana binmez; tuvalden taşmaz', () => {
    const failures = new Set<string>();
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      const { cx, eq, halfW, halfH, arm } = l.mass;
      const arrows = Math.max(l.reach, l.force);
      const fixed: Array<[string, Box]> = [
        ['kütle', { left: cx - halfW, right: cx + halfW, top: eq - l.reach - halfH, bottom: eq + l.reach + halfH }],
        ['x oku', { left: cx - arm - 6, right: cx - arm + 6, top: eq - arrows, bottom: eq + arrows }],
        ['F oku', { left: cx + arm - 6, right: cx + arm + 6, top: eq - arrows, bottom: eq + arrows }],
        ['yay ve sönümleyici', { left: cx - halfW * 0.5 - 8, right: cx + halfW * 0.5 + 9, top: eq, bottom: l.mass.ground }],
        ['kadran', { left: l.dial.cx - l.dial.radius, right: l.dial.cx + l.dial.radius, top: l.dial.cy - l.dial.radius, bottom: l.dial.cy + l.dial.radius }],
      ];
      for (const [name, measure] of [['dejavu', dejavuMeasure], ['dar', narrowMeasure], ['geniş aralık', wideSpacingMeasure]] as const) {
        // En uzun değerler: "5,00" ve "176°"
        const boxes = sceneLabels(l, { ratio: '5,00', phase: '176°' }).map((label) => [label.id, labelBox(label, measure)] as const);
        const where = `${width} ${name}`;
        boxes.forEach(([id, box], i) => {
          if (box.left < 0 || box.right > l.width || box.top < 0 || box.bottom > l.height) failures.add(`${where}: ${id} taşıyor`);
          for (const [other, b] of boxes.slice(i + 1)) if (overlaps(box, b, 0)) failures.add(`${where}: ${id} ile ${other}`);
          for (const [shape, b] of fixed) if (overlaps(box, b, 0)) failures.add(`${where}: ${id} ${shape} üstünde`);
        });
        for (const zeta of ZETAS) {
          const { amplitude, phase } = curvesOf(l, zeta);
          for (const [x, y] of [...amplitude, ...phase]) {
            // 8 px: işaret noktasının yarıçapı ve kenarı
            const dot = { left: x - 8, right: x + 8, top: y - 8, bottom: y + 8 };
            for (const [id, box] of boxes) {
              const onAxis = /^[mpr]\d/.test(id) || id === 'axis';
              if (!onAxis && overlaps(box, dot, 0)) failures.add(`${where}: ${id} eğrinin üstünde (ζ ${zeta})`);
            }
          }
        }
      }
    }
    expect([...failures]).toEqual([]);
  });

  it('kilitliyken eğri, ok, ibre ve değer çizilmez; açılınca çizilir', () => {
    const l = layoutFor(332);
    const live = new RegExp(['#ff9d4d', '255 157 77', '#6aa8ff', '#f472b6', '244 114 182'].join('|'));
    const colored = (locked: boolean) => draw(l, 3, 0.1, locked).shapes.filter((shape) => live.test(shape.color));
    expect(colored(true)).toEqual([]);
    expect(colored(false).length).toBeGreaterThanOrEqual(8);
    const texts = (locked: boolean) => draw(l, 3, 0.1, locked).texts.map(({ text }) => text);
    expect(texts(true).filter((text) => text.includes('='))).toEqual([]);
    expect(new Set(texts(false).filter((text) => text.includes('=')))).toEqual(new Set(['M = 0,12', 'φ = 176°']));
  });
});

describe('rezonans metinleri', () => {
  it('tablo: kilitliyken o anki genlik ve faz gizli; tepe yoksa söylenir', () => {
    const values = (r: number, zeta: number, locked = false) => readoutRows(solve(r, zeta), locked).map((row) => row.value);
    expect(values(3, 0.1)).toEqual(['0,12', '176°', 'r = 0,99', '5,00']);
    expect(values(3, 0.1, true)).toEqual(['—', '—', 'r = 0,99', '5,00']);
    expect(values(0.5, 0.8)).toEqual(['0,91', '47°', 'tepe yok', '0,63']);
  });

  it('özet her kontrolle değişir; kilitliyken genliği, fazı ve yönü söylemez', () => {
    const base = summaryText(solve(0.5, 0.1), false);
    expect(base).toBe('Frekans oranı 0,50, sönüm oranı 0,10: genlik oranı 1,32, faz açısı 8°; kütle kuvvetle neredeyse birlikte.');
    expect(summaryText(solve(0.55, 0.1), false)).not.toBe(base);
    expect(summaryText(solve(0.5, 0.15), false)).not.toBe(base);
    expect(summaryText(solve(3, 0.1), true)).toBe('Frekans oranı 3,00, sönüm oranı 0,10.');
    expect(stageLabel(solve(3, 0.1), true)).not.toMatch(/\d|zıt|birlikte|gerisinde/);
    expect(stageLabel(solve(3, 0.1), false)).toContain('kuvvete neredeyse zıt');
  });

  it('yön sözcükleri tablonun açısıyla çelişmez', () => {
    expect([0, 30, 31, 89.4, 90, 91, 149, 150, 180].map((phase) => phaseWords({ phase }))).toEqual([
      'kuvvetle neredeyse birlikte', 'kuvvetle neredeyse birlikte',
      'kuvvetin çeyrek turdan az gerisinde', 'kuvvetin çeyrek turdan az gerisinde',
      'kuvvetin çeyrek tur gerisinde',
      'kuvvetin çeyrek turdan çok gerisinde', 'kuvvetin çeyrek turdan çok gerisinde',
      'kuvvete neredeyse zıt', 'kuvvete neredeyse zıt',
    ]);
  });
});
