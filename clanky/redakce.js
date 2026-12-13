import { editorialClient, fields, loadPosts, maxMediaSize, mediaBucket, powerpointMime, pragueToday } from '/js/clanky-data.js?v=2';
import { articleLayout } from '/js/clanky-layout.js?v=1';
import { createLayoutEditor } from './rozlozeni.js?v=1';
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
const layoutEditor = createLayoutEditor(blocks, byId('layout-status'), () => { dirty = true; });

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
    dirty = true;
    showFile();
  });
  fileStatus.append(filename, remove);
  parent.append(fileStatus);
  const url = input(parent, isImage ? 'Nebo adresa obrázku' : 'Nebo odkaz na vloženou prezentaci Google',
    isImage ? current.src : current.url, { max: 2500 });
  if (!isImage) parent.append(node('p', 'Z PowerPointu do 20 MB vytvoříme náhledy snímků pro web. Originál si stáhnou přihlášení uživatelé.', 'editor-help'));

  file.addEventListener('change', () => {
    chosen = file.files[0] || null;
    file.setCustomValidity('');
    if (chosen) {
      if (chosen.size > maxMediaSize) file.setCustomValidity('Soubor smí mít nejvýše 20 MB.');
      else if (isImage && !imageTypes[chosen.type]) file.setCustomValidity('Vyber JPEG, PNG, WebP nebo GIF.');
      else if (!isImage && !/\.pptx$/i.test(chosen.name)) file.setCustomValidity('Vyber PowerPoint ve formátu .pptx.');
    }
    showFile();
  });

  function showFile() {
    fileStatus.hidden = !chosen && !current.media;
    filename.textContent = chosen?.name || current.filename || 'Nahraný soubor';
    url.disabled = Boolean(chosen || current.media);
  }
  showFile();

  return uploads => {
    const result = {};
    if (chosen) {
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
  const card = node('section', '', 'editor-block');
  const top = node('div', '', 'editor-toolbar');
  const controls = node('div');
  const handle = button('⠿ Přesunout');
  handle.setAttribute('aria-label', 'Přesunout blok ' + label);
  controls.append(handle);
  if (!fixed) controls.append(button('Odebrat', () => layoutEditor.remove(card)));
  top.append(node('strong', label), controls);
  card.append(top);
  layoutEditor.bind(card, handle);
  return card;
}

function editableBlock(data) {
  const section = editableCard(blockLabels[data.type]);
  let read;
  if (data.type === 'text' || data.type === 'heading') {
    const text = input(section, blockLabels[data.type], data.text, data.type === 'text' ? { max: 15000, rows: 5 } : { max: 150 });
    read = () => ({ type: data.type, text: text.value.trim() });
  } else if (data.type === 'link' || data.type === 'instagram') {
    const labelKey = data.type === 'link' ? 'label' : 'title';
    const name = input(section, 'Popisek', data[labelKey]);
    const url = input(section, 'Adresa', data.url, { max: 2500 });
    const sideText = data.type === 'instagram' ? input(section, 'Doprovodný text', data.sideText, { max: 15000, rows: 4 }) : null;
    read = () => ({
      type: data.type,
      [labelKey]: name.value.trim(),
      url: url.value.trim() ? address(url.value, data.type) : '',
      ...(sideText ? { sideText: sideText.value.trim() } : {})
    });
  } else {
    const media = imageOrPresentation(section, data, data.type);
    const uploaded = data.type === 'image';
    const name = input(section, uploaded ? 'Popis pro čtečky' : 'Název prezentace', uploaded ? data.alt : data.title);
    const caption = uploaded ? input(section, 'Popisek pod obrázkem', data.caption) : null;
    const sideText = uploaded ? input(section, 'Text vlevo od obrázku', data.sideText, { max: 15000, rows: 4 }) : null;
    read = uploads => {
      const result = media(uploads);
      result.type = data.type;
      result[uploaded ? 'alt' : 'title'] = name.value.trim();
      if (caption) result.caption = caption.value.trim();
      if (sideText) result.sideText = sideText.value.trim();
      return result;
    };
  }
  blockReaders.set(section, read);
  return section;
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
  message.textContent = '';
  const data = row?.content || {};
  const event = data.event || {};
  const oldEndTime = event.endsAt ? new Intl.DateTimeFormat('cs-CZ', {
    timeZone: 'Europe/Prague', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).format(new Date(event.endsAt)) : '';
  byId('edit-heading').textContent = row ? 'Upravit příspěvek' : 'Nový příspěvek';
  byId('post-type').value = data.type || 'article';
  byId('post-status').value = row?.status || 'draft';
  byId('post-title').value = data.title || '';
  byId('post-summary').value = data.summary || '';
  byId('post-author').value = data.author || 'Světlonoši';
  byId('post-category').value = data.category || '';
  byId('post-date').value = row?.published_on || pragueToday();
  byId('event-start').value = event.startDate || '';
  byId('event-end').value = event.endDate || '';
  byId('event-start-time').value = event.startTime || '';
  byId('event-end-time').value = event.endTime || oldEndTime;
  byId('event-location').value = event.location || '';
  byId('show-news').checked = Boolean(data.showInNews);
  const coverCard = editableCard('Úvodní obrázek', true);
  coverCard.dataset.layoutSlot = 'cover';
  const cover = imageOrPresentation(coverCard, data.cover || {}, 'image');
  const coverAlt = input(coverCard, 'Popis pro čtečky', data.cover?.alt);
  readCover = uploads => Object.assign(cover(uploads), { alt: coverAlt.value.trim() });
  const introCard = editableCard('Úvod článku', true);
  introCard.dataset.layoutSlot = 'intro';
  introCard.append(node('p', 'Krátký popis a údaje o akci z horní části formuláře.', 'editor-help'));
  const cards = (data.blocks || []).map(editableBlock);
  const slots = new Map([['intro', introCard], ['cover', coverCard], ...cards.map((card, index) => [index, card])]);
  layoutEditor.load(articleLayout(data, true).map(row => row.map(column => column.map(key => slots.get(key)))));
  setType();
  showSavedLinks(row);
  renderList();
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

function readPost(uploads) {
  const status = byId('post-status').value;
  const savedBlocks = [];
  const layout = layoutEditor.read().map(row => row.map(column => column.map(card => {
    if (card.dataset.layoutSlot) return card.dataset.layoutSlot;
    const index = savedBlocks.length;
    savedBlocks.push(blockReaders.get(card)(uploads));
    return index;
  })));
  const content = {
    type: byId('post-type').value,
    title: byId('post-title').value.trim(),
    summary: byId('post-summary').value.trim(),
    author: byId('post-author').value.trim(),
    category: byId('post-category').value.trim(),
    cover: readCover(uploads),
    blocks: savedBlocks,
    layout
  };
  if (!content.title) throw new Error('Vyplň název příspěvku.');
  if (content.type === 'event') {
    content.event = readEvent();
    content.showInNews = byId('show-news').checked;
  }
  if (status === 'published') validatePublication(content, uploads);
  return { status, content, published_on: byId('post-date').value };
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

form.addEventListener('input', () => { dirty = true; });
form.addEventListener('change', () => { dirty = true; });
form.addEventListener('submit', savePost);
byId('post-type').addEventListener('change', setType);
byId('add-block').addEventListener('click', () => {
  layoutEditor.add(editableBlock({ type: byId('block-type').value }));
  dirty = true;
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
