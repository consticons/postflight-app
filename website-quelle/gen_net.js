// lays out the company once; positions are stored in src/netdata.js
const fs=require('fs');function rng(a){return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}const R=rng(+process.argv[2]||5);
// department | centre | main stations id:Name:kind | small stations
const D=`Marketing|330,250|camp:Campaign agent:a content:Content agent:a social:Social agent:a ads:Ads:s news:Newsletter:s aud:Audience:s|Brand book,Image library,Blog,Events,Keywords,Landing pages,Surveys,Click data
Customers|150,745|web:Website:p mail:Email:p calls:Calls:p|Chat window,Contact form,App
Sales|640,660|inbox:Inbox agent:a quote:Quote agent:a order:Order agent:a crm:CRM:s follow:Follow-up agent:a olist:Order list:s|Leads,Call notes,Catalogue,Templates,Pipeline,Discounts,Regions,Meeting notes
People|360,1150|hire:Hiring agent:a shift:Shift planner:a onb:Onboarding:s pay:Payroll:s time:Time tracking:s|Holidays,Training,Contracts HR,Sick leave,Job ads,Reviews
Legal|1010,235|contract:Contract agent:a sign:Signature:s terms:Terms:s arch:Archive:s|Clauses,Licences,Privacy,Deadlines,Partners,Disputes
Systems|1290,500|data:Data warehouse:s drive:Shared drive:s cal:Calendar:s chat:Team chat:s|Login,Backup,Alerts,Search index,Automations,Forms
Finance|1640,220|bill:Invoice agent:a paym:Payments:s books:Books:s budget:Budget:s fore:Forecast agent:a rep:Reports:s|Tax,Bank,Reminders,Expenses,Assets,Credit check,Cash plan,Audit
Management|2240,200|board:Board report:s dec:Decisions:p|Goals,Risks,Investors,Hiring plan,Strategy
Buying|960,1130|demand:Demand agent:a search:Supplier search:a porder:Purchase agent:a pcheck:Approvals:s|Offers,Frame contracts,Samples,Lead times,Minimum stock
Suppliers|1430,1210|supa:Supplier A:p supb:Supplier B:p supc:Supplier C:p|Factory,Raw material,Price updates,Portal
Warehouse|1350,850|stock:Stock agent:a pick:Picking agent:a plist:Pick list:s pack:Packing:s inv:Inventory:s goods:Goods in:s ret:Returns:s|Shelf plan,Scanner,Forklifts,Labels,Counting,Damages,Boxes
Delivery|1960,650|label:Shipping label:s route:Route agent:a tour:Tour plan:s carr:Carrier:p track:Tracking:s cust:Customs:s|Traffic,Weather,Drivers,Time slots,Fuel,Depots,Proof of delivery
Buyers|2450,560|buyer:Customer:p|Front door,Neighbour,Returns box,Rating
Support|2260,1060|ticket:Ticket agent:a refund:Refund agent:a qual:Quality agent:a help:Help pages:s|Complaints,Call centre,Replies,Warranty,Spare parts,Feedback,Escalation`.split('\n').map(l=>{const[n,c,m,s]=l.split('|');return{n,c:c.split(',').map(Number),m:m.match(/\w+:[^:]+:[asp]/g).map(q=>q.trim().split(':')),s:s.split(',')}});
const nodes=[],by={};D.forEach((d,di)=>{d.m.forEach(([id,name,k])=>nodes.push(by[id]={id,name,k,g:di,big:1}));d.s.forEach(n=>{const id=n.toLowerCase().replace(/[^a-z]/g,'');nodes.push(by[id]={id,name:n,k:'s',g:di,big:0})})});
const E=[],has=new Set(),add=(a,b)=>{if(!by[a]||!by[b])throw a+'>'+b;if(a!==b&&!has.has(a+b)&&!has.has(b+a)){has.add(a+b);E.push([a,b])}};
`content>camp aud>camp camp>ads camp>news camp>social web>inbox mail>inbox calls>crm inbox>crm inbox>quote catalogue>quote templates>quote discounts>quote crm>quote crm>follow follow>crm quote>order order>olist quote>contract terms>contract clauses>contract contract>sign sign>arch sign>bill olist>stock order>demand inv>stock stock>plist plist>pick goods>inv pick>pack ret>goods pack>label label>route traffic>route cust>route route>tour tour>carr carr>track carr>buyer track>buyer buyer>complaints buyer>ticket ticket>refund ticket>help help>qual refund>ret refund>paym bill>paym bill>books books>budget paym>fore budget>rep fore>board rep>board board>dec demand>porder search>porder porder>pcheck porder>supa porder>supb porder>supc supa>goods supb>goods supc>goods hire>onb onb>shift time>pay shift>pay shift>drivers order>data data>rep data>fore data>goals bill>reminders order>chat drive>templates drive>brandbook cal>meetingnotes cal>shift cal>timeslots pick>data track>data ticket>data creditcheck>contract order>creditcheck complaints>ticket feedback>qual qual>samples dec>goals dec>budget rating>feedback buyer>rating rep>investors budget>hiringplan`.split(' ').forEach(s=>add(...s.split('>')));
// small stations hang on their own department, some of them on others too
const UP=new Set('catalogue templates discounts leads callnotes regions meetingnotes clauses licences privacy partners traffic weather drivers depots fuel offers framecontracts samples search leadtimes chatwindow contactform app login backup automations forms searchindex hiringplan'.split(' '));
const pickr=a=>a[Math.floor(R()*a.length)];
nodes.filter(n=>!n.big).forEach(n=>{const own=nodes.filter(q=>q.big&&q.g===n.g),near=nodes.filter(q=>!q.big&&q.g===n.g&&q!==n);const feeds=UP.has(n.id)||[0,1,3].includes(n.g);for(let i=0;i<1+(R()<.75);i++){const q=pickr(own);feeds?add(n.id,q.id):add(q.id,n.id)}if(R()<.45){const q=pickr(near);if(!feeds||UP.has(q.id)||[0,1,3].includes(q.g))add(n.id,q.id)}});
const down=()=>{const s=new Set(['quote']);for(let c=1;c;){c=0;for(const[a,b]of E)if(s.has(a)&&!s.has(b)){s.add(b);c=1}}return s};
let S=down();const keep=new Set(nodes.filter(n=>!S.has(n.id)).map(n=>n.id));
// links across departments: never from a touched station into an untouched one, so a good third stays clean
let tries=0;for(let c=0;c<150&&tries<9000;tries++){const a=pickr(nodes),b=pickr(nodes);if(a.g===b.g)continue;const d=Math.hypot(D[a.g].c[0]-D[b.g].c[0],D[a.g].c[1]-D[b.g].c[1]);if(R()>Math.exp(-d/620))continue;if(!keep.has(a.id)&&keep.has(b.id))continue;if(b.id==='quote'||b.id==='inbox')continue;if(['order','olist','plist','pick','pack','label','route','tour','carr','buyer','ticket','stock'].includes(b.id)&&!keep.has(a.id))continue;const k=E.length;add(a.id,b.id);if(E.length>k)c++}
// force layout, wide stations keep more room
const W=2600,H=1400,font=17;nodes.forEach(n=>{const c=D[n.g].c;n.x=c[0]+(R()-.5)*320;n.y=c[1]+(R()-.5)*240;n.w=n.big?n.name.length*8.9+50:Math.max(34,n.name.length*6.5+8);n.h=n.big?42:40});
for(let it=0;it<1500;it++){const a=1-it/1500;for(const n of nodes){const c=D[n.g].c;n.vx=(c[0]-n.x)*.012*a;n.vy=(c[1]-n.y)*.017*a}
 for(const[p,q]of E){const A=by[p],B=by[q],dx=B.x-A.x,dy=B.y-A.y,d=Math.hypot(dx,dy)||1,L=A.g===B.g?130:260,f=(d-L)/d*(A.g===B.g?.02:.0025)*a;A.vx+=dx*f;A.vy+=dy*f;B.vx-=dx*f;B.vy-=dy*f}
 for(let i=0;i<nodes.length;i++)for(let j=i+1;j<nodes.length;j++){const A=nodes[i],B=nodes[j],dx=B.x-A.x||.01,dy=B.y-A.y||.01,d2=dx*dx+dy*dy;if(d2<48000){const f=460/d2*a;A.vx-=dx*f;A.vy-=dy*f;B.vx+=dx*f;B.vy+=dy*f}}
 for(const n of nodes){n.x+=Math.max(-14,Math.min(14,n.vx));n.y+=Math.max(-14,Math.min(14,n.vy))}
 for(let r=0;r<2;r++)for(let i=0;i<nodes.length;i++)for(let j=i+1;j<nodes.length;j++){const A=nodes[i],B=nodes[j],ox=(A.w+B.w)/2+16-Math.abs(B.x-A.x),oy=(A.h+B.h)/2+13-Math.abs(B.y-A.y);if(ox>0&&oy>0){if(ox<oy*1.6){const s=Math.sign(B.x-A.x||1)*ox*.26;A.x-=s;B.x+=s}else{const s=Math.sign(B.y-A.y||1)*oy*.26;A.y-=s;B.y+=s}}}
 for(const n of nodes){n.x=Math.max(90,Math.min(W-90,n.x));n.y=Math.max(60,Math.min(H-50,n.y))}}
S=down();const ix={};nodes.forEach((n,i)=>ix[n.id]=i);
fs.writeFileSync('src/netdata.js','const NETDATA={D:'+JSON.stringify(D.map(d=>d.n))+',N:'+JSON.stringify(nodes.map(n=>[n.id,n.name,n.k,n.g,n.big,Math.round(n.x),Math.round(n.y)]).map(a=>a.join('|')).join(';'))+',E:'+JSON.stringify(E.map(([a,b])=>ix[a]+'>'+ix[b]).join(' '))+'};\n');
console.log(nodes.length,'stations',E.length,'links',S.size,'touched');
