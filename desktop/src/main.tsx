import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { open } from "@tauri-apps/plugin-dialog";
import {
  ArrowUpFromLine,
  LayoutGrid,
  History,
  CircleHelp,
  Gamepad2,
  Radar,
  LoaderCircle,
  FolderOpen,
  Send,
  Inbox,
  X,
  Check,
  RotateCcw,
  Swords,
  Music2,
  Box,
  UserRound,
  Layers,
  Trash2,
  Search,
  Clock3,
  ArrowUpRight,
  Files,
  Info,
} from "lucide-react";
import { Button } from "./components/ui/button";
import { Progress } from "./components/ui/progress";
import { Input } from "./components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "./components/ui/dialog";
import { Catalog } from "./Catalog";
import { Artwork } from "./Artwork";
import logo from "./logo.svg";
import "@fontsource-variable/manrope";
import "./style.css";

const formats = [
  "zip",
  "saber",
  "whacker",
  "reesaber",
  "json",
  "plat",
  "avatar",
  "vrm",
  "bloq",
  "cyoob",
];
const icons = {
  Карта: Music2,
  Меч: Swords,
  Сцена: Layers,
  Персонаж: UserRound,
  Блоки: Box,
};
type FileInfo = {
  name: string;
  path: string;
  hash: string;
  kind: keyof typeof icons;
  size: number;
};
type Receipt = FileInfo & { ip: string; date: number };
type Meter = {
  phase: string;
  percent: number;
  speed: number;
  eta: number | null;
};
type Item = FileInfo & {
  id: string;
  state: "waiting" | "active" | "done" | "error" | "cancel";
  error?: string;
};
type Result = {
  receipt?: Receipt;
  duplicate?: boolean;
  error?: string;
  cancelled?: boolean;
};
type Modal = "help" | "scan" | "duplicate" | null;
const bytes = (n: number) =>
  n < 1000
    ? n + " Б"
    : n < 1e6
      ? (n / 1e3).toFixed(1) + " КБ"
      : (n / 1e6).toFixed(2) + " МБ";
const date = (n: number) =>
  new Date(n).toLocaleString("ru-RU", {
    dateStyle: "short",
    timeStyle: "short",
  });
const valid = (s: string) =>
  /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(s) &&
  s.split(".").length === 4 &&
  s.split(".").every((p) => /^(0|[1-9]\d?\d?)$/.test(p) && +p < 256);
const duration = (t: number) =>
  t < 1
    ? "< 1 с"
    : t < 60
      ? Math.ceil(t) + " с"
      : Math.floor(t / 60) + " мин " + Math.floor(t % 60) + " с";
