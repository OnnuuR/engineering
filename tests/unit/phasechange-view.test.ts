import { describe, expect, it } from 'vitest';
import { HAIRLINE, PISTON_W, V_FULL, computeLayout, fillOf, levelY, splitOf, volumeX } from '@/components/sims/phasechange/geometry';
import { collisions, placeLabels } from '@/components/sims/phasechange/labels';
import { drawScene } from '@/components/sims/phasechange/renderer';
import { stage } from '@/components/sims/phasechange/stage';
import { HIDDEN, readoutRows, sceneState, stageLabel, summaryText } from '@/components/sims/phasechange/text';
import { overlaps, textBox, type Box, type Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { heated, saturation } from '@/lib/physics/phasechange';
import { phasechangeSim, type Diagram, type PhasechangeParams } from '@/lib/sim/phasechange.sim';
import { recordingCanvas, type DrawnShape } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

const WIDTHS = [262, 270, 288, 330, 358, 420, 519, 520, 599, 600, 760, 860];
const layoutAt = (width: number) => computeLayout(width, Math.floor(stageBoxHeight(stage, width)));
const at = (q: number, p = 100, diagram: Diagram = 'tv'): PhasechangeParams => ({ q, p, diagram });
const solve = (p: PhasechangeParams) => phasechangeSim.solve({ ...p });
const sceneOf = (p: PhasechangeParams, locked = false) => sceneState(p, solve(p), locked);
const PRESSURES = Array.from({ length: 10 }, (_, i) => 100 * (i + 1));
const DIAGRAMS: readonly Diagram[] = ['tv', 'pv'];
/** Bütün basınçlar ve iki diyagram; ısı `step` aralıkla, sonu dahil. */
const grid = (step: number) => DIAGRAMS.flatMap((diagram) => PRESSURES.flatMap((p) => Array.from({ length: 2800 / step }, (_, i) => i * step).concat(2800).map((q) => at(q, p, diagram))));

const THEME = {
  text: '#ffffff', muted: '#aaaaaa', surface: '#111111', staticColor: '#0000ff', staticDeep: '#000088', staticPale: '#ccddff', dynamic: '#ff8800', loss: '#888899',
} as Theme;
const STEAM = 'rgb(204 221 255 / 0.8)';
function draw(p: PhasechangeParams, width = 330, locked = false) {
  const l = layoutAt(width);
  const { ctx, recording } = recordingCanvas();
  drawScene(ctx, l, sceneOf(p, locked), THEME);
  const { shapes } = recording;
  const inside = ({ x, y, w, h }: { x: number; y: number; w: number; h: number }) => (s: DrawnShape) =>
    s.kind === 'fillRect' && s.left >= x - 0.01 && s.right <= x + w + 0.01 && s.top >= y - 0.01 && s.bottom <= y + h + 0.01;
  const parts = (rect: Parameters<typeof inside>[0]) => shapes.filter(inside(rect));
  const of = (list: DrawnShape[], color: string) => list.find((s) => s.color === color);
  const cylinder = parts(l.cylinder);
  const strokes = (color: string) => shapes.filter((s) => s.kind === 'stroke' && s.color === color);
  const dots = shapes.filter((s) => s.kind === 'fill' && s.color === THEME.dynamic).map(({ left, right, top, bottom }) => ({ x: (left + right) / 2, y: (top + bottom) / 2, r: (right - left) / 2 }));
  return {
    l, shapes, strokes,
    texts: recording.texts.map(({ text }) => text.replace(/\s/g, ' ')),
    /** Yazıların çizildiği kutular; alt simgenin satırın altına taşan payı içindedir */
    written: recording.texts,
    water: of(cylinder, THEME.staticDeep), steam: of(cylinder, STEAM), piston: shapes.find((s) => s.kind === 'fillRect' && s.color === THEME.surface),
    mass: { steam: of(parts(l.bands.mass), STEAM), water: of(parts(l.bands.mass), THEME.staticDeep) },
    volume: { steam: of(parts(l.bands.volume), STEAM), water: of(parts(l.bands.volume), THEME.staticDeep) },
    column: shapes.find((s) => s.kind === 'fillRect' && s.color === THEME.dynamic),
    point: dots.find(({ r }) => Math.abs(r - 6) < 0.01), bulb: dots.find(({ r }) => Math.abs(r - 7) < 0.01),
    // Kalın turuncu çizgi: geçilen yol
    passed: strokes(THEME.dynamic).find(({ lineWidth }) => lineWidth === 3),
  };
}

/** Çizilen eğriler ve dolu şekiller, kayıttan; ürünün kendi engel listesinden bağımsız. Izgara çizgileri sayılmaz. */
function drawnUnder(shapes: DrawnShape[], box: Box): string[] {
  const hit = (left: number, right: number, top: number, bottom: number) => box.left < right && box.right > left && box.top < bottom && box.bottom > top;
  const found: string[] = [];
  for (const { kind, points, color, lineWidth, left, right, top, bottom } of shapes) {
    if (kind !== 'stroke') {
      if (kind !== 'strokeRect' && hit(left, right, top, bottom)) found.push(`${kind} ${color}`);
      continue;
    }
    if (lineWidth === 1 && !color.startsWith('#')) continue;
    for (let i = 1; i < points.length; i++) {
      const [[x1, y1], [x2, y2]] = [points[i - 1]!, points[i]!];
      const n = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 2));
      for (let k = 0; k <= n; k++) {
        const [x, y, r] = [x1 + ((x2 - x1) * k) / n, y1 + ((y2 - y1) * k) / n, lineWidth / 2];
        if (hit(x - r, x + r, y - r, y + r)) { found.push(`çizgi ${color}`); i = points.length; break; }
      }
    }
  }
  return found;
}

