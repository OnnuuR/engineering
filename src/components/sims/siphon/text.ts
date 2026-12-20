import type { SimQuantities } from '@/lib/sim/types';
import { holePlace, siphonRegion, siphonText } from '@/lib/sim/siphon.sim';

/**
 * Görünümün ekran okuyucu metinleri (saf). Tuvalin adı sahnenin düzenini söyler, sayılar tablodadır;
 * özet, durulan her değişiklikten sonra bir kez okunur ve uyarının söylemesi gerekeni kendisi ekler.
 */

export function stageLabel(q: SimQuantities): string {
  return (
    `Su deposu; sol çeperde ${holePlace(q.drop as number)} bir delik, sağda tepesi yüzeyin ` +
    `${siphonText(q, 'crest')} üstünde olan bir sifon hortumu; çıkışı deliğin düzeyinde. Değerler tabloda.`
  );
}

export function summaryText(q: SimQuantities): string {
  switch (siphonRegion(q)) {
    case 'noFlow':
      return 'Akış yok: çıkış yüzeyden aşağıda değil.';
    case 'invalid':
      return `Delikten çıkış hızı ${siphonText(q, 'vHole')}; sifon için model geçerli değil: tepe buhar basıncına iniyor.`;
    case 'nearLimit':
      return (
        `Delikten ve sifondan çıkış hızı ${siphonText(q, 'vSiphon')}; tepede mutlak basınç ${siphonText(q, 'pCrest')}. ` +
        'Uyarı: tepe buhar basıncı sınırına yakın.'
      );
    default:
      return `Delikten ve sifondan çıkış hızı ${siphonText(q, 'vSiphon')}; tepede mutlak basınç ${siphonText(q, 'pCrest')}.`;
  }
}
