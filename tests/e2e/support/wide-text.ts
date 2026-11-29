/**
 * Site kendi yazı tipini taşımaz: metin, cihazın sistem yazı tipiyle çizilir ve
 * genişliği makineden makineye değişir (CI'daki DejaVu Sans, Inter'den yaklaşık
 * %10 geniştir). Yerleşim testleri tek bir makinenin yazı tipine güvenmesin diye
 * aynı senaryolar bu stille de koşar.
 *
 * Değerler WCAG 1.4.12 (Metin Aralığı) ölçütünün genişliği etkileyen ikisidir:
 * harf aralığı 0,12 em, sözcük aralığı 0,16 em. Her makinede aynı sonucu verir
 * ve en geniş sistem yazı tipinden daha zorlayıcıdır.
 */
export const WIDE_TEXT = '* { letter-spacing: 0.12em !important; word-spacing: 0.16em !important; }';
