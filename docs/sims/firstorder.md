# Birinci mertebe simülasyonu (`firstorder`)

## Neden yeni simülasyon

PID simülasyonunun da zaman ekseni vardır, ama fırını iki gecikme, geri besleme ve üç kazanç taşır: tek zaman sabitli cevap onun bir ayarı değildir, %63 kuralı orada okunmaz. Burada sistemin tek özelliği τ, tek girişi basamağın boyudur.

## Kapsam ve model

- `τ·y′ = r − y`, `y(0) = 0`; çözüm `y = r(1 − e^(−t/τ))`. y başlangıçtan sapma, r basamağın boyudur, kazanç 1'dir; simgeler PID sayfasıyla ortaktır. Birim testi kapalı çözümü RK4 ile karşılaştırır.
- Örnek, 20 °C'den suya birden daldırılan çubuk termometredir. İçi tek sıcaklıktadır, ısı taşınım katsayısı ve suyun sıcaklığı sabittir.
- Aralıklar: su 30-90 °C (basamak hiç sıfır olmaz, su kaynamaz), τ 2-12 s, geçen süre 0-60 s (en büyük 5τ). 40 931 durumun hepsinde model geçerlidir; uyarı yoktur.
- Su birer derece artar: beşer derecelik adımda gösteri 40 °C'den 80 °C'ye sekiz sıçramayla giderdi, sarkıtların uzaması görünmezdi.
- "Yarı yol süresi" (τ·ln 2) tabloda durur, çünkü kapının sorduğu süredir: suyun sıcaklığı değişince yerinde kaldığı oradan okunur.

## Çizim ve renkler

- Pembe: suyun sıcaklığı (kesikli çizgi) ve ondan sarkan kalan fark. Sarkıtlar 0, τ, 2τ, 3τ ve 4τ anlarındadır; boyları ölçeklidir, her biri öncekinin e⁻¹ katıdır. PID sayfasında da hedef ve hata pembedir.
- Beyaz: termometrenin sıcaklığı. Sağdaki termometre grafiğin düşey ölçeğindedir; yanındaki pembe çubuk o andaki kalan farktır.
- Turuncu: τ bayrağı ve başlangıç teğeti. Teğet, suyun sıcaklığına bayrağın direğinde varır.
- Soluk beyaz: aynı τ ile 40 °C'lik suyun cevabı. Su tam 40 °C iken çizilmez.
- Eksenin altındaki iki satır τ'nun katlarını ve o anda alınan yolu yazar. Yer dar olunca önce τ ile 3τ yerleşir, sığmayan yazı atlanır; yüzde yalnızca katı yazılı sütunda durur.
- Sahne durağandır, zamanı öğrenci ilerletir. Kilitliyken eğri, sarkıt, bayrak, teğet, termometrenin dolgusu ve değerler çizilmez.

Telefonda ana etki: 390 px'te τ anındaki iki sıcaklık (32,6 ve 57,9 °C) arasında 87 px vardır, 320 px'te 81 px.

## Bilinen sınırlar

- Zaman ekseni sabittir (0-60 s). Kısa τ'da olayın hepsi grafiğin sol ucunda biter; sağdaki düz bölüm oturmuş cevaptır.
- τ kaydırıcısı termometrenin kalınlığını ve suyun karıştırılmasını tek sayıda toplar; ρ, c, d ve h ayrı kontrol değildir. Bağıntıları Derinleş'tedir.
- Kalın cisim (Biot sayısı büyük), değişen taşınım katsayısı ve ikinci bir ısıl kütle modelde yoktur; "Nerede bozulur?" başlığında anlatılır.
