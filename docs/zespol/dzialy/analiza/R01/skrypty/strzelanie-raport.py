import json,re
S=json.load(open('/tmp/str/proba.json')); W=json.load(open('/home/user/audit/skrypty/strzelanie-wynik.json')); V=W['V']; N={'p':'prawdziwy','w':'wątpliwy','f':'fałszywy'}
R="""Glock z 370 u, rozrzut 6 u: ruch nie zepsuł strzału
AK przy 202 u/s z 486 u, rozrzut 85 u, pudło i śmierć
niecelność jak z miejsca (6 vs 7), przeciwnik zabity
Glock w biegu, pierwsze 3 kule trafiły, zabójstwo
MP7 w biegu z 781 u, druga kula trafiła, śmierć po 0,1 s
strzał w ucieczce z molotova, cel nie był widziany
M4 przy 224 u/s, rozrzut 98 u, 1. kula pudło (potem zabójstwo)
niecelność jak z miejsca (9 vs 10), 3 trafienia od razu
AK przy 202 u/s, rozrzut 67 u, 1. kula pudło (potem zabójstwo)
MP9 w biegu z 1044 u, cel niewidziany, jedno trafienie
Galil 132 u/s z 1240 u, rozrzut 102 u, pudło, śmierć od AWP
Glock ze 162 u, headshot
M4 z 265 u, pierwsze 2 kule trafiły
AK z 211 u, 1. kula trafiła mimo rozrzutu 26 u, przegrany
Tec-9 celny w biegu (12 vs 5), rozrzut 7 u
Premier: AWP w skoku, wróg poza ekranem (81°), trafienie; mecz nienormalny
AK przy 200 u/s z 381 u, 3 pudła, śmierć
Glock z 846 u, rozrzut 13 u, cel niewidziany
AK przy 166 u/s z 733 u, 4 pudła na start
AK 114 u/s z 1722 u, za wczesny strzał, rozrzut 77 u
Glock przy zeskoku, 1. pudło, potem 4 trafienia i zabójstwo
Premier: SSG w skoku, błąd celowania 122°, trafienie; mecz nienormalny
Premier: AWP w skoku, błąd 76°, trafienie; mecz nienormalny
Premier: AWP w skoku, błąd 90°, trafienie; mecz nienormalny
Glock przyspieszał z 32 u/s, nie hamował; rozrzut 14 u
niecelność jak z miejsca (5 vs 7), 1. kula trafiła
niecelność jak z miejsca (5 vs 7), headshot
niecelność jak z miejsca (6 vs 7), 1. kula trafiła
niecelność jak z miejsca (6 vs 7), zabójstwo 1. kulą
niecelność jak z miejsca (8 vs 7), zabójstwo 1. kulą
FAMAS z 158 u, przyspieszał, 1. kula trafiła
M4A1-S ruszał z miejsca, nie hamował: błąd jest, rada zła
niecelność jak z miejsca (6 vs 7), zabójstwo
niecelność prawie z miejsca (9 vs 7), wróg z 332 u
AK 92 u/s po hamowaniu z 205, rozrzut 92 u, pudło
M4A1-S w stałym chodzie ok. 105 u/s: błąd jest, rada zła
AK w stałym chodzie, rozrzut 135 u, śmierć; rada o hamowaniu zła
niecelność jak z miejsca (6 vs 7), zabójstwo
niecelność prawie z miejsca (9 vs 7), 1. kula trafiła
AK przyspieszał, 4 trafienia z rzędu, zabójstwo
hamował, rozrzut 75 u, ale headshot 1. kulą
Five-SeveN z 207 u, rozrzut 5 u, zabójstwo
stały chód, 1. kula trafiła, zabójstwo
AK 100 u/s w hamowaniu z 1670 u, 1. kula pudło
hamował, rozrzut 166 u, ale headshot 1. kulą
hamował, rozrzut 48 u, 1. kula trafiła
stały chód ok. 107 u/s, 1. pudło, potem zabójstwo; rada zła
niecelność jak z miejsca (9 vs 9), zabójstwo
na ziemi, niecelność jak z miejsca, zabójstwo
seria MP9 w zeskoku, zero trafień, bez kontaktu
seria MP9 w skoku, 9 pudeł, śmierć
13. kula serii MAC-10, która zabiła wroga; powtórka [57]
M4 w zeskoku, 1. kula trafiła, zabójstwo
Glock w skoku z 279 u, 1. kula trafiła, śmierć po 1 s
gra: na ziemi (lądowanie), zabójstwo
gra: na ziemi, zmiana wysokości na nierówności
ta sama seria co [50], druga kula: powtórka
MAC-10 ze 123 u, rozrzut 11 u, zabójstwo
8. kula w powietrzu do nikogo (najbliższy 2495 u)
na ziemi, niecelność jak z miejsca, headshot
Premier: AWP w skoku przez ścianę, trafienie; mecz nienormalny
na ziemi, 8. kula serii MP9
na ziemi, 3. kula serii AK
strzał bez kontaktu (najbliższy 3705 u)
MP9 w skoku ze 176 u, 5 pudeł, potem zabójstwo
kula po zabójstwie, następny wróg 3484 u dalej
strzał bez kontaktu, wróg 68° od celownika
na ziemi, 14. kula serii, zabójstwo
Premier: AWP w skoku, trafienie; mecz nienormalny
bieg po pochyłości, nie skok; to strzał w ruchu
na ziemi, 1. kula Glocka trafiła, zabójstwo
Premier: AWP w skoku przez ścianę, błąd 98°; mecz nienormalny
11 kul z 1251 u, jedno trafienie
12 kul z 877 u, jedno trafienie
wróg zginął od 3. kuli
15 kul MP9 w biegu z 514 u, jedno trafienie, śmierć
wróg zginął od 3. kuli
wróg zginął od 1. kuli
wróg zginął od 3. kuli
wróg zginął od 3. kuli
wróg zginął od 3. kuli
wróg zginął od 3. kuli
wróg zginął od 1. kuli
3 trafienia, potem 5 pudeł; wróg mógł się schować
wróg zginął od 3. kuli
wróg zginął od 3. kuli
wróg zginął od 3. kuli
wróg zginął od 3. kuli
wróg zginął od 2. kuli
wróg zginął od 3. kuli
8 kul z 650 u, 2 trafienia, śmierć
wróg zginął od 2. kuli
11 kul z 1413 u, jedno trafienie
11 kul z 603 u, 2 obrażenia, śmierć
wróg zginął w serii po trafieniach 1. i 3. kuli
wróg zginął od 3. kuli""".split('\n')
assert len(R)==96
typ={'moving_shot':('Strzał w ruchu',6.5,6.55),'late_strafe':('Strzał w trakcie hamowania',3.42,4.58),'air_shot':('Strzał w powietrzu',6.01,5.31),'spray':('Spray w próżnię',.9,1.02)}
def c(t,v): return sum(1 for s in S if s['type']==t and V[str(s['i'])]==v)
T=[dict(typ=t,nazwa=n,pub=a,pro=b,n_proba=24,prawdziwe=c(t,'p'),watpliwe=c(t,'w'),falszywe=c(t,'f')) for t,(n,a,b) in typ.items()]
def g(k,p): return float(re.search(r'\((.*)\)',W['res'][k]['row'][p]).group(1))
def z(k): o=W['res'][k]['sv']['RAZEM']['p']; return f'{o[0]}/{o[1]}'
j=dict(id='analiza.strzelanie',tytul='Strzelanie: ruch, hamowanie, skok, spray',teza='Z 96 sprawdzonych błędów 16 jest prawdziwych, 63 fałszywe; prędkość w klatkach zawyżona 4×.',typy=T,
przyczyny=[dict(tekst='Prędkość w klatkach 4× za duża: każdy ruch wygląda na bieg, każdy strzał na hamowanie',gdzie='src/lib/parsers/replay-data.ts:123, 130'),
dict(tekst='„W powietrzu” = |velZ| > 30, a tyle dają schody; do tego każda kula to osobny błąd',gdzie='src/lib/analysis/aim.ts:823, movement.ts:207'),
dict(tekst='Spray liczy kule lecące po śmierci wroga; próg ruchu nie patrzy na broń i dystans',gdzie='src/lib/analysis/aim.ts:794, movement.ts:213')],
warianty=[dict(k='A',nazwa='Same poprawki błędów',opis='Prędkość ÷4, skok z flagi gry, 1 błąd na serię, spray tylko do śmierci wroga.',pub=g('A','RAZEM.pub'),pro=g('A','RAZEM.pro'),zostaje_prawdziwych=z('A')),
dict(k='B',nazwa='Niecelność z gry',opis='A + 1. kula pudło i rozrzut z gry na dystansie celu > 16 u. Parser zapisuje niecelność.',pub=g('B','RAZEM.pub'),pro=g('B','RAZEM.pro'),zostaje_prawdziwych=z('B')),
dict(k='C',nazwa='Progi bez zmiany parsera',opis='A + 1. kula pudło, próg prędkości i dystansu na klasę broni, skok z klatek. Działa na starych meczach.',pub=g('C','RAZEM.pub'),pro=g('C','RAZEM.pro'),zostaje_prawdziwych=z('C'))],
rekomendacja='B',dlaczego='Zostaje 14/16 prawdziwych i 2/63 fałszywych. Stare mecze bez dema: C (11/16 i 0/63).',
przyklady=[dict(findingId='cmxz305xf057a7dx8w07xvetk',werdykt='falszywy',podpis='„Spray w próżnię”: wróg padł od 3. kuli',czemu='Kule 4–7 poleciały po zabójstwie. Tak jest w 31 z 52 zgłoszonych sprayów.'),
dict(findingId='cmxz2z70j060p7dtcgxejmjwr',werdykt='prawdziwy',podpis='AK w biegu, 166 u/s przy progu 73, wróg 733 u dalej',czemu='Rozrzut z gry to 119 u na tym dystansie; pierwsze 4 kule spudłowały.')],
bledy=[dict(opis='Prędkość w RoundTicks zawyżona 4×: demoparser2 mnoży przesunięcie od poprzedniego żądanego ticku (4 ticki) przez 64. Potwierdzone na 3 demach. Po ÷4 (reszta bez zmian): noise pro 42,4→30,2, publiczne 33,0→26,0; jump pro 12,6→4,0, publiczne 6,1→3,0; dry_peek pro 4,2→3,2, publiczne 3,9→3,1. Dotyczy też tactics.ts:299 i utility.ts:335 (niepoliczone).',gdzie='src/lib/parsers/replay-data.ts:123, 130'),
dict(opis='Mediana counter-strafe gracza pro to dziś 9 ms, po poprawce 38 ms; katalog podaje 45–70 ms.',gdzie='src/lib/analysis/movement.ts:390-416'),
dict(opis='Ten sam strzał w powietrzu trafia do dwóch typów, moving_shot i air_shot: 80 z 85 przypadków.',gdzie='src/lib/findings/detect.ts:128, 247'),
dict(opis='Obrażenia z granatu lub molotova otwierają „pojedynek” strzelecki: 17 z 570 zgłoszeń opiera się tylko na nich.',gdzie='src/lib/analysis/movement.ts:230-234, 288')],
metoda='Próba losowa (stałe ziarno), po 12 pro i 12 publicznych na typ. Każdy przypadek oceniony ręcznie z klatek, obrażeń, zabójstw i niecelności strzału zapisanej w demie; 5 obejrzanych na obrazku.',
ograniczenia='Jeden oceniający, 3+3 mecze. Wariant B używa tej samej niecelności, na którą patrzyłem przy ocenie, więc jego wynik na próbce jest zawyżony. Mecz Premier wygląda na nienormalny (AWP w skoku, trafienia poza ekranem).')
lim=[(j['tytul'],45),(j['teza'],100),(j['dlaczego'],120)]+[(x['tekst'],100) for x in j['przyczyny']]+[(x['nazwa'],30) for x in j['warianty']]+[(x['opis'],110) for x in j['warianty']]+[(x['podpis'],70) for x in j['przyklady']]+[(x['czemu'],110) for x in j['przyklady']]
for t,n in lim:
  if len(t)>n: print('ZA DŁUGIE',len(t),n,t)
