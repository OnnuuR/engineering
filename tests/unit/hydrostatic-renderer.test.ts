import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  FORCE_FULL_SCALE,
  PRESSURE_FULL_SCALE,
  areaToWidth,
  barHeight,
  computeLayout,
  labelAnchors,
  levelToY,
  WALL_WIDTH,
  wallMarks,
  wedgeWidth,
  type Layout,
} from '@/components/sims/hydrostatic/geometry';
import { stageBoxHeight } from '@/components/sims/stage';
import { STAGES } from '@/components/sims/views';
import {
  SCENE_QUANTITIES,
  drawScene,
  pressureShade,
  type Highlight,
  type Scene,
  type SceneLabel,
  type SceneQuantity,
} from '@/components/sims/hydrostatic/renderer';
import { DIM_ALPHA, type Box, type Theme } from '@/components/sims/shared/canvas';
import { P_ATM } from '@/lib/physics/constants';
import { gaugeAtDepth, LIQUIDS, solveSteppedVessel } from '@/lib/physics/hydrostatic';
import { formatById } from '@/lib/sim/display';
import {
  HYDRO_BASE_AREA_M2,
  HYDRO_BODY_HEIGHT_M,
  hydrostaticSim,
  liquidLabel,
  toVesselInput,
  type HydrostaticParams,
} from '@/lib/sim/hydrostatic.sim';
import { controlGrid, sliderValues } from './support/hydrostatic-grid';
import {
  DEJAVU_ADVANCE,
  RecordedPath,
  recordingCanvas,
  type DrawnShape,
  type DrawnText,
  type Recording,
} from './support/recording-canvas';
import { changedFields, deepFreeze } from './support/shared-result';

/** Çizim alanının CSS'in verdiği yüksekliği, görünümün ölçtüğü gibi tam piksele yuvarlanmış. */
const HYDROSTATIC_STAGE = STAGES.hydrostatic;
if (!HYDROSTATIC_STAGE) throw new Error('hidrostatik görünümün çizim alanı kutusu yok');
const stageHeight = (width: number): number => Math.floor(stageBoxHeight(HYDROSTATIC_STAGE, width));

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

const WALL_NAME = { roof: 'tavan', ledge: 'basamak' } as const;
const DEFAULTS: HydrostaticParams = { fluid: 'water', h: 6, a2: 2 };
const layoutFor = (width: number): Layout => computeLayout(width, stageHeight(width));
const PHONE = layoutFor(300);
const WIDE = layoutFor(988);
const AREAS = sliderValues('a2');
const vessel = (params: Partial<HydrostaticParams> = {}) => solveSteppedVessel(toVesselInput({ ...DEFAULTS, ...params }));

/**
 * Sahnenin yerleşimden bağımsız kısmı (çözüm ve biçimlenmiş yazılar): saf sonuç, durum başına dosyada bir kez
 * hesaplanır ve dondurulur; çizimler paylaşır.
 */
const sceneStates = new Map<string, Omit<Scene, 'layout' | 'theme' | 'highlight'>>();
function sceneState(params: HydrostaticParams) {
  const key = `${params.fluid}|${params.h}|${params.a2}`;
  let hit = sceneStates.get(key);
  if (!hit) sceneStates.set(key, (hit = deepFreeze(computeSceneState(params))));
  return hit;
}

function computeSceneState(params: HydrostaticParams): Omit<Scene, 'layout' | 'theme' | 'highlight'> {
  const quantities = hydrostaticSim.solve({ ...params });
  const input = toVesselInput(params);
  const labels = Object.fromEntries(
    SCENE_QUANTITIES.map((id): [SceneQuantity, SceneLabel] => [
      id,
      { symbol: hydrostaticSim.quantities[id]?.symbol ?? '', value: formatById(hydrostaticSim, quantities, id) },
    ]),
  ) as Record<SceneQuantity, SceneLabel>;
  return {
    input,
    result: solveSteppedVessel(input),
    wall: quantities.forceAboveWeight === true ? 'roof' : quantities.forceBelowWeight === true ? 'ledge' : null,
    labels,
    liquid: liquidLabel(params.fluid),
  };
}

function sceneFor(layout: Layout, patch: Partial<HydrostaticParams> = {}, extra: { highlight?: Highlight } = {}): Scene {
  return { layout, ...sceneState({ ...DEFAULTS, ...patch }), theme: THEME, highlight: extra.highlight ?? null };
}

function draw(layout: Layout, patch: Partial<HydrostaticParams> = {}, extra: { highlight?: Highlight } = {}): Recording {
  const { ctx, recording } = recordingCanvas();
  drawScene(ctx, sceneFor(layout, patch, extra));
  return recording;
}

function overlaps(a: Box, b: Box): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

