# analiza.taktyka: pełna próbka i symulacja

6 meczów (pro 660, publiczne 639 gracz-rund), 594 ustalenia. Skrypty: `skrypty/taktyka-*.ts` (seed 20261222).

## Metoda

Każdy przypadek czytany z osi czasu (pozycje, HP, flash, strzały, trafienia, dymy, droga), 5 obrazków. Potem druga próbka: 32 nieoceniane wcześniej ustalenia, które zostają w B.

6 meczów, jeden oceniający; typy poza trade'ami mają n 4–22. Reguły powstały na tej samej próbce, a druga nie była ślepa. Droga liczona z ruchu graczy, bez geometrii ścian, więc widoczności nie znamy.

## Reguły w wariancie B

- Wspólne: gracz musi żyć w klatkach (odrzuca trenera).
- `missed_trade`: droga do zabójcy ≤ 1000 u; pomijamy, gdy partner ma < 20 HP, jest oślepiony ≥ 0,5 s, był trafiany (−1…+3 s), strzelał (−0,5…+3 s), przeładowywał, zabójstwo padło przez dym lub granatem albo team odegrał w 5 s. High tylko, gdy zabójca zabił kolejnego w ≤ 8 s (33 ustalenia: 7 high zamiast 28; z ocenionych high 4 prawdziwe, 2 wątpliwe, 0 fałszywych).
- `untraded_death`: żaden żywy kolega nie ma < 1000 u drogi do ofiary ani do zabójcy; pomijamy, gdy kolega zginął obok ≤ 4 s wcześniej i gdy CT bronił ustawienia na BS przed plantem.
- `entry_death`: bez zmian (ustalenie właściciela).
- `lurk_death`: w teamie żyje jeszcze co najmniej 3 graczy razem z ofiarą.
- `postplant_death`: ≥ 5 s po plancie i gracz sam się przemieścił ≥ 400 u w 4 s.
- `retake_solo`: ≥ 5 s po plancie, ≥ 10 s do wybuchu, nikt nie zginął obok ≤ 4 s wcześniej.
- `clutch_decision`: save tylko, gdy clutch zaczął się < 10 s przed wybuchem i trwał ≥ 3 s; T: ≥ 5 s po plancie, sam ≥ 4 s, ruszył się ≥ 200 u; no_plant odpada.
- `early_rotation`: ≤ 20 s przed plantem (w tych meczach nie zostaje nic, więc nie wiemy, czy typ wtedy działa).
- `isolated_aggression`: na BS nie ma kolegi, gracz nie rotował i nie zginął na swoim BS.
- `predictable_position`: co najmniej 2 śmierci na tej pozycji.

Decyzja właściciela: `early_rotation` (0 prawdziwych z 9) i `retake_solo` (0 z 10) można też usunąć; nie jest to część wariantu B.

## Druga próbka (32 ustalenia zostające w B)

- `missed_trade`, 16: prawdziwe 4, wątpliwe 8, fałszywe 4.
- `untraded_death`, 16: prawdziwe 6, wątpliwe 9, fałszywe 1.

B usuwa głównie fałszywe. Wśród braków trade'u, które zostają, jasnych błędów nadal jest mniejszość, a pro mają ich więcej (0,73 vs 0,49 na gracza na mecz, n 20 i 13).

## Co jest w porządku

- Symulacja odtwarza bazę: 594 z 594 ustaleń.
- Jedna śmierć daje najwyżej jeden `missed_trade` (tylko najbliższy partner); partner, który zginął w tym samym oknie, nie jest karany.
- `entry_death` trafia dobrze: 12 prawdziwych, 8 wątpliwych, 2 fałszywe; bez trade'u nadal jest błędem.

## Liczby z symulacji

`0` = stan obecny; pro/pub = na gracza na 24 rundy; P/W/F = ile prawdziwych, wątpliwych i fałszywych z próbki zostaje.

