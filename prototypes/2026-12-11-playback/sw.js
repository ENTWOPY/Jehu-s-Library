// Created: 2026-12-11. Only this experiment's page assets are cached.
const SHELL='jehu-shell-2026-12-11-v1';
self.addEventListener('install',e=>e.waitUntil(caches.open(SHELL).then(c=>c.addAll(['./','index.html','app.js','manifest.json'])).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin||u.pathname.includes('/media/'))return;e.respondWith(fetch(e.request).catch(()=>caches.open(SHELL).then(c=>c.match(e.request)).then(r=>r||Response.error())))});
