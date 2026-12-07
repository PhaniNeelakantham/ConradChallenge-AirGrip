import { useEffect, useState } from "react";
import { staffClient } from "../backend/client";

// Phone and desktop notifications for therapists (Web Push). The Clinic's own
// service worker receives them; api/notify.js sends them when a resident writes.
const VAPID_KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY;
const SW_URL = "/therapist-sw.js";
const SCOPE = "/therapist";

export const pushSupported = () =>
  typeof window !== "undefined" &&
  "serviceWorker" in navigator &&
  "PushManager" in window &&
  "Notification" in window &&
  Boolean(VAPID_KEY);

// iPhones and iPads only allow notifications for apps added to the home screen
export const needsInstallFirst = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) &&
  !window.matchMedia("(display-mode: standalone)").matches &&
  !navigator.standalone;

export function registerClinicWorker() {
  if (!("serviceWorker" in navigator)) return;
  navigator.serviceWorker.register(SW_URL, { scope: SCOPE }).catch(() => {});
}

const toKey = (base64) => {
  const padded = `${base64}${"=".repeat((4 - (base64.length % 4)) % 4)}`.replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
};

async function registration() {
  return (await navigator.serviceWorker.getRegistration(SCOPE)) ?? navigator.serviceWorker.register(SW_URL, { scope: SCOPE });
}

// "unsupported" | "install-first" | "blocked" | "off" | "on"
export async function notificationState() {
  if (!pushSupported()) return needsInstallFirst() ? "install-first" : "unsupported";
  if (Notification.permission === "denied") return "blocked";
  const reg = await navigator.serviceWorker.getRegistration(SCOPE);
  const sub = await reg?.pushManager.getSubscription();
  return sub && Notification.permission === "granted" ? "on" : "off";
}

// Ask permission, subscribe this browser, and save it for the signed-in therapist
export async function enableNotifications(orgId) {
  const permission = await Notification.requestPermission();
  if (permission !== "granted") throw new Error(permission === "denied" ? "blocked" : "dismissed");
  const reg = await registration();
  await navigator.serviceWorker.ready;
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toKey(VAPID_KEY) }));
  const json = sub.toJSON();
  const { error } = await staffClient.rpc("save_push_subscription", {
    sub_endpoint: json.endpoint,
    sub_p256dh: json.keys.p256dh,
    sub_auth: json.keys.auth,
    org: orgId,
    label: navigator.userAgent.slice(0, 120),
  });
  if (error) throw new Error(error.message);
}

export async function disableNotifications() {
  const reg = await navigator.serviceWorker.getRegistration(SCOPE);
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  await staffClient.from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
  await sub.unsubscribe();
}

// The current state, kept fresh; refresh() after enabling or disabling
export function useNotificationState() {
  const [state, setState] = useState("checking");
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let alive = true;
    notificationState().then((s) => alive && setState(s), () => alive && setState("unsupported"));
    return () => {
      alive = false;
    };
  }, [version]);
  return [state, () => setVersion((v) => v + 1)];
}

// A notification was tapped while the Clinic was already open: go to that chat
export function useOpenFromNotification(onOpen) {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return undefined;
    const onMessage = (e) => {
      if (e.data?.type === "open-url") onOpen(new URL(e.data.url, location.origin));
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, [onOpen]);
}
