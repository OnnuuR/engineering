import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { computeLayout } from '@/components/sims/crystal/geometry';
import { collisions, placeLabels } from '@/components/sims/crystal/labels';
import { LEGEND, LIGHT, drawScene, letterColors } from '@/components/sims/crystal/renderer';
import { HIDDEN, readoutRows, sceneState, sequenceText, stageLabel, summaryText } from '@/components/sims/crystal/text';
import { withAlpha, type Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { STAGES } from '@/components/sims/views';
import { closePlanes, type Structure } from '@/lib/physics/crystal';
import { crystalSim, type CrystalParams } from '@/lib/sim/crystal.sim';
import { recordingCanvas, type DrawnShape } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

const layoutAt = (width: number, cell = false) => computeLayout(width, Math.floor(stageBoxHeight(STAGES.crystal!, width)), cell);
/** 262: 320 px telefon; 330: 390 px; 519/520: eşiğin iki yanı; 640 ve 840: geniş ekran */
const WIDTHS = [262, 330, 519, 520, 640, 840];
const solve = (p: CrystalParams) => crystalSim.solve({ ...p });
const sceneOf = (p: CrystalParams, locked = false) => sceneState(p, solve(p), locked);
const at = (structure: Structure, layers: number, cell = false): CrystalParams => ({ structure, layers, cell });
const STRUCTURES = ['hmk', 'ymk', 'sph'] as const;
const GRID = STRUCTURES.flatMap((structure) => [1, 2, 3, 4, 5, 6].flatMap((layers) => [false, true].map((cell) => at(structure, layers, cell))));
const SHOWN = at('sph', 6);

const THEME = {
  text: '#ffffff', muted: '#aaaaaa', border: '#333333', surface: '#111111', staticColor: '#0000ff', dynamic: '#ff8800', elevation: '#00cc00', loss: '#808080', mark: '#ff00ff', bad: '#ff0000',
} as Theme;
/** Katların renkleri: A gri, B yeşil, C pembe. Mavi ve turuncu fazlarındır, burada kullanılmaz. */
const TONE = { A: 'rgb(128 128 128)', B: 'rgb(0 204 0)', C: 'rgb(255 0 255)' } as const;
const plain = (text: string) => text.replace(/\s/g, ' ');

function draw(p: CrystalParams, width = 330, locked = false) {
  const l = layoutAt(width, p.cell && !locked);
  const { ctx, recording } = recordingCanvas();
  drawScene(ctx, l, sceneOf(p, locked), THEME);
  const texts = recording.texts.map((entry) => ({ ...entry, text: plain(entry.text) }));
  /** Yayla çizilen daire: merkezi ve yarıçapı */
  const discs = recording.shapes
    .filter(({ kind, points }) => kind === 'fill' && points.length === 2)
    .map((shape) => ({ x: (shape.points[0]![0] + shape.points[1]![0]) / 2, y: (shape.points[0]![1] + shape.points[1]![1]) / 2, r: (shape.points[1]![0] - shape.points[0]![0]) / 2, color: shape.color }));
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;
  /** Tepeden görünüşteki bilyeler (tam yarıçap) ve renkleri (kenarın içi), çizim sırasıyla */
  const table = discs.filter(({ r }) => near(r, l.top.r));
  const faces = discs.filter(({ r, y }) => near(r, l.top.r * 0.94) && y < l.top.y + l.top.h + r);
  const side = discs.filter(({ r }) => near(r, l.side.r * 0.94));
  const cellBalls = l.cell ? discs.filter(({ r }) => near(r, 0.36 * 0.94 * l.cell!.scale)) : [];
  const glows = discs.filter(({ color }) => color === withAlpha(LIGHT, 0.45));
  const rays = recording.shapes.filter(({ kind, color }) => kind === 'fillRect' && color.startsWith('gradient('));
  /** Beyaz kılavuz çizgiler: önce en alttaki katınki, sonra eğik sıranınki */
  const guides = recording.shapes.filter(({ kind, lineWidth, color }) => kind === 'stroke' && lineWidth === 3 && color === THEME.text);
  return { l, texts, said: texts.map(({ text }) => text), shapes: recording.shapes, table, faces, side, cellBalls, glows, rays, guides };
}
type Scene = ReturnType<typeof draw>;
/** Yandan görünüşün katları alttan üste: her katın bilyeleri soldan sağa */
function rowsOf({ side }: Scene) {
  const levels = [...new Set(side.map(({ y }) => y.toFixed(3)))].sort((a, b) => Number(b) - Number(a));
  return levels.map((level) => side.filter(({ y }) => y.toFixed(3) === level).sort((a, b) => a.x - b.x));
}

describe('kristal görünümü: yerleşim', () => {
  it.each(WIDTHS)('yazılar birbirine, yığına, birim hücreye, masanın kenarına ve tuvalin kenarına binmez: %i px', (width) => {
    const found = new Map<string, string>();
    for (const [m, measure] of [dejavuMeasure, narrowMeasure, wideSpacingMeasure].entries())
      for (const [p, locked] of [[SHOWN, true] as const, ...GRID.map((p) => [p, false] as const)]) {
        const l = layoutAt(width, p.cell && !locked);
        const s = sceneOf(p, locked);
        for (const hit of collisions(l, s, placeLabels(l, s, measure))) found.set(`${m} ${hit}`, `${JSON.stringify(p)} ${locked}`);
      }
    expect([...found].slice(0, 12)).toEqual([]);
  });

  it.each(WIDTHS)('altı katlı yığın, ışınları ve birim hücre kendi yerlerinde kalır; masada en az beş bilye yan yana: %i px', (width) => {
    for (const p of GRID) {
      const scene = draw(p, width);
      const { l, side, rays, table, cellBalls } = scene;
      const where = JSON.stringify(p);
      expect(l.top.w / l.top.r, where).toBeGreaterThan(8);
      expect(l.top.h / l.top.r, where).toBeGreaterThan(5.5);
      expect(l.top.r, where).toBeGreaterThan(23);
      expect(l.side.r, where).toBeGreaterThanOrEqual(11);
      expect(rowsOf(scene), where).toHaveLength(p.layers);
      expect(rowsOf(scene)[0]!.length, where).toBeGreaterThanOrEqual(4);
      for (const ball of side) {
        expect(ball.x - l.side.r, where).toBeGreaterThan(l.side.left - 0.01);
        expect(ball.x + l.side.r, where).toBeLessThan(l.side.right + 0.01);
        expect(ball.y - l.side.r, where).toBeGreaterThan(l.side.crown);
      }
      for (const ray of rays) expect(ray.top, where).toBeGreaterThan(l.captions.side + 6);
      expect(table.length, where).toBeGreaterThan(20);
      expect(cellBalls.length > 0, where).toBe(p.cell);
      for (const { x, y, r } of cellBalls) {
        expect(x - r, where).toBeGreaterThan(l.cell!.x);
        expect(x + r, where).toBeLessThan(l.cell!.x + l.cell!.w);
        expect(y - r, where).toBeGreaterThan(l.cell!.y);
        expect(y + r, where).toBeLessThan(l.cell!.y + l.cell!.h);
      }
    }
  });

  it('gösteri yığını telefonda 60 pikselden çok yükseltir; altı katta YMK\'nin tepesi 40 piksel kayar, SPH\'ninki 9 pikselden az', () => {
    const crest = (scene: Scene) => Math.min(...scene.side.map(({ y }) => y));
    const lean = (scene: Scene) => rowsOf(scene).at(-1)![0]!.x - rowsOf(scene)[0]![0]!.x;
    for (const [width, grows, leans] of [[330, 60, 40], [262, 48, 31]] as const) {
      expect(crest(draw(at('sph', 2), width)) - crest(draw(SHOWN, width)), `${width}`).toBeGreaterThan(grows);
      expect(lean(draw(at('ymk', 6), width)), `${width}`).toBeGreaterThan(leans);
      expect(Math.abs(lean(draw(SHOWN, width))), `${width}`).toBeLessThan(9);
    }
  });
});

describe('kristal görünümü: tepeden', () => {
  /** Çizilen dairelerin örtmediği pay, pencerenin ortasında tam sayıda hücrede nokta sayarak [%] */
  function openArea({ l, table }: Scene, structure: Structure): number {
    const cell = structure === 'hmk' ? [4 / Math.sqrt(3), 4 / Math.sqrt(3)] : [2 * Math.sqrt(3), 2];
    const [w, h] = [cell[0]! * l.top.r, cell[1]! * l.top.r];
    const [x0, y0] = [l.top.x + l.top.w / 2 - w / 2, l.top.y + l.top.h / 2 - h / 2];
    const discs = table.filter(({ x, y, r }) => x > x0 - r && x < x0 + w + r && y > y0 - r && y < y0 + h + r);
    const n = 260;
    let open = 0;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (!discs.some(({ x, y, r }) => (x - x0 - ((i + 0.5) / n) * w) ** 2 + (y - y0 - ((j + 0.5) / n) * h) ** 2 < r * r)) open++;
    return (100 * open) / n ** 2;
  }

  it('çizimde açık kalan cam, tuvalde ve tabloda yazan yüzdedir', () => {
    for (const p of GRID.filter(({ cell, layers }) => !cell && layers < 5)) {
      const scene = draw(p);
      const row = plain(readoutRows(p, solve(p), false).find(({ id }) => id === 'open')!.value);
      expect(scene.said, JSON.stringify(p)).toContain(`ışık geçen alan ${row}`);
      expect(Math.abs(openArea(scene, p.structure) - Number(row.slice(1).replace(',', '.'))), JSON.stringify(p)).toBeLessThan(0.15);
    }
    expect([at('sph', 1), at('sph', 2), SHOWN, at('ymk', 2), at('ymk', 3), at('hmk', 1), at('hmk', 6)].map((p) => draw(p).said.find((text) => text.startsWith('ışık')))).toEqual(
      ['%9,3', '%2,4', '%2,4', '%2,4', '%0,0', '%41,1', '%3,8'].map((share) => `ışık geçen alan ${share}`),
    );
  });

  it('parıltılar yalnızca hiçbir bilyenin örtmediği yerdedir; YMK\'de üçüncü katla hepsi söner', () => {
    for (const p of GRID.filter(({ layers }) => layers > 1)) {
      const { glows, table } = draw(p);
      expect(glows.length > 5, JSON.stringify(p)).toBe(!(p.structure === 'ymk' && p.layers >= 3));
      for (const glow of glows) expect(Math.min(...table.map(({ x, y, r }) => Math.hypot(x - glow.x, y - glow.y) / r)), JSON.stringify(p)).toBeGreaterThan(1.15);
    }
  });

  it('katlar alttan üste çizilir; en üstteki katın rengi ve bilyelerindeki harf dizinin son harfidir', () => {
    // Masada renkler loştur: en üstteki kat zemine %22 karışır. Beklenen renk burada yeniden hesaplanır.
    const dim = (tone: string, shade: number) => `rgb(${tone.match(/\d+/g)!.map((v, i) => Math.round(Number(v) + ([12, 19, 36][i]! - Number(v)) * shade)).join(' ')})`;
    for (const p of GRID.filter(({ cell }) => !cell)) {
      const { faces, texts, l } = draw(p);
      const order = sequenceText(p).split('') as Array<keyof typeof TONE>;
      const last = order.at(-1)!;
      expect(faces.at(-1)!.color, JSON.stringify(p)).toBe(dim(TONE[last], 0.22));
      expect(faces[0]!.color === faces.at(-1)!.color, JSON.stringify(p)).toBe(p.layers === 1);
      const written = texts.filter(({ top, bottom }) => top > l.top.y && bottom < l.top.y + l.top.h);
      expect(written.length, JSON.stringify(p)).toBeGreaterThan(5);
      expect(new Set(written.map(({ text }) => text)), JSON.stringify(p)).toEqual(new Set([last]));
      // Harf, en üstteki katın bir bilyesinin ortasındadır.
      const top = faces.filter(({ color }) => color === faces.at(-1)!.color);
      for (const { left, right, top: up, bottom } of written) expect(top.some(({ x, y }) => Math.hypot(x - (left + right) / 2, y - (up + bottom) / 2) < 0.01)).toBe(true);
    }
  });

  it('aynı kattaki bilyeler sıkı katta değer, HMK\'de değmez', () => {
    const gap = (structure: Structure) => {
      const { table, l } = draw(at(structure, 1));
      return Math.min(...table.flatMap((p, i) => table.slice(i + 1).map((q) => Math.hypot(p.x - q.x, p.y - q.y)))) / l.top.r;
    };
    expect([gap('ymk'), gap('sph')].map((v) => v.toFixed(3))).toEqual(['2.000', '2.000']);
    expect(gap('hmk')).toBeCloseTo(2.309, 3);
  });
});

describe('kristal görünümü: yandan', () => {
  it('katlar alttan üste tablodaki diziyle aynı harfte ve aynı renktedir', () => {
    for (const width of [330, 640])
      for (const p of GRID) {
        const scene = draw(p, width);
        const order = sequenceText(p).split('') as Array<keyof typeof TONE>;
        const rows = rowsOf(scene);
        expect(rows.map((row) => [...new Set(row.map(({ color }) => color))]), JSON.stringify(p)).toEqual(order.map((letter) => [TONE[letter]]));
        // Harfler solda, kendi katının hizasında; renkleri de katın rengidir.
        const written = scene.texts.filter(({ text, right }) => /^[ABC]$/.test(text) && right < scene.l.side.left).filter(({ top }) => top > scene.l.captions.side);
        const column = [...written].sort((a, b) => b.top - a.top).filter(({ left }) => left === written[0]!.left);
        expect(column.map(({ text }) => text), JSON.stringify(p)).toEqual(order);
        column.forEach(({ top, bottom, color, text }, i) => {
          expect((top + bottom) / 2).toBeCloseTo(rows[i]![0]!.y, 6);
          expect(color).toBe(letterColors(THEME)[text as 'A']);
        });
      }
    expect(readoutRows(SHOWN, solve(SHOWN), false).find(({ id }) => id === 'sequence')!.value).toBe('ABABAB');
    expect(sequenceText(at('ymk', 6))).toBe('ABCABC');
  });

  it('eğik sıra: YMK\'de sağa yatan tek düz çizgi (70,5°), SPH\'de zikzak; çizgi her katta bir bilyenin ortasından geçer', () => {
    for (const width of [262, 330, 640]) {
      for (const layers of [3, 4, 5, 6]) {
        const [fcc, hcp] = [draw(at('ymk', layers), width), draw(at('sph', layers), width)];
        const row = fcc.guides[1]!.points;
        expect(row).toHaveLength(2);
        const [[x1, y1], [x2, y2]] = row as [[number, number], [number, number]];
        expect((Math.atan2(y1 - y2, x2 - x1) * 180) / Math.PI).toBeCloseTo(70.53, 1);
        for (const balls of rowsOf(fcc)) {
          const x = x1 + ((x2 - x1) * (balls[0]!.y - y1)) / (y2 - y1);
          expect(Math.min(...balls.map((ball) => Math.abs(ball.x - x)))).toBeLessThan(0.01);
        }
        const bent = hcp.guides[1]!.points;
        expect(bent).toHaveLength(layers);
        bent.forEach(([x, y], k) => expect(rowsOf(hcp)[k]!.some((ball) => Math.abs(ball.x - x) < 0.01 && Math.abs(ball.y - y) < 0.01)).toBe(true));
        const turns = bent.slice(1).map(([x], k) => Math.sign(x - bent[k]![0]));
        expect(turns).toEqual(Array.from({ length: layers - 1 }, (_, k) => (k % 2 === 0 ? 1 : -1)));
        expect([fcc.said.includes('eğik sıra düz'), hcp.said.includes('eğik sıra zikzak')]).toEqual([true, true]);
        expect([fcc.said.includes('eğik sıra zikzak'), hcp.said.includes('eğik sıra düz')]).toEqual([false, false]);
      }
    }
  });

  it('en alttaki sıkı katın çizgisi yataydır; HMK\'de hiç çizgi yok, "sıkı kat yok" yazar', () => {
    for (const p of GRID) {
      const { guides, said, side } = draw(p);
      const where = JSON.stringify(p);
      expect(said.includes('sıkı kat yok'), where).toBe(p.structure === 'hmk');
      if (p.structure === 'hmk') expect(guides, where).toEqual([]);
      else {
        expect(guides, where).toHaveLength(p.layers < 3 ? 1 : 2);
        const [[x1, y1], [x2, y2]] = guides[0]!.points as [[number, number], [number, number]];
        expect([y1, y1], where).toEqual([y2, Math.max(...side.map(({ y }) => y))]);
        expect(x2 - x1, where).toBeGreaterThan(80);
      }
    }
  });

  it('düz çizgi sayısı, bakışa koşut duran sıkı kat yönlerini aşmaz: YMK\'de dörtte iki, SPH\'de birde bir; açıklama listesi bunu yazar', () => {
    // Yandan görünüş bilye sırası (y) boyuncadır: bir düzlem, normali y'ye dikse çizgi görünür.
    const edgeOn = (structure: Structure) => closePlanes(structure).filter(([, y]) => Math.abs(y) < 1e-9).length;
    expect([closePlanes('ymk').length, edgeOn('ymk'), closePlanes('sph').length, edgeOn('sph')]).toEqual([4, 2, 1, 1]);
    for (const structure of ['ymk', 'sph'] as const) {
      const straight = [1, 2, 3, 4, 5, 6].map((layers) => draw(at(structure, layers)).guides.filter(({ points }) => points.length === 2).length);
      expect(straight, structure).toEqual(structure === 'ymk' ? [1, 1, 2, 2, 2, 2] : [1, 1, 1, 1, 1, 1]);
      expect(Math.max(...straight), structure).toBe(edgeOn(structure));
    }
    const words = ['sıfır', 'bir', 'iki', 'üç', 'dört'];
    expect(LEGEND.find(({ swatch }) => swatch === 'line')!.text).toContain(`sıkı kat (YMK'de ${words[closePlanes('ymk').length]} yönün en çok ${words[edgeOn('ymk')]}si)`);
  });

  it('iki kata dek YMK ile SPH aynı resimdir; üçüncü kat ayırır', () => {
    const picture = (p: CrystalParams, width: number) => {
      const { shapes, texts } = draw(p, width);
      return JSON.stringify([shapes, texts]);
    };
    for (const width of WIDTHS) {
      for (const layers of [1, 2]) expect(picture(at('ymk', layers), width) === picture(at('sph', layers), width), `${width} ${layers}`).toBe(true);
      expect(picture(at('ymk', 3), width) === picture(at('sph', 3), width), `${width}`).toBe(false);
    }
  });

  it('ışınlar tepedeki ışık noktalarının hizasındadır ve en üst katın üstüne çıkar; YMK\'de üçüncü katla kesilir', () => {
    for (const p of GRID.filter(({ layers }) => layers > 1)) {
      const scene = draw(p);
      const { rays, glows, l } = scene;
      const where = JSON.stringify(p);
      expect(rays.length > 0, where).toBe(!(p.structure === 'ymk' && p.layers >= 3));
      const period = p.structure === 'hmk' ? 2 / Math.sqrt(3) : Math.sqrt(3);
      const phase = (x: number, origin: number, r: number) => ((((x - origin) / r) % period) + period + 1e-4) % period;
      const seen = new Set(glows.map(({ x }) => phase(x, l.top.x + l.top.w / 2, l.top.r).toFixed(2)));
      const top = rowsOf(scene).at(-1)![0]!.y;
      for (const { left, right, top: tip, bottom, points } of rays) {
        expect(seen, where).toContain(phase((left + right) / 2, l.side.left + l.side.r, l.side.r).toFixed(2));
        expect(tip, where).toBeLessThan(top - 1.5 * l.side.r);
        expect(bottom, where).toBeCloseTo(l.side.base, 6);
        expect(points).toHaveLength(2);
      }
    }
  });
});

describe('kristal görünümü: birim hücre, kilit ve metin', () => {
  it('birim hücre yalnızca istenince çizilir; bilyeleri katlarının renginde, YMK\'de eğik sıkı katlar üçgendir', () => {
    const cellOf = (p: CrystalParams, width: number) => {
      const { cellBalls: balls, l, shapes, said } = draw(p, width);
      const triangles = shapes.filter(({ kind, lineWidth }) => kind === 'stroke' && lineWidth === 1.8);
      return { balls, triangles, said: said.includes('birim hücre'), scale: l.cell?.scale };
    };
    for (const width of [262, 640]) {
      const count = (structure: Structure) => (['A', 'B', 'C'] as const).map((letter) => cellOf(at(structure, 3, true), width).balls.filter(({ color }) => color === TONE[letter]).length);
      expect([count('hmk'), count('ymk'), count('sph')], `${width}`).toEqual([[8, 1, 0], [2, 6, 6], [14, 3, 0]]);
      // Aynı R, aynı ölçek: üç hücrenin boyları karşılaştırılabilir.
      expect(new Set(STRUCTURES.map((structure) => cellOf(at(structure, 3, true), width).scale)).size).toBe(1);
      const { balls, triangles } = cellOf(at('ymk', 1, true), width);
      const colors = letterColors(THEME);
      expect(triangles.map(({ color }) => color)).toEqual([colors.B, colors.C]);
      const onLine = ({ points }: DrawnShape, letter: 'B' | 'C') => {
        const same = balls.filter(({ color }) => color === TONE[letter]);
        for (const [x, y] of points) expect(same.some((ball) => Math.hypot(ball.x - x, ball.y - y) < 1e-6)).toBe(true);
      };
      onLine(triangles[0]!, 'B');
      onLine(triangles[1]!, 'C');
      // Üçgenler koşut iki kattır: C'nin her kenarı, B'nin bir kenarına koşuttur. Eğik çizimde iki ayrı yön gibi durduğu için ipucu söyler.
      const slopes = ({ points }: DrawnShape) => [0, 1, 2].map((i) => [points[i + 1]![0] - points[i]![0], points[i + 1]![1] - points[i]![1]] as const);
      const [b, c] = [slopes(triangles[0]!), slopes(triangles[1]!)];
      expect(c.map(([x, y]) => b.filter(([u, v]) => Math.abs(x * v - y * u) < 1e-6).length), `${width}`).toEqual([1, 1, 1]);
      for (const structure of STRUCTURES) expect(cellOf(at(structure, 6), width), structure).toEqual({ balls: [], triangles: [], said: false, scale: undefined });
    }
  });

  it('kilitliyken iki katlı açılış yığını durur: üçüncü kat, birim hücre, hüküm ve değer yok', () => {
    for (const p of [SHOWN, at('ymk', 6, true), at('hmk', 3)]) {
      const scene = draw(p, 330, true);
      expect(rowsOf(scene)).toHaveLength(2);
      expect(new Set(scene.said)).toEqual(new Set(['tepeden', 'yandan', 'A', 'B']));
      expect(scene.guides).toHaveLength(1);
      expect(scene.l.cell).toBeNull();
      expect(readoutRows(p, solve(p), true).every(({ value }) => value === HIDDEN)).toBe(true);
      expect(stageLabel(p, solve(p), true)).not.toMatch(/\d|eşit|aynı|dolu|boş/);
      expect(summaryText(p, solve(p), true)).not.toMatch(/doluluk|komşu|ışık/);
    }
  });

  it('özet her kontrolle değişir; tablo değerleri', () => {
    const said = (p: CrystalParams) => plain(summaryText(p, solve(p), false));
    for (const change of [{ structure: 'ymk' as const }, { layers: 5 }, { cell: true }]) expect(said({ ...SHOWN, ...change })).not.toBe(said(SHOWN));
    expect(said(SHOWN)).toBe('SPH, 6 kat, dizi ABABAB: ışık geçen alan %2,4, komşu sayısı 12, doluluk oranı 0,74.');
    const rows = (p: CrystalParams) => readoutRows(p, solve(p), false).map(({ value }) => plain(value));
    expect(readoutRows(SHOWN, solve(SHOWN), false).map(({ label }) => label)).toEqual(['Yapı', 'Kat dizisi', 'Işık geçen alan', 'Komşu sayısı', 'Doluluk oranı', 'Sıkı kat yönü']);
    expect(rows(SHOWN)).toEqual(['SPH (ör. magnezyum)', 'ABABAB', '%2,4', '12', '0,74', '1']);
    expect(rows(at('ymk', 3))).toEqual(['YMK (ör. alüminyum)', 'ABC', '%0,0', '12', '0,74', '4']);
    expect(rows(at('hmk', 2))).toEqual(['HMK (ör. demir)', 'AB', '%3,8', '8', '0,68', 'yok']);
  });

  it('ekran okuyucu metni çizimin söylediğini söyler: ışık, eğik sıra, birim hücre', () => {
    const label = (p: CrystalParams) => plain(stageLabel(p, solve(p), false));
    expect(label(SHOWN)).toBe('Alttan aydınlatılmış camın üstünde SPH dizili bilyeler, 6 kat. Tepeden: bilyelerin arasından ışık geçiyor. Yandan: eğik bilye sırası zikzak. Değerler tabloda.');
    expect(label(at('ymk', 4, true))).toBe('Alttan aydınlatılmış camın üstünde YMK dizili bilyeler, 4 kat. Tepeden: ışık bütünüyle kesik. Yandan: eğik bilye sırası düz. Yanında birim hücre: küp. Değerler tabloda.');
    expect(label(at('hmk', 2))).toContain('Yandan: aynı kattaki bilyeler birbirine değmiyor.');
    expect(label(at('sph', 1))).toContain('1 kat. Tepeden: bilyelerin arasından ışık geçiyor. Yandan: tek kat.');
  });

  it('açıklama listesi: adlar ve renkler çizimdekilerdir', () => {
    expect(LEGEND.map(({ swatch, text }) => [swatch, text])).toEqual([
      ['light', 'Işık noktası: alttan üste açık kalan yol'], ['a', 'A katı'], ['b', 'B katı'], ['c', 'C katı (yalnızca YMK)'],
      ['line', "Düz çizgi: yandan görünen sıkı kat (YMK'de dört yönün en çok ikisi), kayma yolu"], ['zigzag', 'Zikzak: sıkı kat değil'],
    ]);
    expect(crystalSim.params.find(({ id }) => id === 'cell')!.hint).toBe('YMK küpündeki renkli üçgenler, eğik duran B ve C katlarıdır; ikisi aynı yöndedir.');
    // Örneğin rengi stil dosyasında, çizimin rengi temadadır; ikisi aynı değişkeni okur (`readTheme`).
    const style = readFileSync(new URL('../../src/components/sims/crystal/CrystalView.svelte', import.meta.url), 'utf8');
    const rule = (name: string) => new RegExp(`\\.swatch--${name} \\{[^}]*?background: ([^;]+);`).exec(style)?.[1];
    expect([rule('a'), rule('b'), rule('c'), rule('light')]).toEqual(['var(--c-loss)', 'var(--c-elevation)', 'var(--c-mark)', LIGHT]);
    expect(letterColors(THEME)).toEqual({ A: THEME.loss, B: THEME.elevation, C: THEME.mark });
  });
});
