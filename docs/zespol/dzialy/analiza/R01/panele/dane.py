# Uruchamiane przez panele.py (te same nazwy globalne: S, area, moment, save, stack, legend, f1, GOOD, WARN, BAD, e)
import json
area("dzwiek", "Dźwięk: bieg i skok przy wrogu", (39.10, 54.98), {"A": 17, "B": 2, "C": 0, "D": 0}, 2, 45)
area("strzelanie", "Strzelanie: ruch, hamowanie, skok, spray", (16.83, 17.45), {"A": 42, "B": 2, "C": 0}, 16, 63)
area("aim", "Celowanie i pojedynki", (6.54, 6.18), {"A": 50, "B": 2, "C": 1}, 20, 60)
area("utility", "Granaty", (17.62, 22.18), {"A": 62, "B": 6, "C": 1}, 30, 106)
area("taktyka", "Taktyka i trade'y", (11.12, 10.84), {"A": 6, "B": 3, "C": 45}, 31, 89)
for n in ("dzwiek", "strzelanie", "aim", "utility", "taktyka", "role"):
    for i, x in enumerate(json.loads((S / f"{n}.json").read_text())["przyklady"], 1):
        moment(n, i, x["werdykt"] == "prawdziwy", x["podpis"], x["czemu"].replace("1200 j.", "1200 u"), ("Rola trafiona", "Rola błędna") if n == "role" else ("Prawdziwy błąd", "Fałszywy alarm"))

NAZWY = dict(noise="Bieg przy wrogu", jump="Skok przy wrogu", moving_shot="Strzał w ruchu", late_strafe="Późne hamowanie", air_shot="Strzał w skoku", spray="Spray w próżnię",
    dry_peek="Suchy peek", crosshair="Zły celownik", reload="Zły reload", overflick="Overflick", reaction="Wolna reakcja", he_no_effect="HE bez efektu", molotov_no_effect="Molotov bez efektu",
    team_flash="Flash w swoich", flash_no_peek="Flash bez wejścia", death_with_utility="Śmierć z granatami", smoke_early="Smoke za wcześnie", smoke_void="Smoke w próżnię", lineup_miss="Lineup obok celu",
    nade_team_damage="Granat rani swoich", untraded_death="Śmierć bez trade'u", missed_trade="Brak trade'u", entry_death="Entry bez trade'u", lurk_death="Śmierć lurka", postplant_death="Śmierć po plancie",
    retake_solo="Samotny retake", clutch_decision="Decyzja w clutchu", early_rotation="Za wczesna rotacja", isolated_aggression="Samotna agresja CT", predictable_position="Ta sama pozycja", bad_force="Zły force",
    death_with_money="Śmierć z kasą", no_drop="Brak dropu")
rows = []
for n in ("dzwiek", "strzelanie", "aim", "utility", "taktyka", "role"):
    for t in json.loads((S / f"{n}.json").read_text())["typy"]:
        rows.append((t["typ"], t["prawdziwe"], t["watpliwe"], t["falszywe"]))
T = [sum(r[i] for r in rows) for i in (1, 2, 3)]
print("razem P/W/F", T, sum(T))
big = sorted((r for r in rows if sum(r[1:]) >= 9), key=lambda r: (-r[1] / sum(r[1:]), r[3] / sum(r[1:])))
small = [r for r in rows if sum(r[1:]) < 9]
b = f'<h1>Które błędy są wiarygodne?</h1><div class="hero"><b class="red">{round(100*T[2]/sum(T))}%</b><span class="mute">z {sum(T)} sprawdzonych zgłoszeń<br>to fałszywe alarmy</span></div>{legend()}'
hid = []
for t, p, w, f in big:
    h = p == 0; hid += [NAZWY[t]] if h else []
    b += (f'<div style="display:grid;grid-template-columns:262px 1fr 92px;gap:14px;align-items:center;margin-bottom:7px"><span style="font-weight:600;font-size:24px{";color:#FF4D6A" if h else ""}">{e(NAZWY[t])}</span>'
          f'{stack(p, w, f, 32)}<span style="font-size:22px;font-weight:700;color:{BAD}">{"ukryć" if h else ""}</span></div>')
