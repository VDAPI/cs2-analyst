# analiza.aim: pełna próbka i symulacja

Typy: crosshair, overflick, reaction, dry_peek, reload. Dane: 6 dem (3 pro, 3 publiczne), pro 660 i publiczne 639 gracz-rund.
Skrypty: `/home/user/audit/skrypty/aim-*.ts`, uruchamianie `aim-run.sh <skrypt>`.

## 1. Prędkość w RoundTicks jest 4x za duża (dotyczy też innych detektorów)
`aim-predkosc.ts`: velX/velY podzielone przez przesunięcie pozycji = 3,93–3,95 (mediana w każdym z 6 meczów); mediana prędkości ShotEvent do RoundTicks = 0,24–0,25.
99. percentyl „prędkości” to 1000–1519 u/s. Próbkujemy co 4 ticki, a parser liczy różnicę pozycji jak dla 1 ticka.
Skutek w dry_peek: próg „50% maksymalnej prędkości” to w praktyce 12,5%. Na karcie gracz widzi np. „Prędkość peeku 568 u/s”.
Te same pola czytają: noise (aim.ts:889), jump (aim.ts:901), jiggle (aim.ts:735), hamowanie (movement.ts:394), koniec freeze time (tactics.ts:299, utility.ts:335). Skutków dla nich nie liczyłem.

## 2. Spotting gry odświeża się co 0,5 s
`aim-okres.ts`: żadna zmiana „kto kogo widzi” nie następuje szybciej niż 32 ticki po poprzedniej tego samego gracza; przebiegi trwają 32/36, 64/68, 96/100 ticków.
Wróg jest więc oznaczany 0–0,5 s po tym, jak stał się widoczny.
- Błąd celownika (mediana, n=1381): 6,1° na 0,5 s przed oznaczeniem, 3,8° na 0,25 s, 2,5° w chwili oznaczenia. Crosshair mierzymy, gdy gracz już poprawił celownik, więc wartości są zaniżone.
- Czas reakcji: próg błędu 450 ms jest mniejszy niż krok pomiaru 500 ms. Mediana i norma „90–250 ms” nic nie znaczą.
- `aim-widocznosc.ts`: w 457 z 987 pojedynków (46%) trafiający „nie widzi” celu w oknie detektora (do 2 klatek po trafieniu); w 109 z nich oznaczenie przychodzi 0,2–0,5 s po trafieniu.

## 3. dry_peek w liczbach (n=217)
| | pro (114) | publiczne (103) |
|---|---|---|
| udział wszystkich śmierci w meczach | 27% | 25% |
| realna prędkość poniżej 50% maks. | 29% | 26% |
| wróg pokonał więcej drogi niż gracz (0,5 s) | 47% | 50% |
| wróg stał (<30 u/s) | 5% | 12% |
| odegrany do 3 s | 14% | 17% |
| inna walka do 2 s wcześniej | 23% | 16% |
| ostatni żywy, nie ma kto dać flasha | 9% | 17% |

Severity high: 217/217 (stała w kodzie). Duplikatów gracz+runda: 0. Shoulder i jiggle nie są zgłaszane (w porządku). Flash kolegi wyklucza błąd, ale liczy się każdy flash drużyny na mapie, bez odległości.

## 4. Pozostałe typy
- overflick, wartości: 3x7, 4x4, 5x2, 6, 7, 11, 12, 14 stopni. 3° z 640 u to ok. 34 u, czyli szerokość ciała.
- reload: zdarzenia przeładowania są tylko w 1 z 3 meczów pro (pro Mirage 0, Nuke 0, Inferno 76; Premier 2, FACEIT 412, ESEA 123). Różnica pro 0,18 do publicznych 0,53 wynika głównie z braku danych.

