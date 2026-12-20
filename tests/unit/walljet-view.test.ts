import { describe, expect, it } from 'vitest';
import type { Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { STAGES } from '@/components/sims/views';
import {
  DP_FULL_SCALE,
  F_FULL_SCALE,
  L_MM,
  PLATE_OFFSET,
  arcPoint,
  computeLayout,
  jetPath,
  px,
  turnOf,
  type Layout,
} from '@/components/sims/walljet/geometry';
import { FLAT_TEXT, collisions, placeLabels, type LabelState } from '@/components/sims/walljet/labels';
import { LEGEND, drawScene } from '@/components/sims/walljet/renderer';
import { HIDDEN, readoutRows, sceneTexts, stageLabel, summaryText } from '@/components/sims/walljet/text';
import type { NumberRange } from '@/lib/sim/types';
import { WALLJET_RADIUS_RANGE, WALLJET_SPEED_RANGE, walljetSim } from '@/lib/sim/walljet.sim';
import { recordingCanvas, type DrawnShape } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

const grid = ({ min, max, step }: NumberRange) =>
  Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => Math.round((min + i * step) * 1e6) / 1e6);
const SPEEDS = grid(WALLJET_SPEED_RANGE);
const RADII = grid(WALLJET_RADIUS_RANGE);
const STATES = SPEEDS.flatMap((v) => RADII.map((r) => ({ v, r })));
/** 320 ve 390 px'lik telefon, dar tablet ve 1280 px'lik geniş ekrandaki çizim alanı genişlikleri */
const WIDTHS = [262, 332, 518, 842];
const layoutAt = (width: number): Layout => computeLayout(width, stageBoxHeight(STAGES.walljet!, width));

/** Bağımsız yazılmış tam ölçek: V 30 m/s, R 35 mm, hava 1,2 kg/m³, t 5 mm → 1,2·900·0,005/0,035 Pa */
const DP_MAX = (1.2 * 900 * 0.005) / 0.035;
/** Basınç oklarının tam ölçeği tuval yüksekliğinin 0,52'si */
const DP_FULL_OF_HEIGHT = 0.52;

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

function stateOf(v: number, r: number, locked = false): LabelState {
  const q = walljetSim.solve({ v, r });
  return { r, deltaP: q.deltaP as number, force: q.force as number, locked, ...sceneTexts(q) };
}

function draw(width: number, v: number, r: number, locked = false) {
  const { ctx, recording } = recordingCanvas();
  const l = layoutAt(width);
  const labels = drawScene(ctx, l, stateOf(v, r, locked), THEME);
  return { l, labels, recording };
}

/** Çizilen oklar: gövdenin başı ile ucun (dolu üçgenin ilk köşesi) arası. Gövde ve uç aynı renkte, art arda. */
function drawnArrows(shapes: DrawnShape[], color: string): Array<{ x0: number; y0: number; x1: number; y1: number; length: number }> {
  const out = [];
  for (let i = 0; i + 1 < shapes.length; i++) {
    const shaft = shapes[i]!;
    const head = shapes[i + 1]!;
    if (shaft.kind !== 'stroke' || shaft.color !== color || head.kind !== 'fill' || head.color !== color) continue;
    const [x0, y0] = shaft.points[0]!;
    const [x1, y1] = head.points[0]!;
    out.push({ x0, y0, x1, y1, length: Math.hypot(x1 - x0, y1 - y0) });
  }
  return out;
}
const plateOf = (shapes: DrawnShape[]) => shapes.find((s) => s.kind === 'stroke' && s.color === THEME.text)!;
const jetOf = (shapes: DrawnShape[]) => shapes.find((s) => s.kind === 'fill' && s.color.startsWith('rgb(106 168 255 /'))!;

