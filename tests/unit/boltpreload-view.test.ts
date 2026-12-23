import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { computeLayout, type Layout } from '@/components/sims/boltpreload/geometry';
import { placeLabels } from '@/components/sims/boltpreload/labels';
import { LIGHT, PLATE, STEEL, drawScene } from '@/components/sims/boltpreload/renderer';
import { EXAGGERATED, LEGEND, readoutRows, sceneTexts, stageLabel, summaryText, warning } from '@/components/sims/boltpreload/text';
import { overlaps, withAlpha, type Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { STAGES } from '@/components/sims/views';
import { BOLT_RANGES, boltpreloadSim, type BoltParams } from '@/lib/sim/boltpreload.sim';
import { recordingCanvas, type DrawnShape } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

/**
 * Cıvatalı bağlantının çizimi, kaydeden tuvalden okunur: yerler ve yönler çizilen şekillerdendir, ölçek kuvvet yolunun
 * (60 kN) çizilen uçlarından çıkar. Beklenen kuvvetler burada elle yazılmış iki satırdan gelir (`forces`).
 */
const layoutFor = (width: number): Layout => computeLayout(width, Math.floor(stageBoxHeight(STAGES.boltpreload!, width)));
/** 320, 390 ve 480 px'lik telefon, dar sahne eşiğinin iki yanı, 1024 ve 1280 px'lik pencere */
const WIDTHS = [260, 330, 420, 519, 520, 600, 840];
const THEME: Theme = {
  text: '#e8edf7', muted: '#a3b0cb', border: '#2a3757', surface: '#121a2e', staticColor: '#6aa8ff', staticDeep: '#1d4ed8',
  staticPale: '#cfe1ff', dynamic: '#ff9d4d', elevation: '#5fd38d', loss: '#8e9bb5', mark: '#f472b6', warn: '#fbbf24', bad: '#ff7b7b',
};
const at = (load: number, preload: number, ratio: number): BoltParams => ({ load, preload, ratio });
const solve = (p: BoltParams) => boltpreloadSim.solve({ ...p });
const forces = ({ load, preload, ratio }: BoltParams) => {
  const open = load * ratio > preload * (1 + ratio);
  return { open, bolt: open ? load : preload + load / (1 + ratio), clamp: open ? 0 : preload - (load * ratio) / (1 + ratio) };
};
const steps = (max: number, by: number, min = 0) => [...new Set([...Array.from({ length: Math.floor((max - min) / by) + 1 }, (_, i) => min + i * by), max])];
/** Seyrek ızgara, uçlarıyla: çizim ve yerleşim taramaları için */
const STATES = [1, 2, 4, 9].flatMap((ratio) => steps(40, 3).flatMap((preload) => steps(40, 3).map((load) => at(load, preload, ratio))));

/** `#rrggbb` iki rengin arası, elle */
const between = (from: string, to: string, t: number) => {
  const part = (hex: string, i: number) => Number.parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16);
  return `rgb(${[0, 1, 2].map((i) => Math.round(part(from, i) + (part(to, i) - part(from, i)) * Math.min(1, t))).join(' ')})`;
};

