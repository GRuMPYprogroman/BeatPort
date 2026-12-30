# Сборка BeatPort

Инструкция по установке готовой версии находится в [основном README](../README.md).

## Приложение Windows x64

Установите Node.js 22.12+ с npm (для этой сборки использовался Node.js 24), Rust stable с целью x86_64-pc-windows-msvc, Visual Studio Build Tools с рабочей нагрузкой «Разработка классических приложений на C++», Windows SDK и WebView2 Runtime. Для передачи также нужна Ubuntu в WSL.

Из папки `desktop` в PowerShell выполните

```powershell
npm ci
npm run tauri dev
```

Команда `npm run dev` запускает только Vite. Для диалогов выбора файлов, каталога, истории и передачи нужен Tauri. Для релизной сборки закройте запущенный BeatPort и выполните

```powershell
npm run tauri build -- --no-bundle
Copy-Item .\src-tauri\target\release\beatport.exe ..\BeatPort.exe
```

Сборка запускает проверку TypeScript и Vite. Оставьте рядом с EXE файлы `transfer.py`, `install.py` и `orzip`. После замены файлов обновите контрольные суммы в корне. Для регенерации иконок из [SVG](src/logo.svg) перед сборкой выполните `npm run tauri icon -- src/logo.svg`.

## Компоненты

- React 19, TypeScript, Vite, Tailwind CSS 4, Radix UI, lucide-react и локальный шрифт Manrope. Компоненты button, input, dialog и progress адаптированы из [shadcn/ui](shadcn-LICENSE.md).
- Tauri 2, tauri-plugin-dialog, serde_json, reqwest, tempfile и sha2 отвечают за интеграцию с Windows, каталог, сетевые проверки и историю. Версии зафиксированы в [package-lock.json](package-lock.json) и [Cargo.lock](src-tauri/Cargo.lock).
- [transfer.py](../transfer.py) запускается через WSL, передаёт события в stdout в формате JSON по строкам и читает сигнал отмены из stdin. [install.py](../install.py) содержит общую логику импорта и консольный режим.

## Пересборка orzip

Готовый Linux-бинарник уже лежит в корне. Для пересборки в Ubuntu 24.04 x86-64 из корня проекта выполните

```bash
sudo apt update
sudo apt install build-essential libssl-dev
make -C src -j2
cp src/orzip ./orzip
```

Makefile использует GCC, G++, C++17 и системный OpenSSL 3. Сведения о происхождении кода и лицензиях находятся в [src](../src/SOURCE_ORIGIN.md).
