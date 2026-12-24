# Simülasyon notu: `refrigeration` (buhar sıkıştırmalı soğutma)

Buhar Sıkıştırmalı Soğutma sayfasının simülasyonu (2026-12-23): düşey ekseni sıcaklık olan bir ısı asansörü.

**Neden yeni simülasyon.** `rankine` su tablosuna ve iş veren bir çevrime bağlıdır; `carnot` ideal gazlı bir pistonu çizer. Isıyı soğuk yerden sıcak yere taşıyan bir makine ve soğutucu akışkan var olanların hiçbirinde yoktur.

**Karar.** Fizik `src/lib/physics/refrigeration.ts`, tanım `src/lib/sim/refrigeration.sim.ts`, görünüm `src/components/sims/refrigeration/`. Kontroller: yoğuşma sıcaklığı T_y (30-60 °C, adım 1), buharlaşma sıcaklığı T_b (−30-0 °C, adım 1), kompresörün izentropik verimi η_k (%70-100, adım 5). Dolabın içi 4 °C, mutfak 25 °C, dolaptan alınan ısı 100 kJ'de sabittir; üçü de çizimde ya da lejantta yazar.

**Aralıkların gerekçesi.** T_b en çok 0, T_y en az 30 °C'dir: akışkan her durumda dolaptan soğuk, mutfaktan sıcaktır, iki ısı oku da hep aşağı bakar. COP 1,03 ile 7,82 arasındadır; "COP çizimde her durumda 1'den büyüktür" cümlesi bu aralıkta doğrudur. Aynı kompresörle iş yalnızca yolun (T_y − T_b) boyuna göre sıralanır: 1 °C kısa yolun her durumu, uzun yolun her durumundan az iş ister (derleme testi bütün ızgarada sınar).

## Model

1: T_b'de doymuş buhar. 2: kondenser basıncı, h₂ = h₁ + (h_2s − h₁)/η_k. 3: T_y'de doymuş sıvı. 4: h₄ = h₃. Alınan ısı h₁ − h₃, iş h₂ − h₁; çizimdeki enerjiler 100 kJ'ye ölçeklenir (W = 100/COP).

| Durum (T_b; T_y; η_k) | COP | W (100 kJ için) | T₂ | Yeri |
| --- | --- | --- | --- | --- |
| −10; 60; %70 | 1,66 | 60,3 kJ | 84 °C | açılış, "Tozlu, dar yer" |
| −10; 35; %70 | 3,25 | 30,7 kJ | 54 °C | gösteri sonu, "Havadar arka yüz" |
| −30; 45; %70 | 1,48 | 67,4 kJ | 79 °C | "Dondurucu bölmeli dolap" |
| −10; 45; %70 | 2,46 | 40,6 kJ | 66 °C | üçüncü quiz maddesi |
| −20; 40; %80 | 2,45 | 40,8 kJ | 59 °C | çözümlü örnek |

**R-134a tablosu.** `src/data/r134a-table.json`, PyPI'daki `CoolProp` 8.1.0 paketiyle `scripts/generate-r134a-table.py` tarafından üretilir (hâl denklemi Tillner-Roth, 1994). Doyma satırları −30-60 °C, kızgın buhar satırları yedi kondenser basıncı içindir; düğümler 5 °C'dir. İzentropik iş düğümden düğüme dh = T ds ile bulunur. Tablosuz hesaba göre COP en çok %0,12, T₂ en çok 0,05 °C sapar; birim testi on üç çevrimi paketin doğrudan hesabıyla karşılaştırır. Entalpinin sıfırı pakete özgüdür: başka tabloyla yalnızca farklar karşılaştırılır.

## Çizim ve renkler

- Düşey eksen −30-60 °C'dir ve sabittir. Solda dolabın, sağda mutfağın katı; akışkanın iki durağı (buharlaştırıcı, kondenser) kendi sıcaklığındadır. Isının geçtiği yüzler sıcaklığın tam yüksekliğinde durur, bu yüzden ısı okunun boyu sıcaklık farkıdır.
- Okların gövde kalınlığı enerjiyle orantılıdır, ölçek yalnızca tuvalin genişliğinden gelir. Mutfağa dökülen okun solundaki mavi şerit alınan ısı, sağındaki yeşil şerit iştir; mavi şerit yerinden oynamaz.
- Açık mavi (`--c-static`) dolaptan alınan ısı, yeşil (`--c-elevation`) iş, koyu mavi (`--c-static-deep`) soğuk akışkan, turuncu (`--c-dynamic`) sıcak akışkan, gri katlar ve vana borusu. Kompresörün arkasındaki soluk mavi bant, akışkanla yukarı çıkan yüktür.
- Kompresör akışkanı yoğuşma sıcaklığından daha sıcağa (T₂) çıkarır; çizimde üst durak T_y'dedir, T₂ tabloda yazar.
- Q_L ve Q_H simgeleri boylu okun içinde, kısa okun sağındadır. 262 piksellik sahnede (320 px'lik telefon) kısa ve geniş Q_H okunun simgesi sığmayabilir; toplam satırı her durumda yazılır. Geniş metin aralığında simgeler toplam satırından düşer, sayılar kalır.
- Kilitliyken yalnızca eksen ile iki kat çizilir: okların kalınlığı ve toplam kapının cevabını verirdi.

**Telefonda ana etki.** Gösteri kondenseri 390 px'te 85, 320 px'te 80 pikselden çok indirir; işin oku yaklaşık 30'dan 15 piksele incelir.

## Bilinen sınırlar

- Aşırı kızdırma, aşırı soğutma, boru ve eşanjör basınç kaybı, kompresörden ısı kaybı yoktur.
- Dolabın içi ve mutfak sabittir: kapının açık bırakılması ya da odanın ısınması modelde yoktur. Kapının cevabı enerji dengesinden gelir (Q_H − Q_L = W), buharlaşma sıcaklığından değil.
- Yazılan W'den elle hesaplanan COP, son basamakta tablodakinden 1 birim ayrılabilir (yuvarlama).
- Basınç-entalpi (p-h) diyagramı çizilmez; Derinleş'te sözle anlatılır.
