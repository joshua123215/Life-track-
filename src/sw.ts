import { precacheAndRoute, cleanupOutdatedCaches } from 'workbox-precaching';

interface SWExtendableEvent extends Event {
  waitUntil(promise: Promise<unknown>): void;
}

interface SWWindowClient {
  url: string;
  focused: boolean;
  focus(): Promise<SWWindowClient>;
  navigate?(url: string): Promise<SWWindowClient>;
}

interface SWNotificationEvent extends SWExtendableEvent {
  notification: Notification & { data?: { url?: string; module?: string } };
  action: string;
}

interface SWPushEvent extends SWExtendableEvent {
  data: {
    json(): unknown;
    text(): string;
  } | null;
}

interface SWGlobalScope {
  skipWaiting(): Promise<void>;
  clients: {
    claim(): Promise<void>;
    matchAll(options?: { type?: string; includeUncontrolled?: boolean }): Promise<SWWindowClient[]>;
    openWindow(url: string): Promise<SWWindowClient | null>;
  };
  registration: ServiceWorkerRegistration;
  addEventListener(type: 'install', listener: (event: SWExtendableEvent) => void): void;
  addEventListener(type: 'activate', listener: (event: SWExtendableEvent) => void): void;
  addEventListener(type: 'push', listener: (event: SWPushEvent) => void): void;
  addEventListener(type: 'notificationclick', listener: (event: SWNotificationEvent) => void): void;
  addEventListener(type: 'pushsubscriptionchange', listener: (event: SWExtendableEvent) => void): void;
}

const sw = self as unknown as SWGlobalScope;

cleanupOutdatedCaches();
// Workbox injectManifest requires the literal `self.__WB_MANIFEST` token
// @ts-expect-error Injected at build time by vite-plugin-pwa / workbox-build
precacheAndRoute(self.__WB_MANIFEST);

sw.addEventListener('install', () => {
  void sw.skipWaiting();
});

sw.addEventListener('activate', (event) => {
  event.waitUntil(sw.clients.claim());
});

interface PushPayload {
  title?: string;
  body?: string;
  tag?: string;
  url?: string;
  module?: string;
  category?: string;
  requireInteraction?: boolean;
}

sw.addEventListener('push', (event) => {
  let payload: PushPayload = {
    title: 'LIFETRACK Reminder',
    body: 'You have a scheduled update in LIFETRACK.',
    url: '/',
  };

  if (event.data) {
    try {
      const parsed = event.data.json() as PushPayload;
      payload = { ...payload, ...parsed };
    } catch {
      const text = event.data.text();
      if (text) payload.body = text;
    }
  }

  const options: NotificationOptions = {
    body: payload.body,
    icon: '/pwa-192x192.png',
    badge: '/badge-72x72.png',
    tag: payload.tag || `lifetrack-${payload.category || 'general'}`,
    requireInteraction: Boolean(payload.requireInteraction),
    data: {
      url: payload.url || (payload.module ? `/?module=${payload.module}` : '/'),
      module: payload.module || 'overview',
    },
  };

  event.waitUntil(
    sw.registration.showNotification(payload.title || 'LIFETRACK', options)
  );
});

sw.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.url || '/';

  event.waitUntil(
    sw.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then(async (clientList) => {
        for (const client of clientList) {
          if ('focus' in client) {
            await client.focus();
            if (client.navigate && targetUrl) {
              await client.navigate(targetUrl);
            }
            return;
          }
        }
        await sw.clients.openWindow(targetUrl);
      })
  );
});
