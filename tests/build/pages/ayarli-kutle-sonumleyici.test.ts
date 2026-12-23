import { describe, expect, it } from 'vitest';
import { readoutRows } from '@/components/sims/tmd/text';
import { evaluateConditions } from '@/lib/sim/conditions';
import { getSim } from '@/lib/sim/registry';
import type { SimParams } from '@/lib/sim/types';
import { loadConcepts, stringsIn } from '../support/content';
import { comma, gridOf } from '../support/page';

/**
 * Ayarlı Kütle Sönümleyici sayfasına özgü iddialar: çekirdek cümleleri, kapı, görevler, hazır ayarlar, quiz, kartlar,
 * çözümlü örnek ve Derinleş'in sayıları, ulaşılabilen bütün durumların modeline karşı. Beklenen değerler burada iki
 * denklemin doğrudan çözümünden (`respond`) gelir, ürünün işlevinden değil. Ortak kurallar `content.test.ts`tedir.
 */
const concept = loadConcepts().find((entry) => entry.data.canonical_id === 'me.vibrations.forced.tuned-mass-damper')!;
const config = concept.data.sim!;
const sim = getSim(config.component);
const squash = (text: string) => text.replace(/\s+/g, ' ').trim();
const sentencesOf = (text: string) => squash(text.replaceAll('**', '')).split(/(?<=[.!?])\s+(?=[\p{Lu}\dμm]|r[ ,])/u).filter(Boolean);
const near = (a: number, b: number, tolerance = 1e-9) => Math.abs(a - b) <= tolerance * Math.max(1, Math.abs(b));

type Link = 'none' | 'locked' | 'free';
type State = { link: Link; f: number; r: number };
const defaults = sim.normalize(config.defaults) as State;
const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, defaults) as State;
const controls = new Set([...config.primary, ...config.secondary]);
const grid = (id: 'f' | 'r'): number[] => (controls.has(id) ? gridOf(sim.range(id, defaults)) : [defaults[id]]);
const linkParam = sim.params.find((param) => param.id === 'link')!;
const LINKS = (linkParam.kind === 'choice' ? linkParam.options.map((option) => option.value) : []) as Link[];
const states: State[] = LINKS.flatMap((link) => grid('f').flatMap((f) => grid('r').map((r) => ({ link, f, r }))));

const [MU, Z1, Z2] = [0.02, 0.02, 0.086];
interface Reply { tower: number; block: number; towerLag: number; blockLag: number; pull: number; stroke: number }
/**
 * Elle: [K₁₁ K₁₂; K₁₂ K₂₂]·[X₁ X₂] = [1 0] karmaşık sistemi (m₁ = k₁ = F₀ = 1), Cramer ile. Gecikmeler derecedir;
 * çekiş, yay ile sönümleyicinin kuvvetidir; `stroke` bloğun kuleye göre genliğidir. `phi`, bloğun durduğu katın
 * tepedekinin kaç katı oynadığıdır (tepede 1): blok ancak o kadar hareket görür, çekiş kuleyi ancak o kadar etkiler.
 */
function respond({ link, f, r }: State, { mu = MU, z1 = Z1, z2 = Z2, phi = 1 } = {}): Reply {
  type C = [number, number];
  const mul = ([a, b]: C, [c, d]: C): C => [a * c - b * d, a * d + b * c];
  const sub = ([a, b]: C, [c, d]: C): C => [a - c, b - d];
  const div = (n: C, [c, d]: C): C => mul(n, [c / (c * c + d * d), -d / (c * c + d * d)]);
  const size = ([a, b]: C) => Math.hypot(a, b);
  const lag = ([a, b]: C) => ((Math.atan2(-b, a) * 180) / Math.PI + 360) % 360;
  if (link !== 'free') {
    const x = div([1, 0], [1 - (link === 'locked' ? 1 + mu : 1) * r * r, 2 * z1 * r]);
    const held = link === 'locked';
    return { tower: size(x), towerLag: lag(x), block: held ? size(x) : Number.NaN, blockLag: held ? lag(x) : Number.NaN, pull: held ? mu * r * r * size(x) : Number.NaN, stroke: 0 };
  }
  const bond: C = [mu * f * f, 2 * z2 * mu * f * r];
  const share: C = [phi * bond[0], phi * bond[1]];
  const k11: C = [1 - r * r + phi * share[0], 2 * z1 * r + phi * share[1]];
  const k22: C = [bond[0] - mu * r * r, bond[1]];
  const det = sub(mul(k11, k22), mul(share, share));
  const [x1, x2] = [div(k22, det), div(share, det)];
  const stroke = sub(x2, [phi * x1[0], phi * x1[1]]);
  return { tower: size(x1), towerLag: lag(x1), block: size(x2), blockLag: lag(x2), pull: size(mul(bond, stroke)), stroke: size(stroke) };
}
/** Aynı girdiyi bir kez hesaplar: cümle tablosu her durumu onlarca kez sorar. */
const once = <V>(compute: (key: string) => V) => {
  const known = new Map<string, V>();
  return (params: SimParams): V => {
    const key = JSON.stringify(params);
    if (!known.has(key)) known.set(key, compute(key));
    return known.get(key)!;
  };
};
const hand = once((key) => respond(JSON.parse(key) as State));
const at = (link: Link, f: number, r: number) => hand({ link, f, r });
/** Kaydırıcının frekanslarında kuleyi en çok sallayanı */
const worstOf = once((key) => {
  const { link, f } = JSON.parse(key) as State;
  return grid('r').map((r) => ({ r, ratio: at(link, f, r).tower })).reduce((a, b) => (b.ratio > a.ratio ? b : a));
});
/** Kulenin genlik eğrisinin tepeleri, ince ızgarada */
const topsOf = (link: Link, f: number, z2 = Z2) => {
  const y = Array.from({ length: 4001 }, (_, i) => respond({ link, f, r: 0.8 + i * 1e-4 }, { z2 }).tower);
  return y.flatMap((value, i) => (i > 0 && i < 4000 && value > y[i - 1]! && value >= y[i + 1]! ? [{ r: 0.8 + i * 1e-4, ratio: value }] : []));
};

