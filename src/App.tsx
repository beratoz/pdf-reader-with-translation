import { getCurrentWebview } from "@tauri-apps/api/webview";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { open } from "@tauri-apps/plugin-dialog";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Home from "./components/Home";
import Library from "./components/Library";
import Reader from "./components/Reader";
import SettingsModal from "./components/SettingsModal";
import Sidebar from "./components/Sidebar";
import TabBar from "./components/TabBar";
import { api } from "./lib/api";
import { baseName } from "./lib/paths";
import {
  clearAllHistory,
  deleteHistory,
  DEFAULT_SETTINGS,
  initStores,
  loadLibrary,
  loadSession,
  loadSettings,
  saveAll,
  saveFavorites,
  saveFolders,
  savePositions,
  saveRecent,
  saveSession,
  saveSettings,
} from "./lib/store";
import {
  fileKey,
  type ClearOptions,
  type FileEntry,
  type LibraryFilter,
  type Position,
  type RecentItem,
  type SessionTab,
  type Settings,
  type Tab,
} from "./lib/types";

interface Toast {
  id: number;
  msg: string;
  kind: "info" | "error";
}

/** Sekmeler arası anında geçiş için bellekte açık tutulan en fazla okuyucu sayısı.
 *  Daha eski sekmeler kapatılmaz; yeniden seçilince kaldığı yerden açılır. */
const KEEP_ALIVE = 6;
/** Ctrl+Shift+T ile yeniden açılabilecek kapatılmış sekme sayısı */
const CLOSED_LIMIT = 20;

const DOC_RE = /\.(pdf|md|markdown|mdown)$/i;

function entryFromPath(path: string, size = 0): FileEntry {
  const name = baseName(path);
  return {
    path,
    name,
    kind: /\.pdf$/i.test(name) ? "pdf" : "md",
    size,
    modified: 0,
    dir: "",
    root: "",
  };
}