## 5. Symulacja (na gracza na 24 rundy, w nawiasie n)
Próba = 92 momenty + 20 kontrolnych dry_peek.
```
crosshair
  now: pub 1.54 (n41) pro 1.53 (n42) | próba: prawdziwe 4/4 wątpliwe 9/9 fałszywe 11/11
  A: pub 1.54 (n41) pro 1.53 (n42) | próba: prawdziwe 4/4 wątpliwe 9/9 fałszywe 11/11
  B: pub 0.53 (n14) pro 0.51 (n14) | próba: prawdziwe 3/4 wątpliwe 3/9 fałszywe 0/11
  C: pub 0.53 (n14) pro 0.51 (n14) | próba: prawdziwe 3/4 wątpliwe 3/9 fałszywe 0/11

overflick
  now: pub 0.41 (n11) pro 0.25 (n7) | próba: prawdziwe 2/2 wątpliwe 2/2 fałszywe 14/14
  A: pub 0.41 (n11) pro 0.25 (n7) | próba: prawdziwe 2/2 wątpliwe 2/2 fałszywe 14/14
  B: pub 0.08 (n2) pro 0.04 (n1) | próba: prawdziwe 2/2 wątpliwe 0/2 fałszywe 1/14
  C: pub 0.00 (n0) pro 0.00 (n0) | próba: prawdziwe 0/2 wątpliwe 0/2 fałszywe 0/14

reaction
  now: pub 0.19 (n5) pro 0.07 (n2) | próba: prawdziwe 2/2 wątpliwe 1/1 fałszywe 4/4
  A: pub 0.19 (n5) pro 0.07 (n2) | próba: prawdziwe 2/2 wątpliwe 1/1 fałszywe 4/4
  B: pub 0.04 (n1) pro 0.04 (n1) | próba: prawdziwe 2/2 wątpliwe 0/1 fałszywe 0/4
  C: pub 0.00 (n0) pro 0.00 (n0) | próba: prawdziwe 0/2 wątpliwe 0/1 fałszywe 0/4

dry_peek
  now: pub 3.87 (n103) pro 4.15 (n114) | próba: prawdziwe 5/5 wątpliwe 9/9 fałszywe 10/10 | kontrola: 4/4 4/4 12/12
  A: pub 2.85 (n76) pro 2.95 (n81) | próba: prawdziwe 3/5 wątpliwe 7/9 fałszywe 4/10 | kontrola: 3/4 2/4 12/12
  B: pub 0.68 (n18) pro 0.58 (n16) | próba: prawdziwe 5/5 wątpliwe 1/9 fałszywe 1/10 | kontrola: 4/4 0/4 0/12
  C: pub 0.68 (n18) pro 0.58 (n16) | próba: prawdziwe 5/5 wątpliwe 1/9 fałszywe 1/10 | kontrola: 4/4 0/4 0/12

reload
  now: pub 0.53 (n14) pro 0.18 (n5) | próba: prawdziwe 3/3 wątpliwe 7/7 fałszywe 9/9
  A: pub 0.41 (n11) pro 0.15 (n4) | próba: prawdziwe 3/3 wątpliwe 7/7 fałszywe 5/9
  B: pub 0.08 (n2) pro 0.04 (n1) | próba: prawdziwe 3/3 wątpliwe 0/7 fałszywe 0/9
  C: pub 0.08 (n2) pro 0.04 (n1) | próba: prawdziwe 3/3 wątpliwe 0/7 fałszywe 0/9

RAZEM
  now: pub 6.54 (n174) pro 6.18 (n170) | próba: prawdziwe 16/16 wątpliwe 28/28 fałszywe 48/48
  A: pub 5.41 (n144) pro 4.95 (n136) | próba: prawdziwe 14/16 wątpliwe 26/28 fałszywe 38/48
  B: pub 1.39 (n37) pro 1.20 (n33) | próba: prawdziwe 15/16 wątpliwe 4/28 fałszywe 2/48
  C: pub 1.28 (n34) pro 1.13 (n31) | próba: prawdziwe 11/16 wątpliwe 4/28 fałszywe 1/48
```
Reguły:
- A: prędkość podzielona przez 4 (próg 50% bez zmian); reload pomija koniec rundy i trafienia granatem.
- B, dry_peek: do kontaktu gracz szedł co najmniej 60 u/s (droga z 0,5 s), wróg pokonał najwyżej połowę tej drogi, wróg nie oślepiony, nikt nie odegrał do 3 s, to nie było odegranie kolegi (1,5 s), żyje ktoś z drużyny. Kontakt = pierwsze oznaczenie w dowolną stronę albo strzał wroga.
- B, crosshair: przegrany pojedynek, brak innej walki (2 s) i innego wroga pod celownikiem (10°), wróg nie oślepiony, znany albo to gracz wyszedł.
- B, overflick: co najmniej 8°. B, reaction: co najmniej 600 ms i celownik dalej niż 4° albo co najmniej 800 ms. B, reload: trafiony z broni lub zabity w 2,5 s i w magazynku co najmniej 30%.
- C: jak B, ale overflick i reaction znikają z listy błędów (decyzja właściciela).

