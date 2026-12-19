import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ParticleField,
  arrowSize,
  arrowSpan,
  chartDrop,
  computeLayout,
  draggedAreaFraction,
  drawScene,
  machCue,
  placeCaption,
  placeStacks,
  pressureLimit,
  pressureShade,
  pressureTrust,
  readTheme,
  speedShade,
  totalPressureRuns,
  type Box,
  type Highlight,
  type Theme,
} from '@/components/sims/venturi/renderer';
import { chartScale, positionOf, requiredZoom } from '@/components/sims/venturi/scale';
import { P_ATM } from '@/lib/physics/constants';
import { FLUIDS } from '@/lib/physics/fluids';
import { PROFILE, solveVenturi, staticPressureAt, type VenturiInput } from '@/lib/physics/venturi';
import { toVenturiInput, type VenturiParams } from '@/lib/sim/venturi.sim';

/** Sayfanın varsayılanı: su, v1 = 2 m/s, p1 = 50 kPa; yalnızca boğaz değişir. */
const water = (a2: number, extra: Partial<VenturiParams> = {}): VenturiInput =>
  toVenturiInput({ fluid: 'water', v1: 2, a2, p1: 50_000, loss: false, ...extra });
const carburetor = toVenturiInput({ fluid: 'air', v1: 4, a2: 5, p1: 0, loss: false });

const shadeAtThroat = (input: VenturiInput) => pressureShade(PROFILE.station2, input, solveVenturi(input));

describe('boru dolgusunun tonu (statik basınç)', () => {
  it('giriş her zaman en koyu tondadır', () => {
    for (const input of [water(50), water(12.5), carburetor]) {
      expect(pressureShade(PROFILE.station1, input, solveVenturi(input))).toBeCloseTo(0, 10);
    }
  });

  it('küçük düşüş küçük, büyük düşüş büyük görünür: ton anlık aralığa oranlanmaz', () => {
    // 41 Pa'lık düşüş (tabloda iki kesit de 50,0 kPa) boğazı açık renge boyamamalı.
    expect(shadeAtThroat(water(49.5))).toBeLessThan(0.01);
    expect(shadeAtThroat(water(25))).toBeCloseTo(6000 / 26_000, 6);
    // Düşüş toplam basıncın yarısını geçince ton tam açıktır.
    expect(shadeAtThroat(water(12.5))).toBe(1);
    expect(shadeAtThroat(carburetor)).toBe(1);
  });

  it('boğaz daraldıkça ton tekdüze açılır', () => {
    const shades = [50, 40, 30, 25, 20, 15, 12.5].map((a2) => shadeAtThroat(water(a2)));
    for (let i = 1; i < shades.length; i++) expect(shades[i]).toBeGreaterThanOrEqual(shades[i - 1] as number);
  });

  it('düz boruda ve basınçsız durumda sıfıra bölmez', () => {
    expect(shadeAtThroat(water(50))).toBe(0);
    const still = toVenturiInput({ fluid: 'water', v1: 0, a2: 50, p1: 0, loss: false });
    expect(shadeAtThroat(still)).toBe(0);
  });

  it('model geçersizken ton geçerlilik sınırında doyar, eksi megapaskallara göre ölçeklenmez', () => {
    const input = water(2);
    const result = solveVenturi(input);
    expect(result.cavitating).toBe(true);
    expect(shadeAtThroat(input)).toBe(1);
    // Daralmanın ortası: düşüş, giriş ile sınır arasındaki aralığa (149 kPa) oranlanır.
    // Modelin 1,25 MPa'lık düşüşüne oranlansaydı ton 0,01'de, neredeyse koyu kalırdı.
    const x = (PROFILE.convergeStart + PROFILE.throatStart) / 2;
    const limit = pressureLimit(input, result) as number;
    const expected = (result.p1Gauge - staticPressureAt(x, input, result)) / (result.p1Gauge - limit);
    expect(expected).toBeGreaterThan(0.05);
    expect(pressureShade(x, input, result)).toBeCloseTo(expected, 10);
  });
});

describe('akış izinin tonu (hız)', () => {
  it('tam turuncu için hız en az iki katına çıkmalı', () => {
    const slight = solveVenturi(water(49.5));
    expect(speedShade(slight.v2, slight)).toBeLessThan(0.02);
    const doubled = solveVenturi(water(25));
    expect(speedShade(doubled.v2, doubled)).toBe(1);
    expect(speedShade(doubled.v1, doubled)).toBe(0);
    expect(speedShade(3, doubled)).toBeCloseTo(0.5, 10);
  });

  it('düz boruda tanımlıdır', () => {
    const straight = solveVenturi(water(50));
    expect(speedShade(straight.v2, straight)).toBe(0);
  });
});

describe('geçerlilik sınırı ve grafik ölçeği', () => {
  it('model geçerliyken sınır yoktur', () => {
    const input = water(12.5);
    expect(pressureLimit(input, solveVenturi(input))).toBeNull();
    expect(chartDrop(input, solveVenturi(input))).toBe(32_000);
  });

  it('kavitasyonda sınır buhar basıncıdır; başka akışkanda mutlak vakum', () => {
    const cavitating = water(2);
    expect(pressureLimit(cavitating, solveVenturi(cavitating))).toBe((FLUIDS.water.vaporPressure as number) - P_ATM);
    const oil = toVenturiInput({ fluid: 'oil', v1: 2, a2: 2, p1: 50_000, loss: false });
    expect(solveVenturi(oil).unphysical).toBe(true);
    expect(pressureLimit(oil, solveVenturi(oil))).toBe(-P_ATM);
  });

  it('geçersiz durumda ölçek sınırı sığdırır, modelin eksi megapaskallık değerini değil', () => {
    const input = water(2);
    const result = solveVenturi(input);
    const limit = pressureLimit(input, result) as number;
    expect(result.dyn2).toBeCloseTo(1_250_000, 3);
    expect(chartDrop(input, result)).toBeCloseTo(result.total1 - limit, 6);

    const zoom = requiredZoom(result.total1, chartDrop(input, result));
    expect(zoom).toBe(4); // sınırsız hesapla 32 olurdu: sütunlar görünmez hale gelirdi
    expect(positionOf(limit, chartScale(result.total1, zoom))).toBeLessThanOrEqual(1);
  });

  it('geçersiz bölgede boğaz daralsa da ölçek artık uzaklaşmaz', () => {
    // Su, varsayılan: kavitasyon A2 = 6 ile 5,5 cm² arasında başlar.
    expect(solveVenturi(water(6)).cavitating).toBe(false);
    for (const a2 of [5.5, 5, 4, 3, 2]) {
      const input = water(a2);
      const result = solveVenturi(input);
      expect(result.cavitating).toBe(true);
      expect(requiredZoom(result.total1, chartDrop(input, result))).toBe(4);
    }
  });
});