json.dump(j,open('/home/user/audit/strzelanie.json','w'),ensure_ascii=False,indent=1)
o=['# Audyt: strzelanie','','Liczby w nawiasach = na gracza na mecz (24 rundy). „Rozrzut” = dystans do celu × (niecelność + spread) z `fire_bullets`, w jednostkach mapy; „6 vs 7” = niecelność strzału vs strzał z miejsca (‰).','','## Symulacja','']
for t in ['moving_shot','late_strafe','air_shot','spray','RAZEM']:
  o+=['### '+t,'','| wariant | pro | publiczne | publiczne bez Premier | prawdziwe | wątpliwe | fałszywe |','|---|---|---|---|---|---|---|']
  for k in ['DZIS','A','B','C']:
    r=W['res'][k]; o.append(f"| {k} | "+' | '.join(r['row'][f'{t}.{q}'] for q in ['pro','pub','pubBezValve'])+' | '+' | '.join('/'.join(map(str,r['sv'][t][v])) for v in 'pwf')+' |')
  o.append('')
o+=['Wiersz DZIS to kontrola: symulacja odtwarza dokładnie obecne liczby z bazy. Przeżywalność: w tej samej serii strzałów zostaje jakiekolwiek zgłoszenie (spray osobno).','Próg rozrzutu w B: 12 u daje 4,76 pro / 4,36 publiczne i 3/63 fałszywych; 24 u daje 4,18 / 3,68 i 2/63; prawdziwych w obu 14/16.','','Prawdziwe, które B gubi: [10] (wymiana tylko z obrażeniami od granatu, AWP trafia 6 ticków po strzale, okno ma 4) i [72] (wroga dobił w trakcie serii ktoś inny, więc mój werdykt mógł być za surowy).','Fałszywe, które B zostawia: [56] i [67], w obu inna kula tej serii naprawdę poszła w powietrzu.','','## Sprawdzone i w porządku','','- Noże, granaty i Zeus nie wchodzą do tych typów (`normalizeWeapon` zwraca null).','- Prędkość samego strzału (ShotEvent) jest poprawna; zawyżone są tylko klatki.','- moving_shot i late_strafe wymagają trafienia albo otrzymania obrażeń, więc spam na starcie rundy ich nie tworzy. air_shot tego nie wymaga: 85 z 306 nie ma żadnych obrażeń w promieniu 2 s.','','## Pozostałe liczby','','- air_shot: gra mówi „na ziemi” przy 86 ze 146 u pro. U publicznych przy 81 ze 165 strzałów z |velZ| > 30 (z SSG, które detektor potem pomija).','- late_strafe: niecelność jak z miejsca (< 1,3×) przy 70 ze 126 u pro i 30 z 91 u publicznych; 50 z 217 graczy w ogóle nie biegło w ostatniej sekundzie.','- moving_shot: niecelność jak z miejsca przy 20 ze 180 u pro i 7 ze 173 u publicznych.','- spray: wróg martwy przed 4. kulą w 14 z 28 u pro i 17 z 24 u publicznych.','','## Próbka','','| # | findingId | typ | grupa | werdykt | powód |','|---|---|---|---|---|---|']
for s in S: o.append(f"| {s['i']} | {s['id']} | {s['type']} | {'pro' if s['pro'] else 'publiczne'} | {N[V[str(s['i'])]]} | {R[s['i']]} |")
o+=['','## Skrypty','','`skrypty/strzelanie-prawda.ts` (czyta dema, uruchom pierwszy), `-rozklad`, `-prawda2`, `-liczby`, `-proba`, `-warianty`, `-4x`, `-predkosc`, `-raport.py`. Uruchamiać z katalogu repo z `NODE_PATH=node_modules`.']
open('/home/user/audit/strzelanie.md','w').write('\n'.join(o)+'\n')
print(json.dumps(T,ensure_ascii=False)); print([ (w['k'],w['pub'],w['pro'],w['zostaje_prawdziwych']) for w in j['warianty']])
