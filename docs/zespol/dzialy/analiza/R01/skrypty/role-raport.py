import json
from collections import Counter
S='/home/user/audit/skrypty/'
eko=json.load(open(S+'role-ekonomia-wyniki.json')); rol=json.load(open(S+'role-wyniki.json')); nor=json.load(open(S+'role-normy-wyniki.json'))
# Korekta po obejrzeniu calloutow: na Nuke site A i B leza na sobie, Rafters/Heaven/Crane to dalej A
ok_reczne={('dav1deuS','de_nuke','CT'),('HUASOPEEK','de_nuke','CT')}
for r in rol:
    if (r['name'],r['map'],r['side']) in ok_reczne: r['zgodna']=True
PR={'pro':660,'pub':639}
def typ(t,nazwa):
    x=[r for r in eko if r['typ']==t]; c=Counter(r['werdykt'] for r in x); g=lambda p:sum((r['src']=='pro')==(p=='pro') for r in x)
    return {"typ":t,"nazwa":nazwa,"pub":round(g('pub')*24/639,2),"pro":round(g('pro')*24/660,2),"n_proba":len(x),"prawdziwe":c['prawdziwy'],"watpliwe":c['watpliwy'],"falszywe":c['falszywy']}
pro=[r for r in rol if r['src']=='pro']; pub=[r for r in rol if r['src'] in('esea','faceit')]
z=lambda l:f"{sum(r['zgodna'] for r in l)}/{len(l)}"
known=[("ZywOo","AWP","awp",True),("Jame","AWP","awp",True),("s1zzi","AWP","awp",True),("mezii","anchor (B)","anchor",True),("meyern (Inferno)","AWP","anchor",False),("meyern (Nuke)","AWP","anchor",False),("ropz","lurk","anchor",False),("flameZ","entry","anchor",False)]
po={t['metryka']:t for t in nor['po']}; dz={t['metryka']:t for t in nor['dzis']}
J={
"id":"analiza.role","tytul":"Role, normy pro i ekonomia",
"teza":"„Gorzej niż pro” dostaje sam pro w 8,9 z 22 metryk, zwykły gracz w 8,8: tabela nie odróżnia.",
"typy":[typ('bad_force','Zły force'),typ('death_with_money','Śmierć z niewydaną kasą'),typ('no_drop','Brak dropa')],
"przyczyny":[
 {"tekst":"Prędkość w replayu zawyżona 4 razy: marsz liczy się jako bieg (hałas pro 65 zamiast 28,5 na mecz)","gdzie":"src/lib/parsers/replay-data.ts:120"},
 {"tekst":"Wzorce pro to szacunki: mediana pro wypada poza ich środkiem w 18 z 25 metryk","gdzie":"src/lib/norms/reference.ts:22"},
 {"tekst":"8 próbek wystarcza na normę, więc jedno demo pro (10 graczy) zastępuje cały wzorzec","gdzie":"src/lib/norms/norms.ts:74"}],
"warianty":[
 {"k":"A","nazwa":"Tylko poprawka prędkości","opis":"Prędkość /4, wzorce bez zmian. Hałas i skoki maleją, ale ocena dalej nie odróżnia pro.","pub":8.5,"pro":8.6,"zostaje_prawdziwych":"8/25"},
 {"k":"B","nazwa":"Poprawka + normy z dem pro","opis":"Prędkość /4 i normy zmierzone na 3 meczach pro zamiast szacunków. Mniej ocen, nadal bez różnicy.","pub":5.4,"pro":5.5,"zostaje_prawdziwych":"8/25"},
 {"k":"C","nazwa":"Poprawka + ocena po 8 meczach","opis":"Prędkość /4, zmierzona mediana pro bez „lepiej/gorzej”, aż będzie min. 8 meczów pro i 8 publicznych.","pub":0.0,"pro":0.0,"zostaje_prawdziwych":"0/25"}],
"warianty_jednostka":"Średnia liczba metryk z oceną „gorzej niż pro” na gracza na mecz (z ok. 22; publiczne = FACEIT + ESEA, bez meczu 13:0). „Zostaje prawdziwych” = metryki, w których pro wypada lepiej (AUC ≥ 0,55), z 25 zmierzonych; po wyborze bez ocenianego meczu stabilne są tylko 2 (trafienia w głowę, mołotow).",
"rekomendacja":"C","dlaczego":"Żadna metryka nie pokazuje istotnie, że pro gra lepiej; na 3 meczach nie da się tego naprawić progami.",
"przyklady":[
 {"findingId":None,"moment":{"matchId":"cmxz32iwi00037dam0y634042","round":17,"tick":135125,"player":"76561197991272318"},"img":"img/role-1.png","werdykt":"falszywy","podpis":"ropz w Palace, drużyna na mid i B: „support”, nie lurk","czemu":"Próg lurka 1200 j. (mediana) jest nieosiągalny: najwyższa wartość w 6 meczach to 835."},
 {"findingId":None,"moment":{"matchId":"cmxz32iwi00037dam0y634042","round":9,"tick":70112,"player":"76561197973140692"},"img":"img/role-2.png","werdykt":"prawdziwy","podpis":"mezii sam na B Mirage: „anchor”","czemu":"12 z 12 rund CT zaczyna na B, najdalej od drużyny: rola zgodna z danymi i ze znaną rolą."}],
"przyklady_ekonomia":[
 {"findingId":"cmxz305x404yc7dx8nsq8lb93","werdykt":"falszywy","podpis":"HObbit, r12: „zginąłeś z 6400 $”","czemu":"Miał AK, pancerz i komplet granatów; nie było czego dokupić."},
 {"findingId":"cmxz32pr903507damb6pmzdna","werdykt":"prawdziwy","podpis":"npl, r17: force przy 5:11","czemu":"Drugi połowiczny zakup z rzędu; save dawał pełny zakup na meczbola rywala."}],
"role":{
 "zgodnosc_z_danymi":{"pro":z(pro),"pro_T":z([r for r in pro if r['side']=='T']),"pro_CT":z([r for r in pro if r['side']=='CT']),"publiczne":z(pub)},
 "znane_role":{"trafne":"4/8","lista":[{"gracz":g,"znana":k,"aplikacja":a,"ok":o} for g,k,a,o in known],"nie_wiem":"pozostałych 22 z 30 występów pro nie oceniano wobec znanych ról (brak pewności); apEX i max to prowadzący, takiej roli aplikacja nie ma"},
 "rozklad_pro":{"T":dict(Counter(r['role'] for r in pro if r['side']=='T')),"CT":dict(Counter(r['role'] for r in pro if r['side']=='CT'))},
 "pomylki":[
  {"co":"Lurk nie został wykryty ani razu w 6 meczach","gdzie":"src/lib/roles/roles.ts:"+"LURK"},
  {"co":"AWPer z małą liczbą fragów to „anchor”: meyern z AWP w ręku w 8/11 i 8/12 rund CT","gdzie":"src/lib/roles/roles.ts:"+"AWPMIN"},
  {"co":"Anchor dostaje 22 z 30 graczy pro na CT, bo A i B liczą się razem; na Nuke łapie też Outside","gdzie":"src/lib/roles/roles.ts:"+"ONSITE"},
  {"co":"„Pierwszy kontakt” liczy granaty: 58 ze 127 pierwszych obrażeń rundy to HE lub ogień, stąd złe entry","gdzie":"src/lib/roles/roles.ts:"+"DMG"}],
 "symulacja":{"regula":"AWP w ręku ≥ 40% rund strony; lurk = najdalej w drużynie, ≥ 1,8× mediany reszty i ≥ 450 j.; anchor = jedna strefa ≥ 70% rund","pro_T":dict(Counter(r['nowa'] for r in pro if r['side']=='T')),"pro_CT":dict(Counter(r['nowa'] for r in pro if r['side']=='CT')),"uwaga":"progi dobrane na tych samych meczach; na Nuke strefy A/B nie działają (site'y jeden nad drugim)"}},
"normy":{
 "wzorzec_vs_zmierzone":[{"metryka":k,"wzor":dz[k]['wzor'],"n_pro":dz[k]['n_pro'],"pro_dzis":dz[k]['pro50'],"odchylenie_proc":dz[k]['odchylenie_proc'],"pro_po_poprawce":po[k]['pro50'],"n_pub":po[k]['n_pub'],"pub_po_poprawce":po[k]['pub50'],"auc_dzis":dz[k]['auc'],"auc_po":po[k]['auc'],"p_po":po[k]['p']} for k in dz],
 "zgodne_ze_wzorcem":[k for k in po if po[k]['w_zakresie']],
 "nie_odrozniaja":[k for k in po if po[k]['auc'] is not None and .45<po[k]['auc']<.55],
 "odwrotnie_pro_gorzej":[k for k in po if po[k]['auc'] is not None and po[k]['auc']<=.45],
 "kierunek_dobry_bez_istotnosci":[k for k in po if po[k]['auc'] is not None and po[k]['auc']>=.55],
 "brak_danych":["overflick"],
 "ile_danych_trzeba":"ok. 78 występów na grupę (8 meczów), by wykryć AUC 0,63 z mocą 80%; realnie więcej, bo gracze jednego meczu są zależni"},
"ekonomia_symulacja":{
 "bad_force":{"regula":"tylko po przegranej rundzie, nie w r2/r14, śr. sprzęt < 3500 $ i śr. reszta < 1000 $","pro":0.18,"pub":0.0,"zostaje_prawdziwych":"5/5","zostaje_falszywych":"0/29"},
 "death_with_money":{"regula":"≥ 3000 $ i sprzęt < 4000 $, drużynę stać na zakup, gracz nie AFK, bez zakupu po freeze","pro":0.0,"pub":0.53,"zostaje_prawdziwych":"12/19","zostaje_falszywych":"2/42"},
 "uwaga":"reguły dobrane na tych samych przypadkach; wszystkie 5 prawdziwych bad_force to jedna decyzja drużyny, a 19 prawdziwych death_with_money pochodzi z jednego meczu 13:0"},
"bledy":[
 {"opis":"Prędkość w RoundTicks jest 4 razy za duża (mediana 3,97–3,98 w 6 demach); parser dzieli przesunięcie między co 4. tickiem jak między sąsiednimi. Psuje hałas, skoki, suche peeki i czas counter-strafe (pro 13 ms zamiast 49 ms). ShotEvent jest poprawny.","gdzie":"src/lib/parsers/replay-data.ts:120"},
 {"opis":"Cofnięta runda (backup) liczy się jako prawdziwa: Nuke pro ma 25 rund i wynik 14:11, r16 to przerwana próba, a restart dodał 10 śmierci „world” do r17. Dalsze numery rund są przesunięte o 1.","gdzie":"src/lib/parsers/demo-parser.ts:125"},
 {"opis":"Ekonomia jest czytana na końcu freeze, a kupować można dalej: 8 z 81 przypadków death_with_money ma sprzęt 200–400 $ mimo karabinu lub AWP.","gdzie":"src/lib/parsers/demo-parser.ts:210"},
 {"opis":"Trener w slocie gracza (0 $) zaniża średnią drużyny, wywołał fałszywy bad_force (5 zgłoszeń) i no_drop, i dostaje rolę „support”.","gdzie":"src/lib/analysis/tactics.ts:AVG"},
 {"opis":"Jedna decyzja drużyny daje do 5 zgłoszeń bad_force (49 zgłoszeń = 12 decyzji).","gdzie":"src/lib/analysis/tactics.ts:850"},
 {"opis":"Metryka overflick nigdy nie ma 5 próbek (0 z 50 występów), więc zawsze jest pusta.","gdzie":"src/lib/analysis/aim.ts:1034"}],
"metoda":"Ekonomia: przejrzane wszystkie 131 zgłoszeń (sprzęt, kasa, ekwipunek przy śmierci, granaty, pancerz, zakup drużyny, następna runda). Role: czas z AWP, pojedynki otwierające, odległość i miejsce w 20. s. Normy: mediany i AUC pro vs publiczne.",
"ograniczenia":"3 mecze pro i 2 publiczne w normach (mecz 13:0 z graczami AFK pominięty), różne mapy; gracze jednego meczu są zależni. Różnice poniżej AUC 0,63 są tu niewykrywalne."}
import re,subprocess
def line(f,pat):
    for i,l in enumerate(open('/home/user/cs2-analyst/'+f),1):
        if pat in l: return str(i)
    raise SystemExit('brak '+pat)