describe('hız okları (durağan gösterim)', () => {
  /** 360 px'lik telefonda en uzun ok: boru genişliği 284 px'in %16'sı */
  const MAX = 284 * 0.16;

  it('boy hızla orantılıdır: 10 kat hız, 10 kat boy', () => {
    const slow = arrowSize(4, 40, MAX);
    const fast = arrowSize(40, 40, MAX);
    expect(fast.length).toBeCloseTo(MAX, 10);
    expect(fast.length / slow.length).toBeCloseTo(10, 6);
  });

  it('kısa okta uç küçülür, ok gövdesiz kalmaz', () => {
    const slow = arrowSize(4, 40, MAX);
    expect(slow.head).toBeLessThan(slow.length);
    expect(arrowSize(40, 40, MAX).head).toBe(8);
  });

  it('çok küçük hızda ok seçilebilir bir alt sınırda kalır', () => {
    expect(arrowSize(0.1, 150, MAX).length).toBe(4);
  });

  it('ölçek girişe bağlı ve kademelidir: en uzun ok giriş hızının 4, 8, 16... katıdır', () => {
    // Düz boru, gösterinin sonu (2,5) ve Venturimetre (4) aynı kademededir.
    expect(arrowSpan(1)).toBe(4);
    expect(arrowSpan(2.5)).toBe(4);
    expect(arrowSpan(4)).toBe(4);
    expect(arrowSpan(50 / 12)).toBe(8); // A₂ = 12 cm²: oran 4,17
    expect(arrowSpan(25)).toBe(32);
    // Venturimetre ayarının oranı kayan noktada tam 4 çıkmasa da üst kademeye atlamaz.
    expect(arrowSpan(solveVenturi(water(12.5)).areaRatio)).toBe(4);
  });
});

describe('boğaz tutamacını sürükleme', () => {
  const phone = computeLayout(300, 300);

  it('tutamacı yakalamak değeri değiştirmez', () => {
    for (const start of [0.04, 0.25, 0.6, 1]) expect(draggedAreaFraction(phone, start, 0)).toBeCloseTo(start, 12);
    expect(draggedAreaFraction(phone, 0.25, 0, 3)).toBeCloseTo(0.25, 12);
  });

  it('fare duvarı bire bir izler: 10 px aşağı, yarıçap 10 px küçülür', () => {
    const fraction = draggedAreaFraction(phone, 0.25, 10);
    expect(Math.sqrt(fraction) * phone.maxRadius).toBeCloseTo(0.5 * phone.maxRadius - 10, 10);
  });

  it('dokunmatikte kazanç yolu uzatır: bir piksel en fazla bir kaydırıcı adımı kadar oynatır', () => {
    const gained = draggedAreaFraction(phone, 0.25, 30, 3);
    expect(gained).toBeCloseTo(draggedAreaFraction(phone, 0.25, 10), 12);
    // A₂ = 12,5 cm² civarında 1 px: kazançsız 1,3 cm² (üç adım), kazançla 0,44 cm² (bir adım)
    const stepCm2 = (gain: number) => (0.25 - draggedAreaFraction(phone, 0.25, 1, gain)) * 50;
    expect(stepCm2(1)).toBeGreaterThan(1);
    expect(stepCm2(3)).toBeLessThan(0.5);
  });

  it('aralığın dışına taşmaz', () => {
    expect(draggedAreaFraction(phone, 0.25, 1000)).toBe(0);
    expect(draggedAreaFraction(phone, 0.25, -1000)).toBe(1);
  });
});