const textsOf = (recording: Recording): string[] => recording.texts.map((text) => text.text);
const findText = (recording: Recording, text: string): DrawnText => {
  const found = recording.texts.find((candidate) => candidate.text === text);
  if (!found) throw new Error(`"${text}" çizilmedi; çizilenler: ${textsOf(recording).join(' | ')}`);
  return found;
};
const bars = (recording: Recording, color: string): DrawnShape[] =>
  recording.shapes.filter((shape) => shape.kind === 'fillRect' && shape.color === color);
const forceBar = (recording: Recording): DrawnShape => bars(recording, THEME.staticColor)[0] as DrawnShape;
const weightBar = (recording: Recording): DrawnShape => bars(recording, THEME.loss)[0] as DrawnShape;
/** Sıvının dolgusu: derinliğe göre geçişle doldurulan, depo eksenini içine alan şekil. */
const liquid = (recording: Recording, layout: Layout): DrawnShape =>
  recording.shapes.find(
    (shape) => shape.kind === 'fill' && shape.color.startsWith('gradient') && shape.left < layout.axisX && shape.right > layout.axisX,
  ) as DrawnShape;
const wedge = (recording: Recording, layout: Layout): DrawnShape =>
  recording.shapes.find((shape) => shape.kind === 'fill' && shape.color.startsWith('gradient') && shape.left >= layout.chart.left) as DrawnShape;

/** Sütunun (varsayılan F) dikdörtgenine düşen her çizim; sütunun adı ve tabandaki çizgi dışarıda kalır. */
function columnDrawing(recording: Recording, layout: Layout, left = layout.forceBarX): string {
  const column: Box = { left, right: left + layout.barWidth, top: 0, bottom: layout.baseY };
  return JSON.stringify(recording.shapes.filter((shape) => overlaps(shape, column)));
}

/** Sütunun altındaki satırlar (adı ve altı), tuvalin alt kenarına dek: yazılar ve şekiller. */
function rowsBelowColumn(recording: Recording, layout: Layout, left = layout.forceBarX): string {
  const rows: Box = { left, right: left + layout.barWidth, top: layout.baseY + 1, bottom: layout.height };
  return JSON.stringify([
    recording.shapes.filter((shape) => overlaps(shape, rows)),
    recording.texts.filter((text) => overlaps(text, rows)),
  ]);
}

/** B bölgesine (grafik ve altındaki etiketler) düşen her çizim, çizildiği sırayla. */
function chartDrawing(recording: Recording, layout: Layout): string {
  const region: Box = { left: layout.chart.left - 4, right: layout.chart.right, top: layout.chart.top, bottom: layout.height };
  return JSON.stringify([
    recording.shapes.filter((shape) => overlaps(shape, region)),
    recording.texts.filter((text) => overlaps(text, region)),
  ]);
}

