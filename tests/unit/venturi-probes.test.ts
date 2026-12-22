import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Box } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { computeLayout } from '@/components/sims/venturi/geometry';
import {
  PROBE_HEADROOM,
  VACUUM_MARK,
  cutEdge,
  probePair,
  probeScale,
  probeY,
  probesLabel,
  stagnationCeiling,
} from '@/components/sims/venturi/probes';
import {
  HANDLE_RADIUS,
  ParticleField,
  draggedAreaFraction,
  drawScene,
  handlePosition,
  stagnationNameLines,
  stationGap,
  type Highlight,
  type Theme,
} from '@/components/sims/venturi/renderer';
import { chartScale } from '@/components/sims/venturi/scale';
import { STAGES } from '@/components/sims/views';
import { PROFILE, solveVenturi } from '@/lib/physics/venturi';
import { toVenturiInput, venturiSim, type VenturiParams } from '@/lib/sim/venturi.sim';
import { isClose } from './support/close';
import { callTrace } from './support/call-trace';
import { RecordedPath, recordingCanvas, type DrawnText, type Recording } from './support/recording-canvas';
import { closedPathDigests } from './support/venturi-trace';

const GOLDEN = JSON.parse(
  readFileSync(new URL('./support/venturi-closed-path.json', import.meta.url), 'utf8'),
) as Record<string, string>;

const THEME: Theme = {
  text: '#e8edf7',
  muted: '#a3b0cb',
  border: '#2a3757',
  surface: '#121a2e',
  staticColor: '#6aa8ff',
  staticDeep: '#1d4ed8',
  staticPale: '#cfe1ff',
  dynamic: '#ff9d4d',
  elevation: '#5fd38d',
  loss: '#8e9bb5',
  mark: '#f472b6',
  warn: '#fbbf24',
  bad: '#ff7b7b',
};

/** Ölçme tüplü sayfa: su, p₁ = 50 kPa sabit, kayıp kapalı; öğrenci A₂ ve v₁'i değiştirir. */
const page = (a2: number, v1 = 2): VenturiParams => ({ fluid: 'water', v1, a2, p1: 50_000, loss: false });

/** Kaydırıcıların bütün adımları: A₂ 2-50 cm² (0,5 adım), v₁ 0,2-6 m/s (0,1 adım). */
function grid(): VenturiParams[] {
  const a2 = venturiSim.range('a2', {});
  const v1 = venturiSim.range('v1', {});
  const states: VenturiParams[] = [];
  for (let i = 0; a2.min + i * a2.step <= a2.max + 1e-9; i++) {
    for (let j = 0; v1.min + j * v1.step <= v1.max + 1e-9; j++) {
      states.push(page(a2.min + i * a2.step, Math.round((v1.min + j * v1.step) * 10) / 10));
    }
  }
  return states;
}
const GRID = grid();

/** Sayfa genişlik sınıfları (320, 390, 584, 1280 px) için ölçülen tuval genişlikleri ve CSS'in verdiği yükseklik. */
const CANVAS_WIDTHS = [262, 332, 518, 842];
const size = (width: number) => ({ width, height: stageBoxHeight(STAGES.venturi as never, width) });
const layoutOf = (width: number) => {
  const { height } = size(width);
  return computeLayout(width, height);
};

const STATIONS = [PROFILE.station1, PROFILE.station2, PROFILE.station3] as const;

function pairsOf(width: number, params: VenturiParams) {
  const layout = layoutOf(width);
  const input = toVenturiInput(params);
  const result = solveVenturi(input);
  const scale = probeScale(layout, input);
  const statics = [result.p1Gauge, result.p2Gauge, result.p3Gauge];
  const totals = [result.total1, result.total2, result.total3];
  const pairs = STATIONS.map((station, i) =>
    probePair(layout, input, scale, station, statics[i] as number, totals[i] as number),
  );
  return { layout, input, result, scale, pairs, statics };
}

/** 11 px yarı kalın yazıda karakter başına genişlik: Inter ve DejaVu Sans'ın ölçülen üst uçları. */
const INTER = 6.0;
const DEJAVU = 7.2;

