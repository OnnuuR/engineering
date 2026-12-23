import { describe, expect, it } from 'vitest';
import { overlaps, type Theme } from '@/components/sims/shared/canvas';
import { computeLayout, type Layout } from '@/components/sims/planetary/geometry';
import { labelBox, sceneLabels } from '@/components/sims/planetary/labels';
import { LEGEND, drawScene } from '@/components/sims/planetary/renderer';
import { READOUT_HEADS, ratioCell, ratioLine, readoutRows, stageLabel, summaryText } from '@/components/sims/planetary/text';
import { stageBoxHeight } from '@/components/sims/stage';
import { STAGES } from '@/components/sims/views';
import { parsePlanetaryParams, planetarySim, type PlanetaryParams } from '@/lib/sim/planetary.sim';
import { recordingCanvas, type DrawnShape } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

const layoutFor = (width: number): Layout => computeLayout(width, Math.floor(stageBoxHeight(STAGES.planetary!, width)));
/** 320, 360, 390 ve 480 px'lik telefon, dar sahne eşiğinin iki yanı, 1024 px'lik pencere, büyük yazının iki yanı, 1280 */
const WIDTHS = [262, 302, 332, 420, 519, 520, 600, 759, 760, 842];
const THEME: Theme = {
  text: '#e8edf7', muted: '#a3b0cb', border: '#2a3757', surface: '#121a2e', staticColor: '#6aa8ff', staticDeep: '#1d4ed8',
  staticPale: '#cfe1ff', dynamic: '#ff9d4d', elevation: '#5fd38d', loss: '#8e9bb5', mark: '#f472b6', warn: '#fbbf24', bad: '#ff7b7b',
};
const SUNS = Array.from({ length: 19 }, (_, i) => 18 + 2 * i);
const HELD = ['ring', 'arm', 'sun'] as const;
const stateOf = (patch: Partial<PlanetaryParams> = {}) => {
  // Gösterinin sonu: güneş tutulu, 30 diş, kol bir tur attı.
  const params = parsePlanetaryParams({ held: 'sun', turns: 1, zs: 30, ...patch });
  return { params, q: planetarySim.solve({ ...params }) };
};
const draw = (l: Layout, patch: Partial<PlanetaryParams> = {}, locked = false) => {
  const { ctx, recording } = recordingCanvas();
  drawScene(ctx, l, { ...stateOf(patch), locked }, THEME);
  return recording;
};
/** Elle: güneş, kol, çember ve planetin turu; ürünün işlevlerinden bağımsız */
function handTurns({ held, turns: u, zs }: PlanetaryParams) {
  const zp = (90 - zs) / 2;
  if (held === 'ring') return { sun: u, arm: (u * zs) / (zs + 90), ring: 0, planet: ((u * zs) / (zs + 90)) * (1 - 90 / zp) };
  if (held === 'arm') return { sun: u, arm: 0, ring: (-u * zs) / 90, planet: (-u * zs) / zp };
  return { sun: 0, arm: u, ring: u * (1 + zs / 90), planet: u * (1 + zs / zp) };
}

type P = readonly [number, number];
const TURN = 2 * Math.PI;
const wrap = (turns: number): number => turns - Math.round(turns);
/** Bir noktanın merkeze göre açısı [tur], saat yönünün tersine; ekranda y aşağı artar */
const angleOf = ([x, y]: P, [cx, cy]: P): number => Math.atan2(cy - y, x - cx) / TURN;
/** Yayın taradığı açı [tur]: artı, saat yönünün tersi */
const sweepOf = (points: readonly P[], center: P): number => points.slice(1).reduce((sum, p, i) => sum + wrap(angleOf(p, center) - angleOf(points[i]!, center)), 0);
const distance = ([x, y]: P, [a, b]: P): number => Math.hypot(x - a, y - b);
const meanOf = (points: readonly P[]): P => [points.reduce((s, p) => s + p[0], 0) / points.length, points.reduce((s, p) => s + p[1], 0) / points.length];
const COMPASS = { yukarı: 0.25, sola: 0.5, aşağı: 0.75, sağa: 0 } as const;

