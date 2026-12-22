# Audyt: strzelanie

Liczby w nawiasach = na gracza na mecz (24 rundy). „Rozrzut” = dystans do celu × (niecelność + spread) z `fire_bullets`, w jednostkach mapy; „6 vs 7” = niecelność strzału vs strzał z miejsca (‰).

## Symulacja

### moving_shot

| wariant | pro | publiczne | publiczne bez Premier | prawdziwe | wątpliwe | fałszywe |
|---|---|---|---|---|---|---|
| DZIS | 180 (6.55) | 173 (6.50) | 133 (6.27) | 7/7 | 6/6 | 11/11 |
| A | 220 (8.00) | 206 (7.74) | 165 (7.78) | 7/7 | 6/6 | 11/11 |
| B | 97 (3.53) | 77 (2.89) | 72 (3.39) | 6/7 | 3/6 | 0/11 |
| C | 71 (2.58) | 62 (2.33) | 58 (2.73) | 6/7 | 2/6 | 0/11 |

### late_strafe

| wariant | pro | publiczne | publiczne bez Premier | prawdziwe | wątpliwe | fałszywe |
|---|---|---|---|---|---|---|
| DZIS | 126 (4.58) | 91 (3.42) | 90 (4.24) | 2/2 | 7/7 | 15/15 |
| A | 83 (3.02) | 59 (2.22) | 59 (2.78) | 2/2 | 7/7 | 15/15 |
| B | 14 (0.51) | 21 (0.79) | 21 (0.99) | 2/2 | 4/7 | 0/15 |
| C | 6 (0.22) | 15 (0.56) | 15 (0.71) | 0/2 | 3/7 | 0/15 |

### air_shot

| wariant | pro | publiczne | publiczne bez Premier | prawdziwe | wątpliwe | fałszywe |
|---|---|---|---|---|---|---|
| DZIS | 146 (5.31) | 160 (6.01) | 115 (5.42) | 1/1 | 3/3 | 20/20 |
| A | 18 (0.65) | 25 (0.94) | 12 (0.57) | 1/1 | 3/3 | 16/20 |
| B | 0 (0.00) | 4 (0.15) | 4 (0.19) | 1/1 | 1/3 | 2/20 |
| C | 1 (0.04) | 3 (0.11) | 3 (0.14) | 0/1 | 2/3 | 0/20 |

### spray

| wariant | pro | publiczne | publiczne bez Premier | prawdziwe | wątpliwe | fałszywe |
|---|---|---|---|---|---|---|
| DZIS | 28 (1.02) | 24 (0.90) | 22 (1.04) | 6/6 | 1/1 | 17/17 |
| A | 12 (0.44) | 7 (0.26) | 7 (0.33) | 5/6 | 1/1 | 0/17 |
| B | 12 (0.44) | 7 (0.26) | 7 (0.33) | 5/6 | 1/1 | 0/17 |
| C | 12 (0.44) | 7 (0.26) | 7 (0.33) | 5/6 | 1/1 | 0/17 |

### RAZEM

| wariant | pro | publiczne | publiczne bez Premier | prawdziwe | wątpliwe | fałszywe |
|---|---|---|---|---|---|---|
| DZIS | 480 (17.45) | 448 (16.83) | 360 (16.97) | 16/16 | 17/17 | 63/63 |
| A | 333 (12.11) | 297 (11.15) | 243 (11.46) | 15/16 | 17/17 | 42/63 |
| B | 123 (4.47) | 109 (4.09) | 104 (4.90) | 14/16 | 9/17 | 2/63 |
| C | 90 (3.27) | 87 (3.27) | 83 (3.91) | 11/16 | 8/17 | 0/63 |

Wiersz DZIS to kontrola: symulacja odtwarza dokładnie obecne liczby z bazy. Przeżywalność: w tej samej serii strzałów zostaje jakiekolwiek zgłoszenie (spray osobno).
Próg rozrzutu w B: 12 u daje 4,76 pro / 4,36 publiczne i 3/63 fałszywych; 24 u daje 4,18 / 3,68 i 2/63; prawdziwych w obu 14/16.

Prawdziwe, które B gubi: [10] (wymiana tylko z obrażeniami od granatu, AWP trafia 6 ticków po strzale, okno ma 4) i [72] (wroga dobił w trakcie serii ktoś inny, więc mój werdykt mógł być za surowy).
Fałszywe, które B zostawia: [56] i [67], w obu inna kula tej serii naprawdę poszła w powietrzu.

## Sprawdzone i w porządku

