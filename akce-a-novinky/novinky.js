const overview = document.querySelector('#overview');
const detail = document.querySelector('#post-detail');
const search = document.querySelector('#news-search');
const category = document.querySelector('#news-category');
const cards = document.querySelector('#news-cards');
const results = document.querySelector('#news-results');
const calendarDays = document.querySelector('#calendar-days');
const agenda = document.querySelector('#calendar-agenda');
const pragueDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Prague' });
const humanDate = new Intl.DateTimeFormat('cs-CZ', { dateStyle: 'long', timeZone: 'UTC' });
const humanMonth = new Intl.DateTimeFormat('cs-CZ', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const today = pragueDate.format(new Date());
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

function postMeta(post) {
  const meta = element('p', '', 'news-meta');
  meta.append(element('span', post.category, 'news-category'), dateTime(post.publishedAt), element('span', post.author));
  return meta;
}

function postImage(image) {
  const source = image?.src && publicUrl(image.src);
  if (!source) return null;
  const node = element('img');
  node.src = source.href;
  node.alt = image.alt || '';
  node.loading = 'lazy';
  node.decoding = 'async';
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
  copy.append(postMeta(post), title, element('p', post.summary));
  card.append(copy);
  return card;
}

function normalized(value) {
  return value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('cs').trim();
}

function setUpNews(posts) {
  const news = posts.filter(post => post.type === 'article' || post.showInNews);
  const categories = [...new Set(news.map(post => post.category))].sort((a, b) => a.localeCompare(b, 'cs'));
  for (const name of categories) category.add(new Option(name, name));

  function renderNews() {
    const words = normalized(search.value).split(/\s+/);
    const matches = news.filter(post =>
      (!category.value || post.category === category.value) &&
      words.every(word => normalized(post.title + ' ' + post.category).includes(word)));
    cards.replaceChildren(...matches.map(postCard));
    if (!matches.length) cards.append(element('p', 'Žádné novinky neodpovídají hledání.', 'news-empty'));
    results.textContent = 'Počet výsledků: ' + matches.length;
  }

  document.querySelector('#news-filters').addEventListener('submit', event => event.preventDefault());
  search.addEventListener('input', renderNews);
  category.addEventListener('change', renderNews);
  renderNews();
}

function eventDateLabel(event) {
  const start = dateLabel(event.startDate);
  if (!event.endDate || event.endDate === event.startDate) return start;
  return start + ' – ' + dateLabel(event.endDate);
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
  return (event.endDate || event.startDate) < today;
}

function setUpEvents(events) {
  const chronological = [...events].sort((a, b) => a.event.startDate.localeCompare(b.event.startDate));
  const upcoming = chronological.filter(post => !isPast(post));
  const past = chronological.filter(isPast).reverse();
  document.querySelector('#upcoming-events').append(eventList(upcoming, 'Další termíny zatím nejsou oznámené.', true));
  document.querySelector('#past-events').append(eventList(past, 'V archivu zatím nejsou žádné akce.', true));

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

function embed(block) {
  const url = publicUrl(block.url);
  if (!url) return null;
  const instagram = block.type === 'instagram';
  const post = /^\/(p|reel|tv)\/([A-Za-z0-9_-]+)\/?$/.exec(url.pathname);
  const googleSlides = url.origin === 'https://docs.google.com' &&
    /^\/presentation\/d\/(?:e\/)?[\w-]+\/(?:embed|pub)\/?$/.test(url.pathname);
  const uploadedPresentation = url.origin === location.origin &&
    /^\/akce-a-novinky\/media\/prezentace\/[\w/-]+\.html$/.test(url.pathname);

  let source = url.href;
  if (instagram && ['https://www.instagram.com', 'https://instagram.com'].includes(url.origin) && post) {
    source = `https://www.instagram.com/${post[1]}/${post[2]}/embed/`;
  } else if (instagram || (!googleSlides && !uploadedPresentation)) {
    return null;
  }

  const title = block.title || (instagram ? 'Příspěvek na Instagramu' : 'Interaktivní prezentace');
  const wrapper = element('section', '', 'news-embed');
  const button = element('button', instagram ? 'Načíst příspěvek' : 'Spustit prezentaci', 'btn');
  button.type = 'button';
  wrapper.append(element('h2', title), button);
  if (instagram || googleSlides) {
    wrapper.append(resourceLink(url, instagram ? 'Otevřít na Instagramu' : 'Otevřít v Prezentacích Google', 'news-embed-fallback'));
  }
  button.addEventListener('click', () => {
    const frame = element('iframe');
    frame.src = source;
    frame.title = title;
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    frame.allowFullscreen = !instagram;
    if (uploadedPresentation) frame.setAttribute('sandbox', 'allow-scripts');
    if (instagram) frame.className = 'news-instagram-frame';
    frame.tabIndex = 0;
    wrapper.append(frame);
    button.hidden = true;
    frame.focus();
  }, { once: true });
  return wrapper;
}

function contentBlock(block) {
  switch (block.type) {
    case 'heading':
      return element('h2', block.text);
    case 'text':
      return element('p', block.text, 'news-text');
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
    case 'presentation':
      return embed(block);
    default:
      return null;
  }
}

function renderDetail(post) {
  const back = element('a', '← Akce a novinky', 'news-back');
  back.href = './';
  overview.hidden = true;
  detail.hidden = false;
  detail.append(back);

  if (!post) {
    detail.append(element('h1', 'Příspěvek se nepodařilo najít'));
    return;
  }

  document.title = post.title + ' — Světlonoši';
  const article = element('article');
  article.append(element('h1', post.title), postMeta(post), element('p', post.summary, 'news-detail-summary'));
  if (post.event) {
    const info = element('p', '', 'news-detail-event');
    info.append(dateTime(post.event.startDate, eventDateLabel(post.event)));
    if (post.event.location) info.append(document.createTextNode(' · ' + post.event.location));
    article.append(info);
  }
  if (post.cover) {
    const cover = contentBlock({ type: 'image', ...post.cover });
    if (cover) article.append(cover);
  }
  const body = element('div', '', 'news-article-body');
  for (const block of post.blocks || []) {
    const node = contentBlock(block);
    if (node) body.append(node);
  }
  article.append(body);
  detail.append(article);
}

try {
  const response = await fetch('./obsah.json', { cache: 'no-cache' });
  if (!response.ok) throw new Error('Nepodařilo se načíst obsah.');
  const posts = (await response.json()).filter(post => post.publishedAt <= today)
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));

  const slug = new URLSearchParams(location.search).get('prispevek');
  if (slug) {
    renderDetail(posts.find(post => post.slug === slug));
  } else {
    setUpNews(posts);
    setUpEvents(posts.filter(post => post.type === 'event' && post.event));
  }
} catch (error) {
  cards.replaceChildren(element('p', 'Obsah se nepodařilo načíst. Zkus obnovit stránku.', 'news-empty'));
  agenda.textContent = 'Kalendář se nepodařilo načíst.';
  console.error(error);
}
