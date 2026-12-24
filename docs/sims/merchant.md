# Merchant dairesi simülasyonu (`merchant`)

## Neden yeni simülasyon

Var olan simülasyonların hiçbirinde talaş kaldıran bir takım, kayma düzlemi ya da aynı kuvvetin üç ayrışımı yoktur. Mohr dairesi gerilme dönüşümünün, buradaki daire ise tek bir kuvvetin bileşenlerinin geometrisidir; ikisinin yalnızca biçimi benzer.

## Kapsam ve model

- Dik kesme, keskin takım, sürekli talaş, tek kayma düzlemi, düzlem boyunca sabit kayma dayanımı. Kesme genişliği 3 mm.
- Kayma açısı Merchant bağıntısından: `φ = 45° + α/2 − β/2`, `β = atan μ`. Sonra `F_s = τ·t₀·w/sin φ`, `R = F_s/cos(φ + β − α)`, `F_c = R·cos(β − α)`, `F_t = R·sin(β − α)`, `t₀/t_c = sin φ/cos(φ − α)`.
- Bağıntı yerine konunca açılardan yalnızca φ kalır: `R = τ·t₀·w/sin²φ`, `F_c = 2·τ·t₀·w·cot φ`. Derleme testi beklenen değerleri bu kısa biçimlerden, birim testi üç ayrışımın birbirine çevrilmesinden hesaplar.
- Açılış (α = 0°, μ = 0,80, t₀ = 0,50 mm, τ = 400 MPa): φ = 25,7°, F_c = 2497 N, R = 3197 N. Gösteri sonu (α = 15°): φ = 33,2°, F_c = 1836 N, R = 2004 N.
- Üç dik köşe, bileşenlerin kendi yönleriyle kurulur (F_c kesme yönünde, F_s düzlem boyunca, F takım yüzünden aşağı). Daireye düştükleri varsayılmaz; birim testi bunu bütün durumlarda sınar.

## Aralıklar

Talaş açısı −5° ile 20°, sürtünme katsayısı 0,40-0,90, kesilmemiş kalınlık 0,20-0,50 mm, kayma dayanımı 200, 300 ya da 400 MPa.

- Kayma açısı her durumda 21° ile 45° arasındadır. `φ + β − α = 90° − φ` olduğundan bileşkenin paydası hiç küçülmez; geçerlilik uyarısı bu yüzden yoktur, aralık sınırın içinde biter.
- Sürtünme açısı (en az 21,8°) talaş açısından hep büyüktür: itme kuvveti yön değiştirmez. Daha büyük talaş açısı ya da daha küçük sürtünme bu işareti ters çevirirdi; sayfa o durumu anlatmaz.
- Genişlik, en kalın tabakanın 6 katıdır.

## Çizim ve renkler

- Solda ya da telefonda üstte kesme sahnesi, sağda ya da altta daire. İki yerde de takım sola keser; aynı kuvvet iki yerde aynı yöne bakar ve aynı renktedir.
- Beyaz: bileşke. Mavi: kesme ve itme. Turuncu: kayma düzlemi ve oradaki çift. Yeşil: takım yüzündeki çift. Pembe: kayma açısı.
- Bileşke, takımın talaşa uyguladığı kuvvettir. Sahnede F_c ile F_t takımın sapında, F_s ile F_n düzlemin ortasında, F ile N takım yüzünde durur. R'nin yüzdeki yeri talaşın dönmemesinden bulunur: doğrusu kayma düzleminin ortasından geçer.
- Uzunluk ve kuvvet ölçekleri sabittir ve yalnızca kutunun boyundan gelir; en büyük bileşkenin (4464 N) dairesi bölmeyi doldurur. Gösteri 390 px'lik telefonda dairenin çapını yaklaşık 160 pikselden 100 piksele indirir.
- Talaşın kalınlığı modelin talaş kalınlığıdır. Dilim çizgileri kayma düzlemine paralel doğar ve talaşla taşınır. Kıvrılma yarıçapı ile dilim aralığı yalnızca çizimdir; model onları hesaplamaz.
- Okun adı yanına, orada yer yoksa dairenin dışına yazılır. Ad hiçbir oka binmez ve en yakın oku kendi okudur; böyle bir yer yoksa ad yazılmaz. Yarıçapı 24 pikselden küçük dairede hiç ad yoktur; renk anahtarı ve tablo adları yine söyler.
- Kapı kilitliyken takım, iş parçası, talaş, kayma düzlemi, t₀ ölçüsü ve kayma açısının yayı açılış durumunda çizilir. Kuvvetler, daire ve değerler çizilmez: kapının cevabı onlardadır.

## Bilinen sınırlar

- Yığılan ağız, talaş kırılması, uç yarıçapı, takım aşınması, hız ve sıcaklık yoktur. Hızın sürtünmeye ve kayma dayanımına etkisi bu yüzden görünmez.
- Merchant bağıntısı ölçülen kayma açısından sapar: sayfadaki çözümlü örnekte ölçülen talaş 27,5°, bağıntı 33,2° verir. Eğilim aynıdır.
- Eğik kesme ve üçüncü kuvvet bileşeni yoktur.
