const rv=(k,l,n,d,nw)=>`<div class="rv"><div style="min-width:0"><div class="n">${SK[k][0]}${nw?`<span class="chip vio">+${nw}</span>`:''}</div><div class="t3 sm tr">${SK[k][1]}</div></div>${maps(l)}<span class="mono dm" style="font-weight:700">${n}</span><span class="t3 sm dt">${d}</span><span class="t3 go">${ic('right')}</span></div>`;
const grp=(t)=>`<div class="grp">${ic('folder')}${t}<span class="sp"></span><span class="dots">${ic('dots')}</span></div>`;
const au=(m,s,to,n)=>`<div class="it"><div style="flex:1;min-width:0"><b>${to}</b><div class="t3 sm tr">${NM[m]} <span class="mono">${s}</span> vs ${n}</div></div><span class="btn undo">${ic('undo')}Cofnij</span></div>`;
shell(`<div class="grid lay"><div class="card"><div class="ch"><h2>Rywale</h2><span class="mono t3">5</span><span class="sp"></span><span class="btn">${ic('folder')}Nowy folder</span></div>
<div class="rv hd"><span>Skład</span><span>Dema na mapach</span><span>Dema</span><span>Wgrane</span><span></span></div>
${grp('Liga jesień')}${rv('orka',[['mirage',4],['inferno',2],['nuke',2]],8,'dziś',2)}${rv('szum',[['inferno',2],['ancient',2],['mirage',1]],5,'19 gru')}${rv('bet',[['nuke',2],['mirage',1]],3,'17 gru')}
${grp('LAN 2026 <span class="t3">/</span> Grupa B')}${rv('hal',[['anubis',3],['dust2',1]],4,'12 gru')}${rv('k23',[['mirage',1],['dust2',1]],2,'8 gru')}
<div class="sec row" style="font-weight:600;font-size:13px"><span class="vio">Wszystkie dema</span><span class="sp"></span><span class="t3">${ic('right')}</span></div></div>
<div class="card q ${OPEN?"open":""}" id="q"><div class="qb"><b>Nowe dema</b><span class="mono t3">6</span><span class="t3">·</span><span class="warn"><span class="mono">3</span> do potwierdzenia</span><span class="sp"></span>${ic('right')}</div><div class="ch"><h2>Nowe dema</h2><span class="mono t3">6</span><span class="info">i</span><span class="sp"></span><span class="t3 sm">dziś · vexi</span></div>
<div class="sec"><div class="st warn"><span class="dot"></span>Do potwierdzenia <span class="mono">3</span></div>
<div class="it"><div style="flex:1"><b>Mirage <span class="mono">13:8</span></b><div class="t3 sm">Kto tu jest rywalem?</div></div></div>
<div class="pick on"><span class="rad"></span><div style="min-width:0"><b>Klub 23</b> <span class="mono sm t2">2/5</span><div class="sm t2"><span class="kn">rurka, lolek</span>, makler, igla, tygrys</div></div></div>
<div class="pick"><span class="rad"></span><div style="min-width:0"><b>Druga drużyna</b><div class="sm t2">brzoza, klon, wierzba, sosna, jawor</div></div></div>
<div class="act"><span class="btn pri">Przypisz do Klub 23</span><span class="btn">Pomiń</span></div>
<div class="it" style="margin-top:12px;padding-top:12px;border-top:1px solid var(--divider)"><div style="flex:1;min-width:0"><div class="row" style="gap:8px"><b>Nowa drużyna</b>${maps([['ancient',2]])}</div><div class="t3 sm tr">kosa, plama, drut, limonka, bursztyn</div></div><span class="btn">${ic('plus')}Rywal</span></div></div>
<div class="sec"><div class="st good"><span class="dot"></span>Dodane same <span class="mono">2</span></div>${au('mirage','9:13','Team Orka','Nocna Zmiana')}${au('nuke','11:13','Team Orka','jeleń, los…')}</div>
<div class="sec"><div class="it" style="padding:0"><div style="flex:1"><div class="row"><b>Analizuje się</b><span class="sp"></span><span class="mono sm t2">62%</span></div><div class="bar" style="margin-top:6px"><i style="width:62%"></i></div></div></div></div>
</div></div>`,{tab:'Rywale',right:`<span class="btn cta">${ic('up')}Wgraj dema</span>`});
const Q=document.getElementById('q');Q.querySelector('.qb').onclick=()=>Q.classList.toggle('open');
