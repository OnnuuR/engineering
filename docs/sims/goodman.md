# Goodman diyagramı simülasyonu (`goodman`)

## Neden yeni simülasyon

Var olan simülasyonların hiçbirinde zamanla gidip gelen bir gerilme, dayanma sınırı ya da emniyet katsayısı yoktur. Çekme deneyi (`tensile`) tek yönde, tek bir yüklemeyi anlatır; Mohr dairesi gerilmenin yönünü.

## Kapsam ve model

- Fizik `src/lib/physics/goodman.ts`, tanım `src/lib/sim/goodman.sim.ts`, görünüm `src/components/sims/goodman/`.
- Yorulma emniyeti: 1/S_yorulma = σ_a/σ_D + σ_m/σ_ç. Akma emniyeti: S_akma = σ_akma/(σ_m + σ_a). İkisi de ortalama ile genliğin aynı oranda büyüdüğü yükleme içindir; geçerli olan (S) küçüğüdür.
- Çelik sabittir ve temsilîdir: σ_ç = 600, σ_akma = 400 MPa. σ_D düzeltilmiş dayanma sınırıdır: yüzey, çentik ve boyut etkisi içindedir.
- Hüküm yazılan iki basamağa bakar (`holds`): 21 525 durumun 47'sinde emniyet 1'in altında olup "1,00" yazılır; o parçaya "yorulur" denmez.
- Akan parçada yorulma emniyeti yine yazılır, ama geçerli emniyet 1'in altındadır ve uyarı bunu söyler (`validity.doubtfulWhen`).

| Durum (σ_m; σ_a; σ_D) | Tavan | S_yorulma | S_akma | Yeri |
| --- | --- | --- | --- | --- |
| 0; 50; 200 | 200 MPa | 4,00 | 8,00 | açılış |
| 250; 50; 200 | 117 MPa | 1,50 | 1,33 | gösteri sonu, kapının B parçası |
| 0; 180; 200 | 200 MPa | 1,11 | 2,22 | kapının A parçası |
| 0; 160; 200 | 200 MPa | 1,25 | 2,50 | "Tam değişken" |
| 0; 160; 150 | 150 MPa | 0,94 | 2,50 | "Pürüzlü yüzey" |
| 200; 160; 200 | 133 MPa | 0,88 | 1,11 | "Yüksek ortalama" |

A parçası, σ_D'nin 100-300 MPa aralığının tümünde yorulmaya B'den yakındır.

## Kontroller ve aralıklar

- σ_m 0-400, σ_a 10-250, σ_D 100-300 MPa; adım 10. Alt uçta σ_m = 0'dır: basma ortalaması modelde yoktur. σ_D'nin üst ucu çekme dayanımının yarısıdır (cilalı, çentiksiz numune).
- Üç hazır ayar da aynı salınımı (160 MPa) taşır: önce düz durum, sonra alçalan tavan, sonra sağa yürüyen figür. Kapının iki parçası hazır ayar değildir.

## Çizim ve renkler

- Üstteki dalga ile alttaki çatı katı aynı yatay gerilme eksenini paylaşır (−250 ile 650 MPa); zaman aşağı akar. Dalganın orta çizgisi bu yüzden figürün tam üstüne düşer, ortadan uca genişliği de genliktir. Şeridin ekseninin adı "gerilme"dir ve sayılarının altında yazar; "genlik" düşey eksenin tepesindedir (şeridin altında yazınca B'nin genliği 200-300 MPa diye okunuyordu). Zaman ekseni yatay olsaydı telefonda 78 piksellik şeritte 50 MPa'lık genlik 4 piksel kalırdı; burada 17 pikseldir.
- Mavi: ortalama (dalganın orta çizgisi, zeminde yürünen yol). Turuncu: genlik (dalgada ortadan uca, çatı katında zeminden başa). Yeşil: Goodman tavanı ve yorulma emniyeti. Pembe: akma duvarı ve akma emniyeti. Kırmızı: tavanı delen figür, akma dayanımını aşan dalga.
- Tavanın ve duvarın çatı katını sınırlayan parçaları kalın, köşeden sonraki uzantıları ince ve kesiktir. Aydınlık yer iki sınırın da altıdır.
- Işın köşeden başın üstünden geçer. İlk engele dek düzdür; duvar önce geliyorsa tavana dek kesik sürer. Baş tavanı delmişse duvara dek kesik sürer (düşey eksene sığıyorsa).
- Kapının A parçası yalnızca σ_a = 50 ve σ_D = 200 MPa iken, yani gösteri boyunca, soluk figür ve soluk dalga olarak durur. Başka genlikte etkin figürün üstüne binerdi.
- Ölçek sabittir. Tavanın 200'den 117 MPa'ya inmesi 390 px'lik telefonda 56, 320 px'te 53 pikselden çoktur.
- "tavan 117 MPa", "akma duvarı" ve "zaman" yazıları ilk boş yere konur. Yer yoksa "tavan" kısalır; yalnızca geniş metin aralığında, en dar ekranda yazılmayabilir.
- Kilitliyken tavan, duvar, ışın, A parçası ve sayılar çizilmez.

## Bilinen sınırlar

- Sonsuz ömür, çelik, tek eksenli ve sabit genlikli gerilme. Sonlu ömür, değişen genlik (Miner), basma ortalaması ve Gerber parabolü yalnızca Derinleş'te anılır.
- Pürüzlülük ve çentik ayrı katsayılar olarak yoktur; öğrenci onların sonucunu, σ_D'yi oynatır.
- Yük artışının yalnızca genliği (ya da yalnızca ortalamayı) büyüttüğü durumda emniyet başka hesaplanır; model bunu almaz.
- Geniş ekranda sol duvarın solunda, gerilmenin eksi tarafının altında boş bir alan kalır.
