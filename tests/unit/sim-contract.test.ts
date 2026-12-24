import { describe, expect, it } from 'vitest';
import { tieUnits } from '@/lib/format';
import { conditionProblem, evaluateConditions, type Condition } from '@/lib/sim/conditions';
import { liveSpan, renderLiveText } from '@/lib/sim/display';
import { SIM_KEYS, getSim } from '@/lib/sim/registry';
import { isTermKind } from '@/lib/sim/terms';
import type { SimDefinition } from '@/lib/sim/types';
import { modelState } from '@/lib/sim/validity';
import { venturiSim } from '@/lib/sim/venturi.sim';
import { symbolParts } from '@/lib/symbols';

/**
 * Simgede yan yana durabilen harfler ve nedenleri. Geri kalanı bitişik yazılmış bir alt simgedir (`T_H` yerine `TH`): simge
 * kaydırıcıda ve tabloda çıkar, formüldekinden başka görünür. Δ ile Σ işleçtir, ardındaki harfe yapışır (`ΔT`, `ΣR`).
 */
const TOGETHER: Readonly<Record<string, string>> = {
  Bi: 'Biot sayısı',
  Ma: 'Mach sayısı',
  Re: 'Reynolds sayısı',
  COP: 'etkinlik katsayısının kısaltması',
  NPSH: 'net pozitif emme yükünün kısaltması; alt simge ardındadır (NPSH_a)',
  NTU: 'geçiş birimi sayısının kısaltması',
  Fe: 'demirin simgesi (Fe₃C)',
  KL: 'çarpım: burkulmadaki etkin boy',
  mv: 'çarpım: ½mv²',
  ρg: 'çarpım: ρg × 1 m',
  ρv: 'çarpım: ½ρv²',
  ρV: 'çarpım: ½ρV²',
  ωv: 'çarpım: 2ωv',
  CG: 'uzunluk: ani dönme merkezi C ile göbek G arası',
  CP: 'uzunluk: ani dönme merkezi C ile P noktası arası',
  OG: 'uzunluk: dönme ekseni O ile kütle merkezi G arası',
};
/** Simgede sözle yazılan sözcükler: `p (taban)`, `h (su)`, `mutlak basınç / atmosfer basıncı`. */
const SPELLED = 'taban tavan mutlak su cıva devir saat beklenen basınç basıncı atmosfer'.split(' ');

/** Simülasyonun, çizim seçenekleriyle değişen tanımları da dahil, bütün simgeleri. */
const symbolsOf = (key: string): string[] =>
  [getSim(key), ...Object.keys(getSim(key).viewOptions ?? {}).map((option) => getSim(key, { [option]: true }))].flatMap((sim) =>
    [...sim.params, ...Object.values(sim.quantities)].map(({ symbol }) => symbol),
  );
/** Simgelerin alt simge dışında kalan yan yana harfleri ve harfe yapışık rakamları; Δ ve Σ sayılmaz. */
const runsIn = (symbols: readonly string[]): string[] =>
  symbols.flatMap((symbol) => symbolParts(symbol).flatMap((part, i) => (i % 2 ? [] : (part.match(/(?![ΔΣ])\p{L}[\p{L}\d]+/gu) ?? []))));

/**
 * Kayıt defterindeki her simülasyonun uyması gereken kurallar. Yeni bir
 * simülasyon eklendiğinde bu testler ona da kendiliğinden uygulanır.
 */
