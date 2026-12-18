import { describe, expect, it } from 'vitest';
import {
  HORIZONTAL_EXAGGERATION,
  MARK_HEAD_WIDTH,
  RULER_MAJOR_LEVELS,
  WALL_WIDTH,
  areaToWidth,
  atmosphereX,
  computeLayout,
  draggedLevel,
  handlePosition,
  labelAnchors,
  levelToY,
  liquidOutline,
  rulerTicks,
  vesselOutline,
  wallMarks,
  type LabelAnchor,
  type Layout,
  type Point,
  type WallMark,
} from '@/components/sims/hydrostatic/geometry';
import { stageBoxHeight } from '@/components/sims/stage';
import { STAGES } from '@/components/sims/views';
import type { Box } from '@/components/sims/shared/canvas';
import { solveSteppedVessel } from '@/lib/physics/hydrostatic';
import {
  HYDRO_BASE_AREA_M2,
  HYDRO_BODY_HEIGHT_M,
  HYDRO_RIM_M,
  hydrostaticSim,
  toVesselInput,
} from '@/lib/sim/hydrostatic.sim';
import { sliderValues } from './support/hydrostatic-grid';
import { DEJAVU_ADVANCE } from './support/recording-canvas';

/** Çizim alanının CSS'in verdiği yüksekliği, görünümün ölçtüğü gibi tam piksele yuvarlanmış. */
const HYDROSTATIC_STAGE = STAGES.hydrostatic;
if (!HYDROSTATIC_STAGE) throw new Error('hidrostatik görünümün çizim alanı kutusu yok');
const stageHeight = (width: number): number => Math.floor(stageBoxHeight(HYDROSTATIC_STAGE, width));

/**
 * Sahne genişlikleri [px]. Sayfadaki sahneler: 320 px'lik telefonda 260, 360'ta 300, 412'de 352,
 * 768'de 700, 1280'de 988. Ayrıca dar ve geniş yerleşimin iki yanındaki 519 ile 520 ve yüksekliğin
 * doyduğu 840.
 */
const WIDTHS = [260, 288, 300, 328, 352, 412, 519, 520, 600, 700, 840, 988, 1280];
const layoutFor = (width: number): Layout => computeLayout(width, stageHeight(width));
const LAYOUTS = WIDTHS.map(layoutFor);
const PHONE = layoutFor(300);

const LEVELS = sliderValues('h');
const AREAS = sliderValues('a2');
const LEVEL_RANGE = hydrostaticSim.range('h', hydrostaticSim.defaults());
const [LEVEL_MIN, LEVEL_MAX] = [LEVEL_RANGE.min, LEVEL_RANGE.max];
const AREA_MAX = AREAS.at(-1) as number;
/** Tutamacın görünen çemberinin yarıçapı [px] (44 px'lik hedefin içinde 26 px). */
const GRIP_RADIUS = 13;

function overlaps(a: Box, b: Box): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

function inside(inner: Box, outer: Box, slack = 1e-9): boolean {
  return (
    inner.left >= outer.left - slack &&
    inner.right <= outer.right + slack &&
    inner.top >= outer.top - slack &&
    inner.bottom <= outer.bottom + slack
  );
}

/** Çokgenin alanı [px²] (ayakkabı bağı formülü). */
function polygonArea(points: readonly Point[]): number {
  let twice = 0;
  points.forEach(([x, y], index) => {
    const [nextX, nextY] = points[(index + 1) % points.length] as Point;
    twice += x * nextY - nextX * y;
  });
  return Math.abs(twice) / 2;
}