describe('parçacık izleri', () => {
  /** Tuval yerine: çizilen alt yolların uç noktalarını kaydeder. */
  class RecordingPath {
    readonly strokes: Array<{ from: number; to: number }> = [];
    moveTo(x: number): void {
      this.strokes.push({ from: x, to: x });
    }
    lineTo(x: number): void {
      (this.strokes.at(-1) as { to: number }).to = x;
    }
  }

  const layout = computeLayout(988, 460);
  const pipeWidth = layout.pipeRight - layout.pipeLeft;
  const theme = { dynamic: '#ff9d4d' } as Theme;

  /** Çizilen izler: [baş konumu (0-1), uzunluk px] */
  function streaks(field: ParticleField, input: VenturiInput): Array<{ head: number; length: number }> {
    vi.stubGlobal('Path2D', RecordingPath);
    const paths = new Set<RecordingPath>();
    const ctx = { stroke: (path: RecordingPath) => paths.add(path) } as unknown as CanvasRenderingContext2D;
    field.draw(ctx, layout, input, solveVenturi(input), theme);
    return [...paths].flatMap((path) =>
      path.strokes.map(({ from, to }) => ({ head: (to - layout.pipeLeft) / pipeWidth, length: to - from })),
    );
  }

  const advance = (field: ParticleField, input: VenturiInput, steps: number, dt: number) => {
    for (let i = 0; i < steps; i++) field.advance(dt, input);
  };

  afterEach(() => vi.unstubAllGlobals());

  it('iz uzunluğu ekranın yenileme hızına bağlı değildir', () => {
    const input = water(12.5);
    const at60 = new ParticleField(120);
    const at120 = new ParticleField(120);
    advance(at60, input, 6, 1 / 60);
    advance(at120, input, 12, 1 / 120);
    const lengths = (field: ParticleField) =>
      streaks(field, input)
        .map((s) => s.length)
        .sort((a, b) => a - b);
    const a = lengths(at60);
    const b = lengths(at120);
    expect(a).toHaveLength(120);
    a.forEach((length, i) => expect(length).toBeCloseTo(b[i] as number, 1));
  });

  it('iz, parçacığın 1/30 saniyede aldığı yoldur: boğazda girişin 4 katı', () => {
    const input = water(12.5);
    const field = new ParticleField(400);
    advance(field, input, 3, 1 / 60);
    const all = streaks(field, input);
    const mean = (from: number, to: number) => {
      const lengths = all.filter((s) => s.head > from && s.head < to).map((s) => s.length);
      expect(lengths.length).toBeGreaterThan(5);
      return lengths.reduce((sum, length) => sum + length, 0) / lengths.length;
    };
    // v1 = 2 m/s, boru boyu saniyede 2/9: 1/30 s'de 952 px'in 2/270'i
    const inlet = mean(0.05, PROFILE.convergeStart);
    expect(inlet).toBeCloseTo((pipeWidth * 2) / 9 / 30, 1);
    // Tamamı boğazın içinde kalan izler (boğaz girişinden yeterince uzak başlar)
    expect(mean(PROFILE.throatStart + 0.04, PROFILE.throatEnd) / inlet).toBeCloseTo(4, 1);
  });
});

describe('akış izlerinin kılıfı', () => {
  /** Çizim sırasını kaydeden tuval: her `stroke` çağrısının o anki rengi ve kalınlığı. */
  function recordStrokes(field: ParticleField, input: VenturiInput) {
    vi.stubGlobal(
      'Path2D',
      class {
        moveTo(): void {}
        lineTo(): void {}
      },
    );
    const strokes: Array<{ style: string; width: number; path: unknown }> = [];
    const state = { strokeStyle: '', lineWidth: 0, lineCap: '' };
    const ctx = Object.assign(state, {
      stroke: (path: unknown) => strokes.push({ style: state.strokeStyle, width: state.lineWidth, path }),
    }) as unknown as CanvasRenderingContext2D;
    field.draw(ctx, computeLayout(988, 460), input, solveVenturi(input), { dynamic: '#ff9d4d' } as Theme);
    return strokes;
  }

  /** "rgb(r g b)" ya da "rgb(r g b / a)" -> kanallar ve alfa */
  function parseRgb(color: string): { rgb: [number, number, number]; alpha: number } {
    const match = /^rgb\((\d+) (\d+) (\d+)(?: \/ ([\d.]+))?\)$/.exec(color);
    if (!match) throw new Error(`beklenmeyen renk: ${color}`);
    return { rgb: [Number(match[1]), Number(match[2]), Number(match[3])], alpha: Number(match[4] ?? 1) };
  }

  /** WCAG göreli parlaklık */
  const luminance = (rgb: readonly number[]) =>
    rgb
      .map((value) => value / 255)
      .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
      .reduce((sum, c, i) => sum + c * ([0.2126, 0.7152, 0.0722][i] as number), 0);
  const contrast = (a: readonly number[], b: readonly number[]) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
    return (hi + 0.05) / (lo + 0.05);
  };

  afterEach(() => vi.unstubAllGlobals());

  it('her iz önce daha kalın, koyu bir kılıfla, sonra kendi rengiyle çizilir', () => {
    const strokes = recordStrokes(new ParticleField(60), water(12.5));
    const casing = strokes.slice(0, strokes.length / 2);
    const coloured = strokes.slice(strokes.length / 2);
    expect(casing.length).toBeGreaterThan(0);
    // Aynı yollar, aynı sırayla iki kez: altta kılıf, üstte renk.
    expect(coloured.map((stroke) => stroke.path)).toEqual(casing.map((stroke) => stroke.path));
    for (const stroke of casing) {
      expect(stroke.style).toBe(casing[0]?.style);
      expect(stroke.width).toBe((coloured[0]?.width ?? 0) + 2);
    }
    // Renk, giriş hızındaki kremden en hızlı kesitteki turuncuya gider.
    expect(coloured[0]?.style).toBe('rgb(255 240 214)');
    expect(coloured.at(-1)?.style).toBe('rgb(255 157 77)');
  });

  it('kılıf, en düşük basınçlı kesitin açık dolgusuna karşı en az 3:1 kontrast verir', () => {
    const [first] = recordStrokes(new ParticleField(60), water(12.5));
    const { rgb, alpha } = parseRgb(first?.style ?? '');
    // Turuncu iz hep en açık dolgunun (--c-static-pale) üstündedir; tek başına 1,5:1'de kalır.
    const pale = [207, 225, 255] as const;
    expect(contrast([255, 157, 77], pale)).toBeLessThan(2);
    // Yarı saydam kılıf dolgunun üstüne biner; izi zeminden ayıran odur.
    const blended = rgb.map((channel, i) => channel * alpha + (pale[i] as number) * (1 - alpha));
    expect(contrast(blended, pale)).toBeGreaterThanOrEqual(3);
  });
});

describe('tema', () => {
  it('yükseklik teriminin rengini de okur', () => {
    vi.stubGlobal('getComputedStyle', () => ({
      getPropertyValue: (name: string) => (name === '--c-elevation' ? ' #00ff00 ' : ''),
    }));
    const theme = readTheme({} as Element);
    expect(theme.elevation).toBe('#00ff00');
    expect(theme.dynamic).toBe('#ff9d4d');
    vi.unstubAllGlobals();
  });
});

