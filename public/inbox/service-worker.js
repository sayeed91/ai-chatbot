// Shows notifications while the inbox is closed, and opens the right chat when one is tapped.

self.addEventListener("push", (event) => {
  const { title, body, customerId = "" } = event.data.json();
  event.waitUntil(
    self.registration.showNotification(title, { body, icon: "icon-192.png", tag: customerId || undefined, renotify: Boolean(customerId), data: customerId }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const customerId = event.notification.data;
  event.waitUntil(
    (async () => {
      const [page] = await self.clients.matchAll({ type: "window" });
      if (!page) return self.clients.openWindow(`/inbox/#${customerId}`);
      await page.focus();
      page.postMessage({ customerId });
    })(),
  );
});