const fills = (shapes: readonly DrawnShape[], color: string) => shapes.filter((s) => s.kind === 'fill' && s.color === color);
const SUN = 'rgb(255 157 77 / 0.22)';
const PLANET = 'rgb(106 168 255 / 0.3)';
const RING = 'rgb(163 176 203 / 0.2)';
const ARM = 'rgb(95 211 141 / 0.75)';
const GHOST_ARROW = 'rgb(232 237 247 / 0.42)';
const GHOST = 'rgb(106 168 255 / 0.08)';
/** Çizilen çarklar, okuyarak: merkezleri, dişleri ve boyalı okları */
function gearsOf(l: Layout, shapes: readonly DrawnShape[]) {
  const center: P = [l.gear.cx, l.gear.cy];
  const [sun, planet, ring] = [fills(shapes, SUN)[0]!.points, fills(shapes, PLANET)[0]!.points, fills(shapes, RING)[0]!.points.slice(-360)];
  // Okun ilk köşesi ucudur; kuyruğu karşı yandaki iki köşenin ortasıdır.
  const arrow = fills(shapes, THEME.text).find((s) => s.points.length === 7)!.points;
  return { center, sun, planet, ring, middle: meanOf(planet), arrow, arrowTurn: angleOf(arrow[0]!, meanOf([arrow[3]!, arrow[4]!])) };
}
/** Bir dişin ortası, verilen yönden kaç diş ötede: 0 diş ortası, ±0,5 boşluk */
const phaseOf = (gear: readonly P[], center: P, direction: number): number => wrap((angleOf(meanOf([gear[1]!, gear[2]!]), center) - direction) * (gear.length / 4));
/** `color` renkli dönme yayı: noktaları ve ok başının ucu */
function arcOf(shapes: readonly DrawnShape[], color: string) {
  const arc = shapes.find((s) => s.kind === 'stroke' && s.color === color && s.lineWidth === 3 && s.dash.length === 0);
  const head = shapes.find((s) => s.kind === 'fill' && s.color === color && s.points.length === 3);
  return arc && head ? { points: [...arc.points, head.points[0]!] as P[], tip: head.points[0]! as P } : null;
}

