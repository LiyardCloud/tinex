"use client";

import { useCallback, useEffect, useState } from "react";
import { fetchPushKey, removePushSubscription, savePushSubscription } from "@/hooks/data";
import { deviceName, pushSupport, type PushSupport, vapidKeyBytes } from "./push";

/** null: not read yet (first render on the server or before the effect). */
export interface PushState {
  support: PushSupport | null;
  /** This browser has a push subscription. */
  on: boolean;
}

function readSupport(): PushSupport {
  const n = navigator as Navigator & { standalone?: boolean };
  return pushSupport({
    userAgent: n.userAgent,
    maxTouchPoints: n.maxTouchPoints ?? 0,
    standalone: window.matchMedia?.("(display-mode: standalone)").matches || n.standalone === true,
    hasPushManager: "PushManager" in window,
    hasServiceWorker: "serviceWorker" in n,
    permission: typeof Notification === "undefined" ? null : Notification.permission,
  });
}

const device = () => deviceName(navigator.userAgent, navigator.maxTouchPoints ?? 0);
const registration = async () => (await navigator.serviceWorker.getRegistration()) ?? navigator.serviceWorker.register("/sw.js");

/**
 * This device's push state and the Turn on / Turn off actions (Settings · Notifications, TNX-128). When the browser
 * already has a subscription it is saved on the server again on open: the server may have dropped its copy.
 */
export function usePush() {
  const [state, setState] = useState<PushState>({ support: null, on: false });

  useEffect(() => {
    let alive = true;
    const support = readSupport();
    if (support !== "ready") {
      setState({ support, on: false });
      return;
    }
    void (async () => {
      const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
      if (!alive) return;
      setState({ support, on: !!sub });
      if (sub) await savePushSubscription(sub.toJSON(), device()).catch((e) => console.warn("Couldn't resync the push subscription", e));
    })();
    return () => {
      alive = false;
    };
  }, []);

  /** Must run from a click: Safari asks for the permission only inside a user gesture. */
  const turnOn = useCallback(async (): Promise<"on" | "denied"> => {
    const permission = await Notification.requestPermission();
    if (permission !== "granted") {
      setState({ support: readSupport(), on: false });
      return "denied";
    }
    const reg = await registration();
    await navigator.serviceWorker.ready;
    const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: vapidKeyBytes(await fetchPushKey()) }));
    try {
      await savePushSubscription(sub.toJSON(), device());
    } catch (e) {
      // The server doesn't know this device: drop the browser's subscription too, so the card doesn't show «On».
      await sub.unsubscribe().catch(() => undefined);
      throw e;
    }
    setState({ support: "ready", on: true });
    return "on";
  }, []);

  const turnOff = useCallback(async () => {
    const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
    if (sub) {
      await removePushSubscription(sub.endpoint);
      await sub.unsubscribe();
    }
    setState((s) => ({ ...s, on: false }));
  }, []);

  return { ...state, turnOn, turnOff };
}
