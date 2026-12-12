const box=document.querySelector('#choices'),status=box.querySelector('[role=status]'),key='djassa-preferences-traceurs';
function choices(){const a=JSON.parse(localStorage.getItem(key)||'[]');return Array.isArray(a)?a:[]}
function render(){
  const rows=choices(),list=box.querySelector('ul');list.replaceChildren();
  for(const r of rows.slice().reverse()){const li=document.createElement('li');li.textContent=new Date(r.date).toLocaleString('fr-FR')+' · '+(r.choice==='accord'?'Autorisés':'Refusés');list.append(li)}
  status.textContent=rows.at(-1)?.choice==='accord'?'Préférence enregistrée : autorisés.':'Cookies facultatifs désactivés.';
}
box.onclick=e=>{const choice=e.target.dataset.choice;if(choice)try{localStorage.setItem(key,JSON.stringify([...choices(),{date:new Date().toISOString(),choice}]));render()}catch{status.textContent='Votre navigateur ne permet pas de conserver ce choix.'}};
try{render()}catch{status.textContent='Stockage local indisponible.'}