function draw(
  width: number,
  params: VenturiParams,
  options: { charWidth?: number; highlight?: Highlight; probes?: boolean } = {},
): Recording {
  const { charWidth = DEJAVU, highlight = null, probes = true } = options;
  const { ctx, recording } = recordingCanvas(charWidth);
  const { height } = size(width);
  const input = toVenturiInput(params);
  const result = solveVenturi(input);
  vi.stubGlobal('Path2D', RecordedPath);
  drawScene(ctx, {
    layout: computeLayout(width, height),
    input,
    result,
    theme: THEME,
    highlight,
    particles: new ParticleField(0),
    still: true,
    timeSeconds: 0,
    scale: chartScale(result.total1, 1),
    zoom: 1,
    probes,
  });
  vi.unstubAllGlobals();
  return recording;
}

/** Hız okunun eksenden en uzak noktası: ucun yarı yüksekliği (8 × 0,6) ve 3 px'lik zemin çizgisinin yarısı. */
const ARROW_HALF = 8 * 0.6 + 1.5;

const intersects = (a: Box, b: Box, slack = 0.5) =>
  Math.min(a.right, b.right) - Math.max(a.left, b.left) > slack && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > slack;

afterEach(() => vi.unstubAllGlobals());

describe('sayfa düzeyindeki seçenek kapalıyken Venturi çizimi', () => {
  it('her durumda, genişlikte ve çizim biçiminde tuvale 2b0813c ile aynı çağrıları aynı sırayla yapar', () => {
    expect(closedPathDigests()).toEqual(GOLDEN);
    // Seçeneğin açıkça kapalı verilmesi de aynı yoldur.
    expect(closedPathDigests({ probes: false })).toEqual(GOLDEN);
  });

  it('döküm, çizimdeki tek bir farkı yakalar', () => {
    const a = callTrace();
    const b = callTrace();
    a.ctx.fillRect(0, 0, 10, 10);
    b.ctx.fillRect(0, 0, 10, 10.001);
    expect(a.digest()).not.toBe(b.digest());
    a.ctx.globalAlpha = 0.5;
    expect(a.entries.at(-1)).toEqual(['=', 'globalAlpha', 0.5]);
  });

  it('seçenek açıkken çizim başka yoldan geçer', () => {
    expect(closedPathDigests({ probes: true })).not.toEqual(GOLDEN);
  });
});

