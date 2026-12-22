"""Panele PNG do kart działu Analiza. Czyta ../specjalisci/*.json i surowe obrazki momentów (argument), pisze ../img/*.png.
Użycie: python3 panele.py ../surowe   (potrzebny playwright z node: robi to panele.cjs)"""
import base64, html, json, sys
from pathlib import Path
H = Path(__file__).resolve().parent; S = H.parent / "specjalisci"; RAW = Path(sys.argv[1]); OUT = H / "html"; OUT.mkdir(exist_ok=True)
fonts = H.parents[5] / "src/fonts"
b64 = lambda p: base64.b64encode(Path(p).read_bytes()).decode()
CSS = f"""@font-face{{font-family:G;font-weight:100 900;src:url(data:font/woff2;base64,{b64(fonts/'Geist-Variable-subset.woff2')})}}
@font-face{{font-family:M;font-weight:100 900;src:url(data:font/woff2;base64,{b64(fonts/'GeistMono-Variable-subset.woff2')})}}
*{{box-sizing:border-box;margin:0}}body{{width:800px;background:#08070D;color:#F3F0FF;font:500 26px/1.3 G;padding:32px}}
h1{{font-size:38px;line-height:1.15;font-weight:700;margin-bottom:22px}}.m{{font-family:M}}.mute{{color:#A9A0C8}}
.hero{{display:flex;align-items:center;gap:22px;margin-bottom:22px}}.hero b{{font:750 84px/1 G}}.hero i{{font:500 60px/1 G;color:#A9A0C8;font-style:normal}}.lime{{color:#C6FF3D}}.red{{color:#FF4D6A}}
.st{{display:flex;height:44px;border-radius:8px;overflow:hidden;font:700 24px/44px M;color:#08070D;text-align:center}}.st>*{{min-width:0}}
.lg{{display:flex;gap:26px;margin:10px 0 26px;font-size:22px;color:#A9A0C8}}.lg i{{display:inline-block;width:16px;height:16px;border-radius:4px;margin-right:8px;vertical-align:-1px}}
.row{{display:grid;grid-template-columns:270px 1fr 76px 150px;gap:14px;align-items:center;padding:14px 16px;border-radius:12px;background:#100E19;margin-bottom:10px}}
.row.rec{{outline:3px solid #C6FF3D}}.row .n{{font-weight:650;font-size:25px;line-height:1.15}}.row .n small{{display:block;color:#C6FF3D;font-size:20px;font-weight:700}}
.bar{{height:15px;border-radius:4px;margin:4px 0;min-width:3px}}.v{{font:600 23px/1.15 M;text-align:right}}.z{{font:600 23px/1.2 M;text-align:right}}
.hd{{display:grid;grid-template-columns:270px 1fr 76px 150px;gap:14px;padding:0 16px 8px;font-size:20px;color:#A9A0C8}}.hd span:last-child{{text-align:right}}
"""
e = html.escape
f1 = lambda x: ("%.1f" % x).replace(".", ",") if x < 10 else "%.0f" % x
GOOD, WARN, BAD = "#3DF5A0", "#FFB020", "#FF4D6A"
def save(name, body): (OUT / f"{name}.html").write_text(f"<!doctype html><meta charset=utf-8><style>{CSS}</style><body>{body}", encoding="utf-8")
def stack(p, w, f, h=44):
    return f'<div class="st" style="height:{h}px;line-height:{h}px">' + "".join(f'<div style="flex:{n};background:{c}">{n}</div>' for n, c in ((p, GOOD), (w, WARN), (f, BAD)) if n) + "</div>"
def legend(p="prawdziwe", w="wątpliwe", f="fałszywe"):
    return f'<div class="lg"><span><i style="background:{GOOD}"></i>{p}</span><span><i style="background:{WARN}"></i>{w}</span><span><i style="background:{BAD}"></i>{f}</span></div>'

def area(name, title, now, false_left, true_all, false_all):
    d = json.loads((S / f"{name}.json").read_text())
    P, W, F = (sum(t[k] for t in d["typy"]) for k in ("prawdziwe", "watpliwe", "falszywe"))
    rec = next(v for v in d["warianty"] if v["k"] == d["rekomendacja"])
    mx = max(now)
    def row(label, pub, pro, z, r=False):
        return (f'<div class="row{" rec" if r else ""}"><div class="n">{e(label)}{"<small>POLECAM</small>" if r else ""}</div>'
                f'<div><div class="bar" style="width:{100*pub/mx}%;background:#9B6BFF"></div><div class="bar" style="width:{100*pro/mx}%;background:#6E6890"></div></div>'
                f'<div class="v"><div style="color:#B99BFF">{f1(pub)}</div><div class="mute">{f1(pro)}</div></div><div class="z">{z}</div></div>')
    z = lambda a, b: f'<span style="color:{GOOD}">{a}</span> <span class="mute">/</span> <span class="red">{b}</span>'
    b = f'<h1>{e(title)}</h1><div class="hero"><b class="red">{f1(now[0])}</b><i>→</i><b class="lime">{f1(rec["pub"]) if rec["pub"] else 0}</b><span class="mute">zgłoszeń na gracza<br>na mecz (24 rundy)</span></div>'
    b += stack(P, W, F) + legend()
    b += f'<div class="hd"><span>Wariant</span><span><b style="color:#B99BFF">gracze</b> · pro</span><span></span><span>zostaje<br>z próby</span></div>'
    b += row("Dziś", now[0], now[1], z(true_all, false_all))
    for v in d["warianty"]:
        fl = false_left[v["k"]]; b += row(f'{v["k"]}. {v["nazwa"]}', v["pub"], v["pro"], z(v["zostaje_prawdziwych"].split("/")[0], fl), v["k"] == d["rekomendacja"])
    if name == "dzwiek": b += '<p class="mute" style="font-size:20px;margin-top:12px">„Dziś” ma limit 40 błędów na gracza. Bez niego byłoby 53 u graczy i 78 u pro.<br>C na wszystkich 15 zgłoszeniach: 6 prawdziwych, 2 wątpliwe, 7 fałszywych.</p>'
    save(f"{name}-warianty", b)

def moment(name, i, ok, cap, why, tags=("Prawdziwy błąd", "Fałszywy alarm"), bright=1.25):
    img = b64(RAW / f"{name}-{i}.jpg")
    tag = (f'<span style="color:{GOOD}">{tags[0]}</span>' if ok else f'<span class="red">{tags[1]}</span>')
    save(f"{name}-{i}", f'<div style="font-size:24px;font-weight:700;margin-bottom:8px">{tag}</div><h1 style="font-size:34px;margin-bottom:18px">{e(cap)}</h1>'
         f'<div style="width:736px;height:600px;overflow:hidden;border-radius:14px;background:url(data:image/jpeg;base64,{img}) center 50%/860px;filter:brightness({bright})"></div><p style="margin-top:16px">{e(why)}</p><p class="mute" style="font-size:20px;margin-top:10px"><span style="color:#B99BFF">● oceniany gracz</span> &nbsp; <span style="color:#5AA9FF">● CT</span> &nbsp; <span style="color:#FFC23D">● T</span> &nbsp; <span class="red">✕ śmierć</span> &nbsp; linia = ruch z 3 s</p>')

if __name__ == "__main__":
    import runpy; runpy.run_path(str(H / "dane.py"), init_globals=globals())