function draw(l: Layout, p: BoltParams, locked = false) {
  const { ctx, recording } = recordingCanvas();
  const q = solve(p);
  const labels = drawScene(ctx, l, { params: p, q, texts: sceneTexts(q, locked), locked }, THEME);
  const { shapes } = recording;
  const rects = shapes.filter((s) => s.kind === 'fillRect');
  const [first, second] = rects.filter((s) => s.color === withAlpha(THEME.muted, 0.16)) as [DrawnShape, DrawnShape];
  const perKn = (first.right - first.left) / 60;
  const inRow = (row: DrawnShape, color: string) => rects.filter((s) => s.color === color && s.top === row.top && s.bottom === row.bottom);
  const [upper, lower] = rects.filter((s) => s.color === PLATE) as [DrawnShape, DrawnShape];
  /** Üç köşeli pembe uçlar: tek başına duran köşe okun ucudur */
  const heads = shapes.filter((s) => s.kind === 'fill' && s.color === THEME.mark && s.points.length === 3).map(({ points }) => {
    const [a, b, c] = points as [[number, number], [number, number], [number, number]];
    const [tip, base] = a[1] === b[1] ? [c, a] : a[1] === c[1] ? [b, a] : [a, b];
    return { x: tip[0], tip: tip[1], base: base[1] };
  });
  return {
    recording, labels, perKn, first, second, upper, lower, heads,
    zero: first.left,
    kn: (x: number) => (x - first.left) / perKn,
    bolt: inRow(first, THEME.dynamic),
    clamp: inRow(second, THEME.staticColor),
    load: inRow(second, THEME.mark),
    stems: rects.filter((s) => s.color === THEME.mark && s.top !== second.top),
    /** Yastığın iki yanı: çok köşeli dolgular */
    cushion: shapes.filter((s) => s.kind === 'fill' && s.points.length > 10),
    before: shapes.filter((s) => s.kind === 'stroke' && s.dash.join() === '4,4'),
    line: shapes.filter((s) => s.kind === 'stroke' && s.dash.join() === '5,3'),
    light: rects.filter((s) => s.color === LIGHT),
    /** Baş, gövde ve somun aynı renktedir */
    metal: shapes.filter((s) => s.kind === 'fill' && s.points.length === 2),
  };
}