```
== 0
┌─────────┬────────────────────────┬──────┬──────┬─────────┬───────┬─────────┐
│ (index) │ typ                    │ pro  │ pub  │ P       │ W     │ F       │
├─────────┼────────────────────────┼──────┼──────┼─────────┼───────┼─────────┤
│ 0       │ 'untraded_death'       │ 2.95 │ 4.81 │ '5/5'   │ '5/5' │ '14/14' │
│ 1       │ 'missed_trade'         │ 5.6  │ 4.69 │ '4/4'   │ '4/4' │ '20/20' │
│ 2       │ 'entry_death'          │ 0.4  │ 0.41 │ '12/12' │ '8/8' │ '2/2'   │
│ 3       │ 'lurk_death'           │ 0.15 │ 0.34 │ '4/4'   │ '4/4' │ '5/5'   │
│ 4       │ 'postplant_death'      │ 0.29 │ 0.34 │ '2/2'   │ '2/2' │ '13/13' │
│ 5       │ 'retake_solo'          │ 0.29 │ 0.08 │ '0/0'   │ '5/5' │ '5/5'   │
│ 6       │ 'clutch_decision'      │ 0.55 │ 0.26 │ '3/3'   │ '5/5' │ '14/14' │
│ 7       │ 'early_rotation'       │ 0.29 │ 0.04 │ '0/0'   │ '0/0' │ '9/9'   │
│ 8       │ 'isolated_aggression'  │ 0.04 │ 0.11 │ '1/1'   │ '0/0' │ '3/3'   │
│ 9       │ 'predictable_position' │ 0.29 │ 0.04 │ '0/0'   │ '5/5' │ '4/4'   │
└─────────┴────────────────────────┴──────┴──────┴─────────┴───────┴─────────┘
RAZEM pro 10.84 pub 11.12 P 31 W 38 F 89 n 298 296

== A
┌─────────┬────────────────────────┬──────┬──────┬─────────┬───────┬────────┐
│ (index) │ typ                    │ pro  │ pub  │ P       │ W     │ F      │
├─────────┼────────────────────────┼──────┼──────┼─────────┼───────┼────────┤
│ 0       │ 'untraded_death'       │ 0.69 │ 1.39 │ '3/5'   │ '0/5' │ '0/14' │
│ 1       │ 'missed_trade'         │ 2.29 │ 1.8  │ '3/4'   │ '3/4' │ '3/20' │
│ 2       │ 'entry_death'          │ 0.4  │ 0.41 │ '12/12' │ '8/8' │ '2/2'  │
│ 3       │ 'lurk_death'           │ 0.11 │ 0.11 │ '4/4'   │ '1/4' │ '1/5'  │
│ 4       │ 'postplant_death'      │ 0.04 │ 0.04 │ '1/2'   │ '1/2' │ '0/13' │
│ 5       │ 'retake_solo'          │ 0.07 │ 0.04 │ '0/0'   │ '3/5' │ '0/5'  │
│ 6       │ 'clutch_decision'      │ 0.15 │ 0    │ '2/3'   │ '2/5' │ '0/14' │
│ 7       │ 'early_rotation'       │ 0    │ 0    │ '0/0'   │ '0/0' │ '0/9'  │
│ 8       │ 'isolated_aggression'  │ 0    │ 0.04 │ '1/1'   │ '0/0' │ '0/3'  │
│ 9       │ 'predictable_position' │ 0.22 │ 0    │ '0/0'   │ '4/5' │ '2/4'  │
└─────────┴────────────────────────┴──────┴──────┴─────────┴───────┴────────┘
RAZEM pro 3.96 pub 3.83 P 26 W 22 F 8 n 109 102

== B
┌─────────┬────────────────────────┬──────┬──────┬─────────┬───────┬────────┐
│ (index) │ typ                    │ pro  │ pub  │ P       │ W     │ F      │
├─────────┼────────────────────────┼──────┼──────┼─────────┼───────┼────────┤
│ 0       │ 'untraded_death'       │ 0.84 │ 1.31 │ '3/5'   │ '1/5' │ '0/14' │
│ 1       │ 'missed_trade'         │ 0.73 │ 0.49 │ '3/4'   │ '2/4' │ '0/20' │
│ 2       │ 'entry_death'          │ 0.4  │ 0.41 │ '12/12' │ '8/8' │ '2/2'  │
│ 3       │ 'lurk_death'           │ 0.11 │ 0.11 │ '4/4'   │ '1/4' │ '1/5'  │
│ 4       │ 'postplant_death'      │ 0.04 │ 0.04 │ '1/2'   │ '1/2' │ '0/13' │
│ 5       │ 'retake_solo'          │ 0.07 │ 0.04 │ '0/0'   │ '3/5' │ '0/5'  │
│ 6       │ 'clutch_decision'      │ 0.15 │ 0    │ '2/3'   │ '2/5' │ '0/14' │
│ 7       │ 'early_rotation'       │ 0    │ 0    │ '0/0'   │ '0/0' │ '0/9'  │
│ 8       │ 'isolated_aggression'  │ 0    │ 0.04 │ '1/1'   │ '0/0' │ '0/3'  │
│ 9       │ 'predictable_position' │ 0.22 │ 0    │ '0/0'   │ '4/5' │ '2/4'  │
└─────────┴────────────────────────┴──────┴──────┴─────────┴───────┴────────┘
RAZEM pro 2.55 pub 2.44 P 26 W 22 F 5 n 70 65

== C
┌─────────┬────────────────────────┬──────┬──────┬─────────┬───────┬─────────┐
│ (index) │ typ                    │ pro  │ pub  │ P       │ W     │ F       │
├─────────┼────────────────────────┼──────┼──────┼─────────┼───────┼─────────┤
│ 0       │ 'untraded_death'       │ 0.98 │ 1.77 │ '4/5'   │ '0/5' │ '3/14'  │
│ 1       │ 'missed_trade'         │ 1.35 │ 0.79 │ '1/4'   │ '1/4' │ '5/20'  │
│ 2       │ 'entry_death'          │ 0.4  │ 0.41 │ '12/12' │ '8/8' │ '2/2'   │
│ 3       │ 'lurk_death'           │ 0.15 │ 0.34 │ '4/4'   │ '4/4' │ '5/5'   │
│ 4       │ 'postplant_death'      │ 0.29 │ 0.34 │ '2/2'   │ '2/2' │ '13/13' │
│ 5       │ 'retake_solo'          │ 0.29 │ 0.08 │ '0/0'   │ '5/5' │ '5/5'   │
│ 6       │ 'clutch_decision'      │ 0.55 │ 0.26 │ '3/3'   │ '5/5' │ '14/14' │
│ 7       │ 'early_rotation'       │ 0    │ 0    │ '0/0'   │ '0/0' │ '0/9'   │
│ 8       │ 'isolated_aggression'  │ 0.04 │ 0.11 │ '1/1'   │ '0/0' │ '3/3'   │
│ 9       │ 'predictable_position' │ 0    │ 0.04 │ '0/0'   │ '0/5' │ '1/4'   │
└─────────┴────────────────────────┴──────┴──────┴─────────┴───────┴─────────┘
RAZEM pro 4.04 pub 4.13 P 27 W 25 F 51 n 111 110
powody {
 "A": {
  "untraded_death: kolega zginął obok ≤ 4 s wcześniej": 52,
  "untraded_death: kolega < 1000 u od ofiary lub zabójcy": 97,
  "untraded_death: ostatni żywy (trener)": 4,
  "missed_trade: oślepiony": 30,
  "missed_trade: sam był trafiany": 22,
  "missed_trade: zabójstwo przez dym/granatem": 33,
  "missed_trade: trade w 3–5 s": 16,
  "missed_trade: hp < 20": 20,
  "missed_trade: strzelał w tym oknie": 44,
  "missed_trade: gracz nie żyje (trener)": 3,
  "lurk_death: zostało ≤ 2 graczy": 7,
  "postplant_death: < 5 s po plancie": 3,
  "postplant_death: stał na pozycji": 12,
  "retake_solo: ostatni żywy (trener)": 1,
  "retake_solo: < 10 s do wybuchu": 2,
  "retake_solo: kolega zginął obok": 2,
  "retake_solo: < 5 s po plancie": 2,
  "clutch_decision: czekał w kryjówce": 4,
  "clutch_decision: przeżył = save": 2,
  "clutch_decision: sam < 4 s": 4,
  "clutch_decision: clutch zaczął się, gdy był czas": 4,
  "clutch_decision: < 5 s po plancie": 3,
  "clutch_decision: CT już rozbrajał": 1,
  "early_rotation: > 20 s przed plantem": 9,
  "isolated_aggression: rotował": 1,
  "isolated_aggression: zginął na swoim BS": 1,
  "isolated_aggression: na BS był już kolega": 1,
  "predictable_position: gracz nie żyje (trener)": 1,
  "predictable_position: jedna śmierć na pozycji": 2
 },
 "B": {
  "untraded_death: kolega zginął obok ≤ 4 s wcześniej": 52,
  "untraded_death: bierna obrona swojego BS": 29,
  "untraded_death: kolega < 1000 u od ofiary lub zabójcy": 66,
  "untraded_death: ostatni żywy (trener)": 4,
  "missed_trade: droga do zabójcy > 1000 u": 78,
  "missed_trade: oślepiony": 30,
  "missed_trade: sam był trafiany": 22,
  "missed_trade: zabójstwo przez dym/granatem": 33,
  "missed_trade: trade w 3–5 s": 16,
  "missed_trade: hp < 20": 20,
  "missed_trade: strzelał w tym oknie": 44,
  "missed_trade: gracz nie żyje (trener)": 3,
  "lurk_death: zostało ≤ 2 graczy": 7,
  "postplant_death: < 5 s po plancie": 3,
  "postplant_death: stał na pozycji": 12,
  "retake_solo: ostatni żywy (trener)": 1,
  "retake_solo: < 10 s do wybuchu": 2,
  "retake_solo: kolega zginął obok": 2,
  "retake_solo: < 5 s po plancie": 2,
  "clutch_decision: czekał w kryjówce": 4,
  "clutch_decision: przeżył = save": 2,
  "clutch_decision: sam < 4 s": 4,
  "clutch_decision: clutch zaczął się, gdy był czas": 4,
  "clutch_decision: < 5 s po plancie": 3,
  "clutch_decision: CT już rozbrajał": 1,
  "early_rotation: > 20 s przed plantem": 9,
  "isolated_aggression: rotował": 1,
  "isolated_aggression: zginął na swoim BS": 1,
  "isolated_aggression: na BS był już kolega": 1,
  "predictable_position: gracz nie żyje (trener)": 1,
  "predictable_position: jedna śmierć na pozycji": 2
 }
}
druga próbka {
  'missed_trade pro P': 2,
  'missed_trade pro W': 5,
  'missed_trade pro F': 1,
  'missed_trade pub P': 2,
  'missed_trade pub W': 3,
  'missed_trade pub F': 3,
  'untraded_death pro P': 3,
  'untraded_death pro W': 4,
  'untraded_death pro F': 1,
  'untraded_death pub W': 5,
  'untraded_death pub P': 3
}
śmierci z parą untraded+missed: teraz 55 w B 0
untraded 700–900 u 70
missed_trade w B 33 high wg obecnej reguły 28 high wg nowej (kolejny zabity ≤ 8 s) 7
high wszystkie typy teraz 396 / 594 w B 69 / 135
ocenione missed_trade w B { P: 7, W: 10, F: 4 } z nową high { P: 4, W: 2, F: 0 }
ms 8046
```

