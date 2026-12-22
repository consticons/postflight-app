/* The company as a map of everything that hangs together. One drawing routine for the film and for the website. */
const NET=(()=>{
const CLR={bg:'#0c1018',land:'#151b2a',node:'#28324b',nl:'#42506f',txt:'#edf1f9',sub:'#8d9bb8',edge:'#34415f',red:'#ff4526',blue:'#2f62ff'},DEP=NETDATA.D;
const nodes=NETDATA.N.split(';').map((l,i)=>{const[id,name,k,g,big,x,y]=l.split('|');return{i,id,name,k,g:+g,big:+big,x:+x,y:+y,w:+big?name.length*8.5+42:18,h:+big?38:18,o:[],n:[]}}),by={};nodes.forEach(n=>by[n.id]=n);
const hash=i=>{const v=Math.sin(i*127.1+311.7)*43758.5453;return v-Math.floor(v)};
const edges=NETDATA.E.split(' ').map((s,i)=>{const[a,b]=s.split('>').map(k=>nodes[+k]),dx=b.x-a.x,dy=b.y-a.y,L=Math.hypot(dx,dy),c=(hash(i)-.5)*.42*Math.min(1,320/L+.35),e={i,a,b,x:(a.x+b.x)/2-dy*c,y:(a.y+b.y)/2+dx*c,len:L*(1+c*c*.7),maj:a.big&&b.big};a.o.push(e);b.n.push(e);return e});
nodes.forEach(n=>n.d=-1);by.quote.d=0;for(let q=[by.quote];q.length;){const n=q.shift();n.o.forEach(e=>{if(e.b.d<0){e.b.d=n.d+1;q.push(e.b)}})}
const PATH='ticket buyer carr tour route label pack pick plist stock olist order quote'.split(' ').map(k=>by[k]),pe=PATH.slice(1).map((n,i)=>edges.find(e=>e.a===n&&e.b===PATH[i]));PATH.forEach((n,i)=>n.p=i);pe.forEach((e,i)=>e.hop=i);
/* far = how early a station is ruled out when the search runs back from the complaint */
const mx=Math.max(...nodes.map(n=>n.d)),hit=nodes.filter(n=>n.d>=0);hit.sort((a,b)=>(b.x+hash(b.i)*260)-(a.x+hash(a.i)*260)).forEach((n,i)=>n.far=i/hit.length);by.quote.far=2;PATH.forEach((n,i)=>{if(i<PATH.length-1)n.far=i/(PATH.length-1)});
const at=(e,u)=>{const v=1-u;return[v*v*e.a.x+2*v*u*e.x+u*u*e.b.x,v*v*e.a.y+2*v*u*e.y+u*u*e.b.y]};
const c01=x=>x<0?0:x>1?1:x,hx=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)),cc={},mixc=(a,b,t)=>{const A=cc[a]||(cc[a]=hx(a)),B=cc[b]||(cc[b]=hx(b));return`rgb(${A.map((v,i)=>Math.round(v+(B[i]-v)*t)).join()})`};
function line(x,e,u0,u1){x.beginPath();if(u0<=0&&u1>=1){x.moveTo(e.a.x,e.a.y);x.quadraticCurveTo(e.x,e.y,e.b.x,e.b.y);return}const n=18;for(let i=0;i<=n;i++){const p=at(e,u0+(u1-u0)*i/n);i?x.lineTo(...p):x.moveTo(...p)}}
/* the departments are countries: a hull around their stations */
const lands=DEP.map((name,g)=>{const N=nodes.filter(n=>n.g===g),P=[];N.forEach(n=>{for(const s of[-1,1])P.push([n.x+s*(n.big?n.w/2-10:16),n.y])});P.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);const cr=(o,a,b)=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]),half=Q=>{const h=[];for(const p of Q){while(h.length>1&&cr(h[h.length-2],h[h.length-1],p)<=0)h.pop();h.push(p)}h.pop();return h};
 const H=[...half(P),...half(P.slice().reverse())];return{name:name==='Buyers'?'Customers':name,g,H,x:N.reduce((a,n)=>a+n.x,0)/N.length,y:Math.min(...N.map(n=>n.y))}});
