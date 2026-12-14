import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import * as A from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import * as F from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import * as FN from "https://www.gstatic.com/firebasejs/10.14.1/firebase-functions.js";
import { firebaseConfig, functionsRegion, appCheckSiteKey } from "./config.js";

const useFirebaseEmulators = ["localhost", "127.0.0.1"].includes(location.hostname) && location.port === "5000";
const appConfig = useFirebaseEmulators
  ? { ...firebaseConfig, projectId: "demo-iskaashi", storageBucket: "demo-iskaashi.appspot.com" }
  : firebaseConfig;
const app = initializeApp(appConfig);
// Setup check: show a clear message instead of a page that never opens when config.js still has placeholders.
if (/^YOUR_/.test(firebaseConfig.apiKey || "")) {
  const banner = () => { const b = document.createElement("div"); b.setAttribute("role", "alert"); b.style.cssText = "position:fixed;left:0;right:0;bottom:0;z-index:99;padding:12px 16px;background:#7a1f1f;color:#fff;font:600 14px/1.4 system-ui,sans-serif;text-align:center"; b.textContent = "Dejinta Firebase lama dhammaystirin: ku qor furayaasha dhabta ah faylka assets/js/config.js."; document.body.append(b); };
  document.body ? banner() : addEventListener("DOMContentLoaded", banner);
}
if (appCheckSiteKey && !useFirebaseEmulators) {
  const AC = await import("https://www.gstatic.com/firebasejs/10.14.1/firebase-app-check.js");
  AC.initializeAppCheck(app, { provider: new AC.ReCaptchaV3Provider(appCheckSiteKey), isTokenAutoRefreshEnabled: true });
}
export const auth = A.getAuth(app);
// Offline-first (works across several open tabs): reads and writes keep working without a connection and sync later.
export const db = F.initializeFirestore(app, { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) });
const functions = FN.getFunctions(app, functionsRegion);
if (useFirebaseEmulators) {
  A.connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
  F.connectFirestoreEmulator(db, "127.0.0.1", 8081);
  FN.connectFunctionsEmulator(functions, "127.0.0.1", 5001);
}
// Server-side actions (payments, SMS, secrets). Payment secrets never reach the browser.
export const call = (name, data) => FN.httpsCallable(functions, name, { timeout: 120000 })(data).then((r) => r.data);
const chatMediaBase = useFirebaseEmulators
  ? `http://127.0.0.1:5001/${appConfig.projectId}/${functionsRegion}`
  : `https://${functionsRegion}-${appConfig.projectId}.cloudfunctions.net`;
const chatMediaUrl = (name, params) => `${chatMediaBase}/${name}?${new URLSearchParams(params)}`;
async function chatMediaRequest(user, url, options) {
  const token = await A.getIdToken(user);
  let response;
  try {
    response = await fetch(url, { ...options, headers: { ...(options?.headers || {}), Authorization: `Bearer ${token}` } });
  } catch {
    throw new Error("Lifaaqa lama gaarsiin server-ka. Hubi internetka oo isku day mar kale.");
  }
  if (!response.ok) {
    let message = "";
    try { message = (await response.json()).error || ""; } catch {}
    throw new Error(message || `Codsiga lifaaqa wuu fashilmay (${response.status}).`);
  }
  return response;
}
export async function uploadChatFile(user, file, id) {
  const type = String(file.type || "").split(";")[0];
  const response = await chatMediaRequest(user, chatMediaUrl("uploadMemberChatAttachment", { id, name: file.name }), {
    method: "POST", headers: { "Content-Type": type }, body: file,
  });
  return response.json();
}
export async function downloadChatFile(user, id) {
  return (await chatMediaRequest(user, chatMediaUrl("downloadMemberChatAttachment", { id }))).blob();
}
export async function uploadChatWallpaper(user, file, id) {
  const type = String(file.type || "").split(";")[0].toLowerCase();
  const response = await chatMediaRequest(user, chatMediaUrl("uploadChatWallpaper", { id, name: file.name }), {
    method: "POST", headers: { "Content-Type": type }, body: file,
  });
  return response.json();
}
export async function downloadChatWallpaper(user, path) {
  return (await chatMediaRequest(user, chatMediaUrl("downloadChatWallpaper", { path }))).blob();
}
export const deleteChatWallpaperFile = (path) => call("deleteChatWallpaper", { path });
export { A, F };
