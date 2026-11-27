// Запоминает, откуда пришёл посетитель и какие страницы сколько смотрел,
// и прикладывает это к заявке (POST /api/leads) полем `visit`.
// Хранится в sessionStorage — живёт, пока открыта вкладка. Разбор — lib/visit.js.

(function () {
  'use strict';

  var KEY = 'gp_visit_v1';
  var MAX_PAGES = 25;

  function load() {
    try {
      var raw = sessionStorage.getItem(KEY);
      var v = raw ? JSON.parse(raw) : null;
      if (v && Array.isArray(v.pages)) return v;
    } catch (e) { /* хранилище недоступно — считаем визит новым */ }
    return null;
  }

  function save() {
    try { sessionStorage.setItem(KEY, JSON.stringify(visit)); } catch (e) { /* работаем в памяти */ }
  }

  function firstTouch() {
    var q = new URLSearchParams(location.search);
    var utm = {};
    ['source', 'medium', 'campaign', 'term', 'content'].forEach(function (k) {
      var v = q.get('utm_' + k);
      if (v) utm[k] = v.slice(0, 120);
    });
    var ref = '';
    try {
      if (document.referrer && new URL(document.referrer).host !== location.host) ref = document.referrer.slice(0, 300);
    } catch (e) { /* кривой referrer — считаем прямым заходом */ }
    return {
      referrer: ref,
      landing: (location.pathname + location.search).slice(0, 300),
      utm: utm,
      click: q.get('yclid') ? 'yclid' : (q.get('gclid') ? 'gclid' : ''),
      pages: []
    };
  }

  // Путь страницы без рекламных меток — чтобы в списке было «/models.html?category=…», а не хвост из utm.
  function currentPath() {
    var q = new URLSearchParams(location.search);
    Array.from(q.keys()).forEach(function (k) {
      if (/^utm_|^(yclid|gclid|fbclid|ysclid|_openstat)$/.test(k)) q.delete(k);
    });
    var s = q.toString();
    return (location.pathname + (s ? '?' + s : '')).slice(0, 200);
  }

  var visit = load() || firstTouch();

  // Одна запись на страницу (или на открытую карточку модели), время суммируется при возвратах.
  function entry(path, title) {
    for (var i = 0; i < visit.pages.length; i++) {
      if (visit.pages[i].path === path) return visit.pages[i];
    }
    var e = { path: path, title: title || '', sec: 0 };
    visit.pages.push(e);
    if (visit.pages.length > MAX_PAGES) visit.pages = visit.pages.slice(-MAX_PAGES);
    return e;
  }

  var page = entry(currentPath());
  var last = page;
  save();

  // Время копится только пока вкладка на экране.
  var ticks = 0;
  setInterval(function () {
    if (document.visibilityState !== 'visible') return;
    last.sec += 1;
    if (!page.title) page.title = (document.title || '').slice(0, 120);
    if (++ticks % 5 === 0) save();
  }, 1000);
  document.addEventListener('visibilitychange', save);
  window.addEventListener('pagehide', save);

  // Карточка модели / работы открывается модалкой без смены адреса — считаем её отдельной строкой.
  document.addEventListener('gallery:open', function (e) {
    var name = e.detail && e.detail.name ? String(e.detail.name).slice(0, 100) : '';
    if (!name) return;
    last = entry((location.pathname + '#' + name).slice(0, 200), 'Карточка «' + name + '»');
    save();
  });
  document.addEventListener('gallery:close', function () {
    last = page;
    save();
  });

  window.VisitTracker = {
    get: function () {
      if (!page.title) page.title = (document.title || '').slice(0, 120);
      return visit;
    }
  };

  // Формы сайта шлют заявку через fetch('/api/leads', { body: JSON }) — дописываем визит в тело,
  // чтобы не править каждую форму отдельно.
  var nativeFetch = window.fetch;
  if (typeof nativeFetch !== 'function') return;
  window.fetch = function (input, init) {
    try {
      var url = typeof input === 'string' ? input : (input && input.url) || '';
      if (init && typeof init.body === 'string' && /\/api\/leads(\?|$)/.test(url)) {
        var data = JSON.parse(init.body);
        if (data && typeof data === 'object' && !data.visit) {
          data.visit = window.VisitTracker.get();
          init = Object.assign({}, init, { body: JSON.stringify(data) });
        }
      }
    } catch (e) { /* заявка важнее статистики — отправляем как есть */ }
    return nativeFetch.call(this, input, init);
  };
})();