/** Tuval yerine: çizim çağrılarını, o anki durumla (renk, hiza, yazı tipi, kesik çizgi) kaydeder. */
interface Call {
  name: string;
  args: unknown[];
  fillStyle: string;
  strokeStyle: string;
  textAlign: string;
  textBaseline: string;
  font: string;
  dash: number[];
  /** Kırpma etkin mi? (boru içi ve taramalar) */
  clipped: boolean;
}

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

/**
 * Yarı kalın 11 px yazıda karakter başına genişlik [px]; tuvaldeki etiketlerde ölçülen aralığın
 * üst ucu: Inter 5,4-6,0; DejaVu Sans 6,4-7,3.
 */
const INTER = 6.0;
const DEJAVU = 7.2;

interface Recording {
  calls: Call[];
  /** Hız oklarının gövdeleri: [başlangıç x, bitiş x] */
  shafts: Array<[number, number]>;
}

/**
 * Sahneyi kayıt tutan sahte bir tuvale çizer. Metin genişliği karakter sayısıyla orantılıdır;
 * `charWidth` ile dar ve geniş sistem yazı tipleri taklit edilir (tuval metni CSS'ten etkilenmez,
 * gerçek genişlik ancak cihazda belli olur).
 */
function record(
  width: number,
  params: VenturiParams,
  options: { charWidth?: number; highlight?: Highlight } = {},
): Recording {
  const { charWidth = DEJAVU, highlight = null } = options;
  const paths: Array<Array<{ move: boolean; x: number }>> = [];
  vi.stubGlobal(
    'Path2D',
    class {
      readonly points: Array<{ move: boolean; x: number }> = [];
      constructor() {
        paths.push(this.points);
      }
      moveTo(x: number): void {
        this.points.push({ move: true, x });
      }
      lineTo(x: number): void {
        this.points.push({ move: false, x });
      }
      closePath(): void {}
    },
  );

  const calls: Call[] = [];
  type State = Record<string, unknown> & { dash: number[]; clipped: boolean };
  let state: State = {
    fillStyle: '',
    strokeStyle: '',
    textAlign: 'start',
    textBaseline: 'alphabetic',
    font: '10px sans-serif',
    globalAlpha: 1,
    lineWidth: 1,
    dash: [],
    clipped: false,
  };
  const saved: State[] = [];
  const fontPx = () => Number(/([\d.]+)px/.exec(String(state.font))?.[1] ?? 10);
  const methods: Record<string, (...args: never[]) => unknown> = {
    save: () => saved.push({ ...state }),
    restore: () => {
      state = saved.pop() ?? state;
    },
    setLineDash: (dash: number[]) => {
      state.dash = dash;
    },
    clip: () => {
      state.clipped = true;
    },
    measureText: (text: string) => ({ width: [...text].length * charWidth * (fontPx() / 11) }),
    createLinearGradient: () => ({ addColorStop() {} }),
  };
  const ctx = new Proxy(
    {},
    {
      get(_, key: string) {
        if (key in state) return state[key];
        return (...args: unknown[]) => {
          calls.push({
            name: key,
            args,
            fillStyle: String(state.fillStyle),
            strokeStyle: String(state.strokeStyle),
            textAlign: String(state.textAlign),
            textBaseline: String(state.textBaseline),
            font: String(state.font),
            dash: state.dash,
            clipped: state.clipped,
          });
          return (methods[key] as ((...a: unknown[]) => unknown) | undefined)?.(...args);
        };
      },
      set(_, key: string, value) {
        state[key] = value;
        return true;
      },
    },
  ) as unknown as CanvasRenderingContext2D;

  const height = Math.round(Math.min(460, Math.max(300, width * (width < 520 ? 0.8 : 0.52))));
  const input = toVenturiInput(params);
  const result = solveVenturi(input);
  const zoom = requiredZoom(result.total1, chartDrop(input, result));
  drawScene(ctx, {
    layout: computeLayout(width, height),
    input,
    result,
    theme: THEME,
    highlight,
    particles: new ParticleField(0),
    still: true,
    timeSeconds: 0,
    scale: chartScale(result.total1, zoom),
    zoom,
  });
  vi.unstubAllGlobals();

  // Okların gövde yolu, uç yolundan önce kurulur: iki noktalı (git, çiz) parçalardır.
  const shaftPath = paths.find((points) => points.length > 0 && points.every((_, i) => points[i]?.move === (i % 2 === 0)));
  const shafts: Array<[number, number]> = [];
  for (let i = 0; i + 1 < (shaftPath?.length ?? 0); i += 2) {
    shafts.push([(shaftPath as Array<{ x: number }>)[i]?.x ?? 0, (shaftPath as Array<{ x: number }>)[i + 1]?.x ?? 0]);
  }
  return { calls, shafts };
}

interface Label extends Box {
  text: string;
  color: string;
  index: number;
  /** Metin, ayrılan genişliğe sığması için sıkıştırıldı mı? */
  squeezed: boolean;
}

/** Kaydedilen `fillText` çağrılarının kapladığı kutular. */
function labelsOf(calls: Call[], charWidth = DEJAVU): Label[] {
  return calls.flatMap((call, index) => {
    if (call.name !== 'fillText') return [];
    const [text, x, y, maxWidth] = call.args as [string, number, number, number | undefined];
    const size = Number(/([\d.]+)px/.exec(call.font)?.[1] ?? 10);
    const natural = [...text].length * charWidth * (size / 11);
    const width = maxWidth === undefined ? natural : Math.min(natural, maxWidth);
    const left = call.textAlign === 'right' ? x - width : call.textAlign === 'center' ? x - width / 2 : x;
    const top = call.textBaseline === 'bottom' ? y - size : call.textBaseline === 'top' ? y : y - size / 2;
    return [
      { text, color: call.fillStyle, index, left, right: left + width, top, bottom: top + size, squeezed: natural > width },
    ];
  });
}

