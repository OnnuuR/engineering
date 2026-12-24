import { describe, expect, it } from 'vitest';
import { conditionQuantities, evaluateConditions, type Condition } from '@/lib/sim/conditions';
import { formatById, liveTokens, renderLiveText, tokenize } from '@/lib/sim/display';
import { getSim, hasSim } from '@/lib/sim/registry';
import { VENTURI_A1_CM2, venturiSim } from '@/lib/sim/venturi.sim';

describe('sim kayıt defteri', () => {
  it('kayıtlı simülasyonu döndürür, bilinmeyende açık hata verir', () => {
    expect(hasSim('venturi')).toBe(true);
    expect(getSim('venturi')).toBe(venturiSim);
    expect(hasSim('yok')).toBe(false);
    expect(() => getSim('yok')).toThrow(/Bilinmeyen simülasyon/);
  });
});

describe('venturiSim sözleşmesi', () => {
  const defaults = venturiSim.defaults();

  it('varsayılanlar düz borudur: hiçbir şey değişmez', () => {
    const q = venturiSim.solve(defaults);
    expect(q.areaRatio).toBeCloseTo(1, 10);
    expect(q.v2).toBeCloseTo(2, 10);
    expect(q.p2).toBeCloseTo(50_000, 6);
  });

  it('solve çıktısındaki her büyüklüğün meta verisi vardır (ve tersi)', () => {
    const solved = Object.keys(venturiSim.solve(defaults)).sort();
    const declared = Object.keys(venturiSim.quantities).sort();
    expect(solved).toEqual(declared);
  });

  it('her parametrenin varsayılanı vardır', () => {
    for (const param of venturiSim.params) expect(defaults).toHaveProperty(param.id);
  });

  it('A1/A2 = 4 iken hız 4x, dinamik basınç 16x', () => {
    const q = venturiSim.solve({ ...defaults, a2: VENTURI_A1_CM2 / 4 });
    expect(q.velRatio).toBeCloseTo(4, 10);
    expect(q.dynRatio).toBeCloseTo(16, 10);
    expect(q.v2).toBeCloseTo(8, 10);
    expect(q.deltaP).toBeCloseTo(30_000, 6);
    expect(q.diameterRatio).toBeCloseTo(0.5, 10);
  });

  it('dinamik basınç oranı iki ondalıkla yazılır: (A₁/A₂)² ile aynı sayı', () => {
    const ratio = (a2: number) => formatById(venturiSim, venturiSim.solve({ ...defaults, a2 }), 'dynRatio');
    // Gösterinin bittiği durum: A₁/A₂ = 2,50 ve 2,5² = 6,25 (tek ondalık "6,3" yazardı).
    expect(ratio(20)).toBe('6,25');
    expect(ratio(10)).toBe('25');
    expect(ratio(12.5)).toBe('16');
    expect(ratio(5.5)).toBe('82,64');
  });

  it('kayıp anahtarının açıklaması difüzörü ve kalıcı kaybı tanımlar', () => {
    const loss = venturiSim.params.find((param) => param.id === 'loss');
    expect(loss?.label).toBe('Gerçek akışkan (difüzör kaybı)');
    expect(loss?.hint).toContain('genişleyen bölümde (difüzör)');
    expect(loss?.hint).toContain('buna kalıcı kayıp denir');
  });

  it('normalize aralık dışını sıkıştırır ve bozuk değerleri onarır', () => {
    const n = venturiSim.normalize({ fluid: 'cıva', v1: 99, a2: -5, p1: Number.NaN, loss: 'evet' });
    expect(n).toEqual({ fluid: 'water', v1: 6, a2: 2, p1: 50_000, loss: false });
  });

  it('normalize yalnızca verilen alanları değiştirir', () => {
    const before = venturiSim.normalize({ v1: 3, a2: 20, loss: true });
    const after = venturiSim.normalize({ a2: 10 }, before);
    expect(after).toEqual({ ...before, a2: 10 });
  });

  it('akışkan değişince giriş basıncı o akışkanın varsayılanına döner', () => {
    const water = venturiSim.normalize({ p1: 120_000 });
    expect(water.p1).toBe(120_000);
    const air = venturiSim.normalize({ fluid: 'air' }, water);
    expect(air.p1).toBe(200);
    // Akışkan aynı kalırsa kullanıcının değeri korunur
    expect(venturiSim.normalize({ p1: 500 }, air).p1).toBe(500);
    // Başlangıçta da geçerli: akışkan verilip basınç verilmezse o akışkanın varsayılanı
    expect(venturiSim.normalize({ fluid: 'air' }).p1).toBe(200);
  });

  it('akışkanla birlikte açıkça verilen giriş basıncı ezilmez (hazır ayarlar)', () => {
    const water = venturiSim.normalize({});
    const carburetor = venturiSim.normalize({ fluid: 'air', v1: 4, a2: 5, p1: 0 }, water);
    expect(carburetor).toMatchObject({ fluid: 'air', p1: 0 });
    // Karbüratör: girişte atmosfer basıncı, boğazda vakum
    const q = venturiSim.solve(carburetor);
    expect(q.v2).toBeCloseTo(40, 10);
    expect(q.p2).toBeCloseTo(9.6 - 960, 6);
  });

  it('solve arayüz aralığına SIKIŞTIRMAZ: içerikteki değer olduğu gibi çözülür', () => {
    // Kaydırıcı 6 m/s'de biter; "Sıra sende" örneği 10 m/s verir.
    const q = venturiSim.solve({ fluid: 'air', v1: 10, a2: VENTURI_A1_CM2 / 4 });
    expect(q.v1).toBe(10);
    expect(q.v2).toBeCloseTo(40, 10);
    expect(q.deltaP).toBeCloseTo(900, 6);
    expect(q.mach2).toBeCloseTo(40 / 343, 10);
    // Verilmeyen basınç, seçilen akışkanın varsayılanıdır
    expect(q.p1).toBe(200);
  });

  it('solve geçersiz tipte ya da fiziksel olarak anlamsız değerde hata fırlatır', () => {
    expect(() => venturiSim.solve({ fluid: 'cıva' })).toThrow(TypeError);
    expect(() => venturiSim.solve({ v1: '2' })).toThrow(TypeError);
    expect(() => venturiSim.solve({ a2: Number.NaN })).toThrow(TypeError);
    expect(() => venturiSim.solve({ loss: 'evet' })).toThrow(TypeError);
    expect(() => venturiSim.solve({ a2: 0 })).toThrow(RangeError);
    expect(() => venturiSim.solve({ v1: -1 })).toThrow(RangeError);
  });

  it('giriş basıncı aralığı akışkana bağlıdır', () => {
    expect(venturiSim.range('p1', { fluid: 'water' }).max).toBe(200_000);
    expect(venturiSim.range('p1', { fluid: 'oil' }).max).toBe(200_000);
    expect(venturiSim.range('p1', { fluid: 'air' }).max).toBe(2000);
    expect(() => venturiSim.range('fluid', defaults)).toThrow();
  });

  it('fark göstergeli sayfada suyun giriş basıncı 400 kPa\'ya çıkabilir; öbür sayfaların aralığı değişmez', () => {
    // Bernoulli sayfasının "Gelişmiş" p₁ kaydırıcısı 0-200 kPa kalır; "Hat basıncı iki katı" yalnızca
    // göstergeli sayfanın tanımında yüklenir.
    const meter = getSim('venturi', { meter: true });
    expect(meter).toBe(venturiSim.forView!({ meter: true }));
    expect(meter).not.toBe(venturiSim);
    expect(meter.key).toBe('venturi');
    expect(meter.range('p1', { fluid: 'water' })).toEqual({ min: 0, max: 400_000, step: 1000 });
    expect(meter.range('p1', { fluid: 'oil' }).max).toBe(200_000);
    expect(meter.normalize({ fluid: 'water', p1: 400_000 }).p1).toBe(400_000);
    expect(venturiSim.normalize({ fluid: 'water', p1: 400_000 }).p1).toBe(200_000);
    for (const view of [undefined, {}, { probes: true }, { meter: false }]) {
      expect(getSim('venturi', view)).toBe(venturiSim);
    }
    // Aralık dışında iki tanım aynıdır.
    expect(meter.solve({ v1: 4, a2: 12.5, p1: 400_000 })).toEqual(venturiSim.solve({ v1: 4, a2: 12.5, p1: 400_000 }));
    expect(meter.range('v1', {})).toEqual(venturiSim.range('v1', {}));
  });

  it('görev eşikleri arayüz aralığında erişilebilir', () => {
    // Vakum: su, varsayılan p1 ile boğaz atmosfer basıncının altına inebilmeli
    expect(venturiSim.solve({ ...defaults, a2: 9 }).belowAtmosphere).toBe(true);
    // Kavitasyon: su, varsayılan v1 ve p1 ile en dar boğazdan önce başlamalı
    expect(venturiSim.solve({ ...defaults, a2: 5 }).cavitating).toBe(true);
    // Sıkıştırılabilirlik: hava, en yüksek hız ve en dar boğaz
    expect(venturiSim.solve({ ...defaults, fluid: 'air', v1: 6, a2: 2 }).compressibilityWarning).toBe(true);
  });
});

