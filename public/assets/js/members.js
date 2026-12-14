import { auth, A, db, F, call, uploadChatFile, downloadChatFile, downloadChatWallpaper } from "./firebase.js";
import { applyTheme } from "./theme.js?v=1";
import { payLogos, onWalletInput, payStatus, isManualWallet, capturePaymentForm, restorePaymentForm } from "./pay-ui.js";
import { $, esc, uid, money, sum, bal, memIn, memName, unpaid, late, digits, initials, profileDisplayName, byDate, txForm, readTx, txRow, ic, roleNames, hasRole, isPendingProfileWrite, auditFields, canPrintOthers, normPhone, DUES, WALLETS, CHAT_BACKGROUNDS, payOptions, PUBLIC_PAYMENT_CATEGORIES } from "./common.js?v=30";
import { D, watch, stop, add, set, logit } from "./data.js";
import { reportView, shareText } from "./reports.js";
import { ms, inboxItems, notifyButtons, bellPanel, envelopePanel, markRead, printReceipt } from "./notify-ui.js?v=23";
import { screen as S, authForm, submitAuth, passwordResetForm, submitPasswordReset, signup, saveProfile } from "./auth-ui.js?v=4";
import { applyLanguage, getLanguage, languageOptions, languageLocale, normalizeLanguage, setLanguage } from "./i18n.js?v=3";
import { byId, pathLabel, childrenMap, searchNodes } from "./lineage-core.js";

// Member reports are available to all approved accounts; contact details and write actions stay role-gated.
const root = $("#app"), screen = (h) => S(root, h);
const initialAuthMode = new URLSearchParams(location.search).get("register") === "1" ? "up" : "in";
let flashT = 0;
let U = null, P = null, tab = "home", mode = "in", busy = false, flt = "all", q = "", lim = 30, memberQuery = "", ev = null, sec = "list", flash = "", authMode = initialAuthMode, unsub = null, started = false, missing = false, profileError = false, pendingProfileSync = false, noticeOpen = false, lastPayUpdatedAt = null;
let rs = { k: "g", a: "", b: "", m: "" };
let reqFor = null, envOpen = false, rcptOpen = null, stm = { from: "", to: "", memberId: "", data: null, busy: false, err: "" };
const can = (...r) => hasRole(P, ...r);
const CHAT_ROLES = ["member", "admin", "treasurer", "secretary", "membership_coordinator", "collector", "auditor", "adder", "expense_recorder", "communications_officer", "registrar", "viewer"];
const canChat = () => can(...CHAT_ROLES);
const isRegistrar = () => can("registrar") && !can("admin", "treasurer");
const canIn = () => can("admin", "treasurer", "adder", "collector", "registrar") || perm("collect"), canOut = () => can("admin", "treasurer");
const canRecordExpense = () => can("admin", "treasurer", "expense_recorder");
const canManageMembers = () => can("admin", "treasurer", "secretary", "membership_coordinator"), canContact = () => can("admin", "treasurer", "secretary", "membership_coordinator", "collector");
const canSendNotices = () => can("communications_officer");
// Wallet payments need the admin to enable them, and a per-person permission for adders/viewers (treasurer/admin always have it).
const perm = (k) => can("admin", "treasurer") || (k === "collect" && can("collector")) || (can("adder", "viewer") && P?.perms?.[k] === true);
const linkedMembershipActive = () => !P?.memberId || ["admin", "treasurer"].some((r) => can(r)) || D.members.find((m) => m.id === P.memberId)?.membershipStatus !== "suspended" && D.members.find((m) => m.id === P.memberId)?.membershipStatus !== "removed";
const canPay = () => perm("pay") && !!D.cfg.pay?.on && linkedMembershipActive(), canCollect = () => perm("collect") && !!D.cfg.pay?.on;
const CHAT_PAGE_SIZE = 50, CHAT_MAX_LENGTH = 1000, CHAT_FILE_MAX = 10 * 1024 * 1024, CHAT_AUDIO_MAX_SECONDS = 180;
const CHAT_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const CHAT_AUDIO_TYPES = new Set(["audio/webm", "audio/mp4", "audio/mpeg", "audio/ogg", "audio/wav", "audio/x-wav", "audio/x-m4a", "audio/aac"]);
const chatBackgroundId = () => D.cfg.chatBackground === "custom" && D.cfg.chatWallpaper?.path
  ? "custom"
  : CHAT_BACKGROUNDS.find((background) => background.id === D.cfg.chatBackground)?.id || CHAT_BACKGROUNDS[0].id;
