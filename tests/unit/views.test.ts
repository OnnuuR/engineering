import { describe, expect, it } from 'vitest';
import { VIEWS } from '@/components/sims/views';
import { SIM_KEYS } from '@/lib/sim/registry';

describe('görünüm kaydı', () => {
  it('kayıt defterindeki her simülasyonun bir görünümü vardır; fazlası da yoktur', () => {
    // Tanımı olup görünümü olmayan simülasyonun sayfası derlenir ama laboratuvarı açılmaz;
    // tanımsız bir görünüm ise hiçbir sayfadan çağrılamayan ölü koddur.
    expect(Object.keys(VIEWS).sort()).toEqual([...SIM_KEYS].sort());
  });
});
