# SPDX-License-Identifier: GPL-3.0-only
# Offline map and model importer for OrBeats 0.24.0. The only network peer is the chosen PS4.
import os, sys, ftplib, hashlib, ipaddress, json, re, shutil, subprocess, tempfile, uuid
from pathlib import Path
from datetime import datetime

ROOT = Path(__file__).resolve().parent
BASE = Path(os.environ.get("BEATPORT_DATA", Path.cwd() if getattr(sys, "frozen", False) else ROOT))
CONVERTER = (ROOT if getattr(sys, "frozen", False) else ROOT / "build") / ("orzip.exe" if os.name == "nt" else "orzip")
SONGS = '/data/orbeats/songs'
INDEX = 'library.bin'
def stop(s): raise RuntimeError(s)
def check(ok, msg):
    if not ok: stop(msg)
def names(f):
    # GoldHEN commonly implements LIST but may not implement MLSD or NLST.
    lines=[]
    f.retrlines('LIST',lines.append)
    result=set()
    for line in lines:
        parts=line.split(maxsplit=8)
        # Some console servers omit the link count, leaving only 8 fields.
        if len(parts) >= 8 and re.fullmatch(r'\d{1,2}:\d{2}(:\d{2})?|\d{4}', parts[6]):
            parts = line.split(maxsplit=7)
            parts.insert(1, '1')
        if not parts or parts[0]=='total': continue
        check(len(parts)==9 and line[0] in 'd-l','Неизвестный формат LIST: '+line[:120])
        name=parts[8]  # Keep spaces in FTP filenames.
        check('/' not in name,'Неподдерживаемый ответ FTP LIST')
        if name not in ('.','..'): result.add(name)
    return result
def read_index(f):
    if INDEX not in names(f): return None
    out=bytearray()
    def receive(chunk):
        check(len(out)+len(chunk)<=1048576,'Индекс слишком большой')
        out.extend(chunk)
    f.retrbinary('RETR '+INDEX,receive,65536)
    return bytes(out)
def transfer_event(phase, count=0):
    pass

def staging_path(path):
    pass

def put(f, path, name):
    size = path.stat().st_size
    def meter(label, digest):
        done, last = 0, -1
        def update(chunk):
            nonlocal done, last
            transfer_event(label, len(chunk))
            digest.update(chunk)
            done += len(chunk)
            if size >= 1_000_000:
                percent = min(100, done * 100 // size)
                if percent != last:
                    print(f'\r  {label} {percent:3d}%', end='', flush=True)
                    last = percent
        return update
    expected, found = hashlib.sha256(), hashlib.sha256()
    with path.open('rb') as source:
        f.storbinary('STOR ' + name, source, 65536, meter('Отправка', expected))
    f.retrbinary('RETR ' + name, meter('Проверка', found), 65536)
    if size >= 1_000_000:
        print()
    check(found.digest() == expected.digest(), 'Проверка передачи не прошла: ' + name)

def tool(tmp, *args):
    r=subprocess.run([str(CONVERTER),*args],cwd=tmp,env=dict(os.environ, ORBEATS_ROOT='.'),creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0),capture_output=True,encoding='utf-8',errors='replace',timeout=240)
    check(r.returncode==0,r.stderr.strip() or f'Код конвертера {r.returncode}')
    return r.stdout.strip()
def show(s):
    return ''.join(c for c in s if c.isprintable() or c=='\n')
def convert(tmp, archives, old, mask, remote):
    folder=tmp/SONGS[1:]
    folder.mkdir(parents=True)
    if old is not None: (folder/INDEX).write_bytes(old)
    before=tool(tmp).splitlines()
    check(all(i+'.bundle' in remote for i in before),'Индекс и файлы на PS4 расходятся, запись отменена.')
    check({n for n in remote if n.startswith('bsd_additive_') and n.endswith('.bundle')}=={i+'.bundle' for i in before},'Есть файлы песен вне индекса. Сначала проверь папку songs.')
    print(f'Треков в исходном индексе: {len(before)}. Архивов на ПК: {len(archives)}.')
    count=0
    for path in archives:
        print('Обработка',show(path.name),flush=True)
        archive = tmp / "map.zip"
        shutil.copyfile(path, archive)
        result=tool(tmp,archive.name,str(mask))
        if result=='DUP':
            print('Уже есть, пропускаю.')
        else:
            print(show(result))
            count+=1
    if not count: return None
    after=tool(tmp).splitlines()
    check(after[:len(before)]==before and len(after)==len(before)+count,'Проверка индекса не прошла')
    selected=set(after[len(before):])
    check(all(re.fullmatch('bsd_additive_[0-9a-f]{24}',i) for i in selected),'Неверный идентификатор')
    check(not any(n.startswith(i) for i in selected for n in remote),'На PS4 уже есть файлы с таким идентификатором.')
    print('Новых карт:',count,'Объём, МБ:',round(sum(p.stat().st_size for p in folder.rglob('*') if p.is_file())/1e6,1))
    return folder
