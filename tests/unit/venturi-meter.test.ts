import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { overlaps, type Box } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { computeLayout } from '@/components/sims/venturi/geometry';
import {
  METER_START,
  METER_SWEEP,
  angleOf,
  dpAt,
  flowTicks,
  fractionOf,
  lossFraction,
  meterGeometry,
  meterLabel,
  meterLossNotice,
  meterNote,
  meterScale,
  meterSummary,
  meterTexts,
  meterVacuumNotice,
  niceCeil,
  pointAt,
  pressureTicks,
  tubeBoxes,
} from '@/components/sims/venturi/meter';
import { ParticleField, drawScene, type Highlight, type Theme } from '@/components/sims/venturi/renderer';
import { chartScale } from '@/components/sims/venturi/scale';
import { STAGES } from '@/components/sims/views';
import { solveVenturi } from '@/lib/physics/venturi';
import { toVenturiInput, venturiSim, type VenturiParams } from '@/lib/sim/venturi.sim';
import { RecordedPath, recordingCanvas, type DrawnShape, type Recording } from './support/recording-canvas';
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

/** Fark göstergeli sayfa: su ve A₂ = 12,5 cm² sabit; öğrenci giriş hızını değiştirir, hazır ayar p₁ ve kaybı verebilir. */
const page = (v1: number, extra: Partial<VenturiParams> = {}): VenturiParams => ({
  fluid: 'water',
  v1,
  a2: 12.5,
  p1: 200_000,
  loss: false,
  ...extra,
});

/** Kaydırıcının bütün adımları (0,2-6 m/s, 0,1 adım), giriş basıncının uçları ve kayıp açık/kapalı. */
const V1 = venturiSim.range('v1', {});
const SPEEDS = Array.from({ length: Math.round((V1.max - V1.min) / V1.step) + 1 }, (_, i) => Math.round((V1.min + i * V1.step) * 10) / 10);
const P1 = venturiSim.range('p1', { fluid: 'water' });
const GRID = SPEEDS.flatMap((v1) => [P1.min, 50_000, P1.max].flatMap((p1) => [false, true].map((loss) => page(v1, { p1, loss }))));

const solve = (params: VenturiParams) => {
  const input = toVenturiInput(params);
  return { input, result: solveVenturi(input) };
};

/** Sayfa genişlik sınıfları (320, 390, 584, 1280 px) için ölçülen tuval genişlikleri ve CSS'in verdiği yükseklik. */
const CANVAS_WIDTHS = [262, 332, 518, 842];
const layoutOf = (width: number) => computeLayout(width, stageBoxHeight(STAGES.venturi as never, width));

/** 11 px yarı kalın yazıda karakter başına genişlik: Inter ve DejaVu Sans'ın ölçülen üst uçları. */
const INTER = 6.0;
const DEJAVU = 7.2;

/** Dış halkanın bir yazısı ile bir okuma arasında kalan en az boşluk [px]; `meter.ts`teki `OUTER_READOUT_GAP` (dışa açık değil). */
const OUTER_READOUT_GAP = 8;

function draw(width: number, params: VenturiParams, options: { charWidth?: number; highlight?: Highlight; meter?: boolean } = {}): Recording {
  const { charWidth = DEJAVU, highlight = null, meter = true } = options;
  const { ctx, recording } = recordingCanvas(charWidth);
  const { input, result } = solve(params);
  vi.stubGlobal('Path2D', RecordedPath);
  drawScene(ctx, {
    layout: layoutOf(width),
    input,
    result,
    theme: THEME,
    highlight,
    particles: new ParticleField(0),
    still: true,
    timeSeconds: 0,
    scale: chartScale(result.total1, 1),
    zoom: 1,
    meter,
  });
  vi.unstubAllGlobals();
  return recording;
}

const intersects = (a: Box, b: Box, slack = 0.5) =>
  Math.min(a.right, b.right) - Math.max(a.left, b.left) > slack && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > slack;