describe('eğri jet sahnesinin ölçeği', () => {
  it('tam ölçekler aralığın en büyük durumudur (V 30, R 35: 154,29 Pa, 292,05 mN)', () => {
    const q = walljetSim.solve({ v: 30, r: 35 });
    expect(DP_FULL_SCALE).toBe(q.deltaP);
    expect(F_FULL_SCALE).toBe(q.force);
    expect(DP_FULL_SCALE).toBeCloseTo(DP_MAX, 9);
    expect(F_FULL_SCALE).toBeCloseTo(292.05, 2);
  });

  it('ölçek sabit: levhanın eğri bölümü her yarıçapta L × ölçek boyunda, ağız ve düz bölüm yerinden oynamaz', () => {
    for (const width of WIDTHS) {
      const l = layoutAt(width);
      const reference = plateOf(draw(width, 25, 100).recording.shapes).points[0]!;
      for (const v of [10, 30])
        for (const r of [35, 55, 100, 200]) {
          const plate = plateOf(draw(width, v, r).recording.shapes).points;
          expect(plate[0], `${width} ${v} ${r}`).toEqual(reference);
          // Düz bölümün sonundan (2. nokta, yayın başı) yayın ucuna kadar çizilen çokgenin boyu
          let arc = 0;
          for (let i = 2; i < plate.length; i++) arc += Math.hypot(plate[i]![0] - plate[i - 1]![0], plate[i]![1] - plate[i - 1]![1]);
          const expected = (L_MM * (r + PLATE_OFFSET)) / r;
          expect(arc / l.scale, `${width} ${v} ${r}`).toBeCloseTo(expected, 1);
        }
    }
  });

  it('basınç oku boyu Δp ile pikselle orantılı: çizilen ok = Δp / 154,29 Pa × 0,52 × tuval yüksekliği', () => {
    for (const width of WIDTHS) {
      const l = layoutAt(width);
      for (const { v, r } of STATES.filter((_, i) => i % 7 === 0).concat([{ v: 30, r: 35 }, { v: 10, r: 200 }])) {
        const q = walljetSim.solve({ v, r });
        const expected = ((q.deltaP as number) / DP_MAX) * DP_FULL_OF_HEIGHT * l.height;
        const arrows = drawnArrows(draw(width, v, r).recording.shapes, THEME.dynamic);
        expect(arrows, `${width} ${v} ${r}`).toHaveLength(5);
        for (const a of arrows) expect(a.length, `${width} ${v} ${r}`).toBeCloseTo(expected, 6);
        const force = drawnArrows(draw(width, v, r).recording.shapes, THEME.mark);
        expect(force).toHaveLength(1);
        expect(force[0]!.length).toBeCloseTo(((q.force as number) / F_FULL_SCALE) * 0.3 * l.height, 6);
      }
    }
  });

  it('gösteri sonunda (V 25, R 55) en uzun basınç oku 390 px’te en az 60, 320 px’te en az 48 CSS pikseli', () => {
    const longest = (width: number) => Math.max(...drawnArrows(draw(width, 25, 55).recording.shapes, THEME.dynamic).map((a) => a.length));
    expect(longest(332)).toBeGreaterThanOrEqual(60);
    expect(longest(262)).toBeGreaterThanOrEqual(48);
    expect(longest(332)).toBeCloseTo((68.1818 / DP_MAX) * 0.52 * stageBoxHeight(STAGES.walljet!, 332), 2);
  });

  it('jet levhanın ucunda teğet ayrılır: ayrılan parça yayın ucundaki teğet doğrultusunda, levha yayın ucunda biter', () => {
    for (const width of WIDTHS) {
      const l = layoutAt(width);
      for (const r of RADII) {
        const theta = turnOf(r);
        const { shapes } = draw(width, 25, r).recording;
        // Levhanın çizilen son noktası yayın ucudur.
        const plate = plateOf(shapes).points;
        const end = px(l, ...arcPoint(r, theta, PLATE_OFFSET));
        expect(plate.at(-1)![0]).toBeCloseTo(end[0], 6);
        expect(plate.at(-1)![1]).toBeCloseTo(end[1], 6);
        // Jet bandının iç kenarı: yayın ucundan sonra tek bir düz parça, teğet doğrultusunda (ekranda y aşağı).
        const inner = jetPath(r, 0, l.flat).map(([x, y]) => px(l, x, y));
        const jet = jetOf(shapes).points;
        const tip = inner.length - 1;
        expect(jet[tip]![0]).toBeCloseTo(inner[tip]![0], 6);
        const [ax, ay] = jet[tip - 1]!;
        const [bx, by] = jet[tip]!;
        const len = Math.hypot(bx - ax, by - ay);
        expect((bx - ax) / len, `${width} ${r}`).toBeCloseTo(Math.cos(theta), 9);
        expect((by - ay) / len, `${width} ${r}`).toBeCloseTo(Math.sin(theta), 9);
        // Yayın ucundaki son yay parçası da aynı doğrultuya yaklaşır (kırık yok).
        const [px0, py0] = jet[tip - 2]!;
        const arcDir = Math.atan2(ay - py0, ax - px0);
        expect(Math.abs(arcDir - theta)).toBeLessThan(theta / 40);
      }
    }
  });

  it('oklar, ağız, levha ve yazılar her uç durumda tuvalin içinde (yalnızca ayrılan jet kenardan çıkar)', () => {
    for (const width of WIDTHS) {
      const l = layoutAt(width);
      for (const v of [10, 25, 30])
        for (const r of [35, 55, 100, 200]) {
          const { recording } = draw(width, v, r);
          const jet = jetOf(recording.shapes);
          for (const s of recording.shapes) {
            if (s === jet || (s.kind === 'stroke' && s.dash.length > 0)) continue;
            expect(s.left, `${width} ${v} ${r}`).toBeGreaterThanOrEqual(0);
            expect(s.right, `${width} ${v} ${r}`).toBeLessThanOrEqual(l.width);
            expect(s.top, `${width} ${v} ${r}`).toBeGreaterThanOrEqual(0);
            expect(s.bottom, `${width} ${v} ${r}`).toBeLessThanOrEqual(l.height);
          }
          for (const t of recording.texts) {
            expect(t.left).toBeGreaterThanOrEqual(0);
            expect(t.right).toBeLessThanOrEqual(l.width);
          }
        }
    }
  });
});