describe('cıvatalı bağlantının kesiti', () => {
  it('yastığın rengi ve şişkinliği basmayla orantılıdır, basma bitince yastık kalmaz; kesikli kenar dış yükten önceki yastıktır', () => {
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      const bulge = (shapes: DrawnShape[]) => shapes.map((s) => (s.left < l.cx ? l.cx - s.left : s.right - l.cx));
      const flat = bulge(draw(l, at(0, 1, 4)).cushion)[0]! - (bulge(draw(l, at(0, 40, 4)).cushion)[0]! - bulge(draw(l, at(0, 1, 4)).cushion)[0]!) / 39;
      const perKn = bulge(draw(l, at(0, 1, 4)).cushion)[0]! - flat;
      expect(perKn, `${width}`).toBeGreaterThan(1);
      for (const p of [at(0, 20, 4), at(10, 20, 4), at(20, 20, 4), at(24, 20, 4), at(40, 40, 1), at(40, 40, 9)]) {
        const { cushion, before, upper, lower } = draw(l, p);
        const { clamp } = forces(p);
        expect(cushion).toHaveLength(2);
        for (const width of bulge(cushion)) expect(width).toBeCloseTo(flat + clamp * perKn, 6);
        for (const side of cushion) {
          expect(side.color).toBe(between(PLATE, THEME.staticColor, clamp / 40));
          // Yastık başın altından somuna dek iner ve parçaların içinde kalır.
          expect([side.top, side.bottom]).toEqual([upper.top, lower.bottom]);
          expect(side.left).toBeGreaterThanOrEqual(upper.left - 1e-9);
        }
        expect(before).toHaveLength(p.load > 0 ? 2 : 0);
        for (const width of bulge(before)) expect(width).toBeCloseTo(flat + p.preload * perKn, 6);
      }
      for (const p of [at(25, 20, 4), at(26, 20, 4), at(40, 0, 4), at(0, 0, 4)]) expect(draw(l, p).cushion, JSON.stringify(p)).toEqual([]);
    }
  });

  it('gösteride telefonda yastık 8 kN kadar solar, cıvatanın rengi neredeyse aynı kalır; sınırı aşan cıvata kırmızıdır', () => {
    const l = layoutFor(330);
    const color = (p: BoltParams) => new Set(draw(l, p).metal.map((s) => s.color));
    expect(color(at(0, 20, 4))).toEqual(new Set([between(STEEL, THEME.dynamic, 20 / 40)]));
    expect(color(at(10, 20, 4))).toEqual(new Set([between(STEEL, THEME.dynamic, 22 / 40)]));
    expect(color(at(0, 0, 4))).toEqual(new Set([between(STEEL, STEEL, 0)]));
    expect(color(at(40, 28, 1))).toEqual(new Set([between(STEEL, THEME.dynamic, 1)]));
    expect(color(at(40, 29, 1))).toEqual(new Set([THEME.bad]));
  });

  it('ışık yalnızca parçalar ayrılınca sızar: iki parçanın arasını doldurur, boşluk dış yükle büyür', () => {
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      for (const p of STATES) {
        const { light, upper, lower } = draw(l, p);
        const { open } = forces(p);
        if (light.length !== (open ? 1 : 0)) throw new Error(`${width} ${JSON.stringify(p)}: ışık ${light.length}`);
        if (!open) {
          if (lower.top !== upper.bottom) throw new Error(`${width} ${JSON.stringify(p)}: bitişik parçaların arası açık`);
          continue;
        }
        if (light[0]!.top !== upper.bottom || light[0]!.bottom !== lower.top) throw new Error(`${width} ${JSON.stringify(p)}: ışık boşluğu doldurmuyor`);
      }
      const gap = (load: number) => draw(l, at(load, 5, 4)).light.map((s) => s.bottom - s.top)[0] ?? 0;
      // Ayrılma 6,25 kN'da: boşluk ondan sonraki her kN'da aynı miktarda açılır, eşiğin hemen ötesinde de 3 px'tir.
      expect([gap(6), gap(7)]).toEqual([0, 3]);
      expect(gap(40) - gap(30)).toBeCloseTo(gap(30) - gap(20), 9);
      expect(gap(40)).toBeCloseTo(((40 - 6.25) / (30 - 6.25)) * gap(30), 9);
      expect(gap(40)).toBeGreaterThan(19);
    }
  });

  it('yumuşak parçalar daha çok ezilir: aynı ön yükte oran 1 iken kalınlık kaybı oran 4’tekinin dört katıdır', () => {
    for (const width of [330, 840]) {
      const l = layoutFor(width);
      const thick = (p: BoltParams) => draw(l, p).upper.bottom - draw(l, p).upper.top;
      const free = thick(at(0, 0, 4));
      expect((free - thick(at(0, 40, 1))) / (free - thick(at(0, 40, 4)))).toBeCloseTo(4, 6);
      expect(thick(at(20, 20, 4))).toBeGreaterThan(thick(at(0, 20, 4)));
      expect(thick(at(30, 20, 4))).toBeCloseTo(free, 9);
    }
  });

  it('dış yük okları parçaları ayırır: üsttekiler yukarı, alttakiler aşağı bakar, kuyrukları parçaların dış yüzeyindedir; boyları P ile orantılıdır', () => {
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      const reach: number[] = [];
      for (const p of [at(10, 20, 4), at(20, 40, 4), at(40, 0, 4), at(40, 40, 1)]) {
        const { heads, stems, upper, lower } = draw(l, p);
        const up = heads.filter((head) => head.tip < upper.top);
        const down = heads.filter((head) => head.tip > lower.bottom);
        expect([up.length, down.length], `${width}`).toEqual([2, 2]);
        for (const head of up) expect(head.tip).toBeLessThan(head.base);
        for (const head of down) expect(head.tip).toBeGreaterThan(head.base);
        expect(stems.filter((s) => s.bottom === upper.top && s.top < upper.top)).toHaveLength(2);
        expect(stems.filter((s) => s.top === lower.bottom && s.bottom > lower.bottom)).toHaveLength(2);
        const lengths = [...up.map((head) => upper.top - head.tip), ...down.map((head) => head.tip - lower.bottom)];
        for (const length of lengths) expect(length).toBeCloseTo(lengths[0]!, 9);
        reach.push(lengths[0]! / p.load);
        // Oklar eksenin iki yanında, başın hemen dışındadır ve tuvalden taşmaz.
        expect(up.map((head) => head.x - l.cx).sort((a, b) => a - b)[0]).toBeCloseTo(-(up.map((head) => head.x - l.cx).sort((a, b) => b - a)[0]!), 9);
        expect(Math.min(...up.map((head) => head.tip))).toBeGreaterThan(3);
      }
      for (const scale of reach) expect(scale).toBeCloseTo(reach[0]!, 9);
      expect(reach[0]! * 10, `${width}: 10 kN’luk ok`).toBeGreaterThan(13);
      expect(draw(l, at(0, 20, 4)).heads).toEqual([]);
    }
  });
});