describe('sahnenin boyutu ve ölçeği', () => {
  it('telefonda yükseklik sabittir; geniş sahnede genişliğin yarısıdır ve 320 ile 420 arasında kalır', () => {
    for (const width of [260, 300, 412, 519]) expect(stageHeight(width)).toBe(300);
    expect(stageHeight(520)).toBe(320);
    expect(stageHeight(700)).toBe(350);
    expect(stageHeight(840)).toBe(420);
    expect(stageHeight(1280)).toBe(420);
  });

  it('en yüksek sıvı sahne yüksekliğinin 0,66 katını kaplar; taban çizgisi 0,80 yüksekliktedir', () => {
    for (const layout of LAYOUTS) {
      expect(layout.baseY).toBeCloseTo(layout.height * 0.8, 10);
      expect(layout.plotHeight).toBeCloseTo(layout.height * 0.66, 10);
      expect(levelToY(layout, 0)).toBe(layout.baseY);
      expect(layout.baseY - levelToY(layout, LEVEL_MAX)).toBeCloseTo(layout.plotHeight, 10);
      expect(layout.chart.top).toBeCloseTo(levelToY(layout, LEVEL_MAX), 10);
    }
    // Telefonda metre başına 16,5 px.
    expect(PHONE.metre).toBeCloseTo(16.5, 10);
  });

  it('dar sahne 520 px altındadır: yazı 11 px, yardımcı etiket yok', () => {
    expect(layoutFor(519)).toMatchObject({ compact: true, fontSize: 11 });
    expect(layoutFor(520)).toMatchObject({ compact: false, fontSize: 12.5 });
    expect(labelAnchors(layoutFor(519)).wide).toBeNull();
    expect(labelAnchors(layoutFor(520)).wide).not.toBeNull();
  });
});

describe('bölgeler', () => {
  it('760 px\'e kadar bileşim sahnenin tamamıdır; daha geniş sahnede ortadaki 760 px\'lik banttadır', () => {
    for (const layout of LAYOUTS) {
      const span = Math.min(layout.width, 760);
      expect(layout.composition.right - layout.composition.left).toBeCloseTo(span, 10);
      expect(layout.composition.left).toBeCloseTo((layout.width - span) / 2, 10);
    }
  });

  it('geniş sahnede bölgeler arasındaki boşluklar 760 px\'lik sahnedekiyle aynıdır: kopmazlar', () => {
    const reference = computeLayout(760, 420);
    const gaps = (layout: Layout) => [
      layout.dimensionX - (layout.axisX + areaToWidth(layout, AREA_MAX) / 2),
      layout.forceBarX - layout.chart.right,
      layout.wedgeX - layout.axisX,
      layout.weightBarX + layout.barWidth - layout.axisX,
    ];
    for (const width of [840, 988, 1280]) {
      const layout = computeLayout(width, stageHeight(width));
      expect(layout.height).toBe(420);
      gaps(layout).forEach((gap, index) => expect(gap, `${width} px, ${index}`).toBeCloseTo(gaps(reference)[index] as number, 10));
    }
    // 988 px'lik sahnede (1280 px'lik ekran) dik çeperli depo ile ölçü çizgisi arası 232 px değil, 170 px'tir.
    const desktop = layoutFor(988);
    expect(desktop.dimensionX - (desktop.axisX + areaToWidth(desktop, HYDRO_BASE_AREA_M2) / 2)).toBeCloseTo(170.5, 0);
  });

  it('üç bölge soldan sağa dizilir, birbirine ve tuvalin dışına taşmaz', () => {
    for (const layout of LAYOUTS) {
      const { tank, chart, bars, width } = layout;
      expect(tank.left).toBeGreaterThanOrEqual(0);
      expect(tank.right).toBeLessThan(chart.left);
      expect(chart.right).toBeLessThan(bars.left);
      expect(bars.right).toBeLessThanOrEqual(width);
    }
  });

  it('ölçü çizgisi, üçgen ve sütunlar kendi bölgelerinin içindedir', () => {
    for (const layout of LAYOUTS) {
      const { chart, bars, barWidth, forceBarX, weightBarX, wedgeX, wedgeSpan, dimensionX } = layout;
      expect(dimensionX).toBeGreaterThanOrEqual(chart.left);
      expect(wedgeX).toBeGreaterThan(dimensionX);
      expect(wedgeX + wedgeSpan).toBeCloseTo(chart.right, 10);
      expect(atmosphereX(layout)).toBeGreaterThan(wedgeX);
      expect(atmosphereX(layout)).toBeLessThan(chart.right);
      expect(forceBarX).toBeGreaterThanOrEqual(bars.left);
      expect(weightBarX).toBeGreaterThan(forceBarX + barWidth);
      expect(weightBarX + barWidth, `${layout.width} px`).toBeLessThanOrEqual(bars.right + 1e-9);
      expect(barWidth).toBeLessThanOrEqual(40);
    }
  });

  it('en geniş depo (4,5 m²), çeperi ve cetveliyle birlikte A bölgesinde kalır', () => {
    for (const layout of LAYOUTS) {
      const xs = vesselOutline(layout, AREA_MAX, WALL_WIDTH).map(([x]) => x);
      const longestTick = Math.max(...rulerTicks(layout).map((tick) => tick.length));
      expect(layout.rulerX - longestTick, `${layout.width} px: cetvel`).toBeGreaterThanOrEqual(layout.tank.left);
      expect(Math.min(...xs), `${layout.width} px: sol çeper`).toBeGreaterThan(layout.rulerX);
      expect(Math.max(...xs), `${layout.width} px: sağ çeper`).toBeLessThan(layout.tank.right);
    }
  });

  it('terazinin tablası tabanın çeperine değer ve tabandan iki yana taşar', () => {
    for (const layout of LAYOUTS) {
      const half = areaToWidth(layout, HYDRO_BASE_AREA_M2) / 2;
      expect(layout.platform.top).toBe(layout.baseY + WALL_WIDTH);
      expect(layout.platform.bottom).toBeCloseTo(layout.height * 0.85, 10);
      expect(layout.platform.left).toBeLessThan(layout.axisX - half);
      expect(layout.platform.right).toBeGreaterThan(layout.axisX + half);
    }
  });

  it('cetvelde her metrede bir çentik vardır; 0, 4, 8 ve 12 m çentikleri uzundur', () => {
    const ticks = rulerTicks(PHONE);
    expect(ticks).toHaveLength(LEVEL_MAX + 1);
    const majors: readonly number[] = RULER_MAJOR_LEVELS;
    const longest = Math.max(...ticks.map((tick) => tick.length));
    ticks.forEach((tick, level) => {
      expect(tick.y).toBeCloseTo(levelToY(PHONE, level), 10);
      expect(tick.length === longest, `${level} m`).toBe(majors.includes(level));
    });
  });
});