/** Sütunların ve taramaların kapladığı kutular (`fillRect`, `strokeRect` ve tarama kırpması `rect`). */
function barsOf(calls: Call[]): Box[] {
  return calls.flatMap((call) => {
    if (!['fillRect', 'strokeRect', 'rect'].includes(call.name)) return [];
    const [x, y, w, h] = call.args as [number, number, number, number];
    if (Math.abs(w) < 0.5 || Math.abs(h) < 0.5) return [];
    return [{ left: Math.min(x, x + w), right: Math.max(x, x + w), top: Math.min(y, y + h), bottom: Math.max(y, y + h) }];
  });
}

const intersects = (a: Box, b: Box, slack = 0.5) =>
  Math.min(a.right, b.right) - Math.max(a.left, b.left) > slack && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > slack;

const DEMO_END: VenturiParams = { fluid: 'water', v1: 2, a2: 20, p1: 50_000, loss: false };
const FAST_AIR: VenturiParams = { fluid: 'air', v1: 6, a2: 2, p1: 200, loss: false };
const CAVITATING: VenturiParams = { fluid: 'water', v1: 6, a2: 2, p1: 50_000, loss: false };
const OIL_BELOW_ZERO: VenturiParams = { fluid: 'oil', v1: 6, a2: 2, p1: 50_000, loss: false };

/** Sayfanın ulaşabildiği durumlar: hazır ayarlar, gösteri sonu, geçersiz bölgeler, kayıp açık. */
const STATES: Record<string, VenturiParams> = {
  'düz boru': { ...DEMO_END, a2: 50 },
  'gösteri sonu': DEMO_END,
  venturimetre: { ...DEMO_END, a2: 12.5 },
  karbüratör: { fluid: 'air', v1: 4, a2: 5, p1: 0, loss: false },
  'hızlı hava': FAST_AIR,
  'hızlı hava, en yüksek giriş basıncı': { ...FAST_AIR, p1: 2000 },
  kavitasyon: CAVITATING,
  'kavitasyon sınırı': { ...DEMO_END, a2: 5.5 },
  'kavitasyon, giriş basıncı 0': { ...CAVITATING, p1: 0 },
  'kavitasyon, giriş basıncı 200 kPa': { ...CAVITATING, p1: 200_000 },
  'yağ, mutlak basınç sıfırın altında': OIL_BELOW_ZERO,
  'yağ, giriş basıncı 0': { ...OIL_BELOW_ZERO, p1: 0 },
  'gösteri sonu + kayıp': { ...DEMO_END, loss: true },
  'venturimetre + kayıp': { ...DEMO_END, a2: 12.5, loss: true },
  'kavitasyon + kayıp': { ...CAVITATING, loss: true },
  'yağ + kayıp': { ...OIL_BELOW_ZERO, loss: true },
  'hızlı hava + kayıp': { ...FAST_AIR, loss: true },
};

/** Tuval genişlikleri: 320, 360 ve 412 px'lik telefonlar, dar sütunlu masaüstü, geniş masaüstü. */
const WIDTHS = [260, 300, 352, 520, 640, 988];