describe('kuvvet çubukları', () => {
  it('üstteki çubuk çekme, alttaki basma ve ardından dış yüktür; ikisi aynı yerde biter ve ölçek sabittir', () => {
    const wrong: string[] = [];
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      for (const p of STATES) {
        const { bolt, clamp, load, kn, zero, second, first } = draw(l, p);
        const want = forces(p);
        const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;
        const ok =
          first.left === second.left && first.right === second.right &&
          near(bolt[0]!.left, zero) && near(kn(bolt[0]!.right), want.bolt) &&
          near(clamp[0]!.left, zero) && near(kn(clamp[0]!.right), want.clamp) &&
          near(kn(load[0]!.left), want.clamp) && near(kn(load[0]!.right), want.bolt) && near(load[0]!.right, bolt[0]!.right) &&
          near(kn(load[0]!.right) - kn(load[0]!.left), p.load);
        if (!ok) wrong.push(`${width} ${JSON.stringify(p)}`);
      }
    }
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it('kesikli ön yük çizgisi dış yükü ikiye böler: solunda basmadan eksilen, sağında cıvataya eklenen; telefonda kalın dilim 40 px’i aşar', () => {
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      for (const [p, relief, added] of [[at(10, 20, 4), 8, 2], [at(10, 20, 1), 5, 5], [at(24, 20, 4), 19.2, 4.8], [at(30, 20, 4), 20, 10]] as Array<[BoltParams, number, number]>) {
        const { line, load, kn, first, second, perKn } = draw(l, p);
        expect(line).toHaveLength(1);
        expect(kn(line[0]!.left)).toBeCloseTo(p.preload, 9);
        // Çizgi iki çubuğu da boydan boya keser.
        expect([line[0]!.top < first.top, line[0]!.bottom > second.bottom]).toEqual([true, true]);
        expect([(line[0]!.left - load[0]!.left) / perKn, (load[0]!.right - line[0]!.left) / perKn]).toEqual([expect.closeTo(relief, 6), expect.closeTo(added, 6)]);
      }
    }
    const { load, clamp, perKn } = draw(layoutFor(330), at(10, 20, 4));
    expect(8 * perKn).toBeGreaterThan(40);
    expect(load[0]!.right - load[0]!.left).toBeGreaterThan(50);
    expect(clamp[0]!.right - clamp[0]!.left).toBeCloseTo(12 * perKn, 6);
    expect(10 * draw(layoutFor(260), at(10, 20, 4)).perKn).toBeGreaterThan(39);
  });

  it('eksen 0-60 kN: çizikler 10 kN aralıklı; kırmızı çizgi 48,9 kN’da, yalnızca cıvatanın çubuğunda', () => {
    for (const width of WIDTHS) {
      const { recording, kn, first, second } = draw(layoutFor(width), at(10, 20, 4));
      const strokes = recording.shapes.filter((s) => s.kind === 'stroke');
      const ticks = strokes.filter((s) => s.color === THEME.muted && s.top > second.bottom && s.left === s.right);
      expect(ticks.map((s) => Math.round(kn(s.left) * 1e6) / 1e6)).toEqual([0, 10, 20, 30, 40, 50, 60]);
      const limit = strokes.filter((s) => s.color === THEME.bad);
      expect(limit).toHaveLength(1);
      expect(kn(limit[0]!.left)).toBeCloseTo(48.894, 6);
      expect([limit[0]!.top < first.top, limit[0]!.bottom <= first.bottom]).toEqual([true, true]);
    }
  });

  it('yazılar bütün ızgarada birbirine, çubuklara, oklara ve kesite binmez, tuvalden taşmaz; değer çubuğunun ucundadır', () => {
    const failures = new Set<string>();
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      expect(l.font).toBeGreaterThanOrEqual(12);
      for (const p of STATES) {
        for (const locked of [false, true]) {
          const q = solve(p);
          const scene = draw(l, p, locked);
          const filled = scene.recording.shapes.filter((s) => s.kind !== 'stroke');
          for (const [name, measure] of [['dejavu', dejavuMeasure], ['dar', narrowMeasure], ['geniş aralık', wideSpacingMeasure]] as const) {
            const labels = placeLabels(l, p, q, sceneTexts(q, locked), measure);
            const where = `${width} ${name} ${JSON.stringify(p)}${locked ? ' kilitli' : ''}`;
            labels.forEach(({ id, box }, i) => {
              if (box.left < 0 || box.right > l.width || box.top < 0 || box.bottom > l.height) failures.add(`${where}: ${id} taşıyor`);
              for (const other of labels.slice(i + 1)) if (overlaps(box, other.box, 0)) failures.add(`${where}: ${id} ile ${other.id}`);
              if (filled.some((s) => overlaps(box, s, 0))) failures.add(`${where}: ${id} şeklin üstünde`);
            });
            if (locked) continue;
            // Yer varken değer kendi çubuğunun ucuna yaslıdır; "ön yük" hep çekmenin solunda, dış yük basmanın sağındadır.
            const box = (id: string) => labels.find((label) => label.id === id)?.box;
            const { bolt, clamp } = forces(p);
            const [pull, press, line, load] = [box('bolt')!, box('clamp')!, box('preload')!, box('load')];
            const [boltEnd, clampEnd] = [scene.zero + bolt * scene.perKn, scene.zero + clamp * scene.perKn];
            if (boltEnd > line.right && boltEnd + pull.right - pull.left <= scene.first.right && Math.abs(pull.left - boltEnd) > 1e-6) {
              if (pull.left > line.right + 8.001) failures.add(`${where}: çekmenin yazısı çubuğun ucundan kopuk`);
            }
            if (clampEnd - (press.right - press.left) >= scene.zero && Math.abs(press.right - clampEnd) > 1e-6) failures.add(`${where}: basmanın yazısı çubuğun ucundan kopuk`);
            if (line.right > pull.left || (load && load.left < press.right)) failures.add(`${where}: yazıların sırası bozuk`);
            // İki ok birlikte P'dir: yazı ikisinin tam arasında, başın üstünde durur.
            const arrow = box('arrow');
            if (Boolean(arrow) !== p.load > 0) failures.add(`${where}: okların yazısı ${arrow ? 'fazla' : 'eksik'}`);
            if (arrow) {
              const xs = scene.heads.map((head) => head.x);
              if (Math.abs((arrow.left + arrow.right) / 2 - (Math.min(...xs) + Math.max(...xs)) / 2) > 1e-6 || arrow.bottom > scene.upper.top) failures.add(`${where}: P'nin yazısı okların arasında değil`);
            }
          }
        }
      }
    }
    expect([...failures].slice(0, 12)).toEqual([]);
  });

  it('kilitliyken çubuk, ok ve değer çizilmez; yalnızca ön yük çizgisi ve ekseni durur', () => {
    for (const p of [at(0, 20, 4), at(10, 20, 4)]) {
      const { bolt, clamp, load, line, recording } = draw(layoutFor(330), p, true);
      expect([bolt, clamp, load]).toEqual([[], [], []]);
      expect(line).toHaveLength(1);
      expect(recording.texts.map(({ text }) => text.replace(/\s/g, ' '))).toEqual(['ön yük', 'kuvvet; iki çizik arası 10 kN']);
    }
  });
});

