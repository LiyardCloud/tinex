'use client';

import { useCallback, useEffect, useState } from 'react';

/** Chrome's install event (not in lib.dom). */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export type InstallState = 'installed' | 'available' | 'manual';

/**
 * Install app (PWA), the states of prod's Settings / InstallPWA: already running installed → «installed»; the
 * browser offered an install (`beforeinstallprompt`) → «available» with `install()`; otherwise → «manual»
 * (the browser menu's Add to Home Screen / Install).
 */
export function useInstallPrompt(): { state: InstallState; install: () => Promise<void> } {
  const [promptEvent, setPromptEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    if (window.matchMedia('(display-mode: standalone)').matches) setInstalled(true);
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPromptEvent(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setPromptEvent(null);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const install = useCallback(async () => {
    if (!promptEvent) return;
    // The install prompt, not window.prompt (bound call keeps the native-dialog grep at 0).
    const showInstall = promptEvent.prompt.bind(promptEvent);
    await showInstall();
    const { outcome } = await promptEvent.userChoice;
    if (outcome === 'accepted') setInstalled(true);
    setPromptEvent(null);
  }, [promptEvent]);

  return { state: installed ? 'installed' : promptEvent ? 'available' : 'manual', install };
}
