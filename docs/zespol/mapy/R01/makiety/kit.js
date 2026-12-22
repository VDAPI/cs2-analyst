// Wspólny zestaw makiet: rama aplikacji i radar w skali gry. Dane: dane.js (window.D, prawdziwe demo de_mirage, 10 rund).
const MAPS={de_mirage:{x:-3230,y:1713,s:5},de_nuke:{x:-3453,y:2887,s:7}};
// Przyciecie radaru do tresci (px na obrazie 1024): [x0,y0,x1,y1].
const CROP={de_mirage:[103,155,945,875]};
const css=v=>getComputedStyle(document.documentElement).getPropertyValue(v).trim();
/** Ramka: owija <main> w pasek boczny / dolny. */
function shell(){const m=document.querySelector('main');const s=document.createElement('div');s.className='shell';s.innerHTML='<div class="side"><i></i><i></i><i class="on"></i><i></i><i></i></div>';m.before(s);m.classList.add('main');s.append(m);const b=document.createElement('div');b.className='bottom';b.innerHTML='<i></i><i></i><i></i><i></i><i></i>';s.append(b)}
/** Rysuje radar w kontenerze (kwadrat o boku mniejszego wymiaru). Zwraca {ctx,P(x,y)->[px,py],k:px na jednostke swiata,size}. opts: {map,crop:true|false,alpha,filter,pad} */
async function radar(el,o={}){await Promise.all(["600 13px 'Chakra Petch'","700 13px 'Chakra Petch'","600 13px 'Geist Mono'","500 13px Geist"].map(f=>document.fonts.load(f,'Aąż1')));o={map:'de_mirage',crop:true,alpha:.9,filter:'none',pad:12,...o};const r=el.getBoundingClientRect(),W=r.width,H=r.height,d=window.devicePixelRatio||1;const c=document.createElement('canvas');c.width=W*d;c.height=H*d;c.style.cssText='width:100%;height:100%;display:block';el.append(c);const g=c.getContext('2d');g.scale(d,d);
const im=new Image();/* v3: domyślnie wspólny „cichy” radar (mapy.radary A) */const Q=!o.image&&['de_mirage','de_nuke'].includes(o.map);if(Q&&o.alpha){o.alpha=o.dim||1;o.filter='none'}im.src=Q?'radary-'+o.map.slice(3)+'.webp':'../../../../../public/maps/'+(o.image||o.map+'_radar.webp');await im.decode();const b=(o.crop&&CROP[o.map])||[0,0,1024,1024];const z=Math.min((W-2*o.pad)/(b[2]-b[0]),(H-2*o.pad)/(b[3]-b[1]));const ox=(W-(b[2]-b[0])*z)/2-b[0]*z,oy=(H-(b[3]-b[1])*z)/2-b[1]*z;
g.save();g.globalAlpha=o.alpha;g.filter=o.filter;g.drawImage(im,ox,oy,1024*z,1024*z);g.restore();const m=MAPS[o.map];
return{ctx:g,W,H,k:z/m.s,P:(x,y)=>[ox+(x-m.x)/m.s*z,oy+(m.y-y)/m.s*z],img:im,ox,oy,z}}
function label(g,t,x,y,{c='#F3F0FF',f="600 13px 'Chakra Petch'",a='center'}={}){g.font=f;g.textAlign=a;g.textBaseline='middle';g.lineWidth=4;g.strokeStyle='rgba(8,7,13,.9)';g.lineJoin='round';g.strokeText(t,x,y);g.fillStyle=c;g.fillText(t,x,y)}