def publish(f,folder,remote,old):
    check(names(f)==remote and read_index(f)==old,'Список песен изменился. Запусти заново.')
    suffix=uuid.uuid4().hex[:12]
    staged='orb-import-'+suffix
    payload=sorted(p for p in folder.iterdir() if p.name!=INDEX)
    print('Передаю и сверяю данные. Не запускай игру и OrBeats.',flush=True)
    transfer_event('Подготовка')
    f.mkd(staged)
    staging_path(SONGS + '/' + staged)
    f.cwd(staged)
    for p in payload:
        if p.is_dir():
            f.mkd(p.name)
            f.cwd(p.name)
            for a in sorted(p.iterdir()): put(f,a,a.name)
            f.cwd(SONGS+'/'+staged)
        else: put(f,p,p.name)
    put(f,folder/INDEX,INDEX)
    f.cwd(SONGS)
    check(names(f)==remote|{staged} and read_index(f)==old,'Папка на PS4 изменилась. Остановлено.')
    transfer_event('Публикация')
    moved=[]
    try:
        for p in payload:
            f.rename(staged+'/'+p.name,p.name)
            moved.append(p.name)
        check(read_index(f)==old,'Индекс изменился. Остановлено.')
        f.rename(staged+'/'+INDEX,INDEX)
    except Exception:
        # No deleting the old index. Roll back only our own new names when it is still present/unchanged.
        try:
            if read_index(f)==old:
                for n in reversed(moved): f.rename(n,staged+'/'+n)
        except Exception: pass
        raise
    check(read_index(f)==(folder/INDEX).read_bytes(),'Не удалось подтвердить индекс на PS4. Проверь папку songs.')
    try: f.rmd(staged)
    except ftplib.all_errors: pass
    print('Индекс и новые карты проверены.')

HOME = '/data/orbeats'
MODELS = HOME + '/models'
FORMATS = {
    'sabers': ('.saber', '.whacker', '.reesaber', '.json'),
    'stages': ('.plat',),
    'characters': ('.avatar', '.vrm'),
    'notes': ('.bloq', '.cyoob'),
}
CATEGORIES = {ext: kind for kind, extensions in FORMATS.items() for ext in extensions}

def files_in(kind):
    folder = BASE / kind
    if not folder.exists():
        return []
    check(folder.is_dir() and not folder.is_symlink(), 'Нужна обычная папка ' + kind)
    return sorted((p for p in folder.iterdir() if not p.is_symlink() and p.is_file()),
                  key=lambda p: p.name.casefold())

def model_stem(stem):
    # Corresponds to modelFileName in OrBeats 0.24.0 app/core/models.cpp.
    clean = re.sub(r'[/\\:*?"<>|]', ' ', stem).lstrip('. ')
    return clean.encode('utf-8')[:60].decode('utf-8', 'ignore').strip() or 'Model'

def scan_models():
    candidates = {}
    for kind in FORMATS:
        for p in files_in(kind):
            if p.name == 'formats.txt' or p.name.startswith('.'):
                continue
            ext = p.suffix.lower()
            label = kind + '/' + show(p.name)
            if ext not in CATEGORIES:
                print('Пропуск', label, '— нужен распакованный файл поддерживаемого формата.')
                continue
            if CATEGORIES[ext] != kind:
                print('Пропуск', label, '— переложи в папку', CATEGORIES[ext])
                continue
            if not all(c.isprintable() for c in p.name):
                print('Пропуск — переименуй файл со служебными символами в', kind)
                continue
            if not 0 < p.stat().st_size <= 400_000_000:
                print('Пропуск', label, '— пустой файл или размер больше 400 МБ.')
                continue
            if ext == '.json':
                try:
                    obj = json.loads(p.read_text(encoding='utf-8-sig'))
                    modules = obj.get('Modules') if isinstance(obj, dict) else None
                    if not isinstance(modules, list) or not modules:
                        raise ValueError()
                except (ValueError, RecursionError):
                    print('Пропуск', label, '— JSON без модулей ReeSabers.')
                    continue
            name = model_stem(p.stem) + ext
            if name != p.name:
                print('Имя при передаче:', label, '→', name)
            candidates.setdefault(kind, []).append((p, name))
    return candidates

def model_key(filename):
    base, _, end = filename.rpartition('.')
    if not filename.startswith('.') and '.' + end.lower() in (*CATEGORIES, '.bsm', '.info', '.png'):
        return model_stem(base).casefold()

