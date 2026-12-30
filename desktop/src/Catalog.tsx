import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import {
  Music2,
  Swords,
  Box,
  Layers,
  UserRound,
  Sparkles,
  Orbit,
  Search,
  RefreshCw,
  ArrowRight,
  Download,
  Check,
  FolderOpen,
  LoaderCircle,
  ChevronLeft,
  ChevronRight,
  Plus,
} from "lucide-react";
import { Button } from "./components/ui/button";
import { Input } from "./components/ui/input";
import "./catalog.css";

const categories = [
  ["maps", "Карты", Music2],
  ["saber_saber", "Мечи", Swords],
  ["note_bloq", "Блоки", Box],
  ["platform_plat", "Сцены", Layers],
  ["avatar_avatar", "Аватары", UserRound],
  ["ree", "ReeSabers", Sparkles],
  ["vrm", "VRoid Hub", Orbit],
] as const;
type Category = (typeof categories)[number][0];
type Asset = {
  id: string;
  type: string;
  title: string;
  author: string;
  image: string;
  url: string;
  size: number;
  tags?: string[];
  license?: string;
  mapper?: string;
  bpm: number;
  duration: number;
};
type Feed = { items: Asset[]; pages: number };
type Saved = Record<string, { path: string; hash: string; asset: Asset }>;
type Props = {
  ip: string;
  history: { ip: string; hash: string }[];
  pending: { hash: string }[];
  go: () => void;
  add: (path: string) => Promise<string | undefined>;
};
const storage = "catalog-downloads";
function readSaved(): Saved {
  try {
    return JSON.parse(localStorage.getItem(storage) || "{}") || {};
  } catch {
    return {};
  }
}
const count = 20;
function Skeletons() {
  return (
    <div className="shelf" aria-label="Загрузка каталога">
      {Array.from({ length: 8 }, (_, i) => (
        <div className="placeholder" key={i}>
          <div />
          <i />
          <i />
        </div>
      ))}
    </div>
  );
}
export function Catalog({ ip, history, pending, go, add }: Props) {
  const [category, choose] = useState<Category>("maps");
  const [query, search] = useState(""),
    [page, turn] = useState(1),
    [sort, order] = useState("Latest"),
    [ranked, rank] = useState(""),
    [status, filter] = useState("");
  const [feed, show] = useState<Feed>(),
    [failure, fail] = useState(false),
    [version, retry] = useState(0);
  const [saved, save] = useState(readSaved),
    [busy, setBusy] = useState<string[]>([]),
    [errors, setErrors] = useState<Record<string, string>>({});
  useEffect(() => {
    try {
      localStorage.setItem(storage, JSON.stringify(saved));
    } catch {
      setErrors((previous) => ({
        ...previous,
        storage: "Не удалось сохранить отметки каталога на ПК.",
      }));
    }
  }, [saved]);
  const cache = useRef<Feed | undefined>(undefined);
  const maps = category === "maps",
    vrm = category === "vrm",
    mods = !maps && !vrm && category !== "ree";
  const source = mods ? "mods" : category;
  const Icon = categories.find((c) => c[0] === category)![2];
  const library = status === "installed" || status === "saved";
  const local = mods || library;
  const remotePage = local ? 1 : page,
    remoteQuery = local ? "" : query.trim(),
    remoteSort = maps ? sort : "Latest";
  useEffect(() => {
    let alive = true;
    fail(false);
    show(undefined);
    if (vrm || library) return;
    if (mods && cache.current) {
      show(cache.current);
      return;
    }
    const timer = setTimeout(
      () =>
        invoke<Feed>("catalog", {
          source,
          page: remotePage,
          query: remoteQuery,
          sort: remoteSort,
          ranked,
        })
          .then((data) => {
            if (!alive) return;
            if (mods) cache.current = data;
            show(data);
          })
          .catch(() => {
            if (alive) fail(true);
          }),
      remoteQuery ? 350 : 0,
    );
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [source, remotePage, remoteQuery, remoteSort, ranked, version, library]);
  const refresh = () => {
    cache.current = undefined;
    retry((n) => n + 1);
  };
  const installed = new Set(
    history.filter((x) => x.ip === ip).map((x) => x.hash),
  );
  const waiting = new Set(pending.map((x) => x.hash));
  const state = (a: Asset) => {
    const file = saved[a.id];
    return file && installed.has(file.hash)
      ? "installed"
      : file
        ? "saved"
        : "new";
  };
  const results = library
    ? {
        items: Object.values(saved)
          .map((f) => f.asset)
          .filter(Boolean)
          .reverse(),
        pages: 1,
      }
    : feed;
  const found = (results?.items || []).filter(
    (a) =>
      a.type === category &&
      (!status || status === state(a)) &&
      (!local ||
        [a.title, a.author, a.mapper, ...(a.tags || [])]
          .join(" ")
          .toLowerCase()
          .includes(query.trim().toLowerCase())),
  );
  if (mods && sort === "Name")
    found.sort((a, b) => a.title.localeCompare(b.title));
  if (mods && sort === "Size") found.sort((a, b) => a.size - b.size);
  const pages = Math.max(
    1,
    local ? Math.ceil(found.length / count) : feed?.pages || 1,
  );
  const current = Math.min(page, pages);
  const items = local
    ? found.slice((current - 1) * count, current * count)
    : found;
  async function take(a: Asset) {
    setBusy((b) => [...b, a.id]);
    setErrors((e) => ({ ...e, [a.id]: "" }));
    try {
      let path = saved[a.id]?.path;
      if (!path) {
        const url = maps
          ? await open({
              title: "Выберите свой ZIP этой карты",
              filters: [{ name: "Карта Beat Saber", extensions: ["zip"] }],
            })
          : a.url;
        if (!url) {
          if (maps) return;
          throw Error("Нет ссылки на файл");
        }
        path = await invoke<string>("acquire", {
          id: a.id,
          title: a.title || a.id,
          url,
          size: a.size || 0,
        });
      }
      const hash = await add(path);
      if (!hash) {
        save((old) => {
          const next = { ...old };
          delete next[a.id];

          return next;
        });
        throw Error("Файл недоступен. Повторите загрузку.");
      }
      save((old) => {
        const next = { ...old, [a.id]: { path, hash, asset: a } };

        return next;
      });
    } catch (e) {
      setErrors((old) => ({ ...old, [a.id]: String(e) }));
    } finally {
      setBusy((b) => b.filter((id) => id !== a.id));
    }
  }
  function move(n: number) {
    turn(n);
    window.scrollTo(0, 0);
  }
  const pager = (
    <div className="row pages">
      <Button
        variant="secondary"
        size="icon-sm"
        title="Назад"
        disabled={current <= 1}
        onClick={() => move(current - 1)}
      >
        <ChevronLeft />
      </Button>
      {current} / {pages}
      <Button
        variant="secondary"
        size="icon-sm"
        title="Далее"
        disabled={current >= pages}
        onClick={() => move(current + 1)}
      >
        <ChevronRight />
      </Button>
    </div>
  );
  const [opening, setOpening] = useState(false);
  const launch = () => {
    setOpening(true);
    fail(false);
    invoke("vroid")
      .catch(() => fail(true))
      .finally(() => setOpening(false));
  };
  return (
    <section className="catalog">
      {errors.storage && <div className="alert">{errors.storage}</div>}
      <div className="row catalogTitle">
        <h2>
          Каталог{" "}
          <small>
            {maps
              ? "BeatSaver"
              : mods
                ? "BeatMods"
                : vrm
                  ? "VRoid Hub"
                  : "BeatLeader"}
          </small>
        </h2>
        <Button variant="secondary" size="sm" onClick={go}>
          К передаче · {pending.length}
          <ArrowRight />
        </Button>
      </div>
      <div className="categories">
        {categories.map(([id, label, Symbol]) => (
          <button
            key={id}
            aria-pressed={category === id}
            onClick={() => {
              if (id === category) return;
              choose(id);
              search("");
              turn(1);
              order("Latest");
              rank("");
              filter("");
              fail(false);
            }}
          >
            <Symbol />
            {label}
          </button>
        ))}
      </div>
      {vrm ? (
        <div className="hub">
          <Orbit size={42} />
          <h2>VRoid Hub</h2>
          <p>
            Войдите в открывшемся окне и выберите доступную для скачивания
            модель. После принятия условий автора файл VRM попадёт в characters
            и в очередь.
          </p>
          <Button disabled={opening} onClick={launch}>
            {failure ? "Повторить загрузку" : "Открыть VRoid Hub"}
            <ArrowRight />
          </Button>
          {(failure || opening) && <Skeletons />}
        </div>
      ) : (
        <>
          <div className="row tools">
            <label>
              <Search />
              <Input
                placeholder={
                  maps ? "Песня, исполнитель или маппер" : "Поиск по каталогу"
                }
                value={query}
                onChange={(e) => {
                  search(e.target.value);
                  turn(1);
                }}
              />
            </label>
            {!library && (maps || mods) && (
              <select
                aria-label="Сортировка"
                value={sort}
                onChange={(e) => {
                  order(e.target.value);
                  turn(1);
                }}
              >
                <option value="Latest">Сначала новые</option>
                {maps ? (
                  <>
                    <option value="Rating">По рейтингу</option>
                    <option value="Relevance">По релевантности</option>
                  </>
                ) : (
                  <>
                    <option value="Name">По названию</option>
                    <option value="Size">По размеру</option>
                  </>
                )}
              </select>
            )}
            {maps && !library && (
              <select
                aria-label="Рейтинг"
                value={ranked}
                onChange={(e) => {
                  rank(e.target.value);
                  turn(1);
                }}
              >
                <option value="">Все карты</option>
                <option value="true">Рейтинговые</option>
              </select>
            )}
            <select
              aria-label="Статус"
              value={status}
              onChange={(e) => {
                filter(e.target.value);
                turn(1);
              }}
            >
              <option value="">Все статусы</option>
              <option value="new">Новые</option>
              <option value="saved">На ПК</option>
              <option value="installed">Установлены</option>
            </select>
            <Button
              variant="secondary"
              size="icon"
              title="Обновить"
              onClick={refresh}
            >
              <RefreshCw />
            </Button>
          </div>
          <div className="row summary">
            <span>
              {maps ? "Выберите свой ZIP для карточки карты. " : ""}
              {!local && status ? "Статус на этой странице. " : ""}
              {ip ? "PS4 · " + ip : "Для отметок укажите IP в «Передаче»"}
            </span>
            {results && pager}
          </div>
          {failure && (
            <div className="row alert">
              Не удалось подключиться к каталогу.
              <Button variant="secondary" onClick={refresh}>
                <RefreshCw />
                Повторить загрузку
              </Button>
            </div>
          )}
          {!results ? (
            <Skeletons />
          ) : !items.length ? (
            <div className="hub">
              <Search />
              Ничего не найдено. Измените запрос или фильтры.
            </div>
          ) : (
            <>
              <div className="shelf">
                {items.map((a) => {
                  const done = state(a) === "installed",
                    queued = waiting.has(saved[a.id]?.hash),
                    loading = busy.includes(a.id);
                  return (
                    <article className={done ? "owned" : ""} key={a.id}>
                      <div className="cover">
                        <Icon size={34} />
                        {a.image && (
                          <img
                            loading="lazy"
                            src={a.image}
                            alt=""
                            onError={(e) => (e.currentTarget.hidden = true)}
                          />
                        )}
                        {done ? (
                          <b>
                            <Check />
                            Установлено
                          </b>
                        ) : saved[a.id] ? (
                          <b>На ПК</b>
                        ) : null}
                        <span>
                          {maps
                            ? Math.floor(a.duration / 60) +
                              ":" +
                              String(a.duration % 60).padStart(2, "0")
                            : a.size < 100000
                              ? Math.ceil(a.size / 1000) + " КБ"
                              : (a.size / 1e6).toFixed(2) + " МБ"}
                        </span>
                      </div>
                      <div className="assetInfo">
                        <h3 title={a.title}>{a.title || a.id}</h3>
                        <p title={a.author}>{a.author || "—"}</p>
                        <p title={maps ? a.mapper : a.license}>
                          {maps
                            ? Math.round(a.bpm) + " BPM · " + a.mapper
                            : a.license || (mods ? "BeatMods" : "ReeSabers")}
                        </p>
                        {!!a.tags?.length && (
                          <p className="tags" title={a.tags.join(" · ")}>
                            {a.tags.join(" · ")}
                          </p>
                        )}
                        {errors[a.id] && <div role="alert">{errors[a.id]}</div>}
                        <Button
                          size="sm"
                          variant={saved[a.id] ? "secondary" : "default"}
                          disabled={queued || loading}
                          onClick={() => take(a)}
                        >
                          {loading ? (
                            <LoaderCircle className="animate-spin" />
                          ) : queued ? (
                            <Check />
                          ) : saved[a.id] ? (
                            <Plus />
                          ) : maps ? (
                            <FolderOpen />
                          ) : (
                            <Download />
                          )}
                          {loading
                            ? "Загрузка…"
                            : queued
                              ? "В очереди"
                              : saved[a.id]
                                ? "В очередь"
                                : maps
                                  ? "Выбрать ZIP"
                                  : "Скачать в очередь"}
                        </Button>
                      </div>
                    </article>
                  );
                })}
              </div>
              {pages > 1 && pager}
            </>
          )}
        </>
      )}
    </section>
  );
}
