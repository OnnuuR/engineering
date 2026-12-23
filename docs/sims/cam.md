# Kam simülasyonu (`cam`)

Kam Profilleri sayfasının simülasyonu: dönen kam, sivri uçlu izleyici ve bir turun yol, hız ve ivme şeritleri.

## Neden yeni simülasyon

Profilini istenen hareketin belirlediği bir parça ve onu okuyan izleyici var olan simülasyonların hiçbirinde yoktur. `involute` da profil döndürür, ama orada biçim sabittir ve amaç sabit orandır; `fourbar` hareketi çubuk boylarından çıkarır.

## Kapsam ve model

- `r(θ) = r_b + s(θ)`, `v = ω·ds/dθ`, `a = ω²·d²s/dθ²`. Bir tur: 0-30° altta bekle, 30-120° çık, 120-180° üstte bekle, 180-270° in, 270-360° altta bekle. Kalkış h = 20 mm, temel daire r_b = 40 mm, yükselme açısı β = 90°. İniş, çıkışın aynasıdır.
- Yasalar (`x` çıkışın payı): sabit hız `s = h·x`, harmonik `s = h(1 − cos πx)/2`, sikloid `s = h(x − sin 2πx/2π)`. Tepeler aynı sırayla `v = (1; π/2; 2)·hω/β`, `a = (sınırsız; π²/2; 2π)·hω²/β²`.
- 300 d/dk: tepe hız 0,400, 0,628 ve 0,800 m/s; tepe ivme sınırsız, 39,5 ve 50,3 m/s². 200'de 17,5 ve 22,3; 400'de 70,2 ve 89,4.
- Köşede (sabit hız, 30°, 120°, 180°, 270°) `solve` ivmeyi `±Infinity` döndürür, `aMax` da `Infinity`dir: üst sınır koyan görev koşulu o yasada kendiliğinden sağlanmaz. Sıçrama açısında yazılan değer sıçramanın sonrasıdır.
- Birim testi tepeleri çıkış süresinden, türevleri sayısal farktan yeniden bulur; köşede ikinci fark adım yarılandıkça iki katına çıkar. Basınç açısı en çok 27,4°'dir (sikloid), yani profil izleyiciyi yatağında sıkıştırmaz.

## Aralıklar

Hareket yasası (üç seçenek), kamın açısal hızı 200-400 d/dk (adım 20), kam açısı 0-360° (adım 1). Zaman kontrol değildir: hareketi kam açısı ilerletir, her durumun tek bir karesi vardır; duraklatma düğmesi bu yüzden yoktur. Açısal hız çizimi döndürmez, hız ve ivme eğrilerini büyütür. Uyarı ve geçerlilik bildirimi yoktur.

## Çizim ve renkler

- **Yol iki yerde aynı mavidir** (`--c-static`): şeritte açık, temel dairenin çevresinde sarılı. İzleyicinin altındaki mavi çubuk o andaki yoldur, altındaki gri çizgi r_b'dir. Kam saat yönünün tersine döndüğü için sırası gelen nokta izleyicinin sağındadır; eğri kama saat yönünde sarılır.
- Hız turuncu (`--c-dynamic`), ivme beyazdır (`--text`). Üç şeridin açı ekseni ortaktır, ince beyaz çizgi kam açısıdır.
- **Köşe, basamak, iğne kırmızıdır** (`--bad`): yol eğrisindeki köşeden inen kesik çizgi hızdaki basamağı ve ivmedeki iğneyi bulur. İğnenin ok başı şeridin kenarındadır: değeri yoktur, orada bitmez; bu yüzden o açıda ivmenin noktası da çizilmez.
- Yukarı iğnenin köşesinde kamın içinde, yüzü köşeye dayanmış bir çekiç vardır: kam izleyiciye vurur. Aşağı iğnenin köşesinde izleyicinin ucu kamın dışında, havada çizilir: izleyici kopar, sonra düşer. İşaretler kamla döner; vuruş ışınları köşe ucun altına geldikten sonraki 6° boyunca görünür.
- Sarı (`--warn`) çizgi ivmenin basamağıdır; yalnızca harmoniktedir.
- Ölçekler sabittir: ±1,1 m/s, ±90 m/s², 20 mm. Telefonda (390 px) iğne 45, izleyicinin kalkışı 28 pikseldir. Sabit hız ile sikloidin yol eğrileri en çok 3,2 mm, yani şeritte 6 piksel ayrılır: yol neredeyse aynı kalırken köşe, çekiç ve iğne gider.
- Sabit hız kamının çevresi çıkışın başında 17,7°, sonunda 12,0° kırılır; birim testi kırığı çizilen köşelerden okur.
- Kapı kilitliyken yalnızca yol çizilir: hız ile ivme şeritleri boştur, köşe işareti yoktur, tablo hız ve ivme için "—" yazar.

## Bilinen sınırlar

- Rijit parçalar: çarpmanın kuvveti, kopan izleyicinin nereye düşeceği, yay ve esneme hesaplanmaz. İzleyici çizimde kama hep değer; havadaki uç yalnızca olayı gösterir.
- Yalnızca sivri uçlu, ekseni merkezden geçen izleyici vardır. Makaralı ve düz yüzlü izleyici, kaçıklık, kalkışın ya da β'nın değiştirilmesi ve öbür yasalar (değiştirilmiş sinüs, polinom) yoktur; sayfa makarayı ve küçük temel daireyi yalnızca anar.
