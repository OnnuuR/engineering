import { describe, expect, it } from 'vitest';
import { PART_AXIS, TEMP_AXIS, computeLayout, curvesOf, momentAt, partY, tempY, timeX, type Layout } from '@/components/sims/pid/geometry';
import { labelBox, sceneLabels } from '@/components/sims/pid/labels';
import { HOLD_SECONDS, PLAY_SECONDS, afterChange, timeAt } from '@/components/sims/pid/loop';
import { drawScene } from '@/components/sims/pid/renderer';
import { minutes, readoutRows, stageLabel, summaryText } from '@/components/sims/pid/text';
import { overlaps, type Box, type Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { STAGES } from '@/components/sims/views';
import { respond, type Gains } from '@/lib/physics/pid';
import { pidSim } from '@/lib/sim/pid.sim';
import { recordingCanvas } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

const layoutFor = (width: number): Layout => computeLayout(width, Math.floor(stageBoxHeight(STAGES.pid!, width)));
/** 320, 390 ve 480 px'lik telefon, dar sahne eşiğinin iki yanı, 1024 ve 1280 px'lik pencere */
const WIDTHS = [262, 332, 420, 519, 520, 600, 842];
const THEME: Theme = {
  text: '#e8edf7', muted: '#a3b0cb', border: '#2a3757', surface: '#121a2e', staticColor: '#6aa8ff', staticDeep: '#1d4ed8',
  staticPale: '#cfe1ff', dynamic: '#ff9d4d', elevation: '#5fd38d', loss: '#8e9bb5', mark: '#f472b6', warn: '#fbbf24', bad: '#ff7b7b',
};
const PARTS = [THEME.staticColor, THEME.dynamic, THEME.elevation];
const gains = (kp: number, ki = 0, kd = 0): Gains => ({ kp, ki, kd });
const q = (g: Gains) => pidSim.solve({ ...g });

function draw(l: Layout, g: Gains, time: number, locked = false) {
  const response = respond(g);
  const { ctx, recording } = recordingCanvas();
  const live = { curves: curvesOf(l, response), moment: momentAt(response, time) };
  drawScene(ctx, l, { labels: sceneLabels(l, locked ? null : minutes(time)), live: locked ? null : live }, THEME);
  return recording;
}
const bars = (l: Layout, g: Gains, time: number) =>
  PARTS.map((color) => draw(l, g, time).shapes.find((shape) => shape.kind === 'fillRect' && shape.color === color)!);

describe('PID sahnesi', () => {
  it('yazılar birbirine, grafiklere, fırına ve çubuklara binmez; tuvalden taşmaz', () => {
    const failures: string[] = [];
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      const areas: Array<[string, Box]> = [['sıcaklık', l.temp], ['katkılar', l.parts], ['fırın', l.oven]].map(([name, r]) => {
        const rect = r as Layout['temp'];
        return [name as string, { left: rect.x, right: rect.x + rect.w, top: rect.y, bottom: rect.y + rect.h }];
      });
      for (const [name, measure] of [['dejavu', dejavuMeasure], ['dar', narrowMeasure], ['geniş aralık', wideSpacingMeasure]] as const) {
        const boxes = sceneLabels(l, minutes(40)).map((label) => [label.id, labelBox(label, measure)] as const);
        boxes.forEach(([id, box], i) => {
          if (box.left < 0 || box.right > l.width || box.top < 0 || box.bottom > l.height) failures.push(`${width} ${name}: ${id} taşıyor`);
          for (const [other, b] of boxes.slice(i + 1)) if (overlaps(box, b, 0)) failures.push(`${width} ${name}: ${id} ile ${other}`);
          for (const [area, b] of areas) if (overlaps(box, b, 0)) failures.push(`${width} ${name}: ${id} ${area} üstünde`);
        });
      }
      expect(l.font).toBeGreaterThanOrEqual(12);
      expect(l.temp.x + l.temp.w + 6).toBeLessThan(l.oven.x);
    }
    expect(failures).toEqual([]);
  });

  it('ölçek sabit ve orantılıdır; açılıştaki kalıcı hata telefonda en az 40 px', () => {
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      const degree = tempY(l, 20) - tempY(l, 21);
      expect(tempY(l, 70) - tempY(l, 120)).toBeCloseTo(50 * degree, 9);
      expect(50 * degree, `${width}`).toBeGreaterThanOrEqual(40);
      expect(partY(l, 0) - partY(l, 100)).toBeCloseTo(partY(l, -100) - partY(l, 0), 9);
      expect([tempY(l, TEMP_AXIS.min), tempY(l, TEMP_AXIS.max)]).toEqual([l.temp.y + l.temp.h, l.temp.y]);
    }
  });

  it('çubuklar: yükselirken P yukarı, D aşağı; oturunca yalnız P varsa P, I varsa I taşır', () => {
    const l = layoutFor(332);
    const zero = partY(l, 0);
    const signed = (g: Gains, time: number) => bars(l, g, time).map((bar) => Math.round(zero - bar.top > 0.01 ? zero - bar.top : zero - bar.bottom));
    const unit = (zero - partY(l, 100)) / 100;
    const rising = signed(gains(8, 0.4, 6), 2);
    expect(rising[0]).toBeGreaterThan(20);
    expect(rising[2]).toBeLessThan(-20);
    expect(signed(gains(4), 40)).toEqual([Math.round(80 * unit), 0, 0].map((v) => v + 0));
    const held = signed(gains(4, 0.5), 40);
    expect(Math.abs(held[0]!)).toBeLessThanOrEqual(1);
    expect(held[1]).toBe(Math.round(100 * unit));
  });

  it('eksenden taşan eğri ve çubuk kırpılır; kararsızken de hiçbir şekil tuvalden çıkmaz', () => {
    for (const width of [262, 332, 842]) {
      const l = layoutFor(width);
      for (const [g, time] of [[gains(10), 0], [gains(1, 4), 40], [gains(1, 4), 20], [gains(10, 4, 12), 1]] as const) {
        for (const shape of draw(l, g, time).shapes) {
          expect(shape.top, `${width} ${JSON.stringify(g)}`).toBeGreaterThanOrEqual(-0.5);
          expect(shape.bottom).toBeLessThanOrEqual(l.height + 0.5);
        }
        for (const bar of bars(l, g, time)) {
          expect(bar.top).toBeGreaterThanOrEqual(partY(l, PART_AXIS.max) - 1e-9);
          expect(bar.bottom).toBeLessThanOrEqual(partY(l, PART_AXIS.min) + 1e-9);
        }
      }
    }
  });

  it('üç katkı eğrisi renkten başka kesik düzeniyle de ayrılır', () => {
    const l = layoutFor(332);
    const { shapes } = draw(l, gains(8, 0.4, 6), 40);
    const dashes = PARTS.map((color) => shapes.find((shape) => shape.kind === 'stroke' && shape.color === color)!.dash.join(' '));
    expect(new Set(dashes).size).toBe(3);
  });

  it('hata çizgisi, oynatma anında eğriden hedefe uzanır', () => {
    const l = layoutFor(332);
    const error = draw(l, gains(4), 40).shapes.find((shape) => shape.color === THEME.mark && shape.lineWidth === 4)!;
    expect(error.left).toBeCloseTo(timeX(l.temp, 40), 6);
    expect(error.top).toBeCloseTo(tempY(l, 120), 6);
    expect(error.bottom).toBeCloseTo(tempY(l, 100), 1);
  });

  it('kilitliyken eğri, çubuk, hata ve an çizilmez', () => {
    const l = layoutFor(332);
    const { shapes, texts } = draw(l, gains(4), 40, true);
    expect(shapes.filter((shape) => [...PARTS, THEME.text].includes(shape.color))).toEqual([]);
    expect(shapes.filter((shape) => shape.color === THEME.mark).every((shape) => shape.top === shape.bottom)).toBe(true);
    expect(texts.filter(({ text }) => text.includes('='))).toEqual([]);
    expect(draw(l, gains(4), 40).shapes.filter((shape) => PARTS.includes(shape.color)).length).toBeGreaterThanOrEqual(6);
  });

  it('oynatma döngüsü: önce son an, sonra baştan sona; değişiklik beklemeyi sıfırlar, oynayanı bozmaz', () => {
    expect([0, HOLD_SECONDS - 0.01].map(timeAt)).toEqual([40, 40]);
    expect(timeAt(HOLD_SECONDS)).toBe(0);
    expect(timeAt(HOLD_SECONDS + PLAY_SECONDS / 2)).toBeCloseTo(20, 9);
    expect(timeAt(HOLD_SECONDS + PLAY_SECONDS)).toBe(40);
    expect(afterChange(HOLD_SECONDS - 0.1)).toBe(0);
    expect(afterChange(HOLD_SECONDS + 3)).toBeCloseTo(HOLD_SECONDS + 3, 9);
  });
});