def occupied(listing):
    return {key for name in listing if (key := model_key(name))}

def plan_models(f, candidates):
    plan = {}
    categories = set()
    if f is not None:
        f.cwd(HOME)
        if 'models' in names(f):
            f.cwd(MODELS)
            categories = names(f)
    for kind, items in candidates.items():
        listing = set()
        queued = set()
        if kind in categories:
            f.cwd(MODELS + '/' + kind)
            listing = names(f)
        taken = occupied(listing)
        for path, name in items:
            key = Path(name).stem.casefold()
            related = {n for n in listing if model_key(n) == key}
            repair = name in related and related <= {name, Path(name).stem + '.info'}
            if key in queued or (key in taken and not repair):
                print('Пропуск', kind + '/' + name, '— имя уже занято на PS4 или в очереди.')
                continue
            queued.add(key)
            check(repair or len(taken) < 500, 'Достигнут предел в 500 моделей для ' + kind)
            taken.add(key)
            plan.setdefault(kind, []).append((path, name))
            print('Добавить:', kind + '/' + name, f'({path.stat().st_size / 1e6:.2f} МБ)')
    return plan

def convert_model(tmp, path, name, *, move_snapshot=False):
    transfer_event('Конвертация')
    check(not path.is_symlink() and 0 < path.stat().st_size <= 400_000_000,
          'Изменился исходный файл ' + name)
    work = Path(tempfile.mkdtemp(dir=tmp))
    source = work / 'input.bin'
    if move_snapshot:
        path.rename(source)
    else:
        shutil.copyfile(path, source)
    (work / 'name.txt').write_text(name, encoding='utf-8')
    try:
        category = tool(work, '--model')
    except RuntimeError as error:
        raise RuntimeError('Не удалось конвертировать модель: ' + str(error)) from error
    check(category == CATEGORIES[path.suffix.lower()], 'Категория модели не совпадает с расширением.')
    stem = Path(name).stem
    return [(source, name), (work / 'model.info', stem + '.info'), (work / 'model.bsm', stem + '.bsm')]

def prepared_models(tmp, plan):
    for kind, items in plan.items():
        for path, name in items:
            print('Конвертация:', name, flush=True)
            try:
                files = convert_model(tmp, path, name)
            except RuntimeError as error:
                print('Пропуск', name, '—', error)
                continue
            yield kind, files

def verify_existing(f, path, name, check_cancel=None):
    digest = hashlib.sha256()
    def verify(chunk):
        if check_cancel:
            check_cancel()
        digest.update(chunk)
    f.retrbinary('RETR ' + name, verify, 65536)
    with path.open('rb') as src:
        expected = hashlib.file_digest(src, 'sha256').digest()
    check(digest.digest() == expected, 'На PS4 другое содержимое. Замена отменена: ' + name)

def publish_model(f, kind, files, repeat=False, meter=None):
    f.cwd(HOME)
    if 'models' not in names(f):
        f.mkd('models')
    f.cwd(MODELS)
    if kind not in names(f):
        f.mkd(kind)
    f.cwd(kind)
    listing = names(f)
    key = Path(files[0][1]).stem.casefold()
    def matching(entries):
        return {n for n in entries if model_key(n) == key}
    existing = matching(listing)
    targets = {name for _, name in files}
    check(existing <= targets, 'Имя занято на PS4. Переименуйте файл.')
    check(existing or len(occupied(listing)) < 500, 'Достигнут предел в 500 моделей для ' + kind)
    if existing == targets and not repeat:
        return False
    if existing:
        transfer_event('Сверка с PS4')
        for path, name in files:
            if name in existing:
                verify_existing(f, path, name, meter.check_cancel if meter else None)
    pending = [(p, n) for p, n in files if existing == targets or n not in existing]
    if meter:
        meter.begin(sum(p.stat().st_size for p, _ in pending))
    staged = []
    try:
        for path, name in pending:
            stage = 'orb-' + uuid.uuid4().hex + '.part'
            check(stage not in listing, 'Временное имя уже занято.')
            staged.append((stage, name))
            staging_path(MODELS + '/' + kind + '/' + stage)
            put(f, path, stage)
        current = names(f)
        check(matching(current) == existing and (existing or len(occupied(current)) < 500),
              'Папка на PS4 изменилась. Запусти заново.')
        transfer_event('Публикация')
        for stage, name in staged:
            f.rename(stage, name)
    except Exception:
        for stage, _ in staged:
            try:
                f.delete(stage)
            except ftplib.all_errors:
                pass
        raise
    return True

