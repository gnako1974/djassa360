function ajouterPartageTicket(container, texte) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = 'Envoyer le ticket par WhatsApp';
  button.addEventListener('click', () => {
    const url = new URL('https://wa.me/');
    url.searchParams.set('text', texte);
    window.open(url.href, '_blank', 'noopener,noreferrer');
  });
  container.append(button);
}