R='src/lib/roles/roles.ts'
s=json.dumps(J,ensure_ascii=False,indent=1)
for a,f,p in [("roles.ts:LURK",R,"LURK_DISTANCE = "),("roles.ts:AWPMIN",R,"AWP_MIN_KILLS = "),("roles.ts:ONSITE",R,"if (onSite(p)) prof"),("roles.ts:DMG",R,"damagesBy.get(round.number)"),("tactics.ts:AVG","src/lib/analysis/tactics.ts","const avgEquip = team"),("norms.ts:74","src/lib/norms/norms.ts","MIN_NORM_N = "),("replay-data.ts:120","src/lib/parsers/replay-data.ts","REPLAY_EXTRA_PROPS], wanted)"),("demo-parser.ts:125","src/lib/parsers/demo-parser.ts","const realRoundEnds ="),("demo-parser.ts:210","src/lib/parsers/demo-parser.ts","const ft = freezeTicks"),("tactics.ts:850","src/lib/analysis/tactics.ts",'type: "bad_force",'),("reference.ts:22","src/lib/norms/reference.ts","REFERENCE_NORMS: Record")]:
    s=s.replace(a,a.split(':')[0]+':'+line(f,p))
J=json.loads(s); open('/home/user/audit/role.json','w').write(s)
def chk(t,n,w): 
    if len(t)>n: print('ZA DLUGIE',w,len(t),n)