## Próbka

### untraded_death

| findingId | źródło | werdykt | powód | wariant B |
|---|---|---|---|---|
| cmxz32pr8034s7damnaauvzbz | pro | prawdziwy | flanka 2757 u od teamu, po fragu ponowny peek z AWP w 2v3 | zostaje |
| cmxz305xh058v7dx8k6hdnqxt | pro | prawdziwy | 5v2 i samotne wyjście z bombsite'u pod AWP przed plantem | kolega < 1000 u od ofiary lub zabójcy |
| cmxz336m004ib7dc79k8viygi | pro | fałszywy | 713 u do kolegi, pojedynek AWP na długim dystansie w 5v2 | kolega < 1000 u od ofiary lub zabójcy |
| cmxz32pra03687damzdr0r772 | pro | wątpliwy | wspólne wejście na A, ale z 37 HP pobiegł pod CT Spawn | zostaje |
| cmxz305x6050a7dx8b349wq9i | pro | fałszywy | anchor bronił BS, dwóch kolegów zginęło obok 2–4 s wcześniej | kolega zginął obok ≤ 4 s wcześniej |
| cmxz305xb054k7dx8b7ifc5lq | pro | fałszywy | kolega 493 u od zabójcy, więc mógł odegrać | kolega zginął obok ≤ 4 s wcześniej |
| cmxz32pqr02pd7damvdnb7pu1 | pro | wątpliwy | opening na midzie z własnym flashem, kolega 480 u od zabójcy | kolega < 1000 u od ofiary lub zabójcy |
| cmxz336ma04rv7dc7qvvyvrwi | pro | fałszywy | oślepiony, kolega walczył 721 u od zabójcy | kolega < 1000 u od ofiary lub zabójcy |
| cmxz336m504mx7dc7lajvvc8s | pro | fałszywy | sam szedł odegrać dwóch kolegów zabitych 1–2 s wcześniej | kolega zginął obok ≤ 4 s wcześniej |
| cmxz305xa053l7dx87gouzjac | pro | fałszywy | anchor z 36 HP na swoim BS, kolega zginął 3,5 s wcześniej | kolega zginął obok ≤ 4 s wcześniej |
| cmxz336ma04rs7dc7ygflgfmb | pro | fałszywy | trzech kolegów 583–915 u od zabójcy, strzał przez dym | kolega < 1000 u od ofiary lub zabójcy |
| cmxz32prb037b7damm43bn903 | pro | prawdziwy | wbiegł sam na B w 3v5, reszta 1300 u za nim | kolega zginął obok ≤ 4 s wcześniej |
| cmxz2zo36035e7dvnq2evrhtx | esea | fałszywy | naprawdę ostatni żywy: „kolega” to trener | ostatni żywy (trener) |
| cmxz2z70805lw7dtcxdiiopca | faceit | prawdziwy | 2v2, kolega z AWP został na spawnie (3071 u) | zostaje |
| cmxz32evg00rh7d9374yfhf6x | valve | fałszywy | 12. sekunda, czterech kolegów obok na CT Spawn | kolega < 1000 u od ofiary lub zabójcy |
| cmxz2zo3k03n27dvn7oqriiqf | esea | fałszywy | naprawdę ostatni żywy: „kolega” to trener | ostatni żywy (trener) |
| cmxz2zo3g03il7dvnwsbchw4y | esea | fałszywy | anchor trafił trzech i zabił jednego, kolega na tym samym BS | kolega < 1000 u od ofiary lub zabójcy |
| cmxz2zo3j03lm7dvnwpm39884 | esea | fałszywy | wspólny atak na B, frag 0,9 s przed śmiercią | kolega zginął obok ≤ 4 s wcześniej |
| cmxz2z70h05xb7dtctehklnf4 | faceit | wątpliwy | sam z Palace, ale dwóch kolegów 800 u od zabójcy na rampie | kolega zginął obok ≤ 4 s wcześniej |
| cmxz2z70k061z7dtcpp2m2qwr | faceit | wątpliwy | 703 u; samotny peek w Underpass przy 5v4 | kolega < 1000 u od ofiary lub zabójcy |
| cmxz2z70m064z7dtclydysvuh | faceit | prawdziwy | 3v5, sam w Apartments, 1288 u od teamu | zostaje |
| cmxz2z70c05rk7dtco7jning0 | faceit | fałszywy | dwóch AWP-erów 430–480 u od zabójcy | kolega < 1000 u od ofiary lub zabójcy |
| cmxz2z70j06157dtcyu5pullg | faceit | wątpliwy | walka o A razem z kolegą, śmierć od wroga z boku | bierna obrona swojego BS |
| cmxz2z70i05zk7dtcvy3wh1du | faceit | fałszywy | bronił swojego BS, trafił 54, kolega 941 u | bierna obrona swojego BS |

