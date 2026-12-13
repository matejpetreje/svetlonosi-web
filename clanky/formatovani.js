import { fontSizes, renderRichText, richTextUrl, richTextValue, sanitizedRichText } from '/js/clanky-rich-text.js?v=1';

export function richTextField(parent, title, data, { inline = false, max } = {}) {
  const wrapper = document.createElement('div');
  wrapper.className = 'editor-format-field';
  const label = document.createElement('p');
  label.className = 'editor-format-label';
  label.textContent = title;
  const toolbar = document.createElement('div');
  toolbar.className = 'editor-format-toolbar';
  toolbar.setAttribute('role', 'group');
  toolbar.setAttribute('aria-label', 'Formátování: ' + title);
  const editor = document.createElement('div');
  editor.className = 'editor-rich-input' + (inline ? ' editor-rich-inline' : '');
  editor.contentEditable = 'true';
  editor.setAttribute('role', 'textbox');
  editor.setAttribute('aria-label', title);
  editor.setAttribute('aria-multiline', String(!inline));
  renderRichText(editor, data.text, data.html, { inline });
  wrapper.append(label, toolbar, editor);
  parent.append(wrapper);

  let selection = null;
  const toggles = new Map();

  function capture() {
    const current = window.getSelection();
    if (current.rangeCount && editor.contains(current.getRangeAt(0).commonAncestorContainer)) {
      selection = current.getRangeAt(0).cloneRange();
    }
  }

  function restore() {
    const saved = selection;
    editor.focus();
    if (saved && editor.contains(saved.commonAncestorContainer)) {
      const current = window.getSelection();
      current.removeAllRanges();
      current.addRange(saved);
    }
  }

  function refreshButtons() {
    const current = window.getSelection();
    const active = current.rangeCount && editor.contains(current.getRangeAt(0).commonAncestorContainer);
    for (const [command, button] of toggles) {
      button.setAttribute('aria-pressed', String(Boolean(active && document.queryCommandState(command))));
    }
  }

  function changed() {
    capture();
    refreshButtons();
    editor.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function apply(command, value = null, resetCommand = null) {
    restore();
    document.execCommand('styleWithCSS', false, false);
    const selectedCommand = resetCommand && document.queryCommandState(command) ? resetCommand : command;
    document.execCommand(selectedCommand, false, value);
    changed();
  }

  function tool(text, name, action, command) {
    const button = document.createElement('button');
    button.className = 'btn';
    button.type = 'button';
    button.textContent = text;
    button.title = name;
    button.setAttribute('aria-label', name);
    button.addEventListener('pointerdown', event => {
      capture();
      event.preventDefault();
    });
    button.addEventListener('click', action);
    if (command) toggles.set(command, button);
    toolbar.append(button);
  }

  const size = document.createElement('select');
  size.setAttribute('aria-label', 'Velikost písma');
  size.add(new Option('Velikost', ''));
  fontSizes.forEach((value, index) => size.add(new Option(value + ' px', String(index + 1))));
  size.addEventListener('pointerdown', capture);
  size.addEventListener('change', () => {
    if (size.value) apply('fontSize', size.value);
    size.value = '';
  });
  toolbar.append(size);

  [
    ['B', 'Tučné', 'bold'], ['I', 'Kurzíva', 'italic'], ['U', 'Podtržení', 'underline'],
    ['S', 'Přeškrtnutí', 'strikeThrough']
  ].forEach(([label, name, command]) => tool(label, name, () => apply(command), command));
  if (!inline) {
    [
      ['Vlevo', 'Zarovnat vlevo', 'justifyLeft'],
      ['Vpravo', 'Zarovnat vpravo', 'justifyRight'],
      ['Do bloku', 'Zarovnat do bloku', 'justifyFull']
    ].forEach(([label, name, command]) => tool(label, name, () => apply(command, null, 'justifyLeft'), command));
    tool('• Seznam', 'Odrážky', () => apply('insertUnorderedList'), 'insertUnorderedList');
    tool('1. Seznam', 'Číslovaný seznam', () => apply('insertOrderedList'), 'insertOrderedList');
  }
  tool('Odkaz', 'Vložit odkaz', () => {
    const value = window.prompt('Adresa odkazu (https:// nebo cesta na webu)');
    const url = value !== null && richTextUrl(value.trim());
    if (url) apply('createLink', url);
  });
  tool('Vyčistit', 'Odstranit formátování', () => apply('removeFormat'));

  function track() {
    capture();
    refreshButtons();
  }
  editor.addEventListener('focus', track);
  editor.addEventListener('keyup', track);
  editor.addEventListener('pointerup', track);
  editor.addEventListener('input', track);
  editor.addEventListener('keydown', event => {
    if (inline && event.key === 'Enter') event.preventDefault();
  });
  editor.addEventListener('paste', event => {
    event.preventDefault();
    const html = event.clipboardData?.getData('text/html');
    if (html) {
      const clean = document.createElement('div');
      clean.append(sanitizedRichText(html, { inline }));
      document.execCommand('insertHTML', false, clean.innerHTML);
    } else {
      const text = event.clipboardData?.getData('text/plain') || '';
      document.execCommand('insertText', false, inline ? text.replace(/\s*\n\s*/g, ' ') : text);
    }
    changed();
  });
  editor.addEventListener('drop', event => event.preventDefault());
  refreshButtons();

  return {
    read(validate = true) {
      const value = richTextValue(editor, inline);
      if (validate && value.text.length > max) throw new Error(title + ' smí mít nejvýše ' + max + ' znaků.');
      return value;
    }
  };
}
