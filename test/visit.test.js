const test = require('node:test');
const assert = require('node:assert');
const { sanitizeVisit, describeSource, describePages, formatDuration } = require('../lib/visit');
const tg = require('../lib/telegram');

test('пустой или мусорный визит превращается в null', () => {
  assert.strictEqual(sanitizeVisit(undefined), null);
  assert.strictEqual(sanitizeVisit('строка'), null);
  assert.strictEqual(sanitizeVisit([]), null);
  assert.strictEqual(sanitizeVisit({ pages: 'нет' }), null);
});

test('страницы режутся по количеству, длине и типам', () => {
  const pages = [];
  for (let i = 0; i < 40; i++) pages.push({ path: '/p' + i, title: 'T', sec: i });
  pages.push({ path: 'javascript:alert(1)', sec: 5 }, { path: '/ok', title: 'x'.repeat(500), sec: 'много' }, null);
  const v = sanitizeVisit({ pages: pages });
  assert.strictEqual(v.pages.length, 23); // последние 25 записей минус две негодные
  const last = v.pages[v.pages.length - 1];
  assert.strictEqual(last.path, '/ok');
  assert.strictEqual(last.title.length, 120);
  assert.strictEqual(last.sec, 0);
});

test('/index.html и / склеиваются в одну главную', () => {
  const v = sanitizeVisit({ pages: [{ path: '/index.html', sec: 5 }, { path: '/models.html', sec: 2 }, { path: '/', sec: 4 }] });
  assert.deepStrictEqual(describePages(v), ['Главная (0:09)', 'Модели (0:02)']);
});

test('источник: прямой заход, поиск, соцсеть, чужой сайт', () => {
  assert.strictEqual(describeSource(sanitizeVisit({ landing: '/' })), 'Прямой заход');
  assert.strictEqual(describeSource(sanitizeVisit({ referrer: 'https://yandex.ru/search/?text=x' })), 'Поиск Яндекс');
  assert.strictEqual(describeSource(sanitizeVisit({ referrer: 'https://www.google.com/' })), 'Поиск Google');
  assert.strictEqual(describeSource(sanitizeVisit({ referrer: 'https://away.vk.com/away.php' })), 'ВКонтакте');
  assert.strictEqual(describeSource(sanitizeVisit({ referrer: 'https://www.laguna-pools.ru/dealers' })), 'Переход с сайта laguna-pools.ru');
});

test('источник: реклама и метки важнее реферера', () => {
  assert.strictEqual(
    describeSource(sanitizeVisit({ referrer: 'https://yandex.ru/', click: 'yclid', utm: { source: 'yandex', medium: 'cpc', campaign: 'sochi' } })),
    'Реклама Яндекс Директ (yandex, cpc, кампания sochi)'
  );
  assert.strictEqual(
    describeSource(sanitizeVisit({ utm: { source: 'avito', medium: 'referral' } })),
    'Переход по метке: avito (referral)'
  );
  assert.strictEqual(describeSource(sanitizeVisit({ utm: { source: 'vk', medium: 'cpc' } })), 'Реклама: vk (cpc)');
});

test('страницы: названия и время', () => {
  const v = sanitizeVisit({ pages: [
    { path: '/', title: 'Хорошие Бассейны', sec: 14749 },
    { path: '/models.html?category=composite', title: 'Модели', sec: 65 },
    { path: '/pool/atlantida', title: 'Атлантида 8×4 — Хорошие Бассейны', sec: 9 },
    { path: '/pool/bez-nazvaniya', title: '', sec: 0 }
  ] });
  assert.deepStrictEqual(describePages(v), [
    'Главная (4:05:49)',
    'Модели ?category=composite (1:05)',
    'Атлантида 8×4 (0:09)',
    '/pool/bez-nazvaniya (0:00)'
  ]);
  assert.strictEqual(formatDuration(3600), '1:00:00');
});

test('заявка без визита уходит в Telegram без новых блоков', () => {
  const text = tg.__buildText({ source: 'ask', name: 'Пётр', phone: '+79990000000', payload: null });
  assert.ok(!text.includes('Откуда пришёл клиент'));
  assert.ok(!text.includes('Что смотрел на сайте'));
});

test('визит попадает в Telegram-сообщение и экранируется', () => {
  const text = tg.__buildText({
    source: 'consult', name: 'Анна', phone: '+79990000000', payload: null,
    visit: sanitizeVisit({ referrer: 'https://ya.ru/', pages: [{ path: '/pool/x', title: '<b>Хак</b>', sec: 61 }] })
  });
  assert.ok(text.includes('Источник: Поиск Яндекс'));
  assert.ok(text.includes('1. &lt;b&gt;Хак&lt;/b&gt; (1:01)'));
});