const solved = once((key) => sim.solve(JSON.parse(key) as SimParams) as Record<string, number>);
const rows = once((key) => {
  const state = JSON.parse(key) as State;
  return new Map(readoutRows(sim.solve(state), state.link, false).map((entry) => [entry.id as string, squash(entry.value)]));
});
const row = (state: State, id: string): string => rows(state).get(id)!;
type Challenge = (typeof config.challenges)[number];
const [peak, timing] = config.challenges as [Challenge, Challenge];
const holds = (state: State, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...state, ...solved(state) });

const body = concept.body
  .trim()
  .split(/\n\s*\n/u)
  .map((paragraph) => paragraph.replace(/<Canli id="(\w+)" \/>/gu, '{$1}').replaceAll('**', ''));
const [bare, locked, tuned] = [at('none', 0.98, 1), at('locked', 0.98, 1), at('free', 0.98, 1)];

describe('Ayarlı Kütle Sönümleyici', () => {
  it('çekirdek süresi en çok 420 s', () => {
    expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
  });

  it('model elle çözülen denklemlerle her durumda aynıdır; sayfanın sabitleri simülasyonunkilerdir', () => {
    expect(states).toHaveLength(3 * 21 * 41);
    const wrong = states.filter((state) => {
      const [q, h] = [solved(state), hand(state)];
      const same = (a: number, b: number) => (Number.isNaN(b) ? Number.isNaN(a) : near(a, b));
      return !(
        same(q.tower!, h.tower) && same(q.block!, h.block) && same(q.pull!, h.pull) && same(q.lag!, h.blockLag) &&
        same(q.bare!, at('none', state.f, state.r).tower) && same(q.locked!, at('locked', state.f, state.r).tower) &&
        q.worst === solved({ ...state, r: q.worstR! }).tower && near(q.worst!, worstOf({ link: state.link, f: state.f }).ratio)
      );
    });
    expect(wrong).toEqual([]);
  });

  it('çekirdeğin her cümlesi, kapının açıklamaları, ipuçları ve görev cümleleri ulaşılabilen her durumda doğrudur', () => {
    type Check = (s: State) => boolean;
    const always: Check = () => true;
    const says = (value: number, digits: number, text: string) => comma(value, digits) === text;
    // Kapı: r = 1, kütle oranı %2 ve kulenin temposuna ayarlı blok; ayar, kaydırıcının değerleri içinde en iyisidir.
    const bestGrid = grid('f').reduce((a, b) => (worstOf({ link: 'free', f: b }).ratio < worstOf({ link: 'free', f: a }).ratio ? b : a));
    const gate: Check = () => shown.r === 1 && shown.link === 'free' && shown.f === bestGrid && MU === 0.02;
    const lockedNumbers: Check = (s) => gate(s) && says(locked.tower, 1, '22,4') && says(bare.tower, 1, '25,0');
    const tunedNumber: Check = (s) => gate(s) && says(tuned.tower, 1, '6,6');
    const opposite: Check = () => Math.abs(tuned.blockLag - 180) < 2 && tuned.block > 5 * tuned.tower;
    const pullNumber: Check = (s) => gate(s) && says(tuned.pull, 2, '0,74');
    const reads = (id: 'f' | 'r'): Check => (s) => solved(s)[id] === s[id] && sim.quantities[id]!.digits === 2;
    const static_: Check = () => near(respond({ link: 'none', f: 1, r: 1e-6 }).tower, 1, 1e-9);
    // Bloğun tek kaynağı kulenin hareketidir: X₂/X₁ yalnızca bağlantıya bağlıdır, kulenin sönümü değişince de aynı kalır.
    const drivenByTower: Check = (s) => {
      if (s.link !== 'free') return true;
      const other = respond(s, { z1: 0.2 });
      return near(other.block / other.tower, hand(s).block / hand(s).tower, 1e-9);
    };
    // Çekiş bloğun yanındadır: büyüklüğü μr²M₂'dir ve rüzgâr + çekiş, bloksuz kuleyi gerçekten bu genlikle sallar.
    const towardBlock: Check = (s) => {
      if (s.link === 'none') return true;
      const { pull, block, blockLag, tower } = hand(s);
      const a = (blockLag * Math.PI) / 180;
      return near(pull, MU * s.r ** 2 * block, 1e-9) && near(Math.hypot(1 + pull * Math.cos(a), pull * Math.sin(a)) * at('none', s.f, s.r).tower, tower, 1e-9);
    };
    const later: Check = ({ f }) => f >= 1.2 || at('free', f + 0.02, 1).blockLag < at('free', f, 1).blockLag || near(at('free', f + 0.02, 1).blockLag, at('free', f, 1).blockLag, 1e-6);
    const quarters: Check = () => Math.abs(tuned.towerLag - 90) < 5 && Math.abs(tuned.blockLag - tuned.towerLag - 90) < 5;
    const [oneTop, twoTops, sharpTops] = [topsOf('none', 0.98), topsOf('free', 0.98), topsOf('free', 0.98, 0)];
    const splits: Check = () => oneTop.length === 1 && twoTops.length === 2;
    const undamped: Check = () => sharpTops.length === 2 && sharpTops.every(({ ratio }) => ratio > 20);
    const constants: Check = () => near(respond(shown, { mu: 0.02, z1: 0.02, z2: 0.086 }).tower, solved(shown).tower!);
    const ridesAlong: Check = (s) => s.link !== 'locked' || (solved(s).block === solved(s).tower && hand(s).stroke === 0);
    const onlyFree: Check = (s) => s.link === 'free' || ['tower', 'block', 'pull', 'lag', 'worst'].every((id) => Object.is(solved(s)[id], solved({ ...s, f: 1.2 })[id]));
    // Koşul gereklidir: yalnızca doğal frekansa bakılsa en iyi ayar 0,98 değil 1,00 olurdu.
    const atNatural = grid('f').reduce((a, b) => (at('free', b, 1).tower < at('free', a, 1).tower ? b : a));
    const best: Check = () => says(1 / (1 + MU), 2, '0,98') && 1 / (1 + MU) < 1 && bestGrid === 0.98 && atNatural === 1;
    // Çekiş μr²M₂'dir: kütle yarılanınca aynı çekiş için genlik iki katı olmalıdır.
    const halfMass: Check = (s) => s.link === 'none' || near((MU / 2) * s.r ** 2 * (2 * hand(s).block), hand(s).pull, 1e-9);
    const atPeak: Check = (s) => holds(s, peak) === (s.link === 'free' && s.f === 0.98 && Math.round(10 * hand(s).tower) >= 73);
    const twoLow: Check = (s) =>
      !holds(s, peak) ||
      (says(worstOf({ link: 'free', f: 0.98 }).ratio, 1, '7,6') && row(s, 'worst').startsWith('7,6 ') && says(worstOf({ link: 'none', f: 1 }).ratio, 1, '25,0') &&
        twoTops.every(({ ratio }) => ratio < 8) && sharpTops.every(({ ratio }) => ratio > 20));
    const strongLate: Check = (s) => holds(s, timing) === (s.link === 'free' && s.r === 1 && Math.round(100 * hand(s).pull) >= 74 && Math.round(10 * hand(s).tower) > 100);
    const oneSide: Check = () =>
      grid('f').filter((f) => f < 0.98).every((f) => Math.round(100 * at('free', f, 1).pull) < 74) && grid('f').filter((f) => f >= 0.98).every((f) => Math.round(100 * at('free', f, 1).pull) >= 74);
    const mistimed: Check = (s) => !holds(s, timing) || (hand(s).pull > 0.735 && Math.abs(hand(s).blockLag - 180) > 20 && Math.abs(tuned.blockLag - 180) < 2);
    const table: ReadonlyArray<[string, Check]> = [
      ['Bazı yüksek kulelerin tepesinde, kulenin yanında küçücük kalan bir blok saklıdır.', always],
      ['Rüzgârda kule sallanırken bu blok ne işe yarar?', always],
      ['Rüzgâr bir kuleyi tam doğal frekansında iki yana itiyor.', gate],
      ['Tepesine, kütlesi kuleninkinin yüzde ikisi olan bir blok konacak: ya yerine kilitlenecek ya da kulenin temposuna ayarlı yay ve sönümleyiciyle rayda kayacak.', gate],
      ['Kule hangisiyle daha az sallanır?', always],
      ["Kilitli blok kuleyi yalnızca %2 ağırlaştırır: genlik oranı 22,4 olur, blok hiç yokken 25,0'dır.", lockedNumbers],
      ["Kayan blokla 6,6'ya iner.", tunedNumber],
      ["Kulenin genlik oranı 6,6'ya iner; kilitli blokla 22,4, blok hiç yokken 25,0'dır.", (s) => lockedNumbers(s) && tunedNumber(s)],
      ['Blok çok salınır ve kuleyi rüzgârın tersine çeker.', opposite],
      ["Blok hafiftir, ama kayınca kuleyi rüzgârın 0,74 katı kuvvetle çeker: kulenin genlik oranı 6,6'ya iner.", (s) => pullNumber(s) && tunedNumber(s)],
      ["Kilitli blokla 22,4'tür.", lockedNumbers],
      ['Rüzgâr, kulenin ardında bıraktığı girdaplarla onu bir sağa bir sola iter.', always],
      ['r, bu itişin frekansının kulenin doğal frekansına oranıdır.', reads('r')],
      ['Genlik oranı (kulede M₁, blokta M₂), salınımın genliğinin, aynı büyüklükte durgun bir kuvvetin kuleyi kaydıracağı yola oranıdır.', static_],
      ['Rüzgâr bloğa değmez; onu kulenin hareketi sallar.', drivenByTower],
      ['Blok hangi yana açılmışsa bağlantı kuleyi o yana çeker.', towardBlock],
      ['Bu çekiş kütleyle de genlikle de büyür: hafif blok ancak çok salınarak güçlü çeker.', (s) => towardBlock(s) && halfMass(s)],
      ['Çekişin zamanını ayar oranı belirler (f, şu an {f}): bloğun kendi frekansının kuleninkine oranı.', (s) => later(s) && reads('f')(s)],
      ["r = 1'de ayarlı blok kulenin, kule de rüzgârın yaklaşık çeyrek tur gerisindedir.", quarters],
      ['Ayarlı blokla kulenin genlik eğrisindeki tek tepenin yerini iki tepe alır.', splits],
      ["Yüksekliklerini bağlantının sönümü belirler: sönümleyici olmasa ikisi de 20'yi aşardı.", undamped],
      ["Kütle oranı 0,02; sönüm oranı kulede 0,02, bağlantıda 0,086'dır.", constants],
      ['Salınımlar abartılı çizilir.', always],
      // Kontrollerin altındaki ipuçları
      ['Serbest blok rayda kayar; onu kuleye yay ve sönümleyici bağlar.', always],
      ['Kilitli blok kuleyle birlikte gider.', ridesAlong],
      ['Bloğun kendi frekansı, kuleninkinin katı olarak.', always],
      ['Yalnızca serbest blokta etkilidir.', onlyFree],
      ['Rüzgârın frekansı, kulenin doğal frekansının katı olarak.', reads('r')],
      ['m₂ bloğun kütlesi, X₂ genliği, ω rüzgârın açısal frekansı, F₀ rüzgâr kuvvetinin genliğidir.', always],
      ['μ = m₂/m₁ kütle oranıdır.', always],
      ['Kalıcı rejimde geçerlidir.', always],
      ['Blok hangi yana açılmışsa kuleyi o yana çeker.', towardBlock],
      ['Ayar, çekişin zamanını belirler.', later],
      ['Çekiş, kütle ile genliğin çarpımıyla büyür: yarı kütleli blok, aynı çekiş için iki kat genlikle salınmalıdır.', halfMass],
      ["Bütün frekanslar hesaba katılınca en iyi ayar oranı 1/(1 + μ)'dür; μ = 0,02'de 0,98: bloğun kendi frekansı kuleninkinin hemen altındadır.", best],
      ['Hafif bir blok koca bir kulenin salınımını nasıl değiştirir?', always],
      ['Kendi kelimelerinle yaz.', always],
      ['Serbest blokta, ayar oranı 0,98 iken kuleyi en çok sallayan frekansı ara: M₁ en az 7,3 olsun.', atPeak],
      ['serbest, f = 0,98, M₁ ≥ 7,3', atPeak],
      ['Ayarlı blokta kulenin eğrisinin iki tepesi var; yüksek olanı ara.', () => twoTops[0]!.ratio >= 7.25 && twoTops[1]!.ratio < 7.3 && Math.max(...grid('r').filter((r) => r > 1).map((r) => at('free', 0.98, r).tower)) < 7.25],
      ['En kötü frekansta bile M₁ 7,6; bloksuz kulede tepe 25,0.', twoLow],
      ['Tek tepe ikiye bölündü; ikisini de alçak tutan, bağlantının sönümüdür.', twoLow],
      ["Frekans oranı 1,00 iken bloğun çekişi en az 0,74 kalsın, ama M₁ 10,0'ı geçsin.", strongLate],
      ['çekiş ≥ 0,74 ve M₁ > 10,0', strongLate],
      ["Ayar oranını 0,98'in iki yanında da dene: çekiş yalnızca bir yanda küçülmez.", oneSide],
      ["Blok yine güçlü çekiyor, ama faz açısı 180°'den uzak: çekiş rüzgâra tam zıt gelmiyor.", mistimed],
    ];
    const { predict } = concept.data;
    const core = [
      ...sentencesOf(concept.data.hook), ...sentencesOf(predict.prompt), ...predict.options.flatMap((option) => sentencesOf(option.feedback)),
      ...body.flatMap(sentencesOf), ...sim.params.flatMap((param) => sentencesOf(param.hint ?? '')),
      ...concept.data.formulas.filter((formula) => !formula.depth).flatMap((formula) => sentencesOf(formula.note ?? '')),
      ...concept.cards.sticky.flatMap((entry) => sentencesOf(entry.text)), ...sentencesOf(concept.cards.selfExplainPrompt),
      ...config.challenges.flatMap((c) => [c.goal, c.short ?? '', c.hint, c.success].flatMap(sentencesOf)),
    ];
    const checks = new Map(table);
    expect(core.filter((sentence) => !checks.has(sentence))).toEqual([]);
    expect([...checks.keys()].filter((sentence) => !core.includes(sentence))).toEqual([]);
    const wrong: string[] = [];
    for (const s of states) for (const [sentence, check] of table) if (!check(s)) wrong.push(`${JSON.stringify(s)}: ${sentence}`);
    expect(wrong.slice(0, 10)).toEqual([]);
  });

  it('kapının tek doğru seçeneği modelden: üç düzenek içinde kuleyi en az sallayan', () => {
    expect([defaults, shown]).toEqual([{ link: 'free', f: 0.8, r: 1 }, { link: 'free', f: 0.98, r: 1 }]);
    const [held, sliding] = [at('locked', shown.f, shown.r).tower, at(shown.link, shown.f, shown.r).tower];
    // İkisi arasındaki fark yoksa (%5) "fark etmez" doğru olurdu.
    const right = Math.abs(held - sliding) < 0.05 * held ? 'fark' : sliding < held ? 'kayan' : 'kilitli';
    expect(right).toBe('kayan');
    expect(concept.data.predict.options.map(({ id, label, correct }) => [id, squash(label), correct])).toEqual([
      ['kilitli', 'Kilitli blokla: ağırlığı kuleyi tutar', right === 'kilitli'],
      ['kayan', 'Kayan blokla: salınırken kuleyi çeker', right === 'kayan'],
      ['fark', 'Fark etmez: blok kuleye göre çok hafif', right === 'fark'],
    ]);
    const lengths = concept.data.predict.options.map(({ label }) => [...label].length);
    expect(Math.max(...lengths) - Math.min(...lengths)).toBeLessThanOrEqual(3);
  });

  it('kilitli kapının altındaki metin cevabı vermez', () => {
    const plain = [...body, ...concept.data.formulas.filter((entry) => !entry.depth).map((entry) => entry.note ?? ''), ...concept.cards.sticky.map((entry) => entry.text), concept.cards.selfExplainPrompt];
    const around = [...config.challenges.flatMap((c) => [c.goal, c.short ?? '', c.hint]), ...config.presets.map((preset) => preset.description ?? ''), ...sim.params.map((param) => param.hint ?? '')];
    for (const text of [...plain, ...around]) expect(squash(text)).not.toMatch(/az sallan|daha az|azal|durdur|zıt|tersine|kilitliyken|6,6|22,4|36,9|25,0/iu);
    for (const text of plain) expect(squash(text)).not.toMatch(/kilit|alçak|0,74/iu);
    // Canlı değer yalnızca ayar oranıdır; genlikler ve çekiş canlı yazılmaz.
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['f']);
    const gated = concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : []));
    expect(gated).toEqual(['tower-block-holds-by-weight']);
    expect(gated).not.toContain(concept.data.misconceptions[0]!.id);
    for (const entry of concept.misconceptions.filter(({ id }) => gated.includes(id))) for (const { text } of stringsIn(entry.data)) expect(squash(text)).not.toMatch(/kayan|serbest|ayar|kilit|az sallan|azal/iu);
  });

  it('görevler: ızgarada sayılı durum, açılıştan ve gösteri sonundan en az dört değer; tek adım yetmez, hazır ayar tamamlamaz', () => {
    const along = (id: 'f' | 'r', start: State, challenge: Challenge) => grid(id).filter((value) => holds(sim.normalize({ [id]: value }, start) as State, challenge));
    const upper = [1.14, 1.16, 1.18, 1.2];
    expect(along('r', shown, peak)).toEqual([0.92, 0.93, 0.94, 0.95]);
    expect(along('f', shown, timing)).toEqual(upper);
    expect(along('f', defaults, timing)).toEqual(upper);
    // Açılıştan ilk görev iki kontrol ister: önce ayar, sonra frekans.
    expect([along('f', defaults, peak), along('r', defaults, peak)]).toEqual([[], []]);
    expect(states.filter((s) => holds(s, peak))).toHaveLength(4);
    expect(states.filter((s) => holds(s, timing))).toHaveLength(4);
    for (const start of [defaults, shown]) {
      for (const challenge of config.challenges) {
        for (const [id, step] of [['f', 0.02], ['r', 0.01]] as const) for (const sign of [-1, 1]) expect(holds(sim.normalize({ [id]: start[id] + sign * step }, start) as State, challenge)).toBe(false);
        for (const link of LINKS) expect(holds({ ...start, link }, challenge)).toBe(false);
      }
    }
    // Ham koşul ile tablonun yazdığı değerler aynı kararı verir.
    const read = (s: State, id: string) => Number((/[\d,]+/.exec(row(s, id)) ?? ['NaN'])[0].replace(',', '.'));
    const mismatched = states.filter(
      (s) =>
        holds(s, peak) !== (s.link === 'free' && s.f === 0.98 && read(s, 'tower') >= 7.3) ||
        holds(s, timing) !== (s.r === 1 && read(s, 'pull') >= 0.74 && read(s, 'tower') > 10),
    );
    expect(mismatched).toEqual([]);
    const wrong = states.flatMap((s) => config.presets.flatMap((preset) => config.challenges.filter((challenge) => holds(sim.normalize(preset.values, s) as State, challenge)).map((c) => `${preset.id} ${c.id} ${JSON.stringify(s)}`)));
    expect(wrong).toEqual([]);
  });

  it('hazır ayarlar: üç düzenek, hepsi doğal frekansta; yalnızca ayarlı blok ayar oranını değiştirir, açıklama sonucu söylemez', () => {
    expect(config.presets.map(({ id, label, values, description }) => [id, label, values, squash(description!)])).toEqual([
      ['bloksuz', 'Bloksuz', { link: 'none', r: 1 }, 'Tepede blok yok; rüzgâr kulenin doğal frekansında.'],
      ['kilitli', 'Blok kilitli', { link: 'locked', r: 1 }, 'Blok kuleye sabit; rüzgâr kulenin doğal frekansında.'],
      ['ayarli', 'Ayarlı blok', { link: 'free', f: 0.98, r: 1 }, 'Serbest blok, ayar oranı 0,98; rüzgâr kulenin doğal frekansında.'],
    ]);
    const from: State = { link: 'free', f: 1.1, r: 0.85 };
    const reached = config.presets.map((preset) => sim.normalize(preset.values, from) as State);
    expect(reached.map((s) => [s.f, row(s, 'tower')])).toEqual([[1.1, comma(bare.tower, 1)], [1.1, comma(locked.tower, 1)], [0.98, comma(tuned.tower, 1)]]);
  });

  it('quiz: doğru seçenekler ve sayılar modelden; seçenekler benzer uzunlukta, doğru harf değişir, cevap metinde aynen yazmaz', () => {
    const quiz = concept.cards.quiz.map((item) => {
      if (item.type !== 'choice') throw new Error(`${item.id} seçmeli olmalı`);
      return { ...item, labels: item.options.map((option) => squash(option.label)), right: squash(item.options.find((option) => option.id === item.correct)!.label), why: squash(item.explanation), ask: squash(item.prompt) };
    });
    const [q1, q2, q3] = quiz as [(typeof quiz)[0], (typeof quiz)[0], (typeof quiz)[0]];
    // q1: blok yirmi kata sırayla konur; kule eğilen konsol gibi de, yüksekliğiyle orantılı da kaysa sonuç aynıdır. Soru çekişi
    // değil kulenin salınımını sorar: en güçlü çekiş tepede değildir, çünkü alttaki blok kuleyi az yatıştırır ve daha çok salınır.
    const floors = Array.from({ length: 20 }, (_, i) => (i + 1) / 20);
    const highest = (values: number[]) => floors[values.indexOf(Math.max(...values))]!;
    for (const shape of [(h: number) => (3 * h ** 2 - h ** 3) / 2, (h: number) => h]) {
      const replies = floors.map((h) => respond(shown, { phi: shape(h) }));
      const sways = replies.map(({ tower }) => tower);
      expect(sways.every((sway, i) => i === 0 || sway < sways[i - 1]!)).toBe(true);
      expect(q1.right.split(':')[0]).toBe(highest(sways.map((sway) => -sway)) === 1 ? 'En üst kata' : 'Orta kata');
      expect([highest(floors.map(shape)), highest(replies.map(({ pull }) => pull)) < 0.8]).toEqual([1, true]);
      // Çekişin kuleye etkisi, bulunduğu yerin oynadığı oranla çarpılır: aynı çekiş en çok oynayan yerde en etkilidir.
      replies.forEach(({ tower, pull, blockLag }, i) => {
        const phi = shape(floors[i]!);
        const a = (blockLag * Math.PI) / 180;
        expect((Math.hypot(1 + phi * pull * Math.cos(a), phi * pull * Math.sin(a)) * bare.tower) / tower).toBeCloseTo(1, 9);
        expect(respond(shown, { mu: MU * phi ** 2 }).tower / tower).toBeCloseTo(1, 9);
      });
      // Koşul gereklidir: doğal frekansın uzağında ayarlı blok, kuleyi tepedeyken orta kattakinden çok sallar.
      expect(respond({ ...shown, r: 0.9 }).tower).toBeGreaterThan(respond({ ...shown, r: 0.9 }, { phi: shape(0.5) }).tower);
    }
    expect(q1.ask).toBe('Doğal frekansında itilen kule, ayarlı blok hangi kata konursa en az sallanır?');
    expect(q1.labels).toEqual(['En üst kata: ağırlığı kuleyi aşağı bastırır', 'Orta kata: kulenin ağırlık merkezine yakındır', 'En üst kata: kulenin en çok oynadığı yerdir']);
    expect(q1.right).toBe('En üst kata: kulenin en çok oynadığı yerdir');
    expect(q1.why).toBe('Aynı çekiş, en çok oynayan yerde en etkilidir. Ağırlık aşağı doğrudur, yana salınıma karşı koymaz.');
    // q2: rüzgâr sağa en güçlüyken bloğun yeri cos(gecikme) ile orantılıdır.
    const side = Math.cos((tuned.blockLag * Math.PI) / 180);
    expect(q2.ask).toBe('Rüzgâr, tepesinde ayarlı blok olan bir kuleyi tam doğal frekansında itiyor. İtiş sağa doğru en güçlüyken blok nerededir?');
    expect(q2.labels).toEqual(['Solda: kuleyi rüzgâra karşı çekiyor', 'Ortada: durarak kuleyi dengeliyor', 'Sağda: kuleyle birlikte savruluyor']);
    expect(q2.right.split(':')[0]).toBe(side < -0.5 ? 'Solda' : side > 0.5 ? 'Sağda' : 'Ortada');
    expect(q2.why).toBe('Kule rüzgârın, blok kulenin çeyrek tur gerisindedir; toplamı yarım tur eder. Ortada duran blok kuleyi çekemezdi.');
    // q3: yay katsayısı üçte bir azalır. Sönümleyicinin katsayısı aynı kaldığından ζ₂ = c₂/(2m₂ω₂) büyür; simülasyonda ise
    // ζ₂ sabittir ve öğrenci f = 0,80'de (açılış durumu) biraz başka bir sayı görür. Cümle iki hesapta da doğrudur.
    const softer = Math.sqrt(2 / 3);
    const after = respond({ link: 'free', f: 0.98 * softer, r: 1 }, { z2: Z2 / softer });
    const seen = at('free', defaults.f, 1);
    expect([comma(after.tower, 1), comma(seen.tower, 1), row(defaults, 'tower')]).toEqual(['15,0', '15,4', '15,4']);
    expect(q3.ask).toBe('Ayarlı bloğun yayı yıllar içinde yumuşadı, katsayısı üçte bir azaldı. Doğal frekansında itilen kulenin salınımına ne olur?');
    expect(q3.labels).toEqual(['Değişmez: bloğun kütlesi hâlâ aynı', 'Büyür: bloğun kendi frekansı düştü', 'Küçülür: blok daha kolay sallanıyor']);
    expect(q3.right.split(':')[0]).toBe(after.tower > 1.05 * tuned.tower ? 'Büyür' : after.tower < 0.95 * tuned.tower ? 'Küçülür' : 'Değişmez');
    expect(q3.why).toBe(`Frekans yayın kareköküyle değişir: ayar oranı 0,98'den ${comma(0.98 * softer, 2)}'e iner. Çekiş zayıflar ve gecikir; M₁ ${comma(tuned.tower, 1)}'dan yaklaşık ${Math.round(after.tower)}'e çıkar.`);
    for (const { tower, pull, blockLag } of [after, seen]) expect([Math.round(tower), pull < tuned.pull, blockLag > tuned.blockLag]).toEqual([15, true, true]);
    const core = [...body, ...concept.cards.sticky.map((entry) => entry.text)].map((text) => squash(text).toLocaleLowerCase('tr'));
    for (const item of quiz) {
      const longest = Math.max(...item.labels.filter((label) => label !== item.right).map((label) => label.length));
      expect(item.right.length, item.id).toBeLessThanOrEqual(longest + 1);
      for (const text of core) expect(text, item.id).not.toContain(item.right.toLocaleLowerCase('tr'));
    }
    expect(quiz.map((item) => item.correct)).toEqual(['c', 'a', 'b']);
    expect(quiz.map((item) => item.misconception?.id)).toEqual(['tower-block-holds-by-weight', 'tower-block-should-not-move', 'tuned-damper-always-works']);
    expect(concept.data.misconceptions.map((entry) => entry.id)).toEqual(['tuned-damper-always-works', 'tower-block-should-not-move', 'tower-block-holds-by-weight']);
  });

  it('formüller harfi harfine; notlarındaki ve türetimdeki sayılar modelin sayılarıdır', () => {
    expect(concept.data.formulas.map(({ id, latex, depth }) => [id, latex, depth])).toEqual([
      ['cekis', '\\begin{aligned} F_2 &= m_2\\,\\omega^2 X_2 \\\\ \\frac{F_2}{F_0} &= \\mu\\, r^2 M_2 \\end{aligned}', false],
      ['ayar', '\\begin{aligned} f &= \\frac{\\omega_2}{\\omega_1}, \\quad \\omega_2 = \\sqrt{\\frac{k_2}{m_2}} \\\\ f_\\text{en iyi} &= \\frac{1}{1+\\mu} \\end{aligned}', true],
      ['sonum', '\\zeta_2 = \\frac{c_2}{2 m_2 \\omega_2} = \\sqrt{\\frac{3\\mu}{8(1+\\mu)}}', true],
      ['net', 'M_1 = M_\\text{bloksuz}\\,\\frac{|\\vec{F}_0 + \\vec{F}_2|}{F_0}', true],
    ]);
    const note = (id: string) => squash(concept.data.formulas.find((entry) => entry.id === id)!.note!);
    expect(note('ayar')).toBe('ω₁ kulenin, ω₂ kendi yayı (k₂) üstündeki bloğun doğal açısal frekansıdır. En iyi ayar, kuleyi en kötü frekansta en az sallayandır; kulenin kendi sönümü yok sayılır.');
    expect(note('sonum')).toBe(`c₂ bağlantının sönüm katsayısıdır. μ = 0,02 için ζ₂ = ${comma(Math.sqrt((3 * MU) / (8 * (1 + MU))), 3)}; simülasyondaki değer budur.`);
    const a = (tuned.blockLag * Math.PI) / 180;
    const net = Math.hypot(1 + tuned.pull * Math.cos(a), tuned.pull * Math.sin(a));
    expect(note('net')).toBe(`İki kuvvet, faz açılarıyla (vektör gibi) toplanır. Ayarlı blokta ve r = 1'de net kuvvet rüzgârın ${comma(net, 3)} katıdır: ${comma(bare.tower, 1)} × ${comma(net, 3)} = ${comma(tuned.tower, 2)}.`);
    const steps = concept.data.derivation;
    expect(steps.map(({ latex }) => latex)).toEqual([
      '\\begin{gathered} m_1\\ddot{x}_1 + c_1\\dot{x}_1 + k_1 x_1 = F_0\\cos\\omega t + P \\\\[4pt] P = c_2(\\dot{x}_2 - \\dot{x}_1) + k_2(x_2 - x_1) \\end{gathered}',
      'P = -m_2\\ddot{x}_2 = m_2\\,\\omega^2 x_2',
      'X_1 = \\frac{F_0 + P}{k_1}\\cdot\\frac{1}{1 - r^2 + 2j\\zeta_1 r}',
      '\\frac{X_2}{X_1} = \\frac{f^2 + 2j\\zeta_2 f r}{f^2 - r^2 + 2j\\zeta_2 f r}',
      'f = \\frac{1}{1+\\mu} \\;\\Rightarrow\\; M_1 = \\sqrt{1 + \\frac{2}{\\mu}}',
    ]);
    // r = f'te oran ayardan bağımsızdır; sönüm küçülünce genlik artar, gecikme 90°'ye yaklaşır.
    const follow = (z2: number) => {
      const reply = respond({ link: 'free', f: 0.98, r: 0.98 }, { z2 });
      return { ratio: reply.block / reply.tower, lag: reply.blockLag - reply.towerLag };
    };
    expect(squash(steps[3]!.text)).toBe(`r = f'te blok kulenin ${comma(follow(Z2).ratio, 1)} katı salınır ve onun ${follow(Z2).lag.toFixed(0)}° gerisindedir. ζ₂ küçüldükçe genliği artar, gecikmesi 90°'ye yaklaşır.`);
    expect([follow(0.02).ratio > follow(Z2).ratio, follow(0.02).lag > follow(Z2).lag, follow(0.001).lag < 90]).toEqual([true, true, true]);
    // İki sabit nokta: ζ₁ = 0'da eğri, bağlantının sönümü ne olursa olsun iki noktadan geçer; en iyi ayarda yükseklikleri √(1 + 2/μ).
    const height = (r: number, z2: number) => respond({ link: 'free', f: 1 / (1 + MU), r }, { z1: 0, z2 }).tower;
    const crossings: number[] = [];
    for (let r = 0.85; r < 1.15; r += 1e-5) if ((height(r, 0.05) - height(r, 0.3)) * (height(r + 1e-5, 0.05) - height(r + 1e-5, 0.3)) < 0) crossings.push(r);
    expect(crossings).toHaveLength(2);
    for (const r of crossings) for (const z2 of [0.05, Z2, 0.3]) expect(comma(height(r, z2), 2)).toBe('10,05');
    expect(comma(Math.sqrt(1 + 2 / MU), 2)).toBe('10,05');
    expect(squash(steps[4]!.text)).toContain("Bu ayar iki noktayı eşit yüksekliğe getirir: μ = 0,02'de 10,05.");
  });

  it('"Nerede bozulur?", kartlar ve yanılgılar: sayılar elle hesaplanır', () => {
    const why = (condition: string) => squash(concept.data.breaks.find((entry) => squash(entry.condition) === condition)!.why);
    const against = (r: number) => at('free', 0.98, r).tower / at('none', 0.98, r).tower;
    expect(grid('r').filter((r) => against(r) > 1)).toEqual(grid('r').filter((r) => r <= 0.93 || r >= 1.07));
    const most = Math.max(...Array.from({ length: 4001 }, (_, i) => 0.8 + i * 1e-4).map((r) => respond({ link: 'free', f: 0.98, r }).tower / respond({ link: 'none', f: 1, r }).tower));
    expect(why('Doğal frekansın uzağında')).toBe(`r 0,93'ün altında ya da 1,07'nin üstündeyken ayarlı blok kuleyi bloksuz hâlinden biraz çok sallar: en çok ${comma(most, 2)} katı.`);
    expect(why('Blok rayın ucuna varırsa')).toContain(`kuleye göre onun ${comma(tuned.stroke / tuned.tower, 1)} katı genlikle gidip gelir.`);
    // Sarkaç: T = 2π√(L/g)
    const card = (id: string) => squash(concept.data.applications.find((entry) => entry.id === id)!.description);
    expect(card('sarkac')).toContain(`bloğun periyodu 5 s olsun istenirse boy yaklaşık ${comma(9.81 * (5 / (2 * Math.PI)) ** 2, 1)} m olmalıdır.`);
    expect(concept.data.applications.map(({ id, verdict, preset }) => [id, verdict, preset])).toEqual([['sarkac', 'genuine', 'ayarli'], ['hat', 'partial', undefined], ['deprem', 'partial', undefined]]);
    const heavier = 100 * (1 - 1 / Math.sqrt(1 + MU));
    expect(concept.cards.flashcards.map(({ front, back }) => [squash(front), squash(back)])).toEqual([
      ['Ayarlı kütle sönümleyicinin bloğu kuleyi hangi yana, ne kadar kuvvetle çeker?', 'Bulunduğu yana, m₂ω²X₂ genliğinde bir kuvvetle. Kütlesi küçüktür, genliği büyük.'],
      ["Kütlesi kulenin %2'si olan blokta, bütün frekanslar hesaba katılınca en iyi ayar oranı kaçtır?", `f = 1/(1 + μ) = 1/1,02 = ${comma(1 / 1.02, 2)}: bloğun kendi frekansı kuleninkinden %${(100 * (1 - 1 / 1.02)).toFixed(0)} düşüktür.`],
      ["Kütlesi kulenin %2'si olan bloğu kuleye kilitlersen rezonans tepesi ne olur?", `Alçalmaz, kayar: kule %2 ağırlaşır, doğal frekansı %${heavier.toFixed(0)} düşer.`],
      ['Ayarlı blok kulenin genlik eğrisini nasıl değiştirir?', 'Tek yüksek tepenin yerini iki alçak tepe alır. Onları alçak tutan, bağlantının sönümüdür.'],
    ]);
    const [free, held] = [topsOf('none', 1)[0]!, topsOf('locked', 1)[0]!];
    expect([held.ratio >= free.ratio, held.r < free.r]).toEqual([true, true]);
    const still = concept.misconceptions.find(({ id }) => id === 'tower-block-should-not-move')!;
    expect(squash(still.data.whyWrong)).toContain('Kuleyi çeken kuvvet m₂ω²X₂\'dir: yerinde duran bloğun (X₂ = 0) çekişi sıfırdır.');
  });

  it('çözümlü örnek ve "Sıra sende" elle yapılan hesapla tutar; cevap anahtarı metnin yöntemiyle bulunur', () => {
    const { worked } = concept.data;
    const [m1, hz, m2] = [500, 0.2, 10];
    expect(squash(worked.intro)).toBe(`Bir kulenin tepeye indirgenmiş kütlesi ${m1} ton, doğal frekansı ${comma(hz, 2)} Hz. Tepesine ${m2} tonluk bir blok konacak.`);
    const [mu, w1] = [m2 / m1, 2 * Math.PI * hz];
    const w2 = Math.round(0.98 * w1 * 1000) / 1000;
    expect(worked.steps.map(({ text }) => squash(text))).toEqual([
      `μ = ${m2}/${m1} = ${comma(mu, 2)}; f = 1/1,02 = ${comma(1 / (1 + mu), 2)}`,
      `ω₁ = 2π × 0,20 Hz = ${comma(w1, 3)} rad/s; ω₂ = 0,98 × ${comma(w1, 3)} rad/s = ${comma(w2, 3)} rad/s`,
      `k₂ = 10.000 kg × (${comma(w2, 3)} rad/s)² = ${comma((m2 * 1000 * w2 ** 2) / 1000, 1)} kN/m`,
      `c₂ = 2 × 0,086 × 10.000 kg × ${comma(w2, 3)} rad/s = ${comma((2 * 0.086 * m2 * 1000 * w2) / 1000, 1)} kN·s/m`,
      `Rüzgârın durgun etkisi F₀/k₁ = 5 mm ise doğal frekansta kule ${comma(tuned.tower, 1)} × 5 mm = ${Math.round(5 * Number(tuned.tower.toFixed(1)))} mm, blok ${comma(tuned.block, 1)} × 5 mm = ${Math.round(5 * tuned.block)} mm genlikle salınır. Bloksuz kulede bu ${comma(bare.tower, 1)} × 5 mm = ${Math.round(5 * bare.tower)} mm'dir.`,
    ]);
    expect(worked.steps.map(({ latex }) => latex)).toEqual(['f_\\text{en iyi} = \\frac{1}{1+\\mu}', undefined, 'k_2 = m_2\\omega_2^2', 'c_2 = 2\\zeta_2 m_2 \\omega_2', undefined]);
    const { faded } = worked;
    expect(faded.given).toEqual({ link: 'free', f: 1, r: 1 });
    const model = at('free', 1, 1);
    expect(squash(faded.prompt)).toContain(`Kütle oranı 0,02 olan bir kule doğal frekansında itiliyor. Blok hiç yokken kulenin genlik oranı ${comma(bare.tower, 1)}; blok takılınca bloğunki ${comma(model.block, 1)}.`);
    // Öğrencinin hesabı: çekiş = μM₂, net kuvvet = 1 − çekiş. Sonuç modelin cevabının payı içindedir.
    const pull = 0.02 * 37.4;
    const answers = [pull, 25 * (1 - pull)];
    expect(answers.map((value) => comma(value, 2))).toEqual(['0,75', '6,30']);
    expect(faded.fields.map(({ id, quantity }) => [id, quantity])).toEqual([['cekis', 'pull'], ['kule', 'tower']]);
    faded.fields.forEach((field, i) => {
      const key = solved(faded.given)[field.quantity!]!;
      expect(key).toBeCloseTo([model.pull, model.tower][i]!, 9);
      expect(key).toBeGreaterThan(0);
      expect(Math.abs(answers[i]! - key) / key).toBeLessThan(field.tolerance / 2);
    });
    expect(faded.fields.map(({ hint }) => squash(hint))).toEqual(["F₂/F₀ = μr²M₂; burada r = 1.", "Önce 1'den çekişi çıkar, sonra bloksuz genlik oranıyla çarp."]);
  });
});