describe('planet takımının çizimi', () => {
  it('dişler sayılarıyla çizilir ve her durumda birbirine geçer: güneş, planet ve çember doğru yöne, doğru kadar döner', () => {
    const failures: string[] = [];
    const l = layoutFor(332);
    for (const held of HELD) {
      for (const zs of SUNS) {
        for (const turns of [0, 0.13, 0.5, 1, 1.37, 2.9, 4]) {
          const { center, sun, planet, ring, middle } = gearsOf(l, draw(l, { held, zs, turns }).shapes);
          const where = `${held} ${zs} ${turns}`;
          if (sun.length / 4 !== zs || planet.length / 4 !== (90 - zs) / 2 || ring.length / 4 !== 90) failures.push(`${where}: diş sayısı`);
          // Değme yönünde bir çarkın dişi öbürünün boşluğuna gelir: iki kayma toplamda yarım diştir (iç dişlide farkı).
          const out = angleOf(middle, center);
          const outer = phaseOf(sun, center, out) + phaseOf(planet, middle, out + 0.5);
          const inner = phaseOf(ring, center, out) - phaseOf(planet, middle, out);
          for (const gap of [outer, inner]) if (Math.abs(Math.abs(wrap(gap)) - 0.5) > 1e-6) failures.push(`${where}: dişler çakışıyor (${gap.toFixed(3)})`);
          // Merkezler arası uzaklık, bölüm yarıçaplarının toplamıdır.
          if (Math.abs(distance(middle, center) - ((zs + 90) / 4) * l.gear.scale) > 1e-6) failures.push(`${where}: eksen aralığı`);
          const hand = handTurns({ held, zs, turns });
          if (Math.abs(wrap(out - 0.25 - hand.arm)) > 1e-9) failures.push(`${where}: kolun açısı`);
          const first = (gear: readonly P[]) => angleOf(meanOf([gear[1]!, gear[2]!]), center);
          if (Math.abs(wrap(first(sun) - 0.25 - hand.sun)) > 1e-9) failures.push(`${where}: güneşin açısı`);
          if (Math.abs(wrap(first(ring) - 0.25 - hand.ring - (((90 - zs) / 2) % 2) / 180)) > 1e-9) failures.push(`${where}: çemberin açısı`);
        }
      }
    }
    expect(failures.slice(0, 10)).toEqual([]);
  });

  it('gösteri sonu: ok üstte yukarı, izlerde solda aşağı, altta yukarı, sağda aşağı bakar', () => {
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      const { shapes } = draw(l);
      const { center, middle, arrowTurn } = gearsOf(l, shapes);
      expect(angleOf(middle, center)).toBeCloseTo(COMPASS['yukarı'], 9);
      expect(wrap(arrowTurn - COMPASS['yukarı'])).toBeCloseTo(0, 9);
      const discs = fills(shapes, GHOST).map((s) => meanOf(s.points.slice(1) as P[]));
      const arrows = fills(shapes, GHOST_ARROW).map((s) => angleOf(s.points[0]!, meanOf([s.points[3]!, s.points[4]!] as P[])));
      expect(discs).toHaveLength(3);
      // Yer: solda, altta, sağda; aynı sırada okun yönü.
      [COMPASS.sola, COMPASS['aşağı'], COMPASS['sağa']].forEach((place, i) => expect(wrap(angleOf(discs[i]!, center) - place), `yer ${i}`).toBeCloseTo(0, 6));
      [COMPASS['aşağı'], COMPASS['yukarı'], COMPASS['aşağı']].forEach((way, i) => expect(wrap(arrows[i]! - way), `yön ${i}`).toBeCloseTo(0, 6));
      // İzler birbirine değmez.
      expect(distance(discs[0]!, discs[1]!)).toBeGreaterThan(30 * l.gear.scale);
    }
    // Ana etki telefonda: 390 px'te ok 55, 320 px'te 45 px'ten uzundur.
    const lengthOf = (width: number) => {
      const { arrow } = gearsOf(layoutFor(width), draw(layoutFor(width)).shapes);
      return distance(arrow[0]!, meanOf([arrow[3]!, arrow[4]!]));
    };
    expect(lengthOf(332)).toBeGreaterThan(55);
    expect(lengthOf(262)).toBeGreaterThan(45);
  });

  it('ok ve izler her durumda planetin turu kadar dönmüştür; en çok bir dolanmanın izi kalır, kol tutuluyken iz yoktur', () => {
    const l = layoutFor(332);
    const failures: string[] = [];
    for (const held of HELD) {
      for (const zs of SUNS) {
        for (const turns of [0, 0.25, 0.4, 1, 1.1, 2.5, 4]) {
          const where = `${held} ${zs} ${turns}`;
          const { shapes } = draw(l, { held, zs, turns });
          const hand = handTurns({ held, zs, turns });
          const { center, arrowTurn } = gearsOf(l, shapes);
          if (Math.abs(wrap(arrowTurn - 0.25 - hand.planet)) > 1e-9) failures.push(`${where}: ok`);
          const discs = fills(shapes, GHOST);
          // Geçilen çeyreklerden son dörtlü; planetin şu an durduğu çeyrek sayılmaz.
          const passed = Array.from({ length: 40 }, (_, i) => i / 4).filter((t) => t < hand.arm - 1e-9 && t > hand.arm - 1 + 1e-9);
          if (discs.length !== passed.length) failures.push(`${where}: ${discs.length} iz, ${passed.length} çeyrek`);
          fills(shapes, GHOST_ARROW).forEach((s, i) => {
            const way = angleOf(s.points[0]!, meanOf([s.points[3]!, s.points[4]!] as P[]));
            const place = angleOf(meanOf(discs[i]!.points.slice(1) as P[]), center);
            if (Math.abs(wrap(place - 0.25 - passed[i]!)) > 1e-6) failures.push(`${where}: ${i}. izin yeri`);
            if (Math.abs(wrap(way - 0.25 - (passed[i]! / hand.arm) * hand.planet)) > 1e-6) failures.push(`${where}: ${i}. izin oku`);
          });
          if (held === 'arm' && discs.length > 0) failures.push(`${where}: kol dururken iz`);
        }
      }
    }
    expect(failures.slice(0, 10)).toEqual([]);
  });

  it('iki yay toplanır: yeşil yay kolun turudur, pembe yay kolun uzantısından oka gider ve işaretiyle döner', () => {
    const l = layoutFor(332);
    for (const [patch, armTurn, relative] of [
      [{ held: 'sun', zs: 30, turns: 0.6 }, 0.6, 0.6],
      [{ held: 'sun', zs: 18, turns: 0.9 }, 0.9, 0.45],
      [{ held: 'ring', zs: 30, turns: 1.2 }, 0.3, -0.9],
      [{ held: 'ring', zs: 18, turns: 2.1 }, 0.35, -0.875],
      [{ held: 'arm', zs: 30, turns: 0.7 }, 0, -0.7],
    ] as const) {
      const where = JSON.stringify(patch);
      const { shapes } = draw(l, patch);
      const { center, middle, arrowTurn } = gearsOf(l, shapes);
      const arm = angleOf(middle, center);
      const pink = arcOf(shapes, THEME.mark)!;
      expect(sweepOf(pink.points, middle), where).toBeCloseTo(relative, 6);
      expect(wrap(angleOf(pink.points[0]!, middle) - arm), where).toBeCloseTo(0, 6);
      expect(wrap(angleOf(pink.tip, middle) - arrowTurn), where).toBeCloseTo(0, 6);
      // Resimdeki toplam: kolun döndüğü + yayın döndüğü = okun döndüğü.
      expect(wrap(arm - 0.25 + sweepOf(pink.points, middle) - (arrowTurn - 0.25)), where).toBeCloseTo(0, 6);
      const green = arcOf(shapes, THEME.elevation);
      if (armTurn === 0) {
        expect(green, where).toBeNull();
        continue;
      }
      // Yay üstten başlar, saat yönünün tersine gider ve planetin kenarında biter.
      expect(angleOf(green!.points[0]!, center), where).toBeCloseTo(0.25, 6);
      const drawn = sweepOf(green!.points, center);
      expect(drawn, where).toBeGreaterThan(0);
      expect(drawn, where).toBeLessThan(armTurn);
      const edge = distance(green!.tip, middle) / l.gear.scale - (90 - patch.zs) / 4;
      expect(edge, where).toBeGreaterThan(1);
      expect(edge, where).toBeLessThan(2.5);
    }
    // Tam tur ve fazlası kapalı halkadır; yönü yine işaretiyledir.
    for (const [patch, side] of [[{}, 1], [{ held: 'ring', turns: 4 }, -1], [{ held: 'arm', turns: 3 }, -1]] as const) {
      const { shapes } = draw(l, patch);
      expect(sweepOf(arcOf(shapes, THEME.mark)!.points, gearsOf(l, shapes).middle), JSON.stringify(patch)).toBeCloseTo(side, 6);
    }
  });

  it('güneşin ve çemberin dönme okları işaretiyle bakar: kol tutuluyken ters yönlere; duran üyede ok yoktur', () => {
    for (const width of [262, 332, 842]) {
      const l = layoutFor(width);
      const sideOf = (patch: Partial<PlanetaryParams>, color: string) => {
        const arc = arcOf(draw(l, patch).shapes, color);
        return arc ? Math.sign(sweepOf(arc.points, [l.gear.cx, l.gear.cy])) : 0;
      };
      const sides = (patch: Partial<PlanetaryParams>) => [sideOf(patch, THEME.dynamic), sideOf(patch, THEME.muted), sideOf(patch, THEME.elevation)];
      // Güneş, çember, kol
      expect(sides({ held: 'ring', turns: 4 })).toEqual([1, 0, 1]);
      expect(sides({ held: 'arm', turns: 3 })).toEqual([1, -1, 0]);
      expect(sides({ held: 'sun', turns: 1 })).toEqual([0, 1, 1]);
      expect(sides({ held: 'sun', turns: 0 })).toEqual([0, 0, 0]);
    }
  });

  it('yalnızca tutulan üye taralıdır', () => {
    const l = layoutFor(332);
    const center: P = [l.gear.cx, l.gear.cy];
    const hatch = { ring: 'rgb(232 237 247 / 0.75)', sun: 'rgb(232 237 247 / 0.55)', arm: THEME.text } as const;
    for (const held of HELD) {
      const { shapes } = draw(l, { held });
      const strokes = (color: string) => shapes.filter((s) => s.kind === 'stroke' && s.color === color && s.points.length === 2);
      for (const id of HELD) expect(strokes(hatch[id]).length > 5, `${held} tutulu, ${id}`).toBe(id === held);
      const radii = strokes(hatch[held]).flatMap((s) => s.points.map((p) => distance(p, center) / l.gear.scale));
      // Çemberin taraması gövdesinde, güneşinki dişlerinin içinde, kolunki iki mil arasında kalır.
      const [low, high] = { ring: [46.2, 50.01], sun: [0, 13.8], arm: [0, 30.1] }[held] as [number, number];
      expect(Math.min(...radii), held).toBeGreaterThanOrEqual(low);
      expect(Math.max(...radii), held).toBeLessThanOrEqual(high);
    }
  });

  it('ölçek sabittir: çember hiçbir kontrolle değişmez, planetin boyu diş sayısıyla orantılıdır; çizim tuvalde kalır', () => {
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      const rim = (patch: Partial<PlanetaryParams>) => {
        const { left, right, top, bottom } = fills(draw(l, patch).shapes, RING)[0]!;
        return [left, right, top, bottom].map((value) => value.toFixed(6)).join(' ');
      };
      expect(new Set([{}, { zs: 18 }, { zs: 54, turns: 3 }, { held: 'arm' as const }].map(rim)).size, String(width)).toBe(1);
      for (const zs of [18, 30, 54]) {
        for (const held of HELD) {
          const { shapes } = draw(l, { zs, held, turns: 3.3 });
          const { planet, middle } = gearsOf(l, shapes);
          // Diş başları bölüm dairesinin bir modül dışındadır.
          expect(distance(meanOf([planet[1]!, planet[2]!]), middle) / l.gear.scale).toBeCloseTo((90 - zs) / 4 + 1, 1);
          const out = shapes.filter((s) => s.left < 0 || s.right > l.width || s.top < 0 || s.bottom > l.height);
          expect(out, `${width} ${zs} ${held}`).toEqual([]);
        }
      }
    }
    // 390 px'te planetin çapı 57-120 px arasındadır.
    const scale = layoutFor(332).gear.scale;
    expect(18 * scale).toBeGreaterThan(57);
    expect(36 * scale).toBeLessThan(120);
  });

  it('yazılar hiçbir durumda birbirine ve dişlilere binmez, tuvalden taşmaz', () => {
    const failures = new Set<string>();
    const measures = [['dejavu', dejavuMeasure], ['dar', narrowMeasure], ['geniş aralık', wideSpacingMeasure]] as const;
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      const rim = 50 * l.gear.scale;
      for (const held of HELD) {
        for (const zs of [18, 24, 30, 46, 54]) {
          for (const turns of [0, 0.4, 1, 3.7, 4]) {
            for (const locked of [false, true]) {
              const { params, q } = stateOf({ held, zs, turns });
              for (const [name, measure] of measures) {
                const boxes = sceneLabels(l, params, q, locked, measure).map((label) => [label.id, labelBox(label, measure)] as const);
                const where = `${width} ${name} ${held} ${zs} ${turns}${locked ? ' kilitli' : ''}`;
                boxes.forEach(([id, box], i) => {
                  if (box.left < 0 || box.right > l.width || box.top < 0 || box.bottom > l.height) failures.add(`${where}: ${id} taşıyor`);
                  for (const [other, b] of boxes.slice(i + 1)) if (overlaps(box, b, 1, 0)) failures.add(`${where}: ${id} ile ${other}`);
                  const [dx, dy] = [Math.max(box.left - l.gear.cx, 0, l.gear.cx - box.right), Math.max(box.top - l.gear.cy, 0, l.gear.cy - box.bottom)];
                  if (Math.hypot(dx, dy) < rim) failures.add(`${where}: ${id} çemberin üstünde`);
                });
              }
            }
          }
        }
      }
    }
    expect([...failures].slice(0, 12)).toEqual([]);
  });

  it('kilitliyken iz, yay, dönme oku ve sayı yoktur; yalnızca adlar ve tutulan üye yazar', () => {
    for (const width of [262, 332, 842]) {
      expect(draw(layoutFor(width), { turns: 0 }, true).texts.map(({ text }) => text)).toEqual(['güneş', 'tutulu', 'kol', 'çember', 'planet']);
      // Kilit yalnızca açılış durumunu değil, üyeleri dönmüş her durumu da gizler.
      for (const patch of [{ turns: 0 }, {}, { held: 'ring', turns: 4 }, { held: 'arm', turns: 3 }] as const) {
        const { shapes, texts } = draw(layoutFor(width), patch, true);
        const where = `${width} ${JSON.stringify(patch)}`;
        expect([...fills(shapes, GHOST), ...fills(shapes, GHOST_ARROW)], where).toEqual([]);
        for (const color of [THEME.mark, THEME.elevation, THEME.dynamic, THEME.muted]) expect(arcOf(shapes, color), `${where} ${color}`).toBeNull();
        expect(texts.map(({ text }) => text).join(' '), where).not.toMatch(/\d/);
      }
    }
  });

  it('tuvaldeki sayılar tablonunkilerdir ve çizimin rengiyle yazılır', () => {
    for (const width of [332, 842]) {
      const { texts, shapes } = draw(layoutFor(width));
      const colorOf = (text: string) => texts.find((item) => item.text === text)?.color;
      expect(texts.map(({ text }) => text)).toEqual([
        'güneş', ...(width < 520 ? ['0,00\u202ftur', 'tutulu'] : ['tutulu', '0,00\u202ftur']),
        'kol', ...(width < 520 ? ['1,00\u202ftur', 'giriş'] : ['giriş', '1,00\u202ftur']),
        'çember', ...(width < 520 ? ['1,33\u202ftur', 'çıkış'] : ['çıkış', '1,33\u202ftur']),
        'planet', '2,00\u202ftur', 'kolla 1,00', '+', 'kola göre 1,00', 'çevrim oranı i = 0,75',
      ]);
      expect(['güneş', 'kol', 'çember', 'planet'].map(colorOf)).toEqual([THEME.dynamic, THEME.elevation, THEME.muted, THEME.staticColor]);
      // Toplamın parçaları yayların, toplamın kendisi okun rengindedir.
      expect(['kolla 1,00', 'kola göre 1,00', '2,00\u202ftur'].map(colorOf)).toEqual([THEME.elevation, THEME.mark, THEME.text]);
      expect(arcOf(shapes, THEME.elevation)).not.toBeNull();
      expect(arcOf(shapes, THEME.mark)).not.toBeNull();
    }
    expect(LEGEND.map(({ swatch }) => swatch)).toEqual(['arrow', 'arm', 'relative', 'sun', 'planet', 'ring', 'held']);
  });
});