### missed_trade

| findingId | źródło | werdykt | powód | wariant B |
|---|---|---|---|---|
| cmxz32pqq02ok7damn0xiq0if | pro | fałszywy | AWP z okna Shop, 1601 u w linii i 2181 u drogą: nie do odegrania w 3 s | droga do zabójcy > 1000 u |
| cmxz305x304xv7dx8nf6vhhik | pro | fałszywy | zabójstwo przez dym; 0,4 s później sam dostał 88 od tego samego zabójcy | zabójstwo przez dym/granatem |
| cmxz336mm052h7dc7xjxpj55m | pro | fałszywy | wallbang z Silo, partner na A (373 u wyżej), 1314 u drogą | droga do zabójcy > 1000 u |
| cmxz336mk050q7dc7jccfhum7 | pro | wątpliwy | droga 874 u, podszedł i trzymał kąt w tunelu; mógł iść razem z meyernem | zostaje |
| cmxz336ma04rl7dc75dlnvodx | pro | fałszywy | domyślne ustawienie na Outside, strzał przez dym, zabójca cofnął się na A | zabójstwo przez dym/granatem |
| cmxz305wt04pa7dx841124kcx | pro | prawdziwy | 147 u od ofiary, zabójca 481 u w znanym miejscu; 4 s zmieniał broń zamiast wyjść | zostaje |
| cmxz305x104vz7dx8bp5xxsvc | pro | wątpliwy | podszedł pod Arch, zabójca zginął po 4,8 s od kogoś innego | trade w 3–5 s |
| cmxz305wx04sx7dx8xwqqu0ow | pro | fałszywy | oślepiony jeszcze 1,1 s, zabójca ok. 1000 u | oślepiony |
| cmxz336m804q67dc7nn9cy5ww | pro | wątpliwy | zabójca piętro wyżej, 1040 u drogą; odpowiedział incendiary | droga do zabójcy > 1000 u |
| cmxz305xa053e7dx8j0txgyhj | pro | fałszywy | zabójstwo granatem HE; sam bronił B z 36 HP i trzymał kąt | zabójstwo przez dym/granatem |
| cmxz32pr102y37damz7w04c64 | pro | fałszywy | oślepiony 2,5 s, dym na linii, AWP z 1700 u | oślepiony |
| cmxz336mg04x07dc7ddrrl5lf | pro | fałszywy | 5 HP w przewadze 4v1: zostanie w ukryciu jest słuszne | hp < 20 |
| cmxz32pr7033n7dam9h2xi7u4 | pro | prawdziwy | 2v1, zabójca 790 u z AWP; wyjął bombę i podkładał na jego oczach, zginął | strzelał w tym oknie |
| cmxz305xi059y7dx83b1hghv0 | pro | fałszywy | odegrał sam po 3,6 s (dym zasłonił linię) | trade w 3–5 s |
| cmxz2zo34032t7dvn9ut2n9u2 | esea | fałszywy | 7 HP po plancie, trzymał kąt, team wygrał rundę | hp < 20 |
| cmxz2z70n065w7dtctioo13eh | faceit | fałszywy | strzelił z AWP po 1,7 s i chybił, dostał 75 | sam był trafiany |
| cmxz2zo3h03j37dvnz04qmsvi | esea | fałszywy | strzelał od razu z USP, trafiony, cofnął się | sam był trafiany |
| cmxz2zo3i03la7dvn71xb0cil | esea | fałszywy | trafiony za 45 przez innego wroga, Tec-9 na 1162 u, dym | sam był trafiany |
| cmxz2z70h05yc7dtch5fn0tqs | faceit | fałszywy | AWP na Top Mid, zabójca w Connectorze przez dym, od razu uciekł | zabójstwo przez dym/granatem |
| cmxz2z70n066e7dtcwwr6long | faceit | fałszywy | wyszedł i strzelał po 1,9 s, dostał 33: próbował | sam był trafiany |
| cmxz2z70r06ax7dtcuhwy0l2u | faceit | prawdziwy | bieg za kolegą po midzie z AK, zabójca 15 HP na Catwalk; nie strzelił, zginęło dwóch kolejnych | zostaje |
| cmxz2z70g05x57dtclmab54j0 | faceit | prawdziwy | 4,5 s stał w miejscu za rogiem, a ten sam wróg zabił kolejnego kolegę | zostaje |
| cmxz2z70k06277dtcgewtjyhn | faceit | wątpliwy | AWP, najpierw patrzył gdzie indziej, potem trzymał okno; trade po 6,6 s | zostaje |
| cmxz2zo3c03ce7dvni6hy0chn | esea | fałszywy | „partner” to trener, martwy przez cały mecz | gracz nie żyje (trener) |
| cmxz2zo3203147dvnbxrcpsbv | esea | fałszywy | 11 HP z Deagle, strzelił dwa razy i przeładował | hp < 20 |
| cmxz2z70n065r7dtc85tnvf8r | faceit | fałszywy | 4 HP i przeładowanie, przewaga 5v1 | hp < 20 |
| cmxz2zo3c03d97dvntsgg7s2q | esea | fałszywy | w tym momencie zabijał innego wroga (0,3 s później) | strzelał w tym oknie |
| cmxz2z70a05oq7dtctboc9n1b | faceit | fałszywy | Back Alley i Side Alley dzieli ściana: 1720 u drogą do ofiary, 2702 do zabójcy | droga do zabójcy > 1000 u |