def read_songs(f):
    f.cwd(HOME + '/mods')
    mods = names(f)
    check('songcore.prx' in mods, 'Нет songcore.prx. Проверь OrBeats → Mods → Installed.')
    mask = sum(n for n, s in [(1,'noodle-extensions'),(2,'mapping-extensions'),(4,'chroma')]
               if s + '.prx' in mods)
    f.cwd(HOME)
    if 'songs' not in names(f):
        return set(), None, mask
    f.cwd(SONGS)
    return names(f), read_index(f), mask

def backup_index(folder, old, now):
    dest = BASE / 'backups' / now
    dest.mkdir(parents=True)
    if old is not None:
        (dest / 'library.before.bin').write_bytes(old)
    else:
        (dest / 'empty-before.txt').write_text('No earlier index.')
    shutil.copyfile(folder / INDEX, dest / 'library.after.bin')
    (dest / 'added.txt').write_text('\n'.join(sorted(p.name for p in folder.iterdir() if p.name != INDEX)))
    print('Резервные данные:', dest)

def connect(ip):
    f = ftplib.FTP(timeout=45)
    try:
        f.connect(ip, 2121)
        f.login('anonymous', 'guest@example.invalid')
        f.set_pasv(True)
        return f
    except Exception:
        f.close()
        raise

def main():
    print('BeatPort | Карты и модели для OrBeats 0.24.0')
    print('Закрой Beat Saber и OrBeats Manager. Включи FTP в GoldHEN.')
    archives = [p for p in files_in('maps') if p.suffix.lower() == '.zip']
    candidates = scan_models()
    print('ZIP-карт:', len(archives), 'Моделей:', sum(map(len, candidates.values())))
    if not archives and not candidates:
        print('Добавь ZIP-карту в maps или модели в sabers, stages, characters, notes.')
        return
    if archives and candidates:
        mode = input('Enter — всё, 2 — только модели, 3 — только карты: ').strip()
        check(mode in ('', '1', '2', '3'), 'Неизвестный режим.')
        if mode == '2': archives = []
        if mode == '3': candidates = {}
    ip = input('Локальный IPv4 PS4 (Enter — пробная сборка на ПК): ').strip()
    now = datetime.now().strftime('%Y%m%d-%H%M%S') + '-' + uuid.uuid4().hex[:4]
    with tempfile.TemporaryDirectory() as d:
        tmp = Path(d)
        if not ip:
            out = BASE / 'local' / now
            plan = plan_models(None, candidates)
            if archives:
                folder = convert(tmp, archives, None, 0, set())
                if folder:
                    shutil.copytree(folder, out / 'songs')
                    print('Собран индекс для пустой библиотеки. Не заменяй им текущий.')
            for kind, files in prepared_models(tmp, plan):
                dest = out / 'models' / kind
                dest.mkdir(parents=True, exist_ok=True)
                for path, name in files:
                    shutil.copyfile(path, dest / name)
            print('Пробная сборка на ПК:', out)
            return
        try:
            addr = ipaddress.IPv4Address(ip)
        except ValueError:
            stop('Введи IPv4 консоли без порта, например 192.168.1.22.')
        check(any(addr in ipaddress.ip_network(s) for s in ['10.0.0.0/8','172.16.0.0/12','192.168.0.0/16']),
              'Нужен частный IPv4 из домашней сети.')
        with connect(ip) as f:
            if archives:
                remote, old, mask = read_songs(f)
            plan = plan_models(f, candidates) if candidates else {}
        folder = convert(tmp, archives, old, mask, remote) if archives else None
        models = list(prepared_models(tmp, plan))
        if not folder and not models:
            print('Новых файлов нет. Консоль не изменена.')
            return
        if folder:
            backup_index(folder, old, now)
        if input(f'Добавить показанные файлы на {ip}? Для записи набери YES: ').strip() != 'YES':
            print('Отменено. Консоль не изменена.')
            return
        with connect(ip) as f:
            if folder:
                f.cwd(HOME)
                if 'songs' not in names(f):
                    check(not remote and old is None, 'Папка songs исчезла.')
                    f.mkd('songs')
                f.cwd(SONGS)
                publish(f, folder, remote, old)
            for kind, files in models:
                if publish_model(f, kind, files):
                    print('Готово:', files[0][1])
        print('Готово. Можно выключить FTP.')
        if models:
            print('Модели выбирай в Beat Saber → Mods → Custom Models.')
        if folder:
            print('Карты ищи в Beat Saber → Solo.')

if __name__ == '__main__':
    try:
        main()
    except (Exception, KeyboardInterrupt) as e:
        print('\nОстановлено:', show(str(e)) or 'прервано')
        print('Если передача уже началась, смотри раздел восстановления в README.txt.')
        raise SystemExit(1)
