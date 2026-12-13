import { downloadAttachment, editorialClient, fields, loadPosts, maxMediaSize, mediaBucket, powerpointMime, pragueToday } from '/js/clanky-data.js?v=2';
import { renderRichText } from '/js/clanky-rich-text.js?v=1';
import { richTextField } from './formatovani.js?v=1';
import { articleLayout, withStandaloneMediaText } from '/js/clanky-layout.js?v=2';
import { createLayoutEditor } from './rozlozeni.js?v=2';
import { renderPowerPoint } from './powerpoint.js?v=1';

const byId = id => document.getElementById(id);
const form = byId('post-form');
const blocks = byId('blocks');
const message = byId('save-message');
const blockLabels = { text: 'Text', heading: 'Nadpis', image: 'Obrázek', link: 'Odkaz', instagram: 'Instagram', presentation: 'Prezentace' };
const statusLabels = { draft: 'Koncept', published: 'Vydáno', archived: 'Staženo', scheduled: 'Naplánováno' };
const imageTypes = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };
const admin = window.supabase && window.SVETLONOSI_CONFIG ? editorialClient() : null;
let session = null;
let posts = [];
let selected = null;
let dirty = false;
let busy = false;
let authCheck = 0;
const blockReaders = new WeakMap();
const settings = new WeakMap();
const previews = new WeakMap();
const thumbnails = new Map();
const localImages = new Map();
const frame = byId('working-preview');
let currentCard = null;
let summaryEditor;
let previewTimer;
let previewReady = false;
const layoutEditor = createLayoutEditor(blocks, byId('layout-status'), markChanged, selectCard);

function node(tag, text, className) {
  const result = document.createElement(tag);
  if (text) result.textContent = text;
  if (className) result.className = className;
  return result;
}

function button(label, onClick) {
  const control = node('button', label, 'btn');
  control.type = 'button';
  if (onClick) control.addEventListener('click', onClick);
  return control;
}

function input(parent, title, value = '', { type = 'text', max = 500, rows = 0 } = {}) {
  const label = node('label', title);
  const field = node(rows ? 'textarea' : 'input');
  if (rows) field.rows = rows;
  else field.type = type;
  field.maxLength = max;
  field.value = value;
  label.append(field);
  parent.append(label);
  return field;
}

function imageOrPresentation(parent, original, kind) {
  let current = { ...original };
  let chosen = null;
  const isImage = kind === 'image';
  const file = input(parent, isImage ? 'Nahrát obrázek' : 'Nahrát PowerPoint (.pptx)', '', { type: 'file' });
  file.accept = isImage ? Object.keys(imageTypes).join(',') : '.pptx,' + powerpointMime;
  const fileStatus = node('div', '', 'editor-file-status');
  const filename = node('span');
  const remove = button('Odebrat soubor', () => {
    current = {};
    chosen = null;
    file.value = '';
    markChanged();
    showFile();
  });
  fileStatus.append(filename, remove);
  parent.append(fileStatus);
  const url = input(parent, isImage ? 'Nebo adresa obrázku' : 'Nebo odkaz na vloženou prezentaci Google',
    isImage ? current.src : current.url, { max: 2500 });
  if (!isImage) parent.append(node('p', 'Z PowerPointu do 20 MB vytvoříme náhledy snímků pro web. Originál si stáhnou přihlášení uživatelé.', 'editor-help'));

  file.addEventListener('change', () => {
    chosen = file.files[0] || null;
    showFile();
  });

  function uploadError() {
    if (!chosen) return '';
    if (chosen.size > maxMediaSize) return 'Soubor smí mít nejvýše 20 MB.';
    if (isImage && !imageTypes[chosen.type]) return 'Vyber JPEG, PNG, WebP nebo GIF.';
    if (!isImage && !/\.pptx$/i.test(chosen.name)) return 'Vyber PowerPoint ve formátu .pptx.';
    return '';
  }

  const fileMessage = node('p', '', 'editor-help');
  fileMessage.setAttribute('role', 'status');
  parent.append(fileMessage);

  function showFile() {
    fileMessage.textContent = uploadError();
    fileMessage.hidden = !fileMessage.textContent;
    fileStatus.hidden = !chosen && !current.media;
    filename.textContent = chosen?.name || current.filename || 'Nahraný soubor';
    url.disabled = Boolean(chosen || current.media);
  }
  showFile();

  return uploads => {
    const result = {};
    if (chosen) {
      const error = uploadError();
      if (error) throw new Error(error);
      uploads.push({ result, file: chosen, kind });
    } else if (current.media) {
      result.media = current.media;
      result.filename = current.filename;
      if (current.slides) result.slides = current.slides;
    } else if (url.value.trim()) {
      result[isImage ? 'src' : 'url'] = address(url.value, kind);
    }
    return result;
  };
}