function glyph(x,k,X,Y,c){x.fillStyle=x.strokeStyle=c;x.lineWidth=2;if(k==='a'){x.beginPath();x.arc(X,Y-3,5.8,.75*Math.PI,.25*Math.PI);x.lineTo(X,Y+9);x.closePath();x.fill()}
 else if(k==='s'){x.beginPath();x.ellipse(X,Y-5,6,2.6,0,0,7);x.moveTo(X-6,Y-5);x.lineTo(X-6,Y+5);x.ellipse(X,Y+5,6,2.6,0,Math.PI,0,true);x.lineTo(X+6,Y-5);x.stroke()}
 else{x.beginPath();x.arc(X,Y-3.5,3.6,0,7);x.moveTo(X-6.5,Y+7.5);x.arc(X,Y+7.5,6.500,Math.PI,0);x.stroke()}}
/* s: {w,h,cx,cy,z,t, lands,show(n),bad(n),ok(n),run(n),pulse(n),edge(e),scan(e),dim,trace,traceA,flow,small} */
function draw(x,s){const{w,h,z,t}=s,S=v=>v===undefined?1:v,ox=w/2+(s.ox||0),oy=h/2+(s.oy||0),L=s.cx-ox/z-120,R=s.cx+(w-ox)/z+120,T=s.cy-oy/z-90,B=s.cy+(h-oy)/z+90,vis=(X,Y)=>X>L&&X<R&&Y>T&&Y<B;
 x.save();x.translate(ox,oy);x.scale(z,z);x.translate(-s.cx,-s.cy);x.lineJoin=x.lineCap='round';const tr=s.trace===undefined?-1:s.trace,dim=s.dim||0,bad=s.bad||(()=>0),ok=s.ok||(()=>0),tA=S(s.traceA);
 const la=S(s.lands);if(la>0){for(const l of lands){x.globalAlpha=la;x.fillStyle=x.strokeStyle=CLR.land;x.lineWidth=84;x.beginPath();l.H.forEach((p,i)=>i?x.lineTo(...p):x.moveTo(...p));x.closePath();x.stroke();x.fill()}
  for(const l of lands){x.globalAlpha=la*.5*(1-dim*.4);x.fillStyle='#5d6d92';x.font='600 46px "Barlow Condensed"';x.textAlign='center';x.textBaseline='alphabetic';x.fillText(l.name,l.x,l.y-26)}}
 for(const e of edges){const k=s.edge?s.edge(e):1;if(k<=0)continue;if(Math.max(e.a.x,e.b.x)<L||Math.min(e.a.x,e.b.x)>R||Math.max(e.a.y,e.b.y)<T||Math.min(e.a.y,e.b.y)>B)continue;const b=Math.min(bad(e.a),bad(e.b)),o=Math.min(ok(e.a),ok(e.b)),hot=Math.max(b,o);
  x.globalAlpha=(e.maj?.95:.7)*(1-dim*(b>.5?.45:.6));x.lineWidth=Math.max(1/z,(e.maj?2.3:1.5)+hot*.7);x.strokeStyle=o>0?mixc(b>0?CLR.red:CLR.edge,CLR.blue,o):mixc(s.edgeC||CLR.edge,CLR.red,b);line(x,e,0,k);x.stroke();
  if(s.flow&&k>=1){const n=Math.max(1,Math.round(e.len/150)),v=60/e.len;x.fillStyle=o>.5?'#b9caff':b>.5?'#ffc0b3':'#7f8fb3';for(let i=0;i<n;i++){const u=((t*v+i/n+hash(e.i))%1+1)%1,[X,Y]=at(e,u);x.globalAlpha=s.flow*(1-dim*.75)*Math.min(1,u*8,(1-u)*8);x.fillRect(X-3,Y-3,6,6)}}}
 /* links that are being tested right now */
 if(s.scan)for(const e of edges){const q=s.scan(e);if(!q)continue;const[u,a]=q;if(a<=0)continue;x.globalAlpha=a;x.strokeStyle='#fff';x.lineWidth=2.6;line(x,e,1-u,Math.min(1,1-u+.75));x.stroke();const[X,Y]=at(e,1-u);x.fillStyle='#fff';x.beginPath();x.arc(X,Y,5,0,7);x.fill()}
 if(tr>0){x.globalAlpha=tA;x.strokeStyle='#fff';x.lineWidth=6.5;pe.forEach((e,i)=>{const k=c01(tr-i);if(k>0){line(x,e,1-k,1);x.stroke()}});if(tr<pe.length){const i=Math.floor(tr),[X,Y]=at(pe[i],1-c01(tr-i));x.fillStyle='#fff';x.beginPath();x.arc(X,Y,11,0,7);x.fill()}}
 for(const pass of[0,1])for(const n of nodes){if(n.big!==pass||!vis(n.x,n.y))continue;const a=S(s.show&&s.show(n));if(a<=0)continue;const b=bad(n),o=ok(n),on=tA>0&&n.p!==undefined&&tr>=n.p-.02&&tr>=0,pu=s.pulse?s.pulse(n):0,r=s.run?s.run(n):0,f=o>0?mixc(b>0?CLR.red:CLR.node,CLR.blue,o):mixc(CLR.node,CLR.red,b);
  x.globalAlpha=a*(1-dim*(on||b>.5?0:.5));
  if(!n.big){const q=8.5*(1+.5*pu)*(s.k||1);x.fillStyle=r>0&&r<1?CLR.blue:f;x.beginPath();x.arc(n.x,n.y,q,0,7);x.fill();if(!b&&!o){x.strokeStyle=CLR.nl;x.lineWidth=1.5;x.stroke()}const sm=S(s.small);if(sm>0){x.globalAlpha*=sm;x.fillStyle=b>.5?'#ffb7a8':o>.5?'#b9caff':CLR.sub;x.font='500 13px Barlow';x.textAlign='center';x.textBaseline='alphabetic';x.fillText(n.name,n.x,n.y+24)}continue}
  const k=(1+.09*pu)*(s.k||1),W=n.w*k,H=n.h*k,X=n.x-W/2,Y=n.y-H/2,lum=b*(1-o);
  if(on){x.save();x.globalAlpha*=tA;x.strokeStyle='#fff';x.lineWidth=4;x.beginPath();x.roundRect(X-5,Y-5,W+10,H+10,H/2+5);x.stroke();x.restore()}
  x.fillStyle=f;x.beginPath();x.roundRect(X,Y,W,H,H/2);x.fill();if(!b&&!o){x.strokeStyle=CLR.nl;x.lineWidth=1.6;x.stroke()}
  if(r>0&&r<1){x.save();x.beginPath();x.roundRect(X,Y,W,H,H/2);x.clip();x.fillStyle=CLR.blue;x.fillRect(X,Y,W*r,H);x.restore()}
  const c=lum>.55?'#250500':'#fff';if(k>1.2){x.save();x.translate(X+18*k,n.y);x.scale(k,k);glyph(x,n.k,0,0,c);x.restore()}else glyph(x,n.k,X+18*k,n.y,c);x.fillStyle=c;x.font=`600 ${17*k}px Barlow`;x.textAlign='left';x.textBaseline='middle';x.fillText(n.name,X+31*k,n.y+1,W-42*k)}
 x.globalAlpha=1;x.restore()}
return{nodes,edges,by,PATH,pe,hit,draw,at,c01,mixc,hash,CLR,mx,box:{cx:1300,cy:690,w:2600,h:1380}}})();