/** Kutunun bir noktaya en yakın uzaklığı. */
const distance = (box: Box, x: number, y: number) =>
  Math.hypot(Math.max(box.left - x, 0, x - box.right), Math.max(box.top - y, 0, y - box.bottom));

afterEach(() => vi.unstubAllGlobals());

describe('fark basınç göstergesi: ölçek ve ibre', () => {
  it('ölçek sabittir: sayfadaki en büyük farkın yuvarlak üstü; giriş hızı, giriş basıncı ve kayıp onu değiştirmez', () => {
    const first = meterScale(solve(page(2)).input);
    // v₁,max = 6 m/s, A₁/A₂ = 4: ½ · 1000 · 36 · 15 = 270 kPa → kadranın sonu 300 kPa; Q 0-30 L/s.
    expect(dpAt(0.005 * V1.max, solve(page(2)).input)).toBeCloseTo(270_000, 6);
    expect(first).toEqual({ full: 300_000, dpStep: 50_000, qMax: 30, qStep: 5 });
    for (const params of GRID) expect(meterScale(solve(params).input), JSON.stringify(params)).toEqual(first);
    // Kadranın geometrisi de durumdan bağımsızdır: göstergede yalnızca ibreler ve kayıp işareti oynar.
    for (const width of CANVAS_WIDTHS) {
      const geometry = meterGeometry(layoutOf(width), solve(page(2)).input);
      for (const params of GRID) expect(meterGeometry(layoutOf(width), solve(params).input)).toEqual(geometry);
    }
    expect(niceCeil(270_000)).toBe(300_000);
    expect(niceCeil(300_000)).toBe(300_000);
    expect(niceCeil(31_000)).toBe(40_000);
  });

  it('ibrenin açısı Δp ile doğru orantılıdır; sıfır kadranın başıdır, en büyük fark kadranın içinde kalır', () => {
    const scale = meterScale(solve(page(2)).input);
    expect(angleOf(0)).toBe(METER_START);
    expect(angleOf(1)).toBeCloseTo(METER_START - METER_SWEEP, 12);
    for (const params of GRID) {
      const { result } = solve(params);
      const turned = METER_START - angleOf(fractionOf(result.deltaP, scale));
      // Dönülen açı / tarama = Δp / tam ölçek, her durumda aynı oranla.
      expect((turned / METER_SWEEP) * scale.full, JSON.stringify(params)).toBeCloseTo(result.deltaP, 6);
      expect(result.deltaP).toBeLessThan(scale.full);
    }
    // Gösteri: v₁ 2 → 4, Δp 30 → 120 kPa; ibre dört kat döner. Hattın basıncı ibreyi oynatmaz.
    const turn = (params: VenturiParams) => METER_START - angleOf(fractionOf(solve(params).result.deltaP, scale));
    expect(solve(page(2)).result.deltaP).toBeCloseTo(30_000, 6);
    expect(turn(page(4)) / turn(page(2))).toBeCloseTo(4, 10);
    expect(turn(page(4, { p1: 400_000 }))).toBe(turn(page(4)));
    expect(turn(page(4, { loss: true }))).toBe(turn(page(4)));
  });

  it('iç halka doğrusaldır: 10 kPa\'lık küçük, 50 kPa\'lık büyük bölmeler eşit aralıklı', () => {
    const ticks = pressureTicks(meterScale(solve(page(2)).input));
    expect(ticks).toHaveLength(31);
    expect(ticks.filter((tick) => tick.major).map((tick) => tick.dp)).toEqual([0, 50_000, 100_000, 150_000, 200_000, 250_000, 300_000]);
    ticks.forEach((tick, k) => expect(tick.fraction).toBeCloseTo(k / 30, 12));
  });

  it('dış halkanın debi bölmeleri kare yasasıyla yerleşir; ibre hangi debideyse o bölmeyi gösterir', () => {
    const { input } = solve(page(2));
    const scale = meterScale(input);
    const ticks = flowTicks(scale, input);
    expect(ticks.map((tick) => tick.q)).toEqual([0, 5, 10, 15, 20, 25, 30]);
    // Kesir (Q / 30 L/s)² · 270/300: bölmeler başta sıkışık, sonra seyrek.
    for (const tick of ticks) expect(tick.fraction).toBeCloseTo((tick.q / 30) ** 2 * 0.9, 12);
    const gaps = ticks.slice(1).map((tick, i) => tick.fraction - ticks[i]!.fraction);
    for (let i = 1; i < gaps.length; i++) expect(gaps[i]).toBeGreaterThan(gaps[i - 1]!);
    // İbre, modelin debisinin bölmesini gösterir; kesikli ibre debinin yarısının bölmesini (Δp/4).
    for (const v1 of SPEEDS) {
      const { result } = solve(page(v1));
      const q = result.flowRate;
      expect(fractionOf(result.deltaP, scale), `v₁ ${v1}`).toBeCloseTo(fractionOf(dpAt(q, input), scale), 12);
      expect(fractionOf(result.deltaP / 4, scale), `v₁ ${v1}`).toBeCloseTo(fractionOf(dpAt(q / 2, input), scale), 12);
    }
    const at20 = ticks.find((tick) => tick.q === 20)!;
    expect(fractionOf(solve(page(4)).result.deltaP, scale)).toBeCloseTo(at20.fraction, 12);
  });

  it('kalıcı kayıp işareti aynı Δp ölçeğinde p₁ − p₃\'tedir; kayıp kapalıyken yoktur', () => {
    const scale = meterScale(solve(page(2)).input);
    for (const params of GRID) {
      const { result } = solve(params);
      const mark = lossFraction(result, scale);
      if (!params.loss) {
        expect(mark, JSON.stringify(params)).toBeNull();
      } else {
        expect(mark, JSON.stringify(params)).toBeCloseTo((result.p1Gauge - result.p3Gauge) / scale.full, 12);
        // Model kaybı farkın %10'u sayar: işaret ibrenin onda biri kadar döner.
        expect(mark! / fractionOf(result.deltaP, scale)).toBeCloseTo(0.1, 10);
      }
    }
    // "Kayıplı ölçer": ibre 120 kPa'da, işaret 12 kPa'da.
    expect(lossFraction(solve(page(4, { loss: true })).result, scale)! * scale.full).toBeCloseTo(12_000, 6);
  });
});

