# Simülasyon notu: `exchanger` (iki akış düzeninde ısı değiştirici)

Isı Değiştiriciler: LMTD ve ε-NTU sayfasının simülasyonu (2026-12-23): aynı duvar, aynı iki su akımı, yan yana iki düzen (aynı yönlü ve ters akış).

**Neden yeni simülasyon.** `thermalwall` tek bir kesitte, sıcaklıkları verilmiş iki ortam arasındaki akıyı çözer; burada iki ortamın sıcaklığı da yol boyunca değişir. `boiling` ve `lumped` tek akımlı ya da akımsızdır.

**Görüntü: huni ile ray.** Her panelde yatay eksen ısı geçiş alanı, düşey eksen sıcaklıktır. İki şerit duvar boyunca iki suyun sıcaklığını gösterir. Aynı yönlü akışta şeritler huni gibi kapanır; eşit debili ters akışta ray gibi paralel gider. Sıcak suyun çıkış sıcaklığından yatay bir kesik çizgi geçer: soğuk şerit onu yalnızca ters akışta aşar, kapının sorusu budur. Çizimin altında aynı yatay ölçekte iki kanal ve aralarındaki duvar durur; okları akış yönünü söyler.

**Karar.** Fizik `src/lib/physics/exchanger.ts`, tanım `src/lib/sim/exchanger.sim.ts`, görünüm `src/components/sims/exchanger/`. Kontroller: ısı geçiş alanı (0,2-1,6 m², adım 0,1) ve soğuk suyun debisi (0,05-0,20 kg/s, adım 0,01). İkisi iki düzende ortaktır; düzen bir kontrol değildir, iki panel hep birlikte görünür.

**Model.** Sürekli rejim, dışarıya kayıp yok, faz değişimi yok. İki akım da su (c = 4180 J/(kg·K)), girişler 80 ve 20 °C, sıcak suyun debisi 0,10 kg/s, U = 1000 W/(m²·K); hepsi sabittir ve ekranda ya da varsayımlarda yazar. Çıkışlar ε-NTU ile bulunur: C_r = 1'de ters akışın formülü 0/0 olduğu için sınırı NTU/(1 + NTU) kullanılır. Yol boyunca sıcaklıklar üstel farktan gelir. ΔT_lm uç farklarından hesaplanır; Q = U·A·ΔT_lm eşitliği modelin girdisi değil, birim testinin denetimidir. Birim testi çıkışları, enerji dengesini adım adım çözen ve ε, NTU, logaritma kullanmayan bir hesapla da bulur.

**Izgara.** 240 durumda ters akış, aynı yönlü akışın 1,03-1,60 katı ısı geçirir. Soğuk çıkış sıcak çıkışı ters akışta 192 durumda aşar, aynı yönlü akışta hiç aşmaz. Eşit debide aynı yönlü akış 12,54 kW'ı (ε = 0,50) geçemez.

**Ölçek.** Yatay eksen her durumda 0-1,6 m², düşey eksen 20-80 °C'dir ve iki panelde aynıdır. Bir ızgara karesi 0,2 m² × 10 °C, yani U ile çarpılınca 2 kW'tır: iki şeridin arasındaki kareler geçen ısıyı verir. Şeritlerin iki ucunda sıcaklık yazılarına yer ayrılır; bu yer yazının ölçülen genişliğinden gelir, yazı büyüyünce çizim daralır. Telefonda paneller alt alta, 520 px'ten geniş sahnede yan yanadır. Gösteri sonunda soğuk çıkış, kesik çizginin 390 px'te 60, 320 px'te 48 pikselden çok üstündedir.

**Oklar.** Şeritler girişte noktayla başlar, çıkışta yarım ok ucuyla biter; sıcağınki şeridin üstünde, soğuğunki altındadır, böylece huninin ağzında ikisi de görünür. Dik oklar her 0,2 m²'nin ortasında sıcak şeritten soğuk şeride iner, boyları oradaki farktır. Fark 13 pikselden kısaysa ok çizilmez; huninin kapandığı yerde ok kalmaz.

**Renklerin anlamı.** Kırmızı (`--bad`) sıcak su, mavi (`--c-static`) soğuk su, turuncu (`--c-dynamic`) geçen ısı: Isıl Direnç Devreleri sayfasında da ısı akısı turuncudur. Renkten bağımsız işaretler: kanalların adı yazar, sıcak şerit hep üsttedir, ısı okla gösterilir.

**Kilit.** Kapı kapalıyken yalnızca kanallar, giriş sıcaklıkları ve alan çizilir; şeritler, geçen ısı, kesik çizgi ve çıkışlar çizilmez, tabloda "—" yazar. NTU açık kalır: girişlerden ve alandan gelir, cevabı söylemez.

**Bilinen sınırlar.** U sabittir; gerçekte debiyle büyür, kirlenmeyle küçülür. Çapraz akış, gövde-boru tipi, faz değiştiren akım ve dışarıya kayıp modelde yoktur; sayfanın Derinleş bölümünde anılır. En küçük alanda şeritler diktir ve yarım ok ucu duvarın ucundan birkaç piksel dışarı taşar; yazı ona yer bırakır.
