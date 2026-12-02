/*
 * Service Worker：让「添加到主屏幕」的刷题应用离线可用。
 *
 * 策略：
 *   - 页面导航（navigate）用 stale-while-revalidate —— 先给缓存，立刻可交互；
 *     同时后台拉新版本，下次打开生效。6.4 MB 的单文件页面这样打开最快。
 *   - 其余静态资源 cache-first。
 *   - 网络失败且没有缓存时兜底到 index.html。
 *
 * 升级内容后想强制刷新，把 VERSION 改一下即可（旧缓存会在 activate 阶段清掉）。
 */
const VERSION = 'quiz-pwa-v2';
const CACHE = VERSION;

const CORE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon-180.png',
  './icon-192.png',
  './icon-512.png'
];

function put(req, res) {
  if (!res || res.status !== 200 || res.type === 'opaque') return;
  const copy = res.clone();
  caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(CORE))
      .catch(() => {})
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      caches.match('./index.html').then((hit) => {
        const network = fetch(req)
          .then((res) => {
            put('./index.html', res);
            return res;
          })
          .catch(() => hit);
        return hit || network;
      })
    );
    return;
  }

  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => {
      if (hit) return hit;
      return fetch(req)
        .then((res) => {
          put(req, res);
          return res;
        })
        .catch(() => caches.match('./index.html'));
    })
  );
});
