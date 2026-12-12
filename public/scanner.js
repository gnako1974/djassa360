async function mountScanner(root, api) {
  const find=s=>root.querySelector(s),field=find('[name=code]'),status=find('#scan-status'),form=find('#scan-product'),video=find('video'),camera=find('#camera');
  const cash=root.dataset.mode==='cash';
  let pending='',queue=Promise.resolve(),stream=null,opening=false;
  async function server(code,body){
    const res=await fetch('/api/scan'+(code?'?code='+encodeURIComponent(code):''),body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{});
    if(!res.headers.get('content-type')?.includes('application/json'))throw Error('Reconnectez-vous à votre compte.');
    const data=await res.json();if(!res.ok)throw Error(data.error||'Opération interrompue.');return data;
  }
  const call=api||server;
  function enqueue(fn){queue=queue.then(fn).catch(e=>status.textContent=e.message);return queue}
  function showCart(items){
    if(api)return;
    const box=find('#scan-cart');box.replaceChildren();let total=0;
    if(!items.length){const empty=document.createElement('p');empty.textContent='Panier vide. Scannez le premier article.';box.append(empty)}
    for(const l of items){const row=document.createElement('p'),remove=document.createElement('button');total+=l.price*l.count;row.textContent=l.name+' × '+l.count+' · '+(l.price*l.count).toLocaleString('fr-FR')+' FCFA ';remove.textContent='−';remove.ariaLabel='Retirer une unité de '+l.name;remove.onclick=()=>enqueue(async()=>showCart(await call(l.barcode,{action:'remove'})));row.append(remove);box.append(row)}
    const b=document.createElement('b');b.textContent='Total du panier · '+total.toLocaleString('fr-FR')+' FCFA';box.append(b);
  }
  function stop(){stream?.getTracks().forEach(t=>t.stop());stream=null;video.hidden=true;video.srcObject=null;camera.textContent='Scanner avec la caméra'}
  async function known(code,p){
    if(cash)showCart(await call(code,{action:'add'}));
    status.textContent=p.name+(cash?' ajouté au panier.':' figure dans votre catalogue.');
  }
  async function scan(code){
    if(!root.isConnected)return stop();
    if(pending){status.textContent='Terminez la fiche du produit en cours.';return}
    const p=await call(code);
    if(p)return known(code,p);
    stop();pending=code;form.hidden=false;form.elements.name.value='Article '+code;form.elements.price.focus();status.textContent='Nouveau code '+code+' · Fixez votre prix de vente.';
  }
  find('#scan-input').onsubmit=e=>{e.preventDefault();const code=field.value.trim();field.value='';if(code)enqueue(()=>scan(code))};
  function reset(){pending='';form.reset();form.hidden=true;field.focus()}
  find('#cancel-scan').onclick=()=>{reset();status.textContent='Saisie annulée.'};
  form.onsubmit=e=>{e.preventDefault();const code=pending;if(!code)return;const data={action:'create',name:form.elements.name.value,price:+form.elements.price.value,qty:+form.elements.qty.value};
    enqueue(async()=>{if(pending!==code)return;const p=await call(code,data);reset();if (cash && p.qty === 0) {
      status.textContent = p.name + ' enregistré. Stock nul, ajout au panier impossible.';
    } else await known(code,p);
    if(!cash&&!api)location.assign('/catalogue?ajout=1')})};
  camera.onclick=async()=>{
    if(stream){stop();return}if(opening||pending)return;opening=true;
    try{
      if(!window.BarcodeDetector)throw Error('Caméra de scan indisponible sur ce navigateur. Utilisez un lecteur USB/Bluetooth ou saisissez le code.');
      const detector=new BarcodeDetector();
      if(!navigator.mediaDevices?.getUserMedia)throw Error('Caméra indisponible. Utilisez un lecteur ou saisissez le code.');
      stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}}});if(!root.isConnected){stop();return}video.srcObject=stream;video.hidden=false;await video.play();camera.textContent='Arrêter la caméra';
      let last='',empty=0;const active=stream;
      while(stream===active&&root.isConnected){const [hit]=await detector.detect(video);if(stream!==active||!root.isConnected)break;if(hit){empty=0;if(hit.rawValue!==last){last=hit.rawValue;await enqueue(()=>scan(last))}}else if(++empty>=3)last='';await new Promise(r=>setTimeout(r,140))}
      if(stream===active)stop();
    }catch(e){stop();status.textContent=e.message}finally{opening=false}
  };
  window.addEventListener('pagehide',stop,{once:true});
  if(cash&&!api)await enqueue(async()=>showCart(await call('')));
  if(matchMedia('(pointer: fine)').matches)field.focus({preventScroll:true});
}
const scannerRoot=document.querySelector('#scanner');
if(scannerRoot)mountScanner(scannerRoot);
