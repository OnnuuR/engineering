"""Kaynama eğrisinin su ve buhar özelliklerini üretir: src/data/boiling-water.json (`boiling` simülasyonu okur).

Kaynak: IAPWS-IF97 ve IAPWS'nin taşınım özelliği formülasyonları, PyPI'daki `iapws` paketi, sürüm 1.5.5 (üretim: 2026-12-23).
Kullanım:
    python3 -m venv /tmp/steam && /tmp/steam/bin/pip install iapws==1.5.5
    /tmp/steam/bin/python scripts/generate-boiling-water.py

Tablo elle düzeltilmez. Buhar satırları 950 °C'de biter; paket daha yukarısını dış değerle verir, model orada son satırı kullanır.
"""
import json
from importlib.metadata import version
from pathlib import Path

from iapws import IAPWS97

P = 0.101325  # MPa
liquid, vapour = IAPWS97(P=P, x=0), IAPWS97(P=P, x=1)
g4 = lambda value: float(f"{value:.5g}")


def steam(celsius):
    s = vapour if celsius == 100 else IAPWS97(P=P, T=celsius + 273.15)
    return [celsius, g4(s.rho), g4(s.cp * 1000), g4(s.mu), g4(s.k)]


table = {
    "source": f"IAPWS-IF97, PyPI iapws {version('iapws')}; scripts/generate-boiling-water.py",
    "liquid": {
        "rho": g4(liquid.rho), "cp": g4(liquid.cp * 1000), "mu": g4(liquid.mu), "k": g4(liquid.k),
        "pr": g4(liquid.Prandt), "sigma": g4(liquid.sigma), "beta": g4(liquid.alfav),
        "hfg": g4((vapour.h - liquid.h) * 1000),
    },
    "steamColumns": ["T [°C]", "rho [kg/m³]", "cp [J/kg·K]", "mu [Pa·s]", "k [W/m·K]"],
    "steam": [steam(t) for t in range(100, 1000, 50)],
}
steam_rows = "[\n" + ",\n".join("    " + json.dumps(row) for row in table["steam"]) + "\n  ]"
body = ",\n".join(f"  {json.dumps(k)}: " + (steam_rows if k == "steam" else json.dumps(v, ensure_ascii=False)) for k, v in table.items())
Path(__file__).parent.parent.joinpath("src/data/boiling-water.json").write_text("{\n" + body + "\n}\n", encoding="utf-8")