describe('ölçme tüpleri: sütun gibi okunur', () => {
  it('sıfır çizgisi giriş kesitinin üst çeperindedir; sudaki yükseklik gösterge basıncıyla doğru orantılıdır', () => {
    for (const width of CANVAS_WIDTHS) {
      const layout = layoutOf(width);
      const scale = probeScale(layout, toVenturiInput(page(50)));
      expect(scale.zeroY).toBeCloseTo(layout.centerY - layout.maxRadius, 10);
      // px / Pa: her durumda, her kesitte aynı oran
      const ratio = (scale.zeroY - scale.topY) / scale.full;
      for (const params of GRID) {
        const { pairs, statics } = pairsOf(width, params);
        pairs.forEach((pair, i) => {
          const p = statics[i] as number;
          if (pair.water) expect(scale.zeroY - pair.water.top).toBeCloseTo(p * ratio, 8);
        });
      }
    }
    // Gösterinin sonu (A₂ = 12,5): boğazdaki 20 kPa'lık sütun girişteki 50 kPa'lığın tam 0,40 katı.
    const { pairs, scale } = pairsOf(842, page(12.5));
    const height = (i: number) => scale.zeroY - (pairs[i]?.water?.top ?? NaN);
    expect(height(1) / height(0)).toBeCloseTo(0.4, 10);
  });

  it('kavitasyon uyarısı yokken üç kesitin durma düzeyi aynıdır; turuncu kısım ½ρv² kadardır', () => {
    let checked = 0;
    const failures: string[] = [];
    for (const width of CANVAS_WIDTHS) {
      for (const params of GRID) {
        const { pairs, result, scale } = pairsOf(width, params);
        if (result.cavitating) continue;
        checked++;
        const check = (what: string, found: number | undefined, expected: number, digits: number) => {
          if (!isClose(found, expected, digits)) failures.push(`${width} px, ${JSON.stringify(params)}: ${what} ${found}, beklenen ${expected}`);
        };
        const tops = pairs.map((pair) => pair.pitotDynamic.top);
        check('2. kesitin durma düzeyi (1. kesitinki olmalı)', tops[1], tops[0] as number, 9);
        check('3. kesitin durma düzeyi (1. kesitinki olmalı)', tops[2], tops[0] as number, 9);
        check('1. kesitin durma düzeyi', tops[0], probeY(scale, result.total1), 9);
        const dyn = [result.dyn1, result.dyn2, result.dyn3];
        pairs.forEach((pair, i) => {
          if (!pair.cut) {
            const k = (scale.zeroY - scale.topY) / scale.full;
            check(`${i + 1}. kesitin turuncu boyu`, pair.pitotDynamic.bottom - pair.pitotDynamic.top, (dyn[i] as number) * k, 8);
            // Durma tüpünün mavisi statik tüpün suyuyla aynı düzeydedir.
            check(`${i + 1}. kesitin durma tüpündeki mavinin üstü (statik tüpün suyu)`, pair.pitotStatic?.top, pair.water?.top ?? NaN, 10);
          }
        });
      }
    }
    expect(failures.slice(0, 20)).toEqual([]);
    expect(checked).toBeGreaterThan(5000);
  });

  it('sol tüp ancak ve ancak statik basınç sıfırın altındayken boştur; o zaman durma tüpünün turuncusu sıfır çizgisinde kesik biter', () => {
    let empty = 0;
    for (const params of GRID) {
      const { pairs, statics, scale } = pairsOf(332, params);
      pairs.forEach((pair, i) => {
        const below = (statics[i] as number) < 0;
        expect(pair.water === null).toBe(below);
        expect(pair.vacuum !== null).toBe(below);
        expect(pair.pitotStatic === null).toBe(below);
        expect(pair.cut).toBe(below);
        if (below) {
          empty++;
          expect(pair.pitotDynamic.bottom).toBe(scale.zeroY);
          expect(pair.vacuum).toEqual({ top: scale.zeroY - VACUUM_MARK, bottom: scale.zeroY });
        }
      });
    }
    // Izgaranın dörtte biri kadarında boğaz atmosferin altındadır; giriş ve çıkış hiçbir zaman.
    expect(empty / GRID.length).toBeGreaterThan(0.2);
    expect(empty / GRID.length).toBeLessThan(0.3);
  });

  it('ölçek sabittir: sayfadaki en büyük durma basıncından hesaplanır, A₂ ve v₁ ile değişmez', () => {
    const v1Max = venturiSim.range('v1', {}).max;
    expect(stagnationCeiling(toVenturiInput(page(50)))).toBe(50_000 + 0.5 * 1000 * v1Max ** 2);
    for (const width of CANVAS_WIDTHS) {
      const first = probeScale(layoutOf(width), toVenturiInput(page(50)));
      expect(first.full).toBeCloseTo(68_000 * (1 + PROBE_HEADROOM), 6);
      for (const params of GRID) expect(probeScale(layoutOf(width), toVenturiInput(params))).toEqual(first);
    }
    // Boğaz daralırken durma çizgisi yerinde kalır; giriş hızı artınca yükselir.
    const line = (params: VenturiParams) => pairsOf(842, params).pairs[0]?.pitotDynamic.top ?? NaN;
    expect(line(page(12.5))).toBe(line(page(50)));
    expect(line(page(50, 6))).toBeLessThan(line(page(50, 2)) - 30);
    // En büyük durma basıncı bile grafiğin tepesinin altında kalır.
    expect(line(page(2, 6))).toBeGreaterThan(layoutOf(842).topY);
  });

  it('çizim geometriyi izler: su ve turuncu hesaplanan yerdedir, boş tüpte mavi yoktur', () => {
    for (const params of [page(12.5), page(6), page(2, 6)]) {
      const { pairs } = pairsOf(842, params);
      const shapes = draw(842, params).shapes;
      const throat = pairs[1]!;
      const inTube = (x: number) => (shape: { left: number; right: number }) =>
        shape.left >= x - throat.bore / 2 - 0.01 && shape.right <= x + throat.bore / 2 + 0.01;
      const blue = shapes.filter((s) => s.kind === 'fillRect' && s.color === THEME.staticColor && inTube(throat.staticX)(s));
      if (throat.water) {
        expect(blue).toHaveLength(1);
        expect(blue[0]?.top).toBeCloseTo(throat.water.top, 9);
        expect(blue[0]?.bottom).toBeCloseTo(throat.tapY, 9);
      } else {
        expect(blue).toHaveLength(0);
        // Vakum işareti: statik tüpün dibinde, kırpılmış tarama
        const hatch = shapes.filter((s) => s.kind === 'stroke' && s.color === THEME.staticColor && inTube(throat.staticX)(s));
        expect(hatch.length).toBeGreaterThan(0);
        expect(Math.min(...hatch.map((s) => s.top))).toBeGreaterThanOrEqual(throat.vacuum!.top - 0.01);
        // Kesik uç: turuncu, sıfır çizgisinin dişli kenarıyla biten bir yoldur.
        const orange = shapes.find((s) => s.kind === 'fill' && s.color === THEME.dynamic && inTube(throat.pitotX)(s));
        expect(orange?.points.length).toBeGreaterThan(4);
        expect(orange?.bottom).toBeCloseTo(throat.pitotDynamic.bottom, 9);
      }
    }
  });

  it('çizim geometriyi izler: her kesitte turuncu ve menisküs durma düzeyindedir (kesik olmayan durumlarda)', () => {
    let checked = 0;
    for (const width of CANVAS_WIDTHS) {
      for (const params of [page(50), page(25), page(12.5), page(10), page(50, 6), page(25, 4), page(2, 0.2)]) {
        const { pairs } = pairsOf(width, params);
        const shapes = draw(width, params).shapes;
        pairs.forEach((pair, i) => {
          if (pair.cut) return;
          checked++;
          const where = `${width} px, ${JSON.stringify(params)}, kesit ${i + 1}`;
          const inPitot = (shape: { left: number; right: number }) =>
            shape.left >= pair.pitotX - pair.bore / 2 - 0.01 && shape.right <= pair.pitotX + pair.bore / 2 + 0.01;
          const orange = shapes.filter((s) => s.kind === 'fillRect' && s.color === THEME.dynamic && inPitot(s));
          expect(orange, where).toHaveLength(1);
          expect(orange[0]!.top, where).toBeCloseTo(pair.pitotDynamic.top, 9);
          expect(orange[0]!.bottom, where).toBeCloseTo(pair.pitotDynamic.bottom, 9);
          // Menisküs: durma tüpünün iki duvarı arasında, turuncunun üstünde 2 px'lik çizgi.
          const meniscus = shapes.filter(
            (s) =>
              s.kind === 'stroke' &&
              s.lineWidth === 2 &&
              s.points.some(
                ([x, y], k) =>
                  Math.abs(x - (pair.pitotX - pair.bore / 2 - 1)) < 0.01 &&
                  Math.abs(y - pair.pitotDynamic.top) < 1e-9 &&
                  Math.abs((s.points[k + 1]?.[0] ?? NaN) - (pair.pitotX + pair.bore / 2 + 1)) < 0.01,
              ),
          );
          expect(meniscus.length, where).toBe(1);
        });
      }
    }
    expect(checked).toBeGreaterThan(60);
  });

  it('durağan çizimde hız okları durma tüpünün kolunun üstünden geçer, borunun içinde kalır', () => {
    const a2 = venturiSim.range('a2', {});
    const throats = Array.from({ length: Math.round((a2.max - a2.min) / a2.step) + 1 }, (_, i) => page(a2.min + i * a2.step));
    /**
     * Kabul edilen durum: dar boğazda ok kol ile çeper arasına sığmaz, ikisine biner (hız tüpün yanında
     * sayıyla da yazar). Ölçülen sınır: 842 px'te A₂ ≤ 7,5, 518 px'te ≤ 8, 332 px'te ≤ 14, 262 px'te ≤ 13 cm²;
     * A₂ = 2'de aralık yaklaşık 3 px, okun yarı kalınlığı 6,3 px'tir.
     */
    const crowded: { at: string; station: number; a2: number }[] = [];
    for (const width of CANVAS_WIDTHS) {
      for (const params of [...throats, page(25, 4), page(50, 0.2), page(2, 6)]) {
        const { layout, pairs } = pairsOf(width, params);
        const shapes = draw(width, params).shapes;
        // Okların gövdeleri tek bir yoldur: her kesitte bir moveTo-lineTo çifti.
        const shafts = shapes.find((s) => s.kind === 'stroke' && s.color === THEME.dynamic && s.lineWidth === 3 && s.points.length === 6);
        const where = `${width} px, A₂ = ${params.a2}, v₁ = ${params.v1}`;
        expect(shafts, where).toBeDefined();
        STATIONS.forEach((_, i) => {
          const pair = pairs[i]!;
          const [from, to] = [shafts!.points[2 * i]!, shafts!.points[2 * i + 1]!];
          const y = from[1];
          expect(to[1], where).toBe(y);
          // Ölçü çizilenden alınır: borunun üst çeperi (deliğin yeri) ve kolun üst cam duvarının dış kenarı
          // (1,5 px'lik çizginin üst kenarı), tutamaç testindeki gibi.
          const wall = pair.tapY;
          const legTop = pair.axisY - pair.leg / 2 - 1 - 0.75;
          const lane = legTop - wall;
          const at = `${where}, kesit ${i + 1}`;
          if (lane > 2 * (ARROW_HALF + 1)) {
            // Okun yarı kalınlığı (gövdenin 3 px'lik zemini ve ucun yarı yüksekliği) koldan da çeperden de 1 px'ten uzakta.
            expect(y - ARROW_HALF - wall, at).toBeGreaterThan(1);
            expect(legTop - (y + ARROW_HALF), at).toBeGreaterThan(1);
          } else {
            // Sığmıyorsa ok yine borunun içinde, çeper ile kolun arasında çizilir.
            crowded.push({ at, station: i + 1, a2: params.a2 });
            expect(y, at).toBeGreaterThan(wall);
            expect(y, at).toBeLessThan(legTop);
          }
        });
      }
    }
    // Sığmayan yalnızca boğazdaki oktur, yalnızca A₂ ≤ 14 cm²'de; A₂ = 2 bunlardandır. Giriş ve çıkışta ok hep sığar.
    const list = crowded.map(({ at }) => at).join('; ');
    expect(crowded.every(({ station, a2 }) => station === 2 && a2 <= 14), list).toBe(true);
    expect(crowded.some(({ a2 }) => a2 === 2), list).toBe(true);
    // Seçenek kapalıyken oklar eksendedir (döküm de bunu sabitler).
    const closed = draw(842, page(12.5), { probes: false }).shapes.find(
      (s) => s.kind === 'stroke' && s.color === THEME.dynamic && s.lineWidth === 3 && s.points.length === 6,
    );
    expect(new Set(closed!.points.map(([, y]) => y))).toEqual(new Set([layoutOf(842).centerY]));
  });

  it('kesik uç dişlidir ve tüpün iç genişliğini tam kaplar', () => {
    const edge = cutEdge(10, 20, 100);
    expect(edge[0]).toEqual([10, 100]);
    expect(edge.at(-1)).toEqual([20, 100]);
    expect(new Set(edge.map(([, y]) => y)).size).toBe(2);
  });
});

