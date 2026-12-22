/* Jedno źródło liczb dla a.html i b.html: mecze z podziałem na połowy; reszta liczona z nich. [mapa, rywal, ctW, ctP, tW, tP] najnowszy pierwszy.
   Mirage z Betonikiem 9:13 (CT 6:6, T 3:7) = ten sam mecz co mock/mecz; 4 mecze Mirage (42 rundy CT) = mock/katy. */
const M=[['mirage','Team Orka',7,5,6,4],['inferno','Szum',5,4,3,9],['nuke','Betonik',8,4,5,7],['ancient','Szum',8,4,5,2],['mirage','Betonik',6,6,3,7],['inferno','',5,7,2,6],['mirage','Fala',8,4,5,3],['nuke','',7,2,6,6],['ancient','',8,3,5,7],['inferno','',8,4,5,7],['mirage','Kometa',5,1,8,4],['nuke','',6,6,3,7],['inferno','',6,5,4,8],['ancient','',9,3,4,1],['dust2','',4,8,2,5]]
 .map(([map,opp,cw,cl,tw,tl])=>({map,opp,cw,cl,tw,tl,own:cw+tw,opp2:cl+tl}));
const NAME={mirage:'Mirage',inferno:'Inferno',nuke:'Nuke',ancient:'Ancient',dust2:'Dust 2'};
const sum=(a,f)=>a.reduce((s,m)=>s+f(m),0),pc=(a,b)=>Math.round(a/b*100);
const agg=(a)=>{const cw=sum(a,m=>m.cw),cl=sum(a,m=>m.cl),tw=sum(a,m=>m.tw),tl=sum(a,m=>m.tl),w=a.filter(m=>m.own>m.opp2).length;return{n:a.length,w,l:a.length-w,cw,cn:cw+cl,tw,tn:tw+tl,rw:cw+tw,rn:cw+cl+tw+tl}};
const ALL=agg(M);const POOL=Object.keys(NAME).map(k=>({k,...agg(M.filter(m=>m.map===k))}));
console.log(JSON.stringify(ALL),JSON.stringify(POOL));
