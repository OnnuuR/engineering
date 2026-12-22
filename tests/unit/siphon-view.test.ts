import { describe, expect, it } from 'vitest';
import { BACKDROP, overlaps, type Theme } from '@/components/sims/shared/canvas';
import {
  BREAK_HALF,
  HANDLE_R,
  WORLD,
  breakTop,
  breakX,
  ceilingGap,
  computeLayout,
  crestHandle,
  dropBarX,
  holeX,
  hoseWidth,
  nozzleX,
  outletHandle,
  px,
  py,
  tankLeft,
} from '@/components/sims/siphon/geometry';
import { CEILING_CLEARANCE, collisions, obstacles, placeLabels, type LabelState } from '@/components/sims/siphon/labels';
import { ceilingSegments, drawScene, type SceneState } from '@/components/sims/siphon/renderer';
import { stageLabel, summaryText } from '@/components/sims/siphon/text';
import { stageBoxHeight } from '@/components/sims/stage';
import { STAGES } from '@/components/sims/views';
import { holePlace, siphonRegion, siphonSim, siphonText } from '@/lib/sim/siphon.sim';
import type { NumberParam } from '@/lib/sim/types';
import { recordingCanvas, type DrawnShape } from './support/recording-canvas';
import { changedFields, deepFreeze } from './support/shared-result';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

const grid = (min: number, max: number, step: number) =>
  Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => Math.round((min + i * step) * 1e6) / 1e6);
const DROPS = grid(-0.5, 2.5, 0.1);
const CRESTS = grid(1, 10, 0.1);
const STATES = DROPS.flatMap((drop) => CRESTS.map((crest) => ({ crest, drop })));
/** 320 ve 390 px'lik telefon, dar tablet ve 1280 px'lik geniş ekrandaki çizim alanı genişlikleri */
const WIDTHS = [262, 332, 518, 842];
const STAGE = STAGES.siphon!;
const layoutAt = (width: number) => computeLayout(width, stageBoxHeight(STAGE, width));
/** Su: ρg [Pa/m] ve buhar basıncı [Pa], bağımsız yazılmış */
const RHO_G = 1000 * 9.81;
const P_VAPOR = 2339;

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

/** Durumun saf sonucu (çözüm ve biçimlenmiş yazılar) dosyada bir kez hesaplanır ve dondurulur, testler paylaşır. */
const scenes = new Map<string, SceneState>();
function sceneOf(crest: number, drop: number, locked = false): SceneState {
  const key = `${crest}|${drop}|${locked}`;
  let hit = scenes.get(key);
  if (!hit) scenes.set(key, (hit = deepFreeze(computeScene(crest, drop, locked))));
  return hit;
}
function computeScene(crest: number, drop: number, locked: boolean): SceneState {
  const q = siphonSim.solve({ crest, drop });
  return {
    crest,
    drop,
    ceiling: q.ceiling as number,
    region: siphonRegion(q),
    locked,
    vHole: q.vHole as number,
    vSiphon: q.vSiphon as number,
    vHoleText: siphonText(q, 'vHole'),
    vSiphonText: siphonText(q, 'vSiphon'),
    pCrestText: siphonText(q, 'pCrest'),
    dropText: siphonText(q, 'drop'),
  };
}
const stateOf = (crest: number, drop: number, locked = false): LabelState => sceneOf(crest, drop, locked);

function draw(width: number, crest: number, drop: number, locked = false) {
  const { ctx, recording } = recordingCanvas();
  const l = layoutAt(width);
  const labels = drawScene(ctx, l, sceneOf(crest, drop, locked), THEME);
  return { l, labels, recording };
}

const isJet = (s: DrawnShape) =>
  s.kind === 'stroke' && s.color.startsWith('rgb(207 225 255 /') && s.dash.length === 0 && s.lineWidth >= 2.5;