let chatUnsub = null, chatNewestDocs = [], chatOlderDocs = [], chatMessages = [], chatPendingMessages = [], chatHasOlder = false, chatLoading = false, chatLoadingOlder = false, chatSending = false, chatDraft = "", chatError = "", chatAudioFallback = false, chatLastSentAt = 0, chatDeleting = new Set();
let pendingChatFile = null, chatRecorder = null, chatRecorderStream = null, chatRecordingStarting = false, chatDiscardRecording = false, chatRecordingSend = false, chatRecordingContext = null, chatRecordingAnalyser = null, chatRecordingFrame = null, chatRecordingElapsed = 0, chatRecordingStartedAt = 0, chatRecordingLastDisplayedSecond = -1, chatEmojiOpen = false;
let chatAttachmentUrls = new Map(), chatAttachmentLoading = new Set(), chatAttachmentErrors = new Map();
let chatWallpaperUrl = "", chatWallpaperPath = "", chatWallpaperLoading = false, chatWallpaperError = "";
const chatMillis = (m) => m?.createdAt instanceof Date ? m.createdAt.getTime() : m?.createdAt?.toMillis?.() || m?.createdAt?.__t || 0;
const chatFileKind = (type) => CHAT_IMAGE_TYPES.has(type) ? "image" : CHAT_AUDIO_TYPES.has(type) ? "audio" : type === "application/pdf" ? "pdf" : "";
const chatFileSize = (size) => size < 1024 * 1024 ? `${Math.max(1, Math.ceil(size / 1024))} KB` : `${(size / (1024 * 1024)).toFixed(1)} MB`;
const CHAT_COMPOSER_ICONS = {
  plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  sticker: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11.5A7.5 7.5 0 0 1 12.5 19H4V8a6 6 0 0 1 6-6h10z"/><path d="M20 12h-4a4 4 0 0 0-4 4v3"/></svg>',
  camera: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h3l2-3h6l2 3h3a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z"/><circle cx="12" cy="13" r="4"/></svg>',
  mic: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4m-4 0h8"/></svg>',
  stop: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>',
  trash: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6m5 4v6m4-6v6"/></svg>',
  pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5h3v14H8zM15 5h3v14h-3z"/></svg>',
  send: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/></svg>',
};
function refreshChatMessages() {
  const docs = [...chatOlderDocs, ...chatNewestDocs];
  const serverIds = new Set(docs.map((doc) => doc.id));
  chatPendingMessages = chatPendingMessages.filter((message) => !serverIds.has(message.id));
  const messages = new Map(chatPendingMessages.map((message) => [message.id, message]));
  for (const doc of docs) messages.set(doc.id, { id: doc.id, ...doc.data() });
  chatMessages = [...messages.values()].sort((a, b) => chatMillis(a) - chatMillis(b) || a.id.localeCompare(b.id));
  const live = new Set(chatMessages.filter((message) => message.attachment && !message.deleted).map((message) => message.id));
  for (const [id, url] of chatAttachmentUrls) if (!live.has(id)) { URL.revokeObjectURL(url); chatAttachmentUrls.delete(id); }
  for (const id of chatAttachmentErrors.keys()) if (!live.has(id)) chatAttachmentErrors.delete(id);
}
function stopChat() {
  chatUnsub?.(); chatUnsub = null;
}
function stopChatRecording(discard = false) {
  chatDiscardRecording = discard;
  chatRecordingSend = false;
  if (chatRecorder && chatRecorder.state !== "inactive") {
    chatRecorder.stop();
    return;
  }
  releaseChatRecording();
}
function releaseChatRecording() {
  if (chatRecordingFrame !== null) cancelAnimationFrame(chatRecordingFrame);
  chatRecordingFrame = null; chatRecordingAnalyser = null;
  const context = chatRecordingContext;
  chatRecordingContext = null;
  if (context && context.state !== "closed") context.close().catch(() => {});
  chatRecorderStream?.getTracks().forEach((track) => track.stop());
  chatRecorderStream = null; chatRecordingStarting = false; chatRecorder = null;
}
function recordingElapsedMs() {
  return chatRecordingElapsed + (chatRecorder?.state === "recording" ? performance.now() - chatRecordingStartedAt : 0);
}
function recordingTime(ms) {
  const seconds = Math.min(CHAT_AUDIO_MAX_SECONDS, Math.floor(ms / 1000));
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}
function updateChatRecording() {
  if (!chatRecorder) return;
  const elapsed = recordingElapsedMs(), seconds = Math.floor(elapsed / 1000);
  if (seconds !== chatRecordingLastDisplayedSecond) {
    chatRecordingLastDisplayedSecond = seconds;
    const timer = $("#chat-recording-timer");
    if (timer) timer.textContent = recordingTime(elapsed);
  }
  if (elapsed >= CHAT_AUDIO_MAX_SECONDS * 1000) {
    chatError = "Duubista 3 daqiiqo ah way dhammaatay.";
    finishChatRecording(false);
    return;
  }
  if (chatRecordingAnalyser && chatRecorder.state === "recording") {
    const samples = new Uint8Array(chatRecordingAnalyser.frequencyBinCount);
    chatRecordingAnalyser.getByteFrequencyData(samples);
    const bars = document.querySelectorAll("#chat-recording-waveform i");
    for (let i = 0; i < bars.length; i++) {
      const bin = samples[Math.min(samples.length - 1, Math.floor((i / bars.length) * samples.length))] || 0;
      bars[i].style.setProperty("--bar-level", String(Math.max(8, Math.round((bin / 255) * 100))));
    }
  }
  chatRecordingFrame = requestAnimationFrame(updateChatRecording);
}
function finishChatRecording(send) {
  if (!chatRecorder || chatRecorder.state === "inactive") return;
  if (send && Date.now() - chatLastSentAt < 1600) {
    chatError = "Sug ilbiriqsi yar ka hor fariinta xigta.";
    render(true);
    return;
  }
  chatDiscardRecording = false;
  chatRecordingSend = send;
  if (chatRecorder.state === "recording" || chatRecorder.state === "paused") chatRecorder.stop();
}
function toggleChatRecordingPause() {
  if (!chatRecorder) return;
  if (chatRecorder.state === "recording") {
    chatRecordingElapsed += performance.now() - chatRecordingStartedAt;
    chatRecorder.pause();
    render(true);
  } else if (chatRecorder.state === "paused") {
    chatRecorder.resume();
    chatRecordingStartedAt = performance.now();
    render(true);
  }
}
function resetChat() {
  stopChat(); stopChatRecording(true);
  chatAttachmentUrls.forEach((url) => URL.revokeObjectURL(url));
  chatAttachmentUrls.clear(); chatAttachmentLoading.clear(); chatAttachmentErrors.clear();
  if (chatWallpaperUrl) URL.revokeObjectURL(chatWallpaperUrl);
  chatWallpaperUrl = ""; chatWallpaperPath = ""; chatWallpaperLoading = false; chatWallpaperError = "";
  chatNewestDocs = []; chatOlderDocs = []; chatMessages = []; chatHasOlder = false;
  chatLoading = false; chatLoadingOlder = false; chatSending = false; chatDraft = ""; chatError = ""; chatAudioFallback = false; chatLastSentAt = 0; chatDeleting = new Set(); chatPendingMessages = []; pendingChatFile = null; chatEmojiOpen = false;
}
function loadChatWallpaper() {
  const path = D.cfg.chatBackground === "custom" ? D.cfg.chatWallpaper?.path : "";
  if (!path) {
    if (chatWallpaperUrl) URL.revokeObjectURL(chatWallpaperUrl);
    chatWallpaperUrl = ""; chatWallpaperPath = ""; chatWallpaperError = "";
    return;
  }
  if (chatWallpaperPath === path || chatWallpaperLoading) return;
  if (chatWallpaperUrl) URL.revokeObjectURL(chatWallpaperUrl);
  chatWallpaperUrl = ""; chatWallpaperPath = path; chatWallpaperError = "";
  const userId = U?.uid;
  chatWallpaperLoading = true;
  downloadChatWallpaper(U, path).then((blob) => {
    if (U?.uid === userId && D.cfg.chatBackground === "custom" && D.cfg.chatWallpaper?.path === path) chatWallpaperUrl = URL.createObjectURL(blob);
  }).catch((error) => {
    if (U?.uid === userId && D.cfg.chatWallpaper?.path === path) chatWallpaperError = error.message || "Asalka chat-ka lama soo dejin karin.";
  }).finally(() => {
    chatWallpaperLoading = false;
    if (tab === "chat" && U?.uid === userId) render(true);
  });
}
function loadChatAttachments() {
  for (const message of chatMessages) {
    if (!message.attachment || message.deleted || chatAttachmentUrls.has(message.id) || chatAttachmentLoading.has(message.id) || chatAttachmentErrors.has(message.id)) continue;
    const userId = U?.uid;
    chatAttachmentLoading.add(message.id);
    downloadChatFile(U, message.id).then((blob) => {
      if (U?.uid === userId && message.attachment) chatAttachmentUrls.set(message.id, URL.createObjectURL(blob));
    }).catch((error) => {
      if (U?.uid === userId) chatAttachmentErrors.set(message.id, error.message || "Lifaaqa lama soo dejin karin.");
    }).finally(() => {
      chatAttachmentLoading.delete(message.id);
      if (tab === "chat" && U?.uid === userId) render(true);
    });
  }
}
function startChat() {
  if (chatUnsub || !U || !canChat()) return;
  chatLoading = !chatMessages.length; chatError = "";
  const feed = F.query(F.collection(db, "memberChat"), F.orderBy("createdAt", "desc"), F.limit(CHAT_PAGE_SIZE));
  chatUnsub = F.onSnapshot(feed, (snapshot) => {
    chatNewestDocs = snapshot.docs;
    refreshChatMessages();
    chatHasOlder = snapshot.docs.length === CHAT_PAGE_SIZE;
    chatLoading = false; chatError = "";
    loadChatAttachments();
    if (tab === "chat") render(true);
  }, () => {
    chatUnsub = null; chatLoading = false;
    chatError = "Wada sheekaysiga lama soo dejin karo. Hubi internetka iyo oggolaanshaha akoonkaaga.";
    if (tab === "chat") render(true);
  });
}
async function loadOlderChat() {
  if (chatLoadingOlder || !chatHasOlder || !canChat()) return;
  const cursor = chatOlderDocs[chatOlderDocs.length - 1] || chatNewestDocs[chatNewestDocs.length - 1];
  if (!cursor) return;
  chatLoadingOlder = true; chatError = ""; render(true);
  try {
    const older = await F.getDocs(F.query(F.collection(db, "memberChat"), F.orderBy("createdAt", "desc"), F.startAfter(cursor), F.limit(CHAT_PAGE_SIZE)));
    chatOlderDocs.push(...older.docs);
    chatHasOlder = older.docs.length === CHAT_PAGE_SIZE;
    refreshChatMessages();
    loadChatAttachments();
  } catch {
    chatError = "Fariimihii hore lama soo dejin karin. Isku day mar kale.";
  } finally {
    chatLoadingOlder = false;
    if (tab === "chat") render(true);
  }
}
async function deleteChatMessage(id) {
  const message = chatMessages.find((item) => item.id === id);
  if (!message || !(message.uid === U?.uid || can("admin"))) return deny();
  chatDeleting.add(id); render(true);
  try {
    await call("deleteMemberChatMessage", { id });
  } catch (error) {
    chatError = error.message || "Fariinta lama tirtiri karin. Hubi internetka iyo oggolaanshahaaga.";
  } finally {
    chatDeleting.delete(id);
    if (tab === "chat") render(true);
  }
}
function attachmentView(message) {
  const attachment = message.attachment;
  if (!attachment || message.deleted) return "";
  const name = esc(attachment.name || "Lifaaq");
  const url = chatAttachmentUrls.get(message.id);
  const status = chatAttachmentLoading.has(message.id) ? '<small class="hint">Lifaaqa waa la furayaa…</small>'
    : chatAttachmentErrors.has(message.id) ? `<small class="hint" role="status">${esc(chatAttachmentErrors.get(message.id))}</small>` : "";
  if (!url) return `<div class="member-chat-attachment">${status || '<small class="hint">Lifaaqa lama heli karo.</small>'}</div>`;
  if (attachment.kind === "image") return `<a class="member-chat-attachment image" href="${url}" target="_blank" rel="noopener"><img src="${url}" alt="${name}" loading="lazy"><small>${name} · ${chatFileSize(attachment.size || 0)}</small></a>`;
  if (attachment.kind === "audio") return `<div class="member-chat-attachment audio"><audio controls preload="none" src="${url}"></audio><small>${name} · ${chatFileSize(attachment.size || 0)}</small></div>`;
  return `<a class="member-chat-attachment pdf" href="${url}" download="${name}"><span aria-hidden="true">PDF</span><span>${name}<small>${chatFileSize(attachment.size || 0)} · Soo dejiso</small></span></a>`;
}
function chatView() {
  if (!canChat()) return '<section class="card"><h2>Wada sheekeysi</h2><p>Oggolaanshaha akoonkaagu kuma filna wada sheekaysiga xubnaha.</p></section>';
  const rows = chatMessages.map((message) => {
    const own = message.uid === U?.uid, deleted = message.deleted === true;
    const date = message.createdAt instanceof Date ? message.createdAt : message.createdAt?.toDate?.();
    const delivery = message.pending === "sending" ? '<small class="member-chat-delivery" role="status">Diraya…</small>' : message.pending === "sent" ? '<small class="member-chat-delivery">La diray</small>' : "";
    return `<article class="member-chat-message${own ? " own" : ""}${deleted ? " deleted" : ""}"${message.pending ? ` data-chat-pending="${message.pending}"` : ""}><header><b>${esc(own ? "Adiga" : message.name || "Xubin")}</b>${date ? `<time datetime="${esc(date.toISOString())}">${esc(date.toLocaleString(languageLocale(P.language || getLanguage())))}</time>` : ""}${delivery}</header>${message.text ? `<p>${deleted ? "Fariintan waa la tirtiray." : esc(message.text)}</p>` : deleted ? "<p>Fariintan waa la tirtiray.</p>" : ""}${attachmentView(message)}${!deleted && (own || can("admin")) ? `<button type="button" class="member-chat-delete" data-chat-delete="${esc(message.id)}"${chatDeleting.has(message.id) ? " disabled" : ""}>Tirtir</button>` : ""}</article>`;
  }).join("");
  const recording = chatRecorder && chatRecorder.state !== "inactive";
  const recordingBar = recording ? `<div class="member-chat-recording-bar" data-recording-state="${chatRecorder.state}">
      <div class="member-chat-recording-live"><span class="member-chat-recording-dot"></span><time id="chat-recording-timer" aria-live="off">${recordingTime(recordingElapsedMs())}</time><div id="chat-recording-waveform" class="member-chat-waveform" role="img" aria-label="Muuqaalka heerka codka">${Array.from({ length: 28 }, () => "<i></i>").join("")}</div></div>
      <div class="member-chat-recording-controls">
        <button type="button" class="member-chat-record-control member-chat-record-cancel" data-chat-record-cancel aria-label="Tirtir duubista" title="Tirtir duubista">${CHAT_COMPOSER_ICONS.trash}</button>
        <button type="button" class="member-chat-record-control member-chat-record-pause" data-chat-record-pause aria-label="${chatRecorder.state === "paused" ? "Sii wad duubista" : "Hakiso duubista"}" title="${chatRecorder.state === "paused" ? "Sii wad duubista" : "Hakiso duubista"}">${chatRecorder.state === "paused" ? CHAT_COMPOSER_ICONS.mic : CHAT_COMPOSER_ICONS.pause}</button>
        <button type="button" class="member-chat-record-control member-chat-record-send" data-chat-record-send aria-label="Dir codka" title="Dir codka">${CHAT_COMPOSER_ICONS.send}</button>
      </div>
    </div>` : "";
  const inputDisabled = chatSending || recording || chatRecordingStarting;
  const pending = pendingChatFile ? `<div class="member-chat-pending"><span>${esc(pendingChatFile.name)} · ${chatFileSize(pendingChatFile.size)}</span><button type="button" class="member-chat-pending-remove" data-chat-file-remove aria-label="Ka saar lifaaqa">×</button></div>` : "";
  const action = chatRecordingStarting
    ? `<button type="button" class="member-chat-action member-chat-mic" data-chat-record aria-label="Makarafoonka waa la furayaa" title="Makarafoonka waa la furayaa" disabled>${CHAT_COMPOSER_ICONS.mic}</button>`
    : recording
      ? ""
      : chatDraft.trim() || pendingChatFile
        ? `<button class="member-chat-action member-chat-send" type="submit" aria-label="${chatSending ? "Waa la dirayaa" : "Dir fariinta"}" title="Dir fariinta"${chatSending ? " disabled" : ""}>${CHAT_COMPOSER_ICONS.send}</button>`
        : `<button type="button" class="member-chat-action member-chat-mic" data-chat-record aria-label="${chatSending ? "Waa la dirayaa" : "Duub cod"}" title="Duub cod"${chatSending ? " disabled" : ""}>${CHAT_COMPOSER_ICONS.mic}</button>`;
  const emojiPicker = chatEmojiOpen ? `<div class="member-chat-emoji-picker" role="group" aria-label="Emojiyada degdegga ah">${["🙂", "👍", "❤️", "😂", "🙏", "🎉"].map((emoji) => `<button type="button" data-chat-emoji="${emoji}" aria-label="Ku dar ${emoji}">${emoji}</button>`).join("")}</div>` : "";
  const log = chatLoading ? '<p class="empty">Fariimaha waa la soo dejinayaa…</p>' : rows || (chatError ? "" : '<p class="empty">Weli fariin lama dirin. Noqo qofka ugu horreeya ee wax qora.</p>');
  return `<section class="member-chat">
    <header class="member-chat-heading"><div><h2>Wada sheekeysiga xubnaha</h2><p class="hint">Kooxda guud · xubnaha akoonnadoodu firfircoon yihiin</p></div><span class="chip ok">Koox</span></header>
    <div class="card member-chat-guidance"><b>Isticmaal si xushmad leh</b><p>Fariimaha waxaa arki kara xubnaha la ansixiyay. Ha wadaagin PIN, eray-sir ama xog gaar ah. Maamuluhu wuu tirtiri karaa fariimaha aan habboonayn.</p></div>
    ${chatError ? `<div class="note warn" role="alert">${esc(chatError)}${chatAudioFallback ? ' <button type="button" class="chip" data-chat-audio-fallback>Dooro ama duub codka taleefanka</button>' : ""}${!chatUnsub ? ' <button type="button" class="chip" data-chat-retry>Dib u tijaabi</button>' : ""}</div>` : ""}
    ${chatWallpaperError ? `<div class="note warn" role="alert">Asalka chat-ka lama soo dejin karin: ${esc(chatWallpaperError)} Fariimaha weli way shaqaynayaan. <button type="button" class="chip" data-chat-wallpaper-retry>Dib u tijaabi</button></div>` : ""}
    ${chatHasOlder ? `<button type="button" class="btn ghost member-chat-older" data-chat-older${chatLoadingOlder ? " disabled" : ""}>${chatLoadingOlder ? "Waa la soo dejinayaa…" : "Soo rar fariimihii hore"}</button>` : ""}
    <div id="chat-list" class="member-chat-list" data-wallpaper="${chatBackgroundId()}" role="log" aria-label="Fariimaha kooxda" aria-live="polite" aria-relevant="additions text">${log}</div>
    <form id="chat-form" class="member-chat-form">
      <label class="sr-only" for="chat-input">Fariin u dir kooxda</label>
      ${pending}
      ${recordingBar}
      <div class="member-chat-composer"${recording ? " hidden" : ""}>
        <label class="member-chat-action member-chat-attach" for="chat-file" aria-label="Ku lifaaq fayl" title="Ku lifaaq sawir, PDF ama cod">${CHAT_COMPOSER_ICONS.plus}<input id="chat-file" type="file" accept="image/jpeg,image/png,image/webp,application/pdf,audio/webm,audio/mp4,audio/mpeg,audio/ogg,audio/wav,audio/x-wav,audio/x-m4a,audio/aac"${inputDisabled ? " disabled" : ""} hidden></label>
        <input id="chat-audio-capture" type="file" accept="audio/*" capture="user"${inputDisabled ? " disabled" : ""} hidden>
        <div class="member-chat-field">${emojiPicker}<textarea class="member-chat-input" id="chat-input" name="text" rows="1" maxlength="${CHAT_MAX_LENGTH}" placeholder="Fariin" aria-label="Fariin u dir kooxda"${inputDisabled ? " disabled" : ""}>${esc(chatDraft)}</textarea><button type="button" class="member-chat-action member-chat-sticker" data-chat-emoji-toggle aria-label="Ku dar emoji" title="Ku dar emoji"${inputDisabled ? " disabled" : ""}>${CHAT_COMPOSER_ICONS.sticker}</button></div>
        <label class="member-chat-action member-chat-camera" for="chat-image" aria-label="Sawir qaad ama dooro" title="Sawir qaad ama dooro">${CHAT_COMPOSER_ICONS.camera}<input id="chat-image" type="file" accept="image/jpeg,image/png,image/webp" capture="environment"${inputDisabled ? " disabled" : ""} hidden></label>
        ${action}
      </div>
      <div class="member-chat-composer-meta"><small id="chat-count" aria-live="polite">${chatDraft.length}/${CHAT_MAX_LENGTH}</small><small class="member-chat-limits">Fayl kasta ilaa 10 MB · codku ilaa 3 daqiiqo</small></div>
    </form>
  </section>`;
}

