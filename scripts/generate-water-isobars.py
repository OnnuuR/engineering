"""Suyun eşbasınç tablosunu üretir: src/data/water-isobars.json (`phasechange` simülasyonu okur).

Kaynak: IAPWS-IF97 (Industrial Formulation 1997), PyPI'daki `iapws` paketi, sürüm 1.5.5 (üretim: 2026-12-23).
Kullanım:
    python3 -m venv /tmp/steam && /tmp/steam/bin/pip install iapws==1.5.5
    /tmp/steam/bin/python scripts/generate-water-isobars.py

Tablo elle düzeltilmez; satır eklemek için aşağıdaki listeler değişir ve betik yeniden koşar.
"""
import json
from importlib.metadata import version
from pathlib import Path

from iapws import IAPWS97

# Eşbasınç eğrileri [kPa]: basınç kaydırıcısının her adımı.
ISOBARS = list(range(100, 1100, 100))
# Doyma çizgisi [kPa]: eşbasınçlar, aradakiler ve kubbenin tepesi. Çizim 240 °C'de biter; üstü metindeki sayılar içindir.
SATURATION = sorted({60, 70, 80, 90, *ISOBARS, 120, 150, 250, 1100, 1300, 1600, 2000, 2500, 3000, 3400,
                     5000, 10000, 15000, 20000, 22000, 22064})
# Eşbasınç düğümleri [°C]: sıvıda 20 °C'den doymaya, buharda doymadan 230 °C'ye (kaydırıcının sıcak ucu 224 °C'dir).
# Uçlar doyma değerleridir. Buharın özgül ısısı doymaya yakın hızlı değişir, düğümleri bu yüzden iki kat sıktır.
LIQUID = range(20, 200, 20)
STEAM = range(100, 240, 10)


def node(state):
    return [round(state.h, 2), round(state.T - 273.15, 3), float(f"{state.v:.6g}")]


def saturation(kpa):
    f, g = IAPWS97(P=kpa / 1000, x=0), IAPWS97(P=kpa / 1000, x=1)
    return [kpa, round(f.T - 273.15, 3), float(f"{f.v:.6g}"), float(f"{g.v:.6g}"), round(f.h, 2), round(g.h, 2)]


def isobar(kpa):
    f, g = IAPWS97(P=kpa / 1000, x=0), IAPWS97(P=kpa / 1000, x=1)
    at = lambda t: IAPWS97(P=kpa / 1000, T=t + 273.15)
    boiling = f.T - 273.15
    return {
        "p": kpa,
        "liquid": [node(at(t)) for t in LIQUID if t < boiling] + [node(f)],
        "steam": [node(g)] + [node(at(t)) for t in STEAM if t > boiling],
    }


table = {
    "source": f"IAPWS-IF97, PyPI iapws {version('iapws')}; scripts/generate-water-isobars.py",
    "saturationColumns": ["p [kPa]", "T [°C]", "vf [m³/kg]", "vg [m³/kg]", "hf [kJ/kg]", "hg [kJ/kg]"],
    "saturation": [saturation(p) for p in SATURATION],
    "isobarColumns": ["h [kJ/kg]", "T [°C]", "v [m³/kg]"],
    "isobars": [isobar(p) for p in ISOBARS],
}
rows = lambda items: "[\n" + ",\n".join("    " + json.dumps(item) for item in items) + "\n  ]"
body = ",\n".join(
    f"  {json.dumps(key)}: " + (rows(value) if key in ("saturation", "isobars") else json.dumps(value, ensure_ascii=False))
    for key, value in table.items()
)
Path(__file__).parent.parent.joinpath("src/data/water-isobars.json").write_text("{\n" + body + "\n}\n", encoding="utf-8")
