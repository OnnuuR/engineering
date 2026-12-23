"""Buhar tablosunu üretir: src/data/steam-table.json (Rankine çevrimi simülasyonu okur).

Kaynak: IAPWS-IF97 (Industrial Formulation 1997), PyPI'daki `iapws` paketi, sürüm 1.5.5.
Kullanım:
    python3 -m venv /tmp/steam && /tmp/steam/bin/pip install iapws==1.5.5
    /tmp/steam/bin/python scripts/generate-steam-table.py

Tablo elle düzeltilmez; satır eklemek için aşağıdaki listeler değişir ve betik yeniden koşar.
"""
import json
from importlib.metadata import version
from pathlib import Path

from iapws import IAPWS97

# Doyma çizgisi [kPa]: kondenser kaydırıcısının ve kazan kaydırıcısının her adımı; aradakiler kubbenin çizimi için.
SATURATION = [1, 2, 3, *range(5, 80, 5), 100, 150, 200, 300, 500, 750, 1000, 1500, 2000,
              *range(3000, 16000, 1000), 17000, 19000, 20000, 21000, 21500, 22000, 22064]
# Kızgın buhar: kazan kaydırıcısının her adımı [MPa] × sıcaklık [°C]
PRESSURES = list(range(3, 15))
TEMPERATURES = list(range(240, 560, 10))


def saturation(kpa):
    f, g = IAPWS97(P=kpa / 1000, x=0), IAPWS97(P=kpa / 1000, x=1)
    return [kpa, round(f.T - 273.15, 3), round(f.v, 8), round(f.h, 2), round(g.h, 2), round(f.s, 5), round(g.s, 5)]


def steam(mpa):
    boiling = IAPWS97(P=mpa, x=1).T - 273.15
    states = [IAPWS97(P=mpa, T=t + 273.15) if t > boiling else None for t in TEMPERATURES]
    return {
        "p": mpa,
        "h": [None if s is None else round(s.h, 1) for s in states],
        "s": [None if s is None else round(s.s, 4) for s in states],
    }


table = {
    "source": f"IAPWS-IF97, PyPI iapws {version('iapws')}; scripts/generate-steam-table.py",
    "saturationColumns": ["p [kPa]", "T [°C]", "vf [m³/kg]", "hf [kJ/kg]", "hg [kJ/kg]", "sf [kJ/kg·K]", "sg [kJ/kg·K]"],
    "saturation": [saturation(p) for p in SATURATION],
    "temperatures": TEMPERATURES,
    "superheated": [steam(p) for p in PRESSURES],
}
rows = lambda items: "[\n" + ",\n".join("    " + json.dumps(item) for item in items) + "\n  ]"
body = ",\n".join(
    f"  {json.dumps(key)}: " + (rows(value) if key in ("saturation", "superheated") else json.dumps(value, ensure_ascii=False))
    for key, value in table.items()
)
Path(__file__).parent.parent.joinpath("src/data/steam-table.json").write_text("{\n" + body + "\n}\n", encoding="utf-8")
