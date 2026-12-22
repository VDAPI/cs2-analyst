/* eslint-disable */
// @ts-nocheck
import {writeFileSync,readFileSync} from "node:fs";import {V,H} from "./utility-verdicts";import {loadAll,isPro,prisma} from "./utility-lib";
async function main(){const ms=await loadAll();const all=ms.flatMap(m=>m.findings.map(f=>({m,f})));
const pr={pro:660,pub:639};const N:Record<string,string>={he_no_effect:"HE bez efektu",molotov_no_effect:"Molotov bez efektu",team_flash:"Flash w swoich",flash_no_peek:"Flash bez wejścia",death_with_utility:"Śmierć z utility",smoke_early:"Smoke za wcześnie",smoke_void:"Smoke w próżnię",lineup_miss:"Lineup obok celu",nade_team_damage:"Granat w swoich"};
const typy=Object.keys(N).map(t=>{const a=all.filter(x=>x.f.type===t);const v=a.filter(x=>V[x.f.id]);const c=(k:string)=>v.filter(x=>V[x.f.id][0]===k).length;const r=(p:boolean)=>+(a.filter(x=>isPro(x.m)===p).length/(p?pr.pro:pr.pub)*24).toFixed(2);return{typ:t,nazwa:N[t],pub:r(false),pro:r(true),n_proba:v.length,prawdziwe:c("P"),watpliwe:c("W"),falszywe:c("F")}});
const j={id:"analiza.utility",tytul:"Granaty: 9 typów błędów",teza:"Tylko 30 ze 173 sprawdzonych zgłoszeń to prawdziwe błędy; molotov 0 z 24",typy,
przyczyny:[
{tekst:"„Bez efektu” = 0 obrażeń; nie widzi, że wróg zatrzymał się dalej niż 450 u od ognia",gdzie:"src/lib/analysis/utility.ts:716-724 (próg 450 u: :40)"},
{tekst:"Flash w swoich od 1 s, bez porównania z oślepieniem wrogów i ze skutkiem",gdzie:"src/lib/analysis/utility.ts:649 (próg :55)"},
{tekst:"Flash bez wejścia nie odróżnia opóźniania CT; śmierć liczona już od 2 granatów",gdzie:"src/lib/analysis/utility.ts:618, :754"}],
warianty:[
{k:"A",nazwa:"Bez niskiej wagi i dubli",opis:"Znikają zgłoszenia „low”, po końcu rundy i drugie zgłoszenie tego samego granatu",pub:8.86,pro:9.56,zostaje_prawdziwych:"26/30"},
{k:"B",nazwa:"Reguły wg skutku i nawyku",opis:"Flash i śmierć tylko ze stratą; HE/molotov: 1 karta przy ≥3 pustych rzutach w to samo miejsce; bez smoke_void",pub:3.94,pro:4.65,zostaje_prawdziwych:"24/30"},
{k:"C",nazwa:"Tylko 3 typy kart",opis:"Zostają: flash w swoich, śmierć z utility, granat w swoich; reszta tylko jako liczba w raporcie",pub:3.19,pro:3.64,zostaje_prawdziwych:"21/30"}],
rekomendacja:"B",dlaczego:"Ucina 78% zgłoszeń, gubi 6 z 30 prawdziwych; fałszywych zostaje 6 ze 106. Usunięcie smoke_void: decyzja właściciela",
przyklady:[
{findingId:"cmxz2zo3j03m07dvnnrld8108",werdykt:"falszywy",podpis:"Przed ogniem w Upper Tunnel stanęło 3 wrogów; „bez efektu”",czemu:"Trzej T stanęli 640–790 u od ognia i się cofnęli (pomógł też flash); detektor liczy tylko do 450 u"},
{findingId:"cmxz2zo3703707dvn5xpevjv5",werdykt:"prawdziwy",podpis:"Flash oślepił kolegę na 4,4 s, wroga żadnego",czemu:"3v2 na 0:16: kolega wchodzi na A przodem do flasha i jest ślepy przez 4,4 s"}],
bledy:[
{opis:"Ten sam granat daje dwie karty: 43 flashe (flash w swoich + flash bez wejścia) i 4 HE (bez efektu + granat w swoich)",gdzie:"src/lib/analysis/utility.ts:625-660, :707-724"},
{opis:"6 zgłoszeń po końcu rundy (0,7–6,1 s): 3 śmierci, 2 HE, 1 molotov",gdzie:"src/lib/analysis/utility.ts:754, :724"},
{opis:"Waga odwrotna: molotov z wrogiem > 1500 u dostaje „medium”, a to głównie standardowe zamknięcia na start (w próbce 5 F, 1 W, 0 P)",gdzie:"src/lib/findings/detect.ts:406"},
{opis:"spottedBy gubi widoczność: w 20–55% trafień z broni nikt z teamu „nie widział” ofiary w ±0,25 s; w meczu Premier 3 graczy ma 0 na 45 trafień. Zawyża „team nie miał info” i „nikt nie zobaczył”. Przyczyna nieustalona",gdzie:"src/lib/replay/round-ticks.ts:357 (dane approximate_spotted_by)"},
{opis:"Lineup obok celu nie sprawdza, skąd był rzut: molotov z bombsite'u A porównany z lineupem ze środka 2094 u dalej (dział Mapy)",gdzie:"src/lib/analysis/lineups.ts:169"}],
metoda:"Jeden oceniający przejrzał karty z surowych danych (pozycje, kto ślepy i jak długo, strzały, inne granaty, skutek w 10 s), 6 przypadków też na obrazku. Próbka: seed 2026, 12+12 na duży typ, wszystkie w małych. Reguły B sprawdzone na 34 nowych: flash w swoich 7P/3W/0F, śmierć 6P/5W/1F, flash bez wejścia 3P/7W/2F.",
ograniczenia:"Tylko 3+3 mecze i jeden oceniający; zmyłek i komunikacji nie widać, ścian też nie. Reguły HE, nawyk i smoke dobrane na tej samej próbce, bez próby kontrolnej; flash bez wejścia nadal głównie wątpliwy.",
udzial_na_granat:{opis:"Pro rzucają więcej, a nie gorzej",he_no_effect:{pub:"136/194 = 70%",pro:"197/278 = 71%"},molotov_no_effect:{pub:"76/202 = 38%",pro:"103/358 = 29%"},team_flash:{pub:"88/272 = 32%",pro:"118/345 = 34%"},flash_no_peek:{pub:"76/272 = 28%",pro:"82/345 = 24%"},smoke_early_i_void:{pub:"19/280 = 7%",pro:"20/431 = 5%"},death_with_utility:{pub:"68/411 śmierci = 17%",pro:"82/427 śmierci = 19%"}}};
const chk=(s:string,n:number,w:string)=>{if(s.length>n)console.log("ZA DŁUGIE",w,s.length,">",n)};
chk(j.tytul,45,"tytul");chk(j.teza,100,"teza");chk(j.dlaczego,120,"dlaczego");j.przyczyny.forEach((p,i)=>chk(p.tekst,100,"przyczyna"+i));j.warianty.forEach(v=>{chk(v.nazwa,30,v.k);chk(v.opis,110,v.k+"opis")});j.przyklady.forEach(p=>{chk(p.podpis,70,"podpis");chk(p.czemu,110,"czemu")});
writeFileSync("/home/user/audit/utility.json",JSON.stringify(j,null,1));
const L=(id:string,x:[string,string])=>{const a=all.find(a=>a.f.id===id)!;return `- \`${id}\` **${x[0]}** ${a.m.src}/${a.m.map} r${a.f.roundNumber} ${a.m.names.get(a.f.steamId)??""}: ${x[1]}`};
let md="# Utility: pełna próbka i symulacje\n\nP = prawdziwy błąd, W = wątpliwy, F = fałszywy. Dwa werdykty HE zmieniono z P na W po próbie kontrolnej (okazały się nawykiem powtarzanym przez kilku graczy).\n";
for(const t of Object.keys(N)){md+=`\n## ${N[t]} (\`${t}\`)\n\n`;for(const [id,x] of Object.entries(V))if(all.find(a=>a.f.id===id)?.f.type===t)md+=L(id,x)+"\n";const h=Object.entries(H).filter(([id])=>all.find(a=>a.f.id===id)?.f.type===t);if(h.length){md+=`\nPróba kontrolna (przypadki zostawione przez regułę B):\n\n`;for(const [id,x] of h)md+=L(id,x)+"\n"}}
md+=`\n## Reguły wariantu B\n\n- flash w swoich: kolega lub on sam ślepy ≥ 2 s i wrogowie ślepi krócej niż swoi, albo swój ślepy ≥ 1,5 s trafiony w tym czasie\n- flash bez wejścia: tylko T, wróg ślepy ≥ 2 s, swój ≤ 1200 u, team nie zadał obrażeń do 1 s po oślepieniu, bez dubla z „Flash w swoich”\n- śmierć z utility: ≥ 3 granaty albo ≥ 2 i nic nie rzucił w rundzie, nie po końcu rundy\n- HE / molotov: jedna karta, gdy ten sam gracz ≥ 3 razy w meczu rzuci w to samo miejsce (≤ 300 u) bez obrażeń i bez wroga ≤ 900 u; reszta tylko w liczbie „obrażenia na HE / molotova”\n- smoke za wcześnie: tylko T i smoke zgasł ≤ 10 s przed wrogiem; smoke w próżnię: brak kart\n- lineup: rzut ≤ 150 u od miejsca lineupu; granat w swoich: tylko gdy żyje choć jeden wróg\n\n## Liczby z symulacji (utility-sim.ts)\n\n\`\`\`\n${readFileSync("/tmp/ut/sim.txt","utf8")}\`\`\`\n`;
writeFileSync("/home/user/audit/utility.md",md);console.log(JSON.stringify(typy));console.log("H",Object.keys(H).length,"V",Object.keys(V).length);await prisma.$disconnect()}
main();