const normPath = (p: string) => p.replace(/[\\/]+$/, "").replace(/\//g, "\\").toLowerCase();
const samePath = (a: string, b: string) => normPath(a) === normPath(b);
/** child, parent klasörünün içinde mi (kendisi değil) */
const isInside = (child: string, parent: string) => normPath(child).startsWith(normPath(parent) + "\\");

const toSessionTab = (t: Tab): SessionTab => ({
  path: t.file.path,
  name: t.file.name,
  kind: t.file.kind,
  size: t.file.size,
  ...(t.pinned ? { pinned: true } : {}),
});

/** Sabitlenmiş sekmeler hep solda kalsın (kendi aralarındaki sıra korunur) */
const pinnedFirst = (list: Tab[]) => [...list.filter((t) => t.pinned), ...list.filter((t) => !t.pinned)];

let openCounter = 0;
const newTab = (file: FileEntry, pinned?: boolean): Tab => ({
  id: crypto.randomUUID(),
  file,
  opened: ++openCounter,
  ...(pinned ? { pinned: true } : {}),
});

export default function App() {
  const [ready, setReady] = useState(false);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [folders, setFolders] = useState<string[]>([]);
  const [files, setFiles] = useState<FileEntry[]>([]);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [recent, setRecent] = useState<RecentItem[]>([]);
  const [positions, setPositions] = useState<Record<string, Position>>({});
  const positionsRef = useRef<Record<string, Position>>({});
  const [view, setView] = useState<"home" | "library">("home");
  /** Tüm kitaplar ekranındaki süzgeç (Tümü / PDF / MD / Favori) */
  const [libraryKind, setLibraryKind] = useState<LibraryFilter>("all");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [scanning, setScanning] = useState(false);
  /** İlk klasör taraması bitti mi (ana sayfadaki kapaklar bunu bekler) */
  const [filesReady, setFilesReady] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);

  // ------------------------------------------------------------ Sekmeler
  const [tabs, setTabs] = useState<Tab[]>([]);
  /** null = ana sayfa / kütüphane */
  const [activeId, setActiveId] = useState<string | null>(null);
  /** En son kullanılan sekmeler (en yeni başta) */
  const [mru, setMru] = useState<string[]>([]);
  const tabsRef = useRef(tabs);
  tabsRef.current = tabs;
  const activeRef = useRef(activeId);
  activeRef.current = activeId;
  const mruRef = useRef(mru);
  mruRef.current = mru;
  /** Kapatılan sekmeler ve eski konumları (en son kapatılan başta) */
  const closedRef = useRef<(SessionTab & { index: number })[]>([]);
  const sessionLoaded = useRef(false);

  /** Pencereye dosya sürükleniyorsa: bırakılabilecek belge sayısı (null = sürükleme yok) */
  const [dropping, setDropping] = useState<{ docs: number; total: number } | null>(null);

  const toast = useCallback((msg: string, kind: "info" | "error" = "info") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, msg, kind }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === "error" ? 5000 : 2200);
  }, []);

  // ------------------------------------------------------------ Başlangıç

  const scan = useCallback(
    async (list: string[]): Promise<FileEntry[]> => {
      const results = await Promise.allSettled(list.map((f) => api.scanFolder(f)));
      const out: FileEntry[] = [];
      results.forEach((r, i) => {
        if (r.status === "fulfilled") out.push(...r.value);
        else toast(`Klasör okunamadı: ${list[i]}`, "error");
      });
      return out;
    },
    [toast],
  );

  const rescanAll = useCallback(
    async (list: string[]) => {
      setScanning(true);
      try {
        setFiles(await scan(list));
      } finally {
        setScanning(false);
        setFilesReady(true);
      }
    },
    [scan],
  );

  useEffect(() => {
    (async () => {
      try {
        await initStores();
        const [s, lib, session] = await Promise.all([loadSettings(), loadLibrary(), loadSession()]);
        setSettings(s);
        setFolders(lib.folders);
        setFavorites(lib.favorites);
        setRecent(lib.recent);
        setPositions(lib.positions);
        positionsRef.current = lib.positions;

        // Önceki oturumdaki sekmeleri geri aç (silinmiş / taşınmış dosyaları atla)
        const exists = await Promise.all(session.tabs.map((t) => api.pathExists(t.path).catch(() => false)));
        const restored = session.tabs
          .filter((_, i) => exists[i])
          .map((t) => newTab(entryFromPath(t.path, t.size), t.pinned));
        const missing = session.tabs.length - restored.length;
        const ordered = pinnedFirst(restored);
        if (ordered.length) setTabs(ordered);
        if (missing > 0) toast(`${missing} sekme açılamadı: dosya bulunamadı`, "error");

        // Açılış ekranı: sekmeler her durumda geri gelir; öne ne çıkacağını ayar belirler
        if (s.startScreen === "last") {
          const act = session.active ? ordered.find((t) => samePath(t.file.path, session.active!)) : undefined;
          if (act) {
            setActiveId(act.id);
            setMru([act.id]);
          }
          // Kitap açık değildiyse en son bakılan ekran (ana sayfa / tüm kitaplar / favoriler)
          if (session.view === "library") {
            setView("library");
            setLibraryKind(session.libraryKind ?? "all");
          }
        } else if (s.startScreen === "library" || s.startScreen === "favorites") {
          setView("library");
          setLibraryKind(s.startScreen === "favorites" ? "fav" : "all");
        }
        sessionLoaded.current = true;

        setReady(true);
        if (lib.folders.length) rescanAll(lib.folders);
        else setFilesReady(true);
      } catch (e) {
        toast(`Veriler yüklenemedi: ${e}`, "error");
        sessionLoaded.current = true;
        setFilesReady(true);
        setReady(true);
      }
    })();

    // Kapatırken bekleyen kayıtları diske yaz
    const unlisten = getCurrentWindow().onCloseRequested(async () => {
      await saveAll();
    });
    return () => {
      unlisten.then((f) => f());
    };
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme;
  }, [settings.theme]);

  // Açık sekmeleri kaydet (uygulama yeniden açılınca geri gelsin)
  useEffect(() => {
    if (!sessionLoaded.current) return;
    const active = tabs.find((t) => t.id === activeId);
    saveSession({ tabs: tabs.map(toSessionTab), active: active?.file.path ?? null, view, libraryKind });
  }, [tabs, activeId, view, libraryKind]);

  // ------------------------------------------------------------ Ayarlar

  const updateSettings = useCallback((patch: Partial<Settings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      return next;
    });
  }, []);

  // ------------------------------------------------------------ Klasörler

  const addFolder = useCallback(
    async (picked: string) => {
      if (folders.some((f) => samePath(f, picked))) {
        toast("Bu klasör zaten listede");
        return;
      }
      // Alt klasör zaten taranıyorsa ekleme; üst klasör eklenirse içindeki eski kayıtları kaldır
      // (aynı dosyalar iki kez listelenmesin)
      const parent = folders.find((f) => isInside(picked, f));
      if (parent) {
        toast(`Bu klasör zaten "${baseName(parent)}" içinde taranıyor`);
        return;
      }
      const children = folders.filter((f) => isInside(f, picked));
      const next = [...folders.filter((f) => !children.includes(f)), picked];
      setFolders(next);
      saveFolders(next);
      setScanning(true);
      try {
        const found = await scan([picked]);
        setFiles((prev) => [...prev.filter((f) => f.root !== picked && !children.includes(f.root)), ...found]);
        toast(`${baseName(picked)}: ${found.length} dosya bulundu`);
      } finally {
        setScanning(false);
      }
    },
    [folders, scan, toast],
  );

  const openFolder = useCallback(async () => {
    const picked = await open({ directory: true, multiple: false, title: "PDF / Markdown klasörünü seçin" });
    if (typeof picked === "string") addFolder(picked);
  }, [addFolder]);

  const removeFolder = (path: string) => {
    const next = folders.filter((f) => f !== path);
    setFolders(next);
    saveFolders(next);
    setFiles((prev) => prev.filter((f) => f.root !== path));
  };

  // ------------------------------------------------------------ Sekme işlemleri

  const activate = useCallback((id: string | null) => {
    setActiveId(id);
    if (id) setMru((prev) => [id, ...prev.filter((x) => x !== id)]);
  }, []);

  const addRecent = (f: FileEntry) =>
    setRecent((prev) => {
      const item: RecentItem = { path: f.path, name: f.name, kind: f.kind, key: fileKey(f), time: Date.now() };
      const next = [item, ...prev.filter((r) => r.path !== f.path)].slice(0, 40);
      saveRecent(next);
      return next;
    });

  /** Dosyayı açar: zaten bir sekmede açıksa o sekmeye geçer, değilse yeni sekme açar.
   *  restore: kapatılmış sekmeyi eski yerine / sabitlenmiş hâliyle geri koymak için. */
  const openFile = useCallback(
    (f: FileEntry, restore?: { index: number; pinned?: boolean }) => {
      const existing = tabsRef.current.find((t) => samePath(t.file.path, f.path));
      if (existing) {
        activate(existing.id);
      } else {
        const tab = newTab(f, restore?.pinned);
        const insert = (list: Tab[]) => {
          if (!restore) return [...list, tab];
          const next = [...list];
          next.splice(Math.min(restore.index, next.length), 0, tab);
          return pinnedFirst(next);
        };
        tabsRef.current = insert(tabsRef.current); // aynı anda birden çok dosya açılırsa tekrar etmesin
        setTabs(insert);
        activate(tab.id);
      }
      addRecent(f);
    },
    [activate],
  );

  /** Sekmeleri kapatır; etkin sekme kapandıysa en son kullanılan sekmeye geçer. */
  const closeTabs = useCallback(
    (ids: string[], fallback?: string) => {
      const list = tabsRef.current;
      const closing = list.filter((t) => ids.includes(t.id));
      if (!closing.length) return;
      const closedNow = closing.map((t) => ({ ...toSessionTab(t), index: list.indexOf(t) })).reverse();
      closedRef.current = [...closedNow, ...closedRef.current].slice(0, CLOSED_LIMIT);
      const next = list.filter((t) => !ids.includes(t.id));
      tabsRef.current = next;
      setTabs(next);
      setMru((prev) => prev.filter((x) => !ids.includes(x)));
      const act = activeRef.current;
      if (act && ids.includes(act)) {
        const idx = list.findIndex((t) => t.id === act);
        const candidate =
          (fallback && next.some((t) => t.id === fallback) ? fallback : undefined) ??
          mruRef.current.find((x) => !ids.includes(x) && next.some((t) => t.id === x)) ??
          next[Math.min(idx, next.length - 1)]?.id ??
          null;
        activate(candidate);
      }
    },
    [activate],
  );

  const closeTab = useCallback((id: string) => closeTabs([id]), [closeTabs]);

  const reopenClosed = useCallback(async () => {
    while (closedRef.current.length) {
      const [t, ...rest] = closedRef.current;
      closedRef.current = rest;
      if (await api.pathExists(t.path)) {
        openFile(entryFromPath(t.path, t.size), { index: t.index, pinned: t.pinned });
        return;
      }
    }
    toast("Yeniden açılacak kapatılmış sekme yok");
  }, [openFile, toast]);

  const moveTab = useCallback((from: number, to: number) => {
    setTabs((prev) => {
      if (from === to || !prev[from] || !prev[to]) return prev;
      const next = [...prev];
      const [t] = next.splice(from, 1);
      next.splice(to, 0, t);
      return next;
    });
  }, []);

  const togglePin = useCallback((id: string) => {
    setTabs((prev) => pinnedFirst(prev.map((t) => (t.id === id ? { ...t, pinned: !t.pinned } : t))));
  }, []);

  const reveal = useCallback(
    (path: string) => {
      revealItemInDir(path).catch(() => toast("Klasör açılamadı", "error"));
    },
    [toast],
  );

  // ------------------------------------------------------------ Favoriler / son okunanlar / konum

  const favSet = useMemo(() => new Set(favorites), [favorites]);

  const toggleFavorite = useCallback((path: string) => {
    setFavorites((prev) => {
      const next = prev.includes(path) ? prev.filter((p) => p !== path) : [path, ...prev];
      saveFavorites(next);
      return next;
    });
  }, []);

  const openRecent = useCallback(
    async (r: RecentItem) => {
      const known = files.find((f) => f.path === r.path);
      if (known) return openFile(known);
      if (await api.pathExists(r.path)) {
        const size = Number(r.key.split("|").pop()) || 0;
        return openFile(entryFromPath(r.path, size));
      }
      toast(`Dosya bulunamadı: ${r.name}`, "error");
      setRecent((prev) => {
        const next = prev.filter((x) => x.path !== r.path);
        saveRecent(next);
        return next;
      });
    },
    [files, openFile, toast],
  );

  const openPath = useCallback(
    async (path: string) => {
      const known = files.find((f) => samePath(f.path, path));
      if (known) return openFile(known);
      if (await api.pathExists(path)) return openFile(entryFromPath(path));
      toast(`Dosya bulunamadı: ${baseName(path)}`, "error");
    },
    [files, openFile, toast],
  );

  /** Seçilen kitapların okuma kayıtlarını siler (PDF dosyalarına dokunmaz) */
  const clearReading = useCallback(
    (items: { path: string; key: string }[], opts: ClearOptions) => {
      const paths = new Set(items.map((i) => i.path));
      const keys = new Set(items.map((i) => i.key));
      if (opts.recent) {
        setRecent((prev) => {
          const next = prev.filter((r) => !paths.has(r.path));
          saveRecent(next);
          return next;
        });
      }
      if (opts.progress) {
        const next = { ...positionsRef.current };
        keys.forEach((k) => delete next[k]);
        positionsRef.current = next;
        setPositions(next);
        savePositions(next);
      }
      if (opts.translations) keys.forEach((k) => deleteHistory(k));
      toast("Seçilen kayıtlar silindi");
    },
    [toast],
  );

  const clearAll = useCallback(
    (opts: ClearOptions) => {
      if (opts.recent) {
        setRecent([]);
        saveRecent([]);
      }
      if (opts.progress) {
        positionsRef.current = {};
        setPositions({});
        savePositions({});
      }
      if (opts.translations) clearAllHistory();
      toast("Okuma kayıtları temizlendi");
    },
    [toast],
  );

  const getPosition = useCallback((key: string) => positionsRef.current[key], []);
  const onPosition = useCallback((key: string, pos: Position) => {
    const prev = positionsRef.current[key];
    const next = { ...positionsRef.current, [key]: { ...prev, ...pos } };
    positionsRef.current = next;
    setPositions(next);
    savePositions(next);
  }, []);

  // ------------------------------------------------------------ Sürükle-bırak ile açma

  /** Bırakılan PDF / Markdown dosyalarını sekmelerde açar, klasörleri kütüphaneye ekler. */
  const handleDrop = async (paths: string[]) => {
    const docs = paths.filter((p) => DOC_RE.test(p));
    const others = paths.filter((p) => !DOC_RE.test(p));
    for (const p of docs) await openPath(p);
    let added = 0;
    for (const p of others) {
      if (await api.pathIsDir(p).catch(() => false)) {
        await addFolder(p);
        added++;
      }
    }
    if (!docs.length && !added) toast("Yalnızca PDF, Markdown dosyaları veya klasörler bırakılabilir", "error");
  };
  const dropRef = useRef(handleDrop);
  dropRef.current = handleDrop;

  useEffect(() => {
    const unlisten = getCurrentWebview().onDragDropEvent((e) => {
      const ev = e.payload;
      if (ev.type === "enter") {
        setDropping({ docs: ev.paths.filter((p) => DOC_RE.test(p)).length, total: ev.paths.length });
      } else if (ev.type === "over") {
        setDropping((d) => d ?? { docs: 0, total: 0 });
      } else if (ev.type === "leave") {
        setDropping(null);
      } else if (ev.type === "drop") {
        setDropping(null);
        dropRef.current(ev.paths);
      }
    });
    return () => {
      unlisten.then((f) => f());
    };
  }, []);

  // ------------------------------------------------------------ Genel kısayollar

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const k = e.key.toLowerCase();
      const list = tabsRef.current;
      const idx = list.findIndex((t) => t.id === activeRef.current);
      if (k === "o") {
        e.preventDefault();
        openFolder();
      } else if (k === "b") {
        e.preventDefault();
        updateSettings({ sidebarOpen: !settings.sidebarOpen });
      } else if (k === ",") {
        e.preventDefault();
        setSettingsOpen(true);
      } else if (k === "w") {
        e.preventDefault();
        if (activeRef.current) closeTab(activeRef.current);
      } else if (k === "t" && e.shiftKey) {
        e.preventDefault();
        reopenClosed();
      } else if (k === "n") {
        e.preventDefault();
        activate(null);
      } else if (k === "tab") {
        e.preventDefault();
        if (!list.length) return;
        const step = e.shiftKey ? -1 : 1;
        const next = idx < 0 ? (step > 0 ? 0 : list.length - 1) : (idx + step + list.length) % list.length;
        activate(list[next].id);
      } else if (/^[1-9]$/.test(k) && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        const n = Number(k);
        const target = n === 9 ? list[list.length - 1] : list[n - 1];
        if (target) activate(target.id);
      } else if (k === "r" || k === "p") {
        e.preventDefault(); // tarayıcının yenile / yazdır davranışını engelle
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openFolder, updateSettings, settings.sidebarOpen, closeTab, reopenClosed, activate]);

  if (!ready) return <div className="boot">Yükleniyor…</div>;

  const favFiles = files.filter((f) => favSet.has(f.path));
  const activeTab = tabs.find((t) => t.id === activeId) ?? null;
  const current = activeTab?.file ?? null;

  // Bellekte açık tutulacak okuyucular: etkin sekme + en son kullanılanlar.
  // DOM'da açılış sırasıyla durur; sekme sürüklenince okuyucu yerinden oynamaz (kaydırma konumu korunur).
  const alive = new Set(mru.slice(0, KEEP_ALIVE));
  if (activeId) alive.add(activeId);
  const panes = tabs.filter((t) => alive.has(t.id)).sort((a, b) => a.opened - b.opened);

  return (
    <div className="app">
      {settings.sidebarOpen && (
        <Sidebar
          folders={folders}
          files={files}
          favorites={favSet}
          recent={recent}
          positions={positions}
          current={current}
          scanning={scanning}
          onOpenFolder={openFolder}
          onRemoveFolder={removeFolder}
          onRefresh={() => rescanAll(folders)}
          onOpen={openFile}
          onOpenRecent={openRecent}
          onToggleFavorite={toggleFavorite}
          onOpenSettings={() => setSettingsOpen(true)}
          onCollapse={() => updateSettings({ sidebarOpen: false })}
          onShowLibrary={() => {
            activate(null);
            setLibraryKind("all");
            setView("library");
          }}
          libraryActive={!current && view === "library"}
          onClearReading={clearReading}
          onClearAll={clearAll}
        />
      )}
      <main className="main">
        {tabs.length > 0 && (
          <TabBar
            tabs={tabs}
            activeId={activeId}
            onActivate={activate}
            onClose={closeTab}
            onCloseOthers={(id) => closeTabs(tabs.filter((t) => t.id !== id).map((t) => t.id), id)}
            onCloseRight={(id) =>
              closeTabs(
                tabs.slice(tabs.findIndex((t) => t.id === id) + 1).map((t) => t.id),
                id,
              )
            }
            onTogglePin={togglePin}
            onReveal={reveal}
            onMove={moveTab}
            onNew={() => activate(null)}
          />
        )}
        <div className="panes">
          {panes.map((t) => (
            <div key={t.id} className={`pane ${t.id === activeId ? "active" : ""}`} aria-hidden={t.id !== activeId}>
              <Reader
                file={t.file}
                active={t.id === activeId}
                settings={settings}
                updateSettings={updateSettings}
                isFavorite={favSet.has(t.file.path)}
                onToggleFavorite={() => toggleFavorite(t.file.path)}
                onBack={() => activate(null)}
                getPosition={getPosition}
                onPosition={onPosition}
                onOpenPath={openPath}
                onOpenSettings={() => setSettingsOpen(true)}
                toast={toast}
              />
            </div>
          ))}
          {!current && (
            <div className="pane active">
              {view === "library" ? (
                <Library
                  folders={folders}
                  files={files}
                  favorites={favSet}
                  recent={recent}
                  positions={positions}
                  settings={settings}
                  updateSettings={updateSettings}
                  kind={libraryKind}
                  onKindChange={setLibraryKind}
                  onOpen={openFile}
                  onToggleFavorite={toggleFavorite}
                  onBack={() => setView("home")}
                />
              ) : (
                <Home
                  hasFolders={folders.length > 0}
                  fileCount={files.length}
                  files={files}
                  filesReady={filesReady}
                  recent={recent}
                  favorites={favFiles}
                  positions={positions}
                  sidebarOpen={settings.sidebarOpen}
                  onShowSidebar={() => updateSettings({ sidebarOpen: true })}
                  onOpenFolder={openFolder}
                  onOpenRecent={openRecent}
                  onOpen={openFile}
                  onOpenSettings={() => setSettingsOpen(true)}
                  onShowLibrary={() => {
                    setLibraryKind("all");
                    setView("library");
                  }}
                  onShowFavorites={() => {
                    setLibraryKind("fav");
                    setView("library");
                  }}
                  onRemoveRecent={(r) => clearReading([r], { recent: true, progress: false, translations: false })}
                />
              )}
            </div>
          )}
        </div>
      </main>

      {dropping && (
        <div className="drop-overlay">
          <div className="drop-card">
            <div className="drop-icon">⬇</div>
            <div className="drop-title">
              {dropping.docs > 0
                ? `${dropping.docs} belgeyi açmak için bırakın`
                : "PDF / Markdown dosyası veya klasör bırakın"}
            </div>
            <div className="drop-sub">Dosyalar yeni sekmede açılır, klasörler kütüphaneye eklenir.</div>
          </div>
        </div>
      )}

      {settingsOpen && (
        <SettingsModal
          settings={settings}
          update={updateSettings}
          onClose={() => setSettingsOpen(false)}
          onClearAll={clearAll}
          toast={toast}
        />
      )}

      <div className="toasts">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.kind}`}>
            {t.msg}
          </div>
        ))}
      </div>
    </div>
  );
}