function stageChatFile(file) {
  pendingChatFile = file; chatError = ""; chatAudioFallback = false; chatDraft = $("#chat-input")?.value ?? chatDraft;
  if (tab === "chat") render(true);
}
function insertChatEmoji(emoji) {
  const input = $("#chat-input");
  if (!input || input.disabled) return;
  const start = input.selectionStart ?? input.value.length, end = input.selectionEnd ?? start;
  chatDraft = `${input.value.slice(0, start)}${emoji}${input.value.slice(end)}`;
  const caret = start + emoji.length;
  input.value = chatDraft;
  input.focus({ preventScroll: true }); input.setSelectionRange(caret, caret);
  chatEmojiOpen = false; render(true);
}
function selectChatFile(file) {
  if (!file) return;
  pendingChatFile = null; chatError = ""; chatDraft = $("#chat-input")?.value ?? chatDraft;
  const type = String(file.type || "").split(";")[0].toLowerCase(), kind = chatFileKind(type);
  if (!kind || file.size <= 0 || file.size > CHAT_FILE_MAX) {
    chatError = "Nooca faylka lama oggola ama cabbirkiisu wuu ka weyn yahay 10 MB."; render(true); return;
  }
  if (kind !== "audio") { stageChatFile(file); return; }
  const url = URL.createObjectURL(file), probe = new Audio();
  probe.preload = "metadata";
  probe.onloadedmetadata = () => {
    const duration = probe.duration;
    URL.revokeObjectURL(url);
    if (!Number.isFinite(duration) || duration > CHAT_AUDIO_MAX_SECONDS) {
      chatError = "Faylka codku waa inuu ahaadaa 3 daqiiqo ama ka gaaban."; render(true); return;
    }
    stageChatFile(file);
  };
  probe.onerror = () => { URL.revokeObjectURL(url); chatError = "Muddada faylka codka lama xaqiijin karo."; render(true); };
  probe.src = url; probe.load();
}
async function toggleChatRecording() {
  if (chatRecordingStarting) return;
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
    chatAudioFallback = true; chatError = "Duubista tooska ah lama heli karo. Oggolow makarafoonka dejimaha taleefanka ama dooro/duub fayl cod ah."; render(true); return;
  }
  chatRecordingStarting = true; chatError = ""; chatAudioFallback = false; render(true);
  let stream = null;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const formats = isIOS
      ? ["audio/mp4", "audio/mp4;codecs=mp4a.40.2", "audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"]
      : ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];
    const mimeType = formats.find((type) => typeof MediaRecorder.isTypeSupported === "function" && MediaRecorder.isTypeSupported(type));
    const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined), chunks = [];
    chatRecorder = recorder; chatRecorderStream = stream; chatDiscardRecording = false; chatRecordingStarting = false;
    recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
    recorder.onstop = () => {
      const discard = chatDiscardRecording, send = chatRecordingSend;
      const type = String(chunks[0]?.type || recorder.mimeType || mimeType || "").trim();
      const contentType = type.split(";")[0].toLowerCase();
      releaseChatRecording();
      chatRecordingElapsed = 0; chatRecordingStartedAt = 0; chatRecordingLastDisplayedSecond = -1; chatDiscardRecording = false; chatRecordingSend = false;
      if (!discard && chunks.length) {
        const ext = contentType === "audio/mp4" ? "mp4" : contentType === "audio/ogg" ? "ogg" : contentType === "audio/webm" ? "webm" : contentType.split("/")[1] || "audio";
        const file = new File(chunks, `cod-${Date.now()}.${ext}`, { type });
        if (file.size > CHAT_FILE_MAX) chatError = "Codku wuu ka weyn yahay 10 MB.";
        else if (!chatFileKind(contentType)) chatError = "Qaabka codka taleefanka lama taageero. Dooro fayl cod ah oo caadi ah.";
        else if (send) {
          pendingChatFile = file;
          chatError = "";
          void sendChatMessage("");
        } else {
          const limitReached = chatError === "Duubista 3 daqiiqo ah way dhammaatay.";
          stageChatFile(file);
          if (limitReached) chatError = "Duubista 3 daqiiqo ah way dhammaatay; codka waa diyaar in la diro.";
        }
      }
      if (tab === "chat") render(true);
    };
    recorder.onerror = () => {
      chatError = "Duubista codka way fashilantay. Hubi makarafoonka oo isku day mar kale.";
      chatDiscardRecording = true;
      if (recorder.state !== "inactive") recorder.stop();
      if (tab === "chat") render(true);
    };
    recorder.start();
    chatRecordingElapsed = 0; chatRecordingStartedAt = performance.now(); chatRecordingLastDisplayedSecond = -1;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (AudioContext) {
        chatRecordingContext = new AudioContext();
        chatRecordingAnalyser = chatRecordingContext.createAnalyser();
        chatRecordingAnalyser.fftSize = 128;
        chatRecordingContext.createMediaStreamSource(stream).connect(chatRecordingAnalyser);
      }
    } catch { chatRecordingContext = null; chatRecordingAnalyser = null; }
    render(true);
    chatRecordingFrame = requestAnimationFrame(updateChatRecording);
  } catch (error) {
    stream?.getTracks().forEach((track) => track.stop());
    chatRecorder = null; chatRecorderStream = null; chatRecordingStarting = false; chatDiscardRecording = false;
    chatAudioFallback = ["NotAllowedError", "SecurityError"].includes(error.name);
    chatError = chatAudioFallback
      ? /Android/i.test(navigator.userAgent)
        ? "Makarafoonka waa la xannibay. Android: Settings > Apps > Iskudan > Permissions > Microphone > Allow. Haddii Chrome laga rakibay: Chrome > Settings > Site settings > Microphone > oggolow iskaashi-app.web.app. Kadib xir oo dib u fur app-ka. Haddii Iskudan uusan ku jirin liiska Apps, APK-ga wuxuu u baahan yahay cusboonaysiin taageerta makarafoonka."
        : "Makarafoonka waa la xannibay. iPhone: Settings > Iskudan > Microphone shid. Haddii Safari laga rakibay: Settings > Safari > Microphone > Allow. Kadib xir oo dib u fur app-ka. Ama dooro/duub fayl cod ah."
      : error.message || "Duubista codka lama bilaabi karin.";
    render(true);
  }
}
async function sendChatMessage(text) {
  const id = uid();
  let uploaded = false;
  const optimistic = !pendingChatFile && text ? { id, uid: U.uid, name: P.name || "Xubin", text, createdAt: new Date(), pending: "sending" } : null;
  if (optimistic) {
    chatPendingMessages.push(optimistic);
    refreshChatMessages();
    chatDraft = "";
    const input = $("#chat-input");
    if (input) input.value = "";
  } else chatDraft = text;
  chatSending = true; chatError = ""; render(true);
  try {
    let attachment = null;
    if (pendingChatFile) {
      const media = await uploadChatFile(U, pendingChatFile, id);
      uploaded = true; attachment = { path: media.path };
    }
    await call("sendMemberChat", { id, text, attachment });
    if (optimistic) {
      const pending = chatPendingMessages.find((message) => message.id === id);
      if (pending) pending.pending = "sent";
    }
    chatDraft = ""; pendingChatFile = null; chatLastSentAt = Date.now();
    const input = $("#chat-input");
    if (input) input.value = "";
  } catch (error) {
    chatError = error.message || "Fariinta lama diri karin. Hubi internetka iyo oggolaanshahaaga.";
    const delivered = [...chatNewestDocs, ...chatOlderDocs].some((doc) => doc.id === id);
    if (delivered) {
      chatPendingMessages = chatPendingMessages.filter((message) => message.id !== id);
      chatDraft = ""; pendingChatFile = null; chatLastSentAt = Date.now();
      chatError = "Fariinta waa la diray; jawaabtii server-ka se lama helin.";
    } else {
      chatPendingMessages = chatPendingMessages.filter((message) => message.id !== id);
      chatDraft = text;
    }
    if (uploaded) {
      try {
        const cleanup = await call("discardMemberChatAttachment", { id });
        if (cleanup.retained) {
          chatDraft = ""; pendingChatFile = null; chatLastSentAt = Date.now();
          chatError = "Fariinta waa la diray; jawaabtii server-ka se lama helin.";
        }
      } catch (cleanupError) {
        chatError = `${chatError} Lifaaqii server-ka gaaray si toos ah looma nadiifin karin.`;
      }
    }
  } finally {
    chatSending = false;
    if (tab === "chat") render(true);
  }
}

