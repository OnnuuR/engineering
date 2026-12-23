import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getSim } from '@/lib/sim/registry';

/**
 * Paylaşılan simülasyon deposu. Depo modül düzeyinde durum tutar; her test temiz
 * bir kopyayla başlar.
 */
type Store = typeof import('@/lib/sim/store');

let store: Store;

beforeEach(async () => {
  vi.resetModules();
  store = await import('@/lib/sim/store');
  store.initSim(getSim('venturi'), { fluid: 'water', v1: 2, a2: 50, p1: 50_000, loss: false });
});

describe('userSetParams: ada dışından gelen kullanıcı değişikliği', () => {
  const CARBURETOR = { fluid: 'air', v1: 4, a2: 5, p1: 0 };

  it('tahmin kapısı kapalıyken hiçbir şeyi değiştirmez ve eylem bildirmez', () => {
    const before = store.simParams.get();
    const actions = vi.fn();
    store.simUserAction.listen(actions);

    expect(store.userSetParams(CARBURETOR)).toBe(false);
    expect(store.simParams.get()).toEqual(before);
    expect(actions).not.toHaveBeenCalled();
  });

  it('kapı açıkken uygular; dinleyiciler değişiklikten ÖNCE çalışır', () => {
    store.simGateOpen.set(true);
    // Laboratuvar bu anda gösteriyi durdurur; sıra tersine olsaydı süren gösteri yeni değeri ezerdi.
    const seen: unknown[] = [];
    store.simUserAction.listen(() => seen.push(store.simParams.get().a2));

    expect(store.userSetParams(CARBURETOR)).toBe(true);
    expect(seen).toEqual([50]);
    expect(store.simParams.get()).toMatchObject(CARBURETOR);
  });
});

describe('togglePin: formül terimini sabitler', () => {
  it('terimi sabitler ve vurgular; aynı terim yeniden seçilince ikisi de kalkar', () => {
    store.togglePin('static');
    expect(store.simPinned.get()).toBe('static');
    expect(store.simHighlight.get()).toBe('static');

    store.togglePin('static');
    expect(store.simPinned.get()).toBeNull();
    expect(store.simHighlight.get()).toBeNull();
  });

  it('başka bir terim seçilince sabitleme ona geçer', () => {
    store.togglePin('static');
    store.togglePin('dynamic');
    expect(store.simPinned.get()).toBe('dynamic');
    expect(store.simHighlight.get()).toBe('dynamic');
  });

  it('`null` sabitlemeyi her durumda kaldırır; geçici vurgu da sabit terime değil boşa döner', () => {
    store.togglePin(null);
    expect(store.simPinned.get()).toBeNull();

    store.togglePin('dynamic');
    store.simHighlight.set('static'); // fare başka bir terimin üzerinde
    store.togglePin(null);
    expect(store.simPinned.get()).toBeNull();
    expect(store.simHighlight.get()).toBeNull();
  });
});

describe('simDemoPending: gösteri bekliyor', () => {
  it('başlangıçta kapalıdır: kapısı önceden cevaplanmış sayfada metin simülasyonu hemen izler', () => {
    expect(store.simDemoPending.get()).toBe(false);
  });
});

describe('snapParam: sayısal parametreyi kaydırıcı adımına oturtur', () => {
  it('yarıda kalan gösterinin bıraktığı ara değeri en yakın adıma yuvarlar', () => {
    store.setParams({ a2: 33.3333333 }); // normalize yalnızca aralığa sıkıştırır, adıma oturtmaz
    expect(store.simParams.get().a2).toBe(33.3333333);
    store.snapParam('a2');
    expect(store.simParams.get().a2).toBe(33.5);
  });

  it('adımdaki değere dokunmaz: aboneler boşuna uyarılmaz', () => {
    store.setParams({ a2: 12.5 });
    const changes = vi.fn();
    store.simParams.listen(changes);
    store.snapParam('a2');
    expect(store.simParams.get().a2).toBe(12.5);
    expect(changes).not.toHaveBeenCalled();
  });

  it('ondalık adımlarda kayan nokta artığı bırakmaz', () => {
    store.setParams({ v1: 2.96 });
    store.snapParam('v1');
    // 0,2 + 28 × 0,1 çıplak hesapla 3,0000000000000004 verir.
    expect(store.simParams.get().v1).toBe(3);
  });

  it('adım, parametrenin o anki aralığından okunur (hava için giriş basıncı 10 Pa adımlıdır)', () => {
    store.setParams({ fluid: 'air', p1: 204 });
    store.snapParam('p1');
    expect(store.simParams.get().p1).toBe(200);
  });

  it('sayısal olmayan parametreyi olduğu gibi bırakır', () => {
    const before = store.simParams.get();
    store.snapParam('fluid');
    store.snapParam('loss');
    expect(store.simParams.get()).toEqual(before);
  });
});

describe('initSim: sayfanın çizim seçenekleri', () => {
  it('göstergeli sayfada depo 400 kPa\'lık hattı kırpmaz; seçeneksiz sayfada aralık 200 kPa\'da biter', async () => {
    // "Hat basıncı iki katı" hazır ayarı setParams ile, o anki duruma yama olarak uygulanır; depo sayfanın
    // tanımını kullanmalı. Ayar giriş hızını vermez: öğrencinin v₁'i (burada 4 m/s) ve farkı yerinde kalır.
    vi.resetModules();
    const meter = await import('@/lib/sim/store');
    meter.initSim(getSim('venturi'), { fluid: 'water', v1: 2, a2: 12.5, p1: 200_000, loss: false }, { meter: true });
    meter.setParams({ v1: 4 });
    meter.setParams({ fluid: 'water', a2: 12.5, p1: 400_000, loss: false });
    expect(meter.simParams.get()).toMatchObject({ v1: 4, p1: 400_000 });
    expect(meter.simQuantities.get().deltaP).toBeCloseTo(120_000, 6);

    store.setParams({ p1: 400_000 });
    expect(store.simParams.get().p1).toBe(200_000);
  });
});
