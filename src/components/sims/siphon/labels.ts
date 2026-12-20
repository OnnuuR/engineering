import type { SiphonRegion } from '@/lib/physics/siphon';
import { overlaps, type Box, type Measure } from '../shared/canvas';
import {
  BREAK_HALF,
  HANDLE_R,
  WORLD,
  breakTop,
  breakX,
  crestHandle,
  crestMid,
  dropBarX,
  holeX,
  hoseWidth,
  nozzleX,
  outletHandle,
  px,
  py,
  tankLeft,
  type Layout,
} from './geometry';

/**
 * Tuval yazılarının yerleşimi (saf): hangi yazı, nerede, hangi kutuda. Yazı genişliği dışarıdan
 * verilen ölçüyle bulunur (tarayıcıda `measureText`, testte yaklaşık genişlik). Her yazının aday
 * yerleri sırayla denenir; engellerle (`obstacles`) ve önce yerleşen yazılarla çakışmayan ilk yer
 * seçilir. Birim testi aynı engellerle ızgaranın her durumunu dört genişlikte sınar.
 */
export interface LabelState {
  drop: number;
  crest: number;
  /** Tepe basıncının buhar basıncına indiği yükseklik [m, yüzeyden] (tavan çizgisi) */
  ceiling: number;
  region: SiphonRegion;
  /** Tahmin kapısı kapalı: hız yazıları (kapının cevabı) yazılmaz. */
  locked: boolean;
  vHoleText: string;
  vSiphonText: string;
  /** Tepede mutlak basınç, biçimlenmiş; akış yoksa ya da geçersizse "—" */
  pCrestText: string;
  dropText: string;
}

export type Tone = 'pale' | 'dynamic' | 'text' | 'muted' | 'warn' | 'bad';

export interface Placed {
  id: string;
  text: string;
  /** Yazının çapası ve hizası (tuvaldeki `textAlign`, `textBaseline = middle`) */
  x: number;
  y: number;
  align: 'left' | 'right' | 'center';
  size: number;
  bold: boolean;
  tone: Tone;
  box: Box;
}

/** Tavan çizgisinin yazılardan uzak tutulduğu pay [px] (T25). */
export const CEILING_CLEARANCE = 4;

/** Akış yokken tavan çizgisi çizilmez: hortum dolu değildir. */
export const hasCeiling = (region: SiphonRegion): boolean => region !== 'noFlow';

interface Candidate {
  x: number;
  y: number;
  align: Placed['align'];
}

/** Yazının kutusu: yazı boyunun 0,62 katı yukarı ve aşağı (aksanlı büyük harf ve alt uzantı dahil). */
function boxOf(c: Candidate, width: number, size: number): Box {
  const left = c.align === 'left' ? c.x : c.align === 'right' ? c.x - width : c.x - width / 2;
  return { left, right: left + width, top: c.y - size * 0.62, bottom: c.y + size * 0.62 };
}

const insideCanvas = (b: Box, l: Layout): boolean =>
  b.left >= 1 && b.right <= l.width - 1 && b.top >= 1 && b.bottom <= l.height - 1;

export interface Obstacle {
  name: string;
  box: Box;
  /** Yalnızca bu yazılar için engel (verilmezse hepsi). */
  only?: ReadonlyArray<string>;
  /** Bu yazılar için engel değil. */
  except?: ReadonlyArray<string>;
}

const appliesTo = (o: Obstacle, id: string) => (!o.only || o.only.includes(id)) && !o.except?.includes(id);

/**
 * Yazıların üstüne binmeyeceği her şey: tutamaçlar (kilit açıkken), tepe kıvrımı, dirsek ve ağız,
 * hortumun iki düşey kolu (depodaki kol dahil), zikzak kesik şeridi, kesikli yüzey ve düzey çizgileri ve
 * tavan çizgisi (±4 px; çizginin kendi yazısı çizgiye yalnızca değmez). "akış yok" yazıları için deponun
 * suyu da engeldir.
 */
