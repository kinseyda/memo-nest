import { Preferences } from "@capacitor/preferences";

// Thin typed wrapper over @capacitor/preferences. On native it delegates to the
// plugin (Android shared prefs / iOS user defaults); the plugin's web
// implementation uses localStorage. All keys share a prefix to keep the store
// namespaced and trivially clearable.

const PREFIX = "memonest.";

export async function getPref<T>(key: string, fallback: T): Promise<T> {
  const { value } = await Preferences.get({ key: PREFIX + key });
  if (value === null) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export async function setPref(key: string, value: unknown): Promise<void> {
  await Preferences.set({ key: PREFIX + key, value: JSON.stringify(value) });
}

export async function removePref(key: string): Promise<void> {
  await Preferences.remove({ key: PREFIX + key });
}

// The external/backup server this device connects to, chosen on the login
// screen of native builds. Web builds never read it (the app always talks to
// the instance that served the page).
export async function getServerUrlSetting(): Promise<string | null> {
  return getPref<string | null>("serverUrl", null);
}

export async function saveServerUrlSetting(url: string): Promise<void> {
  await setPref("serverUrl", url);
}