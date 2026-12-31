import { useLocale } from "./locale";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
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
type Feed = { items: Asset[]; pages: number; partial?: boolean };
type DisplayedFeed = Feed & { query: string; page: number };
type Saved = Record<string, { path: string; hash: string; asset: Asset }>;
type Props = {
  ip: string;
  history: { ip: string; hash: string }[];
  pending: { hash: string }[];
  go: () => void;
  add: (path: string) => Promise<string | undefined>;
};
const storage = "catalog-downloads";
const searchDelay = 350;

function mapSearch(query: string) {
  const phrase = query.replace(/\s+/g, " ");
  if (!phrase || /[":]|(^| )-\S/.test(phrase)) return { q: query, words: [] };
  return {
    q: phrase.includes(" ") ? `"${phrase}"` : phrase,
    words: phrase.toLowerCase().split(" "),
  };
}

function readSaved(): Saved {
  try {
    return JSON.parse(localStorage.getItem(storage) || "{}") || {};
  } catch {
    return {};
  }
}
const count = 20;
function Skeletons() {
  const { t } = useLocale();
  return (
    <div className="shelf" aria-label={t.loadingCatalog}>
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
  const { t, message } = useLocale();
  const [category, choose] = useState<Category>("maps");
  const [query, search] = useState(""),
    [page, turn] = useState(1),
    [sort, order] = useState("Latest"),
    [ranked, rank] = useState(""),
    [status, filter] = useState("");
  const [feed, show] = useState<DisplayedFeed>(),
    [fetching, setFetching] = useState(false),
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
  const [settledQuery, setSettledQuery] = useState("");
  const maps = category === "maps",
    vrm = category === "vrm",
    mods = !maps && !vrm && category !== "ree";
  const source = mods ? "mods" : category;
  const Icon = categories.find((c) => c[0] === category)![2];
  const library = status === "installed" || status === "saved";
  const local = mods || library;
  const remoteQuery = local ? "" : query.trim(),
    collectMaps = maps && !!remoteQuery,
    paginateHere = local || (maps && !!feed?.query),
    remotePage = local || collectMaps || remoteQuery !== feed?.query ? 1 : page,
    remoteSort = maps ? sort : "Latest";
  useEffect(() => {
    if (local || vrm) {
      setSettledQuery("");
      return;
    }
    const timer = setTimeout(() => setSettledQuery(remoteQuery), searchDelay);
    return () => clearTimeout(timer);
  }, [remoteQuery, local, vrm]);
  const searching = !local && remoteQuery !== settledQuery;
  const hasVisibleMaps = useEffectEvent((matches: Map<string, Asset>) => {
    if (status !== "new") return matches.size > 0;
    return [...matches.keys()].some((id) => !saved[id]);
  });
  useEffect(() => {
    show(undefined);
  }, [source, library]);
  useEffect(() => {
    let alive = true;
    fail(false);
    if (vrm || library || searching) return;
    if (mods && cache.current) {
      show({ ...cache.current, query: "", page: 1 });
      return;
    }
    const timer = setTimeout(async () => {
      const { q, words } = mapSearch(collectMaps ? remoteQuery : "");
      const matches = new Map<string, Asset>();
      let firstResult = true;
      setFetching(true);
      try {
        for (let batch = remotePage; alive; batch++) {
          const data = await invoke<Feed>("catalog", {
            source,
            page: batch,
            query: collectMaps ? q : remoteQuery,
            sort: remoteSort,
            ranked,
          });
          if (!alive) return;
          if (mods) cache.current = data;
          if (!collectMaps) {
            if (!mods) turn(remotePage);
            show({ ...data, query: remoteQuery, page: remotePage });
            return;
          }
          for (const item of data.items) {
            const fields = [item.title, item.author, item.mapper].map((field) =>
              field?.toLowerCase(),
            );
            if (
              words.every((word) =>
                fields.some((field) => field?.includes(word)),
              )
            )
              matches.set(item.id, item);
          }
          const partial = batch < data.pages;
          if (partial && firstResult && !hasVisibleMaps(matches)) continue;
          if (firstResult) {
            turn(1);
            firstResult = false;
          }
          show({
            items: [...matches.values()],
            pages: data.pages,
            partial,
            query: remoteQuery,
            page: 1,
          });
          if (!partial) return;
        }
      } catch {
        if (alive) fail(true);
      } finally {
        if (alive) setFetching(false);
      }
    }, 0);
    return () => {
      alive = false;
      setFetching(false);
      clearTimeout(timer);
    };
  }, [
    source,
    searching,
    remotePage,
    remoteQuery,
    collectMaps,
    remoteSort,
    ranked,
    version,
    library,
  ]);
  const refresh = () => {
    cache.current = undefined;
    setSettledQuery(remoteQuery);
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
  const results: Feed | undefined = library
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
    paginateHere ? Math.ceil(found.length / count) : feed?.pages || 1,
  );
  const current = Math.min(paginateHere ? page : (feed?.page ?? 1), pages);
  const items = paginateHere
    ? found.slice((current - 1) * count, current * count)
    : found;
  async function take(a: Asset) {
    setBusy((b) => [...b, a.id]);
    setErrors((e) => ({ ...e, [a.id]: "" }));
    try {
      let path = saved[a.id]?.path;
      if (!path) {
        if (!a.url) throw Error("Нет ссылки на файл");
        path = await invoke<string>("acquire", {
          id: a.id,
          title: a.title || a.id,
          url: a.url,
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
        title={t.back}
        disabled={current <= 1}
        onClick={() => move(current - 1)}
      >
        <ChevronLeft />
      </Button>
      {current} / {results?.partial ? "…" : pages}
      <Button
        variant="secondary"
        size="icon-sm"
        title={t.next}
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
      {errors.storage && <div className="alert">{message(errors.storage)}</div>}
      <div className="row catalogTitle">
        <h2>
          {t.catalog}{" "}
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
          {t.go} {pending.length}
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
              setSettledQuery("");
              turn(1);
              order("Latest");
              rank("");
              filter("");
              fail(false);
            }}
          >
            <Symbol />
            {message(label)}
          </button>
        ))}
      </div>
      {vrm ? (
        <div className="hub">
          <Orbit size={42} />
          <h2>VRoid Hub</h2>
          <p>{t.vroid}</p>
          <Button disabled={opening} onClick={launch}>
            {failure ? t.retry : t.openHub}
            <ArrowRight />
          </Button>
          {(failure || opening) && <Skeletons />}
        </div>
      ) : (
        <>
          <div className="row tools">
            <label>
              {fetching ? (
                <LoaderCircle className="animate-spin" />
              ) : (
                <Search />
              )}
              <Input
                aria-busy={fetching}
                placeholder={maps ? t.searchMap : t.searchCatalog}
                value={query}
                onChange={(e) => {
                  search(e.target.value);
                  if (local) turn(1);
                }}
              />
            </label>
            {!library && (maps || mods) && (
              <select
                aria-label={t.sort}
                value={sort}
                onChange={(e) => {
                  order(e.target.value);
                  turn(1);
                }}
              >
                <option value="Latest">{t.latest}</option>
                {maps ? (
                  <>
                    <option value="Rating">{t.rating}</option>
                    <option value="Relevance">{t.relevance}</option>
                  </>
                ) : (
                  <>
                    <option value="Name">{t.name}</option>
                    <option value="Size">{t.size}</option>
                  </>
                )}
              </select>
            )}
            {maps && !library && (
              <select
                aria-label={t.rank}
                value={ranked}
                onChange={(e) => {
                  rank(e.target.value);
                  turn(1);
                }}
              >
                <option value="">{t.allMaps}</option>
                <option value="true">{t.ranked}</option>
              </select>
            )}
            <select
              aria-label={t.status}
              value={status}
              onChange={(e) => {
                filter(e.target.value);
                turn(1);
              }}
            >
              <option value="">{t.all}</option>
              <option value="new">{t.new}</option>
              <option value="saved">{t.saved}</option>
              <option value="installed">{t.installed}</option>
            </select>
            <Button
              variant="secondary"
              size="icon"
              className="active:translate-y-[2px] active:duration-0"
              title={t.refresh}
              onClick={refresh}
            >
              <RefreshCw />
            </Button>
          </div>
          <div className="row summary">
            <span>
              {!paginateHere && status ? t.pageStatus : ""}
              {ip ? "PS4 · " + ip : t.ipHint}
            </span>
            {results && (!paginateHere || items.length > 0) && pager}
          </div>
          {failure && (
            <div className="row alert">
              {t.failure}
              <Button variant="secondary" onClick={refresh}>
                <RefreshCw />
                {t.retry}
              </Button>
            </div>
          )}
          {failure && !items.length ? null : !results ||
            (results.partial && !items.length) ? (
            <Skeletons />
          ) : !items.length ? (
            <div className="hub">
              <Search />
              {t.noMatches}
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
                            {t.installedBadge}
                          </b>
                        ) : saved[a.id] ? (
                          <b>{t.saved}</b>
                        ) : null}
                        <span>
                          {maps
                            ? Math.floor(a.duration / 60) +
                              ":" +
                              String(a.duration % 60).padStart(2, "0")
                            : a.size < 100000
                              ? Math.ceil(a.size / 1000) + t.kb
                              : (a.size / 1e6).toFixed(2) + t.mb}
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
                        {errors[a.id] && (
                          <div role="alert">{message(errors[a.id])}</div>
                        )}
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
                          ) : (
                            <Download />
                          )}
                          {loading
                            ? t.loading
                            : queued
                              ? t.queued
                              : saved[a.id]
                                ? t.add
                                : t.download}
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