const empty: Meter = { phase: "Подготовка", percent: 0, speed: 0, eta: null };
function App() {
  const [ip, setIp] = useState(""),
    [ping, setPing] = useState<number | null>(null),
    [ready, setReady] = useState(false);
  const [history, setHistory] = useState<Receipt[]>([]),
    [queue, setQueue] = useState<Item[]>([]);
  const [browse, setBrowse] = useState(false);
  const [visited, setVisited] = useState(false);
  const [past, setPast] = useState(false),
    [search, setSearch] = useState("");
  const [drag, setDrag] = useState(false),
    [reading, setReading] = useState(0);
  const [modal, setModal] = useState<Modal>(null),
    [found, setFound] = useState<string[] | null>(null);
  const [notice, warn] = useState(""),
    [meter, setMeter] = useState(empty);
  const [running, run] = useState(false),
    [stopping, stop] = useState(false);
  const [duplicate, ask] = useState<Receipt>();
  const answer = useRef<(ok: boolean) => void>(() => {});
  const removed = useRef(new Set<string>());
  const active = queue.find((f) => f.state === "active");
  useEffect(() => {
    if (!active || past) return;
    document.getElementById(active.id)?.scrollIntoView({ block: "nearest" });
  }, [active?.id, past]);
  const pending = queue.filter(
    (f) => f.state === "waiting" || f.state === "active",
  );
  const shown = history.filter((f) =>
    (f.name + " " + f.ip).toLowerCase().includes(search.toLowerCase()),
  );
  const fail = (e: unknown) => warn(String(e));
  async function add(paths: string[], stay = false) {
    if (!paths.length) return;
    setReading((n) => n + 1);
    if (!stay) {
      setPast(false);
      setBrowse(false);
    }
    warn("");
    try {
      const files = await invoke<(FileInfo & { error?: string })[]>("inspect", {
        paths,
      });
      const errors = files.filter((f) => f.error);
      if (errors.length)
        warn(
          errors[0].error +
            (errors.length > 1 ? " (ещё " + (errors.length - 1) + ")" : ""),
        );
      const incoming = files
        .filter((f) => !f.error)
        .map((f) => ({
          ...f,
          id: crypto.randomUUID(),
          state: "waiting" as const,
        }));
      setQueue((old) => {
        const next = [...old];
        for (const item of incoming)
          if (
            !next.some(
              (f) =>
                f.hash === item.hash &&
                f.kind === item.kind &&
                ["waiting", "active"].includes(f.state),
            )
          )
            next.push(item);
        return next;
      });
      return incoming[0];
    } catch (e) {
      fail(e);
    } finally {
      setReading((n) => n - 1);
    }
  }
  useEffect(() => {
    if (!isTauri()) return;
    invoke<{ ip: string; history: Receipt[] }>("settings")
      .then((s) => {
        setIp(s.ip);
        setHistory(s.history);
        setReady(true);
      })
      .catch(fail);
    const listeners = [
      listen<string>("vroid-file", (e) => void add([e.payload])),
      listen("vroid-error", () =>
        warn(
          "Не удалось загрузить VRM. Проверьте формат и повторите загрузку.",
        ),
      ),
      listen<Meter>("meter", (e) => setMeter(e.payload)),
      listen("busy", () =>
        warn("Дождитесь окончания передачи или отмените её."),
      ),
      getCurrentWebview().onDragDropEvent(({ payload: p }) => {
        setDrag(p.type === "enter" || p.type === "over");
        if (p.type === "drop") void add(p.paths);
      }),
    ];
    return () => listeners.forEach((l) => void l.then((fn) => fn()));
  }, []);
  useEffect(() => {
    setPing(null);
    if (!ready || (!valid(ip) && ip)) return;
    let alive = true;
    invoke("save_ip", { ip }).catch(fail);
    if (!ip) return;
    const test = () =>
      invoke<number | null>("ping", { ip })
        .then((n) => {
          if (alive) setPing(n);
        })
        .catch(() => {
          if (alive) setPing(null);
        });
    const t = setTimeout(test, 300),
      interval = setInterval(test, 5000);
    return () => {
      alive = false;
      clearTimeout(t);
      clearInterval(interval);
    };
  }, [ip, ready]);
  const scanVersion = useRef(0);
  async function scan() {
    const scanId = ++scanVersion.current;
    setModal("scan");
    setFound(null);
    try {
      const hits = await invoke<string[]>("scan");
      if (scanId === scanVersion.current) setFound(hits);
    } catch (e) {
      if (scanId !== scanVersion.current) return;
      setModal(null);
      fail(e);
    }
  }
  async function pick() {
    try {
      const paths = await open({
        multiple: true,
        filters: [{ name: "Файлы для BeatPort", extensions: formats }],
      });
      if (paths) await add(paths);
    } catch (e) {
      fail(e);
    }
  }
  function update(id: string, patch: Partial<Item>) {
    setQueue((old) => old.map((f) => (f.id === id ? { ...f, ...patch } : f)));
  }
  function remove(id: string) {
    if (running) removed.current.add(id);
    setQueue((old) => old.filter((f) => f.id !== id));
  }
  function close(ok = false) {
    if (modal === "scan") scanVersion.current++;
    if (modal === "duplicate") answer.current(ok);
    setModal(null);
  }
  async function send() {
    run(true);
    warn("");
    const records = [...history];
    try {
      for (const f of pending) {
        if (removed.current.has(f.id)) continue;
        setMeter(empty);
        stop(false);
        update(f.id, { state: "active" });
        try {
          const attempt = (repeat: boolean) =>
            invoke<Result>("transfer", {
              ip,
              path: f.path,
              hash: f.hash,
              repeat,
            });
          let res = await attempt(false);
          if (res.duplicate) {
            ask(records.find((r) => r.ip === ip && r.hash === f.hash));
            setModal("duplicate");
            const yes = await new Promise<boolean>(
              (resolve) => (answer.current = resolve),
            );
            setModal(null);
            res = yes ? await attempt(true) : { cancelled: true };
          }
          if (res.receipt) {
            const receipt = res.receipt;
            records.unshift(receipt);
            setHistory([...records]);
            update(f.id, { state: "done" });
          } else if (res.cancelled) update(f.id, { state: "cancel" });
          else throw Error(res.error || "Нет подтверждения PS4");
        } catch (e) {
          update(f.id, {
            state: "error",
            error: e instanceof Error ? e.message : String(e),
          });
        }
      }
    } finally {
      removed.current.clear();
      run(false);
      stop(false);
    }
  }
  return (
    <>
      <header>
        <div className="wrap row">
          <div className="brand">
            <img src={logo} alt="" />
            <div>Beat<span>Port</span></div>
          </div>
          <nav>
            {[false, true].map((h, i) => (
              <Button
                key={i}
                variant="ghost"
                aria-pressed={!browse && past === h}
                onClick={() => {
                  setBrowse(false);
                  setPast(h);
                  window.scrollTo(0, 0);
                }}
              >
                {h ? <History /> : <ArrowUpFromLine />}
                {h ? "История" : "Передача"}
                {!h && pending.length > 0 && <span>{pending.length}</span>}
              </Button>
            ))}
            <Button
              variant="ghost"
              aria-pressed={browse}
              onClick={() => {
                setVisited(true);
                setBrowse(true);
                window.scrollTo(0, 0);
              }}
            >
              <LayoutGrid />
              Каталог
            </Button>
          </nav>
          <Button
            variant="ghost"
            size="icon"
            title="Справка"
            onClick={() => setModal("help")}
          >
            <CircleHelp className="size-5" />
          </Button>
        </div>
      </header>
      <main className="wrap">
        {notice && (
          <div className="row alert">
            <Info />
            {notice}
            <Button size="icon-sm" variant="ghost" onClick={() => warn("")}>
              <X />
            </Button>
          </div>
        )}
        {visited && (
          <div hidden={!browse}>
            <Catalog
              ip={ip}
              history={history}
              pending={pending}
              add={async (path) => (await add([path], true))?.hash}
              go={() => {
                setBrowse(false);
                setPast(false);
                window.scrollTo(0, 0);
              }}
            />
          </div>
        )}
        {browse ? null : past ? (
          <>
            <div className="row heading">
              <h2>
                История отправок <small>{history.length}</small>
              </h2>
              <label>
                <Search />
                <Input
                  placeholder="Название или IP"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </label>
            </div>
            {!shown.length && (
              <div className="empty">
                <History />
                <b>
                  {history.length
                    ? "Ничего не найдено"
                    : "Здесь появятся отправленные файлы"}
                </b>
              </div>
            )}
            {shown.map((f) => (
              <div className="card row" key={f.date}>
                <span className="tile">
                  <Check />
                </span>
                <div className="grow">
                  <b title={f.path}>{f.name}</b>
                  <p>
                    {bytes(f.size)} · {f.ip}
                  </p>
                </div>
                <p>{date(f.date)}</p>
                <Button
                  variant="ghost"
                  title="Вернуть в очередь"
                  onClick={() => add([f.path])}
                >
                  <RotateCcw /> В очередь
                </Button>
              </div>
            ))}
          </>
        ) : (
          <>
            <section className="console row">
              <span className="tile">
                <Gamepad2 />
              </span>
              <div>
                <strong>PlayStation 4</strong>
                <p className={ping ? "online" : ""}>
                  <i />
                  {ping
                    ? "В сети · " + ping + " мс"
                    : ip && !valid(ip)
                      ? "Проверьте IPv4"
                      : "Нет связи"}
                </p>
              </div>
              <div className="row address">
                <label htmlFor="ip">IP консоли</label>
                <Input
                  id="ip"
                  disabled={running}
                  value={ip}
                  onChange={(e) => setIp(e.target.value.trim())}
                  placeholder="192.168.1.100"
                  maxLength={15}
                />
                <Button variant="secondary" disabled={running} onClick={scan}>
                  <Radar /> Найти PS4
                </Button>
              </div>
            </section>
            <section className={"drop " + (drag ? "drag" : "")} onClick={pick}>
              <Artwork />
              <div className="relative">
                <h1>
                  {drag ? "Отпустите файлы здесь" : "Перетащите файлы сюда"}
                </h1>
                <p>ZIP-карты, мечи, сцены, персонажи и блоки</p>
                <Button size="lg">
                  {reading ? (
                    <LoaderCircle className="animate-spin" />
                  ) : (
                    <FolderOpen />
                  )}
                  {reading ? "Проверка файлов…" : "Выбрать файлы"}
                </Button>
              </div>
            </section>
            <div className="row heading">
              <h2>
                Очередь <small>{queue.length}</small>
              </h2>
              {!!queue.length && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    queue
                      .filter((f) =>
                        running
                          ? !["active", "waiting"].includes(f.state)
                          : true,
                      )
                      .forEach((f) => remove(f.id))
                  }
                  disabled={running && pending.length === queue.length}
                >
                  <Trash2 />
                  {running ? "Убрать завершённые" : "Очистить"}
                </Button>
              )}
            </div>
            {!queue.length && (
              <div className="empty">
                <Inbox />
                <b>Очередь пуста</b>
                <p>Добавьте файлы для отправки на PS4</p>
              </div>
            )}
            {queue.map((f) => {
              const Icon = icons[f.kind],
                busy = f.state === "active",
                done = f.state === "done",
                failed = f.state === "error";
              return (
                <div key={f.id} id={f.id} className="card row">
                  <span className="tile">
                    <Icon />
                  </span>
                  <div className="grow">
                    <div className="row">
                      <b title={f.path}>{f.name}</b>
                      <p>{bytes(f.size)}</p>
                    </div>
                    <Progress
                      value={done ? 100 : busy ? meter.percent : 0}
                      className={done ? "done" : ""}
                    />
                    <div
                      className={
                        "details row " +
                        (failed ? "error" : done ? "online" : "")
                      }
                    >
                      {busy ? (
                        <>
                          {stopping ? "Отмена…" : meter.phase} ·{" "}
                          {Math.floor(meter.percent)}%
                          <span>{meter.speed.toFixed(2)} МБ/с</span>
                          <Clock3 />
                          {meter.eta === null ? "—" : duration(meter.eta)}
                        </>
                      ) : done ? (
                        <>
                          <Check />
                          Отправлено и проверено
                        </>
                      ) : failed ? (
                        f.error
                      ) : f.state === "cancel" ? (
                        "Отменено"
                      ) : (
                        f.kind + " · В очереди"
                      )}
                    </div>
                  </div>
                  {(failed || f.state === "cancel") && (
                    <Button
                      variant="ghost"
                      title="Вернуть в очередь"
                      size="icon"
                      onClick={() =>
                        update(f.id, { state: "waiting", error: undefined })
                      }
                    >
                      <RotateCcw />
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    title={busy ? "Отменить передачу" : "Убрать из очереди"}
                    size="icon"
                    disabled={
                      busy && (stopping || meter.phase === "Публикация")
                    }
                    onClick={() => {
                      if (!busy) return remove(f.id);
                      stop(true);
                      invoke("cancel").catch(fail);
                    }}
                  >
                    <X />
                  </Button>
                </div>
              );
            })}
          </>
        )}
      </main>
      {!past && !browse && (
        <footer>
          <div className="wrap row">
            <Files />К отправке <strong>{pending.length}</strong>
            <span>·</span>
            <strong>{bytes(pending.reduce((n, f) => n + f.size, 0))}</strong>
            <Button
              size="lg"
              disabled={running || !pending.length || !ping || !!reading}
              onClick={send}
            >
              {running ? <LoaderCircle className="animate-spin" /> : <Send />}
              {running ? "Передача…" : "Отправить на PS4"}
            </Button>
          </div>
        </footer>
      )}
      <Dialog
        open={!!modal}
        onOpenChange={(v) => {
          if (!v) close();
        }}
      >
        <DialogContent>
          <DialogTitle>
            {modal === "help"
              ? "Как отправить файлы"
              : modal === "scan"
                ? "Поиск PS4"
                : "Отправить ещё раз?"}
          </DialogTitle>
          <DialogDescription>
            {modal === "help"
              ? "Для OrBeats 0.24.0 и GoldHEN FTP"
              : modal === "scan"
                ? "Проверяем FTP в локальной сети на порту 2121."
                : duplicate
                  ? "Файл уже отправлялся на эту консоль."
                  : "На PS4 уже есть такая карта или модель с этим именем."}
          </DialogDescription>
          {modal === "help" ? (
            <div className="help">
              <p>
                1. Закройте Beat Saber и OrBeats Manager. Включите FTP в GoldHEN
                и подключите компьютер и PS4 к одной сети.
              </p>
              <p>
                2. Введите IP консоли или нажмите «Найти PS4». Зелёная точка
                означает, что FTP ответил.
              </p>
              <p>
                3. Добавьте ZIP одной карты (до 100 МБ) или распакованные модели
                (до 400 МБ). Нажмите «Отправить на PS4».
              </p>
              <p>Поддерживаются {formats.map((s) => "." + s).join(", ")}.</p>
              <p>
                Прогресс включает обратную проверку. Карты появятся в Solo. Для
                моделей в OrBeats выберите Models → Installed → Convert for the
                PS4.
              </p>
            </div>
          ) : modal === "scan" ? (
            found === null ? (
              <LoaderCircle className="animate-spin" />
            ) : found.length ? (
              found.map((addr) => (
                <Button
                  variant="secondary"
                  key={addr}
                  onClick={() => {
                    setIp(addr);
                    close();
                  }}
                >
                  <Gamepad2 />
                  {addr}
                  <ArrowUpRight />
                </Button>
              ))
            ) : (
              <>
                Консоль не найдена. Проверьте FTP или введите IP вручную.
                <Button onClick={scan}>Повторить поиск</Button>
              </>
            )
          ) : (
            <>
              <strong className="break-all">{active?.name}</strong>
              <p>
                {ip} {duplicate && " · " + date(duplicate.date)}
              </p>
              <p>
                Карта, которая уже есть в индексе, не будет добавлена второй
                раз. Модель с другим содержимым останется без изменений.
              </p>
              <div className="row justify-end">
                <Button variant="secondary" onClick={() => close()}>
                  Пропустить
                </Button>
                <Button onClick={() => close(true)}>Отправить ещё раз</Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
