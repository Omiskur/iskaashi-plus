import { auth, A, db, F } from "./firebase.js";
import { $, ic, normPhone, phoneEmail } from "./common.js";
import { applyLanguage, getLanguage, languageOptions, normalizeLanguage } from "./i18n.js?v=3";

export const screen = (root, html, icon = "book") => { root.innerHTML = `<div class="center"><div class="card auth"><div class="logo">${ic(icon)}</div>${html}</div></div>`; applyLanguage(getLanguage(), root); };

// The admin controls the registration method. Existing accounts can always use their original email or phone.
export async function authForm(root, up, title = "Iskudan") {
  let method = "phone";
  try {
    const s = await F.getDoc(F.doc(db, "publicConfig", "membership"));
    if (s.exists()) method = ["phone", "email", "either"].includes(s.data().authMode) ? s.data().authMode : "phone";
  } catch {
    screen(root, `<h1>${title}</h1><p>Habka akoonka lama soo qaadi karo. Hubi internetka, kadibna dib u day.</p><button class="btn" onclick="location.reload()">Dib u day</button>`);
    return;
  }
  const identity = !up
    ? `<label>Email ama taleefan<input name="identity" type="text" autocomplete="username" placeholder="Email ama 61xxxxxxx" required></label>`
    : method === "phone"
      ? `<label>Taleefanka<input name="identity" type="tel" inputmode="tel" placeholder="61xxxxxxx" autocomplete="username" required></label>`
      : method === "email"
        ? `<label>Email<input name="identity" type="email" autocomplete="username" required></label>`
        : `<label>Email ama taleefan<input name="identity" type="text" autocomplete="username" placeholder="Email ama 61xxxxxxx" required></label>`;
  const methodLabel = method === "phone" ? "taleefan" : method === "email" ? "email" : "email ama taleefan";
  screen(root, `<h1>${title}</h1><p class="hint">${up ? `Habka akoon cusub: ${methodLabel}.` : `Akoon hore ku gal email-kii ama taleefankii aad ku diiwaangashatay. Habka akoon cusub: ${methodLabel}.`}</p><form id="af" class="form" data-auth-method="${method}">${up ? `<label>Magacaaga<input name="name" autocomplete="name" required></label>` : ""}${identity}${up ? `<label>Luqadda aad doorbidayso<select name="language" autocomplete="language">${languageOptions()}</select></label>` : ""}<label>Erayga sirta${up ? " (ugu yaraan 8 xaraf)" : ""}<input name="pw" type="password" minlength="${up ? 8 : 1}" autocomplete="${up ? "new-password" : "current-password"}" required></label><p class="err" id="ae" role="alert"></p><button class="btn">${up ? "Samee akoon" : "Gal"}</button></form>${up ? "" : '<button class="link" type="button" data-act="forgot-password">Ma illowday erayga sirta?</button>'}<button class="link" data-act="sw">${up ? "Akoon ayaan leeyahay — gal" : "Akoon cusub samee"}</button>`);
}

export function passwordResetForm(root, title, role = "member") {
  const phoneHelp = role === "admin"
    ? "Akoonnada lambarka telefoonka ku gala, la xiriir maamule kale ama qofka maamula mashruuca Firebase si uu kuu caawiyo."
    : "Akoonnada lambarka telefoonka ku gala, la xiriir maamulaha si uu kuugu dejiyo eray sir cusub.";
  screen(root, `<h1>Dib u hel erayga sirta</h1><p class="hint">Haddii akoonkaagu ku galo email, geli email-ka si link dib-u-dejin laguugu diro. ${phoneHelp}</p><form id="password-reset-form" class="form" data-reset-role="${role}"><label>Email ama taleefan<input name="identity" type="text" autocomplete="username" required></label><p class="err" id="password-reset-message" role="status" aria-live="polite"></p><button class="btn">Dir linkiga dib-u-dejinta</button></form><button class="link" type="button" data-act="reset-back">Ku noqo gelitaanka ${title ? `· ${title}` : ""}</button>`);
}