describe('tuval etiketleri', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('hiçbir durumda, genişlikte ve yazı tipinde iki yazı üst üste binmez; yazı sütunun üstüne ya da tuvalin dışına düşmez', () => {
    const problems: string[] = [];
    for (const [name, params] of Object.entries(STATES)) {
      for (const width of WIDTHS) {
        for (const charWidth of [INTER, DEJAVU, DEJAVU * 1.1]) {
          for (const highlight of [null, 'elevation'] as const) {
            const layout = computeLayout(width, Math.round(Math.min(460, Math.max(300, width * (width < 520 ? 0.8 : 0.52)))));
            const { calls } = record(width, params, { charWidth, highlight });
            // Kesit adları ("giriş", "boğaz", "çıkış") borunun altındadır ve kendi kuralıyla
            // yerleşir (bkz. e2e: "çıkış" etiketi tuvalden taşmaz); burada grafiğin yazıları sınanır.
            const labels = labelsOf(calls, charWidth).filter((label) => label.top < layout.centerY);
            const bars = barsOf(calls);
            const where = `${name}, ${width} px, ${charWidth.toFixed(1)} px/karakter`;
            labels.forEach((a, i) => {
              for (const b of labels.slice(i + 1)) {
                if (intersects(a, b)) problems.push(`${where}: "${a.text}" ile "${b.text}"`);
              }
              if (bars.some((bar) => intersects(a, bar, 1))) problems.push(`${where}: "${a.text}" sütunun üstünde`);
              if (a.left < -0.5 || a.right > width + 0.5) problems.push(`${where}: "${a.text}" tuvalden taşıyor`);
            });
          }
        }
      }
    }
    expect(problems).toEqual([]);
  });

  it('değer etiketleri sütunlardan ve toplam basınç çizgisinden sonra çizilir', () => {
    for (const params of [CAVITATING, { ...CAVITATING, loss: true }, { ...DEMO_END, a2: 12.5, loss: true }]) {
      const { calls } = record(300, params);
      const lastBar = calls.findLastIndex((call) => ['fillRect', 'strokeRect'].includes(call.name));
      const totalLine = calls.findIndex((call) => call.name === 'stroke' && call.dash.join() === '7,5');
      expect(totalLine).toBeGreaterThan(lastBar);
      const values = labelsOf(calls).filter((label) => /Pa$|m\/s$/.test(label.text));
      expect(values.length).toBeGreaterThanOrEqual(6);
      for (const label of values) expect(label.index).toBeGreaterThan(totalLine);
    }
  });

  it('her kesitin yanında dinamik basınç, statik basınç ve hız yazar; dar ekranda çıkışınkiler yazılmaz', () => {
    const texts = (width: number) =>
      labelsOf(record(width, DEMO_END).calls)
        .filter((label) => /Pa$|m\/s$/.test(label.text))
        .map((label) => [label.text.replace(' ', ' '), label.color]);
    const inlet = [
      ['2,0 kPa', THEME.dynamic],
      ['50,0 kPa', THEME.staticColor],
      ['2,00 m/s', THEME.dynamic],
    ];
    // ½·1000·5² = 12,5 kPa; 50 + 2 − 12,5 = 39,5 kPa; 2 · 50/20 = 5 m/s
    const throat = [
      ['12,5 kPa', THEME.dynamic],
      ['39,5 kPa', THEME.staticColor],
      ['5,00 m/s', THEME.dynamic],
    ];
    expect(texts(300)).toEqual([...inlet, ...throat]);
    expect(texts(988)).toEqual([...inlet, ...throat, ...inlet]);
  });

  it('dar tuvalde geniş yazı tipiyle uzun boğaz değeri çıkış sütununa varmadan biter', () => {
    const layout = computeLayout(260, 300);
    const exitBarLeft = layout.pipeLeft + PROFILE.station3 * (layout.pipeRight - layout.pipeLeft) - layout.barWidth / 2;
    const labels = labelsOf(record(260, CAVITATING).calls);
    // ½·1000·150² = 11,25 MPa; 50 + 18 − 11 250 = −11 182 kPa
    const throatStatic = labels.find((label) => label.text === '−11,18 MPa');
    expect(throatStatic?.squeezed).toBe(true);
    expect(throatStatic?.right).toBeLessThanOrEqual(exitBarLeft - 3);
    // Aynı değer geniş tuvalde sıkıştırılmaz.
    expect(labelsOf(record(988, CAVITATING).calls).some((label) => label.squeezed)).toBe(false);
  });

  it('toplam basınç çizgisinin etiketinde terimler kendi rengindedir', () => {
    const runs = (width: number, highlight: Highlight = null) =>
      record(width, DEMO_END, { highlight }).calls.filter(
        (call) => call.name === 'fillText' && ['toplam basınç  ', 'p', ' + ', '½ρv²'].includes(call.args[0] as string),
      );
    for (const width of [260, 988]) {
      expect(runs(width).map((call) => [call.args[0], call.fillStyle])).toEqual([
        ['toplam basınç  ', THEME.text],
        ['p', THEME.staticColor],
        [' + ', THEME.text],
        ['½ρv²', THEME.dynamic],
      ]);
    }
    // Parçalar art arda, aralıksız yazılır: her biri öncekinin bittiği yerde başlar.
    const xs = runs(988).map((call) => call.args[1] as number);
    const widths = runs(988).map((call) => [...(call.args[0] as string)].length * DEJAVU * (12.5 / 11));
    xs.slice(1).forEach((x, i) => expect(x).toBeCloseTo((xs[i] as number) + (widths[i] as number), 6));
  });

  it('Ma > 0,3 iken boğaz yığınının altında uyarı yazar; boğaz basıncının altı dalgalı çizilir', () => {
    // v₂ = 6 · 25 = 150 m/s; Ma = 150 / 343 = 0,44
    const wide = labelsOf(record(988, FAST_AIR).calls);
    const cue = wide.find((label) => label.text.startsWith('Ma'));
    expect(cue?.text).toBe('Ma = 0,44 > 0,3');
    expect(cue?.color).toBe(THEME.warn);
    const throatSpeed = wide.find((label) => label.text === '150,00 m/s');
    expect(cue?.left).toBe(throatSpeed?.left);
    expect(cue?.top).toBeGreaterThan(throatSpeed?.top ?? Infinity);
    // Dar tuvalde sayı atılır, sınırın aşıldığı bilgisi kalır.
    expect(labelsOf(record(260, FAST_AIR).calls).map((label) => label.text)).toContain('Ma > 0,3');

    const waves = (params: VenturiParams) =>
      record(988, params).calls.filter((call) => call.name === 'quadraticCurveTo' && call.strokeStyle === THEME.warn);
    expect(waves(FAST_AIR).length).toBeGreaterThan(4);
    expect(waves(DEMO_END)).toHaveLength(0);
    expect(labelsOf(record(988, DEMO_END).calls).some((label) => label.text.startsWith('Ma'))).toBe(false);
  });

  it('sınır çizgisinin adı: suda buhar basıncı, buhar basıncı tanımsızsa mutlak vakum', () => {
    const texts = (params: VenturiParams) => labelsOf(record(988, params).calls).map((label) => label.text);
    expect(texts(CAVITATING)).toContain('buhar basıncı');
    expect(texts(OIL_BELOW_ZERO)).toContain('mutlak vakum');
    // "Mutlak sıfır" sıcaklığın sıfırıdır; basınç için kullanılmaz.
    expect(texts(OIL_BELOW_ZERO)).not.toContain('mutlak sıfır');
    expect(texts(DEMO_END)).not.toContain('buhar basıncı');
  });

  it('geçersiz değerin üstü, sığdırıldığı genişlik kadar çizilir', () => {
    const { calls } = record(260, CAVITATING);
    const label = labelsOf(calls).find((item) => item.text === '−11,18 MPa') as Label;
    const y = (label.top + label.bottom) / 2;
    // Üstü çizme: etiketten hemen sonra, aynı renkte, satırın ortasından yatay bir çizgi.
    const after = calls.slice(label.index + 1, label.index + 6);
    const from = after.find((call) => call.name === 'moveTo')?.args as [number, number];
    const to = after.find((call) => call.name === 'lineTo')?.args as [number, number];
    expect(after.find((call) => call.name === 'stroke')?.strokeStyle).toBe(THEME.staticColor);
    expect(from).toEqual([label.left, y]);
    expect(to[0]).toBeCloseTo(label.right, 6);
    expect(to[1]).toBe(y);
  });

  it('atmosfer çizgisinin adı: yer varsa sağda çizginin altında, yoksa boş kalan yerde', () => {
    const caption = (width: number, params: VenturiParams, charWidth = DEJAVU) =>
      labelsOf(record(width, params, { charWidth }).calls, charWidth).find((label) => label.text.startsWith('atm'));
    // Varsayılan: sağ kenara dayalı, tam ad.
    const usual = caption(260, DEMO_END);
    expect(usual?.text).toBe('atmosfer');
    expect(usual?.right).toBe(computeLayout(260, 300).pipeRight);
    // Kayıp açık, çıkış vakumda: taralı sütun çizginin iki yanına taşar; ad sola geçer.
    const lossy = caption(260, { ...CAVITATING, loss: true });
    expect(lossy?.left).toBe(computeLayout(260, 300).pipeLeft);
    // Geniş tuvalde her durumda tam ad yazılır.
    for (const params of Object.values(STATES)) expect(caption(988, params)?.text).toBe('atmosfer');
  });
});