describe('depo ve sıvının sınırı', () => {
  it('genişlik kesit alanıyla doğru orantılıdır ve düşey ölçeğin 1,5 katıyla çizilir', () => {
    expect(HORIZONTAL_EXAGGERATION).toBe(1.5);
    for (const layout of LAYOUTS) {
      expect(areaToWidth(layout, 1)).toBeCloseTo(layout.metre * HORIZONTAL_EXAGGERATION, 10);
      expect(areaToWidth(layout, 3)).toBeCloseTo(3 * areaToWidth(layout, 1), 10);
    }
    // Telefonda: gövde 49,5 px, 0,2 m²'lik boru 4,95 px, en geniş hazne 111,4 px.
    expect(areaToWidth(PHONE, HYDRO_BASE_AREA_M2)).toBeCloseTo(49.5, 10);
    expect(areaToWidth(PHONE, 0.2)).toBeCloseTo(4.95, 10);
    expect(areaToWidth(PHONE, AREA_MAX)).toBeCloseTo(111.375, 10);
  });

  it('en dar iki ayar (0,1 ve 0,2 m²) her sahnede farklı genişlikte çizilir: alt sınır yok', () => {
    for (const layout of LAYOUTS) {
      expect(areaToWidth(layout, 0.2) - areaToWidth(layout, 0.1), `${layout.width} px`).toBeGreaterThanOrEqual(2.4);
    }
  });

  it('çizilen sıvı alanı hacimle orantılıdır', () => {
    // Depo kâğıt düzlemine dik yönde 1 m kalınlıktadır: 1 m³ sıvı, ölçeklerin çarpımı kadar px² tutar.
    for (const layout of [PHONE, layoutFor(988)]) {
      const perCubicMetre = layout.metre * layout.metre * HORIZONTAL_EXAGGERATION;
      for (const level of [1, 1.1, 3.4, 6, 12]) {
        for (const a2 of [0.1, 0.2, 2, 4, AREA_MAX]) {
          const { volume } = solveSteppedVessel(toVesselInput({ fluid: 'water', h: level, a2 }));
          expect(polygonArea(liquidOutline(layout, level, a2)), `h=${level}, A₂=${a2}`).toBeCloseTo(volume * perCubicMetre, 6);
        }
      }
    }
  });

  it('sıvı gövdeyi doldurmadıysa yalnızca gövdede çizilir', () => {
    const outline = liquidOutline(PHONE, 0.5, 0.2);
    expect(outline).toHaveLength(4);
    expect(Math.min(...outline.map(([, y]) => y))).toBeCloseTo(levelToY(PHONE, 0.5), 10);
  });

  it('çeper ağzı açık tek çizgidir: 12,4 m yükseklikteki ağızdan tabana iner, karşıdan çıkar', () => {
    for (const a2 of [0.1, HYDRO_BASE_AREA_M2, AREA_MAX]) {
      const outline = vesselOutline(PHONE, a2);
      const first = outline[0] as Point;
      const last = outline.at(-1) as Point;
      expect(first[1]).toBeCloseTo(levelToY(PHONE, HYDRO_RIM_M), 10);
      expect(last[1]).toBe(first[1]);
      expect(last[0] - first[0]).toBeCloseTo(areaToWidth(PHONE, a2), 10);
      expect(Math.max(...outline.map(([, y]) => y))).toBe(PHONE.baseY);
      // Eksene göre simetriktir.
      outline.forEach(([x, y], index) => {
        const [mirrorX, mirrorY] = outline[outline.length - 1 - index] as Point;
        expect(x + mirrorX).toBeCloseTo(2 * PHONE.axisX, 10);
        expect(y).toBe(mirrorY);
      });
    }
  });

  it('çeper çizgisi sıvının dışında durur: tavan sıvının üstüne, basamak altına kayar', () => {
    const stepY = levelToY(PHONE, HYDRO_BODY_HEIGHT_M);
    const stepOf = (a2: number) => (vesselOutline(PHONE, a2, 1)[1] as Point)[1];
    expect(stepOf(0.2)).toBe(stepY - 1);
    expect(stepOf(4)).toBe(stepY + 1);
    for (const a2 of [0.2, 4]) {
      const liquid = vesselOutline(PHONE, a2);
      const wall = vesselOutline(PHONE, a2, 1);
      liquid.forEach(([x, y], index) => {
        const [wallX, wallY] = wall[index] as Point;
        // Her köşe eksenden uzağa, taban da aşağı kayar.
        expect(Math.abs(wallX - PHONE.axisX)).toBeCloseTo(Math.abs(x - PHONE.axisX) + 1, 10);
        if (y === PHONE.baseY) expect(wallY).toBe(PHONE.baseY + 1);
      });
    }
  });
});

