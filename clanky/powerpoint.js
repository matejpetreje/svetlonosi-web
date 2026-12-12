export async function renderPowerPoint(file, onSlide) {
  const bytes = await file.arrayBuffer();
  const signature = new Uint8Array(bytes, 0, Math.min(4, bytes.byteLength));
  if (signature.join(',') !== '80,75,3,4') throw new Error('Soubor nemá platný formát PowerPointu (.pptx).');

  const frame = document.createElement('iframe');
  frame.hidden = true;
  frame.title = 'Příprava náhledů PowerPointu';
  frame.sandbox = 'allow-scripts';
  frame.src = '/clanky/powerpoint-renderer.html';
  return new Promise((resolve, reject) => {
    let timer;
    let finished = false;
    let count = 0;

    function finish(error) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      window.removeEventListener('message', receive);
      frame.remove();
      if (error) reject(error);
      else resolve();
    }

    function deadline() {
      clearTimeout(timer);
      timer = setTimeout(() => finish(new Error('Převod PowerPointu trvá příliš dlouho. Zkus nahrát menší prezentaci.')), 60000);
    }

    async function receive(event) {
      if (event.source !== frame.contentWindow || event.origin !== 'null') return;
      const reply = event.data;
      if (reply?.type === 'pptx-error') {
        finish(new Error('Nepodařilo se vytvořit náhledy. Ověř, že PowerPoint není chráněný heslem.'));
      } else if (reply?.type === 'pptx-slide' && reply.image instanceof Blob && reply.index === count) {
        clearTimeout(timer);
        try {
          await onSlide(reply.image, reply.index, reply.total);
          count++;
          if (count === reply.total) finish();
          else if (!finished) {
            deadline();
            frame.contentWindow.postMessage({ type: 'pptx-next' }, '*');
          }
        } catch (error) {
          finish(error);
        }
      }
    }

    frame.addEventListener('load', () => {
      frame.contentWindow.postMessage({ type: 'pptx-load', bytes }, '*', [bytes]);
    }, { once: true });
    window.addEventListener('message', receive);
    deadline();
    document.body.append(frame);
  });
}
