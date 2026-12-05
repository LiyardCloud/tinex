// Plain module (not "use client"): the root layout (a server component) inlines the script below.

/** localStorage key of the display prefs (lib/prefs.tsx). */
export const PREFS_KEY = "tinex:prefs";

/**
 * Inline script for <head>: sets the theme class before first paint so there
 * is no light/dark flash. Keep it dependency-free.
 */
export const themeInitScript = `(function(){try{var p=JSON.parse(localStorage.getItem(${JSON.stringify(PREFS_KEY)})||"{}");var t=p.theme==="light"?"light":"dark";var r=document.documentElement;r.classList.toggle("dark",t==="dark");r.style.colorScheme=t;}catch(e){document.documentElement.classList.add("dark");}})();`;
