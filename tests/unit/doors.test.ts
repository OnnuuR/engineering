import { describe, expect, it } from 'vitest';
import { derivationDoorTitle, doorTeasers, firstAndRest, type DoorContent } from '@/lib/content/doors';

function content(overrides: Partial<DoorContent> = {}): DoorContent {
  return {
    misconceptions: [{ title: 'Sıvı tabana ağırlığı kadar basar' }, { title: 'Kap şekli' }, { title: 'Gösterge' }],
    applications: [{ title: 'Pascal fıçısı' }, { title: 'Su kulesi' }, { title: 'Baraj' }, { title: 'Musluk' }],
    worked: { steps: 3, fadedFields: 2 },
    depthFormulas: [],
    derivationSteps: 2,
    assumptions: 3,
    breaks: 3,
    sources: 3,
    reviewPending: false,
    ...overrides,
  };
}

describe('firstAndRest', () => {
  it('ilk öğeyi adıyla anar, kalanları sayar', () => {
    expect(firstAndRest(['a', 'b', 'c'])).toBe('a · +2');
  });

  it('tek öğede sayı yoktur, boş listede satır boştur', () => {
    expect(firstAndRest(['a'])).toBe('a');
    expect(firstAndRest([])).toBe('');
  });
});

describe('doorTeasers', () => {
  it('yanılgılar ve gerçek dünya: ilk başlık ve kalanların sayısı', () => {
    const teasers = doorTeasers(content());
    expect(teasers.yanilgilar).toBe('Sıvı tabana ağırlığı kadar basar · +2');
    expect(teasers.uygulamalar).toBe('Pascal fıçısı · +3');
  });

  it('çözümlü örnek: adım sayısı ve "Sıra sende" soruları', () => {
    expect(doorTeasers(content()).ornek).toBe('3 adım · Sıra sende: 2 soru');
    expect(doorTeasers(content({ worked: { steps: 4, fadedFields: 0 } })).ornek).toBe('4 adım');
  });

  it('türetim: derinleş formülü yoksa yalnızca sayılar', () => {
    expect(doorTeasers(content()).turetim).toBe('2 adım · 3 varsayım · 3 sınır');
  });

  it('türetim: derinleş formüllerinin adlarıyla başlar', () => {
    const teasers = doorTeasers(
      content({
        depthFormulas: [{ label: 'Yük biçimi' }, { label: 'Durma basıncı' }],
        derivationSteps: 4,
        assumptions: 5,
        breaks: 6,
      }),
    );
    expect(teasers.turetim).toBe('Yük biçimi, Durma basıncı · 4 adım · 5 varsayım · 6 sınır');
  });

  it('sıfır olan sayı satıra girmez', () => {
    expect(doorTeasers(content({ assumptions: 0, breaks: 0 })).turetim).toBe('2 adım');
  });

  it('kaynaklar: hakem bekleyen sayfada inceleme notu önce anılır', () => {
    expect(doorTeasers(content()).kaynaklar).toBe('3 kaynak');
    expect(doorTeasers(content({ reviewPending: true, sources: 5 })).kaynaklar).toBe('Hakem incelemesi bekliyor · 5 kaynak');
  });

  it('içerik değişince satır da değişir: elle yazılmış metin yoktur', () => {
    const one = doorTeasers(content({ misconceptions: [{ title: 'Tek yanılgı' }] }));
    expect(one.yanilgilar).toBe('Tek yanılgı');
  });
});

describe('derivationDoorTitle', () => {
  it('derinleş formülü varsa başlık onları da anar', () => {
    expect(derivationDoorTitle(true)).toBe('Diğer formüller, türetim ve sınırlar');
    expect(derivationDoorTitle(false)).toBe('Türetim ve sınırlar');
  });
});
