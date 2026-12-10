// PC Stats Connector — background worker (Chrome/Edge service worker, Firefox event page).
//
// Tracks which site (domain only) is in the active tab of the focused browser
// window while the user is active, and sends time spans to the PC Stats app on
// 127.0.0.1. Incognito windows are never tracked. Nothing goes to the internet.
// It also tells the app which domains are playing sound right now, so the app can
// count music from music sites (YouTube Music, SoundCloud...) and skip videos.

const API = "http://127.0.0.1:47821";
const IDLE_SECS = 120; // no input this long → stop counting (unless the tab plays audio)
const GRACE_MS = 75_000; // a span never extends past the last confirmation + this (sleep, killed worker)
const CHUNK_MS = 30_000; // long visits are sent in pieces so the app stays current
const MAX_QUEUE = 3000;
const MAX_AGE_MS = 14 * 86_400_000;

const BROWSER = (() => {
  const ua = navigator.userAgent;
  if (/Edg\//.test(ua)) return "Edge";
  if (/OPR\//.test(ua)) return "Opera";
  if (/YaBrowser\//.test(ua)) return "Yandex";
  if (/Vivaldi/.test(ua)) return "Vivaldi";
  if (/Firefox\//.test(ua)) return "Firefox";
  if (navigator.brave) return "Brave";
  return "Chrome";
})();

// Serialize all work: events can arrive faster than storage round-trips.
let chain = Promise.resolve();
function run(fn) {
  chain = chain.then(fn).catch((e) => console.warn("pc-stats:", e));
  return chain;
}

function domainOf(url) {
  try {
    const u = new URL(url);
    return u.protocol === "http:" || u.protocol === "https:" ? u.host : null;
  } catch {
    return null;
  }
}

async function currentDomain() {
  const idle = await chrome.idle.queryState(IDLE_SECS);
  if (idle === "locked") return null;
  const win = await chrome.windows.getLastFocused({ windowTypes: ["normal"] }).catch(() => null);
  if (!win || !win.focused || win.incognito) return null;
  const [tab] = await chrome.tabs.query({ active: true, windowId: win.id });
  if (!tab || tab.incognito) return null;
  // Watching a video without touching the mouse still counts.
  if (idle === "idle" && !tab.audible) return null;
  return domainOf(tab.url || "");
}

async function enqueue(domain, start, end) {
  if (end - start < 1000) return;
  const { queue = [] } = await chrome.storage.local.get("queue");
  const last = queue[queue.length - 1];
  if (last && last.domain === domain && start - last.end <= 2000) last.end = Math.max(last.end, end);
  else queue.push({ domain, start, end });
  const cutoff = Date.now() - MAX_AGE_MS;
  const kept = queue.filter((s) => s.end > cutoff).slice(-MAX_QUEUE);
  await chrome.storage.local.set({ queue: kept });
}

/** Re-check what is in front; close / open / extend the current span. */
async function refresh({ chunk = false } = {}) {
  const now = Date.now();
  const { cur = null } = await chrome.storage.session.get("cur");
  const domain = await currentDomain();
  let next = null;
  if (cur) {
    const end = Math.min(now, cur.beat + GRACE_MS);
    if (domain !== cur.domain || end < now) {
      await enqueue(cur.domain, cur.start, end);
    } else if (chunk && now - cur.start >= CHUNK_MS) {
      await enqueue(cur.domain, cur.start, now);
      next = { domain, start: now, beat: now };
    } else {
      next = { ...cur, beat: now };
    }
  }
  if (!next && domain) next = { domain, start: now, beat: now };
  await chrome.storage.session.set({ cur: next });
}

async function setStatus(state, extra = {}) {
  await chrome.storage.local.set({ status: { state, at: Date.now(), ...extra } });
}

async function flush() {
  const { queue = [], token = "" } = await chrome.storage.local.get(["queue", "token"]);
  if (!token) return setStatus("noToken");
  if (!queue.length) return;
  const batch = queue.slice(0, 500);
  let res;
  try {
    res = await fetch(`${API}/v1/spans`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ browser: BROWSER, spans: batch }),
    });
  } catch {
    return setStatus("offline"); // app not running: keep the queue, retry later
  }
  if (res.status === 401) return setStatus("badToken");
  if (!res.ok) return setStatus("error", { code: res.status });
  const body = await res.json().catch(() => ({}));
  const { queue: now = [] } = await chrome.storage.local.get("queue");
  await chrome.storage.local.set({ queue: now.slice(batch.length) });
  await setStatus(body.paused ? "paused" : "ok", { browser: BROWSER });
}

/** Domains of tabs playing sound; the app uses it to tell music sites from videos. */
async function reportAudio() {
  const { token = "" } = await chrome.storage.local.get("token");
  if (!token) return;
  const tabs = await chrome.tabs.query({ audible: true }).catch(() => []);
  const domains = [...new Set(tabs.filter((t) => !t.incognito).map((t) => domainOf(t.url || "")).filter(Boolean))];
  try {
    await fetch(`${API}/v1/audio`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ domains }),
    });
  } catch {
    // app not running
  }
}

async function ensureAlarm() {
  if (!(await chrome.alarms.get("tick"))) chrome.alarms.create("tick", { periodInMinutes: 0.5 });
  chrome.idle.setDetectionInterval(IDLE_SECS);
}

chrome.tabs.onActivated.addListener(() => run(refresh));
chrome.tabs.onUpdated.addListener((_id, change, tab) => {
  if (tab.active && (change.url || change.audible !== undefined)) run(refresh);
  if (change.audible !== undefined || (tab.audible && change.url)) run(reportAudio);
});
chrome.tabs.onRemoved.addListener(() => run(reportAudio));
chrome.windows.onFocusChanged.addListener(() => run(refresh));
chrome.idle.onStateChanged.addListener(() => run(refresh));
chrome.alarms.onAlarm.addListener(() => run(() => refresh({ chunk: true }).then(flush).then(reportAudio)));
chrome.runtime.onStartup.addListener(() => run(ensureAlarm));
chrome.runtime.onInstalled.addListener(() => run(ensureAlarm));
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.token) run(flush);
});
chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg === "flush") {
    run(() => refresh({ chunk: true }).then(flush)).then(() => reply(true));
    return true;
  }
});

run(ensureAlarm);
