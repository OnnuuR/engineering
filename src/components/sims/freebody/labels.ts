import type { Box, Measure } from '../shared/canvas';
import { SIGN, type Body, type ForceMark, type Layout, type MarkId } from './geometry';

/** Çizimdeki yazıların yeri: saf işlev. Yazı ölçüsü dışarıdan gelir (tarayıcıda gerçek, testte sabit tablo). */
export const LABEL_SIZE = 14;
/** Alt indis: 12 px sınırının altına inmez */
export const SUB_SIZE = 12;
export const CAPTION_SIZE = 13;

export interface Label {
  id: MarkId | 'scene' | 'diagram';
  /** Simge ve alt indisi; başlıklarda `text` bütün yazıdır */
  text: string;
  sub: string;
  /** Simgeden sonraki değer ("340 N") ya da boş */
  value: string;
  x: number;
  y: number;
  width: number;
  size: number;
}

const SYMBOL: Record<MarkId, readonly [string, string]> = {
  ax: ['A', 'x'], ay: ['A', 'y'], m: ['M', ''], t: ['T', ''], p: ['P', ''], pUp: ['P', ''], g: ['G', ''], w: ['W', ''],
};

/** Yazının kutusu: taban çizgisinin üstünde büyük harf boyu, altında alt indis payı. */
export const labelBox = ({ x, y, width, size }: Label): Box => ({ left: x, right: x + width, top: y - size * 0.76, bottom: y + size * 0.24 });

export function placeLabels(l: Layout, body: Body, newtons: (n: number) => string, measure: Measure): Label[] {
  const out: Label[] = [];
  const at = (id: MarkId): ForceMark | undefined => body.marks.find((m) => m.id === id);
  const make = (m: ForceMark): Omit<Label, 'x' | 'y'> => {
    const [text, sub] = SYMBOL[m.id];
    const value = m.value === null || m.id === 'w' || m.id === 'pUp' ? '' : newtons(m.value);
    const width = measure(text, LABEL_SIZE, 700) + (sub ? measure(sub, SUB_SIZE, 700) : 0) + (value ? measure(` ${value}`, LABEL_SIZE, 700) : 0);
    return { id: m.id, text, sub, value, width, size: LABEL_SIZE };
  };
  const right = (m: ForceMark, edge: number, y: number) => out.push({ ...make(m), x: edge - make(m).width, y });
  const left = (m: ForceMark, edge: number, y: number) => out.push({ ...make(m), x: edge, y });
  const { a, b, c, h } = body;

  const ax = at('ax');
  if (ax) right(ax, a.x - 5, a.y + 21);
  const ay = at('ay');
  if (ay) right(ay, a.x - 8, a.y - Math.max(12, Math.min(38, ay.length - 8)));
  const moment = at('m');
  // Yayın sağında; tabelanın yukarı oku oraya gelirse (yanlış seçim, tabela mafsala yakın) kolun altında.
  const below = h.x - a.x <= 50;
  if (moment) left(moment, a.x + (below ? 2 : 28), a.y + (below ? 28 : -14));

  const t = at('t');
  if (t) {
    const w = make(t).width;
    if (t.ux === 0) left(t, b.x - w / 2, b.y - t.length - 8);
    else if (t.uy === 0) left(t, b.x - 4, t.at.y - 10);
    else {
      // Halat okunun sağ üstü: yazının sol alt köşesi okun üstünde kalacak kadar yukarı.
      const edge = Math.min(b.x + 14, l.width - 6);
      const slope = Math.abs(t.uy / t.ux);
      right(t, edge, b.y - Math.max(22, (b.x - (edge - w) + 14) * slope));
    }
  }

  // Tabelanın oku ve (yanlış seçimde) yanındaki W: P okun sağında, sığmazsa solunda; W okunun altında.
  const p = at('p');
  const w = at('w');
  const g = at('g');
  /** G yazısının satırı; P yazısı hep onun altındadır (kol eğikken de). */
  const gLine = c.y + 28 + Math.abs(body.turn) * 0.5;
  const foot = Math.max(h.y + 48, g ? gLine + 19 : 0);
  if (w) {
    left(w, w.at.x - make(w).width / 2, w.at.y + w.length + 14);
    if (p) right(p, h.x - 8, foot);
  } else if (p) {
    if (h.x + 8 + make(p).width <= l.width - 6) left(p, h.x + 8, foot);
    else right(p, h.x - 8, foot);
  }
  const up = at('pUp');
  if (up && !p) right(up, w ? h.x - 7 : h.x + make(up).width / 2, h.y + (w ? 46 : 28));

  // Ağırlığın oku kola üstten varır, adı kolun altındadır: tabelanın okundan uzağa kayar.
  if (g) {
    const width = make(g).width;
    const y = gLine;
    const near = (p ?? up) !== undefined && Math.abs(h.x - c.x) < width / 2 + 12;
    if (!near || !p) left(g, c.x - width / 2, near ? y + 18 : y);
    // Mafsal kesimi boşken ucun solu da boştur: bütünüyle inen kolda okun altına yer kalmaz.
    else if (h.x - 8 - width > (ax || ay || moment ? a.x - 2 : 6)) right(g, h.x - 8, y);
    else if (h.x + 6 + width < l.width - 1) left(g, h.x + 6, y);
    // Büyütülmüş harf aralığında iki yan da dar kalabilir: okun ucunun altı boştur.
    else left(g, h.x - width / 2, Math.min(p.at.y + p.length + 14, l.height - 5));
  }
  return out;
}

/** İki resmin adı. Diyagramınki kol çekilmeye başlayınca yazılır. */
export function captions(l: Layout, moved: boolean, measure: Measure): Label[] {
  const make = (id: 'scene' | 'diagram', text: string) => ({ id, text, sub: '', value: '', width: measure(text, CAPTION_SIZE, 400), size: CAPTION_SIZE });
  const scene = make('scene', 'gerçek sahne');
  const diagram = make('diagram', 'diyagram');
  const out: Label[] = [{ ...scene, x: l.compact ? l.width - 10 - scene.width : l.scene.x + 14, y: l.compact ? 20 : 24 }];
  if (moved) out.push({ ...diagram, x: l.compact ? 8 : l.width - 14 - diagram.width, y: l.compact ? l.body.y - 64 : 24 });
  return out;
}

export const signBox = (hx: number, top: number): Box => ({ left: hx - SIGN.width / 2, right: hx + SIGN.width / 2, top, bottom: top + SIGN.height });
