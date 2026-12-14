// App-wide design theme chosen by the admin (cfg.theme). Also cached so sign-in screens use it before settings load.
import { THEMES } from "./common.js?v=23";
const BAR = { teal: "#0b3d3a", ocean: "#0a2a4d", forest: "#0d3220", royal: "#231552", graphite: "#14181d", rose: "#4d1424" };
export function applyTheme(t) {
  const id = THEMES.some((x) => x.id === t) ? t : "teal", el = document.documentElement;
  if (el.getAttribute("data-theme") !== id) el.setAttribute("data-theme", id);
  try { localStorage.setItem("iskudan-theme", id); } catch { /* storage unavailable */ }
  const m = document.querySelector('meta[name="theme-color"]'); if (m) m.setAttribute("content", BAR[id]);
}