### entry_death

| findingId | źródło | werdykt | powód | wariant B |
|---|---|---|---|---|
| cmxz305x7050u7dx8b0l8ejis | pro | wątpliwy | koledzy 504 i 739 u tuż za nim | zostaje |
| cmxz305xi059o7dx8b8nit59w | pro | prawdziwy | solo na midzie, 1648 u | zostaje |
| cmxz305wu04q07dx8fkokxgud | pro | wątpliwy | wyścig na Banana, koledzy dobiegali | zostaje |
| cmxz32pqw02u17damhp9nrx7n | pro | wątpliwy | kolega z AWP 519 u z tyłu, 21 HP | zostaje |
| cmxz305xc05517dx8d5q6hzh5 | pro | prawdziwy | sam w Apartments, 1038 u drogą | zostaje |
| cmxz336mf04wb7dc7btbvdj2g | pro | prawdziwy | długi pojedynek Tec-9 na 1165 u, sam w Silo | zostaje |
| cmxz32pqq02o57damk8vb1hqi | pro | prawdziwy | sam na midzie, oślepiony pod AWP | zostaje |
| cmxz336md04ut7dc7bvmxixh7 | pro | prawdziwy | sam wszedł na A oślepiony | zostaje |
| cmxz336ma04rj7dc7d6o40k8c | pro | wątpliwy | strzał przez dym na Outside, kolega 612 u | zostaje |
| cmxz336lu04cq7dc7ze8rp39u | pro | prawdziwy | sam w Lobby, reszta 1373 u dalej | zostaje |
| cmxz32pr6032s7damff4j8h9g | pro | fałszywy | trzech kolegów na Top Mid razem z nim | zostaje |
| cmxz2z70105d67dtcome1jfl6 | faceit | prawdziwy | sam na midzie w dymie pod AWP | zostaje |
| cmxz2z70505hp7dtcgw7gq21d | faceit | prawdziwy | wyszedł na mid 925 u przed teamem | zostaje |
| cmxz2z70005b97dtcvbrcmekk | faceit | wątpliwy | pistoletowa, kolega 640 u z tyłu | zostaje |
| cmxz2z70b05py7dtc93snd2sc | faceit | prawdziwy | AWP wyszedł sam do przodu | zostaje |
| cmxz2z70405gn7dtc94pjlr2a | faceit | wątpliwy | CT wyszli agresywnie, trafiony przy rotacji | zostaje |
| cmxz2zo3e03ft7dvndgmel05p | esea | fałszywy | 4,7 s po starcie: strzał przez Mid Doors, nie entry | zostaje |
| cmxz2z70905mu7dtcoy97ewhx | faceit | prawdziwy | eco, sam w Apartments, 1625 u drogą | zostaje |
| cmxz2z70q069s7dtcvgax0q2f | faceit | wątpliwy | AWP w Side Alley, kolega 712 u, CT wyszli na Top Mid | zostaje |
| cmxz2z70o067c7dtchszveiq8 | faceit | prawdziwy | sam na Palace Alley pod AWP | zostaje |
| cmxz2z70k061t7dtc575h2vkc | faceit | prawdziwy | sam w Palace, 1625 u drogą | zostaje |
| cmxz2z70c05r97dtcye83cfa8 | faceit | wątpliwy | SSG na midzie, dwóch kolegów na tym samym midzie | zostaje |

### lurk_death