Samo A psuje dry_peek: gubi peeki cichym krokiem (6/9 prawdziwych zostaje), a fałszywych zostawia 16/22. Po poprawce prędkości próg trzeba zmienić.

Regułę B dla dry_peek dobrano po obejrzeniu wszystkich 44 przypadków, więc 9/9 to wynik na danych, na których powstała. Sprawdzenie na nieoglądanych momentach, które B zostawia: dry_peek 12 szt. = 6 prawdziwych, 6 wątpliwych, 0 fałszywych; crosshair 10 szt. = 5 / 4 / 1.

## 6. Próbka (P prawdziwy, W wątpliwy, F fałszywy)

### dry_peek: n=24, prawdziwe 5, wątpliwe 9, fałszywe 10

| findingId | mecz | werdykt | powód |
|---|---|---|---|
| cmxz32pra036k7damp6da2gef | pro | wątpliwy | 2v2 po plancie, obaj powoli, bez info; kolega odegrał po 2,5 s |
| cmxz336m004i47dc77vwvx1ff | pro | fałszywy | spotkanie w ruchu za smokiem kolegi, strzelił pierwszy i trafił |
| cmxz32pr9035o7damojqvg6xx | pro | fałszywy | stał i trzymał kąt, wróg wybiegł na niego (img aim-1) |
| cmxz305wl04iu7dx8cw68c1jv | pro | fałszywy | obaj w biegu, wróg oślepiony, przegrany strafe-fight |
| cmxz336ml051a7dc7jkn3uuux | pro | prawdziwy | wyszedł bez flasha 5v5 na stojącego AWP, śmierć po 0,06 s (img aim-2) |
| cmxz305wm04jl7dx8cw1m8qn2 | pro | fałszywy | wypchnięty przez molotov i HE, wróg też biegł |
| cmxz305x004vg7dx8io74fn1s | pro | prawdziwy | wbiega z nożem w ręku na stojącego AWP |
| cmxz305x204wm7dx8k271jd04 | pro | fałszywy | 1v2 po plancie, stał; wróg przybiegł |
| cmxz305xa053j7dx8h8f6mfkx | pro | wątpliwy | 36 HP, wychyla się w ostatniej chwili, wróg też w ruchu (obejrzany obraz) |
| cmxz305xc054z7dx885woz67t | pro | wątpliwy | 12 HP, powolny ruch obu stron, bez info |
| cmxz336m004is7dc7aiw782tg | pro | prawdziwy | 2v4, wychodzi Tec-9 na stojącą M4, 969 u, bez flasha |
| cmxz32pr202z97damza5m3n51 | pro | fałszywy | właśnie zabił wroga, drugi wbiegł na niego |
| cmxz2z70m064s7dtcc9t67un6 | faceit | wątpliwy | obaj w ruchu na 1383 u, sam, bez info |
| cmxz32evk00wq7d93dvu2nu6t | valve | fałszywy | 21 HP w trakcie wejścia z flashem, od razu odegrany |
| cmxz2zo3203137dvnvpzo2v05 | esea | wątpliwy | 21 HP, trwająca wymiana, wróg po flashu |
| cmxz2z70o06707dtcn4y8mnmf | faceit | wątpliwy | AWP, obaj powoli, 0,8 s bez strzału; problem inny niż flash |
| cmxz2z70505ig7dtckndme3js | faceit | prawdziwy | AWP w ręku wchodzi na stojącego MP9 z 492 u, 4v3 |
| cmxz2zo3a03b77dvnywudlwql | esea | wątpliwy | 2v4, ok. 16 s do końca, własny smoke; musiał iść (obejrzany obraz) |
| cmxz2zo38038m7dvnr6pb6v3t | esea | prawdziwy | 23 HP, po zabójstwie sam wychodzi na AWP, koledzy 1500 u dalej |
| cmxz2z70d05t07dtczeq5r8qt | faceit | fałszywy | pistoletówka, broni się przed wbiegającymi, odegrany po 0,5 s |
| cmxz2z70q069j7dtc3lb6drhd | faceit | wątpliwy | 2v1, zaskoczony z boku, nie peekował na wroga |
| cmxz2z70605iq7dtckof7kmg9 | faceit | fałszywy | wróg przyszedł z boku cichym krokiem, brak info (obejrzany obraz) |
| cmxz2zo3903967dvn6zmke3zs | esea | wątpliwy | 1v3, nie ma kto dać flasha |
| cmxz2z70205e17dtcnvwyilei | faceit | fałszywy | biegł w rotacji, trafiony, zanim zobaczył wroga |

