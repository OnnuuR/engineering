# Simülasyon notu: `boltpreload` (ön yüklü cıvatalı bağlantı)

Kullanan sayfa: Cıvata Ön Yükü.

**Neden yeni simülasyon.** Depoda sıkılmış iki yayın paylaştığı bir yük yoktu: `tensile` tek çubuğu, `thermalwall` seri dirençleri çözer. Burada konu paralel çalışan iki yaydır ve biri (parçalar) yalnızca basabilir: basma bitince bağlantı açılır.

## Kapsam ve model

Cıvata (k_c) ile sıktığı parçalar (k_p) iki doğrusal yaydır. Dış yük eksenlidir ve cıvata başı ile somunun oturduğu yüzeylerden biner. Φ = k_c/(k_c + k_p).

| Durum | Cıvatadaki çekme F_c | Parçalardaki basma F_p |
| --- | --- | --- |
| P ≤ F_ön/(1 − Φ) | F_ön + Φ·P | F_ön − (1 − Φ)·P |
| P > F_ön/(1 − Φ) | P | 0 |

Her durumda F_c = F_p + P. Birim testi aynı kuvvetleri Φ'yi ve ayrılma formülünü kullanmadan, üst parçanın dengesinden ikiye bölmeyle yeniden bulur.

| Kontrol | Aralık | Açılış |
| --- | --- | --- |
| Dış yük P | 0-40 kN, adım 1 | 0 (gösteri 10'a götürür) |
| Ön yük F_ön | 0-40 kN, adım 1 | 20 |
| Rijitlik oranı k_p/k_c | 1-9, adım 1 | 4 |

Φ bu aralıkta 0,50 ile 0,10 arasındadır. En büyük çekme 60 kN'dur; kuvvet ekseninin sonu budur.

**Kalıcı uzama sınırı.** M12, 8.8 kalite cıvata için 84,3 mm² × 580 MPa = 48,9 kN. Aşılınca model hâlâ elastik hesaplar: kırmızı uyarı bunu yazar, `yields` bayrağı da modeli şüpheli sayar. Aşım yalnızca parçalar sıkılıyken olur (ayrılınca F_c = P ≤ 40 kN), bu yüzden iki uyarı hiç birlikte çıkmaz.

## Çizim

- **Kesit.** Yastık, parçaların cıvata çevresinde basılan bölgesidir: rengi ve şişkinliği F_p ile orantılıdır, basma bitince yok olur. Kesikli kenar aynı ön yükte dış yük yokkenki yastıktır; ikisinin arası boşalan basmadır. Cıvatanın rengi F_c ile orantılıdır, sınırı aşınca kırmızıdır. İki renk de 40 kN'da doyar: aynı kuvvet ikisini aynı oranda boyar.
- **Esneme.** Ezilme (F_p/k_p) ve boşluk ((P − P_ayr)/k_c) aynı abartılı ölçekle çizilir; lejant bunu söyler. Eşiğin hemen ötesindeki boşluk en az 3 px çizilir. Somunun diş üstünde ilerlemesi çizilmez.
- **Dış yük okları.** Kuyrukları başın ve somunun oturduğu yüzeylerdedir, boyları P ile orantılıdır. Aynı yüzeydeki iki ok birlikte P'dir; yazı bu yüzden ikisinin arasında, başın üstünde durur.
- **Işık.** Parçalar ayrılınca aradaki boşluk parlar.
- **Kuvvet çubukları.** Üstteki F_c, alttaki F_p ve ardından P: iki çubuk aynı yerde biter, bu denge denklemidir. Kesikli ön yük çizgisi P'yi ikiye böler: solunda basmadan eksilen (1 − Φ)·P, sağında cıvataya eklenen Φ·P. Ayrılınca da doğrudur: solunda F_ön, sağında P − F_ön kalır.
- **Telefonda ana etki.** 390 px'te (çizim 330 px, 5,1 px/kN) gösteri sonunda P 51 px'tir: 41 px'i çizginin solunda, 10 px'i sağında. 320 px'te 39 px'in 31'i soldadır. 10 kN'luk ok 390 ve 1280 px'te 21 px'tir.
- **Renkler.** Turuncu (`--c-dynamic`) çekme, mavi (`--c-static`) basma, pembe (`--c-mark`) dış yük, kırmızı (`--bad`) kalıcı uzama sınırı.

Kapı kilitliyken kesit açılıştaki hâliyle çizilir (dış yük yok), çubuklar boştur, tabloda değer yazmaz.

Parçalar ayrılınca tablonun Φ satırı "—" olur: pay ayrılmadan öncesinindir, o andan sonra eklenen çekme Φ·P değildir.

## Kararlar

- Not, geniş ekranda yan yana bir düzen öneriyordu. Kesit ile çubuklar her genişlikte alt alta kaldı: kuvvet ekseni bütün genişliği alınca 1 kN 1280 px'te 13 px oluyor ve ince dilim görünüyor.
- Kapının çeldiricisi "10 kN" yerine "28 kN" (ters pay): dört seçenek böylece hiçbiri, küçük kısmı, büyük kısmı ve tamamı diye sıralanır, doğru seçenek biçimiyle ayrılmaz.
- Gövdedeki canlı değerler dış yük ile parçaları ayıran dış yüktür. Φ canlı yazılmaz: kapı kilitliyken cevabı bir çarpmaya indirirdi.
- Lejant kısadır: 1024x768'de açıklama çizimle birlikte sığmazsa sol bölme yapışmaz ve klavyeyle gezerken çizimin üstü örtülür.

## Bilinen sınırlar

- Yük parçaların içinden bindiğinde cıvatanın payı Φ'den küçüktür; modelde yoktur, "Nerede bozulur?" anlatır.
- Conta doğrusal yay sayılır; sızdırmazlık için gereken en az basma, gevşeme, sıcaklık ve kaçık yük modelde yoktur.
- Dış yük 1 kN iken ok 2 px'tir ve çizginin sağındaki dilim (0,1-0,5 kN) çizginin kılıfı altında kalır; değerler tablodadır.