function noticeSeen() {
  try { const a = JSON.parse(localStorage.getItem(`member-notices-${U?.uid}`) || "[]"); return new Set(Array.isArray(a) ? a : []); }
  catch { return new Set(); }
}
function noticeForm(collection, title, description) {
  const notices = [...D[collection]].sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
  return `<section class="notice-manager"><h3>${title}</h3><p class="hint">${description}</p><form class="card form" data-notice="${collection}"><label>Ciwaanka<input name="title" maxlength="100" required></label><label>Fariinta<textarea name="body" rows="3" maxlength="2000" required></textarea></label><button class="btn">U dir xubnaha</button></form><div class="card list">${notices.slice(0, 5).map((n) => `<article class="notice-item"><div><b>${esc(n.title)}</b><p>${esc(n.body)}</p><small>${esc(n.createdBy || "Maamulka")}${n.createdAt?.toDate ? " · " + esc(n.createdAt.toDate().toLocaleDateString(languageLocale(P.language || getLanguage()))) : ""}</small></div></article>`).join("") || '<p class="empty">Ogeysiis lama dirin.</p>'}</div></section>`;
}
function noticeView() {
  if (!canSendNotices()) return '<div class="card"><p>Oggolaansho uma haysatid dirista ogeysiisyada.</p></div>';
  return `<h2>Dir ogeysiis</h2><p class="hint">Xiriiriyaha ogeysiisku wuxuu fariin u diri karaa dhammaan xubnaha la ansixiyay. Ogeysiiska guud ma muuqdo bogga dadweynaha ee dibadda.</p>${noticeForm("memberNotices", "Ogeysiis xubnaha", "Waxaa arka xubnaha la ansixiyay.")}${noticeForm("publicNotices", "Ogeysiis guud oo xubnaha ah", "Waxaa arka dhammaan akoonnada xubnaha ee la ansixiyay.")}`;
}
const allNotices = () => [
  ...D.memberNotices.map((n) => ({ ...n, noticeKind: "member" })),
  ...D.publicNotices.map((n) => ({ ...n, noticeKind: "public" })),
];
const noticeKey = (n) => `${n.noticeKind}:${n.id}`;
// Bell = announcements (read state kept on this device) + alert messages (read state kept in Firestore).
const bellList = (seen) => [
  ...allNotices().map((n) => ({ tag: n.noticeKind === "public" ? "Guud" : "Xubnaha", title: n.title, body: n.body, by: n.createdBy || "Maamulka", createdAt: n.createdAt, unread: !seen.has(noticeKey(n)) })),
  ...inboxItems(D.inbox, ["alert"]),
].sort((a, b) => ms(b) - ms(a));

let bootT = null;
A.onAuthStateChanged(auth, (u) => {
  unsub?.(); stop(); resetChat(); started = false; U = u; P = null; profileError = false; pendingProfileSync = false; delete root.dataset.bootFailed; clearTimeout(bootT);
  if (!u) return authForm(root, authMode === "up", "Bogga Xubnaha");
  screen(`<p class="mute" style="text-align:center">Waa la furayaa…</p>`);
  bootT = setTimeout(() => { if (!P) { root.dataset.bootFailed = "true"; screen(`<h1>Lama xiriiri karo</h1><p>Hubi internetka ama ogolaanshahaaga, kadibna dib u day.</p><button class="btn" onclick="location.reload()">Dib u day</button><button class="btn ghost" data-act="out">Ka bax</button>`); } }, 12000);
  unsub = F.onSnapshot(F.doc(db, "users", u.uid), { includeMetadataChanges: true }, (s) => {
    profileError = false; delete root.dataset.bootFailed;
    P = s.exists() ? s.data() : null; missing = !s.exists();
    pendingProfileSync = isPendingProfileWrite(P, s);
    applyLanguage(P ? (P.language || "so") : getLanguage()); gate();
  }, () => { profileError = true; pendingProfileSync = false; root.dataset.bootFailed = "true"; P = null; missing = false; gate(); });
});

// An Auth account exists but its profile was never saved (e.g. the connection dropped during sign-up): let the person finish it.
function recover() {
  const phone = /@phone\.iskaashato\.app$/.test(U.email || "") ? U.email.split("@")[0] : "";
  if (!U.email) return screen(`<h1>Akoonka lama dhammaystirin</h1><p>Weydii maamulaha sare inuu kuu diyaariyo akoonkaaga.</p><button class="btn ghost" data-act="out">Ka bax</button>`);
  screen(`<h1>Dhammaystir akoonkaaga</h1><form id="rcf" class="form"><label>Magacaaga<input name="name" autocomplete="name" required></label><label>Taleefanka (ikhtiyaari)<input name="phone" type="tel" inputmode="tel" value="${esc(phone)}"></label><button class="btn">Dhammaystir</button></form><button class="btn ghost" data-act="out">Ka bax</button>`);
}

function gate() {
  if (!U) return;
  clearTimeout(bootT);
  if (profileError) return screen(`<h1>Xogta lama heli karo</h1><p>Hubi internetka iyo ogolaanshahaaga Firebase, kadibna dib u day.</p><button class="btn" onclick="location.reload()">Dib u day</button><button class="btn ghost" data-act="out">Ka bax</button>`);
  if (pendingProfileSync) return screen(`<h1>Codsiga weli lama gaarsiin maamulka</h1><p>Codsigaagu wuxuu ku kaydsan yahay qalabkan, balse maamulka ma arki karo ilaa internetku diro. App-ka ku hay furan; si toos ah ayaa dib loogu diri doonaa marka xiriirku soo noqdo.</p><button class="btn ghost" data-act="out">Ka bax</button>`);
  if (!P && missing && !signup.busy) { resetChat(); return recover(); }
  if (!P) return screen(`<p class="mute">Akoonkaaga waa la diyaarinayaa…</p><button class="btn ghost" data-act="out">Ka bax</button>`);
  if (P.accountStatus === "suspended" || P.accountStatus === "removed") { resetChat(); return screen(`<h1>${P.applicationStatus === "rejected" && P.accountStatus === "removed" ? "Codsiga waa la diiday" : P.accountStatus === "suspended" ? "Akoonka waa la hakiyay" : "Akoonka waa la xiray"}</h1><p>${P.applicationStatus === "rejected" && P.accountStatus === "removed" ? "Maamuluhu ma uusan ansixin codsiga gelitaanka. Diiwaanka xubinnimada lama tirtirin; la xiriir maamulka haddii aad u baahan tahay faahfaahin." : "Ma geli kartid bogga xubnaha. La xiriir maamulaha iskaashatada haddii aad u baahan tahay in akoonka dib loo furo."}</p><button class="btn ghost" data-act="out">Ka bax</button>`); }
  if (can("pending")) { resetChat(); return screen(`<h1>Waa la sugayaa</h1><p>Maamulaha sare ayaa akoonkaaga ogolaanaya. Marka la ogolaado, halkan ayaad ka arki doontaa xisaabta.</p><button class="btn ghost" data-act="out">Ka bax</button>`); }
  if (!started) { started = true; watch(["members", "tx", "memberNotices", "publicNotices", "lineage", ...(canContact() ? ["contacts"] : []), ...(canOut() ? ["smslog"] : []), ...(canOut() ? ["memberLineage"] : [{ col: "memberLineage", where: ["memberId", "==", P.memberId || U.uid] }]), ...(can("admin") ? ["lineageRequests"] : [{ col: "lineageRequests", where: ["requestedByUid", "==", U.uid] }]), { col: "inbox", where: ["uid", "==", U.uid] }, ...(isRegistrar() ? [{ col: "editRequests", where: ["requested_by_user_id", "==", U.uid] }] : [])], () => render(), () => { flash = "Xogta lama heli karo. Hubi ogolaanshahaaga."; render(true); }); }
  render(true);
}

const getTabs = () => [["home", "Guud", "home"], ...(canIn() || canRecordExpense() ? [["add", "Ku dar", "coins"]] : []), ...(canSendNotices() ? [["notice", "Ogeysiis", "bell"]] : []), ["feed", "Dhaqaaq", "act"], ...(canChat() ? [["chat", "Chat", "chat"]] : []), ["ev", "Qaaraan", "heart"], ["mem", "Xubnaha", "users"], ["lin", "Abtirsiin", "users"], ["rep", "Warbixin", "doc"]];

function render(force) {
  applyTheme(D?.cfg?.theme);
  if (!P || can("pending")) return;
  const updatedAt = typeof D.cfg.pay?.updatedAt === "string" ? D.cfg.pay.updatedAt : "";
  let paymentChanged = false;
  if (lastPayUpdatedAt === null) lastPayUpdatedAt = updatedAt;
  else if (updatedAt !== lastPayUpdatedAt) {
    lastPayUpdatedAt = updatedAt;
    paymentChanged = !!updatedAt;
    if (paymentChanged) flash = "Maamulka ayaa cusboonaysiiyay dejinta lacag-bixinta; bogga xubnaha waxaa lagu muujiyay xogta cusub.";
  }
  const paymentFormState = $("#wf") ? capturePaymentForm($("#wf")) : null;
  const activePaymentForm = document.activeElement?.closest("#wf");
  const chatInput = $("#chat-input"), chatList = $("#chat-list");
  if (chatInput) chatDraft = chatInput.value;
  const chatRenderState = {
    hadList: !!chatList,
    top: chatList?.scrollTop || 0,
    height: chatList?.scrollHeight || 0,
    nearBottom: chatList ? chatList.scrollHeight - chatList.scrollTop - chatList.clientHeight < 48 : true,
    focused: !!chatInput && document.activeElement === chatInput,
    selectionStart: chatInput?.selectionStart || 0,
    selectionEnd: chatInput?.selectionEnd || 0,
  };
  if (!force && document.activeElement?.closest("form,#q") && !(paymentChanged && activePaymentForm)) return;
  const tabs = getTabs();
  if (tab === "chat" && !canChat()) { stopChat(); tab = "home"; }
  if (tab !== "pay" && !(tab === "stmt" && P.memberId) && !tabs.some((t) => t[0] === tab)) tab = "home";
  const view = { home, pay: payView, add: addView, notice: noticeView, feed, chat: chatView, ev: evView, mem: memView, lin: lineageView, rep: () => reportView(D, rs, { canOthers: canPrintOthers(P) }), stmt: stmtView }[tab]();
  const bellItems = bellList(noticeSeen()), noticeUnread = bellItems.filter((i) => i.unread).length;
  const msgs = inboxItems(D.inbox, ["receipt", "reminder"]), envUnread = msgs.filter((i) => i.unread).length;
  const memberName = profileDisplayName(P, D.members);
  root.innerHTML = `<header class="top"><div class="in"><div><small>${esc(D.cfg.org)}</small><b>${money(D, bal(D))}</b></div><div class="top-actions">${notifyButtons(ic, noticeUnread, envUnread)}<span class="top-user" aria-label="Akoonka: ${esc(memberName)}" title="${esc(memberName)}"><span class="top-user-avatar" aria-hidden="true">${esc(initials(memberName))}</span><span class="top-user-name">${esc(memberName)}</span></span><label class="language-select"><span>Luqadda app-ka</span><select data-language aria-label="Luqadda app-ka">${languageOptions(P.language || "so")}</select></label><button class="ico" data-act="out" aria-label="Ka bax" title="Ka bax">${ic("out")}</button></div></div></header><main>${flash ? `<div class="note" role="status">${esc(flash)}</div>` : ""}${noticeOpen ? bellPanel(bellItems) : ""}${envOpen ? envelopePanel(msgs, rcptOpen) : ""}${view}</main><nav class="bar" style="--n:${tabs.length}">${tabs.map(([k, l, i]) => `<button data-tab="${k}" aria-current="${tab === k}">${ic(i)}<span>${l}</span>${k === "mem" && canOut() && late(D) ? '<i class="dot"></i>' : ""}</button>`).join("")}</nav>`;
  applyLanguage(P.language || "so", root);
  const wallpaperList = $("#chat-list");
  if (tab === "chat") {
    loadChatWallpaper();
    if (wallpaperList && chatWallpaperUrl && chatBackgroundId() === "custom") wallpaperList.style.backgroundImage = `url("${chatWallpaperUrl}")`;
  }
  restorePaymentForm($("#wf"), paymentFormState);
  const nextChatInput = $("#chat-input"), nextChatList = $("#chat-list");
  if (nextChatInput) {
    nextChatInput.value = chatDraft;
    nextChatInput.style.height = "auto";
    nextChatInput.style.height = `${Math.min(nextChatInput.scrollHeight, 120)}px`;
    if (chatRenderState.focused) {
      nextChatInput.focus({ preventScroll: true });
      nextChatInput.setSelectionRange(chatRenderState.selectionStart, chatRenderState.selectionEnd);
    }
  }
  if (nextChatList) nextChatList.scrollTop = chatRenderState.hadList && !chatRenderState.nearBottom
    ? Math.max(0, chatRenderState.top + nextChatList.scrollHeight - chatRenderState.height)
    : nextChatList.scrollHeight;
  // Keep the confirmation visible for a few seconds (a snapshot re-render right after saving used to erase it instantly).
  if (flash) { clearTimeout(flashT); flashT = setTimeout(() => { flash = ""; document.querySelector("main > .note")?.remove(); }, 4000); }
}

