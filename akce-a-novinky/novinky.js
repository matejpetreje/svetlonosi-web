import { renderRichText } from '/js/clanky-rich-text.js?v=1';
import { articleLayout, withStandaloneMediaText } from '/js/clanky-layout.js?v=2';
import { downloadAttachment, editorialClient, fields, loadPosts, postFromRow, pragueToday } from '/js/clanky-data.js?v=2';

const overview = document.querySelector('#overview');
const detail = document.querySelector('#post-detail');
const archive = document.querySelector('#post-archive');
let params = new URLSearchParams(location.search);
const search = document.querySelector('#news-search');
const category = document.querySelector('#news-category');
const cards = document.querySelector('#news-cards');
const results = document.querySelector('#news-results');
const calendarDays = document.querySelector('#calendar-days');
const agenda = document.querySelector('#calendar-agenda');
const pragueTime = new Intl.DateTimeFormat('cs-CZ', { timeZone: 'Europe/Prague', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const humanDate = new Intl.DateTimeFormat('cs-CZ', { dateStyle: 'long', timeZone: 'UTC' });
const shortMonth = new Intl.DateTimeFormat('cs-CZ', { month: 'short', timeZone: 'UTC' });
const humanMonth = new Intl.DateTimeFormat('cs-CZ', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const today = pragueToday();
let mediaClient;
const imageSources = new Map();
let selectedDay = today;
let visibleMonth = new Date(today.slice(0, 7) + '-01T00:00:00Z');

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function publicUrl(value) {
  try {
    const url = new URL(value, location.href);
    if (url.origin === location.origin || url.protocol === 'https:') return url;
  } catch {
    return null;
  }
  return null;
}

function dateLabel(date) {
  return humanDate.format(new Date(date + 'T00:00:00Z'));
}

function dateTime(date, text = dateLabel(date)) {
  const node = element('time', text);
  node.dateTime = date;
  return node;
}

function postLink(post) {
  const link = element('a', post.title);
  link.href = './?prispevek=' + encodeURIComponent(post.slug);
  return link;
}

function postMeta(post, hidePublicationDate = false) {
  const meta = element('p', '', 'news-meta');
  meta.append(element('span', post.category, 'news-category'));
  if (!hidePublicationDate) meta.append(dateTime(post.publishedAt));
  meta.append(element('span', post.author));
  return meta;
}

function postImage(image) {
  const source = image?.src && publicUrl(image.src);
  if (!source && !image?.media) return null;
  const node = element('img');
  node.alt = image.alt || '';
  node.loading = 'lazy';
  node.decoding = 'async';
  if (image.media) {
    if (!imageSources.has(image.media)) {
      imageSources.set(image.media, downloadAttachment(mediaClient, image.media).then(URL.createObjectURL));
    }
    imageSources.get(image.media).then(url => { node.src = url; }).catch(() => { node.hidden = true; });
  } else {
    node.src = source.href;
  }
  return node;
}

function postCard(post) {
  const card = element('article', '', 'news-card');
  const cover = postImage(post.cover);
  if (cover) card.append(cover);
  else card.classList.add('news-card-without-cover');
  const copy = element('div', '', 'news-card-copy');
  const title = element('h3');
  title.append(postLink(post));
  copy.append(postMeta(post, Boolean(post.event)), title, element('p', post.summary));
  card.append(copy);

  if (post.event) {
    const { startDate, endDate, location } = post.event;
    const start = new Date(startDate + 'T00:00:00Z');
    const date = dateTime(startDate, '');
    date.className = 'news-card-date';
    date.setAttribute('aria-label', eventDateLabel(post.event));
    date.append(element('strong', String(start.getUTCDate())), element('span', shortMonth.format(start)));
    card.classList.add('news-card-event');
    card.append(date);

    const past = isPast(post);
    const facts = element('p', '', 'news-card-event-info');
    facts.append(element('span', past ? 'Proběhlá akce' : 'Nadcházející akce'));
    if (endDate && endDate !== startDate) facts.append(element('span', eventDateLabel(post.event)));
    if (location) facts.append(element('span', location));
    copy.append(facts);
  }
  return card;
}

function normalized(value) {
  return value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('cs').trim();
}

function renderCards(target, posts, emptyMessage) {
  target.replaceChildren(...posts.map(postCard));
  if (!posts.length) target.append(element('p', emptyMessage, 'news-empty'));
}

function setUpArchive(posts, showEvents) {
  overview.hidden = true;
  archive.hidden = false;
  const title = showEvents ? 'Všechny akce' : 'Všechny novinky';
  document.title = title + ' — Světlonoši';
  document.querySelector('#archive-heading').textContent = title;
  const status = document.querySelector('#event-status');
  document.querySelector('#event-status-field').hidden = !showEvents;
  document.querySelector('#news-filters').classList.toggle('news-filters-events', showEvents);
  const categories = [...new Set(posts.map(post => post.category))].sort((a, b) => a.localeCompare(b, 'cs'));
  search.value = '';
  status.value = '';
  category.replaceChildren(new Option('Všechny', ''), ...categories.map(name => new Option(name, name)));

  function renderMatches() {
    const words = normalized(search.value).split(/\s+/);
    const matches = posts.filter(post =>
      (!category.value || post.category === category.value) &&
      (!showEvents || !status.value || isPast(post) === (status.value === 'past')) &&
      words.every(word => normalized(post.title + ' ' + post.category).includes(word)));
    renderCards(document.querySelector('#archive-cards'), matches, 'Žádné příspěvky neodpovídají hledání.');
    results.textContent = 'Počet výsledků: ' + matches.length;
  }

  document.querySelector('#news-filters').onsubmit = event => event.preventDefault();
  search.oninput = renderMatches;
  category.onchange = renderMatches;
  status.onchange = renderMatches;
  renderMatches();
}

function eventDateLabel(event) {
  const start = dateLabel(event.startDate);
  const from = start + (event.startTime ? ' v ' + event.startTime : '');
  const lastDay = event.endDate && event.endDate !== event.startDate ? dateLabel(event.endDate) : '';
  const until = [lastDay, event.endTime].filter(Boolean).join(' ');
  return until ? from + ' – ' + until : from;
}

function eventList(posts, emptyMessage, showCovers = false) {
  if (!posts.length) return element('p', emptyMessage, 'news-empty');
  const list = element('ul', '', 'news-event-items');
  for (const post of posts) {
    const item = element('li');
    const copy = element('div');
    copy.append(dateTime(post.event.startDate, eventDateLabel(post.event)), postLink(post));
    if (post.event.location) copy.append(element('small', post.event.location));
    const cover = showCovers ? postImage(post.cover) : null;
    if (cover) {
      item.classList.add('news-event-with-cover');
      item.append(cover);
    }
    item.append(copy);
    list.append(item);
  }
  return list;
}

function isPast({ event }) {
  if (event.endsAt) return Date.parse(event.endsAt) <= Date.now();
  const endDate = event.endDate || event.startDate;
  return endDate < today || (endDate === today && Boolean(event.endTime) && event.endTime <= pragueTime.format(new Date()));
}

function setUpCalendar(chronological, upcoming) {
  document.querySelector('#upcoming-events').append(eventList(upcoming.slice(0, 3), 'Další termíny zatím nejsou oznámené.', true));

  function eventsOn(day) {
    return chronological.filter(({ event }) => day >= event.startDate && day <= (event.endDate || event.startDate));
  }

  function renderCalendar() {
    const year = visibleMonth.getUTCFullYear();
    const month = visibleMonth.getUTCMonth();
    const firstColumn = (visibleMonth.getUTCDay() + 6) % 7;
    const count = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    const rows = document.createDocumentFragment();
    document.querySelector('#calendar-month').textContent = humanMonth.format(visibleMonth);

    for (let start = 0; start < firstColumn + count; start += 7) {
      const row = element('tr');
      for (let column = 0; column < 7; column++) {
        const cell = element('td');
        const day = start + column - firstColumn + 1;
        if (day >= 1 && day <= count) {
          const key = new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10);
          const hasEvent = eventsOn(key).length > 0;
          const button = element('button', String(day), hasEvent ? 'calendar-has-event' : '');
          button.type = 'button';
          button.setAttribute('aria-label', dateLabel(key) + (hasEvent ? ', akce' : ''));
          button.setAttribute('aria-pressed', String(key === selectedDay));
          if (key === today) button.setAttribute('aria-current', 'date');
          button.addEventListener('click', () => {
            calendarDays.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed', 'false');
            selectedDay = key;
            button.setAttribute('aria-pressed', 'true');
            renderAgenda();
          });
          cell.append(button);
        }
        row.append(cell);
      }
      rows.append(row);
    }

    calendarDays.replaceChildren(rows);
    renderAgenda();
  }

  function renderAgenda() {
    const title = element('p');
    title.append(element('strong', dateLabel(selectedDay)));
    agenda.replaceChildren(title, eventList(eventsOn(selectedDay), 'Na tento den nejsou v kalendáři žádné akce.'));
  }

  function changeMonth(step) {
    visibleMonth = new Date(Date.UTC(visibleMonth.getUTCFullYear(), visibleMonth.getUTCMonth() + step, 1));
    selectedDay = visibleMonth.toISOString().slice(0, 10);
    renderCalendar();
  }

  document.querySelector('#calendar-prev').addEventListener('click', () => changeMonth(-1));
  document.querySelector('#calendar-next').addEventListener('click', () => changeMonth(1));
  document.querySelector('#calendar-today').addEventListener('click', () => {
    visibleMonth = new Date(today.slice(0, 7) + '-01T00:00:00Z');
    selectedDay = today;
    renderCalendar();
  });
  renderCalendar();
}

function resourceLink(url, label, className) {
  const link = element('a', label, className);
  link.href = url.href;
  if (url.origin !== location.origin) {
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
  }
  return link;
}

let detailEvents;

function resizeInstagram(frame, origin) {
  window.addEventListener('message', event => {
    if (event.origin !== origin || event.source !== frame.contentWindow) return;
    let message;
    try {
      message = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
    } catch {
      return;
    }
    const height = message?.details?.height;
    if (message?.type === 'MEASURE' && Number.isFinite(height) && height >= 100 && height <= 12000) {
      frame.style.height = Math.ceil(height) + 'px';
    }
  }, { signal: detailEvents?.signal });
}

function embed(block) {
  const fromStorage = block.type === 'presentation' && Boolean(block.media);
  const url = block.url && publicUrl(block.url);
  if (!url && !fromStorage) return null;

  const instagram = block.type === 'instagram';
  const post = /^\/(p|reel|tv)\/([A-Za-z0-9_-]+)\/?$/.exec(url?.pathname || '');
  const googleSlides = url?.origin === 'https://docs.google.com' &&
    /^\/presentation\/d\/(?:e\/)?[\w-]+\/(?:embed|pub)\/?$/.test(url.pathname);
  const uploadedPresentation = url?.origin === location.origin &&
    /^\/akce-a-novinky\/media\/prezentace\/[\w/-]+\.html$/.test(url.pathname);
  if (instagram && (!post || !['https://www.instagram.com', 'https://instagram.com'].includes(url.origin))) return null;
  if (!instagram && !fromStorage && !googleSlides && !uploadedPresentation) return null;

  const title = block.title || (instagram ? 'Příspěvek na Instagramu' : 'Interaktivní prezentace');
  const wrapper = element('section', '', instagram ? 'news-instagram' : 'news-embed');
  const frame = element('iframe');
  frame.title = title;
  frame.referrerPolicy = 'strict-origin-when-cross-origin';
  frame.allowFullscreen = true;
  if (instagram) {
    const source = new URL(`https://www.instagram.com/${post[1]}/${post[2]}/embed/captioned/`);
    source.search = new URLSearchParams({ cr: '1', v: '14', rd: location.origin });
    frame.setAttribute('scrolling', 'no');
    frame.src = source.href;
    resizeInstagram(frame, source.origin);
    wrapper.append(element('h2', title), frame, resourceLink(url, 'Otevřít na Instagramu', 'news-embed-fallback'));
  } else if (fromStorage) {
    wrapper.append(element('h2', title));
    const message = element('p', 'Načítám prezentaci…', 'news-empty');
    message.setAttribute('role', 'status');
    wrapper.append(message);
    frame.setAttribute('sandbox', 'allow-scripts');
    downloadAttachment(mediaClient, block.media).then(file => file.text()).then(content => {
      frame.srcdoc = `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data:; form-action 'none'; base-uri 'none'">` + content;
      message.remove();
      wrapper.append(frame);
    }).catch(() => { message.textContent = 'Prezentaci se nepodařilo načíst.'; });
  } else {
    wrapper.append(element('h2', title));
    if (uploadedPresentation) frame.setAttribute('sandbox', 'allow-scripts');
    frame.src = url.href;
    wrapper.append(frame);
    if (googleSlides) wrapper.append(resourceLink(url, 'Otevřít v Prezentacích Google', 'news-embed-fallback'));
  }
  return wrapper;
}

let signedInMediaClient;

function powerpoint(block) {
  const title = block.title || 'PowerPoint prezentace';
  const slides = Array.isArray(block.slides) ? block.slides : [];
  const section = element('section', '', 'news-embed news-powerpoint');
  section.append(element('h2', title));

  const download = element('button', 'Stáhnout PowerPoint', 'btn');
  download.type = 'button';
  const downloadMessage = element('p', 'Originál je dostupný po přihlášení.', 'news-empty');
  downloadMessage.setAttribute('role', 'status');
  download.addEventListener('click', async () => {
    download.disabled = true;
    try {
      signedInMediaClient ||= editorialClient();
      const { data, error } = await signedInMediaClient.auth.getSession();
      if (error) throw error;
      if (!data.session || data.session.user.is_anonymous) {
        window.SVETLONOSI_ACCOUNT?.open();
        downloadMessage.textContent = 'Přihlas se a potom klikni na Stáhnout PowerPoint.';
        return;
      }

      const file = await downloadAttachment(signedInMediaClient, block.media);
      const url = URL.createObjectURL(file);
      const link = element('a');
      link.href = url;
      link.download = /\.pptx$/i.test(block.filename || '') ? block.filename : 'prezentace.pptx';
      section.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      downloadMessage.textContent = 'Stahování bylo spuštěno.';
    } catch {
      downloadMessage.textContent = 'PowerPoint se nepodařilo stáhnout.';
    } finally {
      download.disabled = false;
    }
  });

  section.append(download, downloadMessage);
  if (slides.length) section.append(powerpointViewer(title, block.media, slides));
  else section.append(element('p', 'Tato prezentace nemá připravené webové náhledy.', 'news-empty'));
  return section;
}

async function loadCorrectedSlides(mediaPath) {
  try {
    const { data, error } = await mediaClient.from('clanky_presentation_renders')
      .select('slide_number,webp').eq('presentation_path', mediaPath).order('slide_number');
    if (!error) return new Map(data.map(row => [row.slide_number, row.webp]));
  } catch {
    // Presentations can still use their previews from Storage.
  }
  return new Map();
}

function powerpointViewer(title, mediaPath, slides) {
  const viewer = element('div', '', 'news-powerpoint-viewer');
  viewer.tabIndex = 0;
  viewer.setAttribute('role', 'region');
  viewer.setAttribute('aria-label', 'Snímky prezentace ' + title);
  const figure = element('figure', '', 'news-powerpoint-slide');
  const image = element('img');
  image.decoding = 'async';
  figure.append(image);
  const controls = element('div', '', 'news-powerpoint-controls');
  const previous = element('button', '← Předchozí', 'btn');
  const next = element('button', 'Další →', 'btn');
  previous.type = next.type = 'button';
  const position = element('span');
  position.setAttribute('aria-live', 'polite');
  const status = element('p', '', 'news-empty');
  status.setAttribute('role', 'status');
  controls.append(previous, position, next);
  viewer.append(figure, controls, status);

  const corrected = loadCorrectedSlides(mediaPath);
  const cached = new Map();
  const signal = detailEvents?.signal;
  let wanted = 0;
  let shown = -1;
  let order = 0;
  let source = '';
  signal?.addEventListener('abort', () => {
    if (source) URL.revokeObjectURL(source);
  }, { once: true });

  function getSlide(index) {
    if (!cached.has(index)) {
      const request = corrected.then(items => {
        const hex = items.get(index + 1);
        if (!hex?.startsWith('\\x')) return downloadAttachment(mediaClient, slides[index]);
        const bytes = Uint8Array.from(hex.slice(2).match(/../g) || [], pair => parseInt(pair, 16));
        return new Blob([bytes], { type: 'image/webp' });
      }).catch(error => {
        cached.delete(index);
        throw error;
      });
      cached.set(index, request);
    }
    return cached.get(index);
  }

  function updateControls() {
    previous.setAttribute('aria-disabled', String(wanted === 0));
    next.setAttribute('aria-disabled', String(wanted === slides.length - 1));
  }

  async function showSlide(index) {
    if (index < 0 || index >= slides.length || signal?.aborted) return;
    const request = ++order;
    wanted = index;
    updateControls();
    if (shown === -1) status.textContent = 'Načítám snímek…';
    else status.textContent = '';
    if (shown === index) return;

    let incoming = '';
    try {
      const file = await getSlide(index);
      if (request !== order || signal?.aborted) return;
      const ready = element('img');
      ready.alt = title + ' · snímek ' + (index + 1);
      incoming = URL.createObjectURL(file);
      ready.src = incoming;
      await ready.decode();
      if (request !== order || signal?.aborted) return;
      if (shown === -1) figure.style.aspectRatio = ready.naturalWidth + ' / ' + ready.naturalHeight;
      figure.replaceChildren(ready);
      if (source) URL.revokeObjectURL(source);
      source = incoming;
      incoming = '';
      shown = index;
      position.textContent = (shown + 1) + ' / ' + slides.length;
      status.textContent = '';
      if (index + 1 < slides.length) getSlide(index + 1).catch(() => {});
    } catch {
      if (request !== order || signal?.aborted) return;
      if (shown !== -1) wanted = shown;
      updateControls();
      status.textContent = 'Snímek se nepodařilo načíst.';
    } finally {
      if (incoming) URL.revokeObjectURL(incoming);
    }
  }

  previous.addEventListener('click', () => showSlide(wanted - 1));
  next.addEventListener('click', () => showSlide(wanted + 1));
  viewer.addEventListener('keydown', event => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    showSlide(wanted + (event.key === 'ArrowRight' ? 1 : -1));
  });
  showSlide(0);
  return viewer;
}

function contentBlock(block) {
  if (block.pendingPresentation) return element('p', block.pendingPresentation + ' · náhled snímků vznikne při uložení.', 'news-empty');
  switch (block.type) {
    case 'heading': {
      const heading = element('h2');
      renderRichText(heading, block.text, block.html, { inline: true });
      return heading;
    }
    case 'text': {
      const text = element('div', '', 'news-text news-rich-text');
      renderRichText(text, block.text, block.html);
      return text;
    }
    case 'image': {
      const image = postImage(block);
      if (!image) return null;
      const figure = element('figure');
      figure.append(image);
      if (block.caption) figure.append(element('figcaption', block.caption));
      return figure;
    }
    case 'link': {
      const url = publicUrl(block.url);
      return url ? resourceLink(url, block.label, 'btn') : null;
    }
    case 'instagram':
      return embed(block);
    case 'presentation':
      return /\.pptx$/i.test(block.media || '') ? powerpoint(block) : embed(block);
    default:
      return null;
  }
}

function renderDetail(source) {
  detailEvents?.abort();
  detailEvents = new AbortController();
  detail.replaceChildren();
  const back = element('a', '← Akce a novinky', 'news-back');
  back.href = './';
  overview.hidden = true;
  detail.hidden = false;
  if (!params.has('pracovni-nahled')) detail.append(back);

  if (!source) {
    detail.append(element('h1', 'Příspěvek se nepodařilo najít'));
    return;
  }

  const post = withStandaloneMediaText(source);
  document.title = post.title + ' — Světlonoši';
  const article = element('article');
  article.append(element('h1', post.title), postMeta(post));
  const intro = element('div', '', 'news-detail-intro');
  const summary = element('div', '', 'news-detail-summary news-text news-rich-text');
  renderRichText(summary, post.summary, post.summaryHtml);
  intro.append(summary);
  if (post.event) {
    const info = element('p', '', 'news-detail-event');
    info.append(dateTime(post.event.startDate, eventDateLabel(post.event)));
    if (post.event.location) info.append(document.createTextNode(' · ' + post.event.location));
    intro.append(info);
  }
  const body = element('div', '', 'news-article-body');
  for (const entries of articleLayout(post)) {
    const row = element('div', '', 'news-content-row');
    row.style.setProperty('--layout-column-count', entries.length);
    if (entries.length === 2) row.classList.add('news-content-row-pair');
    if (entries.length === 1) row.classList.add('news-content-row-single');
    for (const keys of entries) {
      const column = element('div', '', 'news-content-column');
      for (const key of keys) {
        const block = key === 'cover' ? { ...post.cover, type: 'image' } : post.blocks?.[key];
        const rendered = key === 'intro' ? intro : block && contentBlock(block);
        if (rendered) column.append(rendered);
      }
      if (column.childElementCount) row.append(column);
    }
    if (row.childElementCount) body.append(row);
  }
  article.append(body);
  detail.append(article);
}

try {
  const preview = params.get('nahled');
  if (params.has('pracovni-nahled') && window.parent !== window) {
    document.body.classList.add('news-working-preview');
    overview.hidden = true;
    detail.hidden = false;
    detail.append(element('p', 'Načítám náhled…', 'news-empty'));
    mediaClient = editorialClient();
    window.addEventListener('message', event => {
      if (event.source !== window.parent || event.origin !== location.origin ||
          event.data?.type !== 'clanky-working-preview' || !event.data.post) return;
      renderDetail(event.data.post);
    });
    detail.addEventListener('click', event => {
      if (event.target.closest('a')) event.preventDefault();
    });
    window.parent.postMessage({ type: 'clanky-preview-ready' }, location.origin);
  } else if (preview !== null) {
    mediaClient = editorialClient();
    const { data: allowed } = await mediaClient.rpc('clanky_can_edit');
    if (allowed !== true) throw new Error('Náhled je dostupný po přihlášení do redakce.');
    const { data, error } = await mediaClient.from('clanky_posts').select(fields).eq('id', preview).maybeSingle();
    if (error) throw error;
    renderDetail(data && postFromRow(data));
    const banner = element('p', 'Redakční náhled', 'news-preview-banner');
    detail.prepend(banner);
  } else {
    mediaClient = editorialClient(true);
    startPublicNavigation((await loadPosts(mediaClient, true)).map(postFromRow));
  }
} catch (error) {
  if (params.has('nahled')) {
    renderDetail(null);
    detail.querySelector('h1').textContent = 'Náhled se nepodařilo otevřít';
    const editor = element('a', 'Přejít do redakce', 'news-back');
    editor.href = '/clanky/';
    detail.append(editor);
  } else if (document.documentElement.dataset.newsPending) {
    renderDetail(null);
    detail.querySelector('h1').textContent = 'Obsah se nepodařilo načíst';
  } else {
    cards.replaceChildren(element('p', 'Obsah se nepodařilo načíst. Zkus obnovit stránku.', 'news-empty'));
    agenda.textContent = 'Kalendář se nepodařilo načíst.';
  }
  console.error(error);
} finally {
  delete document.documentElement.dataset.newsPending;
}

function startPublicNavigation(posts) {
  const news = posts.filter(post => post.type === 'article' || post.showInNews);
  const events = posts.filter(post => post.type === 'event' && post.event)
    .sort((a, b) => a.event.startDate.localeCompare(b.event.startDate));
  const upcoming = events.filter(post => !isPast(post));
  const past = events.filter(isPast).reverse();
  let overviewReady = false;

  function renderRoute() {
    params = new URLSearchParams(location.search);
    const slug = params.get('prispevek');
    const archiveType = params.get('prehled');
    const showArchive = !slug && ['novinky', 'akce'].includes(archiveType);
    const showOverview = !slug && !showArchive;
    overview.hidden = !showOverview;
    archive.hidden = !showArchive;
    detail.hidden = !slug;

    if (slug) {
      renderDetail(posts.find(post => post.slug === slug));
      return;
    }
    detailEvents?.abort();
    detail.replaceChildren();
    if (showArchive) {
      const showEvents = archiveType === 'akce';
      setUpArchive(showEvents ? [...upcoming, ...past] : news, showEvents);
    } else {
      document.title = 'Akce a novinky — Světlonoši';
      if (!overviewReady) {
        renderCards(cards, news.slice(0, 3), 'Zatím tu nejsou žádné novinky.');
        renderCards(document.querySelector('#event-cards'), [...past, ...upcoming].slice(0, 3), 'Zatím tu nejsou žádné akce.');
        setUpCalendar(events, upcoming);
        overviewReady = true;
      }
    }
  }

  renderRoute();
  document.addEventListener('click', event => {
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest('a[href]');
    if (!link || (link.target && link.target !== '_self') || link.hasAttribute('download')) return;
    const url = new URL(link.href);
    if (url.origin !== location.origin || url.pathname !== location.pathname || url.hash) return;
    const query = url.searchParams;
    if ([...query.keys()].some(key => key !== 'prispevek' && key !== 'prehled')) return;
    if (url.href === location.href && !link.matches('.news-back')) return;

    event.preventDefault();
    history.replaceState({ ...history.state, newsScroll: window.scrollY }, '');
    history.pushState({ newsScroll: 0 }, '', url);
    renderRoute();
    window.scrollTo({ top: 0, behavior: 'instant' });
    const heading = document.querySelector('main h1:not([hidden])');
    const activeHeading = [overview, archive, detail].find(view => !view.hidden)?.querySelector('h1') || heading;
    if (activeHeading) {
      activeHeading.tabIndex = -1;
      activeHeading.focus({ preventScroll: true });
    }
  });
  window.addEventListener('popstate', event => {
    renderRoute();
    if (Number.isFinite(event.state?.newsScroll)) {
      window.scrollTo({ top: event.state.newsScroll, behavior: 'instant' });
    }
  });
}
