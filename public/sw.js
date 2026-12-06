/* maewsave Web Push Service Worker (same-origin only) */

function sanitizeRelativeUrl(rawUrl) {
  if (typeof rawUrl !== "string") {
    return "/bills";
  }
  const trimmed = rawUrl.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.includes("\\") ||
    /[\u0000-\u001f\u007f]/.test(trimmed)
  ) {
    return "/bills";
  }
  return trimmed;
}

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let payload = null;
  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === "object") {
        payload = parsed;
      }
    } catch {
      payload = null;
    }
  }

  const title =
    payload && typeof payload.title === "string" && payload.title.trim().length > 0
      ? payload.title.trim().slice(0, 120)
      : "maewsave";
  const body =
    payload && typeof payload.body === "string" && payload.body.trim().length > 0
      ? payload.body.trim().slice(0, 240)
      : "You have an upcoming bill reminder.";
  const tag =
    payload && typeof payload.tag === "string" && payload.tag.trim().length > 0
      ? payload.tag.trim().slice(0, 120)
      : "maewsave-bill";
  const safeUrl = sanitizeRelativeUrl(payload ? payload.url : null);

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      tag,
      data: { url: safeUrl },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  const data = event.notification.data;
  const targetPath = sanitizeRelativeUrl(
    data && typeof data === "object" ? data.url : null,
  );

  event.waitUntil(
    (async () => {
      const allClients = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });

      const origin = self.location.origin;
      for (const client of allClients) {
        if (typeof client.url !== "string") {
          continue;
        }
        let parsedClientUrl;
        try {
          parsedClientUrl = new URL(client.url);
        } catch {
          continue;
        }
        if (parsedClientUrl.origin !== origin) {
          continue;
        }
        try {
          if (
            parsedClientUrl.pathname !== targetPath &&
            typeof client.navigate === "function"
          ) {
            await client.navigate(targetPath);
          }
        } catch {
          // Focus existing client even if navigation check fails
        }
        if (typeof client.focus === "function") {
          return client.focus();
        }
      }

      if (typeof self.clients.openWindow === "function") {
        return self.clients.openWindow(targetPath);
      }
      return undefined;
    })(),
  );
});