export async function submitPasswordReset(form) {
  const identity = String(new FormData(form).get("identity") || "").trim();
  const message = $("#password-reset-message");
  const phoneAccount = identity.toLowerCase().endsWith("@phone.iskaashato.app");
  if (!identity.includes("@") || phoneAccount) {
    const phone = normPhone(phoneAccount ? identity.slice(0, identity.indexOf("@")) : identity);
    const adminHelp = form.dataset.resetRole === "admin"
      ? "La xiriir maamule kale ama qofka maamula mashruuca Firebase."
      : "La xiriir maamulaha si uu eray sir cusub kuugu dejiyo.";
    message.textContent = phone
      ? `Akoonnada lambarka telefoonka ku gala ma heli karaan link email ah. ${adminHelp}`
      : `Geli email sax ah, ama ${adminHelp.toLowerCase()}`;
    return;
  }
  const email = identity.toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    message.textContent = "Geli email sax ah.";
    return;
  }
  try {
    await A.sendPasswordResetEmail(auth, email);
    message.textContent = "Haddii email-ku ku xiran yahay akoon, link dib-u-dejin ayaa laguugu soo diri doonaa. Hubi sanduuqa spam-ka sidoo kale.";
  } catch (error) {
    if (error.code === "auth/user-not-found") {
      message.textContent = "Haddii email-ku ku xiran yahay akoon, link dib-u-dejin ayaa laguugu soo diri doonaa. Hubi sanduuqa spam-ka sidoo kale.";
    } else if (error.code === "auth/too-many-requests") {
      message.textContent = "Codsiyo badan ayaa la diray. Sug dhowr daqiiqo ka hor intaadan mar kale isku dayin.";
    } else if (error.code === "auth/network-request-failed") {
      message.textContent = "Internetka lama xiriiri karo. Hubi xiriirka oo mar kale isku day.";
    } else {
      message.textContent = "Linkiga dib-u-dejinta lama diri karin. Isku day mar kale ama la xiriir maamulka.";
    }
  }
}

export const signup = { busy: false };
// Creates the pending profile (retries once). Also used to repair an account whose profile was never written.
export async function saveProfile(user, name, phone, email, language = getLanguage()) {
  const data = { name, phone, email, language: normalizeLanguage(language), role: "pending", created: F.serverTimestamp() };
  try { await F.setDoc(F.doc(db, "users", user.uid), data); } catch { await F.setDoc(F.doc(db, "users", user.uid), data); }
}

export async function submitAuth(f, up) {
  const d = Object.fromEntries(new FormData(f)), e = $("#ae");
  e.textContent = "";
  const method = f.dataset.authMethod || "phone", identity = String(d.identity || "").trim();
  const useEmail = up ? method === "email" || (method === "either" && identity.includes("@")) : identity.includes("@");
  const phone = useEmail ? "" : normPhone(identity);
  const email = useEmail ? identity.toLowerCase() : phone ? phoneEmail(phone) : "";
  if (useEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { e.textContent = "Email sax ah geli."; return; }
  if (!useEmail && !phone) { e.textContent = "Lambarka taleefanka waa khalad (tus. 61xxxxxxx)."; return; }
  try {
    if (up) {
      signup.busy = true;
      const c = await A.createUserWithEmailAndPassword(auth, email, d.pw);
      const language = normalizeLanguage(d.language);
      await saveProfile(c.user, d.name.trim(), phone, email, language);
      applyLanguage(language);
    } else await A.signInWithEmailAndPassword(auth, email, d.pw);
  } catch (x) {
    // The sign-up message is deliberately generic so it cannot be used to find out which numbers are registered.
    e.textContent = ({ "auth/invalid-credential": "Email/taleefan ama erayga sirta waa khalad.", "auth/email-already-in-use": "Akoonka lama samayn karo. Haddii aad horay u diiwaangashay, gal; haddii kale la xiriir maamulaha.", "auth/weak-password": "Erayga sirta waa ugu yaraan 8 xaraf.", "auth/too-many-requests": "Isku day badan. Sug wax yar kadibna isku day mar kale.", "auth/network-request-failed": "Internetka ma shaqeynayo. Hubi xiriirka." })[x.code] || "Wax khalad ah ayaa dhacay. Isku day mar kale.";
  } finally { signup.busy = false; }
}