describe('hız oklarının ölçeği (çizimde)', () => {
  afterEach(() => vi.unstubAllGlobals());

  const lengths = (params: VenturiParams) => record(988, params).shafts.map(([from, to]) => to - from);

  it('boğaz daralırken giriş ve çıkış oku yerinde durur, boğaz oku gerçek oranla uzar', () => {
    const [inlet, throat, exit] = lengths({ ...DEMO_END, a2: 50 }) as [number, number, number];
    expect(throat).toBeCloseTo(inlet, 6);
    expect(exit).toBeCloseTo(inlet, 6);

    for (const a2 of [20, 12.5]) {
      const [inletNow, throatNow, exitNow] = lengths({ ...DEMO_END, a2 }) as [number, number, number];
      expect(inletNow).toBeCloseTo(inlet, 6);
      expect(exitNow).toBeCloseTo(inlet, 6);
      // Gövde, okun ucunun içine kadar çizilir; oran okların tam boyunda aranır (bkz. arrowSize).
      expect(throatNow).toBeGreaterThan(inletNow * (50 / a2) * 0.9);
    }
  });
});

describe('statik basınç değerlerine güven', () => {
  const trust = (params: VenturiParams) => {
    const input = toVenturiInput(params);
    return pressureTrust(input, solveVenturi(input));
  };

  it('model geçerliyken her değer güvenilirdir', () => {
    expect(trust(DEMO_END)).toEqual(['ok', 'ok', 'ok']);
    expect(trust({ ...DEMO_END, loss: true })).toEqual(['ok', 'ok', 'ok']);
  });

  it('kavitasyonda yalnızca boğaz geçersizdir; çıkış giriş basıncına döner', () => {
    expect(trust(CAVITATING)).toEqual(['ok', 'invalid', 'ok']);
    expect(trust(OIL_BELOW_ZERO)).toEqual(['ok', 'invalid', 'ok']);
  });

  it('kayıp açıkken çıkış, sınırın üstünde kalsa bile geçersizdir: gerçek olmayan bir farktan türer', () => {
    // A₂ = 5,5 cm²: model boğazda −113 kPa verir (kavitasyon); kayıp o düşüşün %10'u, çıkış 33,7 kPa.
    const params = { ...DEMO_END, a2: 5.5, loss: true };
    const result = solveVenturi(toVenturiInput(params));
    expect(result.cavitating).toBe(true);
    expect(result.p3Gauge).toBeGreaterThan(30_000);
    expect(trust(params)).toEqual(['ok', 'invalid', 'invalid']);
    expect(trust({ ...OIL_BELOW_ZERO, loss: true })).toEqual(['ok', 'invalid', 'invalid']);
  });

  it('Ma > 0,3 iken boğaz şüphelidir; kayıp açıksa ondan türeyen çıkış da', () => {
    expect(trust(FAST_AIR)).toEqual(['ok', 'doubtful', 'ok']);
    expect(trust({ ...FAST_AIR, loss: true })).toEqual(['ok', 'doubtful', 'doubtful']);
  });
});

describe('değer etiketlerinin yerleşimi', () => {
  const LINE = 14;
  /** Giriş, boğaz ve çıkış sütunlarının sol kenarı */
  const lefts = (layout: ReturnType<typeof computeLayout>) =>
    [PROFILE.station1, PROFILE.station2, PROFILE.station3].map(
      (station) => layout.pipeLeft + station * (layout.pipeRight - layout.pipeLeft) - layout.barWidth / 2,
    );
  const request = (layout: ReturnType<typeof computeLayout>, widths: number[][], yTotal = 24) =>
    lefts(layout).map((barLeft, i) => ({ barLeft, yTotal, widths: widths[i] as number[] }));

  it('dar ekranda çıkışın etiketi yoktur; öbür yığınlar komşu sütuna 3 px kala biter', () => {
    const layout = computeLayout(260, 300);
    const [inletLeft, throatLeft, exitLeft] = lefts(layout) as [number, number, number];
    const [inlet, throat, exit] = placeStacks(layout, request(layout, [[52, 52, 50], [63, 72, 67], [52, 52, 50]]), LINE);
    expect(exit).toBeNull();
    expect(inlet).toMatchObject({ x: inletLeft + layout.barWidth + 6, align: 'left' });
    expect(inlet?.maxWidth).toBeCloseTo(throatLeft - 3 - (inlet?.x ?? 0), 10);
    expect(throat?.maxWidth).toBeCloseTo(exitLeft - 3 - (throat?.x ?? 0), 10);
    // DejaVu Sans ile 72 px tutan "−11,18 MPa" bu aralığa sığmaz: sıkıştırılarak yazılır.
    expect(throat?.maxWidth).toBeLessThan(72);
    expect(throat?.maxWidth).toBeGreaterThan(60);
  });

  it('satırlar toplam basınç çizgisinin hemen altından, satır aralığıyla dizilir', () => {
    const layout = computeLayout(260, 300);
    const [inlet] = placeStacks(layout, request(layout, [[52, 52, 50], [52, 52, 50], [52, 52, 50]], 40), LINE);
    expect(inlet?.rows).toEqual([47, 61, 75]);
  });

  it('yığın grafiğin altından taşmaz: satır sayısı kadar yukarı çekilir', () => {
    const layout = computeLayout(988, 460);
    const stacks = placeStacks(layout, request(layout, [[60, 60, 60], [60, 60, 60, 100], [60, 60, 60]], layout.clipY), LINE);
    for (const stack of stacks) expect((stack?.rows.at(-1) ?? 0) + LINE / 2).toBeCloseTo(layout.clipY, 10);
    expect(stacks[1]?.rows).toHaveLength(4);
  });

  it('boğaz ile çıkış yığınları karşılıklı durur: sığmıyorlarsa aradaki yeri orantılı bölüşürler', () => {
    const layout = computeLayout(520, 300);
    const wide = request(layout, [[60, 60, 60], [90, 100, 90], [60, 70, 60]]);
    const [, throat, exit] = placeStacks(layout, wide, LINE);
    const free = (exit?.x ?? 0) - (throat?.x ?? 0) - 8;
    expect(100 + 70).toBeGreaterThan(free);
    expect(throat?.maxWidth).toBeCloseTo((free * 100) / 170, 10);
    expect(exit?.maxWidth).toBeCloseTo((free * 70) / 170, 10);
    expect((throat?.x ?? 0) + (throat?.maxWidth ?? 0)).toBeLessThanOrEqual((exit?.x ?? 0) - (exit?.maxWidth ?? 0) - 8 + 1e-9);

    // Sığıyorlarsa hiçbiri daralmaz: her birine, ötekinin bıraktığı yer kalır.
    const narrow = request(layout, [[40, 40, 40], [50, 60, 50], [40, 45, 40]]);
    const [, throatFits, exitFits] = placeStacks(layout, narrow, LINE);
    expect(throatFits?.maxWidth).toBeGreaterThanOrEqual(60);
    expect(exitFits?.maxWidth).toBeGreaterThanOrEqual(45);
  });
});

