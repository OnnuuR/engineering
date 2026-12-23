"""R-134a tablosunu üretir: src/data/r134a-table.json (`refrigeration` simülasyonu okur).

Kaynak: R-134a hâl denklemi (Tillner-Roth, 1994), PyPI'daki `CoolProp` paketi, sürüm 8.1.0 (üretim: 2026-12-23).
Kullanım:
    python3 -m venv /tmp/r134a && /tmp/r134a/bin/pip install CoolProp==8.1.0
    /tmp/r134a/bin/python scripts/generate-r134a-table.py

Tablo elle düzeltilmez; satır eklemek için aşağıdaki listeler değişir ve betik yeniden koşar. Entalpinin ve entropinin
sıfırı pakete özgüdür (0 °C'deki doymuş sıvı 200 kJ/kg ve 1 kJ/kg·K): başka tabloyla yalnızca farklar karşılaştırılır.
"""
import json
from pathlib import Path

import CoolProp
from CoolProp.CoolProp import PropsSI

KELVIN = 273.15
# Doyma: iki sıcaklık kaydırıcısının aralığını kapsayan 5 °C'lik düğümler
SATURATION = range(-30, 65, 5)
# Kızgın buhar: kondenser basıncında (yoğuşma sıcaklığının düğümleri), yoğuşma sıcaklığının üstündeki dereceler
CONDENSING = range(30, 65, 5)
SUPERHEAT = list(range(0, 45, 5))


def at(output, *state):
    return PropsSI(output, *state, "R134a") / 1000


def saturation(t):
    liquid, vapour = ("T", t + KELVIN, "Q", 0), ("T", t + KELVIN, "Q", 1)
    return [t, round(at("P", *liquid), 3), round(at("H", *liquid), 3), round(at("H", *vapour), 3), round(at("S", *vapour), 6)]


def superheated(t):
    pressure = PropsSI("P", "T", t + KELVIN, "Q", 1, "R134a")
    states = [("P", pressure, "Q", 1) if d == 0 else ("P", pressure, "T", t + d + KELVIN) for d in SUPERHEAT]
    return {"t": t, "h": [round(at("H", *s), 3) for s in states], "s": [round(at("S", *s), 6) for s in states]}


table = {
    "source": f"R-134a, Tillner-Roth 1994, PyPI CoolProp {CoolProp.__version__}; scripts/generate-r134a-table.py",
    "saturationColumns": ["T [°C]", "p [kPa]", "hf [kJ/kg]", "hg [kJ/kg]", "sg [kJ/kg·K]"],
    "saturation": [saturation(t) for t in SATURATION],
    "superheat": SUPERHEAT,
    "superheated": [superheated(t) for t in CONDENSING],
}
rows = lambda items: "[\n" + ",\n".join("    " + json.dumps(item) for item in items) + "\n  ]"
body = ",\n".join(
    f"  {json.dumps(key)}: " + (rows(value) if key in ("saturation", "superheated") else json.dumps(value, ensure_ascii=False))
    for key, value in table.items()
)
Path(__file__).parent.parent.joinpath("src/data/r134a-table.json").write_text("{\n" + body + "\n}\n", encoding="utf-8")
