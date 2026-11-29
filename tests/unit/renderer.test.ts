import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ParticleField,
  arrowSize,
  chartDrop,
  computeLayout,
  draggedAreaFraction,
  pressureLimit,
  pressureShade,
  readTheme,
  speedShade,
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

  it('kavitasyonda sınır buhar basıncıdır; başka akışkanda mutlak sıfır', () => {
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
