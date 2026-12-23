# Simülasyon notu: `curvilinear` (virajdaki araba ve radar)

Eğrisel Hareket sayfasının simülasyonu (2026-12-23): kuş bakışı bir yolda araba, yolun kıyısında onu izleyen radar.

## Neden yeni simülasyon

Coriolis'in dönen tablası uymaz: orada cisim dönen bir yüzeyin üstünde yürür. Burada yol sabittir; dönen şey, ivmenin yazıldığı eksenlerdir. Var olan simülasyonların hiçbirinde bir yol, eğrilik yarıçapı ya da uzaktan ölçen bir gözlemci yoktur.

## Fikir ve görüntü

Yarım doğru söyleyen iki gösterge. Düz yolda sabit süratle radarın önünden geçerken r̈ çubuğu dolar, arabanın üstünde ise ivme oku yoktur. Virajda sabit süratte ok vardır, sürat göstergesinin v̇ değeri ise sıfırdır. Ok tektir; "Yola göre" ve "Radara göre" düğmeleri onun altına o eksenleri ve iki gölgesini koyar.

## Kapsam ve model

- Yol: 80 m düz (x = −40 m ile 40 m, y = 0), sonra sola 40 m yarıçaplı çeyrek daire. Radar (0; 20 m) noktasında, virajla aynı yandadır. Çizimde yol virajdan sonra da uzanır; kaydırıcı virajın sonunda (s = 142 m) durur.
- `a = v̇·e_t + (v²/ρ)·e_n`. Radyal ve enine parça bu vektörün radara bağlı eksenlerdeki izdüşümüdür. `ṙ = v·(e_t·e_r)`, `ω = v·(e_t·e_θ)/r`, `r̈ = a_r + r·ω²`; ω, θ'nın türevidir.
- Birim testi yeri ürün kodundan bağımsız yazar; ivme vektörünü, v̇, r̈ ve θ'nın ikinci türevini merkezi farkla ölçüp karşılaştırır (s = 80 m geçişi dışında).
- Kontroller: konum s (0-142 m, 2 m adım), sürat v (6-16 m/s), teğetsel ivme (−4 ile 4 m/s²). Üçü tek bir anı kurar: s arabayı başka yere koyar, hızlandırmaz.
- Bütün aralıkta toplam ivme en çok 7,55 m/s² (0,77g), r̈ −5,37 ile 13,01 m/s² arasındadır.

## Kararlar

- **Eksen seçimi bir parametredir ama kaydırıcılar arasında değildir.** `axes` ön bilgide `primary` ya da `secondary` içine yazılmaz; düğmelerini görünüm, sözleşmenin kontrol parçası olarak çizimin altında verir. Bu yüzden her hazır ayar onu açıkça söyler (içerik doğrulayıcı ister). Seçim çizimdir: hiçbir okumayı değiştirmez, tablo iki takımı birden yazar.
- **Tek ölçek.** Arabanın üstündeki ok, gölgeleri ve üç gösterge aynı px/(m/s²) ile çizilir. Okun boyu "arabanın ivmesi" çubuğuyla, teğetsel gölge v̇ çubuğuyla eşittir.
- **r̈ çubuğu taralıdır.** Yeşil radarın ve radyal parçanın rengidir; tarama, r̈'nin ivmenin bir parçası olmadığını söyler.
- **Bileşenleri içine alan daire çizilmez.** Gölgelerin köşeleri okun çap olduğu dairededir; o görüntü Merchant dairesinindir.
- **Düz metinde θ'nın türevi ω'dır.** Sistem yazı tiplerinde θ'nın üstüne konan nokta harfin sağına düşer ve üs işaretine karışır; noktalı θ yalnızca KaTeX formüllerindedir. ω, Coriolis sayfasındaki simgedir.
- Sahne kendiliğinden oynamaz, duraklatma düğmesi yoktur; her durumun tek bir karesi vardır.

## Renklerin anlamı

Beyaz: arabanın ivmesi. Turuncu: teğetsel parça ve sürat göstergesi. Mavi: normal parça (Coriolis sayfasında merkezcil ivmenin rengi). Yeşil: radar, ışını, radyal parça ve taralı r̈. Pembe: enine parça. Kesikli gri çizgi eğrilik yarıçapı ρ'dur, yalnızca virajda ve n-t eksenlerinde çizilir.

## Bilinen sınırlar

- Düzden viraja geçişte normal ivme sıçrar; gerçek yolda geçiş eğrisi vardır.
- Yalnızca kinematik: lastiğin bu ivmeyi verip veremeyeceği sorulmaz.
- Düz yolda n ekseninin yanı seçime bağlıdır; çizim onu sonraki virajın yanına koyar.
- 0,5 m/s²'lik ok birkaç pikseldir ve arabanın üstünde kalır; değeri göstergede okunur.
- Normal gölge eğrilik merkezine dayanınca (telefonda 15 m/s üstü) ρ harfi yazılmaz.