### crosshair: n=24, prawdziwe 4, wątpliwe 9, fałszywe 11

| findingId | mecz | werdykt | powód |
|---|---|---|---|
| cmxz305xi05aa7dx8sxx8mr04 | pro | wątpliwy | trafiany przez innego wroga, dym, obrót |
| cmxz32pr4030d7damd59o0n32 | pro | fałszywy | celował w innego wroga (9°), wygrał |
| cmxz305x6050b7dx849g54kkr | pro | prawdziwy | 2v1, wróg znany 3 s temu biegnie, celownik ucieka do 36° |
| cmxz305x705127dx8zgfcgv7s | pro | wątpliwy | wróg wbiegł z flashem, odwracał się |
| cmxz305wz04ul7dx8zozh5zwc | pro | fałszywy | wróg przebiegł 59 u obok, wygrany pojedynek |
| cmxz305ws04oq7dx8v93lxr76 | pro | fałszywy | walczył z innym wrogiem w tej chwili |
| cmxz305wj04gr7dx8z6fa22h0 | pro | fałszywy | walczył z innym wrogiem |
| cmxz336ly04h57dc75cx2uxgs | pro | wątpliwy | obaj w biegu za rogiem, wróg zginął od razu |
| cmxz32prb036z7dam1q7vxl56 | pro | fałszywy | celował w innego wroga (2°) |
| cmxz336ls04bq7dc7obe5s31y | pro | fałszywy | 0,6 s po zabójstwie, wróg 287 u wyżej |
| cmxz336lz04h87dc74xdp2g9t | pro | wątpliwy | dwóch wrogów z dwóch stron w biegu |
| cmxz336md04u57dc7kb9kblzq | pro | prawdziwy | bieg na bronionego site'a, celownik skacze 94°, 25°, 57° |
| cmxz2z70p06857dtcr4t3uhss | faceit | fałszywy | odwrócił się pomóc koledze, wygrana wymiana |
| cmxz2z70405gz7dtcvigi3geb | faceit | prawdziwy | wróg zabił kolegę 1,7 s temu, wychodzi 20° obok |
| cmxz2z70405fz7dtc0re016x0 | faceit | wątpliwy | 14 HP, idzie i patrzy 60° w bok; nie wiadomo, czego pilnował |
| cmxz2z70m064e7dtcxve16ozb | faceit | fałszywy | wróg przebiegał za plecami, wygrany |
| cmxz2z70105cx7dtc2zu9t2yg | faceit | fałszywy | pogoń za wrogiem z nożem w 5v1, wygrany |
| cmxz2z70005bt7dtcnypp8n59 | faceit | wątpliwy | bieg w chaosie 3v5, wróg widziany 0,6 s wcześniej |
| cmxz2z70j06117dtc877tvm4l | faceit | wątpliwy | tuż po rzucie smoke'a, wróg wbiegł |
| cmxz2z70205do7dtch7xz5n1t | faceit | prawdziwy | wróg już widoczny pół sekundy, celownik nadal 20° obok |
| cmxz2z70m06467dtczp3zdjkp | faceit | fałszywy | celował w innego wroga (5°), właśnie go zabijał (obejrzany obraz) |
| cmxz2zo3e03f07dvn1rjpf9ih | esea | wątpliwy | 14–18° obok, ale wygrał za 100 HP |
| cmxz2z70905nu7dtcetbstqka | faceit | fałszywy | 0,3 s po zabójstwie innego wroga |
| cmxz2z70p06937dtcqblrngwu | faceit | wątpliwy | stał, wróg wszedł cicho z boku |