/** Zikzak kesiğin iki çizgisi (tek yol): soluk renkte, 1,5 px, kesiksiz (çeperler en az 2 px). */
const isZigzag = (s: DrawnShape) => s.kind === 'stroke' && s.color === THEME.muted && s.lineWidth === 1.5 && s.dash.length === 0;
const redLines = (shapes: DrawnShape[]) => shapes.filter((s) => s.kind === 'stroke' && s.color === THEME.bad);
/** Hortumun kılıfı: ilk kenarlık renkli kalın çizgi; en üst noktası tepe kıvrımının orta çizgisidir. */
const hose = (shapes: DrawnShape[]) => shapes.find((s) => s.kind === 'stroke' && s.color === THEME.border && s.lineWidth >= 7)!;

describe('sifon sahnesinin geometrisi', () => {
  it('ölçek yalnızca kutudan gelir: parametreyle değişmez, iki eksende aynıdır; 390 px telefonda 27,755 px/m', () => {
    for (const width of WIDTHS) {
      const l = layoutAt(width);
      expect(py(l, 0) - py(l, 1)).toBeCloseTo(px(l, 1) - px(l, 0), 9);
      // Çizilen tepe, ızgaranın her durumunda aynı ölçekle yüzeyden H metre yukarıdadır.
      for (const crest of [1, 2, 8, 10]) {
        const { recording } = draw(width, crest, 1);
        expect(py(l, 0) - hose(recording.shapes).top, `${width} ${crest}`).toBeCloseTo(crest * l.scale, 6);
      }
    }
    expect(layoutAt(332).scale).toBeCloseTo(408 / 14.7, 9);
    expect(layoutAt(262).scale).toBeCloseTo(408 / 14.7, 9);
  });

  it('ana etki: gösteride tepe 2 m → 8 m, 390 px telefonda 166,5 CSS pikseli yükselir', () => {
    const before = hose(draw(332, 2, 1).recording.shapes).top;
    const after = hose(draw(332, 8, 1).recording.shapes).top;
    expect(before - after).toBeCloseTo(6 * (408 / 14.7), 6);
    expect(before - after).toBeGreaterThan(166);
  });

  it('tavan boşluğu = (p_tepe − p_v)/ρg, pikselle orantılı: çizilen kırmızı çizgi ile tepe arası', () => {
    for (const width of WIDTHS) {
      const l = layoutAt(width);
      for (const { crest, drop } of STATES.filter((s) => s.drop > 0 && (s.crest * 10) % 7 === 0)) {
        const q = siphonSim.solve({ crest, drop });
        const { recording } = draw(width, crest, drop);
        const [line] = redLines(recording.shapes);
        expect(line, `${width} ${crest} ${drop}`).toBeDefined();
        const gapPx = hose(recording.shapes).top - line!.top;
        // Formülün tepe basıncı (geçersiz bölgede de) ile bağımsız hesap: p_atm − ρg(H + h)
        const margin = 101_325 - RHO_G * (crest + drop) - P_VAPOR;
        expect(gapPx / l.scale, `${width} ${crest} ${drop}`).toBeCloseTo(margin / RHO_G, 6);
        expect(ceilingGap(l, crest, q.ceiling as number)).toBeCloseTo(gapPx, 6);
        if (q.running) expect(gapPx).toBeCloseTo((((q.pCrest as number) - P_VAPOR) / RHO_G) * l.scale, 6);
      }
    }
    // 390 px telefonda gösteri boyunca boşluk 196,8 px'ten 30,3 px'e iner.
    const l = layoutAt(332);
    expect(ceilingGap(l, 2, siphonSim.solve({ crest: 2, drop: 1 }).ceiling as number)).toBeCloseTo(196.8, 1);
    expect(ceilingGap(l, 8, siphonSim.solve({ crest: 8, drop: 1 }).ceiling as number)).toBeCloseTo(30.3, 1);
  });

  it('akış yokken tavan çizgisi ve sifon jeti çizilmez; geçersizken sifon jeti yok, hortum kesikli', () => {
    const none = draw(332, 2, -0.3).recording.shapes;
    expect(redLines(none)).toEqual([]);
    expect(none.filter(isJet)).toEqual([]);
    const invalid = draw(332, 9.5, 1);
    const jets = invalid.recording.shapes.filter(isJet);
    expect(jets.length).toBeGreaterThan(0);
    // Yalnızca delikten çıkan jet: hepsi deponun solunda.
    for (const segment of jets) expect(segment.right).toBeLessThanOrEqual(holeX(invalid.l) + 1);
    expect(invalid.recording.shapes.some((s) => s.kind === 'stroke' && s.dash.length > 0 && s.color.startsWith('rgb(106 168 255 / 0.45'))).toBe(
      true,
    );
  });

  it('jet boyu hızla orantılı: yatay boy V × 0,35 s × ölçek; iki jet aynı h için aynı boyda', () => {
    for (const width of [332, 842]) {
      const l = layoutAt(width);
      for (const drop of [0.1, 1, 2, 2.5]) {
        const { recording } = draw(width, 2, drop);
        const jets = recording.shapes.filter(isJet);
        const hole = jets.filter((s) => s.right <= holeX(l) + 1);
        const siphon = jets.filter((s) => s.left >= nozzleX(l) - 1);
        expect(hole.length + siphon.length).toBe(jets.length);
        const holeLength = Math.max(...hole.map((s) => s.right)) - Math.min(...hole.map((s) => s.left));
        const siphonLength = Math.max(...siphon.map((s) => s.right)) - Math.min(...siphon.map((s) => s.left));
        const expected = Math.sqrt(2 * 9.81 * drop) * WORLD.jetTime * l.scale;
        expect(siphonLength, `${width} ${drop}`).toBeCloseTo(expected, 6);
        expect(holeLength, `${width} ${drop}`).toBeCloseTo(expected, 6);
      }
    }
  });

  it('jetler, depo, tepe ve tutamaçlar her uçta kutunun içinde; sahne geniş ekranda kutunun genişliğini kullanır', () => {
    for (const width of WIDTHS) {
      const l = layoutAt(width);
      for (const [crest, drop] of [[10, 2.5], [1, -0.5], [10, -0.5], [1, 2.5]] as const) {
        const { recording } = draw(width, crest, drop);
        for (const s of recording.shapes) {
          expect(s.left, `${width} ${crest} ${drop}`).toBeGreaterThanOrEqual(0);
          expect(s.right, `${width} ${crest} ${drop}`).toBeLessThanOrEqual(l.width);
          expect(s.top, `${width} ${crest} ${drop}`).toBeGreaterThanOrEqual(0);
          expect(s.bottom, `${width} ${crest} ${drop}`).toBeLessThanOrEqual(l.height);
        }
        for (const p of [crestHandle(l, crest), outletHandle(l, drop)]) {
          expect(p.x - 13).toBeGreaterThanOrEqual(0);
          expect(p.x + 13).toBeLessThanOrEqual(l.width);
          expect(p.y - 13).toBeGreaterThanOrEqual(0);
          expect(p.y + 13).toBeLessThanOrEqual(l.height);
        }
      }
    }
    // Geniş ekranda depo genişler (büyük depo); sahnenin yatay kapsamı kutunun en az %90'ı.
    const wide = layoutAt(842);
    expect(wide.tankWidth).toBeGreaterThan(3 * layoutAt(262).tankWidth);
    expect((WORLD.leftRoom + wide.tankWidth + WORLD.rightRoom) * wide.scale).toBeGreaterThan(0.9 * 842);
  });

  it('delik ile sifonun ağzı aynı derinlikte; tutamaçlar tepe kıvrımından ve dirsekten kaydırılmış (T5)', () => {
    for (const width of WIDTHS) {
      const l = layoutAt(width);
      for (const { crest, drop } of STATES) {
        const shapes = obstacles(l, stateOf(crest, drop));
        const box = (name: string) => shapes.find((o) => o.name === name)!.box;
        for (const handle of ['tepe tutamacı', 'çıkış tutamacı']) {
          for (const idea of ['tepe kıvrımı', 'dirsek ve ağız']) {
            const a = box(handle);
            const b = box(idea);
            const apart = a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom;
            expect(apart, `${width} H ${crest} h ${drop}: ${handle} × ${idea}`).toBe(true);
          }
        }
      }
    }
  });

  it('tepe tutamacı kırmızı tavan çizgisini ve zikzak kesiği örtmez (her durum, dört genişlik)', () => {
    const found: string[] = [];
    for (const width of WIDTHS) {
      const l = layoutAt(width);
      for (const { crest, drop } of STATES) {
        const h = crestHandle(l, crest);
        const ring = { left: h.x - HANDLE_R, right: h.x + HANDLE_R, top: h.y - HANDLE_R, bottom: h.y + HANDLE_R };
        const hits = (b: { left: number; right: number; top: number; bottom: number }) =>
          b.left < ring.right && b.right > ring.left && b.top < ring.bottom && b.bottom > ring.top;
        const { shapes } = draw(width, crest, drop).recording;
        // Çizilen kırmızı parçalar (çizgi kalınlığı 2 px) tutamacın dairesine değmez.
        for (const line of redLines(shapes)) {
          if (hits({ left: line.left, right: line.right, top: line.top - 1, bottom: line.bottom + 1 })) found.push(`${width} H ${crest} h ${drop}: kırmızı çizgi`);
        }
        // Çizilen zikzak (iki çizgi tek yolda, kalınlık 1,5 px): üst ucu tuvalden okunur, geometri işlevinden değil.
        const zigzags = shapes.filter(isZigzag);
        if (zigzags.length !== 1) found.push(`${width} H ${crest} h ${drop}: ${zigzags.length} zikzak yolu`);
        for (const z of zigzags) {
          if (hits({ left: z.left - 1, right: z.right + 1, top: z.top - 1, bottom: z.bottom + 1 })) found.push(`${width} H ${crest} h ${drop}: zikzak`);
        }
      }
    }
    expect(found.slice(0, 10)).toEqual([]);
    // Kilitliyken tutamaç yok: çizgi kesilmez. Kesildiğinde iki parça kalır ve çizgi tutamacın iki yanında sürer.
    const l = layoutAt(332);
    const near = sceneOf(9, 1);
    expect(ceilingSegments(l, { ...near, locked: true })).toHaveLength(1);
    expect(Math.abs(crestHandle(l, 9).y - py(l, near.ceiling))).toBeLessThan(HANDLE_R);
    expect(ceilingSegments(l, near)).toHaveLength(2);
  });

  it('delik çeperde akış yokken de açıktır (ekran okuyucu metni deliği söyler); ağzın altında kalır, çeperin tepesini silmez', () => {
    for (const drop of [-0.5, 0, 1]) {
      const { l, recording } = draw(332, 2, drop);
      const hole = recording.shapes.find((s) => s.kind === 'fillRect' && s.color === BACKDROP && s.left < holeX(l) && s.right > holeX(l));
      expect(hole, `${drop}`).toBeDefined();
      expect(hole!.bottom).toBeCloseTo(py(l, -drop) + 3, 6);
      expect(hole!.top).toBeLessThan(py(l, -drop));
      if (drop >= 0) expect((hole!.top + hole!.bottom) / 2).toBeCloseTo(py(l, -drop), 6);
    }
    // Ağzın hemen altındaki deliklerde (h −0,5 … −0,1) koyu dikdörtgenin üst kenarı ağzın en az 2 px altında.
    for (const width of WIDTHS) {
      for (const drop of [-0.5, -0.4, -0.3, -0.2, -0.1]) {
        const { l, recording } = draw(width, 2, drop);
        const mouth = l.oy - WORLD.rim * l.scale;
        const hole = recording.shapes.find((s) => s.kind === 'fillRect' && s.color === BACKDROP && s.left < holeX(l) && s.right > holeX(l))!;
        expect(hole.top, `${width} h ${drop}`).toBeGreaterThanOrEqual(mouth + 2 - 1e-9);
        expect(hole.bottom, `${width} h ${drop}`).toBeGreaterThan(hole.top);
      }
    }
  });

  it('zikzak kesik, h ölçü çubuğuna ve depodaki hortum koluna değmez (T6)', () => {
    for (const width of WIDTHS) {
      const l = layoutAt(width);
      const x = breakX(l);
      expect(x - BREAK_HALF, `${width}`).toBeGreaterThan(dropBarX(l) + 4);
      expect(x + BREAK_HALF, `${width}`).toBeLessThan(px(l, WORLD.intakeX) - hoseWidth(l) / 2);
    }
  });
});

