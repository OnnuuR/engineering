<!--
  Hidrostatik Basınç kapısının figürü: aynı tabanlı iki depo, ikisinde de su 6 m yükseklikte.
  Soldaki dik çeperli, sağdakinin ilk metresinden yukarısı ince bir boru. Etiketler yalnızca kapının
  sorusunda verilenleri taşır (iki ağırlık); sağdaki tabanın kuvveti bir soru işaretidir, cevap çizilmez.
  Çizim durağandır ve ölçekli değildir: boru, telefonda da görünsün diye gerçeğinden kalındır.

  Yazılar 14 birimdir: en dar telefonda (320 px) figür yaklaşık 248 px'e, yani 280 birimlik
  genişliğinin 0,88'ine iner ve en küçük yazı yine 12 px'ten büyük kalır. Ağırlıklar bu yüzden iki
  satırdır ("ağırlık" ve değeri); tek satırda iki deponun etiketi birbirine ve kenara taşardı.

  Stil bloğu yoktur, renkler öğelerin üstündedir: şablon kayıttaki bütün figürleri içe aktarır ve
  bir stil bloğu figürsüz kavramların sayfasına da girerdi. Renkler temanın değişkenlerinden ve
  `currentColor`dan gelir.
-->
<svg
  viewBox="0 20 280 178"
  role="img"
  aria-label="Yan yana iki depo, tabanları aynı, ikisinde de su 6 m yükseklikte. Soldaki dik çeperli; suyun ağırlığı yaklaşık 118 kN. Sağdakinin ilk 1 metresinden yukarısı ince bir boru; suyun ağırlığı yaklaşık 29 kN. Sağdaki tabana etkiyen kuvvetin yerinde bir soru işareti var."
  style="display: block; width: 100%; height: auto; overflow: visible"
  font-size="14"
  font-weight="600"
  fill="currentColor"
>
  <g style="fill: var(--c-static)" fill-opacity="0.55">
    <rect x="21" y="34" width="68" height="101" />
    <path d="M201 34H209V120H239V135H171V120H201Z" />
  </g>

  <g fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="miter">
    <path d="M20 26V136H90V26" />
    <path d="M200 26V119H170V136H240V119H210V26" />
  </g>

  <!-- Aynı sıvı yüksekliği: iki serbest yüzeyi birleştiren kesikli çizgi ve aradaki ölçü. -->
  <g fill="none" style="stroke: var(--muted)" stroke-width="1">
    <path d="M90 34H200" stroke-dasharray="3 3" />
    <path d="M130 34V136M125 34H135M125 136H135" />
    <path d="M205 139V155M200 150L205 156L210 150" />
  </g>

  <g style="fill: var(--muted)">
    <text x="136" y="90">6 m</text>
    <text x="246" y="132">1 m</text>
  </g>
  <text x="214" y="157" font-size="18" font-weight="800">?</text>

  <g text-anchor="middle">
    <text x="55" y="176" style="fill: var(--muted)">ağırlık</text>
    <text x="55" y="194">≈ 118 kN</text>
    <text x="205" y="176" style="fill: var(--muted)">ağırlık</text>
    <text x="205" y="194">≈ 29 kN</text>
  </g>
</svg>
