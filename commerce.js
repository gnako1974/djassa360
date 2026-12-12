const escapeHtml = value => String(value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fields = [
  ["first","Prénom","given-name"],["last","Nom","family-name"],["shop","Nom du commerce","organization"],
  ["country","Pays","country-name"],["phone","Téléphone","tel"],["activity","Type de commerce","off"]
];
export function page(title,body,status=200){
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
    const confirmed=await env.BUCKET.put(key,JSON.stringify({...order,slug,transaction:tx,paidUntil:+end}),{onlyIf:{etagMatches:obj.etag}});
    if (!confirmed) return page(title,"<p>Vérifiez votre abonnement avant de renouveler le paiement.</p>",409);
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

const contactMail="doukouainvestbuisness@gmail.com";
const wa="https://wa.me/2250757346635";
const legalDocs={
  "mentions-legales":["Mentions légales","DJASSA 360 est créé, édité et géré par Doukoua Invest Business, situé à Abidjan, Songon, Côte d’Ivoire.\n\nPour toute question relative à la publication du site, écrivez à l’éditeur aux coordonnées ci-dessous."],
  cgu:["Conditions générales d’utilisation","DJASSA 360 permet aux commerçants de gérer leur catalogue, leur panier et leur trésorerie. La démonstration utilise des données locales et des opérations simulées.\n\nChaque utilisateur veille à la confidentialité de son accès et à l’exactitude des produits, prix, stocks et mouvements qu’il saisit. Signalez à l’assistance toute opération que vous ne reconnaissez pas.\n\nUtilisez les espaces du service pour votre activité autorisée. Une écriture de caisse saisie manuellement ne constitue pas une confirmation de paiement par un opérateur."],
  cgv:["Conditions générales de vente","Les abonnements DJASSA 360 sont proposés en FCFA, pour une période mensuelle. Consultez la page Abonnements pour connaître le prix et la capacité du catalogue de chaque formule. La formule Entreprise fait l’objet d’un devis.\n\nAvant de régler, vérifiez la formule et le montant affichés. Lorsque KKiaPay est configuré, le service vérifie la transaction avant de confirmer l’activation. Un écran de simulation ne déclenche pas d’abonnement payant.\n\nLe renouvellement prévu est manuel. Pour toute question de facturation, de résiliation ou de remboursement, indiquez la formule et la référence de transaction au service d’assistance."],
  confidentialite:["Politique de confidentialité","Doukoua Invest Business utilise les informations de connexion et de profil pour identifier le commerçant et lui donner accès à son espace. Le catalogue, le panier, les mouvements financiers saisis et les références d’abonnement servent au fonctionnement des services choisis. Les versions des documents acceptés sont associées au compte.\n\nLa connexion utilise une adresse e-mail et un mot de passe. Le paiement d’un abonnement peut faire intervenir KKiaPay. En suivant le lien WhatsApp, vous ouvrez un service tiers pour contacter l’éditeur.\n\nPour demander des informations sur vos données, leur rectification ou leur suppression, contactez l’éditeur et précisez l’adresse associée au compte. Le traitement peut nécessiter une vérification d’identité. Évitez de transmettre un mot de passe, un code Mobile Money ou des données bancaires par messagerie."],
  cookies:["Cookies et stockage local","La connexion repose sur un cookie de session sécurisé DJASSA 360. La caisse de démonstration conserve ses données dans le navigateur. Les préférences et l’historique de vos choix relatifs aux traceurs sont également enregistrés sur cet appareil.\n\nVous pouvez modifier votre choix ci-dessous. Aucun outil facultatif de mesure d’audience ou de publicité n’est activé par ce module. Effacer les données du site dans votre navigateur efface également les données locales de démonstration."],
  remboursement:["Politique de remboursement","Pour signaler un double débit, un montant erroné ou un abonnement non activé, communiquez la date, le montant, la formule et la référence de transaction. Si un paiement est en attente, vérifiez sa référence avant de tenter un nouveau règlement.\n\nL’éditeur examine les éléments transmis et vous informe des suites de la demande. L’envoi de la demande ne vaut pas confirmation de remboursement."],
  resiliation:["Résiliation de l’abonnement","Les formules mensuelles affichées prévoient un renouvellement manuel. Pour arrêter le renouvellement, vous pouvez vous abstenir de souscrire une nouvelle période. Pour une formule sur devis, consultez les conditions du devis accepté.\n\nPour une demande concernant la période en cours, contactez l’éditeur avec l’adresse de votre compte et la formule concernée."],
  suppression:["Suppression du compte","Envoyez une demande de suppression à l’éditeur depuis l’adresse associée à votre compte. Précisez le commerce concerné. L’assistance pourra vérifier votre identité et préciser les données concernées avant toute exécution. Cette page permet d’engager une demande auprès de l’assistance."],
  assistance:["Contact et assistance","Pour une question sur votre compte, un abonnement ou le fonctionnement de la caisse, contactez Doukoua Invest Business à Abidjan, Songon, Côte d’Ivoire. Pour le suivi d’un règlement, préparez sa date et sa référence."]
};
const legalKey=slug=>"juridique/documents/"+slug;
const legalContact='<address>Doukoua Invest Business · Abidjan, Songon, Côte d’Ivoire<br><a href="mailto:'+contactMail+'">'+contactMail+'</a><br><a href="'+wa+'">WhatsApp · +225 07 57 34 66 35</a></address>';
const legalFloat='<a class="wa-float" href="'+wa+'" aria-label="Contacter DJASSA 360 sur WhatsApp">WhatsApp</a>';
const isLegalAdmin=req=>req.headers.get("dj-admin")==="1";
async function editions(bucket,slug){
  const obj=await bucket.get(legalKey(slug));
  return {obj,versions:obj?await obj.json():[{number:1,date:"2026-12-10",text:legalDocs[slug][1]}]};
}
async function legalRoute(req,env,url){
  const admin=url.pathname==="/admin/juridique";
  if(admin&&!isLegalAdmin(req))return new Response("Accès réservé à l’éditeur.",{status:403});
  const slug=admin?url.searchParams.get("document"):url.pathname.slice(11);
  if(admin&&!slug&&req.method==="GET")return page("Administration juridique",Object.entries(legalDocs).map(([k,[t]])=>'<p><a href="?document='+k+'">'+t+'</a></p>').join(""));
  if(!Object.hasOwn(legalDocs,slug))return new Response(null,{status:404});
  const {obj,versions}=await editions(env.BUCKET,slug),last=versions.at(-1),title=legalDocs[slug][0];
  if(admin&&req.method==="POST"){
    if(req.headers.get("Origin")!==url.origin)return new Response(null,{status:403});
    const f=await req.formData(),body=String(f.get("text")||"").trim();
    if(!body||body.length>20000)return page("Texte invalide","<p>Saisissez de 1 à 20 000 caractères.</p>",400);
    if(Number(f.get("version"))!==last.number)return page("Document modifié","<p>Rechargez la dernière version avant de publier.</p>",409);
    const next={number:last.number+1,date:new Date().toISOString().slice(0,10),text:body};
    const ok=await env.BUCKET.put(legalKey(slug),JSON.stringify([...versions,next]),{onlyIf:obj?{etagMatches:obj.etag}:{etagDoesNotMatch:"*"}});
    return ok?redirect(url.pathname+url.search):page("Document modifié","<p>Rechargez la dernière version.</p>",409);
  }
  if(req.method!=="GET")return new Response(null,{status:405});
  if(admin)return page(title,`<a href="/admin/juridique">Tous les documents</a><p>Version publiée ${last.number}</p><form method="post"><input type="hidden" name="version" value="${last.number}"><label>Texte du document<textarea name="text" rows="16" maxlength="20000" required>${escapeHtml(last.text)}</textarea></label><button class="cta">Publier la modification</button></form><details><summary>Historique</summary>${versions.map(v=>`<p><a href="/juridique/${slug}?v=${v.number}">Version ${v.number} · ${v.date}</a></p>`).join("")}</details>`);
  const v=url.searchParams.has("v")?versions.find(x=>x.number===Number(url.searchParams.get("v"))):last;
  if(!v)return new Response(null,{status:404});
  return page(title,`<p>Version ${v.number} · ${v.date}</p>${v.text.split(/\n\s*\n/).map(x=>"<p>"+escapeHtml(x)+"</p>").join("")}${legalContact}${slug==="cookies"?'<div id="choices"><button data-choice="refus">Refuser les cookies facultatifs</button> <button data-choice="accord">Autoriser les cookies facultatifs</button><p role="status"></p><details><summary>Historique sur cet appareil</summary><ul></ul></details></div><script src="/choix-cookies.js"></script>':""}<p><a href="/abonnements.html">Tarifs des abonnements</a></p>${legalFloat}`);
}
async function termsFields(env,slugs){
  const links=await Promise.all(slugs.map(async slug=>{
    const v=(await editions(env.BUCKET,slug)).versions.at(-1).number;
    return `<label class="legal-check"><input type="checkbox" required name="accord-${slug}" value="${v}"><span>${slug==="confidentialite"?"J’ai lu la":"J’accepte les"} <a target="_blank" rel="noopener" href="/juridique/${slug}?v=${v}">${legalDocs[slug][0]}</a>.</span></label>`;
  }));return links.join("");
}
async function acceptTerms(env,id,slugs,form){
  const versions={};
  for(const slug of slugs){
    const v=(await editions(env.BUCKET,slug)).versions.at(-1).number;
    if(form.get("accord-"+slug)!==String(v))return false;
    versions[slug]=v;
  }
  await env.BUCKET.put("juridique/accords/"+encodeURIComponent(id)+"/"+crypto.randomUUID(),JSON.stringify({date:new Date().toISOString(),versions}));
  return true;
}


export async function handle(request,env){
  const url=new URL(request.url),path=url.pathname;
  if(path.startsWith("/juridique/") || path==="/admin/juridique")return legalRoute(request,env,url);
  const isCatalogue = ["/catalogue","/catalogue/nouveau","/caisse","/api/scan"].includes(path);
  const finance = path==="/tresorerie" || path==="/api/tresorerie";
  if(!finance && path!=="/paiement" && !isCatalogue && !["/compte","/inscription"].includes(path))return new Response("Page introuvable",{status:404});
  const id=request.headers.get("dj-user-id");
  if(!id)return redirect("/connexion?retour="+encodeURIComponent(path+url.search));
  const key="comptes/"+encodeURIComponent(id)+".json";
  const email=escapeHtml(request.headers.get("dj-user-email")||"");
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
  if(!record)return page("Créer un compte",`<p>Votre adresse de connexion est ${email}. Renseignez votre commerce pour ouvrir votre espace DJASSA 360.</p><form method="post">${fields.map(([name,label,autocomplete])=>`<label>${label}<input required maxlength="150" name="${name}" autocomplete="${autocomplete}" type="${name==="phone"?"tel":"text"}"></label>`).join("")}${await termsFields(env,["cgu","confidentialite"])}<button class="cta">Créer mon compte</button></form>`);
  const profile=await record.json();
  return page("Mon espace commerçant",`<h2>${escapeHtml(profile.shop)}</h2><p>Bienvenue, ${escapeHtml(profile.first)}.</p>
    <nav class="merchant-actions" aria-label="Gestion du commerce"><a class="cta" href="/caisse">Ouvrir la caisse</a><a href="/catalogue/nouveau">Ajouter un produit</a><a href="/catalogue">Mon catalogue</a><a href="/tresorerie">Trésorerie</a></nav>
    <details class="profile-details"><summary>Coordonnées du commerce</summary><dl>${[["Activité",profile.activity],["Pays",profile.country],["Téléphone",profile.phone],["E-mail",email]].map(([label,v])=>`<dt><strong>${label}</strong></dt><dd>${label==="E-mail"?v:escapeHtml(v)}</dd>`).join("")}</dl></details>
    ${isLegalAdmin(request)?'<p><a href="/admin/juridique">Administration des documents juridiques</a></p>':""}<p><a href="/espace.html">Essayer la démo</a></p><form method="post" action="/deconnexion"><button>Se déconnecter</button></form>`);
}