describe('fark basınç göstergesi: çizim hesaplanan geometriyi izler', () => {
  const stroke = (shapes: DrawnShape[], color: string, test: (s: DrawnShape) => boolean) =>
    shapes.filter((s) => s.kind === 'stroke' && s.color === color && test(s));

  it('ibre, kesikli ibre ve kayıp işareti hesaplanan açıda ve boydadır', () => {
    let checked = 0;
    for (const width of CANVAS_WIDTHS) {
      const layout = layoutOf(width);
      for (const params of [page(0.2), page(2), page(4), page(6), page(4, { loss: true }), page(6, { loss: true }), page(1, { loss: true, p1: 50_000 })]) {
        const { input, result } = solve(params);
        const g = meterGeometry(layout, input);
        const scale = meterScale(input);
        const where = `${width} px, ${JSON.stringify(params)}`;
        const shapes = draw(width, params).shapes;
        const tip = (fraction: number, radius: number) => pointAt(g, angleOf(fraction), radius);
        const near = (point: [number, number] | undefined, expected: [number, number]) =>
          point !== undefined && Math.hypot(point[0] - expected[0], point[1] - expected[1]) < 1e-9;

        // İbre: merkezden hesaplanan uca, metin renginde 3 px'lik düz çizgi (altında 6 px'lik zemini).
        const needle = stroke(shapes, THEME.text, (s) => s.lineWidth === 3 && s.points.length === 2 && s.dash.length === 0);
        expect(needle, where).toHaveLength(1);
        expect(near(needle[0]!.points[0], [g.cx, g.cy]), where).toBe(true);
        expect(near(needle[0]!.points[1], tip(fractionOf(result.deltaP, scale), g.needle)), where).toBe(true);

        // Kesikli ibre: Δp/4'te, turuncu.
        const dashed = stroke(shapes, THEME.dynamic, (s) => s.dash.length > 0);
        expect(dashed, where).toHaveLength(1);
        expect(near(dashed[0]!.points[1], tip(fractionOf(result.deltaP / 4, scale), g.half)), where).toBe(true);

        // Kırmızı işaret: yalnızca kayıp açıkken, p₁ − p₃'te, halkanın içinde.
        const marks = stroke(shapes, THEME.bad, () => true);
        const mark = lossFraction(result, scale);
        if (mark === null) {
          expect(marks, where).toEqual([]);
          expect(shapes.some((s) => s.color === THEME.bad), where).toBe(false);
        } else {
          expect(marks, where).toHaveLength(1);
          expect(near(marks[0]!.points[0], tip(mark, g.r - 2)), where).toBe(true);
          expect(near(marks[0]!.points[1], tip(mark, g.r - 17)), where).toBe(true);
        }
        checked++;
      }
    }
    expect(checked).toBe(28);
  });

  it('ince borular deliklerden göstergeye çıkar; tutamacın sürüklediği boğaz yerinde durur', () => {
    for (const width of CANVAS_WIDTHS) {
      const layout = layoutOf(width);
      const { input } = solve(page(2));
      const g = meterGeometry(layout, input);
      const tubes = stroke(draw(width, page(2)).shapes, THEME.staticColor, (s) => s.lineWidth === 3 && s.points.length === 4);
      expect(tubes, `${width} px`).toHaveLength(2);
      tubes.forEach((tube, i) => {
        expect(tube.points[0]).toEqual([g.taps[i]!.x, g.taps[i]!.y]);
        expect(tube.points[3]).toEqual([g.ports[i], g.bodyBottom]);
      });
      // Delikler borunun üst çeperindedir; göstergenin gövdesi borunun üstünde kalır.
      expect(g.taps[0].y).toBeCloseTo(layout.centerY - layout.maxRadius, 9);
      expect(g.cy + g.r).toBeLessThan(g.elbowY);
      expect(g.elbowY).toBeLessThan(layout.centerY - layout.maxRadius);
      // + borusu kadranın soluna, − borusu sağına girer; iki borunun yatay kolları kesişmez.
      expect(g.taps[0].x).toBeLessThan(g.ports[0]);
      expect(g.ports[0]).toBeLessThan(g.cx);
      expect(g.cx).toBeLessThan(g.ports[1]);
      expect(g.ports[1]).toBeLessThan(g.taps[1].x);
    }
  });

  it('seçenek kapalıyken çizim 2b0813c ile aynıdır; açıkken başka yoldan geçer', () => {
    expect(closedPathDigests()).toEqual(GOLDEN);
    expect(closedPathDigests({ meter: false })).toEqual(GOLDEN);
    expect(closedPathDigests({ meter: true })).not.toEqual(GOLDEN);
  });
});

