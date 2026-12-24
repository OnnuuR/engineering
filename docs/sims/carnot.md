# Simülasyon notu: `carnot` (Carnot çevrimi)

Carnot Çevrimi ve T-s Diyagramı sayfasının simülasyonu (2026-12-22): dört adımdan geçen piston-silindir, T-s dikdörtgeni ve enerji çubukları.

**Neden yeni simülasyon.** Isı, iş, entropi ve çevrim var olan simülasyonların hiçbirinde yoktur.

**Karar.** Fizik `src/lib/physics/carnot.ts`, tanım `src/lib/sim/carnot.sim.ts`, görünüm `src/components/sims/carnot/`. Kontroller: T_L (200-450 K), T_H (550-1000 K), ikisi de 10 K adımla, ve bir çevrimde alınan ısı Q_H (600-1200 kJ, adım 100). Aralıklar örtüşmez; model her durumda geçerlidir, uyarı yoktur. Kontrol ΔS değil Q_H'dir: T_H yükselince alınan ısı aynı kalır, dikdörtgen uzar ve daralır, atılan ısı küçülür.

**Çizim.** Sıcaklık ekseni 0 K'den başlar ve ölçekler sabittir; birim testi çizilen alanları enerjiye karşı sınar. Piston, miktarı sabit tek atomlu ideal gazın hacmini izler (nR = 2,4 kJ/K); PdV toplamı aynı testte T-s alanına eşittir. Canlandırmanın hızı ölçek değildir. Kilitliyken dikdörtgen, çubuk ve değer çizilmez.

**Model varsayımları.** Dört adım da tersinirdir; gaz, ısı alışverişinde kaynakla aynı sıcaklıktadır. Kaynakların sıcaklığı değişmez, sürtünme ve ısı kaçağı yoktur.

**Renklerin anlamı.** Turuncu (`--c-dynamic`) sıcak kaynak ve alınan ısı, mavi (`--c-static`) soğuk kaynak ve atılan ısı, yeşil (`--c-elevation`) iştir; aynı renkler dikdörtgende ve çubuklarda kullanılır.

**Bilinen sınırlar.** Tersinmez çevrim, makinenin gücü ve süre modelde yoktur. Gazın cinsi seçilemez; yalnızca pistonun yerini belirler, ısıyı, işi ve verimi değiştirmez.

**Biçimlendirici.** Sayfayla birlikte `src/lib/format.ts` yüzde işaretini sayının önüne yazar (%50) ve K, °C, kJ, kJ/K birimlerini sayıya bağlar. İkincisi eski sayfalardan yalnızca Pitot'ta bir sıradan boşluğu dar bölünemez boşluğa çevirir ("268,65 K"); Sifon'daki "20 °C" içerikte zaten bağlı yazılıdır.