describe('sifon sahnesinin yazıları', () => {
  it('belirlenimli: yeniden hesaplanan durum (çözüm ve yazılar) ortak durumla aynı, ızgaranın her noktasında', () => {
    const failures: string[] = [];
    for (const { crest, drop } of STATES)
      for (const locked of [false, true]) {
        const changed = changedFields(sceneOf(crest, drop, locked), computeScene(crest, drop, locked));
        if (changed.length > 0) failures.push(`H ${crest} h ${drop}${locked ? ' kilitli' : ''}: ${changed.join(', ')} değişti`);
      }
    expect(failures.slice(0, 20)).toEqual([]);
  });

  it('yazılar birbirine, tutamaçlara, hortuma, zikzağa ve tavan çizgisine (±4 px) binmez: 2821 durum × dört genişlik × kilitli/açık × üç ölçü', () => {
    const found: string[] = [];
    for (const width of WIDTHS) {
      const l = layoutAt(width);
      for (const { crest, drop } of STATES) {
        for (const locked of [false, true]) {
          for (const [font, measure] of [['DejaVu', dejavuMeasure], ['dar', narrowMeasure], ['geniş aralık', wideSpacingMeasure]] as const) {
            const s = stateOf(crest, drop, locked);
            for (const problem of collisions(l, s, placeLabels(l, s, measure))) {
              found.push(`${width}px H ${crest} h ${drop}${locked ? ' kilitli' : ''} ${font}: ${problem}`);
            }
          }
        }
      }
    }
    expect(found.slice(0, 20)).toEqual([]);
  });

  it('engeller T25 listesini içerir: depodaki hortum kolu, zikzak şeridi, tavan çizgisi ±4 px; yazılar kesikli yüzey ve düzey çizgisine binmez', () => {
    const l = layoutAt(332);
    const names = obstacles(l, stateOf(8.4, 1)).map((o) => o.name);
    expect(names).toEqual(expect.arrayContaining(['depodaki hortum kolu', 'zikzak kesik', 'tavan çizgisi', 'tepe tutamacı', 'çıkış tutamacı']));
    const line = obstacles(l, stateOf(8.4, 1)).find((o) => o.name === 'tavan çizgisi')!;
    expect(line.box.bottom - line.box.top).toBe(2 * CEILING_CLEARANCE);
    expect(CEILING_CLEARANCE).toBe(4);
    expect(obstacles(l, stateOf(2, -0.3)).map((o) => o.name)).not.toContain('tavan çizgisi');
    // Hortum kolu, zikzak ve kesikli çizgiler her yazı için engeldir; kol tepeden depodaki ucuna uzanır.
    for (const width of WIDTHS) {
      const wl = layoutAt(width);
      for (const crest of [1, 5, 10]) {
        const list = obstacles(wl, stateOf(crest, 1));
        // Kesikli yüzey ve düzey çizgileri de her yazı için engel: küçük h'de "h = …" ve "akış yok" çizgilere binmez.
        for (const name of ['depodaki hortum kolu', 'zikzak kesik', 'yüzey çizgisi', 'düzey çizgisi']) {
          const o = list.find((x) => x.name === name)!;
          expect([o.only, o.except], name).toEqual([undefined, undefined]);
        }
        const arm = list.find((x) => x.name === 'depodaki hortum kolu')!.box;
        expect(arm.left).toBeLessThanOrEqual(px(wl, WORLD.intakeX) - hoseWidth(wl) / 2);
        expect(arm.right).toBeGreaterThanOrEqual(px(wl, WORLD.intakeX) + hoseWidth(wl) / 2);
        expect([arm.top, arm.bottom]).toEqual([py(wl, crest), py(wl, WORLD.intakeZ)]);
      }
    }
    // Engellerin yeri: yerleşen yazılar, çizimin bağımsız hesaplanan kesikli çizgilerine (±1 px) binmez.
    // Yüzey çizgisi z = 0'da deponun sol çeperinden sağ paya; düzey çizgisi z = −h'de sol çeperden iniş
    // kolunun 6 px soluna uzanır. Bantlar engel listesinden okunmaz.
    const found: string[] = [];
    for (const width of WIDTHS) {
      const wl = layoutAt(width);
      const left = wl.ox - wl.tankWidth * wl.scale;
      const surface = { left, right: wl.ox + WORLD.rightRoom * wl.scale - 4, top: py(wl, 0) - 1, bottom: py(wl, 0) + 1 };
      for (const { crest, drop } of STATES) {
        const level = { left, right: wl.ox + WORLD.downX * wl.scale - 6, top: py(wl, -drop) - 1, bottom: py(wl, -drop) + 1 };
        for (const locked of [false, true]) {
          for (const { id, box } of placeLabels(wl, stateOf(crest, drop, locked), dejavuMeasure)) {
            for (const [name, band] of [['yüzey', surface], ['düzey', level]] as const) {
              const over = box.left < band.right && box.right > band.left && box.top < band.bottom && box.bottom > band.top;
              if (over) found.push(`${width}px H ${crest} h ${drop}${locked ? ' kilitli' : ''}: ${id} × ${name} çizgisi`);
            }
          }
        }
      }
    }
    expect(found.slice(0, 20)).toEqual([]);
  });

  it('telefonda (390 px) ve geniş ekranda h yazısı depo içinde, ölçü çubuğunun yanında kalır', () => {
    for (const width of [332, 842]) {
      const l = layoutAt(width);
      for (const crest of [2, 8]) {
        for (const drop of [0.5, 1, 2.5]) {
          const label = placeLabels(l, stateOf(crest, drop), dejavuMeasure).find((p) => p.id === 'drop')!;
          expect(label.box.left, `${width} ${crest} ${drop}`).toBeGreaterThan(dropBarX(l));
          expect(label.box.right, `${width} ${crest} ${drop}`).toBeLessThan(px(l, 0));
        }
      }
    }
  });

  it('sınıra yakınken "tepe: … kPa" kırmızı çizgiye binmez; h yazısı zikzaktan ve hortum kolundan kaçar', () => {
    for (const width of WIDTHS) {
      const l = layoutAt(width);
      for (const { crest, drop } of STATES.filter((s) => siphonRegion(siphonSim.solve(s)) === 'nearLimit')) {
        const s = stateOf(crest, drop);
        const label = placeLabels(l, s, dejavuMeasure).find((p) => p.id === 'pCrest')!;
        const y = py(l, s.ceiling);
        const clear = label.box.bottom <= y - CEILING_CLEARANCE || label.box.top >= y + CEILING_CLEARANCE;
        expect(clear, `${width} H ${crest} h ${drop}`).toBe(true);
      }
      for (const drop of DROPS.filter((d) => d > 0)) {
        const s = stateOf(2, drop);
        const label = placeLabels(l, s, dejavuMeasure).find((p) => p.id === 'drop')!;
        const x = breakX(l);
        const arm = px(l, WORLD.intakeX);
        const crossesBreak = label.box.left < x + BREAK_HALF && label.box.right > x - BREAK_HALF && label.box.bottom > breakTop(l);
        const crossesArm = label.box.left < arm + hoseWidth(l) / 2 && label.box.right > arm - hoseWidth(l) / 2 && label.box.top < py(l, WORLD.intakeZ);
        expect(crossesBreak || crossesArm, `${width} h ${drop}`).toBe(false);
      }
    }
  });

  it('tavan yazısı: geniş ekranda "buhar basıncı sınırı", dar ekranda "buhar basıncı" (T20)', () => {
    const text = (width: number, crest: number) => placeLabels(layoutAt(width), stateOf(crest, 1), dejavuMeasure).find((p) => p.id === 'ceiling')?.text;
    for (const crest of [2, 8, 9.5]) {
      expect(text(842, crest)).toBe('buhar basıncı sınırı');
      expect(text(518, crest)).toBe('buhar basıncı');
      expect(text(332, crest)).toBe('buhar basıncı');
    }
    for (const width of WIDTHS) {
      for (const { crest, drop } of STATES) {
        for (const label of placeLabels(layoutAt(width), stateOf(crest, drop), dejavuMeasure)) expect(label.text).not.toContain('çıkamaz');
      }
    }
  });

  it('yazılar tepe ve çıkış tutamaçlarına ve kesikli düzey çizgisine 2 px payla değmez (ürünün engel listesinden bağımsız), üç ölçüde', () => {
    const failures: string[] = [];
    for (const width of WIDTHS) {
      const l = layoutAt(width);
      for (const { crest, drop } of STATES) {
        const y = py(l, -drop);
        const forbidden = [
          ...[crestHandle(l, crest), outletHandle(l, drop)].map((c, i) => ({
            name: i === 0 ? 'tepe tutamacı' : 'çıkış tutamacı',
            box: { left: c.x - HANDLE_R, right: c.x + HANDLE_R, top: c.y - HANDLE_R, bottom: c.y + HANDLE_R },
          })),
          { name: 'düzey çizgisi', box: { left: tankLeft(l), right: px(l, WORLD.downX) - 6, top: y - 1, bottom: y + 1 } },
        ];
        for (const measure of [dejavuMeasure, narrowMeasure, wideSpacingMeasure])
          for (const { id, box } of placeLabels(l, stateOf(crest, drop), measure))
            for (const o of forbidden) if (overlaps(box, o.box, 2)) failures.push(`${width}px H ${crest} h ${drop}: ${id} × ${o.name}`);
      }
    }
    expect(failures.slice(0, 20)).toEqual([]);
  });

  it('kilitliyken hız yazıları yoktur (kapının cevabı); tutamaçlar engel değildir', () => {
    const failures: string[] = [];
    for (const width of WIDTHS) {
      const l = layoutAt(width);
      for (const { crest, drop } of STATES) {
        const where = `${width}px H ${crest} h ${drop} kilitli`;
        const ids = placeLabels(l, stateOf(crest, drop, true), dejavuMeasure).map((p) => p.id);
        for (const id of ['vHole', 'vSiphon'] as const) if (ids.includes(id)) failures.push(`${where}: ${id} yerleştirildi (yerleşenler: ${ids.join(', ')})`);
        for (const { text } of draw(width, crest, drop, true).recording.texts) {
          if (/m\/s|V = /.test(text)) failures.push(`${where}: hız yazısı "${text}" çizildi`);
        }
      }
    }
    expect(failures.slice(0, 20)).toEqual([]);
    expect(obstacles(layoutAt(332), stateOf(2, 1, true)).map((o) => o.name)).not.toContain('tepe tutamacı');
  });

  it('tuvale yazılan değerler tablonun metnidir (her ızgara durumu)', () => {
    for (const { crest, drop } of STATES) {
      const q = siphonSim.solve({ crest, drop });
      const region = siphonRegion(q);
      const { recording } = draw(332, crest, drop);
      const texts = recording.texts.map((t) => t.text);
      const expected = [`tepe: ${siphonText(q, 'pCrest')}`];
      if (region !== 'noFlow') expected.push(siphonText(q, 'vHole'), 'buhar basıncı');
      if (region === 'flowing' || region === 'nearLimit') expected.push(siphonText(q, 'vSiphon'));
      if (region === 'invalid') expected.push('V = —');
      if (drop > 0) expected.push(`h = ${siphonText(q, 'drop')}`);
      else expected.push('akış yok', 'akış yok');
      expect(texts.sort(), `H ${crest} h ${drop}`).toEqual(expected.sort());
    }
    // Örnekler, tablonun gösterdiği biçimiyle
    const at = (crest: number, drop: number) => draw(332, crest, drop).recording.texts.map((t) => t.text.replace(/\u202f/g, ' '));
    expect(at(8, 1)).toEqual(expect.arrayContaining(['4,43 m/s', 'tepe: 13,0 kPa', 'h = 1,0 m']));
    expect(at(2, 1)).toEqual(expect.arrayContaining(['tepe: 71,9 kPa']));
    expect(at(8.4, 1)).toEqual(expect.arrayContaining(['tepe: 9,1 kPa']));
    expect(at(9.5, 1)).toEqual(expect.arrayContaining(['tepe: —', 'V = —', '4,43 m/s']));
    expect(at(2, -0.3)).toEqual(expect.arrayContaining(['tepe: —', 'akış yok']));
  });

  it('"akış yok" yazısı suyun üstüne binmez', () => {
    for (const width of WIDTHS) {
      const l = layoutAt(width);
      const water = { left: px(l, -l.tankWidth), right: px(l, 0), top: py(l, 0), bottom: py(l, WORLD.tankBottom) };
      for (const drop of DROPS.filter((d) => d <= 0)) {
        for (const crest of [1, 5, 10]) {
          const labels = placeLabels(l, stateOf(crest, drop), dejavuMeasure).filter((p) => p.id.startsWith('noFlow'));
          expect(labels).toHaveLength(2);
          for (const { box, id } of labels) {
            const over = box.left < water.right && box.right > water.left && box.bottom > water.top && box.top < water.bottom;
            expect(over, `${width} ${drop} ${id}`).toBe(false);
          }
        }
      }
    }
  });
});

