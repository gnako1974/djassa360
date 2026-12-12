const start = document.querySelector('#start');
const form = document.querySelector('#verify');
const feedback = document.querySelector('#feedback');
if (typeof openKkiapayWidget === 'function' && typeof addSuccessListener === 'function') {
  start.onclick = () => openKkiapayWidget({
    amount:Number(start.dataset.amount), key:start.dataset.key, partnerId:start.dataset.order,
    data:start.dataset.order, sandbox:start.dataset.test === 'true', position:'center', countries:['CI']
  });
  addSuccessListener(result => {
    form.elements.transaction.value = result.transactionId || '';
    if (form.elements.transaction.value) form.requestSubmit();
    else feedback.textContent = 'Saisissez la référence reçue pour vérifier votre paiement.';
  });
} else {
  start.disabled = true;
  feedback.textContent = 'KKiaPay est temporairement indisponible. Rechargez la page pour réessayer.';
}