function mine() {
  const m = D.members.find((x) => x.id === P.memberId);
  if (!m) return `<div class="card"><small>Xisaabtayda</small><p>Akoonkaaga weli lama xiriirin xubin. Weydii maamulaha sare inuu ku xiriiriyo.</p></div>`;
  const c = D.cfg, all = sum("in", D.tx.filter((x) => x.party === m.id)), paid = memIn(D, m.id);
  const link = (D.memberLineage || []).find((x) => x.memberId === m.id);
  const node = link ? (D.lineage || []).find((x) => x.id === link.lineageId) : null;
  const lineage = node ? pathLabel(node.id, byId(D.lineage || [])) : "";
  const st = c.dueAmt > 0 ? (paid >= c.dueAmt ? `<span class="chip ok">✓ Waa bixiyay</span>` : `<span class="chip bad">Dhiman ${money(D, c.dueAmt - paid)}${c.dueDate ? " · ilaa " + esc(c.dueDate) : ""}</span>`) : "";
  const fam = m.family ? sum("in", D.tx.filter((x) => D.members.find((z) => z.id === x.party)?.family === m.family)) : 0;
  return `<div class="card"><small>Xisaabtayda</small><b class="big">${esc(m.name)}</b><div class="two"><div><small>Wadarta aan bixiyay</small><b class="inc">${money(D, all)}</b></div>${m.family ? `<div><small>Qoyska ${esc(m.family)}</small><b>${money(D, fam)}</b></div>` : ""}</div>${lineage ? `<p><small>Abtirsiinta</small><br><b>${esc(lineage)}</b></p>` : '<p class="hint">Abtirsiinta weli lama kaydin.</p>'}${st ? `<div class="acts">${st}</div>` : ""}</div>`;
}

function home() {
  const i = sum("in", D.tx), e = sum("out", D.tx);
  const verifiedRoles = roleNames(P).map((r) => `<span class="chip ok">✓ ${esc(r)} · La xaqiijiyay</span>`).join("");
  return `${stmtEntry()}<section class="hero"><small>Hadhaagga hadda</small><strong>${money(D, i - e)}</strong><div class="two"><div><small>Soo gashay</small><b>${money(D, i)}</b></div><div><small>Baxay</small><b>${money(D, e)}</b></div></div><div class="ratio" role="img" aria-label="${i > 0 ? Math.min(100, Math.round((e / i) * 100)) : 0}% dakhliga ayaa la isticmaalay"><i style="width:${i > 0 ? Math.min(100, Math.round((e / i) * 100)) : 0}%"></i></div><small class="rlab">${i > 0 ? Math.min(100, Math.round((e / i) * 100)) : 0}% dakhliga ayaa la isticmaalay</small></section><div class="acts"><span class="hint">Doorarka maamulka kuu xaqiijiyay:</span>${verifiedRoles}</div><div class="qa">${canIn() ? `<button class="qa-i g" data-go="receive">${ic("coins")}<span>Qabo lacagta</span></button>` : ""}${canPay() ? `<button class="qa-i y" data-go="pay">${ic("wallet")}<span>Bixi lacagtaada</span></button>` : ""}${canChat() ? `<button class="qa-i b" data-tab="chat">${ic("chat")}<span>Wada sheekeysi</span></button>` : ""}<button class="qa-i r" data-tab="feed">${ic("act")}<span>Dhaqdhaqaaqyada</span></button><button class="qa-i b" data-go="lineage">${ic("users")}<span>Abtirsiintayda</span></button></div>${canOut() && late(D) ? `<button class="alert" data-go="due">⚠ ${unpaid(D).length} xubnood ma bixin lacagtii waqtigeedu dhammaaday</button>` : ""}<details class="card member-home-detail"><summary>Xisaabtayda</summary>${mine()}</details>${accountBox()}`;
}

function accountBox() {
  return `<details class="card" style="margin-top:16px"><summary>Akoonkayga</summary><p><b>${esc(P.name || "")}</b><br><small>${P.phone ? "+" + esc(P.phone) : esc(P.email || "")}</small></p><form id="pwf" class="form"><label>Erayga sirta hadda<input name="cur" type="password" autocomplete="current-password" required></label><label>Eray sir ah oo cusub (ugu yaraan 8 xaraf)<input name="nw" type="password" minlength="8" autocomplete="new-password" required></label><button class="btn ghost">Beddel erayga sirta</button></form></details>`;
}

const REQ_ST = { pending: "Sugaya", approved: "La ogolaaday", rejected: "La diiday" };
// A registrar can never change an entry: they ask the admin, who applies or rejects the request.
const reqButton = (x) => isRegistrar() && x.type === "in" && (x.recorded_by_user_id || x.by) === U.uid ? `<div class="acts"><button class="chip" data-req="${esc(x.id)}">Codso sixitaan</button></div>` : "";
function reqPanel() {
  if (!isRegistrar()) return { form: "", list: "" };
  const tx = reqFor && D.tx.find((t) => t.id === reqFor);
  const form = tx ? `<form id="erf" class="card form"><h3>Codso sixitaan ama tirtirid</h3><p class="hint">${esc(memName(D, tx.party))} · ${money(D, tx.amt)} · ${esc(tx.date)}. Adigu ma sixi kartid ama ma tirtiri kartid; maamuluhu ayaa go'aan gaaraya.</p><label>Waxaad rabtaa<select name="action"><option value="edit">Sixid</option><option value="delete">Tirtirid</option></select></label><label>Qadarka cusub<input name="amt" type="number" step="0.01" min="0.01" value="${esc(tx.amt)}"></label><label>Taariikhda cusub<input name="date" type="date" value="${esc(tx.date)}"></label><label>Faahfaahin<input name="note" maxlength="80" value="${esc(tx.note || "")}"></label><label>Sababta<textarea name="reason" rows="2" minlength="3" maxlength="500" required></textarea></label><button class="btn">Dir codsiga</button><button type="button" class="btn ghost" data-act="reqcancel">Jooji</button></form>` : "";
  const mine = [...D.editRequests].sort((a, b) => (b.requested_at?.toMillis?.() || 0) - (a.requested_at?.toMillis?.() || 0)).slice(0, 10);
  const list = mine.length ? `<h3>Codsiyadayda</h3><div class="card list">${mine.map((r) => `<div class="it"><div class="tx"><b>${r.action === "delete" ? "Tirtirid" : "Sixid"}</b><small>${esc(r.reason)}</small></div><span class="chip ${r.status === "approved" ? "ok" : r.status === "rejected" ? "bad" : ""}">${esc(REQ_ST[r.status] || r.status)}</span></div>`).join("")}</div>` : "";
  return { form, list };
}

// "My Statement": data comes from the getStatement function, which returns only the caller's own member record
// (or another member's, but only for admin/treasurer or a user granted can_print_others).
async function loadStatement() {
  stm.busy = true; stm.err = ""; render(true);
  try { stm.data = await call("getStatement", { from: stm.from, to: stm.to, ...(stm.memberId && stm.memberId !== P.memberId ? { memberId: stm.memberId } : {}) }); }
  catch (e) { stm.data = null; stm.err = e.message || "Xisaabta lama helin."; }
  stm.busy = false; render(true);
}
function stmtView() {
  const d = stm.data, f = (n) => money(D, n);
  const pick = canPrintOthers(P) ? `<label>Xubinta<select name="memberId">${D.members.map((m) => `<option value="${esc(m.id)}"${(stm.memberId || P.memberId) === m.id ? " selected" : ""}>${esc(m.name)}</option>`).join("")}</select></label>` : "";
  const doc = d ? `<div class="stmt"><h1>${esc(d.org)}</h1><div class="sub">Xisaabta xubinta · ${esc(d.member.name)}${d.member.family ? " · qoys: " + esc(d.member.family) : ""}<br>${d.from || d.to ? esc(d.from || "…") + " ilaa " + esc(d.to || "maanta") : "Wakhti kasta"} · La diyaariyay: ${esc(d.generatedAt.slice(0, 10))}</div><table><tr class="sb"><td>Taariikh</td><td>Nooca</td><td>Lacag</td></tr>${d.rows.map((r) => `<tr><td>${esc(r.date)}</td><td>${esc(r.cat + (r.ev ? " · " + r.ev : ""))}</td><td>${f(r.amt)}</td></tr>`).join("") || '<tr><td colspan="3">—</td></tr>'}<tr class="tot"><td colspan="2">Wadarta xilliga</td><td>${f(d.total)}</td></tr></table>${d.from ? `<p>Wixii ka horreeyay ${esc(d.from)}: ${f(d.openingTotal)}</p>` : ""}${d.due > 0 ? `<p>Lacagta xubinnimada: la rabo ${f(d.due)} · la bixiyay ${f(d.paidDues)} · ${d.owed > 0 ? "dhiman " + f(d.owed) : "waa la dhammaystiray ✓"}</p>` : ""}</div>` : "";
  return `<div class="noprint"><button class="btn ghost" data-go="home">← Dib</button><h2>Xisaabkayga</h2><form id="stf" class="card form">${pick}<div class="two"><label>Laga bilaabo<input name="from" type="date" value="${esc(stm.from)}"></label><label>Ilaa<input name="to" type="date" value="${esc(stm.to)}"></label></div><button class="btn"${stm.busy ? " disabled" : ""}>${stm.busy ? "Waa la helayaa…" : "Muuji"}</button></form>${stm.err ? `<p class="exp">${esc(stm.err)}</p>` : ""}${d ? '<button class="btn ghost" data-act="stmtpdf">Soo deg PDF / Daabac</button><p class="hint">Dooro “Save as PDF” marka daabacaadda furan tahay.</p>' : ""}</div>${doc}`;
}
const stmtEntry = () => (P.memberId ? '<button class="btn ghost" data-go="stmt">Xisaabkayga: warbixin & PDF</button>' : "");