describe('T-v ve P-v görünümü: yerleşim', () => {
  it.each(WIDTHS)('yazılar birbirine, eğrilere, noktaya, silindire, şeritlere ve kenara binmez; v_g her durumda yazılır: %i px', (width) => {
    const found = new Map<string, string>();
    const l = layoutAt(width);
    // Kilitli sahnenin yazıları ısıya bağlı değildir: tek ısı yeter.
    const scenes = [...grid(100).map((p) => [p, false] as const), ...DIAGRAMS.map((diagram) => [at(560, 100, diagram), true] as const)];
    for (const [p, locked] of scenes) {
      const s = sceneOf(p, locked);
      for (const [m, measure] of [dejavuMeasure, narrowMeasure, wideSpacingMeasure].entries()) {
        const labels = placeLabels(l, s, measure);
        for (const hit of collisions(l, s, labels)) found.set(`${m} ${hit}`, JSON.stringify({ ...p, locked }));
        if (!locked && !labels.some(({ id }) => id === 'vg')) found.set(`${m} v_g yok`, JSON.stringify(p));
      }
    }
    expect([...found].slice(0, 12)).toEqual([]);
  });

  it('kayıttaki çizime göre de binmez: engeller çizim çağrılarından okunur', () => {
    const found = new Set<string>();
    for (const width of [262, 330, 700])
      for (const p of grid(200)) {
        const { l, shapes, written } = draw(p, width);
        const boxes = [...placeLabels(l, sceneOf(p), dejavuMeasure).map(({ id, box }) => [id, box] as const), ...written.map((box) => [box.text, box] as const)];
        for (const [name, box] of boxes) for (const hit of drawnUnder(shapes, box)) found.add(`${width} ${name} × ${hit} ${JSON.stringify(p)}`);
        for (const [i, a] of written.entries()) for (const b of written.slice(i + 1)) if (overlaps(a, b, 0)) found.add(`${width} ${a.text} × ${b.text} ${JSON.stringify(p)}`);
      }
    expect([...found].slice(0, 12)).toEqual([]);
    // Tarama boş geçmiyor: çizginin üstüne konan yazı yakalanır.
    const { l, shapes, point } = draw(at(560));
    expect(drawnUnder(shapes, textBox(point!.x, point!.y, 30, l.font, 'center', 'middle'))).not.toEqual([]);
  });

  it('açılışta, gösteri sonunda ve hazır ayarlarda bölgelerin, uçların ve basıncın adı yazar', () => {
    for (const width of [262, 330, 600, 700]) {
      const names = (p: PhasechangeParams) => draw(p, width).texts;
      expect(names(at(0))).toEqual(expect.arrayContaining(['v_f', 'v_g', 'karışım', 'kızgın buhar', '← sıvı', 'P 100 kPa']));
      for (const p of [at(560), at(1460), at(560, 200), at(2800)]) expect(names(p)).toEqual(expect.arrayContaining(['v_f', 'v_g', 'karışım', 'kızgın buhar', `P ${p.p} kPa`]));
      expect(names(at(560, 100, 'pv'))).toEqual(expect.arrayContaining(['v_f', 'v_g', 'karışım', 'kızgın buhar', 'P 100 kPa']));
      // 300 kPa'nın yolu P-v'de karışımın adına ilk üç yeri bırakmaz; ad biraz aşağıdaki dördüncü yere geçer.
      expect(placeLabels(layoutAt(width), sceneOf(at(2800, 300, 'pv')), dejavuMeasure).map(({ text }) => text)).toContain('karışım');
    }
  });
});