export function obstacles(l: Layout, s: Pick<LabelState, 'crest' | 'drop' | 'locked' | 'ceiling' | 'region'>): Obstacle[] {
  const list: Obstacle[] = [];
  if (!s.locked) {
    for (const [name, c] of [
      ['tepe tutamacı', crestHandle(l, s.crest)],
      ['çıkış tutamacı', outletHandle(l, s.drop)],
    ] as const) {
      list.push({ name, box: { left: c.x - HANDLE_R, right: c.x + HANDLE_R, top: c.y - HANDLE_R, bottom: c.y + HANDLE_R } });
    }
  }
  const half = hoseWidth(l) / 2;
  const top = py(l, s.crest);
  const outY = py(l, -s.drop);
  const xa = px(l, WORLD.intakeX);
  const xb = px(l, WORLD.downX);
  list.push(
    { name: 'tepe kıvrımı', box: { left: xa - half, right: xb + half, top: top - half, bottom: top + half } },
    { name: 'dirsek ve ağız', box: { left: xb - half, right: nozzleX(l), top: outY - half, bottom: outY + half } },
    { name: 'depodaki hortum kolu', box: { left: xa - half, right: xa + half, top, bottom: py(l, WORLD.intakeZ) } },
    { name: 'iniş kolu', box: { left: xb - half, right: xb + half, top, bottom: outY } },
  );
  const bx = breakX(l);
  list.push({
    name: 'zikzak kesik',
    box: { left: bx - BREAK_HALF, right: bx + BREAK_HALF, top: breakTop(l), bottom: py(l, WORLD.tankBottom) + 6 },
  });
  // Kesikli yüzey çizgisi (h ve H buradan ölçülür) ve delikle ağzı bağlayan kesikli düzey çizgisi.
  const surface = py(l, 0);
  list.push(
    { name: 'yüzey çizgisi', box: { left: tankLeft(l), right: px(l, WORLD.rightRoom) - 4, top: surface - 1, bottom: surface + 1 } },
    { name: 'düzey çizgisi', box: { left: tankLeft(l), right: px(l, WORLD.downX) - 6, top: outY - 1, bottom: outY + 1 } },
  );
  if (hasCeiling(s.region)) {
    const y = py(l, s.ceiling);
    list.push(
      {
        name: 'tavan çizgisi',
        box: { left: 0, right: l.width, top: y - CEILING_CLEARANCE, bottom: y + CEILING_CLEARANCE },
        except: ['ceiling'],
      },
      { name: 'tavan çizgisinin kendisi', box: { left: 0, right: l.width, top: y - 1, bottom: y + 1 } },
    );
  }
  list.push({
    name: 'su',
    box: { left: tankLeft(l), right: px(l, 0), top: py(l, 0), bottom: py(l, WORLD.tankBottom) },
    only: ['noFlowHole', 'noFlowSiphon'],
  });
  return list;
}

