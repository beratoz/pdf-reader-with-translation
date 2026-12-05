import { useMemo } from "react";
import { timeAgo } from "../lib/paths";
import type { FileEntry, Position, RecentItem } from "../lib/types";
import { fileKey } from "../lib/types";
import Cover from "./Cover";
import { IconBook, IconClose, IconFolderPlus, IconGrid, IconSidebar, IconStar, IconTranslate } from "./Icons";
import { progressOf } from "./Sidebar";

interface Props {
  hasFolders: boolean;
  fileCount: number;
  /** Kütüphanedeki dosyalar (kapak görselleri için) */
  files: FileEntry[];
  /** İlk klasör taraması bitti mi (bitmeden kapak üretilmesin) */
  filesReady: boolean;
  recent: RecentItem[];
  favorites: FileEntry[];
  positions: Record<string, Position>;
  sidebarOpen: boolean;
  onShowSidebar: () => void;
  onOpenFolder: () => void;
  onOpenRecent: (r: RecentItem) => void;
  onOpen: (f: FileEntry) => void;
  onOpenSettings: () => void;
  onShowLibrary: () => void;
  onShowFavorites: () => void;
  onRemoveRecent: (r: RecentItem) => void;
}

function Card({
  file,
  name,
  kind,
  progress,
  sub,
  onClick,
  onRemove,
}: {
  file: FileEntry | null;
  name: string;
  kind: "pdf" | "md";
  progress: number | null;
  sub: string;
  onClick: () => void;
  onRemove?: () => void;
}) {
  return (
    <button className="card cover-card" onClick={onClick} title={name}>
      <Cover f={file} kind={kind} size="small" showTag={false} />
      <div className="card-body">
        <div className="card-title">{name.replace(/\.(pdf|md|markdown|mdown)$/i, "")}</div>
        <div className="card-sub">{sub}</div>
        <div className="card-progress">
          <span style={{ width: `${Math.round((progress ?? 0) * 100)}%` }} />
        </div>
      </div>
      {onRemove && (
        <span
          className="card-remove"
          role="button"
          title="Listeden kaldır (dosya silinmez)"
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
        >
          <IconClose size={13} />
        </span>
      )}
    </button>
  );
}

export default function Home(p: Props) {
  const byPath = useMemo(() => new Map(p.files.map((f) => [f.path.toLowerCase(), f])), [p.files]);

  /** Son okunan kaydının dosya bilgisi: kütüphanede varsa oradan; kütüphane dışındaysa
   *  (ör. sürükleyip bırakılan dosya) kayıttaki bilgiden. Tarama bitmeden null. */
  const entryOf = (r: RecentItem): FileEntry | null => {
    const known = byPath.get(r.path.toLowerCase());
    if (known) return known;
    if (!p.filesReady) return null;
    return {
      path: r.path,
      name: r.name,
      kind: r.kind,
      size: Number(r.key.split("|").pop()) || 0,
      modified: 0,
      dir: "",
      root: "",
    };
  };

  return (
    <div className="home">
      {!p.sidebarOpen && (
        <button className="icon-btn home-sidebar-btn" title="Kenar çubuğunu aç" onClick={p.onShowSidebar}>
          <IconSidebar />
        </button>
      )}
      <div className="home-inner">
        {!p.hasFolders ? (
          <div className="welcome">
            <div className="welcome-icon">
              <IconBook size={44} />
            </div>
            <h1>Hoş geldiniz</h1>
            <p>
              PDF ve Markdown dosyalarınızın bulunduğu klasörü açın. Kaldığınız yeri otomatik hatırlar,
              seçtiğiniz metni tek tıkla çevirir.
            </p>
            <button className="btn primary lg" onClick={p.onOpenFolder}>
              <IconFolderPlus size={18} /> Klasör aç
            </button>
            <div className="welcome-tips">
              <div>
                <IconTranslate size={16} /> Çeviri için <button className="link-btn" onClick={p.onOpenSettings}>Ayarlar</button>'dan
                ücretsiz DeepL ve Gemini anahtarlarınızı girin.
              </div>
              <div>
                <IconStar size={16} /> Sık okuduklarınızı yıldızlayarak Favorilere ekleyin.
              </div>
            </div>
          </div>
        ) : (
          <>
            <div className="home-head">
              <h2>Okumaya devam et</h2>
              <div className="grow" />
              <button className="btn" onClick={p.onShowLibrary}>
                <IconGrid size={16} /> Tümünü gör ({p.fileCount})
              </button>
            </div>
            {p.recent.length === 0 ? (
              <div className="empty-note left">
                Soldaki listeden bir dosya seçin. Kütüphanenizde {p.fileCount} dosya var.
              </div>
            ) : (
              <div className="card-grid">
                {p.recent.slice(0, 8).map((r) => {
                  const prog = progressOf(p.positions[r.key], r.kind);
                  const pos = p.positions[r.key];
                  const sub =
                    r.kind === "pdf" && pos?.page
                      ? `Sayfa ${pos.page}${pos.pages ? ` / ${pos.pages}` : ""} · ${timeAgo(r.time)}`
                      : `%${Math.round((prog ?? 0) * 100)} · ${timeAgo(r.time)}`;
                  return (
                    <Card
                      key={r.path}
                      file={entryOf(r)}
                      name={r.name}
                      kind={r.kind}
                      progress={prog}
                      sub={sub}
                      onClick={() => p.onOpenRecent(r)}
                      onRemove={() => p.onRemoveRecent(r)}
                    />
                  );
                })}
              </div>
            )}

            {p.favorites.length > 0 && (
              <>
                <div className="home-head">
                  <h2>
                    <IconStar size={18} filled className="fav-on" /> Favoriler
                  </h2>
                  <div className="grow" />
                  {p.favorites.length > 12 && (
                    <button className="btn" onClick={p.onShowFavorites}>
                      Tüm favoriler ({p.favorites.length})
                    </button>
                  )}
                </div>
                <div className="card-grid">
                  {p.favorites.slice(0, 12).map((f) => {
                    const prog = progressOf(p.positions[fileKey(f)], f.kind);
                    return (
                      <Card
                        key={f.path}
                        file={f}
                        name={f.name}
                        kind={f.kind}
                        progress={prog}
                        sub={f.dir || "Kök klasör"}
                        onClick={() => p.onOpen(f)}
                      />
                    );
                  })}
                </div>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