describe('sürükleme tutamacı', () => {
  it('depo ekseninde, serbest yüzeyin üstünde durur', () => {
    for (const layout of LAYOUTS) {
      for (const level of [LEVEL_MIN, 6, LEVEL_MAX]) {
        expect(handlePosition(layout, level)).toEqual({ x: layout.axisX, y: levelToY(layout, level) });
      }
    }
  });

  it('sürükleme çizimin ölçeğiyle bire birdir ve yakalandığı yükseklikten başlar', () => {
    for (const layout of LAYOUTS) {
      expect(draggedLevel(layout, 6, 0, LEVEL_RANGE)).toBe(6);
      // Yukarı sürüklemek (deltaY < 0) yüzeyi yükseltir.
      expect(draggedLevel(layout, 6, -2 * layout.metre, LEVEL_RANGE)).toBe(8);
      expect(draggedLevel(layout, 6, 3.5 * layout.metre, LEVEL_RANGE)).toBe(2.5);
    }
  });

  it('kaydırıcının adımına oturur; kayan nokta artığı bırakmaz', () => {
    // 1,65 px telefonda 0,1 m eder.
    expect(draggedLevel(PHONE, 6, -1.65, LEVEL_RANGE)).toBe(6.1);
    expect(draggedLevel(PHONE, 6, -1, LEVEL_RANGE)).toBe(6.1);
    expect(draggedLevel(PHONE, 6, -0.8, LEVEL_RANGE)).toBe(6);
    for (let deltaY = -120; deltaY <= 100; deltaY += 0.37) {
      const level = draggedLevel(PHONE, 6, deltaY, LEVEL_RANGE);
      expect(LEVELS, `${deltaY} px`).toContain(level);
    }
  });

  it('aralığın uçlarında durur', () => {
    expect(draggedLevel(PHONE, 6, -1000, LEVEL_RANGE)).toBe(LEVEL_MAX);
    expect(draggedLevel(PHONE, 6, 1000, LEVEL_RANGE)).toBe(LEVEL_MIN);
  });
});

