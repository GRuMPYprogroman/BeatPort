const labels: Record<string, string> = {
  Подготовка: "Preparing",
  "Не удалось загрузить VRM. Проверьте формат и повторите загрузку.":
    "Couldn’t download the VRM. Check the format and try again.",
  "Дождитесь окончания передачи или отмените её.":
    "Wait for the transfer to finish or cancel it.",
  "Нет подтверждения PS4": "No confirmation from the PS4",
  Публикация: "Publishing",
  Карты: "Maps",
  Мечи: "Sabers",
  Блоки: "Notes",
  Сцены: "Platforms",
  Аватары: "Avatars",
  "Не удалось сохранить отметки каталога на ПК.":
    "Couldn’t save catalog status on this PC.",
  "Нет ссылки на файл": "No download link available",
  "Файл недоступен. Повторите загрузку.":
    "File unavailable. Download it again.",
  "Введите локальный IPv4 консоли": "Enter the console’s local IPv4 address",
  Карта: "Map",
  Меч: "Saber",
  Сцена: "Platform",
  Персонаж: "Avatar",
  "Неподдерживаемый формат": "Unsupported file format",
  "Выберите обычный файл": "Select a regular file",
  "Не найден модуль передачи. Переустановите BeatPort.":
    "Transfer worker missing. Reinstall BeatPort.",
  "Передача уже идёт": "A transfer is already in progress",
  "Не удалось запустить импорт. Переустановите BeatPort.":
    "Couldn’t start the import. Reinstall BeatPort.",
  "Передача уже идёт в другом окне": "A transfer is running in another window",
  "Файл изменился. Добавьте заново.": "File changed. Add it again.",
  "Неожиданный ответ каталога": "Unexpected catalog response",
  "Проверьте папку назначения": "Check the destination folder",
  "Некорректный ID": "Invalid ID",
  "Недопустимый размер файла": "Invalid file size",
  "Размер файла не совпал. Повторите загрузку.":
    "File size mismatch. Download it again.",
  "BeatSaver не вернул ZIP-архив карты.": "BeatSaver didn’t return a map ZIP.",
  "Ошибка пути": "Invalid path",
  "Уже есть файл с таким именем. Проверьте папку.":
    "A file with this name already exists. Check the folder.",
  "Недопустимый адрес": "Invalid address",
  "Недопустимая ссылка на карту BeatSaver": "Invalid BeatSaver map link",
  "Источник или формат не поддерживается": "Unsupported source or format",
  "Источник перенаправил запрос": "The source redirected the request",
  "VRoid Hub временно недоступен": "VRoid Hub is temporarily unavailable",
  Отменено: "Cancelled",
  Отправка: "Uploading",
  "Нужен JSON с модулями ReeSabers.":
    "Select a JSON file with ReeSabers modules.",
  "Имя занято на PS4. Переименуйте файл.":
    "Name already in use on PS4. Rename the file.",
  "Сверка с PS4": "Checking against PS4",
  "Индекс изменился. Передача остановлена.": "Index changed. Transfer stopped.",
  "Категория модели не совпадает с расширением.": "The model type doesn’t match its file extension.",
  Конвертация: "Converting",
  "Не удалось подтвердить ID карты.": "Couldn’t verify the map ID.",
  "Индекс изменился.": "Index changed.",
  "Папка songs исчезла.": "The songs folder disappeared.",
  "Нужен локальный IP": "Enter a local IP address",
  "Слишком большой файл.": "File too large.",
  Подключение: "Connecting",
  "Ошибка импорта": "Import failed",
  "Неподдерживаемый ответ FTP LIST": "Unsupported FTP LIST response",
  "Индекс слишком большой": "Index too large",
  Проверка: "Verifying",
  "Индекс и файлы на PS4 расходятся, запись отменена.":
    "Index and PS4 files don’t match. Write cancelled.",
  "Есть файлы песен вне индекса. Сначала проверь папку songs.":
    "Unindexed songs found. Check the songs folder first.",
  "Проверка индекса не прошла": "Index verification failed",
  "Неверный идентификатор": "Invalid identifier",
  "На PS4 уже есть файлы с таким идентификатором.":
    "Files with this ID already exist on PS4.",
  "Список песен изменился. Запусти заново.": "Song list changed. Try again.",
  "Папка на PS4 изменилась. Остановлено.":
    "PS4 folder changed. Transfer stopped.",
  "Индекс изменился. Остановлено.": "Index changed. Transfer stopped.",
  "Не удалось подтвердить индекс на PS4. Проверь папку songs.":
    "Couldn’t verify the PS4 index. Check the songs folder.",
  "Временное имя уже занято.": "Temporary name already in use.",
  "Папка на PS4 изменилась. Запусти заново.": "PS4 folder changed. Try again.",
  "Нет songcore.prx. Проверь OrBeats → Mods → Installed.":
    "Missing songcore.prx. Check OrBeats → Mods → Installed.",
};
const prefixes = {
  "Не удалось конвертировать модель: ": "Couldn’t convert model: ",
  "Передано, но история не сохранена: ": "Sent, but couldn’t save history: ",
  "На PS4 другое содержимое. Замена отменена: ":
    "Different content on PS4. Replacement cancelled: ",
  "Неизвестный формат LIST: ": "Unknown LIST format: ",
  "Проверка передачи не прошла: ": "Transfer verification failed: ",
  "Код конвертера ": "Converter exit code ",
  "Нужна обычная папка ": "Expected a regular directory: ",
  "Достигнут предел в 500 моделей для ": "Reached the 500-model limit for ",
  "Изменился исходный файл ": "Source file changed: ",
};
export function translateMessage(text: string): string {
  const split = text.lastIndexOf(" • ");
  if (split >= 0)
    return text.slice(0, split + 3) + translateMessage(text.slice(split + 3));
  if (Object.hasOwn(labels, text)) return labels[text];
  for (const [prefix, value] of Object.entries(prefixes))
    if (text.startsWith(prefix)) return value + text.slice(prefix.length);
  return text.replace(
    /^Нужен непустой файл до (\d+) МБ$/,
    "Select a non-empty file up to $1 MB",
  );
}
