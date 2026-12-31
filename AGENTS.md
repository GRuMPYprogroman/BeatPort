# BeatPort

BeatPort — приложение для Windows, Linux и macOS, которое переносит пользовательские карты и модели Beat Saber на PS4. Оно подготавливает карты на компьютере, отправляет файлы через FTP-сервер GoldHEN и считывает их обратно для сверки SHA-256. Локальные файлы можно добавить в очередь без интернета. Для встроенного каталога нужен интернет.

## Где искать код

### Интерфейс · React и TypeScript

- [main.tsx](desktop/src/main.tsx) — запуск React, навигация, подключение к PS4, выбор и перетаскивание файлов, очередь, прогресс, отмена и история. Общие стили и раскладка окна находятся в [style.css](desktop/src/style.css).
- [Catalog.tsx](desktop/src/Catalog.tsx) — поиск, фильтры, карточки и добавление из каталога в очередь. Стили каталога вынесены в [catalog.css](desktop/src/catalog.css).
- [Artwork.tsx](desktop/src/Artwork.tsx) — декоративная графика и эффекты. Логотип и изображения нот лежат рядом в [desktop/src](desktop/src) (`logo.png`, `note-*.webp`). Иконки приложения для ОС лежат отдельно в [icons](desktop/src-tauri/icons).
- [components/ui](desktop/src/components/ui) — общие кнопки, поля ввода, диалоги и индикатор прогресса. [utils.ts](desktop/src/utils.ts) содержит функцию `cn` для объединения CSS-классов. Условия использования компонентов указаны в [shadcn-LICENSE.md](desktop/shadcn-LICENSE.md).
- [locale.tsx](desktop/src/locale.tsx) — выбор языка и переключатель с флагами. [strings.ts](desktop/src/strings.ts) — тексты интерфейса. [messages.ts](desktop/src/messages.ts) — перевод сообщений фонового процесса.
- [index.html](desktop/index.html) — точка входа веб-страницы. [package.json](desktop/package.json) — npm-команды и зависимости. [vite.config.ts](desktop/vite.config.ts) и [tsconfig.json](desktop/tsconfig.json) — настройки Vite и TypeScript.

### Нативное приложение · Rust и Tauri

- [main.rs](desktop/src-tauri/src/main.rs) — регистрация команд Tauri, настройки и сохранение IP, поиск PS4 (`scan`), проверка FTP (`ping`), анализ файлов (`inspect`), запуск и отмена передачи (`transfer`, `cancel`), запись `history.json`.
- [catalog.rs](desktop/src-tauri/src/catalog.rs) — запросы к BeatSaver, BeatMods и BeatLeader, проверка адресов и сохранение загрузок, открытие VRoid Hub. При проблемах с поиском или скачиванием сопоставь команды `catalog` и `acquire` с вызовами в Catalog.tsx.
- [tauri.conf.json](desktop/src-tauri/tauri.conf.json) — параметры окна, политика безопасности контента (CSP), ресурсы и упаковка. [capabilities/main.json](desktop/src-tauri/capabilities/main.json) — разрешения окна. [Cargo.toml](desktop/src-tauri/Cargo.toml) и [build.rs](desktop/src-tauri/build.rs) — зависимости Rust и подготовка сборки Tauri.

### Передача и консольный режим · Python

- [transfer.py](transfer.py) — точка входа `beatport-worker`. Здесь обрабатываются карты (`song`), модели (`model`), повторная отправка (`resend`), дубликаты, прогресс и отмена.
- [install.py](install.py) — общая логика конвертации, соединения с FTP, загрузки и сверки файлов, работы с индексом карт и планирования установки моделей. Функция `main` запускает консольный сценарий.
- [START.cmd](START.cmd) запускает worker с флагом `--cli` в Windows. Сначала ищет его в `runtime/` рядом со скриптом, затем в `desktop/src-tauri/runtime/`.
- В консольном режиме [maps](maps) принимает ZIP-архивы карт, а [characters](characters), [notes](notes), [sabers](sabers) и [stages](stages) — модели соответствующих категорий. Допустимые форматы указаны в файлах внутри папок. В `backups/` сохраняются резервные копии индекса. Береги пользовательские файлы при очистке сборок.

**Как проследить передачу.** Начни с вызова `transfer` в main.tsx. В main.rs проверь запуск worker и пересылку событий `meter` в интерфейс. В transfer.py найди обработчик нужного типа файла. Для ошибок конвертации и FTP перейди к `convert` и `put` в install.py. Если ошибка возникает внутри `orzip`, продолжай с [local.cpp](src/local.cpp).

### Конвертер карт · C++

- [local.cpp](src/local.cpp) — точка входа `orzip`. Без аргументов выводит идентификаторы карт из библиотеки. При импорте принимает ZIP и маску модификаций, проверяет наличие ровно одного `Info.dat` и проверяет индекс после установки.
- В [app/core](src/app/core) ищи импорт и библиотеку в `importer.cpp` и `library.cpp`, обработку карт и модификаций в `charts.cpp`, `adapt.cpp` и `map_mods.cpp`, аудио и изображения в `audio.cpp` и `image.cpp`.
- [platform_host.cpp](src/app/host/platform_host.cpp) — реализация платформенных функций на компьютере. [folders.h](src/plugin/include/folders.h) — пути к папкам. [Makefile](src/Makefile) — отдельная сборка `orzip`.
- [third_party](src/app/third_party) и [licenses](src/app/licenses) — сторонние исходники и лицензии. Происхождение кода и условия распространения описаны в [SOURCE_ORIGIN.md](src/SOURCE_ORIGIN.md) и [LICENSE](src/LICENSE).