b += f'<p class="mute" style="font-size:20px;margin-top:14px">Liczby w paskach to sprawdzone przypadki. Za mało, by ocenić: {e(", ".join(NAZWY[r[0]] for r in small))}.</p>'
print("ukryc:", hid)
save("ranking", b)

# Normy
b = '<h1>„Ty vs pro” nie odróżnia pro od gracza</h1><p class="mute" style="margin-bottom:14px">Ile metryk na mecz dostaje ocenę „gorzej niż pro” (z ok. 22)</p>'
for lab, v, c in (("Zwykły gracz", 8.8, "#9B6BFF"), ("Gracz pro", 8.9, "#FF4D6A")):
    b += f'<div style="display:grid;grid-template-columns:190px 1fr 80px;gap:14px;align-items:center;margin-bottom:10px"><span style="font-weight:650">{lab}</span><div style="height:40px;border-radius:8px;background:{c};width:{100*v/10}%"></div><b class="m" style="text-align:right">{f1(v)}</b></div>'
b += '<h1 style="font-size:28px;margin:30px 0 12px">Wzorzec w aplikacji a zmierzone pro</h1><div style="display:grid;grid-template-columns:1fr 150px 170px;gap:10px 14px;font-size:24px"><span class="mute">mediana pro, 3 mecze</span><span class="mute" style="text-align:right">wzorzec</span><span class="mute" style="text-align:right">zmierzone*</span>'
for lab, a, z in (("Pierwsza kula w ruchu", "12%", "41%"), ("Biegi przy wrogu / 24 rundy", "7", "28,5"), ("Śmierci odegrane przez team", "20%", "13%"), ("Błąd celownika", "7°", "2,3°")):
    b += f'<span style="font-weight:600">{lab}</span><span class="m" style="text-align:right">{a}</span><span class="m lime" style="text-align:right">{z}</span>'
b += '</div><p class="mute" style="font-size:20px;margin-top:16px">* po poprawce prędkości</p>'
save("normy", b)

# Role
b = '<h1>Role znanych graczy pro: 4 z 8 trafione</h1><div style="display:grid;grid-template-columns:1fr 150px 150px 170px;gap:11px 14px;font-size:25px"><span class="mute">rola w meczu</span><span class="mute">znana</span><span class="mute">dziś</span><span class="mute">po B*</span>'
for g, r, a, n in (("ZywOo", "AWP", "AWP", "AWP"), ("Jame", "AWP", "AWP", "AWP"), ("s1zzi", "AWP", "AWP", "AWP"), ("mezii", "anchor", "anchor", "anchor"), ("meyern (Inferno)", "AWP", "anchor", "AWP"), ("meyern (Nuke)", "AWP", "anchor", "AWP"), ("ropz", "lurk", "anchor", "lurk"), ("flameZ", "entry", "anchor", "entry")):
    b += f'<b>{g}</b><span>{r}</span><b style="color:{GOOD if a == r else BAD}">{a}</b><b style="color:{GOOD}">{n}</b>'
b += '</div><p class="mute" style="font-size:21px;margin-top:20px">* Reguły dobrano na tych samych meczach, więc 8 z 8 trzeba potwierdzić na nowych.</p>'
save("role-tabela", b)

# Ekonomia
b = '<h1>Ekonomia: sprawdzone wszystkie zgłoszenia</h1>' + legend()
for lab, v, note in (("Zły force", (5, 15, 29), "49 zgłoszeń to 12 decyzji drużyn. Prawdziwa była jedna, a 4 są z meczu z graczami AFK."), ("Śmierć z kasą", (19, 20, 42), "Wszystkie 19 prawdziwych jest z jednego meczu 13:0 z graczami AFK.")):
    b += f'<div style="margin-bottom:26px"><div style="font-weight:650;font-size:30px;margin-bottom:10px">{lab}</div>{stack(*v, 50)}<p style="margin-top:10px;font-size:24px" class="mute">{note}</p></div>'