describe('sifon görünümünün ekran okuyucu metinleri (T26)', () => {
  it('h ≤ 0 iken eksi işaretli derinlik okunmaz', () => {
    expect(holePlace(1)).toBe('yüzeyin 1,0\u202fm altında');
    expect(holePlace(0)).toBe('yüzey düzeyinde');
    expect(holePlace(-0.5)).toBe('yüzeyin 0,5\u202fm üstünde');
    expect(holePlace(-0.30000000000000004)).toBe('yüzeyin 0,3\u202fm üstünde');
    for (const drop of DROPS) {
      const label = stageLabel(siphonSim.solve({ crest: 2, drop }));
      expect(label, `${drop}`).not.toMatch(/[−-]\d/);
      expect(label).toContain(holePlace(drop));
    }
  });

  it('h kaydırıcısının değer metni de sözle: "yüzeyin 0,5 m üstünde", eksi işaret yok', () => {
    const param = siphonSim.params.find((p) => p.id === 'drop') as NumberParam;
    expect(param.valueText).toBeDefined();
    expect(param.valueText!(-0.5)).toBe('yüzeyin 0,5\u202fm üstünde');
    expect(param.valueText!(0)).toBe('yüzey düzeyinde');
    expect(param.valueText!(1)).toBe('yüzeyin 1,0\u202fm altında');
    for (const drop of DROPS) expect(param.valueText!(drop), `${drop}`).not.toMatch(/[−-]\d/);
    // Tepe kaydırıcısı işaretsizdir: sayı ve birim okunur.
    expect((siphonSim.params.find((p) => p.id === 'crest') as NumberParam).valueText).toBeUndefined();
  });

  it('özet bölgeyi söyler; sınıra yakınken "tepe buhar basıncı sınırına yakın"', () => {
    const summary = (crest: number, drop: number) => summaryText(siphonSim.solve({ crest, drop })).replace(/\u202f/g, ' ');
    expect(summary(2, 1)).toBe('Delikten ve sifondan çıkış hızı 4,43 m/s; tepede mutlak basınç 71,9 kPa.');
    expect(summary(8.4, 1)).toBe(
      'Delikten ve sifondan çıkış hızı 4,43 m/s; tepede mutlak basınç 9,1 kPa. Uyarı: tepe buhar basıncı sınırına yakın.',
    );
    expect(summary(9.5, 1)).toBe('Delikten çıkış hızı 4,43 m/s; sifon için model geçerli değil: tepe buhar basıncına iniyor.');
    expect(summary(2, -0.3)).toBe('Akış yok: çıkış yüzeyden aşağıda değil.');
    for (const { crest, drop } of STATES) {
      const q = siphonSim.solve({ crest, drop });
      expect(summaryText(q).includes('sınırına yakın'), `${crest} ${drop}`).toBe(q.nearLimit === true);
      expect(summaryText(q)).not.toContain('—');
    }
  });
});
