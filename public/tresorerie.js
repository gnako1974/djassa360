const Treasury = (() => {
  const methods = ['Espèces','Wave','Orange Money','MTN MoMo'];
  const categories = ['Achats de marchandises','Transport','Loyer','Salaires','Eau et électricité','Fournitures','Autre'];
  const format = n => new Intl.NumberFormat('fr-FR').format(n) + ' FCFA';
  const iso = date => date.toISOString().slice(0,10);
  const escape = s => String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let day = iso(new Date()), mode = 'jour', generation = 0;
  function range() {
    const start = new Date(day+'T00:00:00Z'), end = new Date(start);
    if (mode === 'semaine') {
      start.setUTCDate(start.getUTCDate()-(start.getUTCDay()+6)%7);
      end.setTime(+start); end.setUTCDate(start.getUTCDate()+6);
    } else if (mode === 'mois') {
      start.setUTCDate(1); end.setUTCMonth(end.getUTCMonth()+1,0);
    }
    return [iso(start),iso(end)];
  }
  function report(rows, from, to) {
    const entries = rows.filter(r=>r.day>=from && r.day<=to).sort((a,b)=>a.day.localeCompare(b.day));
    const total = (list,type) => list.filter(r=>r.type===type).reduce((n,r)=>n+r.amount,0);
    const income = total(entries,'income'), expense = total(entries,'expense');
    const opening = entries.filter(r=>r.type==='opening').at(-1);
    const cash = opening && entries.filter(r=>r.day>=opening.day && r.method==='Espèces');
    return {entries,income,expense,opening,balance:opening ? opening.amount+total(cash,'income')-total(cash,'expense') : null};
  }
  async function mount() {
    const root=document.querySelector('#treasury');
    if (!root) return;
    const token=++generation, demo=root.dataset.demo==='true', [from,to]=range();
    const options = list=>list.map(x=>'<option>'+x+'</option>').join('');
    root.innerHTML=`<h2>Trésorerie</h2><div class="tr-controls"><label>Période<select id="tr-mode"><option value="jour">Jour</option><option value="semaine">Semaine</option><option value="mois">Mois</option></select></label><label>Date de référence<input id="tr-day" type="date" value="${day}" required></label></div><div id="tr-results" aria-live="polite">Chargement…</div>`;
    const period=root.querySelector('#tr-mode'), date=root.querySelector('#tr-day');
    period.value=mode; period.onchange=()=>{mode=period.value;mount()};
    date.onchange=()=>{if(date.value && date.validity.valid){day=date.value;mount()}};
    const results=root.querySelector('#tr-results');
    try {
      let rows;
      if(demo) {
        rows=[...(db.treasury || []),...db.sales.map(s=>({type:'income',amount:s.total,day:iso(new Date(s.t)),method:s.method,label:s.id}))];
      } else {
        const response=await fetch('/api/tresorerie?from='+from+'&to='+to);
        if (!response.ok) throw Error();
        rows=await response.json();
      }
      if(token!==generation || !root.isConnected) return;
      const r=report(rows,from,to);
      const short=d=>d.split('-').reverse().join('/');
      const metric=(label,value)=>`<div><small>${label}</small><strong>${value}</strong></div>`;
      results.innerHTML=`<p>Du ${short(from)} au ${short(to)} · heure d’Abidjan</p><div class="tr-metrics">
        ${metric('Encaissements',format(r.income))}${metric('Dépenses',format(r.expense))}${metric('Flux net',format(r.income-r.expense))}
        ${metric('Dernier fonds compté',r.opening?format(r.opening.amount):'Non renseigné')}${metric('Espèces attendues',r.balance===null?'À déterminer':format(r.balance))}</div>
        <p>${r.opening?'Solde espèces calculé depuis le fonds du '+short(r.opening.day)+'.':'Renseignez un fonds de caisse dans la période pour calculer les espèces attendues.'}</p>
        <details><summary>Détail par moyen de paiement</summary>${methods.map(m=>{const x=r.entries.filter(e=>e.method===m),sum=t=>x.filter(e=>e.type===t).reduce((n,e)=>n+e.amount,0);return `<p><b>${m}</b> · Entrées ${format(sum('income'))} · Dépenses ${format(sum('expense'))}</p>`}).join('')}</details>
        <h3>Saisir une opération</h3><form id="tr-form"><div class="tr-controls"><label>Opération<select name="type"><option value="expense">Dépense</option><option value="opening">Fonds de caisse à l’ouverture</option>${demo?'':'<option value="income">Encaissement</option>'}</select></label><label>Date<input type="date" name="day" required value="${day}"></label>
        <label>Montant en FCFA<input name="amount" type="number" step="1" min="1" max="999999999" required></label><label>Moyen de paiement<select name="method">${options(methods)}</select></label><label>Catégorie<select name="category">${options(categories)}</select></label><label>Libellé<input name="label" maxlength="120" placeholder="Ex. Livraison de marchandises"></label></div><button class="primary" type="submit">Enregistrer</button><span role="alert"></span></form>
        <details><summary>Journal des opérations (${r.entries.length})</summary>${r.entries.slice().reverse().map((e,index)=>`<p><b>${short(e.day)} · ${e.type==='opening'?'Fonds de caisse':e.type==='income'?'Encaissement':escape(e.category)}</b> · ${format(e.amount)} · ${escape(e.method)} ${escape(e.label||'')}${!demo && e.type==='income'?'<span data-recu="'+index+'"></span>':''}</p>`).join('') || '<p>Aucune opération sur cette période.</p>'}</details>`;
      const journal=r.entries.slice().reverse();
      for(const slot of results.querySelectorAll('[data-recu]')){
        const entry=journal[Number(slot.dataset.recu)];
        const texte=['DJASSA 360 · Reçu d’encaissement déclaré par le commerçant',
          'Référence : '+entry.id, 'Date : '+short(entry.day),
          'Montant : '+format(entry.amount), 'Mode de règlement : '+entry.method].join('\n');
        ajouterPartageTicket(slot,texte);
      }
      const form=root.querySelector('#tr-form'),f=form.elements;
      f.type.onchange=()=>{
        const opening=f.type.value==='opening';
        f.amount.min=opening?'0':'1'; f.method.disabled=opening;
        if(opening) f.method.value='Espèces';
        f.category.disabled=f.type.value!=='expense';
      };
      let requestId=crypto.randomUUID();
      form.onsubmit=async ev=>{
        ev.preventDefault(); const button=form.querySelector('button'); button.disabled=true;
        const entry={id:requestId,type:f.type.value,day:f.day.value,amount:Number(f.amount.value),method:f.method.value,category:f.category.disabled?'':f.category.value,label:f.label.value.trim()};
        try {
          if(demo){
            db.treasury=(db.treasury||[]).filter(e=>e.id!==entry.id && !(entry.type==='opening'&&e.type==='opening'&&e.day===entry.day));
            db.treasury.push(entry); save();
          } else {
            const response=await fetch('/api/tresorerie',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(entry)});
            if(!response.ok) throw Error();
          }
          day=entry.day; await mount();
          root.querySelector('#tr-form [role=alert]').textContent='Opération enregistrée.';
        } catch {form.querySelector('[role=alert]').textContent='Enregistrement à vérifier. Réessayez.';button.disabled=false}
      };
    } catch {results.textContent='Chargement impossible. Actualisez la page pour réessayer.'}
  }
  return {mount,report};
})();
if(document.querySelector('#treasury')) Treasury.mount();
