import { describe, expect, it } from 'vitest';
import { BACKDROP, FONT, measureIn, subSize, writeLabel, type WrittenLabel } from '@/components/sims/shared/canvas';
import { haloText } from '@/components/sims/venturi/renderer';
import { callTrace } from './support/call-trace';
import { recordingCanvas, type DrawnText } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

/**
 * Tuvaldeki etiketin alt simgeyle yazılması (`writeLabel`), ölçülmesi (`measureIn`) ve sahte tuvalin onu tek yazı olarak
 * tutması. Alt simgenin dil bilgisi `symbols.test.ts` içinde sınanır.
 */
const COLOR = '#e8edf7';
const label = (text: string, patch: Partial<WrittenLabel> = {}): WrittenLabel => ({ text, x: 100, y: 50, align: 'left', size: 12, ...patch });

function draw(...labels: WrittenLabel[]): DrawnText[] {
  const { ctx, recording } = recordingCanvas();
  // Önceki çizimden kalan hiza etiketin yerini değiştirmemelidir.
  Object.assign(ctx, { textAlign: 'right', textBaseline: 'top' });
  for (const item of labels) writeLabel(ctx, item, COLOR);
  return recording.texts;
}
const measured = (text: string, size: number, weight = 400): number => measureIn(recordingCanvas().ctx)(text, size, weight);

/** Yazı çağrıları, sırasıyla: yöntem, bağımsız değişkenler ve o anki yazı tipi. */
function calls(write: (ctx: CanvasRenderingContext2D) => void): Array<{ call: string; args: unknown[]; font: string }> {
  const trace = callTrace();
  write(trace.ctx);
  let font = '';
  return trace.entries.flatMap(([call, ...args]) => {
    if (call === '=' && args[0] === 'font') font = String(args[1]);
    return call === 'strokeText' || call === 'fillText' ? [{ call, args, font }] : [];
  });
}

describe('tuvalde alt simgeli etiket', () => {
  it('alt simge 0,75 boyla ve aşağıda yazılır; 9 px\'in altına inmez', () => {
    expect([10, 11, 12, 14, 16].map(subSize)).toEqual([9, 9, 9, 10.5, 12]);
    const written = calls((ctx) => writeLabel(ctx, label('F_c = 5', { size: 16, weight: 700 }), COLOR, false));
    expect(written.map(({ args: [text], font }) => [text, font])).toEqual([
      ['F', `700 16px ${FONT}`], ['c', `700 12px ${FONT}`], [' = 5', `700 16px ${FONT}`],
    ]);
    const [base, sub, rest] = written.map(({ args }) => args[2] as number) as [number, number, number];
    expect(base).toBe(50);
    expect(rest).toBe(50);
    expect(sub).toBeCloseTo(50 + 0.24 * 16, 6);
  });

  it('bütün parçaların halesi dolgularından önce çizilir; `halo: false` hale çizmez', () => {
    const parts = ['T', 'H', ' = 600 K'];
    const withHalo = calls((ctx) => writeLabel(ctx, label('T_H = 600 K'), COLOR));
    expect(withHalo.map(({ call, args }) => [call, args[0]])).toEqual([...parts.map((part) => ['strokeText', part]), ...parts.map((part) => ['fillText', part])]);
    // Hale ile dolgu aynı yere, aynı yazı tipiyle basılır.
    expect(withHalo.slice(0, 3).map(({ args, font }) => [args, font])).toEqual(withHalo.slice(3).map(({ args, font }) => [args, font]));
    expect(calls((ctx) => writeLabel(ctx, label('T_H = 600 K'), COLOR, false)).map(({ call }) => call)).toEqual(['fillText', 'fillText', 'fillText']);
  });

  it('alt simgesiz etiket, `haloText`in yazdığının aynısıdır', () => {
    const one = calls((ctx) => writeLabel(ctx, label('gerilme (MPa)'), COLOR));
    const old = calls((ctx) => {
      ctx.font = `400 12px ${FONT}`;
      haloText(ctx, 'gerilme (MPa)', 100, 50);
    });
    expect(one).toEqual(old);
    expect(calls((ctx) => haloText(ctx, 'uzun', 0, 0, 40)).map(({ args }) => args)).toEqual([['uzun', 0, 0, 40], ['uzun', 0, 0, 40]]);
    // Sonlu olmayan sınırla tuval hiçbir şey çizmez: bağımsız değişken verilmez.
    expect(calls((ctx) => haloText(ctx, 'uzun', 0, 0, Infinity)).map(({ args }) => args)).toEqual([['uzun', 0, 0], ['uzun', 0, 0]]);
    const trace = callTrace();
    writeLabel(trace.ctx, label('T_H'), COLOR);
    expect(trace.entries).toContainEqual(['=', 'strokeStyle', BACKDROP]);
  });

  it('ölçülen genişlik yazılan genişliktir; hiza ona göredir', () => {
    for (const text of ['F_c = 2497 N', 'L₁₀: 2500 saat', "σ_{x′}'nin yeri", 'düz yazı', 'P/P_kr']) {
      for (const size of [11, 12, 14]) {
        const width = measured(text, size, 600);
        for (const [align, left] of [['left', 100], ['center', 100 - width / 2], ['right', 100 - width]] as const) {
          const [written, ...others] = draw(label(text, { size, weight: 600, align }));
          expect(others, text).toEqual([]);
          expect(written!.left, `${text} ${align}`).toBeCloseTo(left, 6);
          expect(written!.right, `${text} ${align}`).toBeCloseTo(left + width, 6);
        }
      }
    }
    // Alt simge kendi boyuyla sayılır: 12 px yazıda 9 px.
    expect(measured('T_H', 12)).toBeCloseTo(measured('T', 12) + measured('H', 9), 6);
  });

  it('sınırdan geniş etiket bütün parçalarıyla sıkıştırılır; sığan etikete sınır verilmez', () => {
    const width = measured('σ_akma = 250 MPa', 12);
    for (const [align, left] of [['left', 100], ['center', 100 - width / 4], ['right', 100 - width / 2]] as const) {
      const [written] = draw(label('σ_akma = 250 MPa', { align, maxWidth: width / 2 }));
      expect(written!.text).toBe('σ_akma = 250 MPa');
      expect(written!.left, align).toBeCloseTo(left, 6);
      expect(written!.right, align).toBeCloseTo(left + width / 2, 6);
    }
    for (const maxWidth of [undefined, Infinity, width + 1]) {
      expect(calls((ctx) => writeLabel(ctx, { ...label('T_H'), maxWidth: maxWidth! }, COLOR)).every(({ args }) => args.length === 3), String(maxWidth)).toBe(true);
    }
  });
});

