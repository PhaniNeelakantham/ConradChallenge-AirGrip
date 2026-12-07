/* AirGrip Clinic service worker (scope /therapist).
   Shows a notification when a resident messages the facility, and opens that
   conversation when it's tapped. Nothing is cached: the Clinic always needs
   live data. */

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

// Network only (a fetch handler also helps the app count as installable)
self.addEventListener("fetch", () => {});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data?.text() };
  }
  const title = data.title || "AirGrip Clinic";
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || "You have a new message.",
      icon: "/clinic-192x192.png",
      badge: "/clinic-192x192.png",
      tag: data.patientId ? `thread-${data.patientId}` : "airgrip-clinic",
      renotify: true,
      timestamp: data.at || Date.now(),
      data: { url: data.url || "/therapist?view=messages" },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/therapist", self.location.origin).href;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const open = windows.find((w) => new URL(w.url).pathname.startsWith("/therapist"));
      if (open) {
        await open.focus();
        open.postMessage({ type: "open-url", url });
        return;
      }
      await self.clients.openWindow(url);
    })()
  );
});
