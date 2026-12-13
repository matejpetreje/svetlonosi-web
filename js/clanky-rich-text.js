export const fontSizes = [12, 14, 16, 18, 24, 32, 48];

const names = { b: 'strong', i: 'em', strike: 's', font: 'span' };
const inlineTags = new Set(['strong', 'em', 'u', 's', 'span', 'br', 'a', 'code']);
const blockTags = new Set(['p', 'div', 'ol', 'ul', 'li', 'blockquote']);
const discarded = new Set(['script', 'style', 'iframe', 'object', 'embed', 'svg', 'math', 'template', 'video', 'audio', 'img']);
const alignments = new Set(['left', 'center', 'right', 'justify']);

export function richTextUrl(value) {
  try {
    const url = new URL(value, location.origin);
    if (/^\/(?!\/)/.test(value) && url.origin === location.origin) return url.pathname + url.search + url.hash;
    if (url.protocol === 'https:' && !url.username && !url.password && /^https:\/\//i.test(value)) return url.href;
  } catch {
    // Stray input is kept as plain text instead of a link.
  }
  return '';
}

function copyStyles(original, target, name) {
  const styles = original.style;
  const legacySize = name === 'font' ? fontSizes[Number(original.getAttribute('size')) - 1] : null;
  const pixels = fontSizes.includes(Number(styles?.fontSize?.replace(/px$/, ''))) ? styles.fontSize : '';
  if (legacySize || pixels) target.style.fontSize = legacySize ? legacySize + 'px' : pixels;
  if (styles?.fontWeight === 'bold' || Number(styles?.fontWeight) >= 600) target.style.fontWeight = 'bold';
  if (styles?.fontStyle === 'italic') target.style.fontStyle = 'italic';
  const decorations = (styles?.textDecorationLine || styles?.textDecoration || '').split(/\s+/)
    .filter(value => value === 'underline' || value === 'line-through');
  if (decorations.length) target.style.textDecorationLine = decorations.join(' ');
  const alignment = styles?.textAlign || original.getAttribute('align');
  if (blockTags.has(name) && alignments.has(alignment)) target.style.textAlign = alignment;
}

export function sanitizedRichText(html, { inline = false, links = true } = {}) {
  const template = document.createElement('template');
  template.innerHTML = typeof html === 'string' ? html : '';
  const result = document.createDocumentFragment();

  function copy(source, target) {
    for (const original of source.childNodes) {
      if (original.nodeType === Node.TEXT_NODE) {
        target.append(document.createTextNode(original.data));
        continue;
      }
      if (original.nodeType !== Node.ELEMENT_NODE) continue;
      const name = original.localName;
      if (discarded.has(name)) continue;
      const tag = names[name] || name;
      const block = blockTags.has(tag);
      if (!inlineTags.has(tag) && !block) {
        copy(original, target);
        continue;
      }
      const url = tag === 'a' && links ? richTextUrl(original.getAttribute('href') || '') : '';
      const clean = document.createElement((block && inline) || (tag === 'a' && !url) ? 'span' : tag);
      copyStyles(original, clean, block && inline ? 'span' : name);
      if (url) {
        clean.setAttribute('href', url);
        if (url.startsWith('https://')) {
          clean.target = '_blank';
          clean.rel = 'noopener noreferrer';
        }
      }
      copy(original, clean);
      if (block && inline && target.lastChild && target.lastChild.nodeName !== 'BR') {
        target.append(document.createElement('br'));
      }
      target.append(clean);
    }
  }

  copy(template.content, result);
  return result;
}

export function richTextValue(editor, inline = false) {
  const container = document.createElement('div');
  container.append(sanitizedRichText(editor.innerHTML, { inline }));
  function text(node) {
    if (node.nodeType === Node.TEXT_NODE) return node.data;
    if (node.nodeName === 'BR') return '\n';
    const value = Array.from(node.childNodes, text).join('');
    return blockTags.has(node.localName) ? value + '\n' : value;
  }
  const plain = text(container).replace(/\u00a0/g, ' ').trim();
  return { text: plain, html: plain ? container.innerHTML : '' };
}

export function renderRichText(target, plain, html, options) {
  if (html) {
    const content = sanitizedRichText(html, options);
    if (content.textContent.trim()) {
      target.append(content);
      return;
    }
  }
  target.textContent = plain || '';
}