save("ekonomia-tabela", b)

# Okładki 800x500 (kadr karty na stronie ocen)
def cover(name, left, img=None, bright=1.25):
    right = (f'<div style="flex:0 0 330px;height:500px;background:url(data:image/jpeg;base64,{b64(RAW / (img + ".jpg"))}) center/900px;filter:brightness({bright})"></div>' if img else "")
    (OUT / f"{name}-okladka.html").write_text(f'<!doctype html><meta charset=utf-8><style>{CSS}body{{padding:0;display:flex;height:500px;overflow:hidden}}.L{{flex:1;padding:36px;display:flex;flex-direction:column;justify-content:center;gap:22px;min-width:0}}.L b{{font-weight:750}}</style><body><div class="L">{left}</div>{right}', encoding="utf-8")
hero = lambda a, z: f'<div style="font-size:104px;line-height:1;white-space:nowrap;letter-spacing:-3px"><b class="red">{a}</b><span class="mute" style="font-size:60px"> → </span><b class="lime">{z}</b></div><div class="mute" style="font-size:30px">na gracza na mecz</div>'
for n in ("dzwiek", "strzelanie", "aim", "utility", "taktyka"):
    d = json.loads((S / f"{n}.json").read_text()); P, W, F = (sum(t[k] for t in d["typy"]) for k in ("prawdziwe", "watpliwe", "falszywe"))
    now = dict(dzwiek=39.1, strzelanie=16.83, aim=6.54, utility=17.62, taktyka=11.12)[n]; rec = next(v for v in d["warianty"] if v["k"] == d["rekomendacja"])
    cover(n, hero(f1(now), f1(rec["pub"]) if rec["pub"] else "0") + f'<div>{stack(P, W, F, 48)}<div style="font-size:28px;margin-top:12px" class="red">{round(100*F/(P+W+F))}% fałszywych</div></div>', f"{n}-0" if n in ("utility", "taktyka") else f"{n}-1")
cover("ranking", f'<div style="font-size:130px;line-height:1"><b class="red">{round(100*T[2]/sum(T))}%</b></div><div style="font-size:32px" class="mute">sprawdzonych zgłoszeń to fałszywe alarmy</div>{stack(*T, 48)}<div style="display:flex;flex-wrap:wrap;gap:10px;font-size:25px;align-items:center"><b>Ukryć:</b>' + "".join(f'<span style="border:2px solid {BAD};border-radius:8px;padding:4px 12px">{e(x)}</span>' for x in hid) + "</div>")
cover("normy", '<div style="font-size:34px" class="mute">Metryk „gorzej niż pro” na mecz (z ok. 22)</div>' + "".join(f'<div style="font-size:32px"><div style="display:flex;justify-content:space-between;margin-bottom:8px"><span>{l}</span><b style="font-size:44px;line-height:1">{f1(v)}</b></div><div style="height:46px;border-radius:8px;background:{c};width:{v*11}%"></div></div>' for l, v, c in (("Zwykły gracz", 8.8, "#9B6BFF"), ("Gracz pro", 8.9, BAD))))
cover("role", '<div style="font-size:120px;line-height:1;white-space:nowrap"><b class="red">4 z 8</b></div><div style="font-size:32px" class="mute">znanych ról pro trafionych</div><div style="font-size:32px">ropz to lurk, <span class="red">nie anchor</span><br>meyern to AWP, <span class="red">nie anchor</span></div>', "role-0")
cover("ekonomia", '<div style="font-size:120px;line-height:1;white-space:nowrap"><b class="red">1 z 12</b></div><div style="font-size:32px" class="mute">decyzji o force była naprawdę zła (4 z meczu z graczami AFK)</div>' + stack(24, 35, 72, 48) + '<div style="font-size:28px" class="mute">131 sprawdzonych zgłoszeń ekonomii</div>')
