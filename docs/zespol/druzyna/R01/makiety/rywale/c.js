const CT='#5AA9FF',T='#FFC23D',INK='#08070D';
const chk='<svg class="ic" viewBox="0 0 24 24" style="width:14px;height:14px"><path d="M5 12l5 5 9-11"/></svg>';
const tk=(p,{c=CT,t='',n='',R=20,F=22,ly=0,lx=0,ring=''}={})=>{const[x,y]=pt(p);return `<g transform="translate(${x},${y})">${ring?`<circle r="${R*1.7}" fill="none" stroke="${ring}" stroke-width="${R/6}" stroke-dasharray="${R/2.5} ${R/3}"/>`:''}<circle r="${R}" fill="${c}" stroke="${INK}" stroke-width="${R/6}"/><text text-anchor="middle" dy=".36em" font-family="Geist Mono" font-weight="700" font-size="${R*1.15}" fill="${INK}">${t}</text>${n?`<text x="${lx}" y="${ly||R+F}" text-anchor="middle" font-family="Geist" font-weight="700" font-size="${F}" fill="#F3F0FF" stroke="${INK}" stroke-width="${F/4}" paint-order="stroke">${n}</text>`:''}</g>`};
const sm=(from,to,txt,{F=20,r=30,type='smoke',bend=.18,dy=0,dx=0}={})=>nade(from,to,type,{r,bend,w:2.5})+label(to,txt,{size:F,dy:dy||F*.36,dx});
/* Liczby wspólne z ../ustawienia i ../utility: 88 rund = 46 CT (28 full) + 42 T (35 wejść: 24 A, 11 B; split 11).
   Strony: Szum CT 1–12, Nocna Zmiana CT 13–22, Betonik CT 13–24, Klub 23 CT 1–12. Numery graczy jak w ustawieniach. */
const MOB=innerWidth<760;
/* wspólne warstwy */
const splitA=(F=20,k=1,names=true)=>path(ROUTE.ramp.concat(ROUTE.rampToA.slice(1)),{w:5*k})+path([...ROUTE.mid,...ROUTE.midCon.slice(1),...ROUTE.conToA.slice(1)],{w:5*k})
 +sm([775,640],'stairs',names?'9/11':'',{F,r:28*k,bend:-.12})+sm([725,668],'jungle',names?'8/11':'',{F,r:28*k,bend:-.2})
 +tk([690,658],{c:T,t:'×3',n:names?'Rampa A':'',R:18*k,F})+tk('con',{c:T,t:'×2',n:names?'Con':'',R:18*k,F,lx:F*2.1,ly:F*.35});
const stackA=(R=24,F=32,names=true)=>[['lumen','1',[472,824],-1],['szarpak','2',[552,772],1],['bzyk','3',[516,562],1],['kefir','4',[410,505],-1],['ostry','5',[180,288],0]].map(([n,t,p,d])=>tk(p,{t,n:names?n:'',R,F,lx:d*(R+6+n.length*F*.28),ly:d?F*.35:R*1.7+F,ring:d?'':'#9B6BFF'})).join('');
const KV=[[545,474],[596,488],[690,430],[632,450],[705,474],[655,484],[520,500],[575,456],[742,446]];
const awpMid=(R=17,F=20)=>KV.map(v=>`<line x1="409" y1="505" x2="${v[0]}" y2="${v[1]}" stroke="${CT}" stroke-width="2.2" opacity=".5"/>`).join('')+KV.map(v=>`<g transform="translate(${v[0]},${v[1]})" stroke="${T}" stroke-width="4" stroke-linecap="round"><path d="M-6-6L6 6M6-6L-6 6"/></g>`).join('')+tk([409,505],{t:'4',n:'kefir',R,F});
const W={Szum:'13:9','Nocna Zmiana':'9:13',Betonik:'13:11','Klub 23':'7:13'};
const rd=(d,r)=>`<span class="rd">${ic('play')}<span>${d} <i>${W[d]}</i></span>R${r}</span>`;
const rds=(a)=>`<div class="rds">${a.map(x=>rd(...x)).join('')}</div>`;
const maps=`<div class="row maps">${[['Mirage',4],['Inferno',2],['Nuke',2]].map(([m,n],i)=>`<span class="chip mp ${i?'':'on'}"><img src="${KIT}de_${m.toLowerCase()}.webp">${m} <i class="mono t3">${n}</i></span>`).join('')}</div>`;
const CTA=(n)=>`<span class="btn cta">${ic('play')}Obejrzyj ${n} rund</span>`;
const go=(html)=>shell(html,{tab:'Rywale',title:'<span class="crumb">Rywale /</span> Team Orka',right:maps});
const head=(cta)=>`<div class="rv"><span class="t3 sm hid"><span class="mono">4</span> dema, <span class="mono">88</span> rund</span><span class="sp"></span>${cta}</div>`;
const smLeg=`<span class="chip lgd"><i></i><span>smoke: ile z <span class="mono">11</span> rund</span></span>`;
const deep=`<div class="deep">${['Ustawienia','Zagrywki','Utility','Pojedynki','Rundy'].map((x,i)=>`<span class="${['ct','tt'][i]||''}">${x}</span>`).join('')}</div>`;
const add=(d)=>`<span class="add ${d?'done':''}">${d?chk+'w planie':ic('plus').replace('ic"','ic" style="width:13px;height:13px"')+'do planu'}</span>`;
const PLAN=[['CT','ct','Con: hollow i pietruch do 0:45'],['T','tt','Szybkie B: B Apps + Short'],['T','tt','mako pierwszy z B Apps, flash pietruch'],['CT','ct','Po wygranym pistolecie: dystans']];
const plan=()=>`<div class="card plan"><div class="row"><h2>Plan meczu</h2><span class="sp"></span><span class="btn sm" style="min-height:32px">Edytuj</span></div><ul>${PLAN.map(p=>`<li><span class="sd ${p[1]}">${p[0]}</span><span>${p[2]}</span></li>`).join('')}</ul></div>`;