describe('fark basınç göstergesinin yazıları', () => {
  /** Uç durumlar: aralığın uçları, gösteri, kayıp açık/kapalı, iki katı hat basıncı, en düşük hat basıncında vakum. */
  const EDGES: Record<string, VenturiParams> = {
    'en küçük': page(0.2),
    varsayılan: page(2),
    'gösteri sonu': page(4),
    'en büyük (vakum)': page(6),
    'kayıplı ölçer': page(4, { loss: true }),
    'kayıp, en büyük': page(6, { loss: true }),
    'kayıp, en küçük': page(0.2, { loss: true }),
    'hat basıncı 0, en büyük': page(6, { p1: 0, loss: true }),
  };

  it('hiçbir genişlik sınıfında, uç durumda ve yazı tipinde yazılar çakışmaz; okumalar kadranın ve boruların dışındadır', () => {
    const problems: string[] = [];
    let drawn = 0;
    for (const width of CANVAS_WIDTHS) {
      const layout = layoutOf(width);
      const pipeTop = layout.centerY - layout.maxRadius;
      for (const [name, params] of Object.entries(EDGES)) {
        const { input } = solve(params);
        const g = meterGeometry(layout, input);
        const tubes = tubeBoxes(g);
        for (const charWidth of [INTER, DEJAVU, DEJAVU * 1.1]) {
          for (const highlight of [null, 'static', 'elevation'] as const) {
            const all = draw(width, params, { charWidth, highlight }).texts;
            const texts = all.filter((t) => t.bottom <= pipeTop);
            drawn++;
            const where = `${name}, ${width} px, ${charWidth.toFixed(1)} px/karakter${highlight ? `, ${highlight}` : ''}`;
            const isReadout = (t: Box) => t.left >= g.textLeft - 0.01;
            const readouts = texts.filter(isReadout);
            texts.forEach((a, i) => {
              for (const b of texts.slice(i + 1)) if (intersects(a, b)) problems.push(`${where}: "${a.text}" ile "${b.text}"`);
              if (a.left < -0.5 || a.right > width + 0.5 || a.top < 0) problems.push(`${where}: "${a.text}" tuvalden taşıyor`);
            });
            for (const r of readouts) {
              // Okuma kadranın, dış bölmelerin ve boruların dışındadır: ibre onu örtemez.
              if (distance(r, g.cx, g.cy) <= g.r + 7) problems.push(`${where}: "${r.text}" kadrana biniyor`);
              if (tubes.some((tube) => intersects(r, tube, 0))) problems.push(`${where}: "${r.text}" boruya biniyor`);
              if (r.right > layout.pipeRight + 0.01) problems.push(`${where}: "${r.text}" borunun sağından taşıyor`);
              // Kadranın hiçbir yazısı okumaya değmez: 8 px aralık; 3 px'te "30 30,0 kPa" tek yazı gibi okunuyordu.
              for (const t of texts.filter((t) => !isReadout(t))) {
                const gap = OUTER_READOUT_GAP;
                if (intersects(r, { left: t.left - gap, right: t.right + gap, top: t.top - gap, bottom: t.bottom + gap }, 0)) {
                  problems.push(`${where}: "${t.text}" okumaya "${r.text}" değiyor`);
                }
              }
            }
            // Ölçeğin iki ucu ve büyük okumalar her zaman yazılır.
            const words = texts.map((t) => t.text);
            for (const needed of ['0', '30', '300']) if (!words.includes(needed)) problems.push(`${where}: "${needed}" yazılmamış`);
            if (!words.some((w) => /\d,\d+ L\/s$/.test(w))) problems.push(`${where}: debi okuması yok`);
            // Kesikli ibrenin değeri her genişlikte adıyla yazılır: dar sahnede de "Δp/4 = …", çıplak bir basınç değil.
            if (!words.some((w) => /^(?:→ )?Δp\/4 = \d/.test(w))) problems.push(`${where}: kesikli ibrenin değeri adsız`);
            const loss = words.some((w) => w.startsWith('kalıcı kayıp'));
            if (loss !== params.loss) problems.push(`${where}: kayıp satırı ${loss ? 'var' : 'yok'}`);
            if (highlight === 'elevation' && !words.some((w) => w.includes('z sabit'))) problems.push(`${where}: eksenin adı yok`);
          }
        }
      }
    }
    expect(problems).toEqual([]);
    expect(drawn).toBe(4 * 8 * 3 * 3);
  });

  it('dış halkanın yazısı okumaya 8 px\'ten yakın düşecekse yazılmaz: boruya ve öbür yazılara 3 px uzak olsa da', () => {
    // 320 px'lik sayfanın tuvali (262 px) ve DejaVu Sans'ın 4/3'ü genişlikte yazı: son debi bölmesinin "30"u
    // okumaların soluna, 3 px'ten uzak ama 8 px'ten yakın düşer. Bu genişlikte onu `textGap` değil okuma aralığı düşürür.
    const width = CANVAS_WIDTHS[0]!;
    const charWidth = (DEJAVU * 4) / 3;
    const layout = layoutOf(width);
    const { input, result } = solve(page(2));
    const measure = (text: string, size: number) => [...text].length * charWidth * (size / 11);
    const texts = meterTexts(layout, input, result, measure);
    const outer = texts.filter((t) => t.role === 'outer').map((t) => t.text);
    expect(outer[0]).toBe('0');
    expect(outer).not.toContain('30');
    // "30"un düşmeden önceki kutusu: tuvalin içinde; borulara, işaretlere ve "0"a 3 px'ten uzak; bir okumaya 8 px'ten yakın.
    const g = meterGeometry(layout, input);
    const last = flowTicks(meterScale(input), input).at(-1)!;
    const [x, y] = pointAt(g, angleOf(last.fraction), g.outerLabel);
    const size = layout.compact ? 10.5 : 12;
    const w = measure('30', size);
    const box: Box = { left: x - w / 2, right: x + w / 2, top: y - size / 2, bottom: y + size / 2 };
    expect(box.left >= 0 && box.right <= width && box.top >= 0 && box.bottom <= layout.height).toBe(true);
    const readouts = texts.filter((t) => t.role === 'readout').map((t) => t.box);
    const before = [...tubeBoxes(g), ...texts.filter((t) => t.role === 'sign' || t.text === '0').map((t) => t.box), ...readouts];
    expect(before.filter((other) => overlaps(box, other, 3))).toEqual([]);
    expect(readouts.some((other) => overlaps(box, other, OUTER_READOUT_GAP))).toBe(true);
    // Aynı genişlikte daha dar yazıda "30" yazılır: düşüren yazının genişliğidir.
    const narrow = meterTexts(layout, input, result, (text, s) => [...text].length * DEJAVU * 1.1 * (s / 11));
    expect(narrow.filter((t) => t.role === 'outer').map((t) => t.text)).toContain('30');
  });

  it('kırmızı okuma satırı yalnızca kayıp açıkken vardır ve modelin p₁ − p₃\'ünü yazar', () => {
    const words = (width: number, params: VenturiParams) =>
      draw(width, params)
        .texts.filter((t) => t.color === THEME.bad)
        .map((t) => t.text.replace(/\u202f/g, ' '));
    expect(words(842, page(4, { loss: true }))).toEqual(['kalıcı kayıp p₁ − p₃ = 12,0 kPa']);
    expect(words(262, page(4, { loss: true }))).toEqual(['kalıcı kayıp', '12,0 kPa']);
    expect(words(842, page(1, { loss: true }))).toEqual(['kalıcı kayıp p₁ − p₃ = 750 Pa']);
    for (const width of CANVAS_WIDTHS) expect(words(width, page(4))).toEqual([]);
  });

  const plain = (text: string) => text.replace(/\u202f/g, ' ');

  it('ekran okuyucu metni göstergeyi, iki ibreyi ve yalnızca kayıp açıkken kırmızı işareti anlatır', () => {
    const label = (params: VenturiParams) => plain(meterLabel(solve(params).result));
    expect(label(page(2))).toBe(
      'Venturimetre: girişteki (+) ve boğazdaki (−) çeper delikleri, ince borularla borunun üstündeki bir fark basınç göstergesine bağlı. ' +
        'İbre Δp = 30,0 kPa gösteriyor; dış halkada bu, 10,00 L/s debidir. ' +
        'Kesikli ibre debinin yarısındaki farkı gösteriyor: 7,5 kPa, okunan farkın dörtte biri. Güncel değerler tabloda.',
    );
    expect(label(page(4, { loss: true }))).toContain('İbre Δp = 120,0 kPa gösteriyor; dış halkada bu, 20,00 L/s debidir.');
    expect(label(page(4, { loss: true }))).toContain('Kırmızı işaret kalıcı kaybı gösteriyor: 12,0 kPa.');
    for (const v1 of SPEEDS) expect(label(page(v1))).not.toContain('Kırmızı');
    // Model geçersizken (yalnızca hazır ayar hattın basıncını sıfıra indirirse) ibrenin sayısı okunmaz.
    const broken = solve(page(6, { p1: 0 })).result;
    expect(broken.unphysical).toBe(true);
    expect(plain(meterLabel(broken))).toContain('Model bu ayarlarda geçerli değil; ibrenin gösterdiği fark gerçek bir okuma değil.');
    expect(plain(meterLabel(broken))).not.toMatch(/İbre Δp/);
  });

  it('tablonun altındaki not ve özet canlı Δp ile Q\'yu yazar', () => {
    expect(plain(meterNote(solve(page(4)).result))).toBe(
      'Basınçlar gösterge basıncıdır (atmosfer basıncına göre). Göstergenin okuduğu fark Δp = p₁ − p₂ = 120,0 kPa, debi Q = 20,00 L/s.',
    );
    expect(plain(meterNote(solve(page(0.2)).result))).toContain('Δp = p₁ − p₂ = 300 Pa, debi Q = 1,00 L/s.');
    expect(plain(meterSummary(solve(page(2)).result))).toBe('Gösterge Δp = 30,0 kPa okuyor, debi 10,00 L/s.');
    expect(plain(meterNote(solve(page(6, { p1: 0 })).result))).toContain('Model bu ayarlarda geçerli değil');
  });

  it('kayıp uyarısı farkın ısıya dönüştüğünü söylemez; kayıp ve geri gelen kısım modelden, her durumda canlı', () => {
    const notice = (params: VenturiParams) => {
      const { lead, body } = meterLossNotice(solve(params).result);
      return plain(`${lead} ${body}`);
    };
    expect(notice(page(4, { loss: true }))).toBe(
      'Kalıcı kayıp 12,0 kPa: okunan farkın geri gelmeyen kısmı. Kalan 108,0 kPa genişleyen bölümde geri kazanıldı.',
    );
    expect(notice(page(1, { loss: true }))).toBe(
      'Kalıcı kayıp 750 Pa: okunan farkın geri gelmeyen kısmı. Kalan 6,75 kPa genişleyen bölümde geri kazanıldı.',
    );
    const seen = new Set<string>();
    for (const params of GRID.filter((p) => p.loss)) {
      const { result } = solve(params);
      const text = notice(params);
      expect(text).not.toMatch(/ısı/u);
      // Geri gelmeyen ve geri gelen kısım birlikte okunan farktır.
      expect(result.p1Gauge - result.p3Gauge + (result.p3Gauge - result.p2Gauge)).toBeCloseTo(result.deltaP, 6);
      expect(result.p3Gauge - result.p2Gauge).toBeGreaterThan(0);
      seen.add(text);
    }
    // Sabit sayı yok: her giriş hızı başka bir metin verir (giriş basıncı metni değiştirmez).
    expect(seen.size).toBe(SPEEDS.length);
  });

  it('vakum uyarısı göstergenin okumaya devam ettiğini söyler; vakumun başladığı hızı yazmaz', () => {
    expect(plain(meterVacuumNotice(solve(page(6)).result))).toBe(
      'Boğaz basıncı atmosfer basıncının 70,0 kPa altında: kapalı fark göstergesi okumaya devam eder, ama bağlantı sızdırırsa boğazdaki delikten hava emilir.',
    );
    const vacuum = GRID.filter((params) => solve(params).result.belowAtmosphere);
    expect(vacuum.length).toBeGreaterThan(10);
    const texts = new Set(vacuum.map((params) => plain(meterVacuumNotice(solve(params).result))));
    for (const text of texts) expect(text).not.toMatch(/m\/s|hız/u);
    expect(texts.size).toBeGreaterThan(10);
  });
});
