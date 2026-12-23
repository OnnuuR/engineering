# Burulma simülasyonu (`torsion`)

Kullanan sayfa: Burulma: Milin İçindeki Kayma.

## Neden yeni simülasyon

Mohr dairesi (`mohr`) bir noktanın gerilmesini, burkulma (`buckling`) eğilen kolonu, çekme deneyi (`tensile`) çubuğun uzamasını çizer. Hiçbirinde kesit boyunca değişen bir kayma gerilmesi, delik açılan bir mil ya da dönen bir uç yoktur. Bu sayfanın görüntüsü ise deliğin milden çıkardığı göbektir: kütledeki payı büyük, torktaki payı küçüktür.

## Kapsam ve model

- Fizik `src/lib/physics/torsion.ts`, tanım `src/lib/sim/torsion.sim.ts`, görünüm `src/components/sims/torsion/`.
- Daire ya da halka kesitli, düz, elastik mil; uçlardan uzak kesit, yalnızca tork. `J = π·d⁴(1 − k⁴)/32`, `τ(r) = T·r/J`, `φ = T·L/(G·J)`. Sabitler: L = 1 m, G = 80 GPa, yoğunluk 7850 kg/m³. `k` iç çapın dış çapa oranıdır.
- Tork sağ el kuralıyla kesitten dışarı artıdır: kesite dışarıdan bakınca saat yönünün tersine döndürür. Sayfa gerilmenin büyüklüğünü yazar.
- Dolu milde merkezden dış yarıçapın x katına kadar olan bölüm kütlenin x²'sini, torkun x⁴'ünü taşır. Eşit kalınlıkta dört halkanın tork payı içten dışa %0,4, %5,9, %25,4 ve %68,4'tür.
- Tablo ve çubuklar, aynı torku taşıyan aynı dış çaplı dolu mille karşılaştırır; oranlar tork ve çaptan bağımsızdır.

| Durum | J | En büyük kayma gerilmesi | Dönme açısı | Kütle |
| --- | --- | --- | --- | --- |
| 600 N·m, 40 mm, dolu | 25,1 cm⁴ | 47,7 MPa | 1,71° | 9,86 kg |
| 600 N·m, 40 mm, k = 0,5 | 23,6 cm⁴ | 50,9 MPa (%107) | 1,82° | 7,40 kg (%75) |
| 600 N·m, 40 mm, k = 0,8 | 14,8 cm⁴ | 80,9 MPa (%169) | 2,90° | 3,55 kg (%36) |
| 600 N·m, 50 mm, k = 0,6 | 53,4 cm⁴ | 28,1 MPa | 0,80° | 9,86 kg |
| 600 N·m, 60 mm, dolu | 127,2 cm⁴ | 14,1 MPa | 0,34° | 22,20 kg |

Dördüncü satırın kütlesi ilk satırınkiyle tam aynıdır (50²·(1 − 0,36) = 40²): "Baştaki kütleyle boşluklu mil" hazır ayarı bunun içindir.

## Kontroller ve aralıklar

- `k` 0-0,8 (adım 0,05), tork 0-1000 N·m (adım 50), dış çap 40-70 mm (adım 5): 2499 durum.
- Izgarada en büyük gerilme 134,8 MPa, en büyük dönme 4,83°'dir. 250 MPa'da akan çeliğin kaymada akması (250/√3, yaklaşık 144 MPa) aşılmaz; uyarı bölgesi yoktur. `k` 0,8'de biter, çünkü daha ince cidar burulurken buruşabilir ve model bunu hesaplamaz.

## Çizim ve renkler

- Kesit, çıkan göbek ve milin kalınlığı aynı ölçektedir (70 mm'lik mil ile 56 mm'lik göbek yan yana sığacak kadar); milin boyu ölçekli değildir. Ölçek durumla değişmez.
- Mavi: halkanın dolu milde taşıdığı tork payı, payla orantılı. Delik açılınca halkanın rengi değişmez; göbek kendi soluk halkalarını götürür. Turuncu: kayma gerilmesi (oklar ve alttaki çubuk). Pembe: yüzeye boydan çizilmiş boya çizgisi ve kesitteki ucu. Gri: kütle. Beyaz: tork.
- Oklar dikey çapın üstünde, kalan halka sınırlarındadır; tepede sola, dipte sağa bakar. Boyları gerilmeyle orantılıdır; en büyük gerilmenin (134,8 MPa) oku 33 mm'ye karşılık gelir.
- Yandan görünüşte serbest uç sağdadır ve kesite oradan bakılır: bakan yüz kesitte soldadır, tork onu aşağı döndürür. Dönme iki görünüşte de 10 kat büyütülür (en çok 48,3°).
- Alttaki iki çubuğun %100 çizgisi sabittir: aynı dış çaplı dolu mil. Turuncu çubuğun boyu gerilmenin kendisi değil, bu dolu mile oranıdır: yalnızca `k`'ye bağlıdır, tork ve çapla değişmez. Gerilmenin kendisini okların boyu ve tablo verir.
- Kaydırıcılar adım adım gider, çizim arayı 280 ms'de kapatır; yazılar her zaman durumun sayısıdır. Hareket azaltılmışsa kayma yoktur. Sürekli hareket olmadığı için duraklatma düğmesi de yoktur.
- Gösteri k'yi 0'dan 0,5'e götürür. 390 px'lik telefonda 46 piksellik delik açılır, kütle çubuğu 47 piksel kısalır, gerilme çubuğu 12 piksel uzar; 320 px'te 37, 36 ve 10 piksel.
- Kilitliyken kesit tek renktir; delik, göbek, halka payları, oklar ve çubuklar çizilmez, tablo "—" yazar.

## Bilinen sınırlar

- Çizim ve tablo yalnızca aynı dış çaplı dolu mille karşılaştırır. "Baştaki kütleyle boşluklu mil" ayarında turuncu çubuk bu yüzden %100'ü geçer; aynı kütledeki 40 mm'lik dolu mil (47,7 MPa) çizilmez, ayarın açıklamasında ve kardan kartında yazılır.
- Kare ve açık kesit (çarpılma), akmadan sonrası, cidarın buruşması ve kama yuvası ya da kademedeki gerilme yığılması modelde yoktur; sayfa bunları "Nerede bozulur?" altında anar.
- Kalın ve az yüklü milde oklar birkaç piksele iner; yarım pikselden kısa ok çizilmez. Ölçek bunun için değiştirilmez.
- Dar ekranda ya da geniş yazı tipinde çizim göbeğin çapını ve gerilmenin MPa değerini yazmaz. Gerilme tablodadır; göbeğin çapı k·d'dir ve ekran okuyucu özetinde de okunur.