chk(J['tytul'],45,'tytul');chk(J['teza'],100,'teza');chk(J['dlaczego'],120,'dlaczego')
for p in J['przyczyny']: chk(p['tekst'],100,p['tekst'])
for p in J['warianty']: chk(p['opis'],110,p['opis']);chk(p['nazwa'],30,p['nazwa'])
for p in J['przyklady']+J['przyklady_ekonomia']: chk(p['podpis'],70,p['podpis']);chk(p['czemu'],110,p['czemu'])
m=[f"# {J['tytul']}\n\n{J['teza']}\n\n## Normy: wzorzec vs 3 mecze pro\n\n{J['warianty_jednostka']}\n\nAUC > 0,5 = pro lepsi. „Po” = po podzieleniu prędkości klatek przez 4.\n\n| metryka | wzorzec p50 | n pro | pro dziś | odch. % | pro po | n pub | pub po | AUC dziś | AUC po | p po |\n|---|---|---|---|---|---|---|---|---|---|---|"]
for t in J['normy']['wzorzec_vs_zmierzone']: m.append('| '+' | '.join('–' if v is None else str(v) for v in t.values())+' |')
m.append("""
Oceny „gorzej niż pro” na gracza na mecz (z ok. 22 metryk):

| wariant | publiczne | pro |
|---|---|---|
| dziś | 8.8 | 8.9 |
| A: prędkość /4, wzorce bez zmian | 8.5 | 8.6 |
| B: prędkość /4, normy zmierzone (pro oceniany bez własnego meczu) | 5.4 | 5.5 |
| B + tylko 8 metryk z AUC ≥ 0,55, wybrane na tych samych danych | 2.7 | 1.8 |
| to samo, metryki wybrane bez ocenianego meczu | 1.9 | 2.7 |
| C: bez oceny do czasu min. 8 + 8 meczów | 0 | 0 |

Wiersz przedostatni pokazuje, że wybór „dobrych” metryk na 3 meczach nie działa na nowym meczu, dlatego nie jest wariantem.
C ukrywa ocenę „lepiej/gorzej”, nie tabelę; to decyzja właściciela.

## Role

Zgodność z danymi: """+json.dumps(J['role']['zgodnosc_z_danymi'],ensure_ascii=False)+""". „Support” jest rolą domyślną i nie był osobno sprawdzany, więc to górna granica.
Znane role: 4/8 (ZywOo, Jame, s1zzi, mezii dobrze; meyern ×2, ropz, flameZ źle). Reszta: nie wiem.

| mecz | strona | gracz | rola dziś | zgodna | rola po regule próbnej | AWP w ręku | otwarcia | odl. (× mediana reszty) | jedna strefa |
|---|---|---|---|---|---|---|---|---|---|""")
for r in rol:
    if r['src']=='valve': continue
    m.append(f"| {r['src']} {r['map'][3:]} | {r['side']} | {r['name']} | {r['role']} | {'tak' if r['zgodna'] else 'NIE'} | {r['nowa']} | {r['awpN']}/{r['rounds']} | {r['op']} | {r['dist']} (×{r['ratio']:.1f}) | {round(r['one']*100)}% |")