describe.each(SIM_KEYS)('%s: simülasyon sözleşmesi', (key) => {
  const sim = getSim(key);
  const defaults = sim.normalize({});

  it('tanımdaki her ipucu metni değer ile birimi bağlamıştır', () => {
    // İpucu içerik şemasından geçmez, `prose()` dönüşümü ona uygulanmaz: "750 kg/m³" satır sonunda
    // ayrılmasın diye tanımı yazan `tieUnits` ile bağlamalıdır. Bağlı metin dönüşümün sabit noktasıdır.
    const hints: string[] = [];
    const collect = (value: unknown): void => {
      if (Array.isArray(value)) value.forEach(collect);
      else if (value && typeof value === 'object') {
        for (const [name, inner] of Object.entries(value)) {
          if (name === 'hint' && typeof inner === 'string') hints.push(inner);
          else collect(inner);
        }
      }
    };
    collect(sim);
    for (const hint of hints) expect(tieUnits(hint), hint).toBe(hint);
  });

  it('simgede alt simge bitişik yazılmaz: yan yana duran harflerin her biri izinli listededir', () => {
    expect(runsIn(symbolsOf(key)).filter((run) => !Object.hasOwn(TOGETHER, run) && !SPELLED.includes(run))).toEqual([]);
  });

  it('hem parametre hem büyüklük olan kimlik iki yerde de aynı sayıdır', () => {
    // Koşul bağlamı `{ ...parametreler, ...büyüklükler }` biçimindedir: aynı kimlikte
    // büyüklük parametreyi ezer. İkisi farklı şeyler olsaydı (ör. bir anahtar ile
    // Pa cinsinden bir basınç), parametreye yazılan koşul hiç sağlanmazdı.
    const solved = sim.solve(defaults);
    const shared = sim.params.filter((param) => Object.hasOwn(sim.quantities, param.id));
    for (const param of shared) {
      expect(param.kind, param.id).toBe('number');
      expect(sim.quantities[param.id]?.kind, param.id).not.toBe('flag');
      expect(solved[param.id], param.id).toBe(defaults[param.id]);
    }
  });

  it('çözümün verdiği her büyüklük tanımlıdır, tanımlı her büyüklük de çözümde vardır', () => {
    // Tanımsız büyüklük metinde biçimlendirilemez; çözümde olmayan tanım ise "—" yazar.
    expect(Object.keys(sim.solve(defaults)).sort()).toEqual(Object.keys(sim.quantities).sort());
  });

  it('sayısal parametrelerin aralığı geçerlidir ve varsayılan değer kaydırıcının bir adımıdır', () => {
    for (const param of sim.params) {
      if (param.kind !== 'number') continue;
      const { min, max, step } = sim.range(param.id, defaults);
      expect(min, param.id).toBeLessThan(max);
      expect(step, param.id).toBeGreaterThan(0);
      const value = defaults[param.id] as number;
      expect(value, param.id).toBeGreaterThanOrEqual(min);
      expect(value, param.id).toBeLessThanOrEqual(max);
      const steps = (value - min) / step;
      expect(Math.abs(steps - Math.round(steps)), param.id).toBeLessThan(1e-9);
    }
  });

  it('vurgulanabilen terimler sözlükten seçilir; tür ve ad yinelenmez', () => {
    const kinds = sim.highlights.map((highlight) => highlight.kind);
    const labels = sim.highlights.map((highlight) => highlight.label);
    for (const kind of kinds) expect(isTermKind(kind), kind).toBe(true);
    for (const label of labels) expect(label.trim()).not.toBe('');
    expect(new Set(kinds).size).toBe(kinds.length);
    expect(new Set(labels).size).toBe(labels.length);
  });

  it('geçerlilik bildirimi yalnızca tanımlı bayraklara ve sayısal büyüklüklere başvurur', () => {
    const { validity } = sim;
    if (!validity) {
      // Bildirim yoksa model her durumda geçerli sayılır.
      expect(modelState(sim, sim.solve(defaults))).toBe('ok');
      return;
    }
    const flags = [...validity.invalidWhen, ...validity.doubtfulWhen];
    expect(flags.length).toBeGreaterThan(0);
    for (const id of flags) expect(sim.quantities[id]?.kind, id).toBe('flag');
    for (const id of validity.affected) {
      expect(sim.quantities[id], id).toBeDefined();
      expect(sim.quantities[id]?.kind, id).not.toBe('flag');
    }
    expect(validity.note.trim()).not.toBe('');

    // Durum yalnızca bildirilen bayraklardan okunur; geçersizlik şüpheden önce gelir.
    const lowered = { ...sim.solve(defaults), ...Object.fromEntries(flags.map((id) => [id, false])) };
    expect(modelState(sim, lowered)).toBe('ok');
    for (const id of validity.doubtfulWhen) expect(modelState(sim, { ...lowered, [id]: true }), id).toBe('doubtful');
    for (const id of validity.invalidWhen) {
      const raised = { ...lowered, [id]: true, ...Object.fromEntries(validity.doubtfulWhen.map((flag) => [flag, true])) };
      expect(modelState(sim, raised), id).toBe('invalid');
    }
  });

  it('seçim ve anahtar parametreleri koşullarda kendi değerleriyle görünür', () => {
    const context = { ...defaults, ...sim.solve(defaults) };
    for (const param of sim.params) {
      if (param.kind === 'number') continue;
      const condition: Condition = { quantity: param.id, op: 'is', value: defaults[param.id] as string | boolean };
      expect(conditionProblem(condition, sim), param.id).toBeNull();
      expect(evaluateConditions([condition], context), param.id).toBe(true);
    }
  });
});

