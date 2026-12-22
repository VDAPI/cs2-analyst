# Dźwięk: noise i jump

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

## Wszystkie 15 zgłoszeń wariantu C: 6 prawdziwych, 2 wątpliwe, 7 fałszywych
| mecz runda/tick | typ | werdykt | powód |
|---|---|---|---|
| cmxz2yy1z r4/24680 | noise | prawdziwy | biegnie z nożem na znanego wroga, 100 → 14 HP |
| cmxz2yy1z r11/74597 | noise | wątpliwy | – |
| cmxz2yy1z r12/80871 | noise | prawdziwy | ten sam bieg co cmxz2z70d05s57dtcy6hxia2n z próby |
| cmxz2yy1z r13/87738 | noise | fałszywy | – |
| cmxz2yy1z r19/121578 | noise | prawdziwy | 3 s przez mid z nożem, trafiony |
| cmxz2yy1z r20/129331 | noise | prawdziwy | wyjął nóż 428 u od znanego wroga, −49 HP |
| cmxz2yy1z r21/138090 | jump | prawdziwy | ten sam skok co cmxz2z70l063g7dtcxs0xuv8n z próby |
| cmxz2yy1z r24/153493 | jump | prawdziwy | 4v1, bieg z nożem i skok na znanego ostatniego wroga |
| cmxz2yy1z r29/187357 | noise | wątpliwy | – |
| cmxz2zh3i r12/104050 | noise | fałszywy | – |
| cmxz2zv26 r6/51772 | noise | fałszywy | – |
| cmxz32dfj r1/2628 | noise | fałszywy | – |
| cmxz32dfj r4/11933 | noise | fałszywy | – |
| cmxz32dfj r9/26928 | noise | fałszywy | – |
| cmxz32iwi r18/145358 | noise | fałszywy | – |

Wszystkie 6 prawdziwych jest z meczu FACEIT. W pozostałych 5 meczach C daje 6 zgłoszeń i wszystkie są fałszywe.

Osobna losowa próba B, tylko noise (10 pro + 10 pub): 2 prawdziwe, 6 wątpliwych, 12 fałszywych. Oba prawdziwe są też w C.

## Próba noise: 1 prawdziwy, 3 wątpliwe, 26 fałszywych
Seed: `md5(id||'s1')`, 15 pro + 15 pub.

| findingId | mecz | werdykt | powód |
|---|---|---|---|
| cmxz305x204wq7dx80v5i75uk | pro inferno r12 | wątpliwy | z nożem przez mid przy wejściu drużyny; trafił AWP trzymający kąt. Błędem jest nóż, nie dźwięk |
| cmxz305wp04lq7dx8ji6zy88i | pro inferno r5 | fałszywy | skradanie 30–58 u/s, obrażenia z HE |
| cmxz336m304ln7dc7h121ijm4 | pro nuke r8 | fałszywy | chód 112 u/s, potem zabija wroga |
| cmxz336ly04gd7dc797dpc612 | pro nuke r5 | fałszywy | wejście na A pod 3 flashami, trwa wymiana |
| cmxz336m504n37dc70st6m9zy | pro nuke r9 | fałszywy | chód 111 u/s, wygrany pojedynek |
| cmxz336m004ip7dc7jivf2euy | pro nuke r6 | fałszywy | chód ok. 120 u/s (bieg w 1 z 10 klatek), 6 zgłoszeń w rundzie |
| cmxz32pqv02t67dam4z3pzm3o | pro mirage r8 | fałszywy | właśnie wymienił strzały z tym wrogiem, zmienia pozycję; 11 zgłoszeń w rundzie |
| cmxz32pqt02rd7damjr54rmdz | pro mirage r7 | fałszywy | chód, obrażenia −8 z HE |
| cmxz336m604o77dc72bmgvepz | pro nuke r10 | fałszywy | retake po plancie z utility |
| cmxz336ly04h47dc7uuxdhv8d | pro nuke r5 | fałszywy | walka na site 2,6 s wcześniej |
| cmxz336lr04ap7dc7yalsrwz0 | pro nuke r2 | fałszywy | podbiega, gdy kolega strzela |
| cmxz336m904ql7dc7vde050jc | pro nuke r11 | fałszywy | prawie stoi, wcześniej strzelał |
| cmxz32pr5031q7damm962ode5 | pro mirage r14 | fałszywy | 11,3 s „biegu” to chód 120 u/s (bieg w 1 z 181 klatek); obrazek 1 |
| cmxz305wx04sj7dx8q2tijmif | pro inferno r9 | fałszywy | przejęcie banana z utility, zginął od HE po zatrzymaniu |
| cmxz305wn04kb7dx8j8doohx0 | pro inferno r3 | fałszywy | post-plant w trakcie walki, po 2 zabójstwach |
| cmxz2z70905nq7dtc4anoy0mm | pub mirage r9 | fałszywy | reakcja na rush 2 T, molotov i 2 zabójstwa |
| cmxz2z70505il7dtc4ix2wfe5 | pub mirage r6 | fałszywy | 2 s wcześniej strzelał i zabił stąd; zginął, stojąc |
| cmxz2z70b05q57dtc42ytqji5 | pub mirage r11 | fałszywy | bieg w 0 z 22 klatek |
| cmxz2z70405gh7dtcjfv9hoow | pub mirage r5 | fałszywy | 1 s biegu, 5 s chodu, pojedynek 7 s później |
| cmxz2zo34032y7dvnmz7oqbi8 | pub dust2 r3 | fałszywy | retake 2v2, strzelał 3,5 s wcześniej |
| cmxz2zo3c03cw7dvngkwa7n7p | pub dust2 r12 | wątpliwy | krótkie biegi w tunelu, wróg wcześniej rzucił w niego molotova |
| cmxz2z70605in7dtcywzr89s9 | pub mirage r6 | fałszywy | przyspieszenie do udanego trade'u |
| cmxz2z70005av7dtcabw87d2z | pub mirage r1 | fałszywy | pistolówka, wymiana ognia już trwa |
| cmxz2z70e05td7dtcy47z34f8 | pub mirage r13 | fałszywy | bieg w 1 z 17 klatek, walka na B |
| cmxz2z70d05s57dtcy6hxia2n | pub mirage r12 | prawdziwy | 4v1, z nożem i flashem na znanego ostatniego wroga, zginął; obrazek 2 |
| cmxz2z70c05ro7dtc3pg5nmlz | pub mirage r12 | fałszywy | bieg w 0 z 24 klatek |
| cmxz2z70905ng7dtcatcbt36k | pub mirage r9 | fałszywy | 2 s wcześniej strzelał; zabity przez AWP z ponad 1100 u |
| cmxz2z70005bh7dtcds7kxlbl | pub mirage r1 | fałszywy | chód, potem wejście z drużyną |
| cmxz2z70h05xt7dtcyiu04mms | pub mirage r16 | wątpliwy | 2v1 po plancie, biegnie przez A do Palace, trafiony 2 razy, wygrał |
| cmxz2zo3002yk7dvnm06mrrh8 | pub dust2 r1 | fałszywy | bieg w 0 z 14 klatek |

