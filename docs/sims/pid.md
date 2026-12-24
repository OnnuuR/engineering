# PID simülasyonu (`pid`)

## Neden yeni simülasyon

Var olan simülasyonların hiçbirinde zaman ekseni, geri besleme ve kazanç yoktur. Rezonans da doğrusal bir ikinci derece sistemdir, ama yalnızca kalıcı titreşimi çözer; burada konu geçici cevabın kendisidir.

## Kapsam ve model

- Süreç: `G(s) = K/((τ₁s + 1)(τ₂s + 1))`, `K = 1`, `τ₁ = 8 dk` (fırının ısıl kütlesi), `τ₂ = 2 dk` (kılıflı algılayıcı). Hedef 20 °C'den 120 °C'ye basamaktır.
- Kontrol sinyali, sürekli verildiğinde fırını sonunda ısıtacağı miktarla (°C) ölçülür. Böylece K_p boyutsuzdur ve "100 °C'lik sıcaklık farkı 100 °C'lik sinyal ister" cümlesi kalıcı hatayı birim çevirmeden açıklar.
- Kontrolcü `u = K_p·e + K_i·∫e dt − K_d·dy/dt`. Türev ölçümden alınır; hedef sabitken hatanın türeviyle aynıdır, basamak anındaki türev darbesini önler.
- Çözüm RK4 ile, 0,05 dk adım ve 40 dk süreyle; ikisi de kazançlardan bağımsızdır.
- Kalıcı hata ve kararlılık kapalı biçimdedir: `r/(1 + K·K_p)` ve Routh koşulu `(τ₁ + τ₂ + K·K_d)(1 + K·K_p) > τ₁τ₂·K·K_i`. Sınırın kendisi (sönmeyen salınım) kararsız sayılır.
- Aşım HEDEFE göre ölçülür (ders kitabı son değeri alır). K_i > 0 iken ikisi aynıdır; yalnız P'de ise "hedefi geçti mi" sorusunun cevabı budur.
- Oturma süresi son değerin ±2 °C (basamağın yüzde 2'si) bandına son giriştir. 40 dakikada oturmayan cevapta sayı yoktur, tablo "40 dk'dan uzun" yazar.

## Değerlerin gerekçesi

τ₁ ile τ₂ arasında on kat fark olsaydı yalnız P neredeyse hiç salınmaz, D'nin işi görünmezdi. Dört kat farkta K_p = 8, K_i = 0,4 dk⁻¹ iken aşım yüzde 19'dur; K_d = 6 dk onu yüzde 3'e indirir. Aralıklar: K_p 1-10, K_i 0-4 dk⁻¹ (K_p = 4 iken sınır 3,13 dk⁻¹ aralığın içindedir), K_d 0-12 dk; 5330 durum.

## Çizim ve renkler

- Beyaz: ölçülen sıcaklık. Pembe: hedef (kesikli) ve o andaki hata.
- Mavi ve düz: P. Turuncu ve uzun kesikli: I. Yeşil ve kısa kesikli: D. Çubukların altında harfleri de yazar.
- Isıtıcı teli kontrol sinyaliyle kızarır; termometre üst grafiğin, çubuklar alt grafiğin düşey ölçeğindedir.
- Eğriler kazanç değişince hemen çizilir. Oynatma çizgisi önce son anda 2,5 s bekler, sonra 40 dakikayı 8 saniyede oynar. Hareket azaltılmışsa son andadır.

## Bilinen sınırlar

- Eyleyicinin doyması, integral sarması, ölçüm gürültüsü ve ölü zaman modelde yoktur; sayfanın Derinleş bölümünde anlatılır.
- Eksenler sabittir (20-170 °C ve −200-400 °C). Büyük K_p'nin ilk andaki katkısı (en çok 1000 °C) ve kararsız cevap kırpılır; sığmayan çubuk ucunda kesik taşır.
- K_i çok küçükken kalıcı hata sıfırdır, ama eğri 40 dakikada hedefe varmaz; tablo iki bilgiyi ayrı satırda verir.
- dk ortak birim listesinde (`src/lib/units.ts`) yoktur; sayfa onu dar bölünemez boşlukla kendisi bağlar, derleme testi denetler.