function addView() {
  if (!canOut() && !canRecordExpense() && mode === "out") mode = "in";
  if (!canIn() && canRecordExpense() && mode === "in") mode = "out";
  if (mode === "wallet" && !canCollect()) mode = "in";
  const list = D.tx.filter((x) => x.type === (mode === "out" ? "out" : "in")).sort(byDate).slice(0, 15);
  const opts = [...(canIn() ? [["in", "Qabo lacag"]] : []), ...(canOut() || canRecordExpense() ? [["out", "Kharash"]] : []), ...(canCollect() ? [["wallet", "Qabo Wallet"]] : [])];
  const seg = opts.length > 1 ? `<div class="seg" style="grid-template-columns:repeat(${opts.length},1fr)">${opts.map(([k, l]) => `<button data-mode="${k}" aria-pressed="${mode === k}">${l}</button>`).join("")}</div>` : "";
  const body = mode === "wallet" ? payForm("collect") : mode === "in" && !D.members.length ? '<div class="card"><p>Weli xubin lama darin. Weydii lacag-qabaha.</p></div>' : txForm(D, mode, {}, { allowPublic: mode === "in" && perm("collect") });
  const rq = reqPanel();
  return `${rq.form}${seg}${body}<h2>Dhawaan</h2><div class="card list">${list.map((x) => txRow(D, x, reqButton(x))).join("") || '<p class="empty">Wax ma jiraan.</p>'}</div>${rq.list}`;
}

function payForm(kind) {
  const evs = [...new Set(D.tx.map((x) => x.ev).filter(Boolean))], me = D.members.find((x) => x.id === P.memberId);
  const due = me && D.cfg.dueAmt > 0 ? Math.max(0, D.cfg.dueAmt - memIn(D, me.id)) : "";
  const payOpts = payOptions(D.cfg.pay).filter((o) => kind === "pay" || !o.manual), manualMap = Object.fromEntries(payOpts.filter((o) => o.manual).map((o) => [o.wallet, o.account]));
  const autoWallets = payOpts.filter((o) => !o.manual).map((o) => o.wallet), walletList = [...new Set(payOpts.map((o) => o.wallet))];
  const configuredCategories = Array.isArray(D.cfg.pay?.categories) ? D.cfg.pay.categories.filter((c) => PUBLIC_PAYMENT_CATEGORIES.includes(c)) : [];
  const allowedCategories = configuredCategories.length ? configuredCategories : PUBLIC_PAYMENT_CATEGORIES;
  const hasDualMode = walletList.some((w) => manualMap[w] && autoWallets.includes(w));
  const walletField = walletList.length ? `${payLogos(walletList, D.cfg.pay?.logos, Object.keys(manualMap), autoWallets)}<label>Wallet-ka aad adeegsanayso<select name="walletProvider" required><option value="" selected disabled>Dooro wallet-kaaga</option>${walletList.map((w) => `<option value="${esc(w)}">${esc(w)}</option>`).join("")}</select></label><label data-mode-picker${hasDualMode ? "" : " hidden"}>Habka lacag-bixinta<select name="paymentMode" disabled></select></label>` : "";
  const who = kind === "collect" ? `<label>Xubinta (lacagta loo qoraayo)<select name="memberId" required>${D.members.filter((x) => (x.membershipStatus || "active") === "active").map((x) => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join("")}</select></label>` : "";
  const methods = D.cfg.pay?.bank ? `<label>Nooca lacag-bixinta<select name="method"><option value="wallet"${walletList.length ? " selected" : " disabled"}>Wallet</option><option value="bank"${walletList.length ? "" : " selected"}>Salaam Bank</option></select></label>` : "";
  const noMethod = !walletList.length && !D.cfg.pay?.bank;
  const paymentCategories = [DUES, ...allowedCategories];
  return `<form id="wf" class="card form" data-m="${kind}" data-manual="${esc(JSON.stringify(manualMap))}" data-automatic="${esc(JSON.stringify(autoWallets))}">${who}<label>Nooca lacagta<select name="category" required>${paymentCategories.map((c, i) => `<option value="${esc(c)}"${i === 0 ? " selected" : ""}>${esc(c)}</option>`).join("")}</select></label><label>Lacagta (${esc(D.cfg.cur)})<input class="amt" name="amount" type="number" step="0.01" min="0.5" inputmode="decimal" value="${kind === "pay" ? due : ""}" required></label>${methods}<label>${kind === "collect" ? "Taleefanka lacagta laga qaadayo" : "Taleefanka aad ku bixinayso"}<input name="phone" type="tel" inputmode="tel" placeholder="Tusaale: 61xxxxxxx" autocomplete="tel" required></label><label>Goobta lacagta lagu qabtay/lagu gudbiyay (ikhtiyaari)<input name="location" maxlength="120" placeholder="Tusaale: xafiiska ama suuqa"></label>${walletField}<div data-manual-box hidden></div><label data-manual-only hidden>Reference number (lambarka fariinta lacag-bixinta)<input name="txnId" maxlength="40" autocomplete="off"></label><label>Mashruuca / ujeeddada (ikhtiyaari)<input name="ev" list="evl2" placeholder="Tusaale: maalgelinta mashruuca"><datalist id="evl2">${evs.map((p) => `<option value="${esc(p)}">`).join("")}</datalist><button class="btn inc"${busy || noMethod ? " disabled" : ""}>${noMethod ? "Wallet lama dejin" : busy ? "Waa la dirayaa…" : kind === "pay" ? "Dir codsiga lacag-bixinta" : "Dir codsiga lacag-qabashada"}</button>${busy ? payStatus("pending") : ""}<p class="hint">Habka tooska ah wuxuu lacagta u diraa wallet-ka kadib xaqiijinta PIN-ka. Habka gacanta ah, adiga ayaa lambarka admin-ka u diraya; codsiga lama diiwaangelinayo ilaa maamuluhu xaqiijiyo. ${D.cfg.pay?.manual ? `<br><b>Tilmaamo kale:</b><br>${esc(D.cfg.pay.manual).replace(/\n/g, "<br>")}` : ""}</p></form>`;
}
function payView() {
  if (!canPay()) return '<div class="card"><p>Ogolaansho uma haysatid. Weydii maamulaha.</p></div>';
  return `<button class="btn ghost" data-go="home">← Dib</button><h2>Bixi lacagtaada</h2>${payForm("pay")}`;
}

function feedRows() {
  const t = q.trim().toLowerCase();
  const all = [...D.tx].sort(byDate).filter((x) => (flt === "all" || x.type === flt) && (!t || [x.type === "in" ? memName(D, x.party) : x.party, x.cat, x.ev, x.note, x.location].join(" ").toLowerCase().includes(t)));
  return `<div class="card list">${all.slice(0, lim).map((x) => txRow(D, x)).join("") || '<p class="empty">Wax lama helin.</p>'}</div>${all.length > lim ? `<button class="btn ghost" data-more>Intaa kale (${all.length - lim})</button>` : ""}`;
}
function feed() {
  const b = (k, l) => `<button data-flt="${k}" aria-pressed="${flt === k}">${l}</button>`;
  return `<h2>Dhaqdhaqaaqa oo dhan</h2><div class="seg three">${b("all", "Dhammaan")}${b("in", "Soo gasha")}${b("out", "Kharash")}</div><input type="search" id="q" placeholder="Raadi magac, nooc, dhacdo…" value="${esc(q)}" aria-label="Raadi"><div id="fl">${feedRows()}</div>`;
}

function evView() {
  if (ev !== null) {
    const l = D.tx.filter((x) => (x.ev || "") === ev).sort(byDate), i = sum("in", l), e = sum("out", l);
    return `<button class="btn ghost" data-back>← Dib</button><h2>${esc(ev || "Aan dhacdo lahayn")}</h2><div class="card two"><div><small>Soo gashay</small><b class="inc">${money(D, i)}</b></div><div><small>Baxay</small><b class="exp">${money(D, e)}</b></div></div><div class="card" style="margin-top:10px"><small>Hadhaagga dhacdadan</small><b class="big">${money(D, i - e)}</b></div><h3>Dhaqdhaqaaqa</h3><div class="card list">${l.map((x) => txRow(D, x)).join("")}</div>`;
  }
  const o = {}; D.tx.forEach((x) => { const k = x.ev || ""; (o[k] = o[k] || [0, 0])[x.type === "in" ? 0 : 1] += x.amt; });
  const rows = Object.entries(o).sort((a, b) => b[1][0] - a[1][0]).map(([k, [p, q2]]) => `<button class="card evc" data-ev="${esc(k)}"><b>${esc(k || "Aan dhacdo lahayn")}</b><small>Soo gashay ${money(D, p)} · Baxay ${money(D, q2)}</small><div class="bar2" aria-hidden="true"><i style="width:${p ? Math.min(100, (q2 / p) * 100) : 0}%"></i></div><small>Hadhaag: <b class="${p - q2 >= 0 ? "inc" : "exp"}">${money(D, p - q2)}</b></small></button>`).join("");
  return `<h2>Qaaraan & dhacdooyin</h2><p class="hint">Taabo dhacdo si aad u aragto cidda bixisay iyo meesha lacagta loo isticmaalay.</p>${rows || '<p class="empty">Weli dhacdo lama diiwaangelin.</p>'}`;
}

function memView() {
  const t = canOut();
  const seg = `<div class="seg ${t ? "three" : "two"}"><button data-sec="list" aria-pressed="${sec === "list"}">Liiska</button><button data-sec="lin" aria-pressed="${sec === "lin"}">Abtirsiin</button>${t ? `<button data-sec="due" aria-pressed="${sec === "due"}">Xusuusin${late(D) ? " ⚠" : ""}</button>` : ""}</div>`;
  return `<h2>Xubnaha iyo qoysaska</h2>${seg}${sec === "due" && t ? dueView() : sec === "lin" ? lineageView() : listView()}`;
}

function lineageView() {
  const nodes = D.lineage || [];
  const map = byId(nodes);
  const own = D.memberLineage.find((x) => x.memberId === P.memberId) || null;
  const ownNode = own ? map.get(own.lineageId) : null;
  const ownMember = D.members.find((m) => m.id === P.memberId);
  const choices = nodes.filter((n) => (n.status || "approved") === "approved").sort((a, b) => pathLabel(a.id, map).localeCompare(pathLabel(b.id, map), "so"));
  const path = ownNode ? pathLabel(ownNode.id, map) : "";
  const requests = (D.lineageRequests || []).sort((a, b) => (b.requestedAt?.toMillis?.() || 0) - (a.requestedAt?.toMillis?.() || 0)).slice(0, 5);
  const linkForm = ownMember ? `<form id="lin-member-form" class="card form"><h3>Abtirsiintayda</h3>${path ? `<p class="hint"><b>La xiriiyay:</b> ${esc(path)}</p>` : '<p class="hint">Akoonkaan weli ma laha abtirsi la xidhay. Dooro magacaaga ama awoowahaaga iyo qabiilka uu ka yimi.</p>'}<label>Magaca geedka<select name="lineageId" required><option value="" disabled${!ownNode ? " selected" : ""}>Dooro abtirsiin</option>${choices.map((n) => `<option value="${esc(n.id)}"${ownNode?.id === n.id ? " selected" : ""}>${esc(pathLabel(n.id, map))}</option>`).join("")}</select></label><button class="btn"${choices.length ? "" : " disabled"}>${ownNode ? "Cusboonaysii abtirsiinta" : "Kaydi abtirsiinta"}</button></form>` : '<div class="card"><p>Akoonkaaga weli lama xiriirin xubin. Weydii maamulaha inuu ku xiriiriyo.</p></div>';
  const requestForm = `<form id="lin-request-form" class="card form"><h3>Magac ka maqan geedka?</h3><p class="hint">Codsi u dir maamulaha si magacaaga ama abtirsiintii lagaaga maqan lagu daro.</p><label>Magaca la rabo<input name="name" maxlength="60" required placeholder="Magaca, qolo, ama fure"></label><label>Faahfaahin (ikhtiyaari)<input name="details" maxlength="300" placeholder="Awoowaha, aabaha, ama xiriirka"></label><button class="btn ghost">Codso</button></form>`;
  const requestList = requests.length ? `<div class="card list"><h3>Codsiyadayda</h3>${requests.map((r) => `<div class="it"><div class="tx"><b>${esc(r.name)}</b><small>${esc(r.details || "")}</small></div><span class="chip ${r.status === "approved" ? "ok" : r.status === "rejected" ? "bad" : ""}">${esc(r.status === "approved" ? "La ogolaaday" : r.status === "rejected" ? "La diiday" : "Sugaya")}</span></div>`).join("")}</div>` : "";
  return `${linkForm}${requestForm}${requestList}${nodes.length ? '<p class="hint">Abtirsiinta waxaa maamula <b>tab Abtirsiin</b> ee bogga maamulka.</p>' : '<p class="empty">Maamuluhu weli geed abtirsi ah ma dulin. Weli waxaad codsan kartaa in magacyada lagu daro.</p>'}`;
}