it('simgenin izinli listesi yalnızca kullanılanları taşır; kural bitişik yazılmış alt simgeyi tanır', () => {
  const used = new Set(runsIn(SIM_KEYS.flatMap(symbolsOf)));
  expect([...Object.keys(TOGETHER), ...SPELLED].filter((run) => !used.has(run))).toEqual([]);
  expect(runsIn(['T_H', 'ΔT_lm', 'ΣR', '|CG|', 'ω²r', 'ρgh_L', 'v₂/v₁', 'Q̇_L'])).toEqual(['CG', 'ρgh']);
  expect(runsIn(['TH', 'ωd', 'ΔTlm', 'σakma', 'v1', 'k_p/kc'])).toEqual(['TH', 'ωd', 'Tlm', 'σakma', 'v1', 'kc']);
});

describe('koşulun sağlanabilirliği', () => {
  const problem = (condition: Condition) => conditionProblem(condition, venturiSim);

  it('tür uyuşmazlığını nedeniyle bildirir', () => {
    expect(problem({ quantity: 'p2', op: 'is', value: true })).toContain('"is" yerine');
    expect(problem({ quantity: 'fluid', op: 'gte', value: 1 })).toContain('"gte" karşılaştırması hiç sağlanmaz');
    expect(problem({ quantity: 'loss', op: 'approx', value: 1, tolerance: 0.1 })).toContain('sayısal değil');
    expect(problem({ quantity: 'loss', op: 'is', value: 'true' })).toContain('doğru/yanlış');
    expect(problem({ quantity: 'fluid', op: 'is', value: 'civa' })).toContain('bir seçenek değil');
    expect(problem({ quantity: 'fluid', op: 'is', value: true })).toContain('bir seçenek değil');
  });

  it('uyumlu koşulda ve bilinmeyen kimlikte (ayrıca raporlanır) sorun bildirmez', () => {
    expect(problem({ quantity: 'p2', op: 'lt', value: 0 })).toBeNull();
    expect(problem({ quantity: 'a2', op: 'approx', value: 12.5, tolerance: 0.01 })).toBeNull();
    expect(problem({ quantity: 'cavitating', op: 'is', value: true })).toBeNull();
    expect(problem({ quantity: 'yok', op: 'is', value: true })).toBeNull();
  });
});

describe('modelin geçerlilik durumu', () => {
  it('Venturi: kavitasyon ve mutlak sıfırın altı geçersiz, Ma > 0,3 şüphelidir', () => {
    const stateOf = (params: Parameters<SimDefinition['solve']>[0]) => modelState(venturiSim, venturiSim.solve(params));
    expect(stateOf({})).toBe('ok');
    // Boğazda vakum tek başına geçersizlik değildir.
    expect(stateOf({ a2: 9 })).toBe('ok');
    expect(stateOf({ a2: 5 })).toBe('invalid');
    expect(stateOf({ fluid: 'oil', a2: 2, v1: 6 })).toBe('invalid');
    expect(stateOf({ fluid: 'air', a2: 2, v1: 6 })).toBe('doubtful');
  });

  it('bildirimi olmayan simülasyon hangi bayrak kalkarsa kalksın geçerlidir', () => {
    const { validity: _omitted, ...withoutValidity } = venturiSim;
    expect(modelState(withoutValidity, venturiSim.solve({ a2: 5 }))).toBe('ok');
  });
});

describe('canlı metinde bayrak', () => {
  it('bayrak büyüklük canlı değer olarak yazılamaz (metinde "—" kalırdı)', () => {
    const quantities = venturiSim.solve(venturiSim.normalize({}));
    expect(() => liveSpan(venturiSim, quantities, 'cavitating')).toThrow(/bir bayrak/);
    expect(() => renderLiveText('Kavitasyon: {{cavitating}}', venturiSim, quantities)).toThrow(/bir bayrak/);
    expect(liveSpan(venturiSim, quantities, 'v2')).toMatch(/^<span class="live" data-live="v2">2,00\sm\/s<\/span>$/);
  });

  it('model geçersizken gerçek olmayan büyüklükler işaretlenir, ötekiler işaretlenmez', () => {
    const quantities = venturiSim.solve(venturiSim.normalize({}));
    for (const id of ['p2', 'deltaP', 'headDrop']) {
      expect(liveSpan(venturiSim, quantities, id), id).toMatch(new RegExp(`^<span class="live" data-live="${id}" data-live-guarded>`));
    }
    expect(renderLiveText('{{p2}} ve {{p1}}', venturiSim, quantities).match(/data-live-guarded/g)).toHaveLength(1);
  });
});
