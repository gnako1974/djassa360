customElements.define('product-barcode', class extends HTMLElement {
  connectedCallback() {
    this.innerHTML = '<label>Code-barres (facultatif)<input name="barcode" maxlength="80" autocomplete="off" placeholder="Scannez ou saisissez le code"></label><button type="button">Scanner avec la caméra</button><video hidden playsinline muted style="width:100%;max-height:220px"></video><small role="status"></small>';
    const input = this.querySelector('input'), button = this.querySelector('button'), video = this.querySelector('video'), status = this.querySelector('small');
    input.value = this.getAttribute('value') || '';
    const finish = code => {
      input.value = code.trim();
      this.closest('form').elements.price.focus();
      status.textContent = 'Code lu. Saisissez votre prix de vente.';
    };
    input.onkeydown = event => {
      if (event.key === 'Enter') { event.preventDefault(); finish(input.value); }
    };
    let active = false;
    this.stop = () => {
      active = false;
      video.srcObject?.getTracks().forEach(track => track.stop());
      video.srcObject = null; video.hidden = true; button.textContent = 'Scanner avec la caméra';
    };
    button.onclick = async () => {
      if (active) { this.stop(); return; }
      try {
        if (!window.BarcodeDetector || !navigator.mediaDevices) throw Error('Utilisez un lecteur USB/Bluetooth ou saisissez le code sur ce navigateur.');
        const detector = new BarcodeDetector();
        active = true; button.disabled = true;
        const stream = await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}}});
        if (!active || !this.isConnected) { stream.getTracks().forEach(track => track.stop()); return; }
        video.srcObject = stream; video.hidden = false; await video.play();
        button.disabled = false; button.textContent = 'Arrêter la caméra';
        while (active && video.srcObject === stream) {
          const [hit] = await detector.detect(video);
          if (!active || video.srcObject !== stream) return;
          if (hit?.rawValue) { finish(hit.rawValue); this.stop(); break; }
          await new Promise(resolve => setTimeout(resolve,150));
        }
      } catch (error) { this.stop(); status.textContent = error.message; }
      finally { button.disabled = false; }
    };
    this.dialog = this.closest('dialog');
    this.dialog?.addEventListener('close',this.stop);
    window.addEventListener('pagehide',this.stop);
  }
  disconnectedCallback() { this.stop(); this.dialog?.removeEventListener('close',this.stop); window.removeEventListener('pagehide',this.stop); }
});
