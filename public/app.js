const $=s=>document.querySelector(s),fmt=n=>Math.round(n).toLocaleString('fr-FR'),esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const paths=['M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z','M3 5h3l3 11h10l2-8H7 M10 20h1m6 0h1','M3 6l9-4 9 4v12l-9 4-9-4z M3 6l9 5 9-5 M12 11v11','M5 3h14v18l-3-2-4 2-4-2-3 2z M8 8h8m-8 4h6','M3 19V5m0 14h18 M6 15l4-5 4 2 6-7','M3 7h18v13H3z M3 10h18m-6 6h3'];
const icon=i=>'<svg aria-hidden="true" class="icon" viewBox="0 0 24 24"><path d="'+paths[i]+'"/></svg>';
const tabs=['Tableau de bord','Caisse','Catalogue et stock','Historique des ventes','Rapports'];
const methods=['Espèces','Wave','Orange Money','MTN MoMo'],colors=['#12977d','#609fd7','#f2ac58','#a88fd1'];
const startProducts=[['Riz parfumé · 5 kg',4200,18],['Huile de palme · 1 L',1200,26],['Attiéké · sachet',500,60],['Banane plantain · tas',1000,25],['Jus de bissap · 1 L',1500,8],['Savon de Marseille',650,4],['Igname · kg',900,12],['Farine de manioc · kg',800,3]];
function seed(){let products=startProducts.map(([name,price,qty],i)=>({id:i+1,name,price,qty})),sales=[];for(let d=13;d>=0;d--)for(let j=0;j<[5,8,6,9,7,10,8][d%7];j++){let date=new Date();date.setDate(date.getDate()-d);date.setHours(8+j,12,0,0);if(date>Date.now())continue;let p=products[(d+j*3)%8],n=1+(d+j)%5;sales.push({id:'V-'+String(sales.length+1).padStart(4,'0'),t:+date,method:methods[[0,1,0,2,1,0,3][(j+d)%7]],total:p.price*n,lines:[{name:p.name,n,price:p.price}]})}return {products,sales}}
function storageWarning(message) {
  let notice = document.querySelector('#demo-storage-status');
  if (!notice) {
    notice = document.createElement('p');
    notice.id = 'demo-storage-status';
    notice.setAttribute('role','status');
    document.querySelector('#page').before(notice);
  }
  notice.textContent = message;
}
let canSave = true;
function loadDemo() {
  try {
    const raw = localStorage.getItem('jassa-demo-v1');
    if (raw === null) return seed();
    const data = JSON.parse(raw);
    if (Array.isArray(data?.products) && Array.isArray(data?.sales)) return data;
  } catch {}
  canSave = false;
  storageWarning('Données locales illisibles ou indisponibles. Cette démonstration sera temporaire.');
  return seed();
}
function save() {
  if (!canSave) return;
  try { localStorage.setItem('jassa-demo-v1', JSON.stringify(db)); }
  catch { storageWarning('Enregistrement local impossible. Les modifications restent disponibles dans cet onglet.'); }
}
let db=loadDemo(),view=0,days=7,cart={},q='';const sum=a=>a.reduce((s,x)=>s+x.total,0),money=n=>fmt(n)+' FCFA',date=t=>new Date(t).toLocaleDateString('fr-FR',{day:'2-digit',month:'short'}),totalCart=()=>db.products.reduce((s,p)=>s+(cart[p.id]||0)*p.price,0);
function period(){let t=new Date();t.setHours(0,0,0,0);t.setDate(t.getDate()-days+1);return db.sales.filter(x=>x.t>=+t)}
function navigate(i){view=i;q='';render()}function modal(html){$('#modal').innerHTML=html;if(!$('dialog').open)$('dialog').showModal()}
function table(headers,rows){return '<div class="scroll"><table><thead><tr>'+headers.map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'}
function receipts(s){return table(['Référence','Date','Paiement','Montant'],s.slice().reverse().map(x=>['<button class="link" onclick="receipt(\''+x.id+'\')">'+x.id+'</button>',date(x.t)+' · '+new Date(x.t).toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'}),x.method,'<b>'+money(x.total)+'</b>']))}
function receipt(id){let s=db.sales.find(x=>x.id===id);modal('<h2>Ticket '+s.id+'</h2><p>'+date(s.t)+' · '+s.method+' · Démonstration</p>'+s.lines.map(x=>'<div class="row item"><span>'+esc(x.name)+' × '+x.n+'</span><b>'+money(x.n*x.price)+'</b></div>').join('')+'<div class="balance">Total <b>'+money(s.total)+'</b></div>');
const texte=['DJASSA 360 · Ticket de démonstration '+s.id,
  new Date(s.t).toLocaleString('fr-FR'), ...s.lines.map(l=>l.name+' · '+l.n+' × '+money(l.price)+' = '+money(l.n*l.price)),
  'Total : '+money(s.total),'Règlement simulé : '+s.method].join('\n');
ajouterPartageTicket($('#modal'),texte);
}
function chart(s){let vals=Array.from({length:days},(_,i)=>{let t=new Date();t.setDate(t.getDate()-days+1+i);return {v:sum(s.filter(x=>new Date(x.t).toDateString()===t.toDateString())),label:date(t)}}),max=Math.max(1000,...vals.map(x=>x.v)),ceil=Math.ceil(max/4000)*4000,W=600,H=215,X=i=>52+i*535/(days-1),Y=v=>167-141*v/ceil,points=vals.map((x,i)=>X(i)+','+Y(x.v)).join(' ');
return '<svg class="chart" role="img" aria-label="Évolution quotidienne des ventes en FCFA" viewBox="0 0 '+W+' '+H+'"><defs><linearGradient id="fade" x2="0" y2="1"><stop stop-color="#36bb9c" stop-opacity=".32"/><stop offset="1" stop-color="#36bb9c" stop-opacity=".03"/></linearGradient></defs>'+[0,1,2,3,4].map(i=>'<path d="M52 '+Y(i*ceil/4)+'h535" stroke="#dce4e7" stroke-dasharray="4 5"/><text x="0" y="'+(Y(i*ceil/4)+4)+'" fill="#627184" font-size="13">'+fmt(i*ceil/4)+'</text>').join('')+'<polygon points="52,167 '+points+' 587,167" fill="url(#fade)"/><polyline fill="none" stroke="#0c9078" stroke-linejoin="round" stroke-width="3.5" points="'+points+'"/>'+vals.map((v,i)=>'<circle cx="'+X(i)+'" cy="'+Y(v.v)+'" r="3" fill="white" stroke="#0c9078" stroke-width="2"><title>'+v.label+' · '+money(v.v)+'</title></circle>'+((days===7||i%3===0)?'<text x="'+X(i)+'" y="195" text-anchor="middle" fill="#627184" font-size="13">'+v.label+'</text>':'')).join('')+'</svg>'}
function overview(){let s=period(),amount=sum(s),parts=methods.map(m=>sum(s.filter(x=>x.method===m))),offset=0,gradient=parts.map((n,i)=>{let a=offset;offset+=amount?100*n/amount:0;return colors[i]+' '+a+'% '+offset+'%'}).join(',');
return '<div class="kpis">'+[['Chiffre d’affaires',fmt(amount),'FCFA',4],['Ventes réalisées',s.length,'ventes',1],['Panier moyen',fmt(amount/(s.length||1)),'FCFA',5],['Stock faible',db.products.filter(p=>p.qty<=5).length,'produits',2]].map(([label,v,u,ic],i)=>'<div class="box metric"><span class="pill m'+i+'">'+icon(ic)+'</span><small>'+label+'</small><strong>'+v+' <em>'+u+'</em></strong></div>').join('')+'</div><div class="graphs"><div class="box"><div class="cardhead"><h2>Évolution des ventes</h2><select aria-label="Période des indicateurs" onchange="days=+this.value;render()"><option value="7">7 jours</option><option value="14" '+(days===14?'selected':'')+'>14 jours</option></select></div><small>Chiffre d’affaires en FCFA</small>'+chart(s)+'</div><div class="box"><h2>Moyens de paiement</h2><div class="ring" style="background:conic-gradient('+gradient+')"><div><b>'+s.length+'</b><small>ventes</small></div></div>'+methods.map((m,i)=>'<div class="legend"><span><i style="background:'+colors[i]+'"></i>'+m+'</span><b>'+fmt(100*parts[i]/(amount||1))+' %</b></div>').join('')+'</div></div>'}
function render(){let title=tabs[view];$('#crumb').textContent=title;$('nav').innerHTML=tabs.map((x,i)=>'<button class="'+(view===i?'on':'')+'" onclick="navigate('+i+')">'+icon(i)+x+'</button>').join('');
let subtitle=['Suivez l’activité de votre boutique en un coup d’œil.','Ajoutez les articles du client au panier.','Gérez vos produits, leurs prix et les quantités disponibles.','Retrouvez les tickets et le détail de chaque vente.','Analysez vos ventes sur la période choisie.'][view];
$('#page').innerHTML='<div class="title"><div><h1>'+title+'</h1><p>'+subtitle+'</p></div>'+([1,2].includes(view)?'<button class="primary" onclick="product()">Ajouter un produit</button>':view===0?'<button class="primary" onclick="navigate(1)">＋ Nouvelle vente</button>':'')+'</div>'+(view===0?overview()+'<section id="treasury" data-demo="true" class="box"></section><div class="box"><div class="cardhead"><h2>Dernières ventes</h2><button class="link" onclick="navigate(3)">Voir tout</button></div>'+receipts(db.sales.slice(-5))+'</div>':view===4?overview()+'<div class="box"><h2>Produits les plus vendus</h2>'+ranking()+'</div>':view===3?'<div class="box">'+receipts(db.sales)+'</div>':'<div class="box"><div class="toolbar"><input aria-label="Recherche produit" placeholder="Nom ou code-barres…" value="'+esc(q)+'" oninput="q=this.value;list()"></div><div id="list"></div></div>'+(view===1?'<div id="cart"></div>':''));if([1,2].includes(view)){
  list();
  const mode=view===1?'cash':'catalogue';
  document.querySelector('.toolbar').insertAdjacentHTML('beforebegin',`<section id="scanner" data-mode="${mode}"><form id="scan-input"><label>Code-barres<input name="code" maxlength="80" autocomplete="off" placeholder="Scanner ou saisir le code" required></label><button>Lire le code</button></form><button type="button" id="camera">Scanner avec la caméra</button><video hidden muted playsinline style="width:100%"></video><p role="status" id="scan-status"></p><form id="scan-product" hidden><label>Nom du produit<input name="name" maxlength="100" required></label><label>Prix fixé par le commerçant (FCFA)<input name="price" type="number" min="1" max="99999999" required></label><label>Stock disponible<input name="qty" type="number" min="0" max="999999" value="1" required></label><button>Enregistrer</button><button type="button" id="cancel-scan">Annuler</button></form><div id="scan-cart"></div></section>`);
  mountScanner($('#scanner'),demoScan);
}if(view===0)Treasury.mount()}
async function demoScan(code,data){
  const existing=db.products.find(p=>p.barcode===code);
  if(!data)return existing||null;
  if(data.action==='create'){
    if(existing)throw Error('Ce code est déjà enregistré.');
    const product={id:Date.now(),barcode:code,name:data.name.trim(),price:data.price,qty:data.qty};
    db.products.push(product);save();list();return product;
  }
  if(!existing || (cart[existing.id]||0)>=existing.qty)throw Error('Stock disponible atteint.');
  add(existing.id,1);return [];
}
function ranking(){let totals=Object.create(null);period().flatMap(s=>s.lines).forEach(l=>totals[l.name]=(totals[l.name]||0)+l.n);return table(['Produit','Quantité vendue'],Object.entries(totals).sort((a,b)=>b[1]-a[1]).map(([k,v])=>[esc(k),v]))}
function list(){let p=db.products.filter(p=>(p.name.toLocaleLowerCase().includes(q.trim().toLocaleLowerCase()) || (p.barcode||'').includes(q.trim())));$('#list').innerHTML=table(['Produit','Prix','Stock','Action'],p.map(x=>[esc(x.name),money(x.price),x.qty,view===1?'<button '+((cart[x.id]||0)>=x.qty?'disabled':'')+' onclick="add('+x.id+',1)">Ajouter</button>':'<button onclick="product('+x.id+')">Modifier</button>']));if(!p.length)$('#list').textContent='Aucun produit trouvé.';if(view===1)$('#cart').innerHTML='<div class="box" style="margin-top:16px"><h2>Panier</h2>'+db.products.filter(x=>cart[x.id]).map(x=>'<div class="row item"><span>'+esc(x.name)+' × '+cart[x.id]+'</span><button aria-label="Retirer une unité" onclick="add('+x.id+',-1)">−</button></div>').join('')+'<div class="row balance"><b>'+money(totalCart())+'</b><button class="primary" '+(!totalCart()?'disabled':'')+' onclick="pay()">Encaisser</button></div></div>'}
function add(id,n){let p=db.products.find(x=>x.id===id);cart[id]=Math.max(0,Math.min(p.qty,(cart[id]||0)+n));list()}
function product(id){let p=db.products.find(x=>x.id===id);modal('<h2>'+ (p?'Modifier le produit':'Ajouter un produit')+'</h2><form id="pf"><product-barcode value="'+esc(p?.barcode||'')+'"></product-barcode><label>Nom du produit<input required maxlength="100" name="name" value="'+esc(p?.name||'')+'"></label><label>Prix en FCFA<input required type="number" min="1" max="99999999" name="price" value="'+(p?.price||'')+'"></label><label>Quantité en stock<input required type="number" min="0" max="999999" name="qty" value="'+(p?.qty??0)+'"></label><button class="primary">Enregistrer</button></form>');$('#pf').onsubmit=e=>{e.preventDefault();let f=new FormData(e.target),v={id:id||Date.now(),barcode:f.get('barcode').trim(),name:f.get('name').trim(),price:+f.get('price'),qty:+f.get('qty')};if(!v.name)return;
if(v.barcode && db.products.some(x=>x.id!==id && x.barcode===v.barcode)){e.target.querySelector('[role=status]').textContent='Ce code-barres existe déjà.';return}
p?Object.assign(p,v):db.products.push(v);cart[v.id]=Math.min(v.qty,cart[v.id]||0);save();$('dialog').close();render()}}
function pay(){modal('<h2>Encaisser '+money(totalCart())+'</h2><p>Vente de démonstration enregistrée sur cet appareil.</p><label>Mode de paiement<select id="method">'+methods.map(m=>'<option>'+m+'</option>').join('')+'</select></label><button class="primary" onclick="finish()">Valider la vente de démonstration</button>')}
function finish(){if(!totalCart())return;let lines=db.products.filter(p=>cart[p.id]).map(p=>({name:p.name,n:cart[p.id],price:p.price})),s={id:'V-'+String(db.sales.length+1).padStart(4,'0'),t:Date.now(),method:$('#method').value,total:totalCart(),lines};db.products.forEach(p=>p.qty-=cart[p.id]||0);db.sales.push(s);save();cart={};render();receipt(s.id)}
render();
