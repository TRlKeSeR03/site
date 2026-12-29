self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", event => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", event => {
  let payload = { title: "squad", body: "Yeni bir güncelleme var.", url: "./", tag: "squad-default" };
  try {
    if (event.data) {
      const parsed = event.data.json();
      payload = {
        title: String(parsed.title || "squad"),
        body: String(parsed.body || ""),
        url: String(parsed.url || "./"),
        tag: String(parsed.tag || "squad-" + Date.now())
      };
    }
  } catch {
    if (event.data) payload.body = event.data.text();
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: "./assets/og-cover.png",
      badge: "./assets/og-cover.png",
      tag: payload.tag,
      renotify: false,
      data: { url: payload.url }
    })
  );
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const rawUrl = (event.notification.data && event.notification.data.url) || "./";
  const targetUrl = new URL(rawUrl, self.registration.scope).href;

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(clientList => {
      for (const client of clientList) {
        if (client.url.startsWith(self.registration.scope) && "focus" in client) {
          client.navigate(targetUrl).catch(() => {});
          return client.focus();
        }
      }
      return self.clients.openWindow(targetUrl);
    })
  );
});