describe('T-v ve P-v görünümü: çizim', () => {
  it('piston, durum noktası ve kılavuz aynı düşey çizgidedir; ölçek sabittir, v = 0 silindirin kapalı ucudur', () => {
    const off: string[] = [];
    for (const p of grid(100)) {
      const { l, point, piston } = draw(p);
      const { v } = heated(p.p, p.q);
      const x = l.cylinder.x + (v / V_FULL) * l.cylinder.w;
      // Pistonun yüzü en az `HAIRLINE` sağdadır: sıvının kapladığı 0,1 piksel görünsün diye.
      const face = Math.max(x, l.cylinder.x + HAIRLINE);
      if (Math.abs(point!.x - x) > 1e-6 || Math.abs(piston!.left - face) > 1e-6 || Math.abs(point!.x - piston!.left) > HAIRLINE) off.push(JSON.stringify(p));
    }
    expect(off).toEqual([]);
    // Buharın hacmi pikselle orantılıdır; ızgaranın en büyük hacmi tuvale sığar.
    const l = layoutAt(262);
    expect((volumeX(l, 1.694) - volumeX(l, 0)) / (volumeX(l, 0.847) - volumeX(l, 0))).toBeCloseTo(2, 9);
    expect(volumeX(l, heated(100, 2800).v) + PISTON_W).toBeLessThan(l.width - 4);
  });

  it('termometrenin tepesi noktanın yüksekliğindedir: kaynarken durur, sıvıda ve kızgın buharda yükselir', () => {
    const top = (q: number, p = 100) => draw(at(q, p)).column!.top;
    for (const q of [0, 200, 560, 1460, 2700]) {
      const { column, point, l } = draw(at(q));
      expect(column!.top).toBeCloseTo(point!.y, 6);
      expect(column!.top).toBeCloseTo(levelY(l, 'tv', heated(100, q).t), 6);
      expect(column!.bottom).toBeCloseTo(l.plot.y + l.plot.h, 6);
    }
    expect(new Set([340, 560, 1460, 2580].map((q) => top(q))).size).toBe(1);
    expect(top(200)).toBeLessThan(top(0));
    expect(top(2800)).toBeLessThan(top(2580));
    expect(top(1460, 500)).toBeLessThan(top(1460));
  });

  it('T-v yolu yalnızca kubbenin içinde yataydır, P-v yolu baştan sona', () => {
    for (const p of [100, 500, 1000]) {
      const { t } = saturation(p);
      const flat = (diagram: Diagram) => {
        const { passed, l } = draw(at(2800, p, diagram));
        const points = passed!.points;
        return points.slice(1).map(([x, y], i) => ({ level: Math.abs(y - points[i]![1]) < 1e-9, from: ((points[i]![0] - l.plot.x) / l.plot.w) * V_FULL, to: ((x - l.plot.x) / l.plot.w) * V_FULL, y, l }));
      };
      const level = flat('tv').filter((part) => part.level);
      // Tek yatay parça, doymuş sıvıdan doymuş buhara, doyma sıcaklığında.
      expect(level).toHaveLength(1);
      expect(level[0]!.from).toBeCloseTo(saturation(p).vf, 6);
      expect(level[0]!.to).toBeCloseTo(saturation(p).vg, 6);
      expect(level[0]!.y).toBeCloseTo(levelY(level[0]!.l, 'tv', t), 6);
      expect(flat('pv').every((part) => part.level && part.to > part.from)).toBe(true);
    }
  });

  it('basınç yükselince yatay çizgi yukarı çıkar ve kısalır; uçları kubbenin üstündedir', () => {
    const lines = [100, 300, 1000].map((p) => {
      const { shapes, strokes, l } = draw(at(1460, p));
      const ends = shapes.filter((s) => s.kind === 'fill' && s.color === THEME.text).map(({ left, right, top, bottom }) => [(left + right) / 2, (top + bottom) / 2] as const);
      expect(ends).toHaveLength(2);
      const dome = strokes(THEME.loss);
      expect(dome.every(({ dash }) => dash.length > 0)).toBe(true);
      for (const [x, y] of ends)
        expect(dome.some(({ points }) => points.some(([px, py]) => Math.hypot(px - x, py - y) < 0.01))).toBe(true);
      return { y: ends[0]![1], length: ends[1]![0] - ends[0]![0], l };
    });
    expect(lines.map(({ y }) => y)).toEqual([...lines.map(({ y }) => y)].sort((a, b) => b - a));
    expect(lines.map(({ length }) => length)).toEqual([...lines.map(({ length }) => length)].sort((a, b) => b - a));
    // Kubbenin sıvı kolu sol kenara yapışıktır: 0,2 pikselden yakın.
    const { l, strokes } = draw(at(0));
    expect(Math.max(...strokes(THEME.loss)[0]!.points.map(([x]) => x - l.plot.x))).toBeLessThan(0.2);
  });

  it('şeritler: aynı buhar kütlede onda bir, hacimde neredeyse bütün; telefonda (390 ve 320 px) fark 200 pikselden çoktur', () => {
    for (const width of [262, 330]) {
      const { mass, volume, l } = draw(at(560), width);
      const w = l.bands.mass.w;
      expect((mass.steam!.right - mass.steam!.left) / w).toBeCloseTo(0.1, 2);
      expect((volume.steam!.right - volume.steam!.left) / w).toBeGreaterThan(0.99);
      expect(volume.steam!.right - mass.steam!.right).toBeGreaterThan(200);
      // İkisi de soldan başlar; su kalan yerdir ve hacimde de görünür kalır.
      expect(mass.steam!.left).toBe(volume.steam!.left);
      expect(volume.water!.right - volume.water!.left).toBeGreaterThanOrEqual(HAIRLINE);
      expect(mass.water!.right).toBeCloseTo(l.bands.mass.x + w, 6);
    }
    for (const [q, only] of [[200, 'water'], [2800, 'steam']] as const) {
      const { mass, volume, l } = draw(at(q));
      for (const band of [mass, volume]) {
        expect(band[only]!.right - band[only]!.left).toBeCloseTo(l.bands.mass.w, 6);
        expect(band[only === 'water' ? 'steam' : 'water']).toBeUndefined();
      }
    }
    expect(splitOf({ x: 0, y: 0, w: 300, h: 10 }, 0.99999).water.w).toBe(HAIRLINE);
  });

  it('silindirde su altta, buhar üstünde; alanlar hacimle orantılı, film en az bir pikseldir', () => {
    // 1000 kPa, kaynamanın başı: su hacmin beşte birinden çoğunu kaplar, orantı ölçülebilir.
    const { water, steam, l } = draw(at(700, 1000));
    const s = heated(1000, 700);
    expect(water!.bottom).toBeCloseTo(l.cylinder.y + l.cylinder.h, 6);
    expect(steam!.bottom).toBeCloseTo(water!.top, 6);
    expect((steam!.bottom - steam!.top) / l.cylinder.h).toBeCloseTo(s.steamVolume, 6);
    expect(s.steamVolume).toBeLessThan(0.8);
    const film = draw(at(1460));
    expect(film.water!.bottom - film.water!.top).toBe(HAIRLINE);
    expect(HAIRLINE).toBeGreaterThanOrEqual(1);
    expect(draw(at(2800)).water).toBeUndefined();
    expect(draw(at(100)).steam).toBeUndefined();
    expect(fillOf(l, { v: 0.001, phase: 'liquid', steamVolume: 0 }).face).toBe(l.cylinder.x + HAIRLINE);
  });

  it('gösteride piston ancak kaynamayla kaçar: telefonda (390 ve 320 px) en az 17 ve 12 piksel', () => {
    const face = (q: number, width: number) => draw(at(q), width).piston!.left;
    expect(face(560, 330) - face(0, 330)).toBeGreaterThan(17);
    expect(face(560, 262) - face(0, 262)).toBeGreaterThan(12);
    // Sıvı ısınırken piston yerinden oynamaz.
    expect(face(320, 330) - face(0, 330)).toBe(0);
  });

  it('kilitliyken kubbe, yol, nokta, silindirin içi, payların bölünmesi ve değerler yok', () => {
    for (const diagram of DIAGRAMS) {
      const { texts, shapes, point, piston, water, steam, mass, volume, column } = draw(at(560, 100, diagram), 330, true);
      expect(texts).toEqual([
        ...(diagram === 'tv' ? ['0', '50', '100', '150', '200'] : ['0', '500', '1000']), '0', '0,5', '1,0', '1,5', '2,0',
        diagram === 'tv' ? 'T (°C)' : 'P (kPa)', 'v (m³/kg)', 'Kütle', 'Hacim',
      ]);
      expect([point, piston, water, steam, column, ...Object.values(mass), ...Object.values(volume)].filter(Boolean)).toEqual([]);
      expect(shapes.some(({ color }) => [THEME.dynamic, THEME.loss, THEME.staticDeep, STEAM].includes(color))).toBe(false);
      const [p, q] = [at(560, 100, diagram), solve(at(560))];
      expect(readoutRows(p, q, true).every(({ value }) => value === HIDDEN)).toBe(true);
      expect(stageLabel(p, q, true)).not.toMatch(/\d|%|buhar|karışım/);
      expect(summaryText(p, q, true)).not.toMatch(/°C|%|m³|karışım/);
    }
  });
});