describe('eğri jet sahnesinin yazıları', () => {
  for (const width of WIDTHS) {
    it(`yazılar jete, levhaya, ağıza, oklara ve birbirine değmez: ${width} px, 714 durum × kilitli/açık × üç ölçü`, () => {
      const found: string[] = [];
      const l = layoutAt(width);
      for (const { v, r } of STATES)
        for (const locked of [false, true])
          for (const [font, measure] of [['DejaVu', dejavuMeasure], ['dar', narrowMeasure], ['geniş aralık', wideSpacingMeasure]] as const) {
            const s = stateOf(v, r, locked);
            for (const problem of collisions(l, s, placeLabels(l, s, measure))) {
              found.push(`${width}px V ${v} R ${r}${locked ? ' kilitli' : ''} ${font}: ${problem}`);
            }
          }
      expect(found.slice(0, 20)).toEqual([]);
    });
  }

  it('kısa yazımlar ("68 Pa", "fark yok") yalnızca 320 px telefonda geniş metin aralığında; DejaVu ile her yazı tam', () => {
    for (const width of WIDTHS) {
      const l = layoutAt(width);
      for (const { v, r } of STATES) {
        const s = stateOf(v, r);
        expect(placeLabels(l, s, dejavuMeasure).map((p) => p.text), `${width} V ${v} R ${r}`).toEqual([s.vText, FLAT_TEXT, s.dpText, s.fText]);
        if (width > 262) expect(placeLabels(l, s, wideSpacingMeasure).map((p) => p.text)).toEqual([s.vText, FLAT_TEXT, s.dpText, s.fText]);
      }
    }
  });

  it('F yazısı çizilen oklara değmez (kayıttan, engel listesinden bağımsız)', () => {
    for (const width of WIDTHS) {
      for (const { v, r } of STATES.filter((_, i) => i % 5 === 0)) {
        const { recording } = draw(width, v, r);
        const f = recording.texts.find((t) => t.text.startsWith('F = '))!;
        for (const a of drawnArrows(recording.shapes, THEME.dynamic).concat(drawnArrows(recording.shapes, THEME.mark))) {
          // Ok gövdesi boyunca örnek noktalar, gövde kalınlığının yarısı kadar şişirilmiş
          for (let k = 0; k <= 20; k++) {
            const x = a.x0 + ((a.x1 - a.x0) * k) / 20;
            const y = a.y0 + ((a.y1 - a.y0) * k) / 20;
            const hit = x > f.left - 2 && x < f.right + 2 && y > f.top - 2 && y < f.bottom + 2;
            expect(hit, `${width} V ${v} R ${r}`).toBe(false);
          }
        }
      }
    }
  });

  it('kilitliyken oklar, düz bölüm noktaları ve sayılar çizilmez; yalnızca hız yazısı', () => {
    for (const width of WIDTHS) {
      for (const { v, r } of STATES.filter((_, i) => i % 3 === 0)) {
        const { recording, labels } = draw(width, v, r, true);
        expect(labels.map((p) => p.id)).toEqual(['v']);
        expect(recording.texts.map((t) => t.text)).toEqual([`V = ${v}\u202fm/s`]);
        const colored = recording.shapes.filter((s) => s.color === THEME.dynamic || s.color === THEME.mark || s.color === THEME.muted);
        expect(colored, `${width} ${v} ${r}`).toEqual([]);
      }
    }
    const open = draw(332, 25, 55);
    expect(open.labels.map((p) => p.id)).toEqual(['v', 'flat', 'dp', 'force']);
    expect(open.recording.shapes.filter((s) => s.color === THEME.muted && s.kind === 'fill')).toHaveLength(3);
  });

  it('tuvale yazılan değerler tablonun metnidir (her ızgara durumu)', () => {
    for (const { v, r } of STATES) {
      const q = walljetSim.solve({ v, r });
      const rows = readoutRows(q, false);
      const texts = draw(332, v, r).recording.texts.map((t) => t.text);
      expect(texts.sort(), `V ${v} R ${r}`).toEqual(
        [`V = ${v}\u202fm/s`, FLAT_TEXT, `Δp = ${rows[0]!.value}`, `F = ${rows[1]!.value}`].sort(),
      );
    }
    const at = (v: number, r: number) => draw(332, v, r).recording.texts.map((t) => t.text.replace(/\u202f/g, ' '));
    expect(at(25, 55)).toEqual(expect.arrayContaining(['V = 25 m/s', 'Δp = 68 Pa', 'F = 133 mN']));
    expect(at(25, 100)).toEqual(expect.arrayContaining(['Δp = 38 Pa', 'F = 75 mN']));
    expect(at(30, 35)).toEqual(expect.arrayContaining(['Δp = 154 Pa', 'F = 292 mN']));
  });
});

