import { describe, expect, it } from 'vitest';
import { formatLoss } from '@/components/sims/venturi/readout';
import { formatPressure, joinValue } from '@/lib/format';
import { solveVenturi } from '@/lib/physics/venturi';
import { toVenturiInput } from '@/lib/sim/venturi.sim';

const plain = (text: string) => text.replace(' ', ' ');

describe('kalıcı kaybın yazımı', () => {
  it('gösteri sonunda kayıp 1,05 kPa yazar: tablodaki 50,0 − 49,0 farkıyla çelişmez', () => {
    const result = solveVenturi(toVenturiInput({ fluid: 'water', v1: 2, a2: 20, p1: 50_000, loss: true }));
    // Giriş-boğaz farkı ½·1000·(5² − 2²) = 10,5 kPa; %10'u 1050 Pa.
    expect(result.loss).toBeCloseTo(1050, 6);
    expect(plain(formatLoss(result.loss))).toBe('1,05 kPa');
    // Genel basınç yazımı aynı değeri "1,1 kPa" yazardı; çıkış basıncı ise tabloda 49,0 kPa görünür.
    expect(plain(joinValue(formatPressure(result.loss)))).toBe('1,1 kPa');
    expect(plain(joinValue(formatPressure(result.p3Gauge)))).toBe('49,0 kPa');
  });

  it('1-10 kPa arasında iki ondalık, dışında genel basınç yazımı', () => {
    expect(plain(formatLoss(3000))).toBe('3,00 kPa');
    expect(plain(formatLoss(9994))).toBe('9,99 kPa');
    expect(plain(formatLoss(999))).toBe('999 Pa');
    expect(plain(formatLoss(96))).toBe('96 Pa');
    expect(plain(formatLoss(10_000))).toBe('10,0 kPa');
    expect(plain(formatLoss(1_123_200))).toBe('1,12 MPa');
  });

  it('değer ile birim arasında dar bölünemez boşluk vardır', () => {
    expect(formatLoss(1050)).toBe('1,05 kPa');
  });
});