describe('koşul değerlendirme', () => {
  const ctx = { p2: -1200, areaRatio: 4.03, fluid: 'water', cavitating: false, kayip: Number.NaN };

  it('karşılaştırma işleçleri', () => {
    expect(evaluateConditions([{ quantity: 'p2', op: 'lt', value: 0 }], ctx)).toBe(true);
    expect(evaluateConditions([{ quantity: 'p2', op: 'gte', value: 0 }], ctx)).toBe(false);
    expect(evaluateConditions([{ quantity: 'areaRatio', op: 'gt', value: 4 }], ctx)).toBe(true);
    expect(evaluateConditions([{ quantity: 'areaRatio', op: 'lte', value: 4.03 }], ctx)).toBe(true);
  });

  it('approx bağıl tolerans kullanır', () => {
    const near: Condition = { quantity: 'areaRatio', op: 'approx', value: 4, tolerance: 0.02 };
    expect(evaluateConditions([near], ctx)).toBe(true);
    expect(evaluateConditions([near], { ...ctx, areaRatio: 4.2 })).toBe(false);
  });

  it('is: bayrak ve seçim parametreleri', () => {
    expect(evaluateConditions([{ quantity: 'fluid', op: 'is', value: 'water' }], ctx)).toBe(true);
    expect(evaluateConditions([{ quantity: 'cavitating', op: 'is', value: true }], ctx)).toBe(false);
  });

  it('tüm koşullar birlikte sağlanmalı; boş liste asla sağlanmaz', () => {
    const both: Condition[] = [
      { quantity: 'fluid', op: 'is', value: 'water' },
      { quantity: 'p2', op: 'lt', value: -5000 },
    ];
    expect(evaluateConditions(both, ctx)).toBe(false);
    expect(evaluateConditions(both, { ...ctx, p2: -6000 })).toBe(true);
    expect(evaluateConditions([], ctx)).toBe(false);
  });

  it('bilinmeyen veya sayı olmayan büyüklük sağlanmamış sayılır', () => {
    expect(evaluateConditions([{ quantity: 'yok', op: 'lt', value: 1 }], ctx)).toBe(false);
    expect(evaluateConditions([{ quantity: 'kayip', op: 'lt', value: 1 }], ctx)).toBe(false);
    expect(evaluateConditions([{ quantity: 'fluid', op: 'gt', value: 1 }], ctx)).toBe(false);
  });

  it('koşullardaki kimlikleri tekilleştirerek listeler', () => {
    expect(
      conditionQuantities([
        { quantity: 'p2', op: 'lt', value: 0 },
        { quantity: 'p2', op: 'gt', value: -10 },
        { quantity: 'fluid', op: 'is', value: 'air' },
      ]),
    ).toEqual(['p2', 'fluid']);
  });
});