export function placeLabels(l: Layout, s: LabelState, measure: Measure): Placed[] {
  const size = l.compact ? 11 : 12;
  const small = l.compact ? 10 : 11;
  const placed: Placed[] = [];
  const blocks = obstacles(l, s);
  const flowing = s.region !== 'noFlow';
  const running = s.region === 'flowing' || s.region === 'nearLimit';

  /**
   * Yazıyı ilk boş adaya koyar. Hiçbiri boş değilse ve `fallback` verilmişse aynı adayları bir punto
   * küçük yazıyla dener (geniş metin aralığında dar sahne); o da olmazsa ilk adaya, asıl boyutla.
   */
  const put = (
    id: string,
    text: string,
    tone: Tone,
    candidates: Candidate[],
    opts: { size?: number; bold?: boolean; fallback?: number } = {},
  ) => {
    const bold = opts.bold ?? false;
    const free = (b: Box) =>
      insideCanvas(b, l) &&
      !blocks.some((o) => appliesTo(o, id) && overlaps(b, o.box, 2)) &&
      !placed.some((p) => overlaps(b, p.box, 3));
    const sizes = [opts.size ?? size, ...(opts.fallback === undefined ? [] : [opts.fallback])];
    for (const fs of sizes) {
      const width = measure(text, fs, bold ? 700 : 400);
      const chosen = candidates.find((c) => free(boxOf(c, width, fs)));
      if (chosen) {
        placed.push({ id, text, ...chosen, size: fs, bold, tone, box: boxOf(chosen, width, fs) });
        return;
      }
    }
    const fs = sizes[0]!;
    const first = candidates[0]!;
    placed.push({ id, text, ...first, size: fs, bold, tone, box: boxOf(first, measure(text, fs, bold ? 700 : 400), fs) });
  };

  const holeY = py(l, -s.drop);
  const hx = holeX(l);
  const nx = nozzleX(l);
  const crestY = py(l, s.crest);
  const mid = crestMid(l, s.crest);
  const surfaceY = py(l, 0);
  /** Depodaki hortum kolunun solundan 5 px: sağa hizalı yazıların bittiği yer. */
  const armLeft = px(l, WORLD.intakeX) - hoseWidth(l) / 2 - 5;

  // Tavan çizgisinin yazısı: çizginin hemen üstünde ya da altında, önce solda.
  if (hasCeiling(s.region)) {
    const ly = py(l, s.ceiling);
    const xl = px(l, -l.tankWidth - WORLD.leftRoom + 0.15);
    put('ceiling', l.compact ? 'buhar basıncı' : 'buhar basıncı sınırı', 'bad', [
      { x: xl, y: ly - 10, align: 'left' },
      { x: xl, y: ly + 10, align: 'left' },
      { x: l.width - 4, y: ly - 10, align: 'right' },
      { x: l.width - 4, y: ly + 10, align: 'right' },
      // Geniş metin aralığında, tepe çizginin üstündeyken: kıvrımın üstünden ya da altından geçer.
      { x: l.width - 4, y: ly - 16, align: 'right' },
      { x: l.width - 4, y: ly + 16, align: 'right' },
    ], { size: small, fallback: small - 1 });
  }

  // Tepedeki basınç: tepe kıvrımının sağında; dar sahnede ya da çizgiye binecekse kıvrımın üstünde,
  // altında ya da tutamacın solunda.
  {
    const x = px(l, WORLD.downX) + 12;
    const handle = crestHandle(l, s.crest);
    const beside = handle.x - HANDLE_R - 6;
    // Tavan çizgisinin boşluğu ile kıvrımın üst kenarı arasındaki şeridin ortası.
    const strip = hasCeiling(s.region) ? (py(l, s.ceiling) + CEILING_CLEARANCE + crestY - hoseWidth(l) / 2) / 2 : crestY - 15;
    put('pCrest', `tepe: ${s.pCrestText}`, s.region === 'nearLimit' ? 'warn' : running ? 'text' : 'muted', [
      { x, y: crestY, align: 'left' },
      { x, y: crestY + 18, align: 'left' },
      { x: mid.x, y: crestY - 24, align: 'center' },
      { x: l.width - 3, y: crestY - 18, align: 'right' },
      { x: l.width - 3, y: crestY + 18, align: 'right' },
      { x: beside, y: crestY, align: 'right' },
      { x: beside, y: crestY + 18, align: 'right' },
      { x: l.width - 3, y: crestY + 34, align: 'right' },
      { x: mid.x, y: crestY - 40, align: 'center' },
      // Geniş metin aralığında (WCAG 1.4.12) dar sahnede: tutamacın altında, depodaki kolun solunda
      // biter; ya da sağa yaslı, tavan çizgisi ile kıvrım arasındaki dar şeritte.
      { x: armLeft, y: crestY + 30, align: 'right' },
      { x: l.width - 3, y: strip, align: 'right' },
    ], { bold: running, fallback: small });
  }

  // Hızlar jetlerin üstünde (kilitliyken yok: kapının cevabıdır).
  if (!s.locked && flowing) {
    put('vHole', s.vHoleText, 'pale', [
      { x: hx - 8, y: holeY - 12, align: 'right' },
      { x: hx - 8, y: holeY - 26, align: 'right' },
      { x: hx - 8, y: holeY + 24, align: 'right' },
    ]);
  }
  if (!s.locked && flowing) {
    put('vSiphon', running ? s.vSiphonText : `V = ${s.vSiphonText}`, running ? 'pale' : 'muted', [
      { x: nx + 6, y: holeY - 12, align: 'left' },
      { x: nx + 6, y: holeY - 26, align: 'left' },
      { x: nx + 6, y: holeY + 24, align: 'left' },
    ]);
  }

  if (s.drop > 0) {
    // h: depo içinde ölçü çubuğunun sağında; dar depoda zikzağa ya da hortum koluna binecekse
    // deponun solundaki boşluğa, yüzey hizasının üstüne kaçar.
    const dx = dropBarX(l);
    const wl = tankLeft(l);
    put('drop', `h = ${s.dropText}`, 'dynamic', [
      { x: dx + 6, y: py(l, -s.drop / 2), align: 'left' },
      { x: dx + 6, y: holeY + 11, align: 'left' },
      { x: wl - 8, y: surfaceY - 9, align: 'right' },
      { x: wl - 8, y: py(l, -s.drop / 2), align: 'right' },
      { x: wl - 8, y: py(l, WORLD.rim) - 12, align: 'right' },
      { x: wl + 2, y: py(l, WORLD.rim) - 12, align: 'left' },
      // Geniş metin aralığında (WCAG 1.4.12) dar sahnede: deponun ağzının üstünde ya da (alçak tepede)
      // tepe tutamacının üstünde, depodaki kolun solunda biter; o da olmazsa tuvalin sol kenarında.
      { x: armLeft, y: py(l, WORLD.rim) - 16, align: 'right' },
      { x: armLeft, y: crestY - 26, align: 'right' },
      { x: 3, y: py(l, WORLD.rim) - 12, align: 'left' },
      { x: 3, y: py(l, WORLD.rim) - 30, align: 'left' },
    ], { bold: true, fallback: small });
  } else {
    // Akış yok: yazı suyun ve kesikli yüzey çizgisinin üstüne binmez; deliğin solunda ve ağzın sağında.
    const beside = (x: number, align: Placed['align']): Candidate[] =>
      [0, -14, 14, 22, -28].map((dy) => ({ x, y: holeY + dy, align }));
    put('noFlowHole', 'akış yok', 'warn', beside(hx - 8, 'right'));
    put('noFlowSiphon', 'akış yok', 'warn', beside(nx + 6, 'left'));
  }
  return placed;
}

/**
 * Yerleşmiş yazıların sorunları (test ve denetim için): tuvalden taşan yazı, birbirine binen iki
 * yazı, bir engele binen yazı. Boş dizi: sorun yok.
 */
export function collisions(l: Layout, s: LabelState, labels: ReadonlyArray<Placed>): string[] {
  const found: string[] = [];
  const blocks = obstacles(l, s);
  for (const [i, a] of labels.entries()) {
    if (!insideCanvas(a.box, l)) found.push(`${a.id} tuvalin dışında`);
    for (const b of labels.slice(i + 1)) if (overlaps(a.box, b.box, 0)) found.push(`${a.id} × ${b.id}`);
    for (const o of blocks) if (appliesTo(o, a.id) && overlaps(a.box, o.box, 0)) found.push(`${a.id} × ${o.name}`);
  }
  return found;
}