m.append("\ndav1deuS i HUASOPEEK na Nuke uznani ręcznie za anchorów A (Rafters, Crane, Heaven to okolice A; strefy A/B się tam nakładają).\nMecz 13:0 (Premier) pominięty: gracze AFK, rundy po ok. 20 s.\n\n## Ekonomia: wszystkie zgłoszenia\n\n„Po regule” = zostaje w symulacji z role.json.\n\n| findingId | typ | mecz | r | gracz | werdykt | powód | po regule |\n|---|---|---|---|---|---|---|---|")
for r in eko: m.append(f"| {r['id']} | {r['typ']} | {r['src']} {r['map'][3:]} | {r['runda']} | {r['gracz']} | {r['werdykt']} | {r['powod']} | {'tak' if r['zostaje'] else 'nie'} |")
m.append("\n## Błędy w kodzie\n"); m+= [f"- {b['opis']} (`{b['gdzie']}`)" for b in J['bledy']]
m.append("\n## Ograniczenia\n\n"+J['ograniczenia'])
open('/home/user/audit/role.md','w').write('\n'.join(m)+'\n')
print(json.dumps(J['typy'],ensure_ascii=False)); print(J['role']['zgodnosc_z_danymi'],J['role']['rozklad_pro'],J['role']['symulacja']); print({k:v for k,v in J['normy'].items() if k!='wzorzec_vs_zmierzone'}); print([ (p['gdzie']) for p in J['przyczyny']+J['bledy']+J['role']['pomylki']])
late=[r for r in eko if 'po zakończeniu freeze' in r['powod'] or 'pomiar' in r['powod']]; print('pozny zakup',len(late))