function address(value, kind) {
  const text = value.trim();
  let url;
  try { url = new URL(text, location.origin); } catch { throw new Error('Zkontroluj zadanou adresu.'); }
  const local = /^\/(?!\/)/.test(text) && url.origin === location.origin;
  if (!local && (!/^https:\/\//i.test(text) || url.protocol !== 'https:' || url.username || url.password)) throw new Error('Zadej adresu začínající https:// nebo cestu na našem webu.');
  if (kind === 'instagram' && (
    !['https://instagram.com', 'https://www.instagram.com'].includes(url.origin) ||
    !/^\/(p|reel|tv)\/[\w-]+\/?$/.test(url.pathname)
  )) throw new Error('Zadej odkaz na konkrétní veřejný příspěvek nebo reel z Instagramu.');
  if (kind === 'presentation' && (
    url.origin !== 'https://docs.google.com' ||
    !/^\/presentation\/d\/(?:e\/)?[\w-]+\/(?:embed|pub)\/?$/.test(url.pathname)
  )) throw new Error('Použij odkaz pro vložení z publikované prezentace Google nebo nahraj PowerPoint (.pptx).');
  return local ? url.pathname + url.search + url.hash : url.href;
}

function editableCard(label, fixed = false) {
  const card = button('');
  card.className = 'editor-block';
  card.setAttribute('aria-label', 'Upravit blok: ' + label);
  card.setAttribute('aria-pressed', 'false');
  const name = node('strong', label, 'editor-node-label');
  const preview = node('span', '', 'editor-node-preview');
  card.append(name, preview);
  previews.set(card, preview);
  const panel = node('div');
  panel.hidden = true;
  byId('block-settings').append(panel);
  settings.set(card, { panel, label, fixed });
  layoutEditor.bind(card);
  return { card, panel };
}

function selectCard(card) {
  if (currentCard) {
    currentCard.setAttribute('aria-pressed', 'false');
    settings.get(currentCard).panel.hidden = true;
  }
  currentCard = card;
  byId('inspector').hidden = !card;
  byId('designer').classList.toggle('editor-inspecting', Boolean(card));
  if (card) {
    const data = settings.get(card);
    card.setAttribute('aria-pressed', 'true');
    data.panel.hidden = false;
    byId('inspector-heading').textContent = data.label;
    byId('remove-block').hidden = data.fixed;
    if (window.matchMedia('(max-width: 1100px)').matches) byId('inspector').scrollIntoView({ block: 'nearest' });
  }
}

function editableBlock(data) {
  const { card, panel } = editableCard(blockLabels[data.type]);
  card.dataset.blockType = data.type;
  let read;
  if (data.type === 'text' || data.type === 'heading') {
    const inline = data.type === 'heading';
    const field = richTextField(panel, blockLabels[data.type], data, { inline, max: inline ? 150 : 15000 });
    read = (_uploads, validate = true) => ({ type: data.type, ...field.read(validate) });
  } else if (data.type === 'link' || data.type === 'instagram') {
    const labelKey = data.type === 'link' ? 'label' : 'title';
    const name = input(panel, 'Popisek', data[labelKey]);
    const url = input(panel, 'Adresa', data.url, { max: 2500 });
    read = () => ({
      type: data.type,
      [labelKey]: name.value.trim(),
      url: url.value.trim() ? address(url.value, data.type) : ''
    });
  } else {
    const media = imageOrPresentation(panel, data, data.type);
    const uploaded = data.type === 'image';
    const name = input(panel, uploaded ? 'Popis pro čtečky' : 'Název prezentace', uploaded ? data.alt : data.title);
    const caption = uploaded ? input(panel, 'Popisek pod obrázkem', data.caption) : null;
    read = uploads => {
      const result = media(uploads);
      result.type = data.type;
      result[uploaded ? 'alt' : 'title'] = name.value.trim();
      if (caption) result.caption = caption.value.trim();
      return result;
    };
  }
  blockReaders.set(card, read);
  return card;
}

let readCover;
function setType() {
  byId('event-fields').hidden = byId('post-type').value !== 'event';
}

function showSavedLinks(row) {
  const preview = byId('preview-post'), live = byId('live-post');
  preview.hidden = !row;
  byId('delete-post').hidden = !row;
  live.hidden = !row || rowState(row) !== 'published';
  if (row) {
    preview.href = '/akce-a-novinky/?nahled=' + encodeURIComponent(row.id);
    live.href = '/akce-a-novinky/?prispevek=' + encodeURIComponent(row.slug);
  }
}

function edit(row) {
  selected = row;
  dirty = false;
  form.reset();
  selectCard(null);
  byId('block-settings').replaceChildren();
  message.textContent = '';
  const data = withStandaloneMediaText(row?.content || {});
  const event = data.event || {};
  const oldEndTime = event.endsAt ? new Intl.DateTimeFormat('cs-CZ', {
    timeZone: 'Europe/Prague', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).format(new Date(event.endsAt)) : '';
  byId('edit-heading').textContent = row ? 'Upravit příspěvek' : 'Nový příspěvek';
  byId('post-type').value = data.type || 'article';
  byId('post-status').value = row?.status || 'draft';
  byId('post-title').value = data.title || '';
  const summaryField = byId('post-summary-field');
  summaryField.replaceChildren();
  summaryEditor = richTextField(summaryField, 'Krátký popis', { text: data.summary, html: data.summaryHtml }, { max: 400 });
  byId('post-author').value = data.author || 'Světlonoši';
  byId('post-category').value = data.category || '';
  byId('post-date').value = row?.published_on || pragueToday();
  byId('event-start').value = event.startDate || '';
  byId('event-end').value = event.endDate || '';
  byId('event-start-time').value = event.startTime || '';
  byId('event-end-time').value = event.endTime || oldEndTime;
  byId('event-location').value = event.location || '';
  byId('show-news').checked = Boolean(data.showInNews);
  const { card: coverCard, panel: coverPanel } = editableCard('Úvodní obrázek', true);
  coverCard.dataset.layoutSlot = 'cover';
  const cover = imageOrPresentation(coverPanel, data.cover || {}, 'image');
  const coverAlt = input(coverPanel, 'Popis pro čtečky', data.cover?.alt);
  readCover = uploads => Object.assign(cover(uploads), { alt: coverAlt.value.trim() });
  const { card: introCard, panel: introPanel } = editableCard('Úvod článku', true);
  introCard.dataset.layoutSlot = 'intro';
  introPanel.append(button('Otevřít údaje o příspěvku', () => {
    document.querySelector('.editor-post-settings').open = true;
    byId('post-summary-field').querySelector('[role=textbox]').focus();
  }));
  const cards = (data.blocks || []).map(editableBlock);
  const slots = new Map([['intro', introCard], ['cover', coverCard], ...cards.map((card, index) => [index, card])]);
  layoutEditor.load(articleLayout(data, true).map(row => row.map(column => column.map(key => slots.get(key)))));
  setType();
  showSavedLinks(row);
  renderList();
  refreshCanvas();
}

function rowState(row) {
  return row.status === 'published' && row.published_on > pragueToday() ? 'scheduled' : row.status;
}

function searchTerm(text) {
  return text.toLocaleLowerCase('cs').normalize('NFD').replace(/\p{Diacritic}/gu, '').trim();
}

function renderList() {
  const list = byId('post-list');
  list.replaceChildren();
  const term = searchTerm(byId('library-search').value);
  const filter = byId('library-status').value;
  for (const row of posts) {
    const state = rowState(row);
    if (filter && filter !== state) continue;
    if (!searchTerm([row.content.title, row.content.category, row.content.author].join(' ')).includes(term)) continue;
    const entry = button('', () => {
      if (!busy && mayLeave()) edit(row);
    });
    entry.append(node('strong', row.content.title), node('small',
      [row.content.type === 'event' ? 'Akce' : 'Novinka', statusLabels[state], row.published_on].join(' · ')));
    if (row.id === selected?.id) entry.setAttribute('aria-current', 'true');
    list.append(entry);
  }
  if (!list.childElementCount) list.append(node('p', 'Žádné příspěvky.', 'editor-help'));

  const categories = [...new Set(posts.map(row => row.content.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'cs'));
  byId('categories').replaceChildren(...categories.map(name => new Option(name)));
}

function mayLeave() {
  return !dirty || confirm('Opustit neuložené změny?');
}

function readEvent() {
  const startDate = byId('event-start').value, endDate = byId('event-end').value;
  const startTime = byId('event-start-time').value, endTime = byId('event-end-time').value;
  if ((endDate || endTime || startTime) && !startDate) throw new Error('Vyplň datum začátku akce.');
  if (endDate && endDate < startDate) throw new Error('Datum konce nesmí být před začátkem akce.');
  if ((!endDate || endDate === startDate) && startTime && endTime && endTime < startTime) throw new Error('Čas konce nesmí být před začátkem akce.');
  return { startDate, endDate, startTime, endTime, location: byId('event-location').value.trim() };
}

function readPost(uploads, preview = false) {
  const status = byId('post-status').value;
  const summary = summaryEditor.read(!preview);
  const savedBlocks = [];
  const layout = layoutEditor.read().map(row => row.map(column => column.map(card => {
    if (card.dataset.layoutSlot) return card.dataset.layoutSlot;
    const index = savedBlocks.length;
    savedBlocks.push(readVisualBlock(card, uploads, preview));
    return index;
  })));
  const content = {
    type: byId('post-type').value,
    title: byId('post-title').value.trim(),
    summary: summary.text,
    summaryHtml: summary.html,
    author: byId('post-author').value.trim(),
    category: byId('post-category').value.trim(),
    cover: preview ? readForPreview(readCover, uploads, {}) : readCover(uploads),
    blocks: savedBlocks,
    layout
  };
  if (!preview && !content.title) throw new Error('Vyplň název příspěvku.');
  if (content.type === 'event') {
    const event = preview ? readForPreview(readEvent, [], null) : readEvent();
    if (!preview || event?.startDate) content.event = event;
    content.showInNews = byId('show-news').checked;
  }
  if (!preview && status === 'published') validatePublication(content, uploads);
  return { status, content, published_on: byId('post-date').value || pragueToday() };
}

function readForPreview(read, uploads, fallback) {
  try { return read(uploads, false); } catch { return fallback; }
}

function readVisualBlock(card, uploads, preview) {
  const read = blockReaders.get(card);
  return preview ? readForPreview(read, uploads, { type: card.dataset.blockType }) : read(uploads);
}

function localImage(file) {
  if (!localImages.has(file)) localImages.set(file, URL.createObjectURL(file));
  return localImages.get(file);
}

function previewThumbnail(path) {
  if (!thumbnails.has(path)) {
    thumbnails.set(path, downloadAttachment(admin, path).then(URL.createObjectURL).catch(() => ''));
  }
  return thumbnails.get(path);
}

function refreshCanvas() {
  const used = new Set();
  for (const card of layoutEditor.read().flat(2)) {
    const target = previews.get(card);
    if (card.dataset.layoutSlot === 'intro') {
      const summary = summaryEditor.read(false);
      target.replaceChildren();
      renderRichText(target, summary.text || 'Krátký popis příspěvku', summary.html, { inline: true, links: false });
      continue;
    }
    const uploads = [];
    const block = card.dataset.layoutSlot === 'cover' ? readForPreview(readCover, uploads, {}) : readVisualBlock(card, uploads, true);
    const candidate = uploads[0];
    if (candidate?.kind === 'image') used.add(candidate.file);
    const src = candidate?.kind === 'image' ? localImage(candidate.file) : block.src;
    const path = block.type === 'presentation' ? block.slides?.[0] : block.media;
    const text = block.text || block.title || block.label || block.caption || candidate?.file.name || block.filename || block.url;
    const old = target.querySelector('img');
    if (old && old.dataset.source === (src || path)) continue;
    target.replaceChildren();
    if (src || path) {
      const image = node('img');
      image.alt = block.alt || '';
      image.draggable = false;
      image.dataset.source = src || path;
      target.append(image);
      if (src) image.src = src;
      else previewThumbnail(path).then(url => {
        if (url && image.isConnected) image.src = url;
      });
    } else {
      renderRichText(target, text || 'Klikni a doplň obsah', block.html, { inline: true, links: false });
    }
  }
  for (const [file, url] of localImages) {
    if (!used.has(file)) {
      URL.revokeObjectURL(url);
      localImages.delete(file);
    }
  }
  schedulePreview();
}

function markChanged() {
  dirty = true;
  refreshCanvas();
}

function sendPreview() {
  if (!previewReady || byId('preview-view').hidden) return;
  const uploads = [];
  const draft = readPost(uploads, true);
  for (const job of uploads) {
    if (job.kind === 'image') job.result.src = localImage(job.file);
    else job.result.pendingPresentation = job.file.name;
  }
  frame.contentWindow.postMessage({
    type: 'clanky-working-preview', post: {
      ...draft.content,
      title: draft.content.title || 'Nový příspěvek',
      publishedAt: draft.published_on
    }
  }, location.origin);
}

function schedulePreview() {
  clearTimeout(previewTimer);
  if (!byId('preview-view').hidden) previewTimer = setTimeout(sendPreview, 250);
}

function showView(preview) {
  byId('canvas-view').hidden = preview;
  byId('preview-view').hidden = !preview;
  byId('canvas-tab').setAttribute('aria-pressed', String(!preview));
  byId('preview-tab').setAttribute('aria-pressed', String(preview));
  if (preview && !frame.hasAttribute('src')) frame.src = '/akce-a-novinky/?pracovni-nahled=1';
  else if (preview) sendPreview();
}

function previewSize(mobile) {
  frame.classList.toggle('editor-preview-mobile', mobile);
  byId('preview-desktop').setAttribute('aria-pressed', String(!mobile));
  byId('preview-mobile').setAttribute('aria-pressed', String(mobile));
}

function validatePublication(content, uploads) {
  if (!content.summary || !content.author || !content.category) throw new Error('Před vydáním vyplň krátký popis, autora a kategorii.');
  if (content.event && !content.event.startDate) throw new Error('Před vydáním vyplň datum akce.');
  const pending = new Set(uploads.map(job => job.result));
  for (const block of content.blocks) {
    const hasContent = block.type === 'text' || block.type === 'heading' ? block.text :
      block.type === 'link' ? block.url && block.label :
      block.url || block.src || block.media || pending.has(block);
    if (!hasContent) throw new Error('Vyplň nebo odeber prázdný blok „' + blockLabels[block.type] + '“.');
  }
}

function makeSlug(title) {
  const base = searchTerm(title).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 95).replace(/-$/, '');
  return (base || 'prispevek') + '-' + crypto.randomUUID().slice(0, 8);
}

async function uploadAttachment(userId, body, extension, stored) {
  const path = userId + '/' + crypto.randomUUID() + '.' + extension;
  stored.push(path);
  const { error } = await admin.storage.from(mediaBucket).upload(path, body, {
    contentType: body.type,
    upsert: false
  });
  if (error) throw error;
  return path;
}

async function uploadFiles(uploads, stored, userId) {
  for (const { result, file, kind } of uploads) {
    if (kind === 'image') {
      result.media = await uploadAttachment(userId, file, imageTypes[file.type], stored);
    } else {
      result.slides = [];
      message.textContent = 'Připravuji náhledy PowerPointu…';
      await renderPowerPoint(file, async (image, index, total) => {
        message.textContent = 'Ukládám náhled snímku ' + (index + 1) + ' z ' + total + '…';
        const extension = image.type === 'image/webp' ? 'webp' : 'png';
        result.slides.push(await uploadAttachment(userId, image, extension, stored));
      });
      const body = new Blob([file], { type: powerpointMime });
      result.media = await uploadAttachment(userId, body, 'pptx', stored);
    }
    result.filename = file.name;
  }
}

async function removeUnused(paths) {
  if (!paths.length) return;
  try {
    const { error } = await admin.storage.from(mediaBucket).remove(paths);
    if (error) throw error;
  } catch (error) {
    console.warn('Nepodařilo se uklidit nepoužité soubory.', error);
  }
}

function setBusy(value) {
  busy = value;
  byId('save-post').disabled = value;
  byId('new-post').disabled = value;
  form.inert = value;
}

async function savePost(event) {
  event.preventDefault();
  if (busy || !session) return;
  const uploads = [], newPaths = [];
  const previous = selected;
  let saved = false;
  try {
    const post = readPost(uploads);
    setBusy(true);
    message.textContent = 'Ukládám…';
    await uploadFiles(uploads, newPaths, session.user.id);
    const payload = previous ? post : { ...post, slug: makeSlug(post.content.title) };
    const request = previous ? admin.from('clanky_posts').update(payload)
      .eq('id', previous.id).eq('edit_version', previous.edit_version) :
      admin.from('clanky_posts').insert(payload);
    const { data, error } = await request.select(fields).maybeSingle();
    if (error) throw error;
    if (!data) throw new Error('Příspěvek mezitím někdo změnil. Otevři aktuální verzi a zkus to znovu.');
    saved = true;
    posts = [data, ...posts.filter(row => row.id !== data.id)];
    edit(data);
    message.textContent = statusLabels[rowState(data)] + ' · změny uloženy.';
    await removeUnused((previous?.media_paths || []).filter(path => !data.media_paths.includes(path)));
  } catch (error) {
    if (!saved) await removeUnused(newPaths);
    message.textContent = 'Uložení se nepodařilo. ' + error.message;
  } finally {
    setBusy(false);
  }
}

async function deletePost() {
  if (!selected || busy || !confirm('Trvale smazat příspěvek „' + selected.content.title + '“?')) return;
  const row = selected;
  setBusy(true);
  try {
    const { data, error } = await admin.from('clanky_posts').delete().eq('id', row.id)
      .eq('edit_version', row.edit_version).select('id').maybeSingle();
    if (error) throw error;
    if (!data) throw new Error('Příspěvek se mezitím změnil. Obnov přehled.');
    posts = posts.filter(post => post.id !== row.id);
    edit(null);
    message.textContent = 'Příspěvek byl smazán.';
    await removeUnused(row.media_paths || []);
  } catch (error) {
    message.textContent = 'Smazání se nepodařilo. ' + error.message;
  } finally {
    setBusy(false);
  }
}

async function applySession(next) {
  if (next && session?.user.id === next.user.id && !byId('workspace').hidden) {
    session = next;
    return;
  }
  const check = ++authCheck;
  session = next;
  byId('workspace').hidden = true;
  byId('access').hidden = false;
  byId('sign-in').hidden = Boolean(next);
  byId('access-message').textContent = next ? 'Ověřuji přístup…' : 'Přihlas se svým účtem Světlonošů.';
  if (!next) {
    posts = [];
    edit(null);
    return;
  }
  try {
    const { data, error } = await admin.rpc('clanky_can_edit');
    if (error) throw error;
    if (check !== authCheck) return;
    if (!data) {
      byId('access-message').textContent = 'Tento účet nemá přístup do redakce.';
      return;
    }
    const loaded = await loadPosts(admin);
    if (check !== authCheck) return;
    posts = loaded;
    edit(null);
    byId('access').hidden = true;
    byId('workspace').hidden = false;
  } catch {
    if (check === authCheck) byId('access-message').textContent = 'Přístup se nepodařilo ověřit. Zkus stránku obnovit.';
  }
}

form.addEventListener('input', event => {
  if (event.target.type !== 'file') markChanged();
});
form.addEventListener('change', markChanged);
form.addEventListener('invalid', event => {
  const details = event.target.closest('.editor-post-settings');
  if (details) details.open = true;
}, true);
form.addEventListener('submit', savePost);
byId('post-type').addEventListener('change', setType);
byId('add-block').addEventListener('click', () => {
  layoutEditor.add(editableBlock({ type: byId('block-type').value }));
  markChanged();
});
byId('close-inspector').addEventListener('click', () => {
  const card = currentCard;
  selectCard(null);
  card?.focus();
});
byId('remove-block').addEventListener('click', () => {
  if (!currentCard || settings.get(currentCard).fixed) return;
  const card = currentCard;
  selectCard(null);
  settings.get(card).panel.remove();
  layoutEditor.remove(card);
});
byId('canvas-tab').addEventListener('click', () => showView(false));
byId('preview-tab').addEventListener('click', () => showView(true));
byId('preview-desktop').addEventListener('click', () => previewSize(false));
byId('preview-mobile').addEventListener('click', () => previewSize(true));
window.addEventListener('message', event => {
  if (event.origin !== location.origin || event.source !== frame.contentWindow || event.data?.type !== 'clanky-preview-ready') return;
  previewReady = true;
  sendPreview();
});
byId('delete-post').addEventListener('click', deletePost);
byId('new-post').addEventListener('click', () => {
  if (!busy && mayLeave()) {
    edit(null);
    byId('post-title').focus();
  }
});
byId('library-search').addEventListener('input', renderList);
byId('library-status').addEventListener('change', renderList);
window.addEventListener('beforeunload', event => {
  if (dirty || busy) event.preventDefault();
});

if (admin) {
  admin.auth.onAuthStateChange((_event, next) => { setTimeout(() => applySession(next), 0); });
} else {
  byId('access-message').textContent = 'Přihlášení se nepodařilo načíst. Zkus stránku obnovit.';
}