| findingId | źródło | werdykt | powód | wariant B |
|---|---|---|---|---|
| cmxz32pqx02um7damicwmebdb | pro | fałszywy | 2v4, żaden lurk: został jeden kolega z 1 HP | zostało ≤ 2 graczy |
| cmxz336mk050l7dc7q567fchq | pro | prawdziwy | 4v3, sam w Trophy, 2477 u drogą | zostaje |
| cmxz336ml05237dc73ayd4g8d | pro | prawdziwy | eco, sam na Outside po stracie kolegi | zostaje |
| cmxz336ml051g7dc7olosetfm | pro | prawdziwy | 4v5, sam wszedł pod AWP, reszta w Secret | zostaje |
| cmxz2z70005bi7dtcsr3k7f5j | faceit | prawdziwy | sam pod wroga, którego pozycja była znana z wcześniejszej śmierci | zostaje |
| cmxz2z70d05s37dtcng7vd3tc | faceit | wątpliwy | 2v4, został jeden kolega | zostało ≤ 2 graczy |
| cmxz2z70105ct7dtckti4vqi2 | faceit | fałszywy | 2v5, trzech kolegów zginęło obok w 4 s | zostało ≤ 2 graczy |
| cmxz2z70605jp7dtchtbahxcj | faceit | wątpliwy | 5v3, trzymał Apartments, trafiony przez ścianę | zostaje |
| cmxz2z70b05qc7dtc1gckovkj | faceit | fałszywy | kolega zginął obok 0,8 s wcześniej | zostaje |
| cmxz2zo3g03hs7dvn5bynagat | esea | fałszywy | ostatni żywy: drugi „żywy” to trener | zostało ≤ 2 graczy |
| cmxz2z70m064j7dtcu9gfiogx | faceit | wątpliwy | 2v4, wchodził na B w momencie walki na A | zostało ≤ 2 graczy |
| cmxz2zo3j03lx7dvncprhh4mr | esea | fałszywy | ostatni żywy: drugi „żywy” to trener | zostało ≤ 2 graczy |
| cmxz2z70i05ym7dtct8kfa7o2 | faceit | wątpliwy | 2v5, trzymał mid z AWP | zostało ≤ 2 graczy |

### postplant_death

| findingId | źródło | werdykt | powód | wariant B |
|---|---|---|---|---|
| cmxz305wm04jo7dx8s7yt3nwd | pro | fałszywy | stał na pozycji, wyszli CT; zabójcę odegrano po 3,2 s | stał na pozycji |
| cmxz305wl04ia7dx85k4dxkww | pro | fałszywy | stał z 12 HP w ukryciu, CT wyszedł z bliska | stał na pozycji |
| cmxz305x6050e7dx8in053ayf | pro | fałszywy | 1,7 s po własnym plancie | < 5 s po plancie |
| cmxz305x204wh7dx8zkz8arst | pro | fałszywy | trzymał Pit, trafiony HE | stał na pozycji |
| cmxz336mj05037dc77yzr5xlq | pro | prawdziwy | 4v1 z 17 HP pobiegł szukać ostatniego CT | stał na pozycji |
| cmxz336md04u17dc73lmnjp3v | pro | wątpliwy | biegał po tunelach w trakcie retake'u | zostaje |
| cmxz336mc04tp7dc74ldt4c8k | pro | fałszywy | bronił tuneli, zabił dwóch | stał na pozycji |
| cmxz32pr002xj7dams2qof094 | pro | fałszywy | stał na pozycji, trafiony wcześniej AWP | stał na pozycji |
| cmxz2z70e05u47dtc4kj0gcf6 | faceit | fałszywy | 3,3 s po plancie, 15 HP | < 5 s po plancie |
| cmxz2z70q06ag7dtczuopisrs | faceit | fałszywy | trzymał Shop z AWP, przegrał pojedynek | stał na pozycji |
| cmxz2z70h05xr7dtchlz1sa8q | faceit | fałszywy | stał na BS, wyszedł CT | stał na pozycji |
| cmxz2z70j06027dtc0udhomjg | faceit | prawdziwy | 4v2, bomba na B, a on z Glockiem na A | zostaje |
| cmxz2z70p068i7dtc1neav14a | faceit | fałszywy | 2v1, trzymał A z 32 HP, wyszedł CT | stał na pozycji |
| cmxz2zo3g03ip7dvn2whakmal | esea | fałszywy | stał w Mid Doors na flance | stał na pozycji |
| cmxz2zo34032s7dvnsaorkgrv | esea | wątpliwy | zszedł z A na rampę za CT | stał na pozycji |
| cmxz2zo3h03jc7dvnn8s2dith | esea | fałszywy | trzymał B z 14 HP | stał na pozycji |
| cmxz2z70r06bg7dtc4obdh5vg | faceit | fałszywy | 1,7 s po własnym plancie | < 5 s po plancie |

### retake_solo

| findingId | źródło | werdykt | powód | wariant B |
|---|---|---|---|---|
| cmxz305wn04jz7dx8cx66y7tu | pro | fałszywy | wchodzili razem, kolega zginął obok 2,3 s wcześniej | kolega zginął obok |
| cmxz305wi04g27dx88ipxhfpx | pro | fałszywy | 3,5 s do wybuchu: uciekał, nie robił retake'u | < 10 s do wybuchu |
| cmxz305wt04po7dx83ddavhxr | pro | wątpliwy | ostatnie 8 s, 15 HP z Deagle: raczej brak save'u | < 10 s do wybuchu |
| cmxz305wr04nd7dx8s53eg70m | pro | wątpliwy | odcięty na Banana po plancie, reszta z drugiej strony | zostaje |
| cmxz336m604oh7dc7gyi5wjc8 | pro | wątpliwy | Heaven, gdy dwóch kolegów właśnie zginęło | kolega zginął obok |
| cmxz32pr002xg7damgwlfq1g7 | pro | wątpliwy | flanka z Catwalk na AWP, reszta po drugiej stronie | zostaje |
| cmxz305x8051g7dx8udaw24tw | pro | fałszywy | kolega zginął obok sekundę wcześniej | < 5 s po plancie |
| cmxz305wx04sd7dx8t27qfaqr | pro | fałszywy | 0,3 s po plancie: bronił BS | < 5 s po plancie |
| cmxz2zo34032m7dvnvhdbesot | esea | wątpliwy | flanka z Long, dwóch kolegów z innych stron | zostaje |
| cmxz2zo3403357dvn6njhomc9 | esea | fałszywy | ostatni żywy: „kolega” to trener | ostatni żywy (trener) |

### clutch_decision