describe('canlı metin', () => {
  const q = venturiSim.solve({ ...venturiSim.defaults(), a2: 12.5 });

  it('büyüklükleri Türkçe biçimlendirir', () => {
    expect(formatById(venturiSim, q, 'v2')).toBe('8,00 m/s');
    expect(formatById(venturiSim, q, 'deltaP')).toBe('30,0 kPa');
    expect(formatById(venturiSim, q, 'areaRatio')).toBe('4,00');
    expect(() => formatById(venturiSim, q, 'yok')).toThrow(/yok/);
  });

  it("belirteçleri span'a çevirir, geri kalan metni kaçışlar", () => {
    const html = renderLiveText('Hız <b>{{v2}}</b> & basınç {{ p2 }}', venturiSim, q);
    expect(html).toBe(
      'Hız &lt;b&gt;<span class="live" data-live="v2">8,00 m/s</span>&lt;/b&gt; &amp; basınç ' +
        // Boğaz basıncı, model geçersizken gerçek olmayan büyüklüklerdendir (`validity.affected`).
        '<span class="live" data-live="p2" data-live-guarded>20,0 kPa</span>',
    );
  });

  it('düz metindeki alt simgeyi işaretler; canlı değere dokunmaz', () => {
    expect(renderLiveText('σ_akma < {{v2}} iken A₂', venturiSim, q)).toBe(
      'σ<sub>akma</sub> &lt; <span class="live" data-live="v2">8,00\u202fm/s</span> iken A<sub>2</sub>',
    );
  });

  it('belirteç kimliklerini çıkarır', () => {
    expect(liveTokens('{{v1}} ve {{ areaRatio }} ama {tek} değil')).toEqual(['v1', 'areaRatio']);
    expect(liveTokens('belirteç yok')).toEqual([]);
  });

  it('tokenize metni sırayla düz metin ve belirteç parçalarına ayırır; boş parça üretmez', () => {
    expect(tokenize('{{v1}} ve {{ areaRatio }} ama {tek} değil')).toEqual([
      { live: 'v1' },
      { text: ' ve ' },
      { live: 'areaRatio' },
      { text: ' ama {tek} değil' },
    ]);
    expect(tokenize('belirteç yok')).toEqual([{ text: 'belirteç yok' }]);
    expect(tokenize('')).toEqual([]);
    // Doğrulayıcının gördüğü kimlikler ile quizin gösterdiği parçalar aynı dil bilgisinden çıkar.
    const text = 'A₁/A₂ = {{areaRatio}} iken {{ dynRatio }}';
    expect(tokenize(text).flatMap((part) => ('live' in part ? [part.live] : []))).toEqual(liveTokens(text));
  });
});