describe('ölçme tüplü çizimin yazıları', () => {
  /** Sayfanın uç durumları ve aralık uçları */
  const EDGES: Record<string, VenturiParams> = {
    varsayılan: page(50),
    'gösteri sonu': page(12.5),
    'p₂ ≈ 0': page(10),
    'vakum sınırı': page(9.5),
    vakum: page(6),
    'kavitasyon sınırı': page(5.5),
    kavitasyon: page(2, 6),
    'v₁ 6, vakum sınırı': page(25.5, 6),
    'v₁ 6, kavitasyon sınırı': page(16, 6),
    'v₁ 6, düz boru': page(50, 6),
    'en yavaş, düz boru': page(50, 0.2),
    'en yavaş, en dar': page(2, 0.2),
    'en dar, v₁ 2': page(2),
  };

  it('hiçbir genişlik sınıfında, uç durumda ve yazı tipinde iki yazı üst üste binmez; yazı tüpe binmez, tuvalden taşmaz', () => {
    const problems: string[] = [];
    for (const width of CANVAS_WIDTHS) {
      const { height } = size(width);
      for (const [name, params] of Object.entries(EDGES)) {
        const { pairs, layout } = pairsOf(width, params);
        for (const charWidth of [INTER, DEJAVU, DEJAVU * 1.1]) {
          for (const highlight of [null, 'elevation'] as const) {
            const texts = draw(width, params, { charWidth, highlight }).texts.filter((t) => t.top < layout.centerY);
            const where = `${name}, ${width} px, ${charWidth.toFixed(1)} px/karakter${highlight ? ', yükseklik' : ''}`;
            texts.forEach((a, i) => {
              for (const b of texts.slice(i + 1)) if (intersects(a, b)) problems.push(`${where}: "${a.text}" ile "${b.text}"`);
              for (const pair of pairs) if (intersects(a, pair.box)) problems.push(`${where}: "${a.text}" tüpün üstünde`);
              if (a.left < -0.5 || a.right > width + 0.5 || a.top < 0 || a.bottom > height) {
                problems.push(`${where}: "${a.text}" tuvalden taşıyor`);
              }
            });
          }
        }
      }
    }
    expect(problems).toEqual([]);
  });

  const texts = (width: number, params: VenturiParams, charWidth = DEJAVU) =>
    draw(width, params, { charWidth }).texts.map((t: DrawnText) => t.text);

  it('kesikli çizginin adı "durma basıncı"dır: dar ekranda önce formül düşer, ad 262 px\'lik tuvalde de kalır', () => {
    for (const charWidth of [INTER, DEJAVU, DEJAVU * 1.1]) {
      for (const params of Object.values(EDGES)) {
        const wide = texts(842, params, charWidth);
        expect(wide).toEqual(expect.arrayContaining(['durma basıncı  ', 'p', ' + ', '½ρv²']));
        for (const width of [262, 332]) {
          const narrow = texts(width, params, charWidth);
          const name = narrow.includes('durma basıncı') || (narrow.includes('durma') && narrow.includes('basıncı'));
          expect(name, `${width} px`).toBe(true);
          expect(narrow).not.toContain('½ρv²');
        }
      }
    }
    expect(texts(262, page(50))).not.toContain('toplam basınç  ');
  });

  it('ad seçimi: sığan en uzun yazım; hiçbiri sığmazsa iki satır', () => {
    const measure = (text: string) => [...text].length * 7;
    const flat = (lines: ReturnType<typeof stagnationNameLines>) => lines.map((runs) => runs.map((r) => r.text).join(''));
    expect(flat(stagnationNameLines(1000, measure))).toEqual(['durma basıncı  p + ½ρv²']);
    expect(flat(stagnationNameLines(13 * 7, measure))).toEqual(['durma basıncı']);
    expect(flat(stagnationNameLines(60, measure))).toEqual(['durma', 'basıncı']);
  });

  it('statik basınç eğrisi, ölçek etiketi ve geçerlilik sınırı çizilmez; sıfır çizgisinin adı vardır', () => {
    for (const width of CANVAS_WIDTHS) {
      for (const params of Object.values(EDGES)) {
        const { shapes, texts: drawn } = draw(width, params);
        expect(shapes.some((s) => s.kind === 'stroke' && s.color === THEME.staticColor && s.points.length > 40)).toBe(false);
        expect(shapes.some((s) => s.color === THEME.bad)).toBe(false);
        expect(drawn.some((t) => t.text.startsWith('ölçek'))).toBe(false);
        expect(drawn.some((t) => t.text.startsWith('atm'))).toBe(true);
      }
    }
    // Sütunlu çizimde eğri vardır (sınamanın kendisi doğru şeyi arıyor).
    const columns = draw(842, page(12.5), { probes: false }).shapes;
    expect(columns.some((s) => s.kind === 'stroke' && s.color === THEME.staticColor && s.points.length > 40)).toBe(true);
  });

  it('boş tüpün yanında, sığıyorsa "vakum" yazar', () => {
    expect(texts(842, page(6))).toContain('vakum');
    expect(texts(262, page(6))).toContain('vakum');
    expect(texts(842, page(12.5))).not.toContain('vakum');
  });

  it('ekran okuyucu metni tüpleri ve boğazdaki iki okumayı anlatır', () => {
    // Değer ile birim arasındaki dar bölünemez boşluk düz boşlukla karşılaştırılır.
    const label = (params: VenturiParams) => probesLabel(solveVenturi(toVenturiInput(params))).replace(/\u202f/g, ' ');
    expect(label(page(12.5))).toContain('Boğazda sol tüp 20,0 kPa, sağ tüp 52,0 kPa gösteriyor; aradaki fark 32,0 kPa.');
    expect(label(page(6))).toContain('Boğazda sol tüp boş: statik basınç atmosferin 86,9 kPa altında; sağ tüp 52,0 kPa gösteriyor.');
    expect(label(page(2, 6))).toContain('Boğazda kavitasyon var: sol tüp boş, model geçerli değil; sağ tüp 68,0 kPa gösteriyor.');
    for (const params of Object.values(EDGES)) {
      expect(label(params)).toMatch(/^Venturi borusu ve her kesitte iki üstü açık tüp: soldaki çepere açılan küçük delikten/);
    }
  });
});

