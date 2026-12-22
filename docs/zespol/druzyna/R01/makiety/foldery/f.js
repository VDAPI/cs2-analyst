const NM={mirage:'Mirage',inferno:'Inferno',nuke:'Nuke',ancient:'Ancient',dust2:'Dust 2',anubis:'Anubis'};
const AB={mirage:'MIR',inferno:'INF',nuke:'NUK',ancient:'ANC',dust2:'DU2',anubis:'ANU'};
const maps=(l)=>`<div class="mt">${l.map(([m,n])=>`<span class="mc" title="${NM[m]}">${AB[m]} <b class="mono">${n}</b></span>`).join('')}</div>`;
const SK={orka:['Team Orka','szarpak, lumen, kefir, bzyk, ostry'],szum:['Szum','norek, tasma, wilq, grzmot, ajzen'],bet:['Betonik','klepka, gwint, murarz, pion, szpachla'],k23:['Klub 23','rurka, lolek, smok23, pankracy, zenit'],hal:['Halny','giewont, owca, ciupaga, redyk, hala']};
const dem=(n)=>`${n} ${n===1?'demo':n<5?'dema':'dem'}`;