describe('T-v ve P-v görünümü: metin', () => {
  const plain = (text: string) => text.replace(/\s/g, ' ');

  it('özet, tablo ve ekran okuyucu adı', () => {
    const [p, q] = [at(560), solve(at(560))];
    expect(plain(summaryText(p, q, false))).toBe(
      'T-v diyagramı, basınç 100 kPa, verilen ısı 560 kJ/kg: su-buhar karışımı, 99,6 °C, 0,171 m³/kg. Buharın kütle payı %10,0, hacim payı %99,5.',
    );
    expect(readoutRows(p, q, false).map(({ value }) => plain(value))).toEqual([
      'su-buhar karışımı', '99,6 °C', '0,171 m³/kg', '0,10', '%10,0', '%99,5', '99,6 °C', '0,001043 m³/kg', '1,694 m³/kg',
    ]);
    expect(plain(stageLabel(p, q, false))).toContain('nokta 99,6 °C, 100 kPa ve 0,171 m³/kg durumunda: su-buhar karışımı.');
    // Özet her kontrolle değişir.
    const texts = [p, at(580), at(560, 200), at(560, 100, 'pv')].flatMap((state) => [false, true].map((locked) => summaryText(state, solve(state), locked)));
    expect(new Set(texts).size).toBe(8);
  });

  it('karışımda hacim payı "%100,0" yazılmaz, kızgın buharda yazılır; kubbenin dışında x yoktur', () => {
    const wrong: string[] = [];
    for (const p of grid(20)) {
      const rows = Object.fromEntries(readoutRows(p, solve(p), false).map(({ id, value }) => [id, value]));
      const { phase, steamVolume } = heated(p.p, p.q);
      const expected = phase === 'steam' ? '%100,0' : phase === 'liquid' ? '%0,0' : steamVolume >= 0.9995 ? '> %99,9' : rows.steamVolume!;
      if (rows.steamVolume !== expected || (phase === 'mixture' && rows.steamVolume === '%100,0') || (rows.x === HIDDEN) !== (phase !== 'mixture')) wrong.push(JSON.stringify(p));
      // Tuvaldeki değerler tablonunkilerdir.
      const { texts } = sceneOf(p);
      const share = `Hacim: buhar ${rows.steamVolume}`;
      const mass = `Kütle: buhar ${rows.steamMass}${phase === 'mixture' ? ` (x ${rows.x})` : ''}`;
      if (texts!.volume !== share || texts!.mass !== mass || texts!.v !== `v ${rows.v}` || texts!.level !== (p.diagram === 'tv' ? `T ${rows.t}` : texts!.pressure)) wrong.push(`tuval ${JSON.stringify(p)}`);
    }
    expect(wrong.slice(0, 5)).toEqual([]);
  });
});
