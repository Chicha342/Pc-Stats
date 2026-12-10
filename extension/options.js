const API = "http://127.0.0.1:47821";

const STRINGS = {
  ru: {
    sub: "Время на сайтах → приложение PC Stats",
    tokenLabel: "Токен подключения",
    show: "Показать",
    hide: "Скрыть",
    save: "Сохранить и проверить",
    where: "Токен — в PC Stats → Настройки → Расширение браузера.",
    grant: "Разрешить доступ к PC Stats",
    privacy: "Отправляются только домены и время, только на этот компьютер (127.0.0.1). Инкогнито не записывается.",
    ok: "Подключено",
    paused: "Подключено · трекинг на паузе",
    offline: "PC Stats не запущен — данные подождут",
    badToken: "Неверный токен",
    noToken: "Вставьте токен из приложения",
    noPermission: "Нужно разрешение на доступ к PC Stats",
    checking: "Проверяю…",
  },
  uk: {
    sub: "Час на сайтах → застосунок PC Stats",
    tokenLabel: "Токен підключення",
    show: "Показати",
    hide: "Сховати",
    save: "Зберегти й перевірити",
    where: "Токен — у PC Stats → Налаштування → Розширення браузера.",
    grant: "Дозволити доступ до PC Stats",
    privacy: "Надсилаються лише домени й час, лише на цей комп'ютер (127.0.0.1). Інкогніто не записується.",
    ok: "Підключено",
    paused: "Підключено · трекінг на паузі",
    offline: "PC Stats не запущено — дані зачекають",
    badToken: "Невірний токен",
    noToken: "Вставте токен із застосунку",
    noPermission: "Потрібен дозвіл на доступ до PC Stats",
    checking: "Перевіряю…",
  },
  en: {
    sub: "Time on websites → PC Stats app",
    tokenLabel: "Connection token",
    show: "Show",
    hide: "Hide",
    save: "Save and check",
    where: "Find the token in PC Stats → Settings → Browser extension.",
    grant: "Allow access to PC Stats",
    privacy: "Only domains and time are sent, only to this computer (127.0.0.1). Incognito is never recorded.",
    ok: "Connected",
    paused: "Connected · tracking paused",
    offline: "PC Stats isn't running — data will wait",
    badToken: "Wrong token",
    noToken: "Paste the token from the app",
    noPermission: "Permission to reach PC Stats is needed",
    checking: "Checking…",
  },
};
const lang = (navigator.language || "en").slice(0, 2);
const T = STRINGS[lang] || (lang === "be" ? STRINGS.ru : STRINGS.en);

const $ = (id) => document.getElementById(id);
for (const el of document.querySelectorAll("[data-i18n]")) el.textContent = T[el.dataset.i18n];

const CLASS = { ok: "ok", paused: "warn", offline: "warn", noToken: "warn", noPermission: "bad", badToken: "bad" };
function show(state) {
  $("status").className = `status ${CLASS[state] || ""}`;
  $("statusText").textContent = T[state] || state;
}

const ORIGINS = { origins: [`${API}/*`] };

async function check() {
  // Firefox may install MV3 host permissions as optional.
  if (!(await chrome.permissions.contains(ORIGINS))) {
    $("grant").classList.remove("hidden");
    return show("noPermission");
  }
  $("grant").classList.add("hidden");
  const { token = "" } = await chrome.storage.local.get("token");
  if (!token) return show("noToken");
  show("checking");
  try {
    const r = await fetch(`${API}/v1/ping`, { headers: { Authorization: `Bearer ${token}` } });
    if (r.status === 401) return show("badToken");
    const body = await r.json();
    show(body.paused ? "paused" : "ok");
    chrome.runtime.sendMessage("flush").catch(() => {});
  } catch {
    show("offline");
  }
}

$("show").addEventListener("click", () => {
  const hidden = $("token").type === "password";
  $("token").type = hidden ? "text" : "password";
  $("show").textContent = hidden ? T.hide : T.show;
});
$("save").addEventListener("click", async () => {
  await chrome.storage.local.set({ token: $("token").value.trim() });
  check();
});
$("token").addEventListener("keydown", (e) => e.key === "Enter" && $("save").click());
$("grant").addEventListener("click", async () => {
  await chrome.permissions.request(ORIGINS);
  check();
});

chrome.storage.local.get("token").then(({ token = "" }) => {
  $("token").value = token;
  check();
});