| findingId | źródło | werdykt | powód | wariant B |
|---|---|---|---|---|
| cmxz32pr102y07dam54vymxf3 | pro | wątpliwy | został sam 16 s przed wybuchem, potem frag i flash | clutch zaczął się, gdy był czas |
| cmxz305ww04rq7dx8iyktj0tj | pro | prawdziwy | 6,9 s do wybuchu i dalej pilnował B z AWP | zostaje |
| cmxz305wo04kw7dx8ohclafxv | pro | fałszywy | został sam 12,6 s przed wybuchem, w trakcie walki | clutch zaczął się, gdy był czas |
| cmxz336m204kc7dc7nisgic69 | pro | fałszywy | 1v3: przeżył, czyli zrobił save | przeżył = save |
| cmxz305ws04o77dx87vjzc1cp | pro | fałszywy | został sam 13,9 s przed wybuchem, zabił dwóch | clutch zaczął się, gdy był czas |
| cmxz32pr302zx7damp3mjny19 | pro | wątpliwy | 1v1, wyszedł na Shop z AWP, 25 s | zostaje |
| cmxz305wl04id7dx8gwl2mrxr | pro | fałszywy | siedział w kryjówce, CT go znaleźli | czekał w kryjówce |
| cmxz336mm052z7dc7h40l4qyy | pro | fałszywy | CT już rozbrajali, musiał wyjść | CT już rozbrajał |
| cmxz305xd05617dx8pk29txli | pro | wątpliwy | 1v3, powoli przesuwał się w Ruins, zabił jednego | zostaje |
| cmxz336mk050z7dc76a27ww8x | pro | fałszywy | 2,7 s po własnym plancie | < 5 s po plancie |
| cmxz32pr7033t7dam1nmr1uru | pro | fałszywy | 1,1 s po własnym plancie | < 5 s po plancie |
| cmxz336mg04x27dc7ih2glds0 | pro | fałszywy | 1,8 s po własnym plancie | < 5 s po plancie |
| cmxz336mf04vy7dc7535pdzen | pro | fałszywy | sam od 2,5 s, ta sama walka | sam < 4 s |
| cmxz336md04uc7dc764xe9n5e | pro | fałszywy | sam od 0,2 s | sam < 4 s |
| cmxz336m104iz7dc7gec5yhxj | pro | prawdziwy | 1v4, 28 s do wybuchu: zostawił ukrycie i wyszedł z Deagle | zostaje |
| cmxz2z70605j97dtcs1p8nbg4 | faceit | prawdziwy | 1v1, 35 s do wybuchu: pobiegł na CT na otwartym | czekał w kryjówce |
| cmxz2z70a05nx7dtcmwovheqz | faceit | fałszywy | 1v4 z AWP: przeżył, czyli zrobił save | przeżył = save |
| cmxz2z70e05ua7dtcfk6xl8m4 | faceit | fałszywy | sam od 3,6 s, w ciągłej walce | sam < 4 s |
| cmxz2z70h05y07dtcw1jp082o | faceit | fałszywy | czekał w Palace, CT wszedł | czekał w kryjówce |
| cmxz2z70q06an7dtc2hj979te | faceit | wątpliwy | 1v1, trafiony w ukryciu, wyszedł na CT z 18 HP | czekał w kryjówce |
| cmxz2zo3903977dvnc7clg51s | esea | fałszywy | sam od 2 s, zabił jednego | sam < 4 s |
| cmxz2z70p068j7dtc7h7qot2y | faceit | wątpliwy | 1v1, dym na bombę 8 s przed wybuchem; nie wiadomo, czy miał zestaw | clutch zaczął się, gdy był czas |

### early_rotation

| findingId | źródło | werdykt | powód | wariant B |
|---|---|---|---|---|
| cmxz305wo04kz7dx8xpqynzyt | pro | fałszywy | czwórka zeszła z B razem: ustawienie teamu na A (eko) | > 20 s przed plantem |
| cmxz305wo04ky7dx8utydhatt | pro | fałszywy | to samo zejście całej czwórki | > 20 s przed plantem |
| cmxz305wo04l17dx8eln90ru4 | pro | fałszywy | to samo zejście całej czwórki | > 20 s przed plantem |
| cmxz305wo04l07dx8ovkbdjrx | pro | fałszywy | to samo zejście całej czwórki | > 20 s przed plantem |
| cmxz336me04v77dc7lya13a4l | pro | fałszywy | 38 s przed plantem, po śmierci kolegi w tunelach | > 20 s przed plantem |
| cmxz305xd056c7dx8b5d5srl9 | pro | fałszywy | 50 s przed plantem, zwykła zmiana ustawienia | > 20 s przed plantem |
| cmxz305xc054u7dx8d265y93b | pro | fałszywy | 90 s przed plantem | > 20 s przed plantem |
| cmxz305wp04lk7dx828z2hvb1 | pro | fałszywy | 72 s przed plantem, przejście z AWP na mid | > 20 s przed plantem |
| cmxz2zo3803887dvnaabsukz3 | esea | fałszywy | nie opuścił A: przeszedł z BS na Short | > 20 s przed plantem |

### isolated_aggression

| findingId | źródło | werdykt | powód | wariant B |
|---|---|---|---|---|
| cmxz32pr202zb7dam9mu3tf40 | pro | fałszywy | 51 s po ustawieniu, na B był już kolega, frag i trade po 4,7 s | na BS był już kolega |
| cmxz2z70r06ba7dtcgolxvvwu | faceit | fałszywy | 2v3, rotował do ostatniego kolegi | rotował |
| cmxz2zo3a03a07dvnuvbepmui | esea | fałszywy | zginął na swoim BS, broniąc go | zginął na swoim BS |
| cmxz2zo37036y7dvnwk5ac6yj | esea | prawdziwy | 4v3, sam wszedł w Upper Tunnel, B puste | zostaje |

### predictable_position