## Próba jump: 1 prawdziwy, 4 wątpliwe, 19 fałszywych
Ten sam seed, 12 pro + 12 pub.

| findingId | źródło | werdykt | powód |
|---|---|---|---|
| cmxz305wx04su7dx83hgfw3u0 | pro | fałszywy | trwa walka na bananie |
| cmxz305wh04fi7dx81q51ouxe | pro | fałszywy | skok na skrzynię w walce |
| cmxz305xi05a37dx8bqvniavn | pro | fałszywy | nie skok (+8 u) |
| cmxz336ml051e7dc7f4fp6s7h | pro | wątpliwy | 3 skoki po info w 2 s, trafiony |
| cmxz336lr04at7dc7qp24fubj | pro | fałszywy | nie skok: rampa lub drabina |
| cmxz305xj05ap7dx8qkt4ixqb | pro | fałszywy | nie skok: próg 4 u |
| cmxz32prc037l7damoutgpisu | pro | fałszywy | 2v5 w trakcie strzelaniny |
| cmxz32pr503207dam299bdfqf | pro | fałszywy | nie skok: próg 16 u |
| cmxz32pqu02s97damikm1k6sk | pro | fałszywy | nie skok: schody |
| cmxz336me04vh7dc7erqgz1y3 | pro | fałszywy | nie skok (+8 u), obrażenia z HE |
| cmxz32pqp02nd7damcxp4sdgx | pro | fałszywy | wejście na skrzynię, gdy kolega walczy |
| cmxz305xd055r7dx8hq62fz7v | pro | fałszywy | wróg już go widział i strzelał |
| cmxz2zo3i03k97dvn31iozu1r | pub | fałszywy | nie skok: próg 17 u |
| cmxz2z70m06547dtcnl6zjnxa | pub | wątpliwy | 1v5 cicho przez Apartments; skok przez próg mógł być konieczny; zginął 1,9 s później |
| cmxz2z70505id7dtcw5mylfmb | pub | wątpliwy | zeskok z nożem w Side Alley, wróg nieznany, zginął |
| cmxz2z70705l57dtcxifxnmq2 | pub | fałszywy | nie skok: próg 18 u |
| cmxz2z70705kj7dtcg9ddycqp | pub | fałszywy | nie skok: schody |
| cmxz2zo3102zr7dvnaf8izruc | pub | fałszywy | boost |
| cmxz2zo3i03l77dvnho3l9lbs | pub | fałszywy | skok na skrzynię |
| cmxz2z70805m17dtc8pc43gau | pub | fałszywy | nie skok: próg 4 u |
| cmxz2z70l063g7dtcxs0xuv8n | pub | prawdziwy | skoki z nożem w wejście na B, znany wróg trzyma kąt, trafiony |
| cmxz2z70l06387dtcxwlpi4o0 | pub | wątpliwy | pojedynczy skok w Palace 4 s po pojedynku |
| cmxz2z70d05st7dtc3k81w7iv | pub | fałszywy | ucieka z molotova |
| cmxz2z70605j17dtcfvg4udfo | pub | fałszywy | nie skok: próg 17 u |

## Skrypty
`skrypty/dzwiek-*.ts`: lib (kopia detektora), check (zgodność z bazą 2553/2553), predkosc, skok, dossier, sym, D, final; `dzwiek-raport.py` składa ten plik i JSON.