### Сборка, проверки и публикация

- [build.py](scripts/build.py) компилирует `orzip` и включает его в `beatport-worker` через PyInstaller. Промежуточные файлы лежат в `build/`, готовый worker — в `desktop/src-tauri/runtime/`.
- [smoke.py](scripts/smoke.py) прогоняет тестовую карту [silent.zip](scripts/silent.zip) через worker и сравнивает хеши результата с [silent.json](scripts/silent.json). [ftp_test.py](scripts/ftp_test.py) проверяет передачу на тестовом FTP-сервере.
- [package.py](scripts/package.py) готовит пакеты для текущей платформы. [packages.yml](.github/workflows/packages.yml) определяет сборки и проверки GitHub Actions. [release.py](scripts/release.py) управляет версией, публикацией и локальным обновлением. Команда приведена ниже.
- В `desktop/dist/` находится собранный интерфейс Vite, в `desktop/src-tauri/target/` — результаты сборки Rust и Tauri, в корневом `dist/` — пакеты для распространения. Версии зависимостей зафиксированы в [package-lock.json](desktop/package-lock.json) и [Cargo.lock](desktop/src-tauri/Cargo.lock).

### Документация

- [README.md](README.md) — установка, поддерживаемые форматы и первая передача на PS4. [README.txt](README.txt) — краткая инструкция. В [docs](docs) лежат снимки экранов передачи и каталога.
- [desktop/README.md](desktop/README.md) — системные зависимости, ручная сборка, тесты и выпуск релиза.

## Что сохранять при изменениях

- Добавляй тексты интерфейса сразу на русском и английском в [strings.ts](desktop/src/strings.ts). Если меняешь сообщения фонового процесса, проверь [messages.ts](desktop/src/messages.ts). По умолчанию выбран русский язык. [locale.tsx](desktop/src/locale.tsx) сохраняет выбор в localStorage.
- Переводи подписи в интерфейсе. Сохраняй исходные значения типов файлов и этапов передачи в протоколе. Worker пишет в stdout по одному JSON-сообщению на строку и принимает отмену через stdin. Отладочный вывод направляй в stderr.
- Показывай успешную проверку передачи только после обратного чтения и совпадения SHA-256.

## Разработка и проверки

Для локальной сборки используй Node.js 24, Python 3.12 в виртуальном окружении и стабильный Rust 1.89 или новее. Сначала установи системные зависимости из [инструкции по сборке](desktop/README.md). Следующие команды PowerShell выполняются из корня проекта с активным виртуальным окружением.

Для сборки и проверки конвертера и фонового процесса без PS4 выполни

```powershell
python -m pip install pyinstaller==6.22.3
python scripts/build.py
python scripts/smoke.py
```

Для установки зависимостей интерфейса, проверки TypeScript, сборки Vite и тестов Rust выполни

```powershell
npm --prefix desktop ci
npm --prefix desktop run build
cargo test --locked --manifest-path desktop/src-tauri/Cargo.toml
```

После сборки фонового процесса запусти приложение командой `npm --prefix desktop run tauri dev`. При изменениях интерфейса проверь оба языка. Для проверки FTP без консоли используй [scripts/ftp_test.py](scripts/ftp_test.py) на изолированном сетевом адаптере по инструкции в desktop/README.md.

## Публикация и обновление одной командой

Для обновления BeatPort есть [scripts/release.py](scripts/release.py). Закрой BeatPort и закоммить изменения в `main`. Проверь, что рабочее дерево чистое, а `origin` указывает на `GRuMPYprogroman/BeatPort`. Нужны Python 3.11+, Git и GitHub CLI (`gh`) с авторизацией и правом записи в репозиторий.

Для выпуска новой версии и обновления локальной сборки Windows достаточно одной команды из корня проекта

```powershell
python scripts/release.py
```

**Команда может опубликовать релиз на GitHub.** Запускай её по запросу на публикацию. Для предварительной проверки плана используй `python scripts/release.py --dry-run`.

1. Если текущий коммит уже опубликован как Latest, скрипт только обновит локальные файлы. Иначе он увеличит последнюю часть версии, создаст коммит с версиями и одним атомарным push обновит `main` и `native-release`.
2. Скрипт дождётся четырёх заданий GitHub Actions для Windows x64, Linux x64 и macOS arm64/x64, проверит восемь пакетов, создаст `SHA256SUMS`, сверит загруженные файлы и опубликует черновик как Latest.
3. Пакеты и контрольные суммы попадут в `dist/`. Из Windows Portable ZIP скрипт обновит `beatport.exe` и `runtime/beatport-worker.exe` в `desktop/src-tauri/target/release/`. Пакеты предыдущих версий останутся в `dist/`.

После обрыва сети повтори ту же команду. Скрипт повторно использует подготовленный коммит версии и уже загруженные файлы черновика с совпадающими хешами.

Для установки последнего опубликованного релиза без коммита, push и публикации закрой BeatPort и выполни `python scripts/release.py --sync`. Этот режим заменяет локальную сборку, даже если исходники в рабочей копии новее.
