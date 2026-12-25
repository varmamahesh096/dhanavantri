const $=s=>document.querySelector(s),S=['New enquiry','Medical review','Visa in progress','Travel booked','Arrived','In treatment','Recovery','Returned to airport'];
let user=null,email='';
const page=()=>['patient','admin'].includes(location.hash.slice(1))?location.hash.slice(1):'home';
function row(t,cells,tag){const r=t.insertRow();cells.forEach(v=>{const c=document.createElement(tag||'td');c.append(v);r.append(c)})}
async function api(url,method='GET',body){
const r=await fetch('/api/'+url,{method,headers:{'Content-Type':'application/json'},body:body&&JSON.stringify(body)});
const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||'Request failed');return d}
async function show(){const h=page(),admin=!!user&&user.admin;$('nav a[href="#admin"]').hidden=!admin;document.querySelectorAll('main').forEach(m=>m.hidden=m.id!==h);
$('#auth').hidden=h==='home'||!!user;$('#who').hidden=h==='home'||!user;$('#wt').textContent=user?'Signed in as '+user.email:'';
$('#portal').hidden=!user;$('#dash').hidden=!admin;$('#mine').textContent='';$('#t').textContent='';
$('#sum').textContent=user&&!admin?'This account does not have admin access.':'';
if(!user||h==='home'||(h==='admin'&&!admin))return;
const data=await api('cases'+(h==='admin'?'?all=1':''));const t=$(h==='admin'?'#t':'#mine');t.textContent='';
if(h==='patient'){if(!data.length)row(t,['No cases yet. Send an enquiry to start.']);data.forEach(c=>row(t,['DV-'+c.id,c.treat,S[c.status]]));return}
$('#sum').textContent=data.length+' cases, '+data.filter(c=>c.visa).length+' need visa support';
row(t,['Case','Patient','Treatment','Travel date','Visa','Status'],'th');
data.forEach(c=>{const s=document.createElement('select');s.setAttribute('aria-label','Status for DV-'+c.id);s.style.minWidth='170px';S.forEach((n,i)=>s.add(new Option(n,i)));s.value=c.status;
s.onchange=()=>api('cases/'+c.id,'PATCH',{status:+s.value}).catch(e=>$('#sum').textContent='Status not saved: '+e.message);
row(t,['DV-'+c.id,c.name+', '+c.country+' ('+c.email+')',c.treat,c.travel_date||'Not set',c.visa?'Yes':'No',s])})}
async function load(){try{user=await api('me')}catch(e){user=null}await show()}
$('#send').onsubmit=async e=>{e.preventDefault();email=$('#em').value.trim();$('#am').textContent='Sending code...';
try{await api('otp','POST',{email});$('#ver').hidden=false;$('#am').textContent='Code sent to '+email+'.'}catch(x){$('#am').textContent=x.message}};
$('#ver').onsubmit=async e=>{e.preventDefault();try{await api('verify','POST',{email,code:$('#otp').value});$('#otp').value='';$('#ver').hidden=true;$('#am').textContent='';await load()}catch(x){$('#am').textContent=x.message}};
$('#out').onclick=async()=>{await api('logout','POST').catch(()=>{});await load()};
$('#f').onsubmit=async e=>{e.preventDefault();const f=e.target,o=Object.fromEntries(new FormData(f));
try{const d=await api('cases','POST',o);f.reset();await show();$('#msg').textContent='Enquiry sent. Your case number is DV-'+d.id+'.'}catch(x){$('#msg').textContent='Not sent: '+x.message}};
onhashchange=()=>{show();scrollTo(0,0)};load();
