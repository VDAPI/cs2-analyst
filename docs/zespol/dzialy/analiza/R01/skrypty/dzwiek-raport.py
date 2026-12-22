import json
O="/home/user/audit/"
N="""cmxz305x204wq7dx80v5i75uk|pro inferno r12|W|z nożem przez mid przy wejściu drużyny; trafił AWP trzymający kąt. Błędem jest nóż, nie dźwięk
cmxz305wp04lq7dx8ji6zy88i|pro inferno r5|F|skradanie 30–58 u/s, obrażenia z HE
cmxz336m304ln7dc7h121ijm4|pro nuke r8|F|chód 112 u/s, potem zabija wroga
cmxz336ly04gd7dc797dpc612|pro nuke r5|F|wejście na A pod 3 flashami, trwa wymiana
cmxz336m504n37dc70st6m9zy|pro nuke r9|F|chód 111 u/s, wygrany pojedynek
cmxz336m004ip7dc7jivf2euy|pro nuke r6|F|chód ok. 120 u/s (bieg w 1 z 10 klatek), 6 zgłoszeń w rundzie
cmxz32pqv02t67dam4z3pzm3o|pro mirage r8|F|właśnie wymienił strzały z tym wrogiem, zmienia pozycję; 11 zgłoszeń w rundzie
cmxz32pqt02rd7damjr54rmdz|pro mirage r7|F|chód, obrażenia −8 z HE
cmxz336m604o77dc72bmgvepz|pro nuke r10|F|retake po plancie z utility
cmxz336ly04h47dc7uuxdhv8d|pro nuke r5|F|walka na site 2,6 s wcześniej
cmxz336lr04ap7dc7yalsrwz0|pro nuke r2|F|podbiega, gdy kolega strzela
cmxz336m904ql7dc7vde050jc|pro nuke r11|F|prawie stoi, wcześniej strzelał
cmxz32pr5031q7damm962ode5|pro mirage r14|F|11,3 s „biegu” to chód 120 u/s (bieg w 1 z 181 klatek); obrazek 1
cmxz305wx04sj7dx8q2tijmif|pro inferno r9|F|przejęcie banana z utility, zginął od HE po zatrzymaniu
cmxz305wn04kb7dx8j8doohx0|pro inferno r3|F|post-plant w trakcie walki, po 2 zabójstwach
cmxz2z70905nq7dtc4anoy0mm|pub mirage r9|F|reakcja na rush 2 T, molotov i 2 zabójstwa
cmxz2z70505il7dtc4ix2wfe5|pub mirage r6|F|2 s wcześniej strzelał i zabił stąd; zginął, stojąc
cmxz2z70b05q57dtc42ytqji5|pub mirage r11|F|bieg w 0 z 22 klatek
cmxz2z70405gh7dtcjfv9hoow|pub mirage r5|F|1 s biegu, 5 s chodu, pojedynek 7 s później
cmxz2zo34032y7dvnmz7oqbi8|pub dust2 r3|F|retake 2v2, strzelał 3,5 s wcześniej
cmxz2zo3c03cw7dvngkwa7n7p|pub dust2 r12|W|krótkie biegi w tunelu, wróg wcześniej rzucił w niego molotova
cmxz2z70605in7dtcywzr89s9|pub mirage r6|F|przyspieszenie do udanego trade'u
cmxz2z70005av7dtcabw87d2z|pub mirage r1|F|pistolówka, wymiana ognia już trwa
cmxz2z70e05td7dtcy47z34f8|pub mirage r13|F|bieg w 1 z 17 klatek, walka na B
cmxz2z70d05s57dtcy6hxia2n|pub mirage r12|P|4v1, z nożem i flashem na znanego ostatniego wroga, zginął; obrazek 2
cmxz2z70c05ro7dtc3pg5nmlz|pub mirage r12|F|bieg w 0 z 24 klatek
cmxz2z70905ng7dtcatcbt36k|pub mirage r9|F|2 s wcześniej strzelał; zabity przez AWP z ponad 1100 u
cmxz2z70005bh7dtcds7kxlbl|pub mirage r1|F|chód, potem wejście z drużyną
cmxz2z70h05xt7dtcyiu04mms|pub mirage r16|W|2v1 po plancie, biegnie przez A do Palace, trafiony 2 razy, wygrał
cmxz2zo3002yk7dvnm06mrrh8|pub dust2 r1|F|bieg w 0 z 14 klatek""".split("\n")
J="""cmxz305wx04su7dx83hgfw3u0|pro|F|trwa walka na bananie
cmxz305wh04fi7dx81q51ouxe|pro|F|skok na skrzynię w walce
cmxz305xi05a37dx8bqvniavn|pro|F|nie skok (+8 u)
cmxz336ml051e7dc7f4fp6s7h|pro|W|3 skoki po info w 2 s, trafiony
cmxz336lr04at7dc7qp24fubj|pro|F|nie skok: rampa lub drabina
cmxz305xj05ap7dx8qkt4ixqb|pro|F|nie skok: próg 4 u
cmxz32prc037l7damoutgpisu|pro|F|2v5 w trakcie strzelaniny
cmxz32pr503207dam299bdfqf|pro|F|nie skok: próg 16 u
cmxz32pqu02s97damikm1k6sk|pro|F|nie skok: schody
cmxz336me04vh7dc7erqgz1y3|pro|F|nie skok (+8 u), obrażenia z HE
cmxz32pqp02nd7damcxp4sdgx|pro|F|wejście na skrzynię, gdy kolega walczy
cmxz305xd055r7dx8hq62fz7v|pro|F|wróg już go widział i strzelał
cmxz2zo3i03k97dvn31iozu1r|pub|F|nie skok: próg 17 u
cmxz2z70m06547dtcnl6zjnxa|pub|W|1v5 cicho przez Apartments; skok przez próg mógł być konieczny; zginął 1,9 s później
cmxz2z70505id7dtcw5mylfmb|pub|W|zeskok z nożem w Side Alley, wróg nieznany, zginął
cmxz2z70705l57dtcxifxnmq2|pub|F|nie skok: próg 18 u
cmxz2z70705kj7dtcg9ddycqp|pub|F|nie skok: schody
cmxz2zo3102zr7dvnaf8izruc|pub|F|boost
cmxz2zo3i03l77dvnho3l9lbs|pub|F|skok na skrzynię
cmxz2z70805m17dtc8pc43gau|pub|F|nie skok: próg 4 u
cmxz2z70l063g7dtcxs0xuv8n|pub|P|skoki z nożem w wejście na B, znany wróg trzyma kąt, trafiony
cmxz2z70l06387dtcxwlpi4o0|pub|W|pojedynczy skok w Palace 4 s po pojedynku
cmxz2z70d05st7dtc3k81w7iv|pub|F|ucieka z molotova
cmxz2z70605j17dtcfvg4udfo|pub|F|nie skok: próg 17 u""".split("\n")
C="""cmxz2yy1z r4/24680|noise|P|biegnie z nożem na znanego wroga, 100 → 14 HP
cmxz2yy1z r11/74597|noise|W|
cmxz2yy1z r12/80871|noise|P|ten sam bieg co cmxz2z70d05s57dtcy6hxia2n z próby
cmxz2yy1z r13/87738|noise|F|
cmxz2yy1z r19/121578|noise|P|3 s przez mid z nożem, trafiony
cmxz2yy1z r20/129331|noise|P|wyjął nóż 428 u od znanego wroga, −49 HP
cmxz2yy1z r21/138090|jump|P|ten sam skok co cmxz2z70l063g7dtcxs0xuv8n z próby
cmxz2yy1z r24/153493|jump|P|4v1, bieg z nożem i skok na znanego ostatniego wroga
cmxz2yy1z r29/187357|noise|W|
cmxz2zh3i r12/104050|noise|F|
cmxz2zv26 r6/51772|noise|F|
cmxz32dfj r1/2628|noise|F|
cmxz32dfj r4/11933|noise|F|
cmxz32dfj r9/26928|noise|F|
cmxz32iwi r18/145358|noise|F|""".split("\n")
n=[x.split("|") for x in N]; j=[x.split("|") for x in J]; c=[x.split("|") for x in C]
cnt=lambda l,i:[sum(x[i]==k for x in l) for k in "PWF"]
cn,cj,cc=cnt(n,2),cnt(j,2),cnt(c,2); print(cn,cj,cc)
assert cn==[1,3,26] and cj==[1,4,19]
A="src/lib/analysis/aim.ts:"
d={"id":"analiza.dzwiek","tytul":"Dźwięk: bieg i skok przy wrogu",
"teza":"Z 54 sprawdzonych zgłoszeń tylko 2 to prawdziwe błędy, a 45 jest fałszywych.",
"typy":[dict(typ="noise",nazwa="Bieg w zasięgu słuchu",pub=32.98,pro=42.40,n_proba=30,prawdziwe=cn[0],watpliwe=cn[1],falszywe=cn[2]),
dict(typ="jump",nazwa="Skok przy wrogu",pub=6.12,pro=12.58,n_proba=24,prawdziwe=cj[0],watpliwe=cj[1],falszywe=cj[2])],
"przyczyny":[
{"tekst":"Prędkość w danych jest 4x za duża: chód na Shift to „bieg”, a próg schodów to „skok”","gdzie":"src/lib/parsers/replay-data.ts:29"},
{"tekst":"Karą jest każde trafienie do 4 s po biegu: też od HE i od wroga, który go nie słyszał","gdzie":A+"856"},
{"tekst":"Nie sprawdza, czy wróg już go widzi i czy walczy drużyna; każda przerwa w biegu to nowy błąd","gdzie":A+"858"}],
"warianty":[
{"k":"A","nazwa":"Tylko poprawa prędkości","opis":"Prędkość dzielona przez 4, reguły bez zmian. Bez limitu 40 na gracza.","pub":30.72,"pro":35.35,"zostaje_prawdziwych":"2/2"},
{"k":"B","nazwa":"Cichy moment","opis":"A + znany wróg nie widzi gracza, nikt obok nie walczy, to nie retake. Najwyżej 1 na rundę.","pub":3.19,"pro":2.69,"zostaje_prawdziwych":"2/2"},
{"k":"C","nazwa":"Nóż lub granat w ręku i kara","opis":"B + w biegu bez broni w ręku, a wróg w zasięgu słuchu trafił go z broni do 3 s.","pub":0.49,"pro":0.07,"zostaje_prawdziwych":"2/2"},
{"k":"D","nazwa":"Usunięcie obu typów","opis":"Bieg i skok znikają z listy błędów. To decyzja właściciela.","pub":0,"pro":0,"zostaje_prawdziwych":"0/2"}],
"rekomendacja":"C",
"dlaczego":f"Zostaje 15 zgłoszeń w 6 meczach: {cc[0]} prawdziwych, {cc[1]} wątpliwe, {cc[2]} fałszywych. Pro prawie nic nie dostają.",
"przyklady":[
{"findingId":"cmxz32pr5031q7damm962ode5","werdykt":"falszywy","podpis":"11 s „biegu”, a gracz szedł na Shift","czemu":"Szedł ok. 120 u/s, bieg był w 1 ze 181 klatek. Tego wróg nie słyszy."},
{"findingId":"cmxz2z70d05s57dtcy6hxia2n","werdykt":"prawdziwy","podpis":"4v1: z nożem na ostatniego wroga","czemu":"Drużyna znała pozycję wroga. Gracz biegł ok. 4 s bez broni w ręku i zginął od AK."}],
"bledy":[
{"opis":"velX/velY/velZ w RoundTicks są ok. 4x za duże (mediana 3,93–3,95 w 6 meczach). Prędkość w ShotEvent jest poprawna. Psuje też peek, hamowanie i koniec freeze time.","gdzie":"src/lib/parsers/replay-data.ts:29"},
{"opis":"Limit 40 na typ bierze pierwsze rundy: 43 z 60 graczy go osiąga i nie dostaje zgłoszeń z końca meczu.","gdzie":A+"411"},
{"opis":"Skok wykrywany z prędkości pionowej: 242 z 509 zgłoszeń to nie skoki, tylko progi, schody lub drabina.","gdzie":A+"901"},
{"opis":"Podpowiedź mówi o wrogu, „o którym team wiedział”, a liczone są też biegi bez tej wiedzy, jeśli padło trafienie.","gdzie":A+"1084"},
{"opis":"74% biegów i 73% skoków ma severity high, bo wystarcza dowolne trafienie po fakcie.","gdzie":"src/lib/findings/detect.ts:234"}],
"metoda":"54 losowe zgłoszenia (stały seed, pół pro, pół publiczne), ocenione ręcznie z kart faktów: ruch, strzały, obrażenia, granaty, wiedza drużyny. Kopia detektora odtwarza 2553 z 2553 zgłoszeń z bazy.",
"ograniczenia":"Jeden oceniający, 3+3 mecze, bez ścian i pięter. Regułę C dobrano i sprawdzono na tych samych meczach; wszystkie 6 prawdziwych jest z jednego meczu FACEIT."}
def chk(s,m):
    if len(s)>m: print("ZA DŁUGIE",len(s),m,s)