describe('planet takımının metinleri', () => {
  const plain = (text: string) => text.replace(/\s/g, ' ');
  const table = (patch: Partial<PlanetaryParams> = {}, locked = false) => {
    const { q } = stateOf(patch);
    return [...readoutRows(q, locked).map((row) => [row.label, ...row.cells]), ratioCell(q, locked)];
  };

  it('tablo her üyenin turunu kolla ve kola göre ikiye ayırır: gösteri sonu, yavaşlatan ve ters çeviren takım, kilit', () => {
    expect(READOUT_HEADS).toEqual(['Kolla', 'Kola göre', 'Dışarıdan']);
    expect(table()).toEqual([['Güneş', '1,00', '−1,00', '0,00'], ['Planet', '1,00', '1,00', '2,00'], ['Çember', '1,00', '0,33', '1,33'], ['Kol', '1,00', '0,00', '1,00'], '0,75']);
    expect(table({ held: 'ring', turns: 4 })).toEqual([['Güneş', '1,00', '3,00', '4,00'], ['Planet', '1,00', '−3,00', '−2,00'], ['Çember', '1,00', '−1,00', '0,00'], ['Kol', '1,00', '0,00', '1,00'], '4,00']);
    expect(table({ held: 'arm', turns: 3 })).toEqual([['Güneş', '0,00', '3,00', '3,00'], ['Planet', '0,00', '−3,00', '−3,00'], ['Çember', '0,00', '−1,00', '−1,00'], ['Kol', '0,00', '0,00', '0,00'], '−3,00']);
    expect(new Set(table({}, true).flat().slice(1))).toEqual(new Set(['Planet', 'Çember', 'Kol', '—']));
  });

  it('yazılan toplam her durumda tutar: kolla + kola göre = dışarıdan; toplam modelin yuvarlanmış turudur', () => {
    const number = (text: string) => Number(text.replace('−', '-').replace(',', '.'));
    const wrong: string[] = [];
    for (const held of HELD) {
      for (const zs of SUNS) {
        for (let i = 0; i <= 400; i += 7) {
          const patch = { held, zs, turns: i / 100 };
          const hand = handTurns(patch);
          for (const { id, cells } of readoutRows(stateOf(patch).q, false)) {
            const [carried, relative, total] = cells.map((cell) => Math.round(number(cell) * 100)) as [number, number, number];
            if (carried + relative !== total) wrong.push(`${JSON.stringify(patch)} ${id}: ${cells.join(' ')}`);
            if (Math.abs(total / 100 - hand[id]) > 0.005 + 1e-9) wrong.push(`${JSON.stringify(patch)} ${id}: ${total / 100} ile ${hand[id]}`);
          }
        }
      }
    }
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it('tablonun altındaki satır oranı ve işaretin anlamını söyler; kilitliyken oranı söylemez', () => {
    const say = (patch: Partial<PlanetaryParams>, locked = false) => plain(ratioLine(stateOf(patch).params, stateOf(patch).q, locked));
    const sign = 'Artı tur saat yönünün tersinedir.';
    expect(say({})).toBe(`${sign} i = kol ÷ çember: çıkış aynı yöne, girişten 1,33 kat hızlı döner.`);
    expect(say({ held: 'ring' })).toBe(`${sign} i = güneş ÷ kol: çıkış aynı yöne, girişten 4,00 kat yavaş döner.`);
    expect(say({ held: 'arm', zs: 54 })).toBe(`${sign} i = güneş ÷ çember: çıkış ters yöne, girişten 1,67 kat yavaş döner.`);
    expect(say({}, true)).toBe(sign);
  });

  it('tuvalin metni her üyenin yönünü, okun ve izlerin baktığı yeri söyler; uçlarda ve duran hâlde de doğrudur', () => {
    const say = (patch: Partial<PlanetaryParams>, locked = false) => plain(stageLabel(stateOf(patch).params, stateOf(patch).q, locked));
    const scene = (sun: number, planet: number) => `Önden görülen planet dişli takımı: ortada güneş (${sun} diş), dışta çember (90 diş), aralarında planet (${planet} diş). Kol planetin milini taşır.`;
    expect(say({})).toBe(
      `${scene(30, 30)} Güneş tutulu. Kol saat yönünün tersine 1,00 tur, çember saat yönünün tersine 1,33 tur, planet saat yönünün tersine 2,00 tur döndü. Planete boyalı ok yukarı bakıyor. Soluk izlerde ok solda aşağı, altta yukarı, sağda aşağı bakıyor.`,
    );
    expect(say({ turns: 0 })).toBe(`${scene(30, 30)} Güneş tutulu. Henüz hiçbir üye dönmedi. Planete boyalı ok yukarı bakıyor.`);
    expect(say({ held: 'arm', zs: 54, turns: 3.9 })).toBe(
      `${scene(54, 18)} Kol tutulu. Güneş saat yönünün tersine 3,90 tur, çember saat yönünde 2,34 tur, planet saat yönünde 11,70 tur döndü. Planete boyalı ok yaklaşık sola bakıyor. Kol durduğu için planet dolanmadı, izi yok.`,
    );
    // Çember tutulu, 18 diş, 4 tur: kol 2/3, planet −1 tur; izler üstte, solda ve altta.
    expect(say({ held: 'ring', zs: 18, turns: 4 })).toBe(
      `${scene(18, 36)} Çember tutulu. Güneş saat yönünün tersine 4,00 tur, kol saat yönünün tersine 0,67 tur, planet saat yönünde 1,00 tur döndü. Planete boyalı ok yukarı bakıyor. Soluk izlerde ok üstte yukarı, solda sağ alta, altta sola bakıyor.`,
    );
    expect(say({ turns: 0 }, true)).toBe(`${scene(30, 30)} Güneş tutulu. İzler ve turlar tahminden sonra çizilir.`);
    expect(say({}, true)).not.toMatch(/tur (?:döndü|at)|iki|2,00/);
  });

  it('özet her kontrolle değişir; kilitliyken planetin turunu ve oranı söylemez', () => {
    const say = (patch: Partial<PlanetaryParams> = {}, locked = false) => plain(summaryText(stateOf(patch).params, stateOf(patch).q, locked));
    expect(say()).toBe(
      'Güneş tutulu; güneş 30, planet 30, çember 90 diş. Giriş kol, saat yönünün tersine 1,00 tur; çıkış çember, saat yönünün tersine 1,33 tur. Planet saat yönünün tersine 2,00 tur: kolla 1,00, kola göre 1,00. Çevrim oranı 0,75.',
    );
    expect(say({ held: 'arm', turns: 3 })).toContain('çıkış çember, saat yönünde 1,00 tur. Planet saat yönünde 3,00 tur: kolla 0,00, kola göre −3,00. Çevrim oranı −3,00.');
    expect(new Set([{}, { turns: 1.01 }, { zs: 32 }, { held: 'ring' as const }, { held: 'arm' as const }].map((patch) => say(patch))).size).toBe(5);
    expect(say({ turns: 0 }, true)).toBe('Güneş tutulu; güneş 30, planet 30, çember 90 diş. Giriş kol, 0,00 tur.');
  });
});
