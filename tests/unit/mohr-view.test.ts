import { describe, expect, it } from 'vitest';
import { circleGeometry, computeLayout, elementArrows, type Arrow, type Layout } from '@/components/sims/mohr/geometry';
import { collisions, crosses, placeLabels, type LabelState } from '@/components/sims/mohr/labels';
import { drawScene } from '@/components/sims/mohr/renderer';
import { HIDDEN, UNDEFINED_ANGLE, readoutRows, sceneTexts, stageLabel, summaryText } from '@/components/sims/mohr/text';
import type { Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { STAGES } from '@/components/sims/views';
import { mohrSim, type MohrParams } from '@/lib/sim/mohr.sim';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

const layoutAt = (width: number): Layout => computeLayout(width, stageBoxHeight(STAGES.mohr!, width));
const stateOf = (p: MohrParams, locked = false): LabelState => ({
  sx: p.sx, sy: p.sy, txy: p.txy, angle: p.theta, locked, ...sceneTexts(mohrSim.solve({ ...p })),
});
const OPEN: MohrParams = { theta: 0, sx: 100, sy: 0, txy: 0 };
/** 262: 320 px telefon; 330: 390 px; 519/520: eşiğin iki yanı; 640 ve 840: geniş ekran */
const WIDTHS = [262, 330, 519, 520, 640, 840];
const loads: Array<Omit<MohrParams, 'theta'>> = [];
for (let sx = -100; sx <= 100; sx += 20) for (let sy = -100; sy <= 100; sy += 20) for (let txy = -50; txy <= 50; txy += 10) loads.push({ sx, sy, txy });

describe('Mohr görünümü: yerleşim', () => {
  it.each(WIDTHS)('yazılar birbirine, dairenin çizgisine ve tuvalin kenarına binmez: %i px (bütün yükler, dönen açı örneği, üç ölçü)', (width) => {
    const found = new Map<string, string>();
    const l = layoutAt(width);
    for (const [m, measure] of [dejavuMeasure, narrowMeasure, wideSpacingMeasure].entries()) {
      // Her yük, açıların bir bölümünde: komşu yükler ve genişlikler farklı açıları alır, birlikte 0-180'i kaplar.
      loads.forEach((load, i) => {
        for (let theta = (i * 7 + width + m) % 41; theta <= 180; theta += 41) {
          const s = stateOf({ ...load, theta });
          for (const hit of collisions(l, s, placeLabels(l, s, measure))) found.set(`${width} ${m} ${hit}`, JSON.stringify({ ...load, theta }));
        }
      });
      const locked = stateOf(OPEN, true);
      for (const hit of collisions(l, locked, placeLabels(l, locked, measure))) found.set(`${width} kilitli ${hit}`, '');
    }
    expect([...found].slice(0, 12)).toEqual([]);
  });

  it.each(WIDTHS)('oklar ve daire her uçta tuvalin ve kendi bölmesinin içinde; oklar değer yazılarına binmez: %i px', (width) => {
    const wrong: string[] = [];
    const l = layoutAt(width);
    loads.forEach((load, i) => {
      for (let theta = i % 31; theta <= 180; theta += 31) {
        const s = stateOf({ ...load, theta });
        const rows = placeLabels(l, s, wideSpacingMeasure).filter(({ id }) => /^(?:theta|sigma|tau)(?:Name)?$/.test(id));
        for (const a of elementArrows(l, load, theta)) {
          for (const [x, y] of [[a.x0, a.y0], [a.x1, a.y1]] as const) if (x < 0 || x > width || y < 0 || y > (l.compact ? l.top : l.height)) wrong.push(`${width} ok ${JSON.stringify(load)} ${theta}`);
          for (const row of rows) if (crosses(row.box, [a.x0, a.y0], [a.x1, a.y1])) wrong.push(`${width} ok × ${row.id}`);
        }
        const g = circleGeometry(l, load, theta);
        if (g.center[0] - g.r < l.left || g.center[0] + g.r > l.right || g.center[1] - g.r < l.top || g.center[1] + g.r > l.bottom) wrong.push(`${width} daire ${JSON.stringify(load)}`);
      }
    });
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it('ölçek sabit: ok boyu ve yarıçap gerilmeyle orantılı; 390 px telefonda açılıştaki dairenin çapı 70 pikselden büyük', () => {
    const l = layoutAt(330);
    const length = (a: Arrow) => Math.hypot(a.x1 - a.x0, a.y1 - a.y0);
    const normal = (sx: number) => length(elementArrows(l, { sx, sy: 0, txy: 0 }, 0).find((a) => a.kind === 'normal')!);
    expect(normal(100) / normal(20)).toBeCloseTo(5, 9);
    expect(normal(100)).toBeGreaterThan(30);
    const r = (sx: number) => circleGeometry(l, { sx, sy: 0, txy: 0 }, 0).r;
    expect(r(100) / r(20)).toBeCloseTo(5, 9);
    expect(2 * r(100)).toBeGreaterThan(70);
  });

  it('işaret kuralı çizimde: çekme dışarı, basma içeri, artı kayma sağ yüzde yukarı; eleman ve nokta saat yönünün tersine, nokta iki kat', () => {
    const l = layoutAt(640);
    const right = (load: Omit<MohrParams, 'theta'>, kind: Arrow['kind']) => elementArrows(l, load, 0).filter((a) => a.kind === kind).sort((a, b) => b.x0 + b.x1 - a.x0 - a.x1)[0]!;
    const pull = right({ sx: 60, sy: 0, txy: 0 }, 'normal');
    const push = right({ sx: -60, sy: 0, txy: 0 }, 'normal');
    const shear = right({ sx: 0, sy: 0, txy: 50 }, 'shear');
    expect(pull.x1).toBeGreaterThan(pull.x0);
    expect(push.x1).toBeLessThan(push.x0);
    expect(shear.y1).toBeLessThan(shear.y0);
    // Üst yüzde artı kayma sağa: elemanın momenti dengede (τxy = τyx).
    const top = elementArrows(l, { sx: 0, sy: 0, txy: 50 }, 0).sort((a, b) => a.y0 + a.y1 - b.y0 - b.y1)[0]!;
    expect(top.x1).toBeGreaterThan(top.x0);
    // Dairede artı τ aşağıda; 10° dönünce nokta ekranda saat yönünün tersine 20° döner.
    const load = { sx: 80, sy: 0, txy: 30 };
    const angle = (theta: number) => {
      const g = circleGeometry(l, load, theta);
      return (Math.atan2(g.center[1] - g.x[1], g.x[0] - g.center[0]) * 180) / Math.PI;
    };
    expect(circleGeometry(l, load, 0).x[1]).toBeGreaterThan(l.oy);
    expect(angle(10) - angle(0)).toBeCloseTo(20, 9);
    // 45° dönmüş tek eksenli çekmede x′ noktası dairenin tepesinde.
    const g = circleGeometry(l, { sx: 100, sy: 0, txy: 0 }, 45);
    expect(g.x[0]).toBeCloseTo(g.center[0], 9);
    expect(g.x[1]).toBeCloseTo(g.center[1] - g.r, 9);
  });
});

interface Arc { x: number; y: number; r: number; from: number; to: number; ccw: boolean }

/** Çağrıları sayan tuval: hangi renkte ne yazıldı, hangi yaylar çizildi. */
function record(s: LabelState) {
  const texts: string[] = [];
  const arcs: Arc[] = [];
  const colors: string[] = [];
  const ctx = {
    font: '', fillStyle: '', strokeStyle: '',
    measureText: (text: string) => ({ width: text.length * 7 }),
    fillText: (text: string) => texts.push(text),
    arc: (x: number, y: number, r: number, from: number, to: number, ccw = false) => arcs.push({ x, y, r, from, to, ccw }),
    stroke() { colors.push(String(this.strokeStyle)); },
  };
  const noop = () => undefined;
  const proxy = new Proxy(ctx, { get: (target, key) => (key in target ? (target as never)[key] : noop) });
  const theme = { text: '#ffffff', muted: '#aaaaaa', border: '#333333', staticColor: '#0000ff', staticPale: '#ddddff', dynamic: '#ff8800', mark: '#ff00aa' } as Theme;
  drawScene(proxy as unknown as CanvasRenderingContext2D, layoutAt(330), s, theme);
  return { texts, arcs, radii: arcs.map(({ r }) => r), colors };
}

describe('Mohr görünümü: çizim ve metin', () => {
  it('kilitliyken daire, kayma ve bulunan değerler ne çizilir ne yazılır', () => {
    const q = mohrSim.solve({ ...OPEN });
    const locked = record(stateOf(OPEN, true));
    expect(locked.radii).toEqual([]);
    expect(locked.colors).not.toContain('#ff8800');
    expect(locked.colors).not.toContain('#ff00aa');
    expect(locked.texts.map((text) => text.replace(/\s/g, ' '))).toEqual(['−100', '0', '100', '+τ aşağı', 'σ (MPa)', 'σx =', '100 MPa']);
    expect(readoutRows(q, true).every(({ value }) => value === HIDDEN)).toBe(true);
    expect(stageLabel(q, true)).not.toMatch(/\d/);
    const open = record(stateOf({ ...OPEN, theta: 45 }));
    expect(open.radii.some((r) => Math.abs(r - circleGeometry(layoutAt(330), OPEN, 0).r) < 1e-9)).toBe(true);
    expect(open.colors).toContain('#ff8800');
  });

  it('yaylar saat yönünün tersine: elemanda x ekseninden θ, dairede boş halkadan x′ noktasına 2θ', () => {
    const load = { sx: 80, sy: 0, txy: 30 };
    const theta = 40;
    const l = layoutAt(330);
    const g = circleGeometry(l, load, theta);
    // Tam turlar (daire ve noktalar) dışında kalanlar dönüş yaylarıdır.
    const turns = record(stateOf({ ...load, theta })).arcs.filter(({ from, to }) => Math.abs(to - from) < 2 * Math.PI - 1e-9);
    expect(turns).toHaveLength(2);
    const [element, circle] = turns as [Arc, Arc];
    const onArc = (a: Arc, angle: number) => [Math.cos(angle), Math.sin(angle)].map((v, i) => [a.x, a.y][i]! + a.r * v);
    /** Merkezden noktaya giden doğrunun yayı kestiği yer */
    const toward = (a: Arc, [x, y]: readonly [number, number]) => onArc(a, Math.atan2(y - a.y, x - a.x));
    const same = (a: number[], b: number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i]!, 9));
    // Tuval açısı saat yönünde artar: saat yönünün tersine yayda bitiş başlangıçtan küçüktür.
    const sweep = (a: Arc) => ((a.from - a.to) * 180) / Math.PI;
    expect([element.ccw, circle.ccw]).toEqual([true, true]);
    expect([element.x, element.y, element.from]).toEqual([l.ex, l.ey, 0]);
    expect(sweep(element)).toBeCloseTo(theta, 9);
    expect([circle.x, circle.y]).toEqual([...g.center]);
    expect(sweep(circle)).toBeCloseTo(2 * theta, 9);
    same(onArc(circle, circle.from), toward(circle, g.ref));
    same(onArc(circle, circle.to), toward(circle, g.x));
  });

  it('özet her kontrolle değişir; daire noktayken açı tanımsız yazılır', () => {
    const base: MohrParams = { theta: 20, sx: 80, sy: 20, txy: 30 };
    const said = (p: MohrParams) => summaryText(mohrSim.solve({ ...p }));
    for (const change of [{ theta: 21 }, { sx: 60 }, { sy: 40 }, { txy: 20 }]) expect(said({ ...base, ...change })).not.toBe(said(base));
    const point = mohrSim.solve({ theta: 30, sx: 60, sy: 60, txy: 0 });
    expect(readoutRows(point, false).at(-1)!.value).toBe(UNDEFINED_ANGLE);
    expect(summaryText(point)).toContain('Daire bir noktadır');
    expect(stageLabel(mohrSim.solve({ ...base }), false)).toMatch(/20°.*40°/);
  });
});