function markBox(mark: WallMark): Box {
  const tail = mark.tipY + (mark.direction === 'down' ? -mark.length : mark.length);
  return {
    left: mark.x - MARK_HEAD_WIDTH / 2,
    right: mark.x + MARK_HEAD_WIDTH / 2,
    top: Math.min(mark.tipY, tail),
    bottom: Math.max(mark.tipY, tail),
  };
}

describe('basınç işaretleri', () => {
  const walls = (layout: Layout, level: number, a2: number) => wallMarks(layout, level, a2).map((mark) => mark.wall);

  it('tabanda her durumda üç işaret vardır: eksende ve iki yanında, aşağı bakar', () => {
    for (const level of [LEVEL_MIN, 6, LEVEL_MAX]) {
      for (const a2 of [0.1, HYDRO_BASE_AREA_M2, AREA_MAX]) {
        const base = wallMarks(PHONE, level, a2).filter((mark) => mark.wall === 'base');
        expect(base.map((mark) => mark.direction)).toEqual(['down', 'down', 'down']);
        expect(base.map((mark) => mark.tipY)).toEqual([PHONE.baseY, PHONE.baseY, PHONE.baseY]);
        // Yandakiler eksenden 0,8 m uzaktadır: telefonda 19,8 px.
        expect(base.map((mark) => mark.x - PHONE.axisX)).toEqual([-19.8, 0, 19.8].map((x) => expect.closeTo(x, 10)));
      }
    }
  });

  it('boyları eşittir: yalnızca yön gösterirler, büyüklük göstermezler', () => {
    for (const layout of LAYOUTS) {
      for (const [level, a2] of [
        [2, 0.2],
        [12, 0.2],
        [12, AREA_MAX],
      ] as const) {
        const lengths = new Set(wallMarks(layout, level, a2).map((mark) => mark.length));
        expect([...lengths]).toEqual([expect.closeTo(0.45 * HYDRO_BODY_HEIGHT_M * layout.metre, 10)]);
      }
    }
    expect((wallMarks(PHONE, 6, 0.2)[0] as WallMark).length).toBeCloseTo(7.425, 10);
  });

  it('üst bölüm darsa tavana yukarı, genişse basamağa aşağı birer işaret eklenir; dik çeperli depoda eklenmez', () => {
    const stepY = levelToY(PHONE, HYDRO_BODY_HEIGHT_M);
    const roof = wallMarks(PHONE, 6, 0.2).filter((mark) => mark.wall === 'roof');
    expect(roof.map((mark) => mark.direction)).toEqual(['up', 'up']);
    expect(roof.map((mark) => mark.tipY)).toEqual([stepY, stepY]);
    // Her tavan şeridinin ortası: eksenden A₂/2 + (A₁ − A₂)/4 = 0,55 m.
    expect(roof.map((mark) => mark.x - PHONE.axisX)).toEqual(
      [-0.55, 0.55].map((metres) => expect.closeTo(areaToWidth(PHONE, metres), 10)),
    );

    const ledge = wallMarks(PHONE, 6, 4).filter((mark) => mark.wall === 'ledge');
    expect(ledge.map((mark) => mark.direction)).toEqual(['down', 'down']);
    expect(ledge.map((mark) => mark.tipY)).toEqual([stepY, stepY]);
    expect(ledge.map((mark) => mark.x - PHONE.axisX)).toEqual(
      [-1.5, 1.5].map((metres) => expect.closeTo(areaToWidth(PHONE, metres), 10)),
    );

    expect(walls(PHONE, 6, HYDRO_BASE_AREA_M2)).toEqual(['base', 'base', 'base']);
    for (const a2 of AREAS) {
      const kinds = new Set(walls(PHONE, 6, a2));
      expect(kinds.has('roof') && a2 >= HYDRO_BASE_AREA_M2, `A₂=${a2}`).toBe(false);
      expect(kinds.has('ledge') && a2 <= HYDRO_BASE_AREA_M2, `A₂=${a2}`).toBe(false);
    }
  });

  it('8 px altındaki şeride işaret çizilmez', () => {
    // Telefonda şerit |A₁ − A₂| / 2 × 24,75 px: 1,3 m² 8,7 px, 1,4 m² 7,4 px; 2,7 m² 8,7 px, 2,6 m² 7,4 px.
    expect(walls(PHONE, 6, 1.3)).toContain('roof');
    expect(walls(PHONE, 6, 1.4)).not.toContain('roof');
    expect(walls(PHONE, 6, 2.7)).toContain('ledge');
    expect(walls(PHONE, 6, 2.6)).not.toContain('ledge');
  });

  it('sıvı yatay çepere değmiyorsa ya da basamağın üstünde işaret boyu kadar sıvı yoksa işaret çizilmez', () => {
    expect(walls(PHONE, HYDRO_BODY_HEIGHT_M, 0.2)).toEqual(['base', 'base', 'base']);
    expect(walls(PHONE, 1.1, 0.2)).toContain('roof');
    // Basamaktaki işaret 7,4 + 2 px sıvı ister: telefonda 0,6 m (9,9 px) yeter, 0,5 m (8,25 px) yetmez.
    expect(walls(PHONE, 1.5, 4)).not.toContain('ledge');
    expect(walls(PHONE, 1.6, 4)).toContain('ledge');
  });

  it('her işaret bildirdiği sıvı dikdörtgeninin içindedir ve hiçbir işaret ötekine değmez: bütün kaydırıcı durumları, bütün genişlikler', () => {
    for (const layout of LAYOUTS) {
      for (const level of LEVELS) {
        for (const a2 of AREAS) {
          const where = `${layout.width} px, h=${level}, A₂=${a2}`;
          const marks = wallMarks(layout, level, a2);
          const boxes = marks.map(markBox);
          marks.forEach((mark, index) => {
            const box = boxes[index] as Box;
            if (!inside(box, mark.liquid)) expect.fail(`${where}: ${mark.wall} işareti sıvının dışında`);
            for (const other of boxes.slice(index + 1)) {
              if (overlaps(box, other)) expect.fail(`${where}: iki işaret üst üste`);
            }
          });
        }
      }
    }
  });

  it('bildirilen dikdörtgen gerçekten sıvıdır: sıvının sınırları içindedir', () => {
    for (const layout of [PHONE, layoutFor(988)]) {
      for (const level of [1, 1.6, 6, 12]) {
        for (const a2 of [0.1, 1.3, 2, 2.7, AREA_MAX]) {
          const outline = liquidOutline(layout, level, a2);
          const xs = outline.map(([x]) => x);
          const ys = outline.map(([, y]) => y);
          const extent: Box = { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
          for (const mark of wallMarks(layout, level, a2)) {
            expect(inside(mark.liquid, extent), `h=${level}, A₂=${a2}: ${mark.wall}`).toBe(true);
            // Tavanın altındaki ve basamağın üstündeki dikdörtgen eksenin bir yanında kalır.
            if (mark.wall !== 'base') expect(mark.liquid.left >= layout.axisX || mark.liquid.right <= layout.axisX).toBe(true);
          }
        }
      }
    }
  });
});

describe('etiketlerin sabit yerleri', () => {
  /** Yarı kalın yazıda sabit karakter genişliğiyle etiketin kutusu; `swatch` baştaki renk anahtarının payıdır. */
  function boxOf(layout: Layout, anchor: LabelAnchor, text: string, swatch = false): Box {
    const width = [...text].length * DEJAVU_ADVANCE * (layout.fontSize / 11) + (swatch ? layout.fontSize + 2 : 0);
    const left = anchor.align === 'right' ? anchor.x - width : anchor.align === 'center' ? anchor.x - width / 2 : anchor.x;
    return { left, right: left + width, top: anchor.y - layout.fontSize / 2, bottom: anchor.y + layout.fontSize / 2 };
  }

  /** Her etiketin alabildiği en uzun yazı. */
  function boxes(layout: Layout): Array<Box & { name: string }> {
    const anchors = labelAnchors(layout);
    const named = (name: string, anchor: LabelAnchor, text: string, swatch = false) => ({ name, ...boxOf(layout, anchor, text, swatch) });
    const list = [
      named('F', anchors.force, 'F = 235,44 kN'),
      named('W', anchors.weight, 'W = 505,22 kN'),
      named('F/W', anchors.forceRatio, 'F/W = 7,74'),
      named('1 atm', anchors.atmosphere, '1 atm'),
      named('p', anchors.pressure, '117,72 kPa'),
      named('h', anchors.depth, 'h = 12,0 m'),
      named('F adı', anchors.forceName, 'F'),
      named('W adı', anchors.weightName, 'W'),
      named('V', anchors.volume, 'V = 24,95 m³'),
      named('sıvı', anchors.liquid, 'Benzin'),
      ...anchors.ruler.map(({ level, anchor }) => named(`cetvel ${level}`, anchor, level === 12 ? '12 m' : String(level))),
    ];
    const { wide } = anchors;
    if (!wide) return list;
    return [
      ...list,
      named('tavan basıncı', wide.stepPressure, '107,91 kPa'),
      named('sütun notu', wide.columnNote, 'basamaktaki sıvı', true),
      named('fark adı', wide.wallTag, 'basamak', true),
      named('fark değeri', wide.wallValue, '269,78 kN'),
    ];
  }

  it('hiçbir etiket ötekine değmez ve tuvalden taşmaz', () => {
    for (const layout of LAYOUTS) {
      const all = boxes(layout);
      const canvas: Box = { left: 0, right: layout.width, top: 0, bottom: layout.height };
      all.forEach((box, index) => {
        expect(inside(box, canvas), `${layout.width} px: "${box.name}" tuvalin dışında`).toBe(true);
        for (const other of all.slice(index + 1)) {
          expect(overlaps(box, other), `${layout.width} px: "${box.name}" ile "${other.name}"`).toBe(false);
        }
      });
    }
  });

  it('telefonda cetvelin iki ucu yazılır: 0 taban çizgisinin altında, en üst değer deponun ağzının üstünde', () => {
    for (const layout of LAYOUTS.filter((candidate) => candidate.compact)) {
      const [bottom, top] = labelAnchors(layout).ruler;
      const half = layout.fontSize / 2;
      expect(bottom?.level).toBe(0);
      expect(top?.level).toBe(LEVEL_MAX);
      expect((bottom?.anchor.y ?? 0) - half).toBeGreaterThan(layout.baseY);
      expect((top?.anchor.y ?? 0) + half).toBeLessThan(levelToY(layout, HYDRO_RIM_M));
      // Tuvalin sol kenarından taşmaz; en geniş deponun çeperine ve en yüksek sıvıdaki tutamaca değmez.
      const topBox = boxOf(layout, top?.anchor as LabelAnchor, '12 m');
      expect(topBox.left).toBeGreaterThanOrEqual(0);
      expect(topBox.right).toBeLessThan(handlePosition(layout, LEVEL_MAX).x - GRIP_RADIUS);
      expect(boxOf(layout, bottom?.anchor as LabelAnchor, '0').right).toBeLessThan(layout.platform.left);
    }
  });

  it('"1 atm" kılavuzun başında, grafik alanının en üstündedir; sütun adlarının satırında değildir', () => {
    for (const layout of LAYOUTS) {
      const anchors = labelAnchors(layout);
      const half = layout.fontSize / 2;
      expect(anchors.atmosphere.x).toBe(atmosphereX(layout));
      expect(anchors.atmosphere.y - half).toBeGreaterThanOrEqual(layout.chart.top);
      expect(anchors.atmosphere.y + half).toBeLessThan(anchors.forceName.y - half);
      // Üstteki bandın son satırının altında kalır.
      expect(anchors.atmosphere.y - half).toBeGreaterThanOrEqual(anchors.forceRatio.y + half);
    }
  });

  it('üst bant grafiklerin üstünde biter; alttaki etiketler taban çizgisinin altındadır', () => {
    for (const layout of LAYOUTS) {
      const anchors = labelAnchors(layout);
      const half = layout.fontSize / 2;
      expect(anchors.force.y).toBeLessThan(anchors.weight.y);
      expect(anchors.weight.y).toBeLessThan(anchors.forceRatio.y);
      expect(anchors.forceRatio.y + half, `${layout.width} px`).toBeLessThanOrEqual(layout.chart.top);
      for (const anchor of [anchors.pressure, anchors.depth, anchors.forceName, anchors.weightName]) {
        expect(anchor.y - half).toBeGreaterThan(layout.baseY);
      }
      expect(anchors.volume.y - half).toBeGreaterThan(layout.platform.bottom);
    }
  });

  it('telefondaki yerler: sağ üstte üç satır, taban çizgisinin altında üç satır, terazinin altında hacim', () => {
    const anchors = labelAnchors(PHONE);
    // Satırların düşey ortası; 11 px yazıda taban çizgisi bunun yaklaşık 4 px altındadır.
    expect([anchors.force, anchors.weight, anchors.forceRatio].map((anchor) => anchor.y)).toEqual([8, 21, 34]);
    expect(anchors.force).toMatchObject({ x: PHONE.width - 6, align: 'right' });
    expect(anchors.forceName.y).toBe(PHONE.baseY + 9);
    expect(anchors.pressure.y).toBe(PHONE.baseY + 24);
    expect(anchors.depth.y).toBe(PHONE.baseY + 39);
    expect(anchors.atmosphere.y).toBe(PHONE.chart.top + 7.5);
    expect(anchors.pressure.x).toBeCloseTo(PHONE.width * 0.64, 10);
    expect(anchors.atmosphere.x).toBe(atmosphereX(PHONE));
    expect(anchors.volume).toMatchObject({ x: PHONE.axisX, y: PHONE.baseY + 28, align: 'center' });
    expect(anchors.liquid).toMatchObject({ x: PHONE.axisX, y: PHONE.baseY + 43, align: 'center' });
    expect(anchors.forceName.x).toBeCloseTo(PHONE.forceBarX + PHONE.barWidth / 2, 10);
    expect(anchors.weightName.x).toBeCloseTo(PHONE.weightBarX + PHONE.barWidth / 2, 10);
  });

  it("geniş sahnede farkın iki satırı W'nin sol kenarından başlar ve DejaVu Sans'la sığar; sütunlar grafiğe değmez", () => {
    // DejaVu Sans 12,5 px yarı kalın: renk anahtarıyla "basamak" 77,5 px, en uzun değer "269,78 kN" 71,4 px.
    const DEJAVU_WIDEST = 77.5;
    for (let width = 520; width <= 1000; width += 1) {
      const layout = layoutFor(width);
      const wide = labelAnchors(layout).wide;
      if (!wide) throw new Error(`${width} px: geniş sahnede yardımcı etiket yok`);
      const where = `${width} px`;
      expect(wide.wallTag, where).toMatchObject({ x: layout.weightBarX, align: 'left' });
      expect(wide.wallValue, where).toMatchObject({ x: layout.weightBarX, align: 'left' });
      expect(wide.wallWidth, where).toBeGreaterThanOrEqual(DEJAVU_WIDEST);
      expect(layout.weightBarX + wide.wallWidth, where).toBeLessThanOrEqual(layout.composition.right);
      // Sola kayan sütunlar basınç grafiğine (ve en büyük basıncın üçgenine) değmez.
      expect(layout.forceBarX, where).toBeGreaterThan(layout.chart.right);
    }
  });

  it('geniş sahnedeki yardımcı etiketler depoya, tutamaca ve grafiklere değmez', () => {
    for (const layout of LAYOUTS.filter((candidate) => !candidate.compact)) {
      const wide = labelAnchors(layout).wide;
      if (!wide) throw new Error('geniş sahnede yardımcı etiket yok');
      const half = layout.fontSize / 2;
      // Sütun notu: en yüksek sıvıdaki tutamacın ve deponun ağzının üstünde.
      expect(wide.columnNote.y + half).toBeLessThanOrEqual(handlePosition(layout, LEVEL_MAX).y - GRIP_RADIUS);
      expect(wide.columnNote.y + half).toBeLessThan(levelToY(layout, HYDRO_RIM_M));
      // Tavan basıncı: gövdenin sağında, basamağın çeperi ile terazinin tablası arasında.
      expect(wide.stepPressure.x).toBeGreaterThan(layout.axisX + areaToWidth(layout, HYDRO_BASE_AREA_M2) / 2 + WALL_WIDTH);
      expect(wide.stepPressure.y - half).toBeGreaterThanOrEqual(levelToY(layout, HYDRO_BODY_HEIGHT_M) + WALL_WIDTH);
      expect(wide.stepPressure.y + half).toBeLessThanOrEqual(layout.platform.top);
      expect(boxOf(layout, wide.stepPressure, '107,91 kPa').right, `${layout.width} px`).toBeLessThan(layout.chart.left);
      // Cetvel sayıları çentiklerin solunda, kendi yüksekliklerinde.
      const ruler = labelAnchors(layout).ruler;
      expect(ruler.map(({ level }) => level)).toEqual([...RULER_MAJOR_LEVELS]);
      for (const { level, anchor } of ruler) {
        expect(anchor.y).toBeCloseTo(levelToY(layout, level), 10);
        expect(anchor.x).toBeLessThan(layout.rulerX);
      }
    }
  });
});