- Noże, granaty i Zeus nie wchodzą do tych typów (`normalizeWeapon` zwraca null).
- Prędkość samego strzału (ShotEvent) jest poprawna; zawyżone są tylko klatki.
- moving_shot i late_strafe wymagają trafienia albo otrzymania obrażeń, więc spam na starcie rundy ich nie tworzy. air_shot tego nie wymaga: 85 z 306 nie ma żadnych obrażeń w promieniu 2 s.

## Pozostałe liczby

- air_shot: gra mówi „na ziemi” przy 86 ze 146 u pro. U publicznych przy 81 ze 165 strzałów z |velZ| > 30 (z SSG, które detektor potem pomija).
- late_strafe: niecelność jak z miejsca (< 1,3×) przy 70 ze 126 u pro i 30 z 91 u publicznych; 50 z 217 graczy w ogóle nie biegło w ostatniej sekundzie.
- moving_shot: niecelność jak z miejsca przy 20 ze 180 u pro i 7 ze 173 u publicznych.
- spray: wróg martwy przed 4. kulą w 14 z 28 u pro i 17 z 24 u publicznych.

## Próbka

| # | findingId | typ | grupa | werdykt | powód |
|---|---|---|---|---|---|
| 0 | cmxz305x604zs7dx8eowu1bsw | moving_shot | pro | fałszywy | Glock z 370 u, rozrzut 6 u: ruch nie zepsuł strzału |
| 1 | cmxz305xf05787dx8aqc0m5an | moving_shot | pro | prawdziwy | AK przy 202 u/s z 486 u, rozrzut 85 u, pudło i śmierć |
| 2 | cmxz336mj04zu7dc7zkkiwwim | moving_shot | pro | fałszywy | niecelność jak z miejsca (6 vs 7), przeciwnik zabity |
| 3 | cmxz32pr403117damf3jy3mpf | moving_shot | pro | fałszywy | Glock w biegu, pierwsze 3 kule trafiły, zabójstwo |
| 4 | cmxz305wr04ns7dx8fylqhvxv | moving_shot | pro | wątpliwy | MP7 w biegu z 781 u, druga kula trafiła, śmierć po 0,1 s |
| 5 | cmxz305xf057j7dx8kq2ep8sr | moving_shot | pro | wątpliwy | strzał w ucieczce z molotova, cel nie był widziany |
| 6 | cmxz305wr04nz7dx8p35uus5u | moving_shot | pro | prawdziwy | M4 przy 224 u/s, rozrzut 98 u, 1. kula pudło (potem zabójstwo) |
| 7 | cmxz336lv04e37dc7nwvyk152 | moving_shot | pro | fałszywy | niecelność jak z miejsca (9 vs 10), 3 trafienia od razu |
| 8 | cmxz305wk04hh7dx82ue88vlw | moving_shot | pro | prawdziwy | AK przy 202 u/s, rozrzut 67 u, 1. kula pudło (potem zabójstwo) |
| 9 | cmxz32pra035x7damvjy7lwfg | moving_shot | pro | wątpliwy | MP9 w biegu z 1044 u, cel niewidziany, jedno trafienie |
| 10 | cmxz336mm052j7dc7wg6a30vs | moving_shot | pro | prawdziwy | Galil 132 u/s z 1240 u, rozrzut 102 u, pudło, śmierć od AWP |
| 11 | cmxz305x605047dx825lpeiy1 | moving_shot | pro | fałszywy | Glock ze 162 u, headshot |
| 12 | cmxz2z70m064g7dtc9tmjz08h | moving_shot | publiczne | fałszywy | M4 z 265 u, pierwsze 2 kule trafiły |
| 13 | cmxz2z70q06am7dtclr1i84jf | moving_shot | publiczne | wątpliwy | AK z 211 u, 1. kula trafiła mimo rozrzutu 26 u, przegrany |
| 14 | cmxz2z70j06077dtcrtqpzncy | moving_shot | publiczne | fałszywy | Tec-9 celny w biegu (12 vs 5), rozrzut 7 u |
| 15 | cmxz32evi00uv7d937b4mwu22 | moving_shot | publiczne | fałszywy | Premier: AWP w skoku, wróg poza ekranem (81°), trafienie; mecz nienormalny |
| 16 | cmxz2z70m06447dtcl1pukpsp | moving_shot | publiczne | prawdziwy | AK przy 200 u/s z 381 u, 3 pudła, śmierć |
| 17 | cmxz2zo3d03es7dvnn98avjim | moving_shot | publiczne | wątpliwy | Glock z 846 u, rozrzut 13 u, cel niewidziany |
| 18 | cmxz2z70j060p7dtcgxejmjwr | moving_shot | publiczne | prawdziwy | AK przy 166 u/s z 733 u, 4 pudła na start |
| 19 | cmxz2z70605ja7dtcb9w8zvt7 | moving_shot | publiczne | prawdziwy | AK 114 u/s z 1722 u, za wczesny strzał, rozrzut 77 u |
| 20 | cmxz2z70m064a7dtcwrsmfv27 | moving_shot | publiczne | wątpliwy | Glock przy zeskoku, 1. pudło, potem 4 trafienia i zabójstwo |
| 21 | cmxz32evh00sn7d93bewebydu | moving_shot | publiczne | fałszywy | Premier: SSG w skoku, błąd celowania 122°, trafienie; mecz nienormalny |
| 22 | cmxz32evi00uy7d93xw340bvt | moving_shot | publiczne | fałszywy | Premier: AWP w skoku, błąd 76°, trafienie; mecz nienormalny |
| 23 | cmxz32evl00xp7d93zkvkypb0 | moving_shot | publiczne | fałszywy | Premier: AWP w skoku, błąd 90°, trafienie; mecz nienormalny |
| 24 | cmxz32pqm02ky7damr48jeo96 | late_strafe | pro | fałszywy | Glock przyspieszał z 32 u/s, nie hamował; rozrzut 14 u |
| 25 | cmxz305wv04qt7dx8svuhat0u | late_strafe | pro | fałszywy | niecelność jak z miejsca (5 vs 7), 1. kula trafiła |
| 26 | cmxz32pqn02li7damds54xyrk | late_strafe | pro | fałszywy | niecelność jak z miejsca (5 vs 7), headshot |
| 27 | cmxz32pr6032q7damiix5x8di | late_strafe | pro | fałszywy | niecelność jak z miejsca (6 vs 7), 1. kula trafiła |
| 28 | cmxz305wv04rg7dx8an55j21y | late_strafe | pro | fałszywy | niecelność jak z miejsca (6 vs 7), zabójstwo 1. kulą |
| 29 | cmxz305xg058o7dx8vr33gj80 | late_strafe | pro | fałszywy | niecelność jak z miejsca (8 vs 7), zabójstwo 1. kulą |
| 30 | cmxz32pr9035p7dam08eabca3 | late_strafe | pro | fałszywy | FAMAS z 158 u, przyspieszał, 1. kula trafiła |
| 31 | cmxz336lt04c57dc76n22cuiy | late_strafe | pro | wątpliwy | M4A1-S ruszał z miejsca, nie hamował: błąd jest, rada zła |
| 32 | cmxz305xi05a47dx8shjwf8s2 | late_strafe | pro | fałszywy | niecelność jak z miejsca (6 vs 7), zabójstwo |
| 33 | cmxz305wi04ge7dx8o90wja11 | late_strafe | pro | fałszywy | niecelność prawie z miejsca (9 vs 7), wróg z 332 u |
| 34 | cmxz32pr002xt7damlc76mifg | late_strafe | pro | prawdziwy | AK 92 u/s po hamowaniu z 205, rozrzut 92 u, pudło |
| 35 | cmxz305ww04s57dx8t24om2se | late_strafe | pro | wątpliwy | M4A1-S w stałym chodzie ok. 105 u/s: błąd jest, rada zła |
| 36 | cmxz2z70l062p7dtcpljq3a7e | late_strafe | publiczne | wątpliwy | AK w stałym chodzie, rozrzut 135 u, śmierć; rada o hamowaniu zła |
| 37 | cmxz2z70r06b67dtcnc36ciua | late_strafe | publiczne | fałszywy | niecelność jak z miejsca (6 vs 7), zabójstwo |
| 38 | cmxz2zo3803827dvndzhuubv1 | late_strafe | publiczne | fałszywy | niecelność prawie z miejsca (9 vs 7), 1. kula trafiła |
| 39 | cmxz2z70g05wq7dtcpian2ovb | late_strafe | publiczne | fałszywy | AK przyspieszał, 4 trafienia z rzędu, zabójstwo |
| 40 | cmxz2z70l063c7dtckbdhhn3v | late_strafe | publiczne | wątpliwy | hamował, rozrzut 75 u, ale headshot 1. kulą |
| 41 | cmxz2z70k06227dtcj1xw55wk | late_strafe | publiczne | fałszywy | Five-SeveN z 207 u, rozrzut 5 u, zabójstwo |
| 42 | cmxz2z70n065m7dtcehk8wgy4 | late_strafe | publiczne | fałszywy | stały chód, 1. kula trafiła, zabójstwo |
| 43 | cmxz2z70705k37dtcuvin0lko | late_strafe | publiczne | prawdziwy | AK 100 u/s w hamowaniu z 1670 u, 1. kula pudło |
| 44 | cmxz2z70g05w67dtcwuf7lpk8 | late_strafe | publiczne | wątpliwy | hamował, rozrzut 166 u, ale headshot 1. kulą |
| 45 | cmxz2z70n066h7dtc19o07sfn | late_strafe | publiczne | wątpliwy | hamował, rozrzut 48 u, 1. kula trafiła |
| 46 | cmxz2z70j060u7dtceivcgztx | late_strafe | publiczne | wątpliwy | stały chód ok. 107 u/s, 1. pudło, potem zabójstwo; rada zła |
| 47 | cmxz2z70105d27dtc543l6rki | late_strafe | publiczne | fałszywy | niecelność jak z miejsca (9 vs 9), zabójstwo |
| 48 | cmxz32pqx02ut7damunkbwhsc | air_shot | pro | fałszywy | na ziemi, niecelność jak z miejsca, zabójstwo |
| 49 | cmxz305wp04lm7dx8tgow5y8n | air_shot | pro | wątpliwy | seria MP9 w zeskoku, zero trafień, bez kontaktu |
| 50 | cmxz32prc037r7damp6coj6pa | air_shot | pro | prawdziwy | seria MP9 w skoku, 9 pudeł, śmierć |
| 51 | cmxz305xe056o7dx8b246la1o | air_shot | pro | fałszywy | 13. kula serii MAC-10, która zabiła wroga; powtórka [57] |
| 52 | cmxz305xi059s7dx8a9tutbai | air_shot | pro | fałszywy | M4 w zeskoku, 1. kula trafiła, zabójstwo |
| 53 | cmxz32pr4030h7dama5414vsf | air_shot | pro | wątpliwy | Glock w skoku z 279 u, 1. kula trafiła, śmierć po 1 s |
| 54 | cmxz305wl04i87dx8ua6mcyw9 | air_shot | pro | fałszywy | gra: na ziemi (lądowanie), zabójstwo |
| 55 | cmxz305xf057i7dx87e3ku5hm | air_shot | pro | fałszywy | gra: na ziemi, zmiana wysokości na nierówności |
| 56 | cmxz32prc037q7damg0to4qj7 | air_shot | pro | fałszywy | ta sama seria co [50], druga kula: powtórka |
| 57 | cmxz305xe056m7dx849whqonr | air_shot | pro | fałszywy | MAC-10 ze 123 u, rozrzut 11 u, zabójstwo |
| 58 | cmxz32pr9035a7damsp2hobfh | air_shot | pro | fałszywy | 8. kula w powietrzu do nikogo (najbliższy 2495 u) |
| 59 | cmxz305x504z37dx8au37dz17 | air_shot | pro | fałszywy | na ziemi, niecelność jak z miejsca, headshot |
| 60 | cmxz32evl00ya7d93ftamkit9 | air_shot | publiczne | fałszywy | Premier: AWP w skoku przez ścianę, trafienie; mecz nienormalny |
| 61 | cmxz2z70k061y7dtcrcgvzj45 | air_shot | publiczne | fałszywy | na ziemi, 8. kula serii MP9 |
| 62 | cmxz2zo3g03if7dvn9ku1lvnd | air_shot | publiczne | fałszywy | na ziemi, 3. kula serii AK |
| 63 | cmxz2z70605jr7dtc3xe3t2w5 | air_shot | publiczne | fałszywy | strzał bez kontaktu (najbliższy 3705 u) |
| 64 | cmxz2z70405h87dtc71rvg9cu | air_shot | publiczne | wątpliwy | MP9 w skoku ze 176 u, 5 pudeł, potem zabójstwo |
| 65 | cmxz2z70905mx7dtcsgnec8ws | air_shot | publiczne | fałszywy | kula po zabójstwie, następny wróg 3484 u dalej |
| 66 | cmxz2z70b05qk7dtc6qvn6mh2 | air_shot | publiczne | fałszywy | strzał bez kontaktu, wróg 68° od celownika |
| 67 | cmxz2zo37036i7dvnaip21etv | air_shot | publiczne | fałszywy | na ziemi, 14. kula serii, zabójstwo |
| 68 | cmxz32evg00se7d9376afbcel | air_shot | publiczne | fałszywy | Premier: AWP w skoku, trafienie; mecz nienormalny |
| 69 | cmxz2zo3b03c77dvnb3xnb4uo | air_shot | publiczne | fałszywy | bieg po pochyłości, nie skok; to strzał w ruchu |
| 70 | cmxz2zo3g03ik7dvn6wxgl67n | air_shot | publiczne | fałszywy | na ziemi, 1. kula Glocka trafiła, zabójstwo |
| 71 | cmxz32evh00te7d93s9wi6qox | air_shot | publiczne | fałszywy | Premier: AWP w skoku przez ścianę, błąd 98°; mecz nienormalny |
| 72 | cmxz32pqz02wj7dam1umbf3vw | spray | pro | prawdziwy | 11 kul z 1251 u, jedno trafienie |
| 73 | cmxz336mi04yo7dc78a1f38un | spray | pro | prawdziwy | 12 kul z 877 u, jedno trafienie |
| 74 | cmxz336m504mp7dc7ewxsx5qj | spray | pro | fałszywy | wróg zginął od 3. kuli |
| 75 | cmxz305wl04iv7dx8plpiyn2l | spray | pro | prawdziwy | 15 kul MP9 w biegu z 514 u, jedno trafienie, śmierć |
| 76 | cmxz336lt04bx7dc7sh9zyhq1 | spray | pro | fałszywy | wróg zginął od 3. kuli |
| 77 | cmxz32pqy02vl7damv0w807mx | spray | pro | fałszywy | wróg zginął od 1. kuli |
| 78 | cmxz336lu04cp7dc7tjewoxwr | spray | pro | fałszywy | wróg zginął od 3. kuli |
| 79 | cmxz305xa05387dx81aopdjwb | spray | pro | fałszywy | wróg zginął od 3. kuli |
| 80 | cmxz336mi04z47dc7vp7beozv | spray | pro | fałszywy | wróg zginął od 3. kuli |
| 81 | cmxz305xf057a7dx8w07xvetk | spray | pro | fałszywy | wróg zginął od 3. kuli |
| 82 | cmxz336mi04yv7dc7klvhg0l0 | spray | pro | fałszywy | wróg zginął od 1. kuli |
| 83 | cmxz305wn04k67dx8600cp3yb | spray | pro | wątpliwy | 3 trafienia, potem 5 pudeł; wróg mógł się schować |
| 84 | cmxz2z70p068a7dtcw6wcusa3 | spray | publiczne | fałszywy | wróg zginął od 3. kuli |
| 85 | cmxz32evk00wo7d93mr1zxxab | spray | publiczne | fałszywy | wróg zginął od 3. kuli |
| 86 | cmxz2z70p06817dtc629ibttv | spray | publiczne | fałszywy | wróg zginął od 3. kuli |
| 87 | cmxz2zo3903937dvnt6qbjo5i | spray | publiczne | fałszywy | wróg zginął od 3. kuli |
| 88 | cmxz2z70o06717dtch06qsgyl | spray | publiczne | fałszywy | wróg zginął od 2. kuli |
| 89 | cmxz2z70905ms7dtcs0oki2or | spray | publiczne | fałszywy | wróg zginął od 3. kuli |
| 90 | cmxz2z70n065k7dtcpylxw8vw | spray | publiczne | prawdziwy | 8 kul z 650 u, 2 trafienia, śmierć |
| 91 | cmxz2z70h05xa7dtc9qtjohij | spray | publiczne | fałszywy | wróg zginął od 2. kuli |
| 92 | cmxz2z70305fq7dtc0fx78uhc | spray | publiczne | prawdziwy | 11 kul z 1413 u, jedno trafienie |
| 93 | cmxz2z70q06a77dtcl6f785dx | spray | publiczne | prawdziwy | 11 kul z 603 u, 2 obrażenia, śmierć |
| 94 | cmxz2z70l062q7dtcx03h49on | spray | publiczne | fałszywy | wróg zginął w serii po trafieniach 1. i 3. kuli |
| 95 | cmxz2z70205ej7dtc88fau35s | spray | publiczne | fałszywy | wróg zginął od 3. kuli |

## Skrypty

`skrypty/strzelanie-prawda.ts` (czyta dema, uruchom pierwszy), `-rozklad`, `-prawda2`, `-liczby`, `-proba`, `-warianty`, `-4x`, `-predkosc`, `-raport.py`. Uruchamiać z katalogu repo z `NODE_PATH=node_modules`.

## Uwaga kierownika
Po dołączeniu trafień M4A1-S i USP-S (`strzelanie-warianty-m4.ts`), na gracza na mecz publiczne / pro: A 11,79 / 12,87, B 4,36 / 4,62, C 3,57 / 3,38. Próba bez zmian: prawdziwe 15, 14, 11 z 16; fałszywe 42, 2, 0 z 63.
