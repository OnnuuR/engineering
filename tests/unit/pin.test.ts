import { describe, expect, it } from 'vitest';
import { paneFit, type PaneMeasure } from '@/lib/layout/pin';

/** 1280x800, Bernoulli: çizim 436 px, araç satırı ve açıklama 120 px, uyarı yok. */
const base: PaneMeasure = { pane: 556, stage: 436, alerts: 0, readerTop: 122.8, viewport: 800, gap: 16 };

describe('sol bölmenin yapışma kararı', () => {
  it('kalıcı kısım çubukların altında ekrana sığıyorsa yapışır, üst kenar kaydırma payıdır', () => {
    expect(paneFit(base)).toEqual({ pinned: true, top: 122.8, rest: 120 });
  });

  it('uyarı karara girmez: bölme yapışık kalır, yalnızca taşan kadar yukarı kayar', () => {
    // 154 px'lik uyarı ve 12 px satır aralığı: bölme 722 px, ekranın altına 60,8 px taşar.
    const fit = paneFit({ ...base, pane: 722, alerts: 166 });
    expect(fit.pinned).toBe(true);
    expect(fit.top).toBeCloseTo(62, 6);
    expect(fit.rest).toBe(120);
  });

  it('uyarı ekrana sığıyorsa bölme yerinden oynamaz', () => {
    expect(paneFit({ ...base, pane: 600, alerts: 44 }).top).toBe(122.8);
  });

  it('kalıcı kısım sığmıyorsa (kısa ekran, çizimin alt sınırı) yapışmaz', () => {
    expect(paneFit({ ...base, viewport: 600 }).pinned).toBe(false);
  });

  it('bütçeyle tam sığan bölme yuvarlamada düşmez (yarım piksel pay)', () => {
    // Çizim, CSS bütçesinin verdiği en çok yükseklikte: 800 - 122.8 - 120 - 16 = 541.2.
    expect(paneFit({ ...base, stage: 541.2, pane: 661.2 }).pinned).toBe(true);
    expect(paneFit({ ...base, stage: 541.2, pane: 661.9 }).pinned).toBe(false);
  });

  it('çizimin dışındaki kalıcı yükseklik yukarı yuvarlanır: bütçe hiçbir zaman eksik kalmaz', () => {
    expect(paneFit({ ...base, pane: 556.2 }).rest).toBe(121);
    expect(paneFit({ ...base, pane: 702.2, alerts: 146 }).rest).toBe(121);
  });
});
