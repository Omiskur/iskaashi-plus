(() => {
  const messages = {
    so: {
      offline: "Internet ma jiro. Xogta hore loo kaydiyey waad arki kartaa; adeegyada internetka u baahan way hakad geli karaan.",
      online: "Internetkii wuu soo noqday. App-ku dib ayuu isugu xirayaa.",
    },
    en: {
      offline: "You're offline. Saved data may still be available; online-only features may be paused.",
      online: "Connection restored. The app is reconnecting.",
    },
    ar: {
      offline: "لا يوجد اتصال بالإنترنت. قد تتمكن من عرض البيانات المحفوظة؛ بعض الخدمات متوقفة مؤقتًا.",
      online: "عاد الاتصال بالإنترنت. يجري التطبيق إعادة الاتصال.",
    },
  };
  let banner, reconnectTimer, recoveryReloading = false;

  function showConnectionStatus(isOnline) {
    if (!banner) {
      banner = document.createElement("div");
      banner.className = "connection-status";
      banner.setAttribute("role", "status");
      banner.setAttribute("aria-live", "polite");
      banner.hidden = true;
      document.body.append(banner);
    }
    clearTimeout(reconnectTimer);
    if (!isOnline) {
      const language = document.documentElement.lang;
      banner.textContent = (messages[language] || messages.so).offline;
      banner.hidden = false;
      banner.dataset.state = "offline";
      return;
    }
    if (!banner.hidden) {
      const language = document.documentElement.lang;
      banner.textContent = (messages[language] || messages.so).online;
      banner.dataset.state = "online";
      reconnectTimer = setTimeout(() => { banner.hidden = true; }, 5000);
    }
    const app = document.getElementById("app");
    if (!recoveryReloading && (app?.querySelector("[data-boot]") || app?.dataset.bootFailed === "true")) {
      recoveryReloading = true;
      setTimeout(() => location.reload(), 500);
    }
  }

  function registerServiceWorker() {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/" })
        .then((registration) => navigator.onLine ? registration.update() : undefined)
        .catch(() => {});
    }
  }

  addEventListener("offline", () => showConnectionStatus(false));
  addEventListener("online", () => {
    showConnectionStatus(true);
    registerServiceWorker();
  });
  addEventListener("focus", registerServiceWorker);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") registerServiceWorker();
  });
  if (!navigator.onLine) showConnectionStatus(false);
  registerServiceWorker();
})();