beforeEach(() => {
  vi.stubGlobal('Path2D', RecordedPath);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('sabit eksenler', () => {
  it('tam ölçekler: basınç 125 kPa, kuvvet 520 kN', () => {
    expect(PRESSURE_FULL_SCALE).toBe(125_000);
    expect(FORCE_FULL_SCALE).toBe(520_000);
  });

  it('kaydırıcılarla ulaşılan hiçbir durum eksenlerden taşmaz', () => {
    let maxGauge = 0;
    let maxForce = 0;
    for (const params of controlGrid()) {
      const result = solveSteppedVessel(toVesselInput(params));
      maxGauge = Math.max(maxGauge, result.bottomGauge);
      maxForce = Math.max(maxForce, result.bottomForce, result.weight);
    }
    // Su, 12 m: 117,72 kPa. Su, 12 m, 4,5 m²: W = 505,2 kN.
    expect(maxGauge).toBeCloseTo(117_720, 6);
    expect(maxForce).toBeCloseTo(505_215, 6);
    expect(maxGauge).toBeLessThan(PRESSURE_FULL_SCALE);
    expect(maxForce).toBeLessThan(FORCE_FULL_SCALE);
  });
});

describe('basınç üçgeninin genişliği', () => {
  it('gösterge basıncıyla doğru orantılıdır: yüzeyde sıfır, tam ölçekte bölgenin genişliği', () => {
    for (const layout of [PHONE, WIDE]) {
      expect(wedgeWidth(0, layout)).toBe(0);
      expect(wedgeWidth(PRESSURE_FULL_SCALE, layout)).toBe(layout.wedgeSpan);
      expect(wedgeWidth(50_000, layout)).toBeCloseTo(2 * wedgeWidth(25_000, layout), 10);
      expect(wedgeWidth(vessel().bottomGauge, layout)).toBeCloseTo((58_860 / 125_000) * layout.wedgeSpan, 10);
    }
    // Sahne genişliğinin 0,185'i tam ölçektir.
    expect(PHONE.wedgeSpan).toBeCloseTo(0.185 * PHONE.width, 10);
  });

  it('üst bölümün kesitine bağlı değildir', () => {
    for (const h of [1, 6, 12]) {
      const widths = new Set(AREAS.map((a2) => wedgeWidth(vessel({ h, a2 }).bottomGauge, PHONE)));
      expect(widths.size, `h=${h}`).toBe(1);
    }
  });

  it('üçgenin ucu "1 atm" çizgisine su ile yaklaşık 10,3 m\'de değer', () => {
    const guide = wedgeWidth(P_ATM, PHONE);
    expect(wedgeWidth(vessel({ h: 10.3 }).bottomGauge, PHONE)).toBeLessThan(guide);
    expect(wedgeWidth(vessel({ h: 10.4 }).bottomGauge, PHONE)).toBeGreaterThan(guide);
  });

  it('eksenin dışındaki değer bölgeden taşmaz', () => {
    expect(wedgeWidth(2 * PRESSURE_FULL_SCALE, PHONE)).toBe(PHONE.wedgeSpan);
    expect(wedgeWidth(-1, PHONE)).toBe(0);
  });
});

describe('sütun boyu', () => {
  it('alt sınırın üstünde kuvvetle doğru orantılıdır', () => {
    for (const layout of [PHONE, WIDE]) {
      expect(barHeight(200_000, layout)).toBeCloseTo(2 * barHeight(100_000, layout), 10);
      expect(barHeight(FORCE_FULL_SCALE, layout)).toBeCloseTo(layout.plotHeight, 10);
    }
    // Telefonda (198 px): varsayılan 117,72 kN 44,8 px; gösteri sonundaki 29,43 kN 11,2 px; en küçük 14,72 kN 5,6 px.
    expect(barHeight(117_720, PHONE)).toBeCloseTo(44.82, 2);
    expect(barHeight(29_430, PHONE)).toBeCloseTo(11.21, 2);
    expect(barHeight(14_715, PHONE)).toBeCloseTo(5.6, 2);
  });

  it('en az 3 px\'tir ve grafiğin yüksekliğini aşmaz', () => {
    expect(barHeight(0, PHONE)).toBe(3);
    expect(barHeight(1000, PHONE)).toBe(3);
    expect(barHeight(2 * FORCE_FULL_SCALE, PHONE)).toBe(PHONE.plotHeight);
    for (const params of controlGrid()) {
      const { bottomForce, weight } = solveSteppedVessel(toVesselInput(params));
      for (const force of [bottomForce, weight]) {
        const height = barHeight(force, PHONE);
        if (height < 3 || height > PHONE.plotHeight) expect.fail(`${JSON.stringify(params)}: ${height} px`);
      }
    }
  });
});

describe('sıvının tonu', () => {
  it('serbest yüzeyde en açık, tam ölçekte en koyudur; ötesinde doyar', () => {
    expect(pressureShade(0)).toBe(0);
    expect(pressureShade(PRESSURE_FULL_SCALE)).toBe(1);
    expect(pressureShade(3 * PRESSURE_FULL_SCALE)).toBe(1);
    expect(pressureShade(62_500)).toBe(0.5);
  });

  it('derinlikle tekdüze koyulaşır', () => {
    for (const { density } of Object.values(LIQUIDS)) {
      let previous = -1;
      for (let depth = 0; depth <= 12; depth += 0.1) {
        const shade = pressureShade(gaugeAtDepth(density, depth));
        expect(shade).toBeGreaterThan(previous);
        previous = shade;
      }
    }
  });

  it('benzin aynı derinlikte sudan açıktır; depoyu daraltmak dipteki tonu değiştirmez', () => {
    expect(pressureShade(vessel({ fluid: 'gasoline' }).bottomGauge)).toBeCloseTo(0.75 * pressureShade(vessel().bottomGauge), 12);
    const shades = new Set(AREAS.map((a2) => pressureShade(vessel({ h: 12, a2 }).bottomGauge)));
    expect(shades.size).toBe(1);
  });
});

describe('sahnenin çizimi', () => {
  it('belirlenimli: yeniden hesaplanan çözüm ve yazılar ortak durumla aynı kaydırıcıların her durumunda', () => {
    const failures: string[] = [];
    for (const fluid of ['water', 'gasoline'] as const)
      for (const h of sliderValues('h'))
        for (const a2 of AREAS) {
          const changed = changedFields(sceneState({ fluid, h, a2 }), computeSceneState({ fluid, h, a2 }));
          if (changed.length > 0) failures.push(`${fluid}, h=${h}, A₂=${a2}: ${changed.join(', ')} değişti`);
        }
    expect(failures.slice(0, 20)).toEqual([]);
  });

  it('her değer kendi çağrısıyla, okuma tablosundaki metinle yazılır', () => {
    for (const layout of [PHONE, WIDE]) {
      const scene = sceneFor(layout, { a2: 0.2 });
      const { ctx, recording } = recordingCanvas();
      drawScene(ctx, scene);
      const texts = textsOf(recording);
      // Gösterinin bittiği durum: metnin andığı sayılar.
      for (const value of ['117,72 kN', '29,43 kN', '4,00', '58,86 kPa', '6,0 m', '3 m³']) {
        expect(texts, `${layout.width} px`).toContain(value);
      }
      for (const symbol of ['F = ', 'W = ', 'F/W = ', 'h = ', 'V = ', 'F', 'W', '1 atm']) expect(texts).toContain(symbol);
      // Simge ile değer bitişik iki parçadır: değer simgenin bittiği yerde başlar.
      const symbol = findText(recording, 'F/W = ');
      const value = findText(recording, scene.labels.forceRatio.value);
      expect(value.left).toBeCloseTo(symbol.right, 10);
      expect(value.right).toBeCloseTo(layout.composition.right - 6, 10);
    }
  });

  it('seçili sıvının adı her sahnede terazinin altında yazılır', () => {
    for (const layout of [layoutFor(260), PHONE, WIDE]) {
      expect(textsOf(draw(layout))).toContain('Su');
      expect(textsOf(draw(layout, { fluid: 'gasoline' }))).toContain('Benzin');
      expect(findText(draw(layout), 'Su').top).toBeGreaterThan(findText(draw(layout), '12 m³').bottom);
    }
  });

  it('"1 atm" kılavuzun başında yazılır; sütun adlarıyla aynı satırda durmaz', () => {
    for (const layout of [layoutFor(260), PHONE, WIDE]) {
      const recording = draw(layout, { a2: 0.2 });
      const atmosphere = findText(recording, '1 atm');
      const name = findText(recording, 'F');
      expect(atmosphere.bottom, `${layout.width} px`).toBeLessThan(name.top);
      expect(atmosphere.top).toBeGreaterThanOrEqual(layout.chart.top);
      // Kılavuz çizgisi adın altından başlar.
      const guide = recording.shapes.find(
        (shape) => shape.kind === 'stroke' && shape.dash.join() === '3,4' && shape.left === shape.right,
      ) as DrawnShape;
      expect(guide.top).toBeGreaterThan(atmosphere.bottom);
      expect(guide.left).toBeCloseTo((atmosphere.left + atmosphere.right) / 2, 6);
    }
  });

  it('A₂ bütün aralığında değişirken B bölgesine ve F sütununa (altındaki satırlar dahil) çizilen hiçbir şey değişmez; W sütunu ve sıvının sınırı değişir', () => {
    // 520 ve 600: sütunların farkın adına yer açmak için sola kaydığı en dar geniş sahneler.
    for (const layout of [layoutFor(260), PHONE, layoutFor(520), layoutFor(600), WIDE]) {
      for (const h of [1, 6, 12]) {
        const first = draw(layout, { h, a2: AREAS[0] as number });
        const chart = chartDrawing(first, layout);
        const forceColumn = columnDrawing(first, layout);
        const forceRows = rowsBelowColumn(first, layout);
        const weights = new Set<string>();
        const liquids = new Set<string>();
        for (const a2 of AREAS) {
          const recording = draw(layout, { h, a2 });
          const where = `${layout.width} px, h=${h}, A₂=${a2}`;
          expect(chartDrawing(recording, layout), where).toBe(chart);
          expect(forceBar(recording), where).toEqual(forceBar(first));
          // F sütununun bütün dikdörtgeni: farkın taraması dahil hiçbir şey ona binmez (A₂ > 2 de).
          expect(columnDrawing(recording, layout), where).toBe(forceColumn);
          // Altındaki satırlar da: farkın adı ve değeri ("tavan", "basamak", kN) W'nin altındadır.
          expect(rowsBelowColumn(recording, layout), where).toBe(forceRows);
          expect(wedge(recording, layout), where).toEqual(wedge(first, layout));
          weights.add(columnDrawing(recording, layout, layout.weightBarX));
          liquids.add(JSON.stringify(liquid(recording, layout).points));
        }
        // Sıvı gövdeyi ancak dolduruyorsa (h = 1 m) üst bölümde sıvı yoktur: ağırlık da sınır da A₂'ye bakmaz.
        expect(weights.size, `h=${h}: W sütunu`).toBe(h > HYDRO_BODY_HEIGHT_M ? AREAS.length : 1);
        expect(liquids.size, `h=${h}: sıvının sınırı`).toBe(h > HYDRO_BODY_HEIGHT_M ? AREAS.length : 1);
      }
    }
  });

  it('sıvı yüksekliği değişince üçgen ve iki sütun birlikte büyür', () => {
    const low = draw(PHONE, { h: 3, a2: 0.2 });
    const high = draw(PHONE, { h: 9, a2: 0.2 });
    expect(wedge(high, PHONE).top).toBeLessThan(wedge(low, PHONE).top);
    expect(wedge(high, PHONE).right).toBeGreaterThan(wedge(low, PHONE).right);
    expect(forceBar(high).top).toBeLessThan(forceBar(low).top);
    expect(weightBar(high).top).toBeLessThan(weightBar(low).top);
  });

  it('üçgen, depoyla aynı düşey ölçekte serbest yüzeyden tabana iner ve aynı geçişle doldurulur', () => {
    for (const h of [1, 6, 12]) {
      const recording = draw(PHONE, { h, a2: 0.2 });
      const shape = wedge(recording, PHONE);
      expect(shape.top).toBeCloseTo(levelToY(PHONE, h), 10);
      expect(shape.bottom).toBe(PHONE.baseY);
      expect(shape.left).toBe(PHONE.wedgeX);
      expect(shape.right).toBeCloseTo(PHONE.wedgeX + wedgeWidth(vessel({ h }).bottomGauge, PHONE), 10);
      expect(shape.color).toBe(liquid(recording, PHONE).color);
    }
  });

  it('sütunlar taban çizgisinden yükselir; F mavi, W gri', () => {
    const recording = draw(PHONE, { a2: 0.2 });
    const force = forceBar(recording);
    const weight = weightBar(recording);
    expect(force).toMatchObject({ left: PHONE.forceBarX, bottom: PHONE.baseY });
    expect(weight).toMatchObject({ left: PHONE.weightBarX, bottom: PHONE.baseY });
    expect(force.bottom - force.top).toBeCloseTo(barHeight(117_720, PHONE), 10);
    expect(weight.bottom - weight.top).toBeCloseTo(barHeight(29_430, PHONE), 10);
  });

  it('fark her iki yönde W sütununda, F ile W boyları arasında taranır; sütunlar eşitse taranmaz', () => {
    const hatched = (recording: Recording) =>
      recording.shapes.filter((shape) => shape.kind === 'fillRect' && shape.color !== THEME.staticColor && shape.color !== THEME.loss);

    // Tavan: W dolu, üstünde F'nin boyuna kadar tavanın bastırdığı kuvvet.
    const narrow = draw(PHONE, { a2: 0.2 });
    expect(hatched(narrow)).toHaveLength(1);
    expect(hatched(narrow)[0]).toMatchObject({ left: PHONE.weightBarX, top: forceBar(narrow).top, bottom: weightBar(narrow).top });
    expect(weightBar(narrow).bottom - weightBar(narrow).top).toBeCloseTo(barHeight(29_430, PHONE), 10);

    // Basamak: W'nin boyu yine W'dir; F'nin boyuna kadarı dolu (tabana binen), üstü taralı (basamağa binen).
    const wide = draw(PHONE, { a2: 4 });
    const { weight, bottomForce } = vessel({ a2: 4 });
    expect(hatched(wide)).toHaveLength(1);
    expect(hatched(wide)[0]).toMatchObject({ left: PHONE.weightBarX, bottom: forceBar(wide).top });
    expect((hatched(wide)[0] as DrawnShape).top).toBeCloseTo(PHONE.baseY - barHeight(weight, PHONE), 10);
    expect(weightBar(wide).top).toBeCloseTo(PHONE.baseY - barHeight(bottomForce, PHONE), 10);

    expect(hatched(draw(PHONE))).toHaveLength(0);
    expect(hatched(draw(PHONE, { fluid: 'gasoline', h: 8 }))).toHaveLength(0);
  });

  it('sıvının tonu yalnızca derinliğe bağlıdır: basamaktaki sıvı açık bir örtüyle değil, seyrek taramayla ayrılır', () => {
    for (const layout of [PHONE, WIDE]) {
      const recording = draw(layout, { h: 12, a2: 4.5 });
      const body = areaToWidth(layout, HYDRO_BASE_AREA_M2) / 2;
      const upper = areaToWidth(layout, 4.5) / 2;
      const strip: Box = { left: layout.axisX + body + 1, right: layout.axisX + upper - 1, top: levelToY(layout, 12) + 1, bottom: levelToY(layout, 1) - 1 };
      const inside = recording.shapes.filter((shape) => overlaps(shape, strip));
      // Dolgular yalnızca sıvının derinlik geçişi ve basınç işaretlerinin uçlarıdır.
      const fills = inside.filter((shape) => shape.kind === 'fill' || shape.kind === 'fillRect');
      for (const fill of fills) expect(fill.color.startsWith('gradient') || fill.color === THEME.text, fill.color).toBe(true);
      expect(inside.some((shape) => shape.kind === 'stroke' && shape.lineWidth === 1.2), 'tarama').toBe(true);
    }
  });

  it('eksik sıvının taraması borunun çeperine ve gövdenin tavanına binmez', () => {
    for (const layout of [layoutFor(260), PHONE, WIDE]) {
      for (const a2 of [0.1, 0.2, 1]) {
        const recording = draw(layout, { h: 6, a2 });
        const wall = areaToWidth(layout, a2) / 2 + WALL_WIDTH;
        const roofY = levelToY(layout, HYDRO_BODY_HEIGHT_M) - WALL_WIDTH;
        const lines = recording.shapes.filter((shape) => shape.kind === 'stroke' && shape.lineWidth === 1.2 && shape.right < layout.tank.right);
        expect(lines.length).toBeGreaterThan(0);
        for (const line of lines) {
          const where = `${layout.width} px, A₂=${a2}`;
          expect(line.left >= layout.axisX + wall - 1e-9 || line.right <= layout.axisX - wall + 1e-9, where).toBe(true);
          expect(line.bottom, where).toBeLessThanOrEqual(roofY + 1e-9);
        }
      }
    }
  });

  it('serbest yüzeyin hiza çizgisi ölçü çizgisinin yanındaki sabit ucundan çizilir: A₂ değişirken kesikleri kaymaz', () => {
    for (const layout of [PHONE, WIDE]) {
      const starts = new Set<string>();
      for (const a2 of AREAS) {
        const leader = draw(layout, { h: 6, a2 }).shapes.filter((shape) => shape.kind === 'stroke' && shape.dash.join() === '2,4');
        for (const line of leader) starts.add(JSON.stringify(line.points[0]));
      }
      expect([...starts], `${layout.width} px`).toEqual([JSON.stringify([layout.dimensionX - 6, levelToY(layout, 6)])]);
    }
  });

  it('her basınç işareti için bir ok çizilir', () => {
    for (const [patch, layout] of [
      [{ a2: 0.2 }, PHONE],
      [{ a2: 4 }, PHONE],
      [{}, WIDE],
    ] as const) {
      const recording = draw(layout, patch);
      const marks = wallMarks(layout, DEFAULTS.h, patch.a2 ?? DEFAULTS.a2);
      // Okların uçları tek yolda doldurulur: ok başına üç köşe.
      const heads = recording.shapes.filter((shape) => shape.kind === 'fill' && shape.color === THEME.text && shape.points.length % 3 === 0);
      expect(heads.map((shape) => shape.points.length / 3)).toContain(marks.length);
    }
  });

  describe('vurgu', () => {
    const alphaOf = (recording: Recording, text: string) => findText(recording, text).alpha;

    it('vurgu yokken her katman tam görünür', () => {
      const recording = draw(PHONE, { a2: 0.2 });
      expect(forceBar(recording).alpha).toBe(1);
      expect(weightBar(recording).alpha).toBe(1);
      expect(liquid(recording, PHONE).alpha).toBe(1);
      expect(wedge(recording, PHONE).alpha).toBe(1);
      for (const text of recording.texts) expect(text.alpha, text.text).toBe(1);
    });

    it('basınç vurgulanınca sıvı, üçgen, F sütunu ve etiketleri kalır; ötekiler solar', () => {
      const recording = draw(PHONE, { a2: 0.2 }, { highlight: 'static' });
      expect(liquid(recording, PHONE).alpha).toBe(1);
      expect(wedge(recording, PHONE).alpha).toBe(1);
      expect(forceBar(recording).alpha).toBe(1);
      expect(alphaOf(recording, '58,86 kPa')).toBe(1);
      expect(alphaOf(recording, '117,72 kN')).toBe(1);
      expect(weightBar(recording).alpha).toBe(DIM_ALPHA);
      for (const text of ['29,43 kN', '4,00', '6,0 m', '3 m³', '1 atm']) expect(alphaOf(recording, text), text).toBe(DIM_ALPHA);
    });

    it('sıvı sütunu vurgulanınca ölçü çizgisi, derinlik etiketi ve kesikli sütun kalır; ötekiler solar', () => {
      const recording = draw(PHONE, { a2: 0.2 }, { highlight: 'elevation' });
      expect(alphaOf(recording, '6,0 m')).toBe(1);
      const green = recording.shapes.filter((shape) => shape.color === THEME.elevation);
      expect(green.length).toBeGreaterThan(0);
      for (const shape of green) expect(shape.alpha).toBe(1);
      expect(liquid(recording, PHONE).alpha).toBe(DIM_ALPHA);
      expect(wedge(recording, PHONE).alpha).toBe(DIM_ALPHA);
      expect(forceBar(recording).alpha).toBe(DIM_ALPHA);
      expect(weightBar(recording).alpha).toBe(DIM_ALPHA);
      for (const text of ['58,86 kPa', '117,72 kN', '29,43 kN', '4,00']) expect(alphaOf(recording, text), text).toBe(DIM_ALPHA);
    });
  });

  describe('yardımcı etiketler', () => {
    const EXTRAS = ['tavan', 'basamak', 'eksik sıvı', 'basamaktaki sıvı', '4', '8', '49,05 kPa', '88,29 kN', '98,10 kN'];

    it('telefonda çizilmez; cetvelin yalnızca iki ucu yazılır', () => {
      for (const a2 of [0.2, 4]) {
        const texts = textsOf(draw(PHONE, { a2 }));
        for (const extra of EXTRAS) expect(texts, `A₂=${a2}`).not.toContain(extra);
        for (const end of ['0', '12 m']) expect(texts, `A₂=${a2}`).toContain(end);
        expect(texts).toHaveLength(17);
      }
    });

    it('geniş sahnede: cetvel sayıları, tavan basıncı, sütun notu, farkın adı ve değeri', () => {
      const roof = textsOf(draw(WIDE, { a2: 0.2 }));
      for (const text of ['0', '4', '8', '12 m', '49,05 kPa', 'eksik sıvı', 'tavan', '88,29 kN']) expect(roof).toContain(text);
      const ledge = textsOf(draw(WIDE, { a2: 4 }));
      for (const text of ['49,05 kPa', 'basamaktaki sıvı', 'basamak', '98,10 kN']) expect(ledge).toContain(text);
    });

    it("farkın adı ve değeri her geniş sahnede, çeperin kuvveti varken yazılır: W'nin sol kenarından başlar, F'ye ve altına girmez, hiçbir yazıya değmez", () => {
      // Sahnenin 520-1000 px genişlikleri, A₂'nin bütün aralığı, iki sıvı; DejaVu Sans genişliğinde ve
      // ondan dörtte bir geniş yazı tipiyle (yer yetmeyince yazı küçülür, düşmez).
      const widths = Array.from({ length: (1000 - 520) / 8 + 1 }, (_, index) => 520 + index * 8);
      const failures: string[] = [];
      for (const charWidth of [DEJAVU_ADVANCE, DEJAVU_ADVANCE * 1.25]) {
        for (const width of widths) {
          const layout = layoutFor(width);
          const half = layout.fontSize / 2;
          const wide = labelAnchors(layout).wide;
          if (!wide) throw new Error(`${width} px: geniş sahnede yardımcı etiket yok`);
          // F'nin sol kenarından W'nin sol kenarına, farkın iki satırının yüksekliğinde: burada hiçbir şey çizilmez.
          const forbidden: Box = { left: layout.forceBarX, right: layout.weightBarX, top: wide.wallTag.y - half, bottom: wide.wallValue.y + half };
          for (const fluid of ['water', 'gasoline'] as const) {
            for (const h of [1.5, 6, 12]) {
              for (const a2 of AREAS) {
                const where = () => `${width} px, ${fluid}, h=${h}, A₂=${a2}, ${charWidth.toFixed(1)} px/karakter`;
                const scene = sceneFor(layout, { fluid, h, a2 });
                const { ctx, recording } = recordingCanvas(charWidth);
                drawScene(ctx, scene);
                const tag = recording.texts.find((text) => text.text === 'tavan' || text.text === 'basamak');
                const value = recording.texts.find((text) => text.text === scene.labels.stepForce.value && text.top > layout.baseY);
                // Taramada her durum için `expect` çağrısı testi dakikalarca uzatırdı: hatalar toplanır.
                if (!scene.wall) {
                  if (tag) failures.push(`${where()}: çeperin kuvveti yokken "${tag.text}" yazıldı`);
                  continue;
                }
                if (tag?.text !== WALL_NAME[scene.wall] || !value) {
                  failures.push(`${where()}: farkın adı ya da değeri çizilmedi`);
                  continue;
                }
                if (Math.abs(value.left - layout.weightBarX) > 1e-9 || tag.left <= layout.weightBarX) failures.push(`${where()}: W'nin sol kenarında başlamıyor`);
                if (Math.max(tag.right, value.right) > layout.composition.right) failures.push(`${where()}: bileşimden taşıyor`);
                const inForbidden = (item: Box) => overlaps(item, forbidden);
                const intruders = recording.shapes.filter(inForbidden).length + recording.texts.filter(inForbidden).length;
                if (intruders > 0) failures.push(`${where()}: F ile W arasında ${intruders} çizim`);
                for (const own of [tag, value]) {
                  for (const other of recording.texts) {
                    if (other !== tag && other !== value && overlaps(own, other)) failures.push(`${where()}: "${own.text}" ile "${other.text}"`);
                  }
                }
              }
            }
          }
        }
      }
      expect(failures).toEqual([]);
      // Tarama yaklaşık 33 000 sahne çizer: tek başına 2 s sürer, dört çekirdekte tarayıcılarla birlikte
      // koşarken vitest'in 5 s'lik varsayılan sınırını aşabiliyordu. İş sabittir; sınır yalnızca yük içindir.
    }, 30_000);

    it('sütun notu sıvının adını değil "sıvı" der: benzinle de doğrudur', () => {
      expect(textsOf(draw(WIDE, { fluid: 'gasoline', h: 9.5, a2: 0.1 }))).toContain('eksik sıvı');
      expect(textsOf(draw(WIDE, { fluid: 'gasoline', h: 12, a2: 4.5 }))).toContain('basamaktaki sıvı');
    });

    it('dik çeperli depoda ve F/W "1,00" yazılırken çeperin adı ve notu yazılmaz', () => {
      for (const patch of [{}, { h: 1.1, a2: 1.9 }, { h: 1.1, a2: 2.1 }] as const) {
        const texts = textsOf(draw(WIDE, patch));
        for (const extra of ['tavan', 'basamak', 'eksik sıvı', 'basamaktaki sıvı']) expect(texts).not.toContain(extra);
        expect(texts).toContain('1,00');
      }
    });
  });

  it('hiçbir yazı ötekine değmez ve tuvalden taşmaz: uç durumlar, bütün genişlikler, geniş yazı tipi', () => {
    const states: Array<Partial<HydrostaticParams>> = [
      {},
      { a2: 0.2 },
      { h: 1, a2: 0.1 },
      { h: 12, a2: 0.1 },
      { h: 1, a2: 4.5 },
      { h: 12, a2: 4.5 },
      { h: 11.9, a2: 4.5 },
      { h: 12, a2: 2.1 },
      { fluid: 'gasoline', h: 1, a2: 2 },
      { fluid: 'gasoline', h: 12, a2: 4.5 },
    ];
    for (const width of [260, 288, 300, 328, 352, 412, 519, 520, 600, 700, 840, 988, 1280]) {
      const layout = layoutFor(width);
      const canvas: Box = { left: 0, right: layout.width, top: 0, bottom: layout.height };
      for (const state of states) {
        const { texts } = draw(layout, state);
        texts.forEach((text, index) => {
          const where = `${width} px, ${JSON.stringify(state)}: "${text.text}"`;
          expect(text.left >= canvas.left && text.right <= canvas.right && text.top >= canvas.top && text.bottom <= canvas.bottom, where).toBe(true);
          for (const other of texts.slice(index + 1)) {
            // Bir etiketin simgesi ile değeri bitişiktir; aralarındaki yuvarlama payı çakışma değildir.
            const apart: Box = { ...other, left: other.left + 1e-6, right: other.right - 1e-6 };
            expect(overlaps(text, apart), `${where} ile "${other.text}"`).toBe(false);
          }
        });
      }
    }
  });

  it('yazılar sütunlara, üçgene ve depoya değmez', () => {
    for (const width of [260, 300, 412, 520, 700, 988]) {
      const layout = layoutFor(width);
      for (const state of [
        { h: 12, a2: 4.5 },
        { h: 12, a2: 0.1 },
        { h: 1, a2: 4.5 },
        { h: 6, a2: 0.2 },
      ]) {
        const recording = draw(layout, state);
        // Sıvı iki dikdörtgendir (gövde ve üst bölüm); çevreleyen tek kutu basamağın altındaki boşluğu da sayardı.
        const stepY = levelToY(layout, HYDRO_BODY_HEIGHT_M);
        const halves = [areaToWidth(layout, HYDRO_BASE_AREA_M2) / 2, areaToWidth(layout, state.a2) / 2] as const;
        const triangle = wedge(recording, layout);
        // Üçgen yüzeyden tabana doğru genişler: yazının alt kenarı hizasındaki sağ ucuyla karşılaştırılır.
        // Çevreleyen kutu, kılavuzun başındaki "1 atm" adını (üçgenin ucunun yanında, boş yerde) üçgende sayardı.
        const wedgeRightAt = (y: number) =>
          triangle.left + ((triangle.right - triangle.left) * (Math.min(y, triangle.bottom) - triangle.top)) / (triangle.bottom - triangle.top);
        for (const text of recording.texts) {
          const touches =
            text.bottom > triangle.top && text.top < triangle.bottom && text.right > triangle.left && text.left < wedgeRightAt(text.bottom);
          expect(touches, `${width} px, ${JSON.stringify(state)}: "${text.text}" üçgende`).toBe(false);
        }
        const solids: Box[] = [
          forceBar(recording),
          weightBar(recording),
          { left: layout.axisX - halves[0], right: layout.axisX + halves[0], top: stepY, bottom: layout.baseY },
          { left: layout.axisX - halves[1], right: layout.axisX + halves[1], top: levelToY(layout, state.h), bottom: stepY },
        ];
        for (const text of recording.texts) {
          for (const solid of solids) {
            expect(overlaps(text, solid), `${width} px, ${JSON.stringify(state)}: "${text.text}"`).toBe(false);
          }
        }
      }
    }
  });

  it('çizim tuvali silerek başlar: kare öncekinin üstüne binmez', () => {
    const { ctx, recording } = recordingCanvas();
    drawScene(ctx, sceneFor(PHONE, { a2: 0.2 }));
    const once = JSON.stringify(recording);
    drawScene(ctx, sceneFor(PHONE, { a2: 0.2 }));
    expect(JSON.stringify(recording)).toBe(once);
  });

  it('taban alanı sabittir: çizilen kesikli sütun gövdenin genişliğindedir ve serbest yüzeye uzanır', () => {
    for (const a2 of [0.2, 4]) {
      const column = draw(PHONE, { a2 }).shapes.find(
        (shape) => shape.kind === 'stroke' && shape.color === THEME.elevation && shape.dash.length > 0 && shape.points.length === 4,
      ) as DrawnShape;
      expect(column.right - column.left).toBeCloseTo(areaToWidth(PHONE, HYDRO_BASE_AREA_M2), 10);
      expect(column.top).toBeCloseTo(levelToY(PHONE, DEFAULTS.h), 10);
      expect(column.bottom).toBe(PHONE.baseY);
    }
  });
});