describe('bağlantının metinleri', () => {
  const squash = (text: string) => text.replace(/\s/g, ' ');
  const rows = (p: BoltParams, locked = false) => readoutRows(solve(p), locked).map(({ label, symbol, value }) => [`${label}${symbol && ` ${symbol}`}`, squash(value)]);

  it('tablo: değerler elle hesaplananlardır, tuvaldeki yazılar tablonunkiyle aynıdır; kilitliyken değer yazmaz', () => {
    expect(rows(at(10, 20, 4))).toEqual([
      ['Parçalar', 'sıkılı'],
      ['Cıvatadaki çekme F_c', '22,0 kN'],
      ['Parçalardaki basma F_p', '12,0 kN'],
      ['Cıvataya eklenen çekme', '2,0 kN'],
      ['Basmadaki azalma', '8,0 kN'],
      ['Cıvatanın yük payı Φ', '0,20'],
      ['Parçaları ayıran dış yük', '25,0 kN'],
    ]);
    // Yük payı ayrılmadan öncesinindir: ayrılınca eklenen çekme (5 kN) Φ·P (2 kN) değildir, satır değer yazmaz.
    expect(rows(at(10, 5, 4)).map(([, value]) => value)).toEqual(['ayrıldı', '10,0 kN', '0,0 kN', '5,0 kN', '5,0 kN', '—', '6,3 kN']);
    const share: Record<number, string> = { 1: '0,50', 2: '0,33', 4: '0,20', 9: '0,10' };
    expect(STATES.filter((p) => rows(p)[5]![1] !== (forces(p).open ? '—' : share[p.ratio]))).toEqual([]);
    expect([at(25, 20, 4), at(0, 0, 4), at(0, 20, 4), at(1, 0, 4)].map((p) => rows(p)[0]![1])).toEqual(['ayrılmak üzere', 'sıkılmamış', 'sıkılı', 'ayrıldı']);
    expect(new Set(rows(at(10, 20, 4), true).map(([, value]) => value))).toEqual(new Set(['—']));
    const drawn = draw(layoutFor(840), at(10, 20, 4)).recording.texts.map(({ text, color }) => [squash(text), color]);
    expect(drawn).toEqual([
      ['ön yük', THEME.text], ['cıvatada 22,0 kN', THEME.dynamic], ['parçalarda 12,0 kN', THEME.staticColor], ['P 10 kN', THEME.mark],
      ['kuvvet; iki çizik arası 10 kN', THEME.muted], ['P 10 kN', THEME.mark],
    ]);
  });

  it('ekran okuyucu metni aralığın uçlarında ve her durumda doğrudur; özet her kontrolle değişir', () => {
    const label = (p: BoltParams, locked = false) => squash(stageLabel(p, solve(p), locked));
    const HEAD = 'İki parçayı sıkan bir cıvatanın kesiti ve altında kuvvet çubukları.';
    expect(label(at(10, 20, 4))).toBe(
      `${HEAD} Ön yük 20 kN, dış yük 10 kN, parçalar cıvatadan 4 kat rijit. Cıvatadaki çekme 22,0 kN, parçalardaki basma 12,0 kN. Dış yük çekmeye 2,0 kN ekledi, basmayı 8,0 kN azalttı. Değerler tabloda.`,
    );
    expect(label(at(0, 20, 1))).toBe(
      `${HEAD} Ön yük 20 kN, dış yük 0 kN, parçalar ile cıvata eşit rijitlikte. Cıvatadaki çekme 20,0 kN, parçalardaki basma 20,0 kN: dış yük yokken ikisi de ön yük kadar. Değerler tabloda.`,
    );
    expect(label(at(25, 20, 4))).toContain('Parçalar ayrılmak üzere: basma sıfırlandı, cıvatadaki çekme 25,0 kN. Değerler tabloda.');
    expect(label(at(40, 0, 9))).toContain('Parçalar ayrıldı: basma yok, dış yükün tamamı cıvatada, çekme 40,0 kN. Parçaların arasından ışık sızıyor. Değerler tabloda.');
    expect(label(at(0, 0, 4))).toContain('Cıvata sıkılmamış: çekme de basma da yok. Değerler tabloda.');
    expect(label(at(40, 40, 1))).toContain('Dış yük çekmeye 20,0 kN ekledi, basmayı 20,0 kN azalttı. Cıvata kalıcı uzama sınırını aştı. Değerler tabloda.');
    expect(label(at(0, 20, 4), true)).toBe(`${HEAD} Ön yük 20 kN, dış yük 0 kN, parçalar cıvatadan 4 kat rijit. Kuvvetler tahminden sonra çizilir.`);
    const summary = (p: BoltParams, locked = false) => squash(summaryText(p, solve(p), locked));
    expect(summary(at(10, 20, 4))).toBe('Ön yük 20 kN, dış yük 10 kN, parçalar cıvatadan 4 kat rijit. Cıvatadaki çekme 22,0 kN, parçalardaki basma 12,0 kN. Dış yük çekmeye 2,0 kN ekledi, basmayı 8,0 kN azalttı.');
    expect(new Set([at(10, 20, 4), at(11, 20, 4), at(10, 21, 4), at(10, 20, 5)].map((p) => summary(p))).size).toBe(4);
    expect(summary(at(0, 20, 4), true)).not.toMatch(/çekme|basma/);
  });

  it('uyarı: ayrılınca ve kalıcı uzama sınırı aşılınca, ikisi aynı anda değil; kilitliyken yok', () => {
    const text = (p: BoltParams, locked = false) => {
      const found = warning(solve(p), locked);
      return found && [found.tone, squash(found.text)];
    };
    expect(text(at(10, 5, 4))).toEqual(['warn', 'Parçalar ayrıldı: arada boşluk var, dış yükün tamamını cıvata taşıyor.']);
    expect(text(at(40, 40, 1))).toEqual(['bad', 'Cıvatadaki çekme kalıcı uzama sınırını (48,9 kN) aştı: cıvata uzamış kalır, ön yükün bir bölümü kaybolur. Buradaki sayılar elastik hesabındır.']);
    expect([text(at(10, 20, 4)), text(at(25, 20, 4)), text(at(40, 28, 1)), text(at(10, 5, 4), true), text(at(40, 40, 1), true)]).toEqual([null, null, null, null, null]);
    const both = BOLT_RANGES.load.max > 48.9 || STATES.some((p) => forces(p).open && forces(p).bolt > 48.894);
    expect(both).toBe(false);
  });

  it('lejant: renkler tuvaldekilerdir, her satır tuvaldeki bir öğeyi adıyla anlatır', () => {
    const style = readFileSync('src/components/sims/boltpreload/BoltpreloadView.svelte', 'utf8').split('<style>')[1]!;
    const swatch = (name: string) => new RegExp(`\\.swatch--${name} \\{\\s*background: ([^;]+);`).exec(style)?.[1];
    expect(LEGEND.map(({ swatch: name, text }) => [swatch(name), squash(text)])).toEqual([
      ['var(--c-dynamic)', 'Cıvatadaki çekme F_c'],
      ['var(--c-static)', 'Parçalardaki basma F_p: yastık (kesikli: dış yükten önce)'],
      ['var(--c-mark)', 'Dış yük P: ön yükün solu basmayı azaltır, sağı cıvataya eklenir'],
      ['var(--bad)', 'Kalıcı uzama sınırı: 48,9 kN (M12, 8.8 kalite)'],
      [LIGHT, 'Işık: parçalar ayrıldı'],
    ]);
    expect(EXAGGERATED).toBe('Esneme abartılı çizilir');
  });
});