function listView() {
  const c = D.cfg;
  const paidCount = c.dueAmt > 0 ? D.members.filter((m) => memIn(D, m.id) >= c.dueAmt).length : 0;
  const unpaidCount = D.members.length - paidCount;
  const dueTotal = c.dueAmt > 0 ? D.members.reduce((s, m) => s + Math.max(0, c.dueAmt - memIn(D, m.id)), 0) : 0;
  const report = c.dueAmt > 0
    ? `<section class="dues-report"><h3>Warbixinta lacag-bixinta xubnaha</h3><p class="hint">Warbixintan waxaa wada arka xubnaha iskaashatada ee la ansixiyay. Waxaa lagu xisaabiyay lacagta xubinnimada laga bilaabo ${esc(c.pStart || "bilowga diiwaanka")}.</p><div class="dashboard-grid"><div class="card stat-card"><small>Bixiyay</small><b class="inc">${paidCount}</b></div><div class="card stat-card"><small>Aan bixin</small><b class="exp">${unpaidCount}</b></div><div class="card stat-card"><small>Lacagta dhiman</small><b class="exp">${money(D, dueTotal)}</b></div></div></section>`
    : `<section class="card dues-report"><h3>Warbixinta lacag-bixinta xubnaha</h3><p class="hint">Maamuluhu weli ma dejin lacagta waajibka ah ee xubin kasta. Qaaraanka la diiwaangeliyay xubin kasta ayaa ku qoran liiska hoose.</p></section>`;
  const families = [...new Set(D.members.map((m) => m.family).filter(Boolean))];
  const form = canManageMembers() ? `<details class="card member-add-panel"><summary>＋ Ku dar xubin</summary><form id="mf" class="form"><label>Magaca<input name="name" required></label><label>Taleefan (+252…)<input name="tel" type="tel" inputmode="tel"></label><label>Qoyska (isku-darsan)<input name="family" list="family-options"><datalist id="family-options">${families.map((x) => `<option value="${esc(x)}">`).join("")}</datalist></label><button class="btn">Ku dar</button></form></details>` : "";
  return `${form}${report}<label class="member-search">Raadi xubin ama qoys<input id="member-q" type="search" value="${esc(memberQuery)}" placeholder="Magac ama qoys…" autocomplete="off"></label><div id="member-groups" class="member-groups">${memberGroupList()}</div>`;
}
function memberGroupList() {
  const query = memberQuery.trim().toLocaleLowerCase();
  const groups = {};
  D.members.filter((m) => !query || `${m.name || ""} ${m.family || ""}`.toLocaleLowerCase().includes(query))
    .forEach((m) => { const key = m.family || "Aan qoys lahayn"; (groups[key] = groups[key] || []).push(m); });
  const c = D.cfg, total = (id) => sum("in", D.tx.filter((x) => x.party === id));
  return Object.entries(groups).sort(([a], [b]) => a.localeCompare(b, "so")).map(([name, members]) => {
    const contributionTotal = members.reduce((sumForGroup, member) => sumForGroup + total(member.id), 0);
    return `<details class="member-family-group"><summary><b>${esc(name)}</b><span>${members.length} xubnood · ${money(D, contributionTotal)}</span></summary><div class="card list">${members.map((m) => {
      const paid = memIn(D, m.id), owed = Math.max(0, Number(c.dueAmt) - paid);
      const link = (D.memberLineage || []).find((x) => x.memberId === m.id);
      const node = link ? (D.lineage || []).find((x) => x.id === link.lineageId) : null;
      const lineage = node ? pathLabel(node.id, byId(D.lineage || [])) : "";
      return `<div class="it"><div class="av ${c.dueAmt > 0 && owed === 0 ? "inc" : c.dueAmt > 0 ? "exp" : ""}">${esc(initials(m.name))}</div><div class="tx"><b>${esc(m.name)}</b><small>Wadarta qaaraanka: ${money(D, total(m.id))}</small>${lineage ? `<small><b>Abtirsiin:</b> ${esc(lineage)}</small>` : '<small class="mute">Abtirsiin weli lama kaydin</small>'}${c.dueAmt > 0 ? `<small>Waajibka: la bixiyay ${money(D, paid)} · dhiman ${money(D, owed)}</small><span class="chip ${owed === 0 ? "ok" : "bad"}">${owed === 0 ? "Bixiyay" : c.dueDate && late(D) ? "Waqtigu dhaafay" : "Aan bixin"}</span>` : '<small class="mute">Lacag waajib ah wali lama dejin</small>'}</div></div>`;
    }).join("")}</div></details>`;
  }).join("") || `<p class="empty">${query ? "Xubinta aad raadisay lama helin." : "Weli xubin ma jirto."}</p>`;
}

function dueView() {
  const c = D.cfg, u = unpaid(D), n = D.members.length, ids = new Set(u.map((x) => x.id)), paid = D.members.filter((x) => !ids.has(x.id));
  const wa = (x) => encodeURIComponent(`Salaan ${x.name}, xusuusin: lacagta ${c.org} (${c.cur}${Math.round((c.dueAmt - memIn(D, x.id)) * 100) / 100}) waxaa kugu waajib ah ${c.dueDate ? "ilaa " + c.dueDate : "hadda"}. Mahadsanid.`);
  const smsN = (id) => (D.smslog || []).filter((s) => s.memberId === id && s.status === "sent").length;
  if (!(c.dueAmt > 0)) return '<div class="card"><p>Maamuluhu wuxuu dejiyaa lacagta iyo taariikhda bogga maamulka.</p></div>';
  return `<div class="card member-dues-summary"><b>${money(D, c.dueAmt)}</b> xubin kasta${c.dueDate ? ` · ugu dambeyn ${esc(c.dueDate)}` : ""}<br><small>${n - u.length} bixiyay · ${u.length} ma bixin</small></div><button class="btn ghost" data-act="remind"${busy ? " disabled" : ""}>✉ Dir SMS xusuusin hadda (kuwa aan bixin)</button>${late(D) ? '<div class="note warn">⚠ Waqtigii wuu dhammaaday. Wac ama WhatsApp u dir:</div>' : ""}
<details class="member-due-list"><summary>Aan bixin · ${u.length}</summary><div class="card list">${u.map((x) => `<div class="it"><div class="av exp">${esc(initials(x.name))}</div><div class="tx"><b>${esc(x.name)}</b><small>${esc(x.family || "")} · la bixiyay ${money(D, memIn(D, x.id))} · SMS ${smsN(x.id)}×</small>${x.tel ? `<div class="acts"><a class="chip" href="tel:${digits(x.tel)}">📞 Wac</a><a class="chip" href="https://wa.me/${digits(x.tel)}?text=${wa(x)}" target="_blank" rel="noopener">WhatsApp</a></div>` : "<small>Taleefan ma jiro</small>"}</div></div>`).join("") || '<p class="empty">Qof walba waa bixiyay ✓</p>'}</div></details>
<details class="member-due-list"><summary>Bixiyay · ${paid.length}</summary><div class="card list">${paid.map((x) => `<div class="it"><div class="av inc">${esc(initials(x.name))}</div><div class="tx"><b>${esc(x.name)}</b><small>${esc(x.family || "")}</small></div><div class="am inc">${money(D, memIn(D, x.id))}</div></div>`).join("") || '<p class="empty">Weli qof ma bixin.</p>'}</div></details>`;
}

async function remind() {
  busy = true; render(true);
  try { const r = await call("sendReminders"); flash = `Xusuusin: ${r.envelopes || 0} fariin, ${r.sent || 0} SMS, ${r.hooks || 0} webhook, ${r.failed || 0} fashilmay, ${r.skipped || 0} la dhaafay.`; }
  catch (e) { flash = e.message || "SMS lama diri karo."; }
  busy = false; render(true);
}

const deny = () => { flash = "Waa la diiday: ogolaansho uma haysatid."; render(true); };
async function share() { try { if (navigator.share) await navigator.share({ title: D.cfg.org, text: shareText(D) }); else window.open("https://wa.me/?text=" + encodeURIComponent(shareText(D)), "_blank", "noopener"); } catch { /* user cancelled */ } }

root.addEventListener("click", (e) => {
  const b = e.target.closest("[data-tab],[data-act],[data-mode],[data-flt],[data-more],[data-ev],[data-back],[data-sec],[data-go],[data-req],[data-inbox],[data-chat-older],[data-chat-retry],[data-chat-wallpaper-retry],[data-chat-delete],[data-chat-record],[data-chat-record-cancel],[data-chat-record-pause],[data-chat-record-send],[data-chat-audio-fallback],[data-chat-file-remove],[data-chat-emoji-toggle],[data-chat-emoji]");
  if (!b) return;
  const s = b.dataset;
  if (s.chatWallpaperRetry !== undefined) { chatWallpaperPath = ""; chatWallpaperError = ""; render(true); }
  else if (s.tab) {
    if (tab === "chat" && s.tab !== "chat") { stopChat(); stopChatRecording(true); chatEmojiOpen = false; }
    tab = s.tab; ev = null;
    if (tab === "chat") startChat();
    render(true); scrollTo(0, 0);
  }
  else if (s.go) {
    if (s.go === "receive") { tab = "add"; mode = "in"; }
    else if (s.go === "collect") { tab = "add"; mode = "wallet"; }
    else if (s.go === "lineage") { tab = "mem"; sec = "lin"; }
    else if (s.go === "due" || s.go === "dues") { tab = "mem"; sec = "report"; }
    else if (s.go === "stmt") { tab = "stmt"; if (!stm.data && !stm.busy) loadStatement(); }
    else tab = s.go;
    render(true); scrollTo(0, 0);
  }
  else if (s.sec) { sec = s.sec; render(true); }
  else if (s.req) { reqFor = s.req; render(true); scrollTo(0, 0); }
  else if (s.act === "reqcancel") { reqFor = null; render(true); }
  else if (s.mode) { mode = s.mode; render(true); }
  else if (s.flt) { flt = s.flt; lim = 30; render(true); }
  else if ("more" in s) { lim += 30; $("#fl").innerHTML = feedRows(); }
  else if (s.ev !== undefined) { ev = s.ev; render(true); scrollTo(0, 0); }
  else if ("back" in s) { ev = null; render(true); }
  else if (s.act === "out") A.signOut(auth);
  else if (s.act === "forgot-password") passwordResetForm(root, "Bogga Xubnaha");
  else if (s.act === "reset-back") authForm(root, false, "Bogga Xubnaha");
  else if (s.act === "notices") { noticeOpen = !noticeOpen; envOpen = false; render(true); }
  else if (s.act === "env") { envOpen = !envOpen; noticeOpen = false; rcptOpen = null; render(true); }
  else if (s.act === "readall") {
    const ids = (s.ch === "bell" ? D.inbox.filter((d) => d.kind === "alert") : D.inbox.filter((d) => d.kind !== "alert")).filter((d) => !d.read).map((d) => d.id);
    if (s.ch === "bell") { const seen = noticeSeen(); allNotices().forEach((n) => seen.add(noticeKey(n))); try { localStorage.setItem(`member-notices-${U.uid}`, JSON.stringify([...seen])); } catch {} }
    render(true);
    markRead(db, F, ids).catch(() => { flash = "Lama calaamadin. Hubi internetka."; render(true); });
  }
  else if (s.inbox) {
    const m = D.inbox.find((d) => d.id === s.inbox);
    if (m?.receipt) { rcptOpen = rcptOpen === m.id ? null : m.id; render(true); }
    if (m && !m.read) markRead(db, F, [m.id]).catch(() => {});
  }
  else if (s.act === "printrcpt") printReceipt();
  else if (s.act === "stmtpdf") print();
  else if (s.act === "sw") { authMode = authMode === "in" ? "up" : "in"; authForm(root, authMode === "up", "Bogga Xubnaha"); }
  else if (s.act === "remind") remind();
  else if (s.act === "pr") print();
  else if (s.act === "sh") share();
  else if ("chatOlder" in s) loadOlderChat();
  else if ("chatRetry" in s) { stopChat(); chatLoading = !chatMessages.length; startChat(); render(true); }
  else if ("chatAudioFallback" in s) $("#chat-audio-capture")?.click();
  else if ("chatRecord" in s) toggleChatRecording();
  else if ("chatRecordCancel" in s) { chatError = ""; stopChatRecording(true); }
  else if ("chatRecordPause" in s) toggleChatRecordingPause();
  else if ("chatRecordSend" in s) finishChatRecording(true);
  else if ("chatFileRemove" in s) { pendingChatFile = null; chatError = ""; render(true); }
  else if ("chatEmojiToggle" in s) { chatEmojiOpen = !chatEmojiOpen; render(true); }
  else if (s.chatEmoji) insertChatEmoji(s.chatEmoji);
  else if (s.chatDelete) deleteChatMessage(s.chatDelete);
});

