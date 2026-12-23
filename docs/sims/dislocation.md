# Dislokasyon ve orman simülasyonu (`dislocation`)

Dislokasyon ve Pekleşme sayfasının simülasyonu: kayma düzlemine tepeden bakış. Yürüyen dislokasyon bir ip, düzlemi delip geçen öbür dislokasyonlar ağaçtır.

## Neden yeni simülasyon

Var olanların hiçbirinde dislokasyon yoktur. `crystal` kusursuz kristali kurar, kaymanın olabileceği katları gösterir ama kaydırmaz. `tensile` pekleşmenin sonucunu (yeniden akma gerilmesini) çizer, nedenini göstermez.

## Kapsam ve model

- Akma dayanımı `σ_akma = σ₀ + 0,3·M·G·b·√ρ_d` (Taylor). İri taneli saf bakır, oda sıcaklığı: σ₀ = 25 MPa, M = 3,06, G = 46 GPa, b = 0,256 nm (hakem onayı bekler). Çarpan 10,81 MPa'dır, ρ_d km/mm³ ile yazılırsa.
- Yoğunluğun birimi km/mm³'tür: 1 mm³'teki toplam boy. 1 km/mm³ = 10¹² m⁻² = 1 µm⁻², yani kenarı 1 µm olan karedeki ağaç sayısıyla aynı sayıdır.
- b tam 0,256 nm alınır, 0,3615/√2 = 0,2556 nm değil: sayfada yazan sabitlerle elle yapılan hesap ekrandaki sayıyı versin.

| ρ_d [km/mm³] | σ_akma [MPa] | Ağaç aralığı 1/√ρ_d [nm] | Kusursuz kristale oran |
| --- | --- | --- | --- |
| 1 | 35,8 | 1000 | %0,76 |
| 10 | 59,2 | 316 | %1,26 |
| 100 | 133,1 | 100 | %2,84 |
| 1000 | 366,9 | 32 | %7,82 |

- Kusursuz kristalin kayma dayanımı G/30 = 1533 MPa'dır; oran, σ_akma/M'nin buna bölümüdür.
- İp, gerilme akma dayanımını aşınca geçer. Karşılaştırma tabloda yazan, 0,1 MPa'ya yuvarlanmış dayanımla yapılır: "200,0 MPa" yazan bakır 200 MPa'da akmaz. Ham değerle ikisi 262 km/mm³'te ayrılıyordu.
- Duran ipin biçimi saf geometridir: yarıçapı `r = G·b/(2τ)`, `τ = (σ − σ₀)/M` olan bir çember alttan yuvarlanır, değdiği ağaçlar ipi tutar (`restOn`). Çember, akma dayanımına dek hiçbir durumda ağaçların arasından geçemez; birim testi hiçbir ağacın çemberin içinde kalmadığını sınar. σ₀ = 25 MPa aşılmadan ip düzdür ve ağaçlara varmaz.
- Kopuş anında r, ağaç aralığının 1/0,6 = 1,67 katıdır ve yoğunluğa bağlı değildir. Yürüyen ip bu yarıçapla çizilir.
- Ağaçların yeri belirlenimli R2 dizisindendir: 1 µm'lik her kare kendi dizisini taşır, yoğunluk azalınca sona eklenen önce kalkar, öbürleri yerinden oynamaz. Dizi pencerenin enine gerilseydi geniş ekranda orman çizgi çizgi görünüyordu.

## Aralıklar

ρ_d 1-1000 km/mm³ (tavlı ile ağır soğuk işlenmiş bakır), σ 0-400 MPa (adım 10). Yoğunluğun adımı 9'dur: kaydırıcı 1, 10, 100 ve 1000'in dördüne de uğrar, klavyeyle 111 basışta gezilir. Model bütün aralıkta geçerlidir; uyarı ve geçerlilik bildirimi yoktur.

## Çizim ve renkler

- Pencerenin boyu her ekranda 1 µm orman ve altında ipin geldiği 0,05 µm'lik ağaçsız şerittir; eni ekrana göre değişir (telefonda yaklaşık 1, geniş ekranda 2,4-2,7 µm). Ağaç sayısı ve aralığı ölçeklidir; noktanın boyu değildir, orman sıklaşınca küçülür. Ölçek çubuğu 200 nm'dir.
- Pembe (`--c-mark`) ip; soluk pembe kaymış bölge ve geçen ipin izleri; gri (`--c-loss`) ağaç; turuncu (`--c-dynamic`) uygulanan gerilme; yeşil (`--c-elevation`) akma dayanımı (çekme deneyinde de yeni akma noktası yeşildir). Mavi yoktur: malzeme sayfalarında ferritin rengidir.
- Bombe ipin ilerlediği yöne, yukarı bakar; boya ipin arkasındadır. İkisini de birim testi çizim kaydından okur.
- Çubuklar 0-400 MPa'lık ortak eksendedir: gerilme çubuğu dayanım çubuğundan uzunsa ip geçer.
- Sahne durağandır. Yalnızca duran ip kurtulduğu anda pencereyi 1,3 saniyede bir kez geçer; hareket azaltılmışsa kare doğrudan son hâline gelir. Son karede ip pencerenin tepesindedir, dört izi ve yukarı bakan okları kalır: hareket, duran karede de okunur.
- Telefonda (390 px) gösteri dayanım çubuğunu 288 pikselden 28 piksele indirir, 1032 ağaçtan birini bırakır; boyalı yer pencerenin yirmide birinden tamamına çıkar.
- Dar tuvalde çubuğun yazısı ne içine ne yanına sığarsa yalnızca değer yazılır; yoğunluk "1000 km/mm³" biçimine kısalır.
- Kapı kilitliyken açılışın ormanı ve ipi çizilir; çubuk, değer ve hüküm çizilmez, tablo "—" yazar.

## Bilinen sınırlar

- Isıtma, tavlama ve şekil verme miktarı kontrol değildir: öğrenci sonucu, yoğunluğu değiştirir. Yoğunluğun şekil vermeyle ne kadar arttığı ve doyuma varması modelde yoktur.
- Bütün ağaçlar eş ve düzleme diktir. İpin arkasında kalan halkalar, birbirine paralel dislokasyonların etkisi ve iki parçaya ayrışan YMK dislokasyonu yoktur.
- Tek ip çizilir; akan metalde aynı düzlemden art arda çok sayıda dislokasyon geçer.
- Geçmiş tutulmaz: kare yalnızca o anki yoğunluk ile gerilmeden çıkar, her ayar yeni bir iple başlar. İp geçtikten sonra gerilme akma dayanımına indirilince boya silinir ve ip yeniden aşağıda görünür; bu, kaymanın geri alınması değildir. Gerçek metalde kaymış bölge yük kalkınca eski hâline dönmez: çekme deneyindeki kalıcı uzama bu kaymaların toplamıdır. Gerilme kaydırıcısının ipucu bunu öğrenciye söyler.
- Tane sınırının (Hall-Petch) ve yabancı atomların katkısı yalnızca metinde anılır.
