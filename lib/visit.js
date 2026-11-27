// Разбор данных о визите, которые js/visit-tracker.js прикладывает к заявке:
// откуда пришёл клиент и какие страницы смотрел. Данные приходят из браузера,
// поэтому всё режется по длине и приводится к типам до записи в БД и в уведомления.

const MAX_PAGES = 25;

const SEARCH_ENGINES = [
  [/(^|\.)yandex\.[a-z.]+$|(^|\.)ya\.ru$/, 'Поиск Яндекс'],
  [/(^|\.)google\.[a-z.]+$/, 'Поиск Google'],
  [/(^|\.)bing\.com$/, 'Поиск Bing'],
  [/(^|\.)mail\.ru$/, 'Поиск Mail.ru'],
  [/(^|\.)duckduckgo\.com$/, 'Поиск DuckDuckGo']
];

const SOCIAL = [
  [/(^|\.)vk\.com$|(^|\.)vk\.ru$/, 'ВКонтакте'],
  [/(^|\.)t\.me$|(^|\.)telegram\.org$/, 'Telegram'],
  [/(^|\.)instagram\.com$/, 'Instagram'],
  [/(^|\.)youtube\.com$|(^|\.)youtu\.be$/, 'YouTube'],
  [/(^|\.)dzen\.ru$|(^|\.)zen\.yandex\.ru$/, 'Дзен'],
  [/(^|\.)ok\.ru$/, 'Одноклассники'],
  [/(^|\.)whatsapp\.com$|(^|\.)wa\.me$/, 'WhatsApp'],
  [/(^|\.)avito\.ru$/, 'Авито']
];

const PAGE_NAMES = {
  '/': 'Главная',
  '/index.html': 'Главная',
  '/catalog.html': 'Каталог',
  '/models.html': 'Модели',
  '/portfolio.html': 'Портфолио'
};

function str(v, max) {
  if (typeof v !== 'string') return '';
  const s = v.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();
  return s.length > max ? s.slice(0, max) : s;
}

function hostOf(url) {
  try { return new URL(url).hostname.toLowerCase().replace(/^www\./, ''); } catch (_e) { return ''; }
}

function matchHost(list, host) {
  for (let i = 0; i < list.length; i++) if (list[i][0].test(host)) return list[i][1];
  return '';
}

// Возвращает очищенный объект визита или null, если данных нет.
function sanitizeVisit(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;

  const utm = {};
  const rawUtm = raw.utm && typeof raw.utm === 'object' ? raw.utm : {};
  ['source', 'medium', 'campaign', 'term', 'content'].forEach(function (k) {
    const v = str(rawUtm[k], 120);
    if (v) utm[k] = v;
  });

  const pages = [];
  (Array.isArray(raw.pages) ? raw.pages : []).slice(-MAX_PAGES).forEach(function (p) {
    if (!p || typeof p !== 'object') return;
    // «/index.html» и «/» — одна и та же главная, склеиваем в одну строку.
    const path = str(p.path, 200).replace(/^\/index\.html(?=$|[?#])/, '/');
    if (!path || path[0] !== '/') return;
    const sec = Math.floor(Number(p.sec));
    const seconds = sec > 0 ? Math.min(sec, 24 * 3600) : 0;
    const same = pages.find(function (x) { return x.path === path; });
    if (same) { same.sec += seconds; return; }
    pages.push({ path: path, title: str(p.title, 120), sec: seconds });
  });

  const visit = {
    referrer: str(raw.referrer, 300),
    landing: str(raw.landing, 300),
    utm: utm,
    click: str(raw.click, 16),
    pages: pages
  };
  if (!visit.referrer && !visit.landing && !pages.length && !Object.keys(utm).length && !visit.click) return null;
  return visit;
}

// «Откуда пришёл клиент» одной строкой.
function describeSource(visit) {
  if (!visit) return '';
  const utm = visit.utm || {};
  const host = hostOf(visit.referrer);

  if (visit.click === 'yclid') return 'Реклама Яндекс Директ' + utmTail(utm);
  if (visit.click === 'gclid') return 'Реклама Google Ads' + utmTail(utm);
  if (utm.source) {
    const paid = /^(cpc|ppc|cpm|paid|ads?)$/i.test(utm.medium || '');
    return (paid ? 'Реклама: ' : 'Переход по метке: ') + utm.source + utmTail(utm, true);
  }
  if (!host) return 'Прямой заход';
  const engine = matchHost(SEARCH_ENGINES, host);
  if (engine) return engine;
  const social = matchHost(SOCIAL, host);
  if (social) return social;
  return 'Переход с сайта ' + host;
}

function utmTail(utm, skipSource) {
  const parts = [];
  if (!skipSource && utm.source) parts.push(utm.source);
  if (utm.medium) parts.push(utm.medium);
  if (utm.campaign) parts.push('кампания ' + utm.campaign);
  if (utm.term) parts.push('запрос «' + utm.term + '»');
  return parts.length ? ' (' + parts.join(', ') + ')' : '';
}

function formatDuration(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? h + ':' + String(m).padStart(2, '0') + ':' + ss : m + ':' + ss;
}

function pageName(page) {
  const path = page.path.split('?')[0];
  if (PAGE_NAMES[path]) {
    const query = page.path.indexOf('?') >= 0 ? page.path.slice(page.path.indexOf('?')) : '';
    return PAGE_NAMES[path] + (query ? ' ' + query : '');
  }
  // У остальных страниц (карточки бассейнов) берём заголовок вкладки без хвоста с названием сайта.
  const title = (page.title || '').split(/\s[|—–]\s/)[0].trim();
  return title || page.path;
}

// Список просмотренных страниц строками вида «Главная (4:05)».
function describePages(visit) {
  if (!visit || !Array.isArray(visit.pages)) return [];
  return visit.pages.map(function (p) {
    return pageName(p) + ' (' + formatDuration(p.sec) + ')';
  });
}

module.exports = {
  sanitizeVisit: sanitizeVisit,
  describeSource: describeSource,
  describePages: describePages,
  formatDuration: formatDuration
};
