/* Liczby spójne z mock/panel (15 meczów, 316 rund, 9–6): zgony 1075, trade 172, pierwsze fragi 148, pierwsze śmierci 168. */
const G=[
{n:'mako',t:'Entry',c:'Rotator',m:15,rt:1.03,adr:79.4,k:229,d:231,fk:51,fd:62,cw:3,ca:14,tr:52,acc:1,own:1},
{n:'vexi',t:'Support',c:'Anchor B',m:15,rt:1.04,adr:72.6,k:214,d:211,fk:18,fd:24,cw:7,ca:25,tr:28,acc:1},
{n:'dzik',t:'Lurk',c:'Anchor A',m:14,rt:1.07,adr:74.1,k:207,d:196,fk:17,fd:21,cw:9,ca:27,tr:17,acc:1},
{n:'hollow',t:'AWP',c:'AWP',m:15,rt:1.24,adr:84.8,k:262,d:188,fk:47,fd:31,cw:6,ca:21,tr:23,acc:1},
{n:'pietruch',t:'Support',c:'Support',m:12,rt:.89,adr:66.9,k:152,d:186,fk:11,fd:22,cw:3,ca:17,tr:41},
{n:'sowa',t:'Support',c:'Anchor B',m:4,rt:.84,adr:62.3,k:48,d:63,fk:4,fd:8,cw:1,ca:5,tr:11,res:1}];
const pc=(a,b)=>Math.round(a/b*100);
const S=(f)=>G.reduce((s,g)=>s+g[f],0);
console.log('suma',['m','k','d','fk','fd','tr'].map(f=>f+'='+S(f)).join(' '));
const COL=[['Rating',g=>g.rt.toFixed(2),()=>'',g=>g.rt],['ADR',g=>g.adr.toFixed(1),()=>'',g=>g.adr],['K/D',g=>(g.k/g.d).toFixed(2),g=>`${g.k}/${g.d}`,g=>g.k/g.d],['Otwarcia',g=>pc(g.fk,g.fk+g.fd)+'%',g=>`${g.fk}/${g.fk+g.fd}`,g=>g.fk/(g.fk+g.fd)],['Clutche',g=>pc(g.cw,g.ca)+'%',g=>`${g.cw}/${g.ca}`,g=>g.cw/g.ca],['Trade',g=>pc(g.tr,g.d)+'%',g=>`${g.tr}/${g.d}`,g=>g.tr/g.d]];
const best=COL.map(c=>Math.max(...G.filter(g=>!g.res).map(c[3])));
const roles=g=>`<span class="ro"><i class="tt">T</i>${g.t}</span><span class="ro"><i class="ct">CT</i>${g.c}</span>`;
const inv=()=>`<span class="iv"><span class="btn inv">${ic('link')}Zaproś</span><small>bez Pro</small></span>`;
const LINK=`<span class="btn" id="cta">${ic('link')}Kopiuj link</span><span class="btn ico">${ic('dots')}</span>`;
/* na telefonie pasek zakładek przewinięty do wybranej */
const tabOn=()=>{const t=document.querySelector('.tabs');t.scrollLeft=t.scrollWidth};
