const contactMail="doukouainvestbuisness@gmail.com";
const wa="https://wa.me/2250757346635";
const legalDocs={
  "mentions-legales":["Mentions légales","DJASSA 360 est créé, édité et géré par Doukoua Invest Business, situé à Abidjan, Songon, Côte d’Ivoire.\n\nPour toute question relative à la publication du site, écrivez à l’éditeur aux coordonnées ci-dessous."],
  cgu:["Conditions générales d’utilisation","DJASSA 360 permet aux commerçants de gérer leur catalogue, leur panier et leur trésorerie. La démonstration utilise des données locales et des opérations simulées.\n\nChaque utilisateur veille à la confidentialité de son accès et à l’exactitude des produits, prix, stocks et mouvements qu’il saisit. Signalez à l’assistance toute opération que vous ne reconnaissez pas.\n\nUtilisez les espaces du service pour votre activité autorisée. Une écriture de caisse saisie manuellement ne constitue pas une confirmation de paiement par un opérateur."],
  cgv:["Conditions générales de vente","Les abonnements DJASSA 360 sont proposés en FCFA, pour une période mensuelle. Consultez la page Abonnements pour connaître le prix et la capacité du catalogue de chaque formule. La formule Entreprise fait l’objet d’un devis.\n\nAvant de régler, vérifiez la formule et le montant affichés. Lorsque KKiaPay est configuré, le service vérifie la transaction avant de confirmer l’activation. Un écran de simulation ne déclenche pas d’abonnement payant.\n\nLe renouvellement prévu est manuel. Pour toute question de facturation, de résiliation ou de remboursement, indiquez la formule et la référence de transaction au service d’assistance."],
  confidentialite:["Politique de confidentialité","Doukoua Invest Business utilise les informations de connexion et de profil pour identifier le commerçant et lui donner accès à son espace. Le catalogue, le panier, les mouvements financiers saisis et les références d’abonnement servent au fonctionnement des services choisis. Les versions des documents acceptés sont associées au compte.\n\nLa connexion utilise ChatGPT. Le paiement d’un abonnement peut faire intervenir KKiaPay. En suivant le lien WhatsApp, vous ouvrez un service tiers pour contacter l’éditeur.\n\nPour demander des informations sur vos données, leur rectification ou leur suppression, contactez l’éditeur et précisez l’adresse associée au compte. Le traitement peut nécessiter une vérification d’identité. Évitez de transmettre un mot de passe, un code Mobile Money ou des données bancaires par messagerie."],
  cookies:["Cookies et stockage local","La connexion repose sur les mécanismes de session de la plateforme. La caisse de démonstration conserve ses données dans le navigateur. Les préférences et l’historique de vos choix relatifs aux traceurs sont également enregistrés sur cet appareil.\n\nVous pouvez modifier votre choix ci-dessous. Aucun outil facultatif de mesure d’audience ou de publicité n’est activé par ce module. Effacer les données du site dans votre navigateur efface également les données locales de démonstration."],
  remboursement:["Politique de remboursement","Pour signaler un double débit, un montant erroné ou un abonnement non activé, communiquez la date, le montant, la formule et la référence de transaction. Si un paiement est en attente, vérifiez sa référence avant de tenter un nouveau règlement.\n\nL’éditeur examine les éléments transmis et vous informe des suites de la demande. L’envoi de la demande ne vaut pas confirmation de remboursement."],
  resiliation:["Résiliation de l’abonnement","Les formules mensuelles affichées prévoient un renouvellement manuel. Pour arrêter le renouvellement, vous pouvez vous abstenir de souscrire une nouvelle période. Pour une formule sur devis, consultez les conditions du devis accepté.\n\nPour une demande concernant la période en cours, contactez l’éditeur avec l’adresse de votre compte et la formule concernée."],
  suppression:["Suppression du compte","Envoyez une demande de suppression à l’éditeur depuis l’adresse associée à votre compte. Précisez le commerce concerné. L’assistance pourra vérifier votre identité et préciser les données concernées avant toute exécution. Cette page permet d’engager une demande auprès de l’assistance."],
  assistance:["Contact et assistance","Pour une question sur votre compte, un abonnement ou le fonctionnement de la caisse, contactez Doukoua Invest Business à Abidjan, Songon, Côte d’Ivoire. Pour le suivi d’un règlement, préparez sa date et sa référence."]
};
const legalKey=slug=>"juridique/documents/"+slug;
const legalContact='<address>Doukoua Invest Business · Abidjan, Songon, Côte d’Ivoire<br><a href="mailto:'+contactMail+'">'+contactMail+'</a><br><a href="'+wa+'">WhatsApp · +225 07 57 34 66 35</a></address>';
const legalFloat='<a class="wa-float" href="'+wa+'" aria-label="Contacter DJASSA 360 sur WhatsApp">WhatsApp</a>';
const isLegalAdmin=req=>Boolean(req.headers.get("oai-authenticated-user-id")) && req.headers.get("oai-authenticated-user-email")?.toLowerCase()===LEGAL_OWNER_EMAIL;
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
const LEGAL_OWNER_EMAIL="juniordoukoua@icloud.com";