### overflick: n=18, prawdziwe 2, wątpliwe 2, fałszywe 14

| findingId | mecz | werdykt | powód |
|---|---|---|---|
| cmxz32pr303047damuru59350 | pro | fałszywy | wychodził z ukrycia, wroga nie było widać |
| cmxz336mf04wo7dc78ovq3x36 | pro | fałszywy | korekta 22°→3° i zabójstwo w 0,4 s |
| cmxz305xd055q7dx8opdpz80q | pro | fałszywy | wróg z nożem obiegał go z 212 u |
| cmxz336ly04h07dc73auszoue | pro | fałszywy | zabójstwo 0,03 s później |
| cmxz336lw04fe7dc7edouyf72 | pro | fałszywy | 4°, zabójstwo 0,17 s później |
| cmxz336m804pz7dc7twtvxnm0 | pro | wątpliwy | mija cel o 5–7° i przegrywa, wróg w ruchu |
| cmxz305xi059v7dx8nexkpg87 | pro | fałszywy | 3°, trafiał, przegrany przez HP |
| cmxz32evj00w67d93yq0skbcx | valve | fałszywy | przeniesienie sprayu, 3°, trafienia |
| cmxz2z70n065u7dtcl3usgxa6 | faceit | fałszywy | obrót 150° i 4 trafienia z rzędu |
| cmxz2z70m06487dtcjj7hpp2i | faceit | wątpliwy | stale 6–8° obok; to pudła w biegu, nie overflick |
| cmxz2z70o066r7dtc7foquelg | faceit | fałszywy | 3°, trafia od pierwszej kuli |
| cmxz2z70005bv7dtcexmjncpu | faceit | prawdziwy | przelot 12°, pierwszy strzał pudło |
| cmxz2zo3d03ds7dvnjf2kbbpe | esea | fałszywy | 7 HP, trzy trafienia |
| cmxz2z70005bu7dtc0fw8gnyn | faceit | fałszywy | 3°, jeden strzał w głowę |
| cmxz2z70r06aw7dtcchloivna | faceit | fałszywy | przeniesienie sprayu, zabójstwo |
| cmxz2z70n06617dtcv3tkhsji | faceit | fałszywy | 3°, trafienie za 49 |
| cmxz32evi00tx7d93q4dt1fln | valve | fałszywy | 4°, trafienie po 0,1 s |
| cmxz2z70l063j7dtcz4zic1o0 | faceit | prawdziwy | przelot 11°, pierwsze trafienie po 0,4 s |

### reaction: n=7, prawdziwe 2, wątpliwe 1, fałszywe 4

| findingId | mecz | werdykt | powód |
|---|---|---|---|
| cmxz336m704om7dc78npygmu5 | pro | prawdziwy | celownik 1–2° od wroga i 0,9 s bez strzału, biegnie dalej |
| cmxz336lu04di7dc7uk6vp0t9 | pro | fałszywy | celownik już na wrogu (2°), 0,64 s to hamowanie z Deagle |
| cmxz2z70c05r37dtcdf9tz3i6 | faceit | fałszywy | SSG, celownik 3°, czas na zatrzymanie i strzał |
| cmxz2z70g05x17dtcwzttb7nf | faceit | fałszywy | strzelił pierwszy; wróg oślepiony |
| cmxz2zo39038z7dvnrvz5sujc | esea | wątpliwy | AWP, celownik 2°, 0,45 s; w granicach błędu pomiaru |
| cmxz2z70q06ad7dtc2xdfksbg | faceit | fałszywy | biegł z nożem, zaskoczony |
| cmxz2z70f05va7dtcchyc1p09 | faceit | prawdziwy | celownik odchodzi od wroga 0,6 s mimo ostrzału |

