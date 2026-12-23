import { describe, expect, it } from 'vitest';
import { computeLayout, type Layout } from '@/components/sims/cam/geometry';
import { WAITING, labelBox, sceneLabels } from '@/components/sims/cam/labels';
import { LEGEND, drawScene } from '@/components/sims/cam/renderer';
import { stage } from '@/components/sims/cam/stage';
import { jumpText, readoutRows, stageLabel, summaryText } from '@/components/sims/cam/text';
import type { Box, Measure, Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { LAWS, type Law } from '@/lib/physics/cam';
import { camSim, parseCamParams, type CamParams } from '@/lib/sim/cam.sim';
import { recordingCanvas, type DrawnShape } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

/** 320, 390 ve 480 px'lik telefon, dar sahne eşiğinin iki yanı, 1024 px'lik pencere, 1280 x 800 ve geniş ekran */
const SIZES: Array<[width: number, height?: number]> = [[262], [332], [420], [519], [520], [584, 380], [842, 422], [842]];
const layoutAt = (width: number, height = Math.floor(stageBoxHeight(stage, width))): Layout => computeLayout(width, height);
const THEME: Theme = {
  text: '#e8edf7', muted: '#a3b0cb', border: '#2a3757', surface: '#121a2e', staticColor: '#6aa8ff', staticDeep: '#1d4ed8',
  staticPale: '#cfe1ff', dynamic: '#ff9d4d', elevation: '#5fd38d', loss: '#8e9bb5', mark: '#f472b6', warn: '#fbbf24', bad: '#ff7b7b',
};
const BODY = 'rgb(163 176 203 / 0.14)';
const PANEL = 'rgb(163 176 203 / 0.08)';
const GAP = 'rgb(255 123 123 / 0.25)';
const CURSOR = 'rgb(232 237 247 / 0.55)';
const GUIDE_LINE = 'rgb(255 123 123 / 0.7)';

const END: CamParams = { law: 'constant', speed: 300, theta: 150 };
const at = (patch: Partial<CamParams> = {}): CamParams => parseCamParams({ ...END, ...patch });
const solve = (p: CamParams) => camSim.solve({ ...p });
const plain = (text: string) => text.replace(/\s/g, ' ');
function draw(l: Layout, p: CamParams, locked = false) {
  const { ctx, recording } = recordingCanvas();
  drawScene(ctx, l, p, solve(p), locked, THEME);
  return recording;
}

/** Fiziğin bağımsız karşılığı: çıkış çeyrek tur, 20 mm; iniş aynası. Yol mm, hız m/s, ivme m/s². */
function byHand(law: Law, speed: number, angle: number): { s: number; v: number; a: number } {
  const quarter = 60 / speed / 4;
  const [mean, rate] = [0.02 / quarter, 0.02 / quarter ** 2];
  const rise = (x: number) =>
    law === 'constant'
      ? { s: 20 * x, v: mean, a: 0 }
      : law === 'harmonic'
        ? { s: 10 * (1 - Math.cos(Math.PI * x)), v: 1.5707963 * mean * Math.sin(Math.PI * x), a: 4.934802 * rate * Math.cos(Math.PI * x) }
        : { s: 20 * (x - Math.sin(2 * Math.PI * x) / 6.2831853), v: mean * (1 - Math.cos(2 * Math.PI * x)), a: 6.2831853 * rate * Math.sin(2 * Math.PI * x) };
  if (angle > 30 && angle < 120) return rise((angle - 30) / 90);
  if (angle > 180 && angle < 270) {
    const { s, v, a } = rise((270 - angle) / 90);
    return { s, v: -v, a };
  }
  return { s: angle >= 120 && angle <= 180 ? 20 : 0, v: 0, a: 0 };
}
const CORNERS = [30, 120, 180, 270] as const;
const nearCorner = (angle: number) => CORNERS.some((corner) => Math.abs(corner - angle) < 0.01);

type P = readonly [number, number];
const middle = (s: Box): P => [(s.left + s.right) / 2, (s.top + s.bottom) / 2];
const distance = ([x, y]: P, [a, b]: P) => Math.hypot(x - a, y - b);
const fills = (shapes: readonly DrawnShape[], color: string, corners?: number) => shapes.filter((s) => s.kind === 'fill' && s.color === color && (corners === undefined || s.points.length === corners));
const strokes = (shapes: readonly DrawnShape[], color: string) => shapes.filter((s) => s.kind === 'stroke' && s.color === color);

/** Çizilen kam, okuyarak: merkezi ve ölçeği temel dairenin (40 mm) çiziminden, çevresi mavi kapalı eğriden */
function camOf(shapes: readonly DrawnShape[]) {
  const base = fills(shapes, BODY)[0]!;
  const center = middle(base);
  const mm = (base.right - base.left) / 80;
  /** Merkeze göre yarıçap [mm] ve yön [°], saat yönünün tersine */
  const polar = ([x, y]: P) => ({ r: distance([x, y], center) / mm, way: ((Math.atan2(center[1] - y, x - center[0]) * 180) / Math.PI + 360) % 360 });
  return { center, mm, polar, outline: strokes(shapes, THEME.staticColor)[0]!.points };
}
/** İki yön arasındaki fark [°], -180 ile 180 arasında */
const turn = (degrees: number) => ((((degrees + 180) % 360) + 360) % 360) - 180;
/** Çizilen izleyici: beyaz çokgenin en alt köşesi ucudur. */
const tipOf = (shapes: readonly DrawnShape[]): P => fills(shapes, THEME.text, 5)[0]!.points.reduce((a, b) => (b[1] > a[1] ? b : a));

/** Üç şerit, okuyarak: açı kutunun eninden, değer şeridin yanında yazan sayıların yerinden */
function stripsOf(recording: ReturnType<typeof draw>) {
  const boxes = recording.shapes.filter((s) => s.kind === 'fillRect' && s.color === PANEL).sort((a, b) => a.top - b.top);
  return (['s', 'v', 'a'] as const).map((id, i) => {
    const box = boxes[i]!;
    const ticks = recording.texts
      .filter((text) => text.right < box.left && (text.top + text.bottom) / 2 > box.top - 1 && (text.top + text.bottom) / 2 < box.bottom + 1)
      .map((text) => ({ value: Number(text.text.replace('−', '-')), y: (text.top + text.bottom) / 2 }));
    const [high, low] = [ticks.find(({ value }) => value > 0), ticks.find(({ value }) => value === 0)];
    const read = ([x, y]: P) => ({ angle: ((x - box.left) / (box.right - box.left)) * 360, value: high && low ? ((low.y - y) / (low.y - high.y)) * high.value : Number.NaN });
    return { id, box, read };
  });
}
type Strips = ReturnType<typeof stripsOf>;
const inside = (box: Box, shape: Box) => shape.top >= box.top - 0.5 && shape.bottom <= box.bottom + 0.5 && shape.left >= box.left - 9;

describe('kam görünümü: kam ve izleyici', () => {
  it('kamın çevresi temel daireye sarılmış yoldur: sıradaki açı sağdadır, kam döndükçe saat yönünün tersine gelir', () => {
    const l = layoutAt(332);
    const failures: string[] = [];
    for (const law of LAWS)
      for (const theta of [0, 30, 75, 150, 233, 360]) {
        const { polar, outline } = camOf(draw(l, at({ law, theta })).shapes);
        for (const point of outline) {
          const { r, way } = polar(point);
          // Üstteki noktadan saat yönünde ne kadar uzaksa o kadar sonra gelecektir.
          const angle = (((90 - way + theta) % 360) + 360) % 360;
          if (Math.abs(r - 40 - byHand(law, 300, angle).s) > 0.02) failures.push(`${law} ${theta}: ${angle.toFixed(1)}° açısında ${r.toFixed(2)} mm`);
        }
      }
    expect(failures.slice(0, 5)).toEqual([]);
    // Açılışta çıkış başlamak üzeredir: çıkıntı sağdadır, solda temel daire vardır; çeyrek dönüşte çıkıntı üste gelir.
    const reach = (theta: number, way: number) => {
      const { polar, outline } = camOf(draw(l, at({ theta })).shapes);
      return outline.map(polar).reduce((a, b) => (Math.abs(turn(b.way - way)) < Math.abs(turn(a.way - way)) ? b : a)).r;
    };
    expect([reach(0, 0), reach(0, 180), reach(90, 90)].map((r) => Math.round(r))).toEqual([53, 40, 53]);
  });

  it('dönme oku merkezin altında sağa bakar: saat yönünün tersine', () => {
    for (const [width, height] of SIZES) {
      const { shapes } = draw(layoutAt(width, height), at());
      const { center, polar } = camOf(shapes);
      const arc = strokes(shapes, THEME.muted).find((s) => s.points.length === 24)!;
      const head = fills(shapes, THEME.muted, 3)[0]!.points;
      const sweep = arc.points.slice(1).reduce((sum, p, i) => sum + turn(polar(p).way - polar(arc.points[i]!).way), 0);
      expect(sweep).toBeGreaterThan(90);
      expect(turn(polar(head[0]!).way - polar(arc.points.at(-1)!).way)).toBeGreaterThan(0);
      expect(arc.points.every(([, y]) => y > center[1])).toBe(true);
    }
  });

  it('izleyicinin ucu her açıda kamın çevresine değer; mavi çubuk temel daireden uca kadar yoldur', () => {
    const failures: string[] = [];
    for (const [width, height] of SIZES)
      for (const law of LAWS)
        for (let theta = 0; theta <= 360; theta += 5) {
          const { shapes } = draw(layoutAt(width, height), at({ law, theta }));
          const { center, mm, outline } = camOf(shapes);
          const tip = tipOf(shapes);
          const where = `${width}: ${law} ${theta}`;
          const path = byHand(law, 300, theta).s;
          if (Math.abs(tip[0] - center[0]) > 1e-6 || Math.abs((center[1] - tip[1]) / mm - 40 - path) > 1e-3) failures.push(`${where}: ucun yeri`);
          // Çevrenin parçalarından biri ucun altından geçer.
          const crossing = outline.slice(1).some(([x, y], i) => {
            const [a, b] = outline[i]!;
            if (Math.min(a, x) > tip[0] + 1e-6 || Math.max(a, x) < tip[0] - 1e-6) return false;
            const height = Math.abs(x - a) < 1e-9 ? y : b + ((y - b) * (tip[0] - a)) / (x - a);
            return Math.abs(height - tip[1]) < 0.35;
          });
          if (!crossing) failures.push(`${where}: uç kama değmiyor`);
          const bar = strokes(shapes, THEME.staticColor).find((s) => s.lineWidth === 4);
          if (path === 0 ? bar : !bar || Math.abs((bar.bottom - bar.top) / mm - path) > 1e-3 || Math.abs(bar.top - tip[1]) > 1e-3) failures.push(`${where}: yol çubuğu`);
        }
    expect(failures.slice(0, 5)).toEqual([]);
  });

  it('sabit hız kamının dört köşesi vardır: çıkışın başında çevre 17,7°, sonunda 12,0° kırılır; öbür iki kam kırıksızdır', () => {
    const l = layoutAt(332);
    /** Çevrenin her köşesindeki dönüş [°], çemberin kendi dönüşü çıkarılmadan */
    const bends = (law: Law) => {
      const { outline, polar } = camOf(draw(l, at({ law, theta: 0 })).shapes);
      // Bölüm sınırındaki yinelenen noktalar atılır.
      const points = outline.filter((p, i) => i === 0 || distance(p, outline[i - 1]!) > 1e-6);
      const way = (a: P, b: P) => (Math.atan2(a[1] - b[1], b[0] - a[0]) * 180) / Math.PI;
      return points.slice(1, -1).map((p, i) => ({ angle: Math.round((90 - polar(p).way + 360) % 360), bend: turn(way(p, points[i + 2]!) - way(points[i]!, p)) }));
    };
    const constant = bends('constant');
    const sharp = constant.filter(({ bend }) => Math.abs(bend) > 8);
    expect(sharp.map(({ angle }) => angle)).toEqual([30, 120, 180, 270]);
    // Kamı saat yönünde gezince: başta dışa (sola), sonda içe (sağa); iniş aynasıdır.
    expect(sharp.map(({ bend }) => Math.sign(bend))).toEqual([1, -1, -1, 1]);
    const exact = [40, 60].map((r) => (Math.atan(20 / (Math.PI / 2) / r) * 180) / Math.PI);
    expect(exact.map((degrees) => Math.round(degrees * 10) / 10)).toEqual([17.7, 12]);
    // Çevre 1,5°'lik kirişlerle çizilir: ölçülen kırık, kirişlerin kendi dönüşü kadar şaşar.
    [exact[0]!, -exact[1]!, -exact[1]!, exact[0]!].forEach((degrees, i) => expect(Math.abs(sharp[i]!.bend + 1.5 - degrees)).toBeLessThan(0.6));
    for (const law of ['harmonic', 'cycloidal'] as const) expect(Math.max(...bends(law).map(({ bend }) => Math.abs(bend)))).toBeLessThan(4);
  });
});

describe('kam görünümü: köşe, çekiç ve kopan uç', () => {
  /** Kırmızı işaretler: çekiçler (iki dörtgen), havadaki uçlar ve köşe noktaları */
  const marksOf = (p: CamParams, width = 332, height?: number) => {
    const { shapes } = draw(layoutAt(width, height), p);
    const cam = camOf(shapes);
    const hammers = fills(shapes, THEME.bad, 4);
    return { cam, hammers, tips: fills(shapes, GAP), rays: strokes(shapes, THEME.bad).filter((s) => s.bottom < cam.center[1] && s.lineWidth === 2.5 && s.dash.length === 0) };
  };

  it('yukarı iğnenin köşesinde çekiç kamın içindedir ve yüzü köşeye dayanır; aşağı iğnenin köşesinde uç kamın dışında, havadadır', () => {
    const failures: string[] = [];
    for (const [width, height] of SIZES)
      for (let theta = 0; theta <= 360; theta += 15) {
        const { cam, hammers, tips } = marksOf(at({ theta }), width, height);
        const where = `${width}: ${theta}`;
        const wayOf = (corner: number) => 90 - corner + theta;
        if (hammers.length !== 4 || tips.length !== 2) failures.push(`${where}: ${hammers.length} dörtgen, ${tips.length} uç`);
        [30, 270].forEach((corner, i) => {
          const [handle, head] = [hammers[2 * i]!, hammers[2 * i + 1]!];
          const parts = [...handle.points, ...head.points].map(cam.polar);
          // Başın yüzü: merkezden en uzak kenarın ortası, köşenin kendisidir.
          const [one, two] = [...head.points].sort((a, b) => cam.polar(b).r - cam.polar(a).r) as unknown as [P, P];
          const strike = cam.polar([(one[0] + two[0]) / 2, (one[1] + two[1]) / 2]);
          if (Math.abs(strike.r - 40) > 0.01 || Math.abs(turn(strike.way - wayOf(corner))) > 0.01) failures.push(`${where}: çekicin yüzü`);
          if (parts.some(({ r }) => r > 40.2)) failures.push(`${where}: çekiç kamın dışında`);
        });
        [120, 180].forEach((corner, i) => {
          const parts = tips[i]!.points.map(cam.polar);
          const apex = parts.reduce((a, b) => (b.r < a.r ? b : a));
          if (Math.abs(turn(apex.way - wayOf(corner))) > 0.01 || apex.r < 62 || apex.r > 65) failures.push(`${where}: kopan uç`);
        });
      }
    expect(failures.slice(0, 5)).toEqual([]);
  });

  it('köşesiz yasalarda ne çekiç ne kopan uç vardır; kilitliyken sabit hızda da yoktur', () => {
    for (const law of ['harmonic', 'cycloidal'] as const) {
      const { hammers, tips, rays } = marksOf(at({ law, theta: 30 }));
      expect([hammers.length, tips.length, rays.length], law).toEqual([0, 0, 0]);
    }
    const { shapes } = draw(layoutAt(332), at({ theta: 0 }), true);
    expect(shapes.filter((s) => s.color === THEME.bad || s.color === GAP || s.color === GUIDE_LINE)).toEqual([]);
  });

  it('vuruş ışınları yalnızca kamın vurduğu köşe ucun altına yeni geldiğinde çizilir', () => {
    const lit = Array.from({ length: 361 }, (_, theta) => theta).filter((theta) => marksOf(at({ theta })).rays.length > 0);
    const run = (from: number) => Array.from({ length: 7 }, (_, i) => from + i);
    expect(lit).toEqual([...run(30), ...run(270)]);
  });
});

describe('kam görünümü: şeritler', () => {
  /** Şeridin eğrisi: kutunun içindeki, rengi o büyüklüğün rengi olan en uzun çizgi */
  const curveOf = (shapes: readonly DrawnShape[], { id, box }: Strips[number]) =>
    strokes(shapes, { s: THEME.staticColor, v: THEME.dynamic, a: THEME.text }[id]).filter((s) => inside(box, s) && s.points.length > 50);

  it('yol, hız ve ivme eğrileri yanlarında yazan ölçekte modelin değerleridir; her durumda şeridin içinde kalır', () => {
    const failures: string[] = [];
    for (const [width, height] of [[262], [332], [842, 422]] as const)
      for (const law of LAWS)
        for (const speed of [200, 300, 340, 400]) {
          const recording = draw(layoutAt(width, height), at({ law, speed }));
          for (const strip of stripsOf(recording)) {
            const curves = curveOf(recording.shapes, strip);
            const where = `${width}: ${law} ${speed} ${strip.id}`;
            if (curves.length !== 1) {
              failures.push(`${where}: ${curves.length} eğri`);
              continue;
            }
            const points = curves[0]!.points.map(strip.read);
            if (Math.abs(points[0]!.angle) > 1e-6 || Math.abs(points.at(-1)!.angle - 360) > 1e-6) failures.push(`${where}: uçlar`);
            const slack = { s: 0.01, v: 0.002, a: 0.1 }[strip.id];
            for (const { angle, value } of points) if (!nearCorner(angle) && Math.abs(value - byHand(law, speed, angle)[strip.id]) > slack) failures.push(`${where}: ${angle.toFixed(1)}° açısında ${value}`);
            // Köşede kesilen eğri şeridin kenarına yapışırdı: yalnızca iğne oraya varır.
            if (curves[0]!.top <= strip.box.top || curves[0]!.bottom >= strip.box.bottom) failures.push(`${where}: kenara değiyor`);
          }
        }
    expect(failures.slice(0, 5)).toEqual([]);
  });

  it('köşeden inen çizgi hızdaki basamağı ve ivmedeki iğneyi bulur: iğneler 30° ve 270°de yukarı, 120° ve 180°de aşağı bakar, şeridin kenarında kesilir', () => {
    for (const [width, height] of SIZES) {
      const recording = draw(layoutAt(width, height), at());
      const [path, speed, accel] = stripsOf(recording) as unknown as [Strips[number], Strips[number], Strips[number]];
      const { shapes } = recording;
      const heads = fills(shapes, THEME.bad, 3).filter((s) => inside(accel.box, s));
      expect(heads.map((s) => Math.round(accel.read(s.points[0]!).angle))).toEqual([...CORNERS]);
      // Ucu, tabanından yukarıdaysa yukarı bakar; ucu şeridin kenarındadır.
      expect(heads.map((s) => (s.points[0]![1] < s.points[1]![1] ? 'yukarı' : 'aşağı'))).toEqual(['yukarı', 'aşağı', 'aşağı', 'yukarı']);
      heads.forEach((s, i) => expect(s.points[0]![1]).toBeCloseTo(i === 0 || i === 3 ? accel.box.top : accel.box.bottom, 6));
      const shafts = strokes(shapes, THEME.bad).filter((s) => inside(accel.box, s));
      expect(shafts.map((s) => accel.read(s.points[0]!))).toEqual(CORNERS.map((angle) => ({ angle: expect.closeTo(angle, 6), value: expect.closeTo(0, 6) })));
      const lines = strokes(shapes, GUIDE_LINE);
      expect(lines.map((s) => [inside(path.box, s) ? 's' : 'v', Math.round(path.read(s.points[0]!).angle)])).toEqual([...CORNERS.map((angle) => ['s', angle]), ...CORNERS.map((angle) => ['v', angle])]);
      // Yol şeridinde çizgi köşenin kendisinden başlar, hız şeridinde bütün boydur.
      lines.slice(0, 4).forEach((s, i) => expect(path.read([s.left, s.top]).value).toBeCloseTo(i === 1 || i === 2 ? 20 : 0, 6));
      for (const s of lines.slice(4)) expect([s.top, s.bottom]).toEqual([speed.box.top, speed.box.bottom].map((y) => expect.closeTo(y, 6)));
      const dots = fills(shapes, THEME.bad, 2).filter((s) => middle(s)[0] > path.box.left - 1 && middle(s)[1] > path.box.top && middle(s)[1] < path.box.bottom);
      expect(dots.map((s) => path.read(middle(s)))).toEqual([[30, 0], [120, 20], [180, 20], [270, 0]].map(([angle, value]) => ({ angle: expect.closeTo(angle!, 6), value: expect.closeTo(value!, 6) })));
    }
  });

  it('basamak yalnızca harmoniktedir: sarı çizgi ivmenin sıçramadan önceki ve sonraki değerini birleştirir', () => {
    for (const law of LAWS)
      for (const speed of [200, 300, 400]) {
        const recording = draw(layoutAt(332), at({ law, speed }));
        const accel = stripsOf(recording)[2]!;
        const steps = strokes(recording.shapes, THEME.warn);
        if (law !== 'harmonic') {
          expect(steps, law).toEqual([]);
          continue;
        }
        const top = 4.934802 * (0.02 / (60 / speed / 4) ** 2);
        const expected = [[30, 0, top], [120, -top, 0], [180, 0, -top], [270, top, 0]];
        expect(steps.map((s) => s.points.map(accel.read))).toEqual(
          expected.map(([angle, from, to]) => [from, to].map((value) => ({ angle: expect.closeTo(angle!, 6), value: expect.closeTo(value!, 3) }))),
        );
      }
  });

  it('beyaz çizgi üç şeritte de kam açısındadır; noktalar o andaki değerdedir, iğnede ivmenin noktası yoktur', () => {
    const failures: string[] = [];
    for (const law of LAWS)
      for (let theta = 0; theta <= 360; theta += 5) {
        const recording = draw(layoutAt(332), at({ law, theta }));
        const strips = stripsOf(recording);
        const lines = strokes(recording.shapes, CURSOR);
        const where = `${law} ${theta}`;
        strips.forEach((strip, i) => {
          if (Math.abs(strip.read(lines[i]!.points[0]!).angle - theta) > 1e-6) failures.push(`${where} ${strip.id}: çizgi`);
          const color = { s: THEME.staticColor, v: THEME.dynamic, a: THEME.text }[strip.id];
          const dots = fills(recording.shapes, color, 2).filter((s) => middle(s)[0] >= strip.box.left - 0.5 && middle(s)[1] >= strip.box.top - 0.5 && middle(s)[1] <= strip.box.bottom + 0.5);
          const spike = law === 'constant' && nearCorner(theta) && strip.id === 'a';
          if (dots.length !== (spike ? 0 : 1)) failures.push(`${where} ${strip.id}: ${dots.length} nokta`);
          else if (!spike && !nearCorner(theta) && Math.abs(strip.read(middle(dots[0]!)).value - byHand(law, 300, theta)[strip.id]) > { s: 0.01, v: 0.002, a: 0.1 }[strip.id]) failures.push(`${where} ${strip.id}: nokta`);
        });
      }
    expect(failures.slice(0, 5)).toEqual([]);
  });

  it('telefonda ana etki: iğne 40 pikselden uzun, izleyicinin kalkışı 25 pikselden çok; üç yasanın yol eğrisi birbirinden en çok 9 piksel ayrılır', () => {
    for (const width of [262, 332]) {
      const l = layoutAt(width);
      const { shapes } = draw(l, at());
      const accel = stripsOf(draw(l, at()))[2]!;
      const spike = fills(shapes, THEME.bad, 3).filter((s) => inside(accel.box, s))[0]!;
      expect((accel.box.top + accel.box.bottom) / 2 - spike.top).toBeGreaterThan(40);
      expect(tipOf(draw(l, at({ theta: 0 })).shapes)[1] - tipOf(shapes)[1]).toBeGreaterThan(25);
      const paths = LAWS.map((law) => curveOf(draw(l, at({ law })).shapes, stripsOf(draw(l, at({ law })))[0]!)[0]!.points);
      const gap = Math.max(...paths[0]!.map(([, y], i) => Math.max(Math.abs(y - paths[1]![i]![1]), Math.abs(y - paths[2]![i]![1]))));
      expect(gap).toBeLessThan(9);
      expect(gap).toBeGreaterThan(3);
    }
  });

  it('ölçekler hiçbir durumla değişmez; kam ile şeritler kutuyu doldurur', () => {
    for (const [width, height] of SIZES) {
      const l = layoutAt(width, height);
      const frame = (p: CamParams) => {
        const recording = draw(l, p);
        const { center, mm } = camOf(recording.shapes);
        return [center, mm, stripsOf(recording).map(({ box }) => [box.left, box.right, box.top, box.bottom])];
      };
      const first = frame(at());
      for (const p of [at({ theta: 0 }), at({ law: 'harmonic', speed: 400, theta: 80 }), at({ law: 'cycloidal', speed: 200, theta: 300 })]) expect(frame(p)).toEqual(first);
      // En çok yer tutan hal: çıkıntı aşağıda. Kam, izleyici ve kopan uç kendi yarısından ve tuvalden taşmaz.
      const left = stripsOf(draw(l, at()))[0]!.box.left;
      for (let theta = 0; theta <= 360; theta += 15) {
        const { shapes } = draw(l, at({ theta }));
        const marks = [...fills(shapes, THEME.bad, 4), ...fills(shapes, GAP), strokes(shapes, THEME.staticColor)[0]!];
        for (const s of marks) {
          expect(Math.min(s.left, s.top)).toBeGreaterThan(0);
          expect(s.right).toBeLessThan(l.compact ? l.width : left - 20);
          expect(s.bottom).toBeLessThan(l.compact ? stripsOf(draw(l, at()))[0]!.box.top - 13 : l.height);
        }
      }
      expect(120 * l.cam.scale).toBeGreaterThan(l.compact ? 150 : l.width * 0.3);
    }
  });
});

describe('kam görünümü: yazılar', () => {
  it.each(SIZES)('yazılar birbirine, çizime ve kenara binmez: %i px, boy %s', (width, height) => {
    const l = layoutAt(width, height);
    const touches = (a: Box, b: Box) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    const holds = (box: Box, [x, y]: P) => x > box.left && x < box.right && y > box.top && y < box.bottom;
    /** Şeklin kenarları ya da (doluysa) içi kutuya giriyor mu? Dönmüş çokgenin kutusu değil, kendisi sayılır. */
    const enters = (box: Box, s: DrawnShape) => {
      if (!touches(box, s)) return false;
      if (s.points.length === 2 && s.kind === 'fill') return true;
      const closed = s.kind === 'fill' ? [...s.points, s.points[0]!] : s.points;
      const edges = closed.slice(1).map((to, i) => [closed[i]!, to] as const);
      const onEdge = edges.some(([a, b]) => {
        const n = Math.ceil(distance(a, b)) || 1;
        return Array.from({ length: n + 1 }, (_, k): P => [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]).some((point) => holds(box, point));
      });
      const [x, y] = middle(box);
      const within = edges.filter(([a, b]) => a[1] > y !== b[1] > y && x < a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1])).length % 2 === 1;
      return onEdge || (s.kind === 'fill' && within);
    };
    const found = new Map<string, string>();
    for (const law of LAWS)
      for (const speed of [200, 300, 400])
        for (let theta = 0; theta <= 360; theta += speed === 300 ? 5 : 60)
          for (const locked of theta === 0 && speed === 300 && law === 'constant' ? [false, true] : [false]) {
            const p = at({ law, speed, theta });
            const { shapes } = draw(l, p, locked);
            // Engeller: izleyici, yatağı, çekiç, kopan uç, köşeler, mil, dönme oku, noktalar, kamın çevresi ve şeritlerin eğrileri.
            // Alan dolguları ve soluk kılavuzlar yazının arkasından geçer.
            const obstacles = shapes.filter((s) =>
              (s.kind === 'fill' ? [THEME.text, THEME.bad, GAP, THEME.muted, THEME.staticColor, THEME.dynamic, 'rgb(163 176 203 / 0.35)'] : [THEME.staticColor, THEME.dynamic, THEME.text, THEME.warn, THEME.bad]).includes(s.color),
            );
            for (const [m, table] of [dejavuMeasure, narrowMeasure, wideSpacingMeasure].entries()) {
              // Ölçü tablosunda olmayan °, θ ve ² "n" kadar geniş sayılır: gerçek genişlikleri ondan dardır.
              const measure: Measure = (text, size, weight) => table(text.replace(/[°θ²]/gu, 'n'), size, weight);
              const boxes = sceneLabels(l, p, solve(p), locked, measure).map((label) => ({ id: label.id, box: labelBox(label, measure) }));
              const where = `${law} ${speed} ${theta}${locked ? ' kilitli' : ''}`;
              for (const [i, a] of boxes.entries()) {
                if (a.box.left < 0 || a.box.right > l.width || a.box.top < 0 || a.box.bottom > l.height) found.set(`${m} ${a.id} tuvalin dışında`, where);
                // İndisin kutusu bilerek harfinin yanındadır.
                for (const b of boxes.slice(i + 1)) if (b.id !== 'base-index' && touches(a.box, b.box)) found.set(`${m} ${a.id} × ${b.id}`, where);
                for (const s of obstacles) if (enters(a.box, s)) found.set(`${m} ${a.id} × ${s.kind} ${s.color}`, where);
              }
            }
          }
    expect([...found].slice(0, 12)).toEqual([]);
  }, 60_000);

  it('tuvaldeki yazı anlattığı eğrinin rengindedir; lejant aynı renkleri adlandırır', () => {
    const texts = draw(layoutAt(332), at({ law: 'harmonic' })).texts.map(({ text, color }) => [plain(text), color]);
    expect(texts).toEqual(
      expect.arrayContaining([
        ['yol s', THEME.staticColor], ['tepe 20,0 mm', THEME.staticColor], ['s', THEME.staticColor],
        ['hız v', THEME.dynamic], ['tepe 0,628 m/s', THEME.dynamic], ['ivme a', THEME.text], ['tepe 39,5 m/s²', THEME.text],
        ['izleyici', THEME.text], ['kam', THEME.muted], ['ω 300 d/dk', THEME.muted], ['r', THEME.muted], ['b', THEME.muted],
      ]),
    );
    // Tepe sınırsızken birim şeridin adındadır: 50 ve −50 birimsiz kalmaz.
    expect(draw(layoutAt(332), at()).texts.map(({ text, color }) => [plain(text), color])).toEqual(expect.arrayContaining([['sınırsız', THEME.bad], ['ivme a, m/s²', THEME.text]]));
    expect(LEGEND.map(({ swatch, text }) => [swatch, text])).toEqual([
      ['path', 'Yol: şeritte açık, temel dairenin çevresinde sarılı'],
      ['speed', 'Hız'],
      ['accel', 'İvme'],
      ['spike', 'Köşe ve iğne; çekiç: kam vurur, havadaki uç: izleyici kopar'],
      ['step', 'Basamak: ivme bir anda sıçrar'],
    ]);
  });

  it('tablo: açıdaki değer ve turun en büyüğü; iğnenin yönü yazılır, tepesi "sınırsız"dır', () => {
    const table = (patch: Partial<CamParams>, locked = false) => {
      const q = solve(at(patch));
      return [...readoutRows(q, locked).map(({ label, symbol, now, peak }) => `${label} ${symbol}: ${now} | ${peak}`), jumpText(q, locked)].map(plain);
    };
    expect(table({})).toEqual(['Yol s: 20,0 mm | 20,0 mm', 'Hız v: 0,000 m/s | 0,400 m/s', 'İvme a: 0,0 m/s² | sınırsız', 'dört sınırsız iğne']);
    expect(table({ theta: 30 })).toEqual(['Yol s: 0,0 mm | 20,0 mm', 'Hız v: 0,400 m/s | 0,400 m/s', 'İvme a: yukarı iğne | sınırsız', 'dört sınırsız iğne']);
    expect(table({ theta: 180 }).slice(1, 3)).toEqual(['Hız v: −0,400 m/s | 0,400 m/s', 'İvme a: aşağı iğne | sınırsız']);
    expect(table({ law: 'harmonic', theta: 30 })).toEqual(['Yol s: 0,0 mm | 20,0 mm', 'Hız v: 0,000 m/s | 0,628 m/s', 'İvme a: 39,5 m/s² | 39,5 m/s²', 'dört basamak, 39,5 m/s²']);
    expect(table({ law: 'cycloidal', theta: 30 })).toEqual(['Yol s: 0,0 mm | 20,0 mm', 'Hız v: 0,000 m/s | 0,800 m/s', 'İvme a: 0,0 m/s² | 50,3 m/s²', 'yok']);
    expect(table({ theta: 0 }, true)).toEqual(['Yol s: 0,0 mm | 20,0 mm', 'Hız v: — | —', 'İvme a: — | —', '—']);
  });

  it('tuvaldeki en büyük değerler her durumda tablonunkilerdir', () => {
    const wrong: string[] = [];
    for (const law of LAWS)
      for (let speed = 200; speed <= 400; speed += 20) {
        const texts = draw(layoutAt(332), at({ law, speed })).texts.map(({ text }) => plain(text));
        for (const { id, peak } of readoutRows(solve(at({ law, speed })), false)) {
          const text = peak === 'sınırsız' ? peak : `tepe ${plain(peak)}`;
          if (!texts.includes(text)) wrong.push(`${law} ${speed} ${id}: ${text}`);
        }
        if (!texts.includes(`ω ${speed} d/dk`)) wrong.push(`${law} ${speed}: açısal hız`);
      }
    expect(wrong).toEqual([]);
  });

  it('ekran okuyucu metinleri: bölümler, dört köşe, aralığın iki ucu ve üç yasa', () => {
    const label = (patch: Partial<CamParams>, locked = false) => plain(stageLabel(at(patch), solve(at(patch)), locked));
    const scene = '300 d/dk ile saat yönünün tersine dönen kam, üstünde sivri uçlu izleyici; sabit hız yasasının yol eğrisi kamın çevresine sarılı. Kam açısı';
    const corners =
      "Yol eğrisinde ve kamın çevresinde dört köşe var. 30° ve 270°'de ivme yukarı iğnedir: kam izleyiciye vurur. 120° ve 180°'de aşağı iğnedir: izleyici kamdan kopar.";
    expect(label({})).toBe(`${scene} 150°: izleyici üstte bekliyor, yol 20,0 mm, hız 0,000 m/s, ivme 0,0 m/s². ${corners}`);
    expect(label({ theta: 30 })).toBe(`${scene} 30°: izleyici çıkmaya başlıyor, yol 0,0 mm, hız 0,400 m/s, ivme yukarı iğne. ${corners}`);
    expect(label({ law: 'harmonic' })).toMatch(/harmonik yasasının yol eğrisi .* Yol eğrisi köşesizdir, ama ivme 30°, 120°, 180° ve 270°'de 39,5 m\/s² sıçrar\.$/);
    expect(label({ law: 'cycloidal', speed: 400 })).toMatch(/^400 d\/dk ile .* Yol eğrisi köşesizdir, ivme hiç sıçramaz; tepesi 89,4 m\/s²\.$/);
    const doing = (theta: number) => /izleyici ([^,]+), yol/.exec(label({ theta }))![1];
    expect([0, 29, 30, 31, 119, 120, 121, 179, 180, 181, 269, 270, 271, 360].map(doing)).toEqual([
      'altta bekliyor', 'altta bekliyor', 'çıkmaya başlıyor', 'çıkıyor', 'çıkıyor', 'üstte durdu', 'üstte bekliyor', 'üstte bekliyor',
      'inmeye başlıyor', 'iniyor', 'iniyor', 'altta durdu', 'altta bekliyor', 'altta bekliyor',
    ]);
    expect(label({ theta: 0 }, true)).toBe(`${scene} 0°: izleyici altta bekliyor, yol 0,0 mm. Hız ve ivme tahminden sonra çizilir.`);
    expect(plain(summaryText(at(), solve(at()), false))).toBe(
      'Hareket yasası sabit hız, kam 300 d/dk, kam açısı 150°: izleyici üstte bekliyor, yol 20,0 mm, hız 0,000 m/s, ivme 0,0 m/s². Bir turda tepe hız 0,400 m/s, tepe ivme sınırsız. İvmede sıçrama: dört sınırsız iğne.',
    );
    // Özet her kontrolle değişir.
    const summary = (patch: Partial<CamParams>) => summaryText(at(patch), solve(at(patch)), false);
    expect(new Set([summary({}), summary({ law: 'harmonic' }), summary({ speed: 320 }), summary({ theta: 151 })]).size).toBe(4);
    expect(plain(summaryText(at({ theta: 0 }), solve(at({ theta: 0 })), true))).toBe('Hareket yasası sabit hız, kam 300 d/dk, kam açısı 0°: izleyici altta bekliyor, yol 0,0 mm.');
  });

  it('kilitliyken yalnızca yol vardır: hız ile ivmenin eğrisi, değeri ve ölçeği çizilmez', () => {
    const { shapes, texts } = draw(layoutAt(332), at({ theta: 0 }), true);
    expect(texts.map(({ text }) => plain(text))).toEqual([
      'izleyici', 'ω 300 d/dk', 'kam', 'r', 'b', 'yol s', 'hız v', 'ivme a', 'tepe 20,0 mm', '20', '0', ...WAITING, 'θ', '0', '30', '120', '180', '270', '360°',
    ]);
    const strips = stripsOf({ shapes, texts });
    expect(strokes(shapes, THEME.staticColor).filter((s) => inside(strips[0]!.box, s))).toHaveLength(1);
    // Hız ve ivme şeridinin içinde zeminden başka hiçbir şey yoktur.
    for (const strip of strips.slice(1)) expect(shapes.filter((s) => s.color !== PANEL && s.top >= strip.box.top - 1 && s.bottom <= strip.box.bottom + 1)).toEqual([]);
    for (const color of [THEME.dynamic, THEME.warn, THEME.bad]) expect(shapes.filter((s) => s.color === color)).toEqual([]);
  });
});