describe('atmosfer çizgisinin adının yeri', () => {
  /** 320 px'lik telefonun grafiği; ad DejaVu Sans ile 56 px, kısa yazımı 24 px. */
  const area = { left: 8, right: 252, top: 15, bottom: 159, lineY: 48 };
  const NAMES = [
    { text: 'atmosfer', width: 56 },
    { text: 'atm', width: 24 },
  ];
  const HEIGHT = 11;
  const inletBar: Box = { left: 25, right: 49, top: 24, bottom: 48 };
  const exitBar: Box = { left: 216, right: 240, top: 24, bottom: 48 };

  it('boşken: sağda, çizginin hemen altında', () => {
    expect(placeCaption(NAMES, HEIGHT, area, [inletBar, exitBar])).toEqual({ text: 'atmosfer', x: 252, align: 'right', top: 51 });
  });

  it('sağ alt doluysa sırayla sağ üst, sol alt, sol üst denenir', () => {
    const throatLabel: Box = { left: 148, right: 213, top: 53, bottom: 64 };
    // Sağ üstte çıkış sütunu var; sol altta engel yok.
    expect(placeCaption(NAMES, HEIGHT, area, [inletBar, exitBar, throatLabel])).toEqual({
      text: 'atmosfer',
      x: 8,
      align: 'left',
      top: 51,
    });
    // Sütunlar çizgiye değmiyorsa (çizgi sütunların altında) sağ üst boştur.
    const high = (bar: Box) => ({ ...bar, bottom: 30 });
    expect(placeCaption(NAMES, HEIGHT, area, [high(inletBar), high(exitBar), throatLabel])).toMatchObject({
      align: 'right',
      top: 48 - 3 - HEIGHT,
    });
  });

  it('tam ad hiçbir yere sığmıyorsa kısa yazım, çizgiye bitişik kalarak yazılır', () => {
    const inletLabels: Box = { left: 55, right: 105, top: 25, bottom: 64 };
    const throatLabels: Box = { left: 148, right: 213, top: 25, bottom: 64 };
    expect(placeCaption(NAMES, HEIGHT, area, [inletBar, exitBar, inletLabels, throatLabels])).toEqual({
      text: 'atm',
      x: 252,
      align: 'right',
      top: 51,
    });
  });

  it('kısa yazıma da yer yoksa ad yazılmaz; grafiğin dışına da taşmaz', () => {
    const everything: Box = { left: 0, right: 260, top: 0, bottom: 200 };
    expect(placeCaption(NAMES, HEIGHT, area, [everything])).toBeNull();
    // Çizgi grafiğin en üstündeyken "üstü" grafiğin dışıdır: yalnızca altı denenir.
    const top = placeCaption(NAMES, HEIGHT, { ...area, lineY: 16 }, [{ left: 150, right: 260, top: 16, bottom: 40 }]);
    expect(top).toEqual({ text: 'atmosfer', x: 8, align: 'left', top: 19 });
  });
});

describe('toplam basınç etiketi ve Mach uyarısı (yazım seçimi)', () => {
  const measure = (text: string) => [...text].length * 7;

  it('ad ile formül sığıyorsa birlikte, sığmıyorsa yalnızca renkli formül', () => {
    const full = totalPressureRuns(200, measure);
    expect(full.map((run) => run.text).join('')).toBe('toplam basınç  p + ½ρv²');
    expect(full.map((run) => run.kind)).toEqual(['plain', 'static', 'plain', 'dynamic']);
    // 23 karakter · 7 px = 161 px
    expect(totalPressureRuns(161, measure)).toHaveLength(4);
    const short = totalPressureRuns(160, measure);
    expect(short.map((run) => run.text).join('')).toBe('p + ½ρv²');
    expect(short.map((run) => run.kind)).toEqual(['static', 'plain', 'dynamic']);
  });

  it('Mach uyarısı: yer varsa sayıyla, yoksa yalnızca sınırla', () => {
    expect(machCue(150 / 343, 200, measure)).toBe('Ma = 0,44 > 0,3');
    expect(machCue(150 / 343, 60, measure)).toBe('Ma > 0,3');
  });
});