### reload: n=19, prawdziwe 3, wątpliwe 7, fałszywe 9

| findingId | mecz | werdykt | powód |
|---|---|---|---|
| cmxz305wh04f87dx86g4vgnoc | pro | wątpliwy | 2 kule w USP przy napierających wrogach |
| cmxz305wj04go7dx8fj8jcq9d | pro | prawdziwy | 7/20 w środku walki z 418 u |
| cmxz305x8051e7dx8erhj3wem | pro | fałszywy | trafił go granat HE, nie wróg z bronią |
| cmxz305wl04i47dx8bb3wd1z1 | pro | wątpliwy | 5/30 za własnym smokiem, śmierć 2,4 s później |
| cmxz305wh04fk7dx879fqpw17 | pro | fałszywy | 1 kula w magazynku, musiał |
| cmxz2zo32030x7dvnz5y9uuqr | esea | fałszywy | 1113 u od wroga, nic się nie stało |
| cmxz2z70o066n7dtc3z9b2vla | faceit | wątpliwy | 14/20 bez potrzeby, bez skutku |
| cmxz2z70105c27dtcjji66sfb | faceit | fałszywy | po zabiciu ostatniego znanego wroga |
| cmxz32evk00x57d93fq2z6zz3 | valve | fałszywy | pusty magazynek, trafienie HE |
| cmxz2z70m064o7dtce6won3sr | faceit | fałszywy | wróg uciekał za dym, 1462 u |
| cmxz2zo3102zq7dvn1qcom2q8 | esea | wątpliwy | 3/7, bez skutku |
| cmxz2zo3c03dj7dvn1dpss5jh | esea | wątpliwy | 7/30, brak info o wrogu, 4v2 |
| cmxz2z70c05qy7dtc5ekix3t0 | faceit | fałszywy | po ostatnim zabójstwie rundy |
| cmxz32evj00vp7d93sqzgxp18 | valve | wątpliwy | 4/20, śmierć 2,2 s później od AWP |
| cmxz2z70005az7dtcv8m2ck7t | faceit | prawdziwy | 15/30 w trakcie wymiany z 283 u |
| cmxz2zo3e03fg7dvnztdvea87 | esea | wątpliwy | 9/20, wróg 1200 u, bez skutku |
| cmxz2zo32030g7dvna5a2s9k8 | esea | prawdziwy | 7/20 z widocznym, trafionym wrogiem przed sobą |
| cmxz2zo3f03h07dvnjj0tx7ls | esea | fałszywy | 1v1, przeciwnik zabity 5,4 s wcześniej |
| cmxz2z70h05xi7dtciwjtg2qt | faceit | fałszywy | 1 kula, musiał |

### dry_peek, druga losowa próbka: n=20, prawdziwe 4, wątpliwe 4, fałszywe 12