describe('çizim kaydında alt simgeli etiket', () => {
  it('parçalar tek yazıdır ve kaynaktaki yazımıyla durur', () => {
    const written = ['F_c = 2497 N', 'L₁₀: 2500 saat', 'σ_{x′}', 't₈/₅ = 11,5 s', 'r_b1', 'V_∞²', 'A₁/A₂ = 2', 'p_{2,mutlak}', 'Fe₃C', 'düz yazı'];
    expect(draw(...written.map((text, i) => label(text, { y: 20 * i }))).map(({ text }) => text)).toEqual(written);
    // Unicode'la yazılmış harf, yazım kuralındaki karşılığıyla durur.
    expect(draw(label('fₙ = 1,59 Hz')).map(({ text }) => text)).toEqual(['f_n = 1,59 Hz']);
  });

  it('alt simge satırın altına taşar: kaydın alt kenarı onunla büyür, üst kenarı büyümez', () => {
    const [plain, sub] = draw(label('TH'), label('T_H', { x: 200 })) as [DrawnText, DrawnText];
    expect([plain.top, plain.bottom]).toEqual([44, 56]);
    expect(sub.top).toBe(44);
    expect(sub.bottom - plain.bottom).toBeCloseTo(1.38, 6);
  });

  it('yan yana duran iki ayrı yazı birleşmez', () => {
    const { ctx, recording } = recordingCanvas();
    const write = (text: string, x: number, y: number, size: number, color = COLOR) => writeLabel(ctx, label(text, { x, y, size }), color);
    const end = 100 + measured('12,5', 14);
    write('12,5', 100, 50, 14);
    // Değerin bittiği yerden, aynı satırda, küçük boyla yazılan birim alt simge değildir: satırın altına inmez.
    write('kN', end, 50, 11);
    write('T_H', 100, 90, 12);
    write('sıcak', 100 + measured('T_H', 12), 90, 12, '#ff9d4d');
    expect(recording.texts.map(({ text }) => text)).toEqual(['12,5', 'kN', 'T_H', 'sıcak']);
    // Silinen kareden sonra yeni kare baştan başlar.
    ctx.clearRect(0, 0, 1, 1);
    write('Q_L', 0, 0, 12);
    expect(recording.texts.map(({ text }) => text)).toEqual(['Q_L']);
  });
});

it('yerleşim testlerinin ölçüleri de alt simgeyi kendi boyuyla sayar', () => {
  for (const measure of [dejavuMeasure, narrowMeasure]) {
    expect(measure('T_H = 5', 14, 700)).toBeCloseTo(measure('T', 14, 700) + measure('H', 10.5, 700) + measure(' = 5', 14, 700), 9);
    expect(measure('L₁₀', 12, 400)).toBeCloseTo(measure('L', 12, 400) + measure('10', 9, 400), 9);
  }
  // Açılmış harf aralığı görünen harf başınadır; alt çizgi harf değildir.
  expect(wideSpacingMeasure('T_H', 12, 400) - dejavuMeasure('T_H', 12, 400)).toBeCloseTo(2 * 0.12 * 17, 9);
});
