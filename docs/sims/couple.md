# Moment ve kuvvet çifti simülasyonu (`couple`)

Kullanan sayfa: Moment ve Kuvvet Çifti.

## Neden yeni simülasyon

Serbest cisim diyagramının sahnesinde (`freebody`) yük kola asılıdır ve moment merkezi hep mafsaldır. Bu sayfanın fikri ise moment merkezinin gezmesidir: cıvatanın yeri değişir, çiftin momenti değişmez. Orada ne kuvvet çifti ne gezen bir tutunma noktası vardır. Ok, ortak statik parçasıdır (`statics/Arrow.svelte`); dönme yayı bu klasördedir (`turnArc`).

## Kapsam ve model

- Duvara tek cıvatayla tutturulmuş rijit ve ağırlıksız levha. Sağda yukarı, solda aşağı 50 N; etki çizgileri x = +d/2 ve x = −d/2. İkisi de sabit büyüklüktedir.
- Moment iki boyutlu çapraz çarpımdır, saat yönünün tersi artıdır (dersin ortak kuralı). Yazılan M kuvvetlerin momentidir; cıvata levhaya ona eşit ve zıt momenti uygular.
- `M_sağ = F(d/2 − x)`, `M_sol = F(d/2 + x)`, çiftte `M = F·d`. Kol 0,4 m iken cıvata ortada 10 + 10, sağdaki çizginin üstünde 0 + 20, 0,6 m sağda −20 + 40 N·m.
- Soldaki kuvvet kalkınca tek kuvvet ortadan d/2 uzakta kalır; moment cıvatanın yerine bağlıdır, bileşke 50 N'dur.
- Aralıklar: cıvata −0,6 ile 0,6 m (0,05 m adım), kol 0,2-0,6 m (0,1 m adım). Kolun adımı cıvatanınkinin iki katıdır, bu yüzden cıvata her kolda etki çizgisinin tam üstüne gelebilir. Çiftte M 10-30 N·m, tek kuvvette −25 ile 45 N·m arasındadır.
- Model her durumda geçerlidir; uyarı yoktur.

## Çizim ve renkler

- Bütün katlar aynı yatay ölçeği kullanır ve ölçek durumla değişmez. Bir şeridin eni moment kolu, boyu kuvvet okunun boyudur; alanı momenttir. Üstteki kat sağdaki, alttaki kat soldaki kuvvetindir.
- Toplam çubuğunun boyu da kuvvettir, eni M/F'tir. Çiftte çubuk iki etki çizgisinin tam arasına düşer: şeritler cıvata çizgilerin arasındayken onu birlikte doldurur, cıvata dışarıdayken eksi şerit artı şeridin fazlasını örter. Bu parça çubuğun yanında silik ve kesikli durur.
- Turuncu: kuvvetler ve etki çizgileri. Yeşil: saat yönünün tersine moment. Pembe ve taralı: saat yönünde moment. Mavi: cıvatanın levhaya uyguladığı kuvvet ve moment (Serbest Cisim Diyagramı'nda mesnet tepkisinin rengi). İşaret renkten başka taramayla, + ve − ile ve dönme yayıyla da okunur.
- Durum adım adım değişir, çizim arayı kayarak kapatır (90-900 ms); yazılar her zaman durumun sayısıdır. Hareket azaltılmışsa kayma yoktur. Sürekli hareket olmadığı için duraklatma düğmesi de yoktur.
- Gösteride cıvata 0,6 m gezer: 390 px'lik telefonda 134, 320 px'te 100 piksel.
- Kapı kilitliyken yalnızca levha, kuvvetler ve cıvata çizilir; kollar, momentler ve bileşke tabloda "—" yazar.

## Bilinen sınırlar

- Eğik kuvvet, eşit olmayan kuvvetler ve düzlem dışı moment modelde yoktur; sayfanın Derinleş bölümünde anlatılır.
- Cıvatanın dönmeyi önlemesi sıkma kuvvetinin sürtünmesiyledir; kayma sınırı hesaplanmaz.
- Kol 0,2 m iken toplam çubuğu telefonda 45, 320 px'te 33 pikseldir.
