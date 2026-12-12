const escapeHtml = value => String(value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fields = [
  ["first","Prénom","given-name"],["last","Nom","family-name"],["shop","Nom du commerce","organization"],
  ["country","Pays","country-name"],["phone","Téléphone","tel"],["activity","Type de commerce","off"]
];
function page(title,body,status=200){
  return new Response(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title} · DJASSA 360</title><link rel="stylesheet" href="/accueil.css"><link rel="icon" href="/icone-verte.svg" type="image/svg+xml"><link rel="stylesheet" href="/juridique.css"></head><body><header><div class="wrap bar"><a class="brand" href="/"><img class="brand-logo" src="/djassa-vert.svg" alt="DJASSA 360"></a><a href="/">Accueil</a></div></header><main class="wrap"><section class="account-card"><h1>${title}</h1>${body}</section></main></body></html>`,{status,headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"private, no-store"}});
}
const redirect = path => new Response(null,{status:303,headers:{Location:path,"Cache-Control":"no-store"}});
function productForm(values = {}, message = "") {
  const input = (name, label, attributes) => `<label>${label}<input required name="${name}" ${attributes} value="${escapeHtml(values[name] ?? "")}"></label>`;
  return page("Ajouter un produit", `<p><a href="/catalogue">Mon catalogue</a></p>${message ? `<p role="alert">${message}</p>` : ""}<form method="post" action="/catalogue/nouveau">
    <product-barcode value="${escapeHtml(values.barcode||'')}"></product-barcode><script defer src="/product-barcode.js"></script>
    ${input("name", "Nom du produit", 'maxlength="100" autofocus')}
    ${input("price", "Prix de vente en FCFA", 'type="number" min="1" max="99999999" step="1"')}
    ${input("qty", "Quantité en stock", 'type="number" min="0" max="999999" step="1"')}
    <button class="cta">Enregistrer le produit</button></form>`, message ? 400 : 200);
}
function scannerPanel(mode){
  return `<section id="scanner" data-mode="${mode}"><form id="scan-input"><label>Code-barres<input name="code" maxlength="80" autocomplete="off" placeholder="Scanner ou saisir le code" required></label><button>Lire le code</button></form><button type="button" id="camera">Scanner avec la caméra</button><video hidden muted playsinline style="width:100%"></video><p role="status" id="scan-status"></p><form id="scan-product" hidden><label>Nom du produit<input name="name" maxlength="100" required></label><label>Prix fixé par le commerçant (FCFA)<input name="price" type="number" min="1" max="99999999" required></label><label>Stock disponible<input name="qty" type="number" min="0" max="999999" value="1" required></label><button>Enregistrer</button><button type="button" id="cancel-scan">Annuler</button></form><div id="scan-cart"></div></section><script defer src="/scanner.js"></script>`;
}
async function scanApi(request,bucket,id,url){
  const prefix="produits/"+encodeURIComponent(id)+"/code-";
  const cartKey="paniers/"+encodeURIComponent(id);
  const reply=(data,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"no-store"}});
  if(request.method==="GET" && !url.searchParams.has("code"))return reply((await (await bucket.get(cartKey))?.json())||[]);
  const code=url.searchParams.get("code")||"";
  if(!/^[A-Za-z0-9._ +:\/-]{1,80}$/.test(code))return reply({error:"Code-barres invalide."},400);
  const key=prefix+encodeURIComponent(code);
  let p=await (await bucket.get(key))?.json();
  if(request.method==="GET")return reply(p||null);
  if(request.method!=="POST"||request.headers.get("Origin")!==url.origin)return reply({error:"Requête refusée."},403);
  const data=await request.json().catch(()=>null);
  if(!data || typeof data.action!=="string")return reply({error:"Action de scan invalide."},400);
  if(data.action==="create"){
    const {name,price,qty}=data;
    if(typeof name!=="string"||!name.trim()||name.length>100||!Number.isSafeInteger(price)||price<1||price>99999999||!Number.isSafeInteger(qty)||qty<0||qty>999999)return reply({error:"Vérifiez le prix et le stock."},400);
    p={name:name.trim(),price,qty,barcode:code};
    const stored=await bucket.put(key,JSON.stringify(p),{onlyIf:{etagDoesNotMatch:"*"},customMetadata:{product:btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(p))))}});
    if(!stored)return reply({error:"Ce code est déjà enregistré. Scannez-le à nouveau."},409);
    return reply(p);
  }
  if(!p||!["add","remove"].includes(data.action))return reply({error:"Produit introuvable."},404);
  for(let retry=0;retry<5;retry++){
    const prev=await bucket.get(cartKey),items=prev?await prev.json():[];
    let line=items.find(l=>l.barcode===code);
    if(data.action==="add"){
      if((line?.count||0)>=p.qty)return reply({error:"Stock disponible atteint."},409);
      if(line)line.count++;else items.push({barcode:code,name:p.name,price:p.price,count:1});
    }else if(line){line.count--;if(!line.count)items.splice(items.indexOf(line),1)}
    if(await bucket.put(cartKey,JSON.stringify(items),{onlyIf:prev?{etagMatches:prev.etag}:{etagDoesNotMatch:"*"}}))return reply(items);
  }
  return reply({error:"Panier occupé. Recommencez le scan."},409);
}

async function catalogue(request, bucket, id, url) {
  const prefix = "produits/" + encodeURIComponent(id) + "/";
  if (url.pathname === "/catalogue/nouveau") {
    if (request.method === "GET") return productForm({qty: 0});
    if (request.method !== "POST") return new Response(null, {status: 405});
    if (request.headers.get("Origin") !== url.origin) return new Response(null, {status: 403});
    const form = await request.formData();
    const values = Object.fromEntries(["name", "price", "qty", "barcode"].map(k => [k, String(form.get(k) ?? "").trim()]));
    if (!values.name || values.name.length > 100 || !/^\d{1,8}$/.test(values.price) || Number(values.price) < 1 || !/^\d{1,6}$/.test(values.qty))
      return productForm(values, "Indiquez un nom, un prix entier positif et une quantité entière de zéro ou plus.");
    const product = {name: values.name, price: Number(values.price), qty: Number(values.qty)};
    if(values.barcode){
      if(!/^[A-Za-z0-9._ +:\/-]{1,80}$/.test(values.barcode))return productForm(values,"Code-barres invalide.");
      product.barcode=values.barcode;
    }
    const key = product.barcode ? prefix+"code-"+encodeURIComponent(product.barcode) : prefix + String(9999999999999 - Date.now()) + "-" + crypto.randomUUID();
    const saved=await bucket.put(key, JSON.stringify(product), {...(product.barcode?{onlyIf:{etagDoesNotMatch:"*"}}:{}),customMetadata: {product: btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(product))))}});
    if(!saved && product.barcode)return productForm(values,"Ce code-barres existe déjà dans votre catalogue.");
    return redirect("/catalogue?ajout=1");
  }
  if (request.method !== "GET") return new Response(null, {status: 405});
  const result = await bucket.list({prefix, limit: 50, cursor: url.searchParams.get("suite") || undefined, include: ["customMetadata"]});
  const rows = result.objects.map(object => {
    const product = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(object.customMetadata.product), c => c.charCodeAt(0))));
    return `<li><strong>${escapeHtml(product.name)}</strong><br>${product.price.toLocaleString("fr-FR")} FCFA · Stock : ${product.qty}</li>`;
  }).join("");
  return page("Mon catalogue", `<a href="/compte">Mon espace commerçant</a><p><a class="access" href="/catalogue/nouveau">Ajouter un produit</a> · <a href="/caisse">Ouvrir la caisse</a></p>
    ${url.searchParams.get("ajout") === "1" ? '<p role="status">Produit enregistré.</p>' : ''}
    ${scannerPanel("catalogue")}
    ${rows ? `<ul class="product-list">${rows}</ul>` : "<p>Votre catalogue est vide.</p>"}
    ${result.truncated ? `<a href="/catalogue?suite=${encodeURIComponent(result.cursor)}">Produits suivants</a>` : ""}`);
}
const offers = new Map([
  ["debutant", {name:"Débutant", price:2500}],
  ["boutique", {name:"Boutique", price:5000}],
  ["superette", {name:"Supérette", price:15000}]
]);

async function checkout(request, env, id, url) {
  const slug = url.searchParams.get("offre");
  const offer = offers.get(slug);
  if (!offer) return redirect("/abonnements.html");
  if (!["GET","POST"].includes(request.method)) return new Response(null,{status:405});
  const sandbox = env.KKIAPAY_MODE !== "live";
  const title = "Abonnement " + offer.name;
  const price = offer.price.toLocaleString("fr-FR") + " FCFA";
  const privateKey = env.KKIAPAY_PRIVATE_KEY || env["Private Api Key"];
  const secretKey = env.KKIAPAY_SECRET_KEY || env["Secret"];
  if (!env.KKIAPAY_PUBLIC_KEY || !privateKey || !secretKey)
    return page(title, `<p>${price} pour un mois.</p><p>Le paiement KKiaPay sera disponible après la configuration du compte marchand.</p><a href="/abonnements.html">Revoir les abonnements</a>`);
  const key = "abonnements/" + (sandbox ? "test/" : "live/") + encodeURIComponent(id) + ".json";
  const obj = await env.BUCKET.get(key);
  let order = obj && await obj.json();
  if (order?.paidUntil > Date.now()) return page(sandbox ? "Simulation confirmée" : "Abonnement actif", `<p>Formule ${offers.get(order.slug).name} jusqu’au ${new Date(order.paidUntil).toLocaleDateString("fr-FR")}.</p><a href="/compte">Mon espace commerçant</a>`);
  const salesVersion=(await editions(env.BUCKET,"cgv")).versions.at(-1).number;
  const agreementKey="juridique/cgv/"+encodeURIComponent(id)+"/"+salesVersion;
  if(request.method==="POST" && url.searchParams.has("accord")){
    if(request.headers.get("Origin")!==url.origin)return new Response(null,{status:403});
    if(!await acceptTerms(env,id,["cgv"],await request.formData()))return page("Conditions actualisées",'<a href="/paiement?offre='+slug+'">Relire les conditions</a>',409);
    await env.BUCKET.put(agreementKey,JSON.stringify({date:new Date().toISOString()}));
    return redirect("/paiement?offre="+slug);
  }
  if(request.method==="GET" && !await env.BUCKET.head(agreementKey))
    return page(title,`<p>${price} pour un mois.</p><form method="post" action="/paiement?offre=${slug}&amp;accord=1">${await termsFields(env,["cgv"])}<button class="cta">Continuer vers le paiement</button></form>`);
  if (request.method === "POST") {
    if (request.headers.get("Origin") !== url.origin) return new Response(null,{status:403});
    const form = await request.formData();
    const tx = String(form.get("transaction") || "").trim();
    if (!order || order.paidUntil || form.get("reference") !== order.reference || !/^[\w-]{1,128}$/.test(tx))
      return page(title,"<p>Vérifiez la référence de transaction puis réessayez.</p>",400);
    const host = sandbox ? "https://api-sandbox.kkiapay.me" : "https://api.kkiapay.me";
    let payment;
    try {
      const response = await fetch(host + "/api/v1/transactions/status", {method:"POST",redirect:"error",headers:{
        "Content-Type":"application/json","Accept":"application/json","X-API-KEY":env.KKIAPAY_PUBLIC_KEY,
        "X-PRIVATE-KEY":privateKey,"X-SECRET-KEY":secretKey
      },body:JSON.stringify({transactionId:tx})});
      if (response.ok) payment = await response.json();
    } catch {}
    if (payment?.status !== "SUCCESS" || Number(payment.amount) !== offer.price ||
        (payment.partnerId !== order.reference + "-" + slug && payment.stateData !== order.reference + "-" + slug) ||
        (payment.currency && payment.currency !== "XOF"))
      return page(title,`<p>Le paiement reste à confirmer. Conservez votre référence de transaction et vérifiez-la à nouveau avant tout autre paiement.</p><a href="${escapeHtml(url.pathname+url.search)}">Revenir à la vérification</a>`,409);
    const end = new Date();
    const day = end.getUTCDate();
    end.setUTCDate(1); end.setUTCMonth(end.getUTCMonth()+2); end.setUTCDate(0); end.setUTCDate(Math.min(day,end.getUTCDate()));
    await env.BUCKET.put(key,JSON.stringify({...order,slug,transaction:tx,paidUntil:+end}),{onlyIf:{etagMatches:obj.etag}});
    return redirect(url.pathname + url.search);
  }
  if (!order || order.paidUntil) {
    order = {reference:crypto.randomUUID(),slug};
    const written = await env.BUCKET.put(key, JSON.stringify(order), {onlyIf:obj ? {etagMatches:obj.etag} : {etagDoesNotMatch:"*"}});
    if (!written) return redirect(url.pathname+url.search);
  }
  // Keep each plan's pending reference stable when a merchant compares offers.
  const reference = order.reference + "-" + slug;
  const formReference = order.reference;
  return page(title,`<p>${price} pour un mois. Renouvellement manuel.</p>${sandbox ? "<p>Mode test KKiaPay</p>" : ""}
    <button class="cta" id="start" data-amount="${offer.price}" data-key="${escapeHtml(env.KKIAPAY_PUBLIC_KEY)}" data-order="${reference}" data-test="${sandbox}">Payer avec KKiaPay</button>
    <p id="feedback" role="status"></p><details><summary>Vérifier un paiement déjà effectué</summary><form method="post" id="verify">
    <input type="hidden" name="reference" value="${formReference}"><label>Référence de transaction KKiaPay<input name="transaction" required maxlength="128"></label><button>Vérifier le paiement</button></form></details>
    <script src="https://cdn.kkiapay.me/k.js"></script><script src="/paiement.js"></script>`);
}

const validDay = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0,10) === d;
async function treasuryApi(request, bucket, id, url) {
  const prefix = 'tresorerie/'+encodeURIComponent(id)+'/';
  if(request.method==='GET'){
    const from=url.searchParams.get('from'), to=url.searchParams.get('to');
    if(!validDay(from)||!validDay(to)||from>to||Date.parse(to)-Date.parse(from)>30*86400000) return new Response(null,{status:400});
    const months=[...new Set([from.slice(0,7),to.slice(0,7)])];
    const records=await Promise.all(months.map(m=>bucket.get(prefix+m)));
    const chunks=await Promise.all(records.map(r=>r?r.json():[]));
    return Response.json(chunks.flat().filter(e=>e.day>=from && e.day<=to),{headers:{'Cache-Control':'private, no-store'}});
  }
  if(request.method!=='POST')return new Response(null,{status:405});
  if(request.headers.get('Origin')!==url.origin)return new Response(null,{status:403});
  let e;try{e=await request.json()}catch{return new Response(null,{status:400})}
  if(!e || !validDay(e.day) || !/^[a-f0-9-]{36}$/.test(e.id) || !['expense','income','opening'].includes(e.type) ||
    !['Espèces','Wave','Orange Money','MTN MoMo'].includes(e.method) || (e.type==='opening' && e.method!=='Espèces') ||
    !Number.isSafeInteger(e.amount)||e.amount<(e.type==='opening'?0:1)||e.amount>999999999 ||
    typeof e.label!=='string'||e.label.length>120||typeof e.category!=='string'||e.category.length>80 ||
    (e.type==='expense' && !e.category.trim()))return new Response(null,{status:400});
  const key=prefix+e.day.slice(0,7);
  for(let i=0;i<5;i++){
    const obj=await bucket.get(key), rows=obj?await obj.json():[];
    if(rows.some(existing=>existing.id===e.id))return new Response(null,{status:204});
    const next=rows.filter(existing=>!(e.type==='opening' && existing.day===e.day && existing.type==='opening'));
    const {day,type,amount,method,label,category}=e;
    next.push({id:e.id,day,type,amount,method,label,category});
    if(await bucket.put(key,JSON.stringify(next),{onlyIf:obj?{etagMatches:obj.etag}:{etagDoesNotMatch:'*'}}))return new Response(null,{status:204});
  }
  return new Response(null,{status:409});
}

/* LEGAL_MODULE */
export default {async fetch(request,env){
  const url=new URL(request.url),path=url.pathname;
  if(path.startsWith("/juridique/") || path==="/admin/juridique")return legalRoute(request,env,url);
  if(path==="/connexion" || path==="/creer-un-compte"){
    if(request.method!=="GET")return new Response(null,{status:405});
    const signup=path==="/creer-un-compte", destination=signup?"/inscription":"/compte";
    if(request.headers.get("oai-authenticated-user-id"))return redirect(destination);
    const title=signup?"Créer un compte commerçant":"Se connecter à DJASSA 360";
    const intro=signup?"Identifiez-vous avec ChatGPT, puis renseignez le nom et les coordonnées de votre commerce.":"Utilisez le compte ChatGPT associé à votre commerce pour retrouver votre caisse et votre catalogue.";
    return page(title,`<p>${intro}</p><p><a class="cta" target="_top" href="/signin-with-chatgpt?return_to=${encodeURIComponent(destination)}">Continuer avec ChatGPT</a></p><p>${signup?'<a href="/connexion">Déjà inscrit ? Se connecter</a>':'<a href="/creer-un-compte">Créer un compte commerçant</a>'}</p>`);
  }
  const isCatalogue = ["/catalogue","/catalogue/nouveau","/caisse","/api/scan"].includes(path);
  const finance = path==="/tresorerie" || path==="/api/tresorerie";
  if(!finance && path!=="/paiement" && !isCatalogue && !["/compte","/inscription"].includes(path))return staticAsset(path,request.method);
  const id=request.headers.get("oai-authenticated-user-id");
  if(!id)return redirect("/signin-with-chatgpt?return_to="+encodeURIComponent(path+url.search));
  const key="comptes/"+encodeURIComponent(id)+".json";
  const email=escapeHtml(request.headers.get("oai-authenticated-user-email")||"");
  if(path==="/paiement") return checkout(request,env,id,url);
  if(finance){
    if(!await env.BUCKET.head(key))return redirect("/inscription");
    if(path==="/api/tresorerie")return treasuryApi(request, env.BUCKET, id, url);
    return page("Tableau de bord", '<a href="/compte">Mon espace commerçant</a><link rel="stylesheet" href="/tresorerie.css"><section id="treasury"></section><script src="/partager-ticket.js"></script><script src="/tresorerie.js"></script>');
  }
  if(isCatalogue){
    if(!await env.BUCKET.head(key))return redirect("/inscription");
    if(path==="/api/scan")return scanApi(request,env.BUCKET,id,url);
    if(path==="/caisse")return page("Caisse",'<a href="/catalogue">Mon catalogue</a>'+scannerPanel("cash"));
    return catalogue(request, env.BUCKET, id, url);
  }
  if(request.method==="POST"){
    if(path!=="/inscription" || request.headers.get("Origin")!==url.origin)return new Response(null,{status:403});
    const form=await request.formData(), profile={};
    for(const [name,label] of fields){
      const value=form.get(name);
      if(typeof value!=="string" || !value.trim() || value.length>150)return page("Inscription incomplète",`<p>Vérifiez le champ « ${label} ».</p><a href="/inscription">Revenir au formulaire</a>`,400);
      profile[name]=value.trim();
    }
    if(!await acceptTerms(env,id,["cgu","confidentialite"],form))return page("Accords à vérifier",'<p>Consultez les documents à jour puis confirmez votre choix.</p><a href="/inscription">Revenir à l’inscription</a>',400);
    await env.BUCKET.put(key,JSON.stringify(profile),{onlyIf:{etagDoesNotMatch:"*"}});
    return redirect("/compte");
  }
  if(request.method!=="GET")return new Response(null,{status:405});
  const record=await env.BUCKET.get(key);
  if(!record && path==="/compte")return redirect("/inscription");
  if(record && path==="/inscription")return redirect("/compte");
  if(!record)return page("Créer un compte",`<p>Votre connexion ChatGPT est associée à ${email}. Renseignez votre commerce pour ouvrir votre espace DJASSA 360.</p><form method="post">${fields.map(([name,label,autocomplete])=>`<label>${label}<input required maxlength="150" name="${name}" autocomplete="${autocomplete}" type="${name==="phone"?"tel":"text"}"></label>`).join("")}${await termsFields(env,["cgu","confidentialite"])}<button class="cta">Créer mon compte</button></form>`);
  const profile=await record.json();
  return page("Mon espace commerçant",`<h2>${escapeHtml(profile.shop)}</h2><p>Bienvenue, ${escapeHtml(profile.first)}.</p>
    <nav class="merchant-actions" aria-label="Gestion du commerce"><a class="cta" href="/caisse">Ouvrir la caisse</a><a href="/catalogue/nouveau">Ajouter un produit</a><a href="/catalogue">Mon catalogue</a><a href="/tresorerie">Trésorerie</a></nav>
    <details class="profile-details"><summary>Coordonnées du commerce</summary><dl>${[["Activité",profile.activity],["Pays",profile.country],["Téléphone",profile.phone],["E-mail",email]].map(([label,v])=>`<dt><strong>${label}</strong></dt><dd>${label==="E-mail"?v:escapeHtml(v)}</dd>`).join("")}</dl></details>
    ${isLegalAdmin(request)?'<p><a href="/admin/juridique">Administration des documents juridiques</a></p>':""}<p><a href="/espace.html">Essayer la démo</a></p><a href="/signout-with-chatgpt?return_to=%2F" target="_top">Se déconnecter</a>`);
}};