| findingId | źródło | werdykt | powód | wariant B |
|---|---|---|---|---|
| cmxz305wu04qc7dx8pmyj64v8 | pro | wątpliwy | anchor B, zginął kilkaset u od miejsca z 20. sekundy | zostaje |
| cmxz305ws04oz7dx82ut8b6b0 | pro | wątpliwy | anchor B na swoim BS, 9 z 12 rund | zostaje |
| cmxz32pqq02oq7dam0s31py2g | pro | fałszywy | 5v1, wygrana runda | jedna śmierć na pozycji |
| cmxz305wx04sw7dx88pm9hv8q | pro | fałszywy | wyszedł na Banana, oślepiony | zostaje |
| cmxz336mi04zb7dc721uv2hyl | pro | wątpliwy | ta sama pozycja 7 z 9, bez kary | jedna śmierć na pozycji |
| cmxz336m804q77dc78xgmvbz7 | pro | fałszywy | zginął w Decon, inne piętro niż Mini | zostaje |
| cmxz336m204k77dc78387ts6o | pro | wątpliwy | ta sama strefa Mini/A, 10 z 12 | zostaje |
| cmxz336lz04hk7dc70cgcs9nm | pro | wątpliwy | końcówka 3v1, ta sama strefa | zostaje |
| cmxz2zo34033l7dvnpanyjli0 | esea | fałszywy | trener, martwy przez cały mecz | gracz nie żyje (trener) |

### Druga próbka: 32 ustalenia, które zostają w wariancie B i nie były wcześniej oceniane

| findingId | typ | werdykt | powód |
|---|---|---|---|
| cmxz305xf057b7dx89zypar1t | missed_trade | prawdziwy | 916 u, wbiegł z nożem i HE, nie strzelił; zginęło dwóch kolejnych |
| cmxz305wu04qd7dx8sv3xly2b | missed_trade | wątpliwy | 5v3, 4 s z nożem w ręku na B, ale anchor nie musi wychodzić |
| cmxz305xc05537dx8qnfcqh9p | missed_trade | wątpliwy | Top Mid i Apartments to różne wejścia; stał odwrócony 3 s |
| cmxz336mm052a7dc7h4i8om0b | missed_trade | wątpliwy | 2v5 z Glockiem, pilnował drugiego wroga |
| cmxz336m304lk7dc72ughasbx | missed_trade | wątpliwy | odegrał po 6 s |
| cmxz305wz04um7dx8v8m43dtc | missed_trade | wątpliwy | 3v4, 8 s do końca czasu, dym |
| cmxz336mi04zd7dc7tsqyx9rg | missed_trade | fałszywy | drugi poziom Nuke, kolega wyszedł sam do Lobby |
| cmxz336mb04sk7dc7yofy3dpu | missed_trade | prawdziwy | 250–450 u od zabójcy, nie wyszedł; ten podłożył bombę |
| cmxz2z70q069h7dtcsjo5ea1x | missed_trade | prawdziwy | 3v1, widział zabójcę po 1 s i nie strzelił, potem zginął od niego |
| cmxz2z70o066x7dtcvq4d7w4f | missed_trade | wątpliwy | zabójca w Palace, on na rampie |
| cmxz2zo3803847dvnxacwbnlz | missed_trade | fałszywy | celował w zabójcę, ten uciekł w 2 s |
| cmxz2z70e05tm7dtcvh8ymf56 | missed_trade | wątpliwy | USP, zabójca 15 HP, podchodził ostrożnie |
| cmxz2z70j060z7dtc3iqpbpti | missed_trade | prawdziwy | 185 u od ofiary, odbiegł; zabójca zabił kolejnego |
| cmxz2z70k06207dtcrdw0qf00 | missed_trade | fałszywy | inna część mapy niż Underpass |
| cmxz2z70l062z7dtcr43mis3x | missed_trade | wątpliwy | najpierw rzucił flasha, wyszedł po 2 s |
| cmxz2zo36035r7dvn76bzfjxe | missed_trade | fałszywy | AWP z 784 u, oślepiony po 2 s |
| cmxz336lq049o7dc7sbfklas8 | untraded_death | prawdziwy | 3v5, sam w Locker Room, 1140 u |
| cmxz336m404ls7dc7i4deghe5 | untraded_death | wątpliwy | 2v2, frag 6 s wcześniej, kolega 1056 u |
| cmxz336mi04yx7dc7w0jm8whl | untraded_death | wątpliwy | 5v3, sam trzymał Outside |
| cmxz305x404ye7dx8ktjv6sow | untraded_death | wątpliwy | 2v3, kolega z 11 HP |
| cmxz32pr7033i7damgz06d00s | untraded_death | prawdziwy | 3v2, sam pod A, koledzy 1015 i 1515 u |
| cmxz32pqu02s17dammicji45d | untraded_death | fałszywy | 2v5, kolega zginął 4,4 s wcześniej obok |
| cmxz32pqu02ry7damkoduqz68 | untraded_death | wątpliwy | 3v5, trzymał Connector |
| cmxz305x404y37dx8lmye3igy | untraded_death | prawdziwy | 5v2, sam wszedł w pojedynek z AWP |
| cmxz2z70r06b87dtc5pxxbouk | untraded_death | wątpliwy | 3v3, rotacja w toku |
| cmxz2z70a05op7dtcyef37ndm | untraded_death | prawdziwy | 5v4, sam na Top Mid, 1720 u drogą |
| cmxz2zo3a03ap7dvn9rd3gk69 | untraded_death | prawdziwy | 4v5, sam w Long Doors |
| cmxz2zo32031a7dvnrp82v8b6 | untraded_death | wątpliwy | 2v4, frag wcześniej |
| cmxz2zo3k03mt7dvnrkepvpb9 | untraded_death | wątpliwy | split na B, frag 0,1 s wcześniej |
| cmxz2z70h05yi7dtcc4us61jz | untraded_death | prawdziwy | 3v5, sam na A, 1257 u |
| cmxz2zo38038o7dvnd75cbarj | untraded_death | wątpliwy | split, frag wcześniej, 1500 u |
| cmxz2zo3a03ah7dvn2ardpmyi | untraded_death | wątpliwy | frag, potem ponowny peek oślepiony |
