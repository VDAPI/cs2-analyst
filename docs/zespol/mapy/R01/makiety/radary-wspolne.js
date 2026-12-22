// Wspólne dla makiet radary-a/a2/b/c: kadry, punkty orientacyjne (px na obrazie 1024, z obrysów w plikach gry), rysowanie zdarzeń z D.
Object.assign(CROP,{de_mirage:[103,155,945,875],de_nuke:[63,276,998,774],nuke_dol:[486,276,740,774]});
const LAND={de_mirage:{A:[521,755,592,810],B:[200,250,272,327],T:[901,370],CT:[290,725],dx:{A:.72}},de_nuke:{A:[565,486,617,547],T:[207,560],CT:[838,474]},nuke_dol:{B:[552,513,618,594]}};
const POOL=[['mirage','Mirage'],['nuke','Nuke'],['ancient','Ancient'],['anubis','Anubis'],['cache','Cache'],['dust2','Dust 2'],['inferno','Inferno']];
const NOWY=m=>'../../docs/zespol/mapy/R01/makiety/radary-'+m+'.webp';
const img=s=>new Promise((ok,no)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=no;i.src=s});
const Q=(r,x,y)=>[r.ox+x*r.z,r.oy+y*r.z];
const ct=s=>s==='CT'?css('--ct-blue'):css('--t-gold');
/** A/B jako ramka z literą, spawny jako mały napis. */
function punkty(r,L,{letter=22,spawn=12}={}){const g=r.ctx;for(const k of['A','B'])if(L[k]){const[a,b]=Q(r,L[k][0],L[k][1]),[c,d]=Q(r,L[k][2],L[k][3]);g.save();g.beginPath();g.roundRect(a,b,c-a,d-b,3);g.fillStyle='rgba(243,240,255,.07)';g.fill();g.setLineDash([4,3]);g.lineWidth=1.2;g.strokeStyle='rgba(243,240,255,.55)';g.stroke();g.restore();if(letter)label(g,k,a+(c-a)*(L.dx?.[k]??.5),b+(d-b)*.5,{f:`700 ${letter}px 'Chakra Petch'`})}
if(spawn)for(const k of['T','CT'])if(L[k])label(g,k,...Q(r,...L[k]),{c:ct(k),f:`700 ${spawn}px 'Chakra Petch'`})}
function kropka(g,x,y,c,s=4.5){g.beginPath();g.arc(x,y,s,0,7);g.fillStyle=c;g.fill();g.lineWidth=1.5;g.strokeStyle='#08070D';g.stroke()}
/** Linia z grotem przy ofierze (`stop` = promień kropki, grot kończy się tuż przed nią). */
function linia(g,a,b,c,w=1.4,stop=0){const L=Math.hypot(b[0]-a[0],b[1]-a[1])||1,u=[(b[0]-a[0])/L,(b[1]-a[1])/L],h=Math.min(5+w*2.4,L*.7),e=[b[0]-u[0]*(stop+1),b[1]-u[1]*(stop+1)],q=[e[0]-u[0]*h,e[1]-u[1]*h],n=[-u[1]*h*.52,u[0]*h*.52];
const t=()=>{g.beginPath();g.moveTo(...a);g.lineTo(...q)},z=()=>{g.beginPath();g.moveTo(...e);g.lineTo(q[0]+n[0],q[1]+n[1]);g.lineTo(q[0]-n[0],q[1]-n[1]);g.closePath()};
g.save();g.lineJoin='round';g.strokeStyle='rgba(8,7,13,.7)';g.lineWidth=w+2.4;if(L>h+stop)t(),g.stroke();g.lineWidth=2.4;z();g.stroke();g.strokeStyle=g.fillStyle=c;g.lineWidth=w;if(L>h+stop)t(),g.stroke();z();g.fill();g.restore()}
/** Śmierci z D: kropka = ofiara (kolor strony), linia od strzelca tylko dla `lines(k)`. Linie idą na wierzch, żeby grot był widoczny. */
function smierci(r,{f=()=>true,lines=k=>k.fk,s=4.5,w=1.6}={}){const ks=D.kills.filter(f);for(const k of ks)kropka(r.ctx,...r.P(k.vx,k.vy),ct(k.vs),s);for(const k of ks)if(lines(k)){linia(r.ctx,r.P(k.ax,k.ay),r.P(k.vx,k.vy),ct(k.as),w,s);kropka(r.ctx,...r.P(k.vx,k.vy),ct(k.vs),s)}return ks}
const px=k=>[(k.vx+3230)/5,(1713-k.vy)/5];
/** Nuke nie ma dema w bazie: układ graczy to PRZYKŁAD (px na radarze). */
const PRZYKLAD={gora:[['CT',600,430],['CT',745,520],['CT',560,600],['T',505,560],['T',655,575]],dol:[['CT',603,500],['CT',655,628],['T',575,608],['T',585,450],['T',668,488]]};
function gracze(r,l,s=6){for(const[a,x,y]of l)kropka(r.ctx,...Q(r,x,y),ct(a),s)}
/** Kadry miniatur (granice treści, px na obrazie 1024). */
const TRESC={mirage:[103,155,945,875],nuke:[63,276,998,774],ancient:[125,75,874,938],anubis:[151,26,886,986],cache:[29,174,967,877],dust2:[52,13,975,1006],inferno:[68,64,974,950],vertigo:[128,145,817,866],vertigo_lower:[128,145,817,866],train:[28,69,1006,955],train_lower:[28,69,1006,955]};
/** Wynik w kolorach stron: CT 2 : 8 T, liczony z rund. */
const wynik=()=>{const n=s=>D.rounds.filter(r=>r.winner===s).length;return `<span class="mono wyn"><b class=ct>${n('CT')}</b><i>:</i><b class=t>${n('T')}</b></span>`};
const DZIS={heat:{filter:'grayscale(1)',alpha:.5}}; // tak rysuje /heatmaps i /grenades (heatmap-explorer.tsx:118, grenade-viewer.tsx:157)
const PLIK=(m,stary)=>stary?'../../../../../public/maps/de_'+m+'_radar.webp':'radary-'+m+'.webp';
/** Mapa przycięta do treści w polu [x,y,w,h]; zwraca {ctx,ox,oy,z} jak radar(). */
async function kadr(g,m,[x,y,w,h],{stary=false,b=TRESC[m],alpha=1,filter='none'}={}){const im=await img(PLIK(m,stary)),k=im.width/1024,z=Math.min(w/(b[2]-b[0]),h/(b[3]-b[1])),W=(b[2]-b[0])*z,H=(b[3]-b[1])*z,X=x+(w-W)/2,Y=y+(h-H)/2;g.save();g.globalAlpha=alpha;g.filter=filter;g.drawImage(im,b[0]*k,b[1]*k,(b[2]-b[0])*k,(b[3]-b[1])*k,X,Y,W,H);g.restore();return{ctx:g,ox:X-b[0]*z,oy:Y-b[1]*z,z,box:[X,Y,W,H]}}
function plotno(el){const r=el.getBoundingClientRect(),c=document.createElement('canvas'),d=devicePixelRatio||1;c.width=r.width*d;c.height=r.height*d;c.style.cssText='position:absolute;inset:0;width:100%;height:100%';el.prepend(c);const g=c.getContext('2d');g.scale(d,d);return{ctx:g,W:r.width,H:r.height}}
const fonty=()=>Promise.all(["600 13px 'Chakra Petch'","700 13px 'Chakra Petch'","600 13px 'Geist Mono'"].map(f=>document.fonts.load(f,'Aą1')));
