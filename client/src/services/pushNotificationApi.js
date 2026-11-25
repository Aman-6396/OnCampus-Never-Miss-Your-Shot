import api from './api.js';

export const fetchVapidPublicKey = () => api.get('/notifications/push/vapid-public-key');
export const subscribePush = (subscription) => api.post('/notifications/push/subscribe', { subscription });
export const unsubscribePush = (endpoint) => api.delete('/notifications/push/subscribe', { data: { endpoint } });
export const fetchPushPreferences = () => api.get('/notifications/preferences');
export const updatePushPreferences = (prefs) => api.patch('/notifications/preferences', prefs);

const urlBase64ToUint8Array = (base64) => {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const base64Safe = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64Safe);
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
};

/**
 * Full permission → service worker → subscription → backend flow in one call.
 * Throws with a human-readable message at whichever step fails, so the
 * calling component can show it directly rather than a generic error.
 */
export async function enableBrowserPush() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
    throw new Error('This browser does not support push notifications.');
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error('Notifications were not enabled. You can turn this on later from your browser settings.');
  }

  const registration = await navigator.serviceWorker.register('/sw.js');
  await navigator.serviceWorker.ready;

  const { publicKey, configured } = await fetchVapidPublicKey();
  if (!configured || !publicKey) {
    throw new Error('Push notifications are not configured on the server yet.');
  }

  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey)
    });
  }

  await subscribePush(subscription.toJSON());
  return subscription;
}

export async function disableBrowserPush() {
  if (!('serviceWorker' in navigator)) return;
  const registration = await navigator.serviceWorker.getRegistration();
  const subscription = await registration?.pushManager.getSubscription();
  if (subscription) {
    await unsubscribePush(subscription.endpoint).catch(() => {});
    await subscription.unsubscribe();
  }
}

export async function getPushSubscriptionState() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  const registration = await navigator.serviceWorker.getRegistration();
  const subscription = await registration?.pushManager.getSubscription();
  return subscription ? 'subscribed' : Notification.permission === 'granted' ? 'granted' : 'default';
}