describe('eğri jet görünümünün metinleri', () => {
  it('tablo: kilitliyken fark ve kuvvet "—"; açı ve t/R her zaman; derece işareti bitişik', () => {
    const q = walljetSim.solve({ v: 25, r: 55 });
    const plain = (rows: ReturnType<typeof readoutRows>) => rows.map((row) => [row.symbol, row.value.replace(/\u202f/g, ' ')]);
    expect(plain(readoutRows(q, false))).toEqual([
      ['Δp', '68 Pa'],
      ['F', '133 mN'],
      ['θ', '42°'],
      ['t/R', '0,09'],
    ]);
    expect(plain(readoutRows(q, true))).toEqual([
      ['Δp', HIDDEN],
      ['F', HIDDEN],
      ['θ', '42°'],
      ['t/R', '0,09'],
    ]);
    expect(readoutRows(walljetSim.solve({ v: 10, r: 35 }), false)[2]!.value).toBe('65°');
  });

  it('lejant metinleri', () => {
    expect(LEGEND.map((item) => [item.swatch, item.text])).toEqual([
      ['jet', 'Hava jeti, 5\u202fmm kalınlığında: levhayı sonuna kadar izlediği varsayılır'],
      ['dp', 'Yüzeyde basınç düşüşü (çekme): ok boyu farkla orantılı'],
      ['force', 'Levhaya etkiyen net kuvvet'],
    ]);
  });

  it('ekran okuyucu: tuvalin adı kilitliyken sayı söylemez; özet fark ve kuvveti tablonun metniyle söyler', () => {
    const q = walljetSim.solve({ v: 25, r: 55 });
    expect(stageLabel(q, true)).toMatch(/Okumalar tahminden sonra görünür\.$/);
    for (const { v, r } of STATES) expect(stageLabel(walljetSim.solve({ v, r }), true)).not.toMatch(/\d/);
    expect(stageLabel(q, false).replace(/\u202f/g, ' ')).toContain('25 m/s ile çıkan hava jeti');
    expect(stageLabel(q, false).replace(/\u202f/g, ' ')).toContain('yarıçapı 55 mm olan');
    expect(summaryText(q).replace(/\u202f/g, ' ')).toBe('Eğri bölümde yüzey çevreden 68 Pa düşük; levhaya jete doğru 133 mN net kuvvet.');
  });
});
