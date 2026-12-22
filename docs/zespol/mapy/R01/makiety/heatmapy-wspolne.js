// Wspolne dla heatmapy-a, a2 (bilans stref) i b (widok po kliknieciu strefy). Liczby z D.

const O=k=>k.as==='CT',M=innerWidth<768,NAME=i=>D.players[i];
const $=s=>document.querySelector(s);
const czas=s=>{s=Math.round(s);return`${s/60|0}:${String(s%60).padStart(2,'0')}`}; // zegar rundy (kills[].clock)
const rgba=(v,a)=>{const h=css(v).slice(1);return`rgba(${[0,2,4].map(i=>parseInt(h.slice(i,i+2),16)).join()},${a})`};
/* Maska stref: raz na mape (radar + pola calloutow), bez ctx.filter (Safari): rozmycie = 3 przebiegi srednia ruchoma. ms: heatmapy MASKA. */
function strefy(img){const t0=performance.now(),N=1024,mk=()=>{const c=document.createElement('canvas');c.width=c.height=N;return c.getContext('2d',{willReadFrequently:true})};
const base=mk();base.drawImage(img,0,0,N,N);const A=base.getImageData(0,0,N,N).data,m=MAPS.de_mirage,q=D.cell/m.s,RR=8,PAD=3*RR+2;
const names=[...new Set(D.cells.map(c=>c.place))],best=new Float32Array(N*N),id=new Int16Array(N*N).fill(-1);
names.forEach((n,i)=>{const P=D.cells.filter(c=>c.place===n).map(c=>[Math.round((c.x-m.x)/m.s-q/2-1),Math.round((m.y-c.y)/m.s-q/2-1)]),S=Math.round(q+2);
const x0=Math.min(...P.map(p=>p[0]))-PAD,y0=Math.min(...P.map(p=>p[1]))-PAD,W=Math.max(...P.map(p=>p[0]))+S+PAD-x0,H=Math.max(...P.map(p=>p[1]))+S+PAD-y0;let a=new Float32Array(W*H),b=new Float32Array(W*H);
for(const[x,y]of P)for(let v=0;v<S;v++)a.fill(1,(y-y0+v)*W+x-x0,(y-y0+v)*W+x-x0+S);
const box=(a,b,n,k,step,line)=>{for(let l=0;l<k;l++){let s=0;const o=l*line;for(let j=0;j<n+RR;j++){if(j<n)s+=a[o+j*step];if(j>2*RR)s-=a[o+(j-2*RR-1)*step];if(j>=RR)b[o+(j-RR)*step]=s/(2*RR+1)}}};
for(let r=0;r<3;r++){box(a,b,W,H,1,W);box(b,a,H,W,W,1)}
for(let y=0;y<H;y++)for(let x=0;x<W;x++){const X=x+x0,Y=y+y0;if(X<0||Y<0||X>=N||Y>=N)continue;const p=Y*N+X,v=a[y*W+x];if(v>best[p]&&v>.055&&A[p*4+3]>90){best[p]=v;id[p]=i}}});
/* Kazda strefa = jeden, najwiekszy kawalek. Wysepki do 2 pol wchlania sasiad, wieksze strzepy (pietro pod spodem) zostaja tlem. Tylko rysunek, liczby bez zmian. */
{const seen=new Uint8Array(N*N),K=names.map(()=>[]);for(let s=0;s<N*N;s++){if(seen[s]||id[s]<0)continue;const i=id[s],q=[s];seen[s]=1;for(let h=0;h<q.length;h++)for(const r of[q[h]+1,q[h]-1,q[h]+N,q[h]-N])if(id[r]===i&&!seen[r]){seen[r]=1;q.push(r)}K[i].push(q)}
const reszta=K.flatMap(l=>l.sort((a,b)=>b.length-a.length).slice(1)).sort((a,b)=>b.length-a.length);for(const q of reszta)for(const r of q)id[r]=-1;
for(const q of reszta){if(q.length>=1500)continue;const nb={};for(const p of q)for(const r of[p+1,p-1,p+N,p-N])if(id[r]>=0)nb[id[r]]=(nb[id[r]]||0)+1;const t=Object.entries(nb).sort((a,b)=>b[1]-a[1])[0];if(t)for(const r of q)id[r]=+t[0]}}
/* odleglosc od granicy strefy: podpis staje w najszerszym miejscu blisko srodka */
const dist=new Uint16Array(N*N);for(let p=N;p<N*N-N;p++)dist[p]=id[p]<0?0:id[p]===id[p-1]&&id[p]===id[p-N]?Math.min(dist[p-1],dist[p-N])+1:1;for(let p=N*N-N-1;p>=N;p--)if(id[p]>=0)dist[p]=Math.min(dist[p],id[p]===id[p+1]&&id[p]===id[p+N]?Math.min(dist[p+1],dist[p+N])+1:1);
console.log('MASKA',Math.round(performance.now()-t0),'ms');
return{names,id,N,paint(fill){const g=mk(),im=g.createImageData(N,N),px=im.data,pal=names.map(n=>{const f=fill(n);return f&&f.match(/[\d.]+/g).map(Number)});
for(let y=0;y<N;y++)for(let x=0;x<N;x++){const p=y*N+x,i=id[p];if(i<0)continue;const e=[p+1,p+N,p-1,p-N,p+2,p+2*N].some(r=>id[r]!==i&&id[r]>=0);const f=pal[i];if(e){px[p*4]=8;px[p*4+1]=7;px[p*4+2]=13;px[p*4+3]=f?235:90}else if(f){px[p*4]=f[0];px[p*4+1]=f[1];px[p*4+2]=f[2];px[p*4+3]=f[3]*255}}
g.putImageData(im,0,0);return g.canvas},
szer(n){const i=names.indexOf(n),[x,y]=this.srodek(n);let a=x,b=x;while(id[y*N+a]===i)a--;while(id[y*N+b]===i)b++;return b-a},
srodek(n){const i=names.indexOf(n);let sx=0,sy=0,c=0;for(let p=0;p<N*N;p+=3)if(id[p]===i){sx+=p%N;sy+=p/N|0;c++}sx/=c;sy/=c;let b=-1e9,r=[sx,sy];for(let p=0;p<N*N;p+=3)if(id[p]===i){const x=p%N,y=p/N|0,q=Math.min(dist[p],60)-.35*Math.hypot(x-sx,y-sy);if(q>b){b=q;r=[x,y]}}return r}}}
const px=(R,[x,y])=>[R.ox+x*R.z,R.oy+y*R.z];
const nasi='<span class=seg><b class=on>Nasi</b><b>Rywal</b></span>',strony='<span class=seg><b class=ctx>CT</b><b class=off>T</b></span>';
const wynik='<span class="res mono"><span class=ct>2</span><span class=muted>:</span><span class=t>8</span></span>';
/* 1280: wszystko w jednym rzedzie; 360: zakres przy tytule, reszta pod "Filtry". */
const pasek=(obok,tryb,filtry)=>`<div class=head><h1>Mirage</h1>${obok}${M?`<span class=sp></span>${tryb}<span class=br></span>${nasi}${strony}<span class=sp></span><span class=chip>Filtry ▾</span>`:`${tryb}<span class=sp></span>${nasi}${strony}${filtry.map(f=>`<span class=chip>${f} ▾</span>`).join('')}`}</div>`;
const MIN=10; // ponizej tylu pojedynkow: sama liczba, bez koloru
/* Jedna regula dla obu stanow: kolor, gdy caly przedzial 90% (Wilson) lezy po jednej stronie sredniej druzyny. */
function werdykt(w,l,sr){const n=w+l;if(n<MIN)return'few';const z=1.645,p=w/n,d=1+z*z/n,c=(p+z*z/2/n)/d,h=z*Math.sqrt(p*(1-p)/n+z*z/4/n/n)/d;return c+h<sr?'bad':c-h>sr?'good':'even'}
/** Naglowek wspolny dla A i widoku strefy. */
const naglowek=X10=>{$('#h').outerHTML=pasek(X10?'<span class=demo>przykład</span>':wynik,`<span class=seg><b class=${X10?'':'on'}>Ten mecz</b><b class=${X10?'on':''}>${M?'10 meczów':'Ostatnie 10'}</b></span>`,['Strefy','Wszyscy gracze','Cała runda']);};
/** Wybrana strefa: jasny obrys. */
function obrys(R,Z,SEL){const N=1024,i=Z.names.indexOf(SEL),poza=new Uint8Array(N*N),st=[0],waska=r=>(Z.id[r-8]===i&&Z.id[r+8]===i)||(Z.id[r-8*N]===i&&Z.id[r+8*N]===i);poza[0]=1;while(st.length){const s=st.pop();for(const r of[s+1,s-1,s+N,s-N])if(r>=0&&r<N*N&&!poza[r]&&Z.id[r]!==i&&!waska(r)){poza[r]=1;st.push(r)}}const c=document.createElement('canvas');c.width=c.height=N;const q=c.getContext('2d');q.fillStyle=css('--text-primary');for(let p=2*N;p<N*N-2*N;p++)if(Z.id[p]===i&&[p+3,p-3,p+3*N,p-3*N].some(r=>poza[r]))q.fillRect(p%N,p/N|0,1,1);R.ctx.drawImage(c,R.ox,R.oy,N*R.z,N*R.z)}
/** Ekran A. X10 = ostatnie 10 meczow (PRZYKLAD), inaczej ten mecz (prawdziwe liczby). */
async function bilans(X10){
naglowek(X10);
const B={};for(const k of D.kills){const o=O(k),z=o?k.ap:k.vp;const b=B[z]??={w:0,l:0,who:{}};b[o?'w':'l']++;(b.who[o?k.a:k.v]??=[0,0])[o?0:1]++}
let L=Object.entries(B).map(([n,b])=>({n,...b})),sum=q=>L.reduce((s,x)=>s+x[q],0);
/* PRZYKLAD: prawdziwy mecz x9, odsetek kazdej strefy sciagniety do sredniej (3 wirtualne pojedynki), zeby 0-3 nie stalo sie 0-27. */
if(X10){const sr=sum('w')/(sum('w')+sum('l'));L=L.map(x=>{const n=x.w+x.l,N=n*9,w=Math.round((x.w+3*sr)/(n+3)*N);return{...x,w,l:N-w}})}
const SR=sum('w')/(sum('w')+sum('l')),pr=x=>Math.round(x.w/(x.w+x.l)*100),n=x=>x.w+x.l;
for(const x of L)x.v=werdykt(x.w,x.l,SR);
if(!X10&&L.some(x=>x.v==='bad'||x.v==='good'))console.error('jeden mecz: regula dala kolor');
const v=q=>L.find(x=>x.n===q),SEL=X10?'Market':'A',mx=Math.max(...L.map(n));
const R=await radar($('#m'),{pad:M?1:6,alpha:.6,filter:'grayscale(1)'}),Z=strefy(R.img),g=R.ctx;
const F={bad:rgba('--mistake',.62),good:rgba('--good',.5),even:rgba('--text-tertiary',.42),few:rgba('--text-tertiary',.14)};
g.drawImage(Z.paint(q=>{const x=v(q);return x&&(X10?F[x.v]:rgba('--text-secondary',.08+.5*n(x)/mx))}),R.ox,R.oy,1024*R.z,1024*R.z);
obrys(R,Z,SEL);
const kr=q=>M&&q==='CT Spawn'?'Spawn':q;
for(const x of L){const[X,Y]=px(R,Z.srodek(x.n));
const maly=X10?x.v==='few':n(x)<4,mocny=X10?(x.v==='bad'||x.v==='good'):x.n===SEL;const t=X10&&!(x.v==='few')?pr(x)+'%':`${x.w}–${x.l}`;
if(M&&(maly||!mocny&&(X10||n(x)<4))){label(g,t,X,Y,{c:css(maly?'--text-secondary':'--text-primary'),f:`${maly?500:600} 11px 'Geist Mono'`});continue}
/* 360: nazwa tylko tam, gdzie miesci sie w strefie (w jednej linii, gdy strefa niska); reszta nazw jest na liscie */
if(M&&x.n!==SEL){const F1="700 12px 'Chakra Petch'",T1=kr(x.n)+' '+t;g.font=F1;const ok=g.measureText(T1).width<=Z.szer(x.n)*R.z;label(g,ok?T1:t,X,Y,{f:ok?F1:"700 12px 'Geist Mono'"});continue}
const c=css(maly?'--text-secondary':'--text-primary');label(g,kr(x.n),X,Y-(M?6:9),{c,f:`600 ${M?(mocny?12:11):(mocny?15:13)}px 'Chakra Petch'`});label(g,t,X,Y+(M?7:mocny?10:8),{c,f:`700 ${M?12:(mocny?19:14)}px 'Geist Mono'`})}
const sr=Math.round(SR*100);
$('#m').insertAdjacentHTML('beforeend',X10?`<div class=leg><span><i style="background:${F.bad}"></i>gorzej${M?'':' niż średnia'}</span><span><i style="background:${F.good}"></i>lepiej${M?'':' niż średnia'}</span><span><i style="background:${F.even}"></i>${M?'bez różnicy':'bez wyraźnej różnicy'}</span><span><i style="background:${F.few};box-shadow:inset 0 0 0 1px var(--text-disabled)"></i>poniżej <span class=mono>${MIN}</span>${M?'':' pojedynków'}</span></div>`
:`<div class=leg><span><i style="background:${rgba('--text-secondary',.58)}"></i>dużo pojedynków</span><span><i style="background:${rgba('--text-secondary',.14)};box-shadow:inset 0 0 0 1px var(--text-disabled)"></i>mało</span>${M?`<span>wygrane–przegrane</span>`:''}</div>`);
const S=v(SEL);
$('#sel').innerHTML=X10?(M?`<span class=big><span class=display>${SEL}</span><b class=${S.v}>${pr(S)}%</b><span class="mono muted">${S.w}–${S.l}</span></span><button class=go>${S.l} śmierci ▸</button>`
:`<div class=lab>Wybrana strefa</div><div class=big><span class=display>${SEL}</span><b class=${S.v}>${pr(S)}%</b><span class="mono sec">${S.w}–${S.l}</span><span class="muted end">średnia <span class=mono>${sr}%</span></span></div><button class=go>Zobacz ${S.l} śmierci ▸</button>`)
:(M?`<span class=big><span class=display>${SEL}</span><b>${S.w}–${S.l}</b></span><button class=go>${S.l} śmierci ▸</button>`
:`<div class=lab>Wybrana strefa</div><div class=big><span class=display>${SEL}</span><b>${S.w}–${S.l}</b></div><div class=who>${Object.entries(S.who).sort((a,b)=>(a[1][0]-a[1][1])-(b[1][0]-b[1][1])).map(([p,q])=>`<span>${NAME(p)}</span><span class=mono>${q[0]}–${q[1]}</span>`).join('')}</div><button class=go>Zobacz ${S.l} śmierci ▸</button>`);
if(X10){const ok=L.filter(x=>x.v!=='few').sort((a,b)=>a.w/n(a)-b.w/n(b)||n(b)-n(a)),few=L.filter(x=>x.v==='few'),md=Math.max(...ok.map(x=>Math.abs(x.w/n(x)-SR)));
const pas=x=>{const d=(x.w/n(x)-SR)/md*50;return`<span class=bar><i style="${d<0?'right':'left'}:50%;width:${Math.max(1,Math.abs(d))}%"></i></span>`};
let poka=ok;if(M){const mocne=ok.filter(x=>x.v!=='even'),r=ok.filter(x=>x.v==='even').sort((a,b)=>n(b)-n(a)).slice(0,5-mocne.length);poka=ok.filter(x=>mocne.includes(x)||r.includes(x))}
$('#lst').innerHTML=`<div class=lab>Wygrane pojedynki, średnia <span class="mono sec">${sr}%</span><span class=info>i</span></div>`+poka.map(x=>`<div class="row ${x.v} ${x.n===SEL?'sel':''}"><span>${x.n}</span>${pas(x)}<span class=mono>${pr(x)}%</span><span class="mono z">z ${n(x)}</span></div>`).join('')+(M?`<div class=more><span>Pozostałe strefy</span><span class=mono>+${L.length-poka.length} ▸</span></div>`:`<div class=few><span>Poniżej ${MIN}:</span>${few.map(x=>`<span>${x.n} <span class=mono>${x.w}–${x.l}</span></span>`).join('')}</div>`)}
else{const s=[...L].sort((a,b)=>n(b)-n(a)||a.w-b.w),poka=M?s.slice(0,5):s;$('#lst').classList.add('one7');
$('#lst').innerHTML=`<div class=lab>Wygrane–przegrane <span class="mono sec">${sum('w')}–${sum('l')}</span><span class=info>i</span></div>`+poka.map(x=>`<div class="row one ${x.n===SEL?'sel':''}"><span>${x.n}</span><span class=bar><i style="width:${n(x)/mx*100}%"></i></span><span class=mono>${x.w}–${x.l}</span></div>`).join('')+(M?`<div class=more><span>Pozostałe strefy</span><span class=mono>+${s.length-poka.length} ▸</span></div>`:'')}
document.body.dataset.ready='1'}