describe('ölçme tüplü çizimde tutamaç', () => {
  it('boğazın alt duvarındadır; üst duvardaki delik açık kalır', () => {
    for (const width of CANVAS_WIDTHS) {
      const { layout, input, pairs } = pairsOf(width, page(25));
      const top = handlePosition(layout, input, 'top');
      const bottom = handlePosition(layout, input, 'bottom');
      expect(top.y).toBeCloseTo(pairs[1]!.tapY, 10);
      expect(bottom.x).toBe(top.x);
      // Boğaz genişken tutamaç tam alt duvarın üstündedir.
      expect(bottom.y - layout.centerY).toBeCloseTo(layout.centerY - top.y, 10);
    }
  });

  it('her boğazda durma tüpünün kolunu ve akışa bakan ağzını örtmez; duvarla kesişmeye devam eder', () => {
    const a2 = venturiSim.range('a2', {});
    for (const width of [...CANVAS_WIDTHS, 300, 988]) {
      for (let i = 0; a2.min + i * a2.step <= a2.max + 1e-9; i++) {
        const params = page(a2.min + i * a2.step);
        const { layout, input, pairs } = pairsOf(width, params);
        const throat = pairs[1]!;
        const handle = handlePosition(layout, input, 'bottom');
        const where = `${width} px, A₂ = ${params.a2}`;
        // Kolun alt cam duvarı (1,5 px'lik çizginin alt kenarı) dairenin üstünde kalır; ağız kolun sol ucundadır.
        const legBottom = throat.axisY + throat.leg / 2 + 1 + 0.75;
        expect(handle.y - HANDLE_RADIUS, where).toBeGreaterThan(legBottom);
        // Daire boğazın alt duvarına değer (dururken görünen 13 px'lik daire de).
        expect(handle.y - 13, where).toBeLessThanOrEqual(layout.centerY + (layout.centerY - throat.tapY) + 1e-9);
        // Kesit numarasının dairesi tutamacın dururken görünen 13 px'lik dairesinin altında kalır. Sürüklerken
        // görünen 16 px'lik daire geniş yerleşimde de numaradan uzaktır; dar yerleşimde ona en çok 2 px biner
        // (kabul edilen durum, `stationGap`).
        const circle = layout.centerY + layout.maxRadius + stationGap(layout, 'bottom');
        expect(circle - 9, where).toBeGreaterThan(handle.y + 13);
        const dragOverlap = handle.y + HANDLE_RADIUS - (circle - 9);
        if (layout.compact) expect(dragOverlap, where).toBeLessThanOrEqual(2);
        else expect(dragOverlap, where).toBeLessThan(0);
      }
    }
  });

  it('alt duvarda aşağı sürükleme boğazı genişletir; yol aynıdır', () => {
    const layout = layoutOf(842);
    const narrowed = draggedAreaFraction(layout, 0.25, 10, 1, 'top');
    expect(draggedAreaFraction(layout, 0.25, -10, 1, 'bottom')).toBeCloseTo(narrowed, 12);
    expect(draggedAreaFraction(layout, 0.25, 10, 1, 'bottom')).toBeGreaterThan(0.25);
    expect(draggedAreaFraction(layout, 0.25, 0, 3, 'bottom')).toBeCloseTo(0.25, 12);
  });

  it('düz boruda bile kesit numarasının dairesi tutamacın görünen dairesinin altında kalır ve tuvalden taşmaz', () => {
    /** Tutamacın görünen dairesinin yarıçapı [px] (`DragHandle.svelte`: 44 px'lik düğmede 9 px içeride) */
    const HANDLE_RADIUS = 13;
    const STATION_RADIUS = 9;
    for (const width of [...CANVAS_WIDTHS, 300, 988]) {
      const layout = layoutOf(width);
      const handle = handlePosition(layout, toVenturiInput(page(50)), 'bottom');
      const circle = layout.centerY + layout.maxRadius + stationGap(layout, 'bottom');
      expect(circle - STATION_RADIUS).toBeGreaterThan(handle.y + HANDLE_RADIUS);
      expect(circle + STATION_RADIUS).toBeLessThanOrEqual(layout.height);
    }
  });
});