chk(d["tytul"],45);chk(d["teza"],100);chk(d["dlaczego"],120)
for x in d["przyczyny"]:chk(x["tekst"],100)
for x in d["warianty"]:chk(x["nazwa"],30);chk(x["opis"],110)
for x in d["przyklady"]:chk(x["podpis"],70);chk(x["czemu"],110)
json.dump(d,open(O+"dzwiek.json","w"),ensure_ascii=False,indent=1)
V={"P":"prawdziwy","W":"wątpliwy","F":"fałszywy"}
m=f"""# Dźwięk: noise i jump

Dane: 6 meczów, gracz-rundy pro 660, publiczne 639. Wszystkie stawki: na gracza na mecz (24 rundy).

## Co zgłasza detektor
- noise: 2044 (pub 32,98, pro 42,40), 74% high. jump: 509 (pub 6,12, pro 12,58), 73% high.
- Limit 40 na gracza osiąga 43 z 60 graczy. Bez limitu noise to 3043 (pub 46,38, pro 65,75).
- Duplikaty: 1592 z 3043 biegów (52%) zaczyna się mniej niż 3 s po poprzednim tego samego gracza; skoki 108 z 509.
- Punkt startu potwierdzony: inferno pro, runda 2, 36 zgłoszeń noise w jednej rundzie (wejście T na B), jeden gracz 7 w ok. 10 s (ticki 14640, 14680, 14728…).
- Długość biegu: p10 0,3 s, mediana 0,8 s, p90 3,7 s.

## Przyczyna: prędkość 4x za duża
- Prędkość w RoundTicks do przesunięcia z pozycji: mediana 3,93–3,95 w każdym meczu. ShotEvent: 0,99–1,00, poprawnie.
- Chód na Shift (AK ok. 112 u/s) wygląda jak ok. 450 u/s. Próg słyszalności 0,55 maksymalnej prędkości jest sensowny.
- 673 z 3043 biegów (22%) nie ma ani jednej klatki biegu; 1622 (53%) ma go w mniej niż połowie klatek.
- Prawdziwe skoki (wzrost ≥ 36 u): 267 z 509 (pub 104 z 163, pro 163 z 346).
- Biegi z trafieniem: 2259. Pierwsze obrażenia z HE lub ognia: 351; od innego wroga niż ten, który miał słyszeć: 802.

Ponowne przeliczenie analyzeAim z prędkością podzieloną przez 4:

| metryka | pub | pro |
|---|---|---|
| peeki | 389 → 301 | 389 → 280 |
| suche peeki | 314 → 249 | 333 → 247 |
| przegrane suche peeki | 103 → 83 | 114 → 87 |
| skoki przy wrogu | 163 → 80 | 346 → 110 |
| biegi | 1235 → 738 | 1808 → 862 |

## Warianty z dzwiek.json (noise + jump razem, `dzwiek-final.ts`)
| wariant | pub | pro | noise pub/pro | jump pub/pro | n | próba P | próba W | próba F |
|---|---|---|---|---|---|---|---|---|
| dziś, bez limitu 40 | 52,51 | 78,33 | 46,38/65,75 | 6,12/12,58 | 3552 | 2/2 | 7/7 | 45/45 |
| A prędkość | 30,72 | 35,35 | 27,72/31,35 | 3,00/4,00 | 1790 | 2/2 | 6/7 | 17/45 |
| B cichy moment | 3,19 | 2,69 | 3,08/2,65 | 0,11/0,04 | 159 | 2/2 | 0/7 | 2/45 |
| **C nóż lub granat i kara** | 0,49 | 0,07 | 0,41/0,07 | 0,08/0,00 | 15 | 2/2 | 0/7 | 0/45 |
| D usunięcie | 0 | 0 | 0/0 | 0/0 | 0 | 0/2 | 0/7 | 0/45 |

Dziś w bazie, z limitem: razem pub 39,10, pro 54,98.

Reguły:
- B: drużyna zna wroga; przez 5 s nikt gracza nie widział, a on nie strzelał; kolega nie walczy obok; nie retake; bieg ≥ 0,5 s; skok nie na przeszkodę i nie do rzutu; najwyżej 1 na rundę.
- C: jak B, bez progu 0,5 s, plus nóż, granat lub C4 w ręku ≥ 0,25 s i trafienie z broni do 3 s przez wroga w zasięgu słuchu.
- W A dzielenie przez 4 gubi część prawdziwych skoków (pierwsza klatka wybicia jest niepełna). Skok lepiej wykrywać ze wzrostu pozycji.

## Wszystkie 15 zgłoszeń wariantu C: {cc[0]} prawdziwych, {cc[1]} wątpliwe, {cc[2]} fałszywych
| mecz runda/tick | typ | werdykt | powód |
|---|---|---|---|
"""+"".join(f"| {x[0]} | {x[1]} | {V[x[2]]} | {x[3] or '–'} |\n" for x in c)+f"""
Wszystkie 6 prawdziwych jest z meczu FACEIT. W pozostałych 5 meczach C daje 6 zgłoszeń i wszystkie są fałszywe.

Osobna losowa próba B, tylko noise (10 pro + 10 pub): 2 prawdziwe, 6 wątpliwych, 12 fałszywych. Oba prawdziwe są też w C.

## Próba noise: {cn[0]} prawdziwy, {cn[1]} wątpliwe, {cn[2]} fałszywych
Seed: `md5(id||'s1')`, 15 pro + 15 pub.

| findingId | mecz | werdykt | powód |
|---|---|---|---|
"""+"".join(f"| {x[0]} | {x[1]} | {V[x[2]]} | {x[3]} |\n" for x in n)+f"""
## Próba jump: {cj[0]} prawdziwy, {cj[1]} wątpliwe, {cj[2]} fałszywych
Ten sam seed, 12 pro + 12 pub.

| findingId | źródło | werdykt | powód |
|---|---|---|---|
"""+"".join(f"| {x[0]} | {x[1]} | {V[x[2]]} | {x[3]} |\n" for x in j)+"""
## Skrypty
`skrypty/dzwiek-*.ts`: lib (kopia detektora), check (zgodność z bazą 2553/2553), predkosc, skok, dossier, sym, D, final; `dzwiek-raport.py` składa ten plik i JSON.
"""
open(O+"dzwiek.md","w").write(m)
