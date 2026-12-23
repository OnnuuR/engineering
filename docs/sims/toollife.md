# Takım ömrü simülasyonu (`toollife`)

Takım Ömrü: Taylor Denklemi sayfasının simülasyonu: bir saatin kesme ve uç değiştirme şeridi, o saatte çıkan parçalar ve hız-parça eğrisi.

## Neden yeni simülasyon

Kesme hızı, takım ömrü ve bir vardiyanın zamanının bölünmesi var olan simülasyonların hiçbirinde yoktur. `merchant` aynı konudadır ama hızı ve aşınmayı bilmez; `fatigue` da bir ömür çizer, ama orada ömür çevrim sayısıdır ve üretim hesabına girmez.

## Kapsam ve model

- Taylor denklemi `v·Tⁿ = C`; karbür uç, çelik parça: C = 500 m/dk, n = 0,25 (temsili, hakem onayı bekler). Parça başına kesme yolu 120 m (ör. 50 mm çapta, 191 mm boyda mil, 0,25 mm/dev).
- Bir saatte kesme `60·T/(T + t_d)`, çıkan parça bunun `v/120` katıdır. Bağlama süresi sayılmaz; sabit olsaydı en iyi hız değişmezdi.
- En çok parça `T = (1/n − 1)·t_d` iken çıkar: karbürde `3·t_d`. Birim testi tepeyi ayrıca hızı tarayarak bulur. Tepede saatin 45 dakikası, uç değiştirme ne kadar sürerse sürsün, kesmedir.
- Açılış (250 m/dk; 4 dk): 16 dk, 100 parça. Gösteri sonu (500; 4): 1 dk, 50 parça. En iyi hız t_d = 1, 4, 10 dk için 380, 269, 214 m/dk.

## Aralıklar

Kesme hızı 100-500 m/dk (adım 10), uç değiştirme süresi 1-10 dk (adım 1). Takım malzemesi kontrol değildir: sayfanın "16'da biri" sözü yalnızca n = 0,25'te doğrudur. Alt uç, uca metal yapışan yavaş kesmenin üstündedir. Bu yüzden uyarı ve geçerlilik bildirimi yoktur.

## Çizim ve renkler

- **Şerit, vardiyanın ortalama bir saatidir.** Yeni uçla başlayan bir saat çoğu ayarda ortalamadan çok kesme taşır; kareleri sayan öğrenci şerit ile parça sayısını uyuşmaz bulurdu. Saat bu yüzden vardiyanın öyle bir yerinden kesilir ki yeşilin toplamı tam ortalama olsun: tam çevrimlerden artan süre başta bir değişimin sonu, sonda yarım kalmış bir kesme olarak bölünür (`sampleHour`). 250 ve 500 m/dk'da (t_d = 4 dk) artan süre yoktur.
- Alttaki ince çubuk aynı saati toplanmış gösterir; dakika ekseni ortaktır. Tepede yeşil 45 dakikada biter.
- Yeşil bölümdeki üçgen aşınmadır: yeni uçta sıfırdır, şeridin tepesi izin verilen sınırdır. Aşınma düzgün artar gibi çizilir; gerçek eğri başta ve sınıra yakın daha diktir. Ömrü bu değiştirmez.
- Kareler onar onar yığılır ve yığının dikey ölçeği eğrininkiyle aynıdır: yığının boyu ile noktanın yüksekliği aynı sayıdır. Yarım kalan parça karenin o kadarıdır.
- Yeşil (`--c-elevation`) kesme ve T, kırmızı (`--bad`) uç değiştirme ve t_d, turuncu (`--c-dynamic`) çıkan parça ve nokta, beyaz (`--text`) eğri, pembe (`--c-mark`) en çok parçayı veren hızın bayrağı, gri kesik çizgi aşınmayan uç.
- Ölçekler sabittir: 60 dakika, 150 parça, 0-500 m/dk. Gösteri 390 px'te kırmızının toplamını 63 pikselden 251 piksele çıkarır, yığını yarıya indirir.
- Çubuğun içine sığmayan süre yazılmaz; tabloda durur.
- Kapı kilitliyken yalnızca açılışın şeridi çizilir (kapının metnindeki 16 ve 4 dakika). Kareler, eğri ve bayrak çizilmez, tablo "—" yazar.

## Bilinen sınırlar

- "m/dk" ortak birim listesinde değildir; sayıya bağ, listedeki "m" üzerinden kurulur. "parça" bağlanmaz.
- Maliyet, parça bağlama süresi, ilerleme ve kesme derinliğinin C'ye etkisi, ömrün uçtan uca saçılması yoktur; sayfa yalnızca anar.
