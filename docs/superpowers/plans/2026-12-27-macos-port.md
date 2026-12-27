# macOS Port Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** PC Stats на macOS и пре-релиз `v1.5.1-mac`.

**Architecture:** Чистая логика (разбор «now playing», имена приложений, plist, выбор релиза) — без `cfg`, тесты идут и на Windows. Системные вызовы — в `tracker/mac.rs` с тем же набором функций, что `tracker/win.rs`, под общим именем `tracker::sys`.

**Tech Stack:** Tauri 2, objc2, core-foundation, libc, mediaremote-adapter, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-27-macos-port-design.md`

## Global Constraints

- Ветка `macos`. Windows: `cargo test` и `npm test` остаются зелёными.
- macOS 13.0+, `universal-apple-darwin`, `signingIdentity: "-"`.
- Новых сетевых адресов нет; на Mac HTTP через `/usr/bin/curl`.
- Релиз: `--prerelease --latest=false`.

## Review Focus

- Нет разрешения «Универсальный доступ» → заголовки пустые, трекинг идёт.
- Адаптер музыки не запускается или выдал мусор → музыки нет, приложение работает, процесс не перезапускается без паузы.
- VS Code и другие с исполняемым файлом `Electron` → категория по имени `.app`.
- Приложение запущено из `.dmg` / App Translocation → автозапуск обновляет путь при следующем запуске.
- Выход из приложения → дочерний процесс `perl` завершается.

---

### Task 1: CI
**Files:** Create `.github/workflows/macos.yml`.
- [ ] Запуск: push в `macos`, `workflow_dispatch`, тег `v*-mac`. Шаги: node 22, rust с обоими target, сборка адаптера (cmake, `-DCMAKE_OSX_ARCHITECTURES="arm64;x86_64"`) в `src-tauri/macos/vendor/`, `npm ci`, `npm test`, `cargo test`, `npx tauri build --target universal-apple-darwin`, артефакт `.dmg`.
- [ ] Smoke: запустить `.app`, открыть TextEdit, подождать, проверить строки в `sessions`; снимок экрана в артефакт.
- [ ] На теге: `gh release create` с флагами из Global Constraints.

### Task 2: Общая логика (TDD, на Windows)
**Files:** Create `src-tauri/src/core/nowplaying.rs`, `core/appid.rs`; modify `core/{mod,categories,games,music}.rs`, `update.rs`, `tracker/autostart.rs`.
**Produces:**
- `appid::app_key(path: &str) -> String` — для пути внутри `X.app/` имя `x` (нижний регистр, самый внешний bundle), иначе имя файла в нижнем регистре.
- `nowplaying::parse_line(line: &str) -> Option<Option<Track>>`; `Track { source, title, artist, album, playing, duration_ms: Option<i64>, artwork: Option<(Vec<u8>, String)> }`; `None` — не данные, `Some(None)` — ничего не играет; видео пропускается.
- `update::newest_mac(json: &str) -> Result<Option<Release>, String>` — самый новый не-draft с тегом `*-mac` и `.dmg`.
- `autostart::launch_agent_plist(exe: &str) -> String` — с `--hidden` и экранированием XML.
- [ ] Тесты на каждую функцию, включая `com.apple.Music`, `com.microsoft.edgemac`, Safari через `parentApplicationBundleIdentifier`; красные → реализация → зелёные; коммит.

### Task 3: Системный слой macOS
**Files:** Create `tracker/mac.rs`, `tracker/icon_mac.rs`, `tracker/games_mac.rs`, `tracker/media_mac.rs`; modify `tracker/{mod,music,autostart}.rs`, `Cargo.toml`.
**Produces (`tracker::sys`, как в `win.rs`):** `Foreground { exe_path, title }`, `foreground()`, `idle_ms()`, `is_locked()`, `fullscreen_busy()`, `boot_time_ms(now)`, `file_description(path) -> Option<String>`, `exe_stem_name(path)`, `running_paths(&HashSet<String>)`; плюс `icon::icon_png(path, size)`, `games::scan_libraries()`, `media::Media::{new, sample, read_thumb}`.
- [ ] Реализовать, убрать заглушки `cfg(not(windows))`, `windows` перенести в target-зависимости; коммит.

### Task 4: Оболочка приложения
**Files:** Create `src-tauri/tauri.macos.conf.json`; modify `lib.rs`, `window.rs`, `commands.rs`, `update.rs`, `app_icon.rs`.
- [ ] Vibrancy, `ActivationPolicy` Regular/Accessory, `RunEvent::Reopen`, `open` вместо `explorer`, обновление через curl и открытие страницы, ресурсы адаптера; коммит.

### Task 5: Интерфейс и тексты
**Files:** Create `src/lib/platform.ts` (`isMac`, `assetUrl(scheme, path)`), `src/locales/mac.json`; modify `i18n.ts`, `Shell.tsx`, `TitleBar.tsx`, `AppIcon.tsx` ×2, `api.ts`, `store/update.ts`, CSS.
- [ ] Тест: каждый ключ `mac.json` существует в базовой локали того же языка; реализация; `npm test`, `npm run build`; коммит.

### Task 6: Релиз
**Files:** Modify `README.md`.
- [ ] Push, зелёный CI, проверить логи smoke; свежий ревьюер по всей ветке; тег `v1.5.1-mac`; проверить, что Latest остался `v1.5.1`.