root.addEventListener("input", (e) => {
  if (e.target.id === "q") { q = e.target.value; lim = 30; $("#fl").innerHTML = feedRows(); }
  if (e.target.id === "member-q") { memberQuery = e.target.value; $("#member-groups").innerHTML = memberGroupList(); }
  if (e.target.id === "chat-input") {
    const hadSendAction = !!chatDraft.trim() || !!pendingChatFile;
    chatDraft = e.target.value;
    const count = $("#chat-count");
    if (count) count.textContent = `${chatDraft.length}/${CHAT_MAX_LENGTH}`;
    e.target.style.height = "auto";
    e.target.style.height = `${Math.min(e.target.scrollHeight, 120)}px`;
    if (hadSendAction !== (!!chatDraft.trim() || !!pendingChatFile) && !chatRecorder && !chatRecordingStarting && !chatSending) render(true);
  }
});
root.addEventListener("input", onWalletInput);
root.addEventListener("change", (e) => {
  onWalletInput(e);
  if (e.target.name === "language" && !U) {
    setLanguage(e.target.value, root);
  }
  else if (e.target.matches("[data-language]")) {
    const language = normalizeLanguage(e.target.value);
    const previous = normalizeLanguage(P?.language);
    P.language = language;
    setLanguage(language, root);
    F.setDoc(F.doc(db, "users", U.uid), { language }, { merge: true }).catch(() => {
      P.language = previous;
      setLanguage(previous, root);
      flash = "Luqadda lama kaydin karin. Isku day mar kale.";
      render(true);
    });
  }
  else if (e.target.id === "chat-file" || e.target.id === "chat-image" || e.target.id === "chat-audio-capture") selectChatFile(e.target.files?.[0]);
  else if (e.target.name === "party" && e.target.form?.id === "tf") {
    const field = e.target.form.querySelector("[data-donor-field]"), input = field?.querySelector("[name=donor]");
    if (field && input) { const isPublic = e.target.value === "public"; field.style.display = isPublic ? "grid" : "none"; input.required = isPublic; }
  } else if (e.target.name === "method") {
    const wallet = $("#wf [name=walletProvider]");
    if (wallet) wallet.required = e.target.value === "wallet";
  }
});

root.addEventListener("submit", (e) => {
  e.preventDefault();
  const f = e.target, d = Object.fromEntries(new FormData(f));
  if (f.id === "password-reset-form") submitPasswordReset(f);
  else if (f.id === "af") submitAuth(f, authMode === "up");
  else if (f.id === "chat-form") {
    if (!U || !canChat()) return deny();
    const text = String(d.text || "").trim();
    if ((!text && !pendingChatFile) || text.length > CHAT_MAX_LENGTH) { chatError = "Qor fariin ama ku dar lifaaq; qoraalku ugu badnaan waa 1,000 xaraf."; render(true); return; }
    if (Date.now() - chatLastSentAt < 1600) { chatError = "Sug ilbiriqsi yar ka hor fariinta xigta."; render(true); return; }
    sendChatMessage(text);
  }
  else if (f.id === "rcf") {
    const phone = d.phone.trim() ? normPhone(d.phone) : "";
    if (d.phone.trim() && !phone) return alert("Lambarka taleefanka waa khalad.");
    saveProfile(U, d.name.trim(), phone, U.email, P?.language || getLanguage()).catch(() => alert("Lama kaydin karo. Isku day mar kale."));
  }
  else if (f.id === "tf") {
    const t = f.dataset.t, x = readTx(f, t);
    if ((t === "in" && !canIn()) || (t === "out" && !canOut() && !canRecordExpense())) return deny();
    add("tx", { ...x, by: U.uid, byName: P.name, at: F.serverTimestamp(), ...auditFields(U.uid, F.serverTimestamp()) }).catch(deny);
    logit(P, U.uid, "Ku dar", `${t === "in" ? "soo gasha" : "kharash"} ${x.amt}`);
    flash = "Waa la kaydiyay ✓"; render(true); scrollTo(0, 0);
  } else if (f.id === "stf") {
    if (d.from && d.to && d.from > d.to) { stm.err = "Taariikhda bilowga waa inay ka horreysaa tan dhamaadka."; render(true); return; }
    stm.from = d.from || ""; stm.to = d.to || ""; stm.memberId = d.memberId || ""; loadStatement();
  } else if (f.id === "erf") {
    const tx = D.tx.find((t) => t.id === reqFor);
    if (!isRegistrar() || !tx) return deny();
    const action = d.action === "delete" ? "delete" : "edit", proposed = {};
    if (action === "edit") {
      const a = parseFloat(d.amt);
      if (Number.isFinite(a) && a > 0 && a !== tx.amt) proposed.amt = a;
      if (d.date && d.date !== tx.date) proposed.date = d.date;
      if ((d.note || "").trim() !== (tx.note || "")) proposed.note = (d.note || "").trim().slice(0, 80);
      if (!Object.keys(proposed).length) { flash = "Wax isbeddel ah ma aadan gelin."; render(true); return; }
    }
    add("editRequests", { txId: reqFor, action, reason: String(d.reason || "").trim().slice(0, 500), proposed, status: "pending", requested_by_user_id: U.uid, requested_by_name: P.name || "", requested_at: F.serverTimestamp() })
      .then(() => { flash = "Codsiga waa la diray ✓ Maamuluhu ayaa eegi doona."; reqFor = null; render(true); }).catch(deny);
  } else if (f.dataset.notice) {
    if (!canSendNotices() || !["memberNotices", "publicNotices"].includes(f.dataset.notice)) return deny();
    const title = d.title.trim(), body = d.body.trim();
    if (!title || !body) { flash = "Geli cinwaan iyo fariin aan bannaanayn."; render(true); return; }
    add(f.dataset.notice, { title, body, createdAt: F.serverTimestamp(), createdBy: P.name || "", createdByUid: U.uid })
      .then(() => { logit(P, U.uid, "Ogeysiis cusub", f.dataset.notice); flash = "Ogeysiiska waa la diray ✓"; })
      .catch(() => { flash = "Ogeysiiska lama diri karin. Hubi internetka iyo ogolaanshahaaga."; })
      .finally(() => render(true));
  } else if (f.id === "mf") {
    if (!canManageMembers()) return deny();
    const id = uid();
    set("members", id, { name: d.name.trim(), family: d.family.trim() }).catch(deny);
    if (d.tel.trim()) set("contacts", id, { tel: d.tel.trim() }).catch(deny);
    logit(P, U.uid, "Xubin cusub", d.name.trim());
    flash = "Xubinta waa la daray ✓"; render(true);
  } else if (f.id === "lin-member-form") {
    if (!P.memberId) { flash = "Akoonkaaga weli lama xiriirin xubin."; render(true); return; }
    const lineageId = String(d.lineageId || "");
    const node = (D.lineage || []).find((n) => n.id === lineageId);
    if (!node) { flash = "Dooro abtirsiin liiska ku jirta."; render(true); return; }
    set("memberLineage", P.memberId, {
      memberId: P.memberId,
      lineageId,
      status: "approved",
      linkedByUid: U.uid,
      linkedAt: F.serverTimestamp(),
      updatedAt: F.serverTimestamp()
    }).then(() => { logit(P, U.uid, "Abtirsiin: xiriir", `${P.memberId} -> ${node.name}`); flash = "Abtirsiinta waa la kaydiyay ✓"; render(true); })
      .catch(() => { flash = "Abtirsiinta lama kaydin karin. Hubi internetka iyo ogolaanshahaaga."; render(true); });
  } else if (f.id === "lin-request-form") {
    const name = String(d.name || "").trim();
    if (!name) { flash = "Geli magaca la rabo."; render(true); return; }
    add("lineageRequests", {
      name: name.slice(0, 60),
      details: String(d.details || "").trim().slice(0, 300),
      memberId: P.memberId || "",
      requestedByUid: U.uid,
      requestedByName: P.name || "",
      status: "pending",
      requestedAt: F.serverTimestamp()
    }).then(() => { flash = "Codsiga abtirsiinta waa la diray ✓"; render(true); })
      .catch(() => { flash = "Codsiga lama dirin karin. Hubi internetka."; render(true); });
  } else if (f.id === "pwf") {
    const cu = auth.currentUser;
    A.reauthenticateWithCredential(cu, A.EmailAuthProvider.credential(cu.email, d.cur)).then(() => A.updatePassword(cu, d.nw))
      .then(() => { flash = "Erayga sirta waa la beddelay ✓"; }).catch(() => { flash = "Erayga sirta hadda jira waa khalad."; }).finally(() => render(true));
  } else if (f.id === "wf") {
    busy = true; render(true);
    call(isManualWallet(f, d.walletProvider) && f.dataset.m === "pay" ? "manualClaim" : "payRequest", { txnId: d.txnId, mode: f.dataset.m, amount: parseFloat(d.amount), phone: d.phone, memberId: d.memberId, category: d.category, ev: d.ev, method: d.method, walletProvider: d.walletProvider, location: d.location })
      .then((r) => { flash = r?.pending ? "Codsigaaga waa la helay; maamuluhu wuxuu xaqiijin doonaa lacagta ✓" : "Lacagta waa la helay ✓"; }).catch((x) => { flash = x.message || "Lacagta lama dhammaystirin."; })
      .finally(() => { busy = false; render(true); scrollTo(0, 0); });
  } else if (f.id === "rf") { rs = { k: d.k, a: d.a, b: d.b, m: d.m || rs.m }; render(true); }
});