describe('PID metinleri', () => {
  const values = (g: Gains, locked = false) => readoutRows(q(g), locked).map((row) => row.value.replace(/\s/g, ' '));

  it('tablo: kilitli, oturan, oturmayan ve kararsız durum', () => {
    expect(values(gains(4))).toEqual(['20,0 °C', '%0', '10 dk', 'P: 80,0 °C', '3,13 dk⁻¹']);
    expect(values(gains(4), true)).toEqual(['—', '—', '—', '—', '3,13 dk⁻¹']);
    expect(values(gains(8, 0.4, 6))).toEqual(['0,0 °C', '%3', '14 dk', 'I: 100,0 °C', '9,00 dk⁻¹']);
    expect(values(gains(4, 0.1))[2]).toBe("40 dk'dan uzun");
    expect(values(gains(4, 3.5))).toEqual(['—', '—', '—', '—', '3,13 dk⁻¹']);
  });

  it('özet her kontrolle değişir; kilitliyken sonucu söylemez', () => {
    const text = (g: Gains, locked = false) => summaryText(q(g), locked).replace(/\s/g, ' ');
    expect(text(gains(4))).toBe('Kp 4, Ki 0,0 dk⁻¹, Kd 0 dk: kalıcı hata 20,0 °C, aşım %0, oturma süresi 10 dk.');
    expect(new Set([gains(4), gains(5), gains(4, 0.1), gains(4, 0, 1)].map((g) => text(g))).size).toBe(4);
    expect(text(gains(4), true)).toBe('Kp 4, Ki 0,0 dk⁻¹, Kd 0 dk.');
    expect(text(gains(4, 3.5))).toMatch(/kararsız, salınım sönmüyor\.$/);
    expect(stageLabel(q(gains(4)), true)).not.toMatch(/\d|hedef|hata/);
    expect(stageLabel(q(gains(4)), false).replace(/\s/g, ' ')).toContain('Sıcaklık sonunda hedefin 20,0 °C altında durur.');
    expect(stageLabel(q(gains(8, 0.4)), false)).toContain('Sıcaklık hedefi aşar ve sonunda hedefte durur.');
  });
});