| findingId | mecz | werdykt | powód |
|---|---|---|---|
| cmxz336lu04de7dc7wweey9lq | pro | fałszywy | próba odegrania kolegi, właśnie zabitego |
| cmxz336lq049k7dc7pg1znixf | pro | wątpliwy | Glock kontra USP z 2111 u, długa wymiana |
| cmxz336mh04yf7dc76gxkkqsg | pro | fałszywy | 1v1 retake, obaj w biegu |
| cmxz305x705137dx8c2ctuk2m | pro | fałszywy | stał, wróg wbiegł z flashem |
| cmxz336lw04f67dc7t85eff0a | pro | fałszywy | po dwóch zabójstwach, odegrany |
| cmxz305xg058l7dx85ruiubse | pro | wątpliwy | 3v5, trzymał daleki kąt, wróg znany 2 s temu |
| cmxz336lu04dc7dc7eu9hhjlb | pro | prawdziwy | Deagle wybiega na stojącą M4, bez flasha |
| cmxz305ww04ri7dx8v2myp5sf | pro | fałszywy | wróg wbiegł, kolega odegrał |
| cmxz336md04u67dc7wbo7x8y5 | pro | prawdziwy | biegiem na broniony site, kolega 1200 u dalej |
| cmxz336mh04y47dc7l25elvp5 | pro | fałszywy | odgrywał kolegę zabitego 0,75 s wcześniej |
| cmxz2z70j06127dtca5tls603 | faceit | fałszywy | wróg wbiegł na niego |
| cmxz2z70i05yv7dtce1trl15t | faceit | prawdziwy | 5v1, sam wchodzi w róg do stojącego MAC-10 |
| cmxz2z70p068x7dtce7ryp9ns | faceit | fałszywy | spotkanie, obaj cichym krokiem, trafił pierwszy |
| cmxz2z70n065t7dtcuge95rth | faceit | wątpliwy | 4v1, sam goni znanego wroga, obaj biegli |
| cmxz2z70m06477dtcsli44hls | faceit | fałszywy | trzymał, w walce z innym wrogiem |
| cmxz2z70405g07dtc9p32jz6h | faceit | prawdziwy | 14 HP, idzie na stojącą M4, koledzy 1400 u dalej |
| cmxz2z70p06947dtchdm6cooh | faceit | fałszywy | stał, wróg podszedł z boku |
| cmxz2z70g05x27dtcbz9u79yw | faceit | fałszywy | strzelił pierwszy, wróg oślepiony, odegrany |
| cmxz2zo3j03le7dvn12309vxd | esea | fałszywy | obaj w biegu, kolega odegrał po 0,9 s |
| cmxz2z70005bf7dtcnzk77g3f | faceit | wątpliwy | stał, potem ruszył; wróg też szedł |

### dry_peek, momenty zostawione przez B (nieoglądane wcześniej): n=12, prawdziwe 6, wątpliwe 6, fałszywe 0

| findingId | mecz | werdykt | powód |
|---|---|---|---|
| cmxz32pr002x47damq1ghycki | pro | prawdziwy | wybiega na znanego AWP z 299 u |
| cmxz336mm052t7dc7xnfj5yzw | pro | prawdziwy | 4v2, solo swing po zabójstwie |
| cmxz336m304lg7dc7n1x4svkd | pro | prawdziwy | 3v2, swing na wroga z ustawionym celownikiem |
| cmxz336m804q47dc7s0v9f0n2 | pro | prawdziwy | 4v3, swing na trzymany kąt, 0 strzałów |
| cmxz305xj05b07dx8f0c5fxks | pro | wątpliwy | 2v4, idzie z kolegą obok |
| cmxz336lw04ew7dc71fe25dot | pro | wątpliwy | 4v3, wspólny peek z kolegą |
| cmxz2zo3h03jv7dvnrsfdls65 | esea | prawdziwy | 5v5, wbiega na dwóch trzymających |
| cmxz2z70r06at7dtc77x0cuu7 | faceit | wątpliwy | w środku wejścia na dym |
| cmxz2z70005b37dtcjlw2p98b | faceit | wątpliwy | pistoletówka, długa wymiana |
| cmxz2z70p06997dtc0q1o4l4h | faceit | prawdziwy | 3v3, biegiem na stojącą M4 |
| cmxz2z70q069e7dtc7cqtasen | faceit | wątpliwy | AWP na AWP, zatrzymał się do strzału |
| cmxz2z70b05qf7dtc01v43756 | faceit | wątpliwy | AWP szuka picka w 2v5 |

### crosshair, momenty zostawione przez B (nieoglądane wcześniej): n=10
Prawdziwe: cmxz336m404mg7dc7oh7716kt, cmxz305xf057y7dx8wa0u6t11, cmxz336ma04s47dc77p4q0im8, cmxz2z70h05x97dtcq9lqeogo, cmxz2zo3a03b67dvn43xm1eex.
Wątpliwe: cmxz336ly04h67dc753whq8g4, cmxz305xd055v7dx8hak09ij1, cmxz2z70705kn7dtcaivbhbkk, cmxz2z70i05yu7dtc3qw7rlf9.
Fałszywe: cmxz32evf00qx7d93pqjxyznk (biegł z nożem na wroga).
