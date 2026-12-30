# OrBeats Local

Из каталога desktop выполните `npm ci` и `npm run tauri dev`. Для сборки под Windows требуются Node.js, Rust stable MSVC, Visual Studio Build Tools с C++ и Windows SDK, WebView2. Для импорта используется WSL Ubuntu 24.04.

`npm run tauri build -- --no-bundle` запускает проверку TypeScript и сборку Vite, затем создаёт `src-tauri/target/release/orbeats-local.exe`. Скопируйте его в корень проекта под именем `OrBeats Local.exe`. Соседние файлы `transfer.py`, `install.py` и `orzip` необходимы для передачи. Пользовательская инструкция находится в README.txt.

Компоненты button, input, dialog и progress адаптированы из shadcn/ui (new-york-v4). Интерфейс загружает Manrope локально. Tauri отвечает за выбор файлов, чтение состояния, проверку FTP, историю и запуск обработчика. Рабочий процесс transfer.py отправляет телеметрию в формате JSON по строкам через stdout и читает сигнал отмены из stdin.
