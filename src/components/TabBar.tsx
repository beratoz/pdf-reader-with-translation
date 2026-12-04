import { useEffect, useRef, useState } from "react";
import type { Tab } from "../lib/types";
import { IconClose, IconHome, IconMd, IconPdf, IconPin, IconPlus } from "./Icons";

interface Props {
  tabs: Tab[];
  /** null = ana sayfa / kütüphane */
  activeId: string | null;
  onActivate: (id: string | null) => void;
  onClose: (id: string) => void;
  onCloseOthers: (id: string) => void;
  onCloseRight: (id: string) => void;
  onTogglePin: (id: string) => void;
  onReveal: (path: string) => void;
  /** Sekmeyi from konumundan to konumuna taşı */
  onMove: (from: number, to: number) => void;
  onNew: () => void;
}

interface Menu {
  x: number;
  y: number;
  id: string;
}

const title = (name: string) => name.replace(/\.(pdf|md|markdown|mdown)$/i, "");

export default function TabBar(p: Props) {
  const stripRef = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  // Sürükleme sırasında güncel listeyi görmek için
  const tabsRef = useRef(p.tabs);
  tabsRef.current = p.tabs;

  // Etkin sekme görünür alanda kalsın
  useEffect(() => {
    if (!p.activeId) return;
    const el = stripRef.current?.querySelector<HTMLElement>(`[data-tab="${p.activeId}"]`);
    el?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [p.activeId, p.tabs.length]);

  // Menü dışına tıklayınca / Esc ile kapat
  useEffect(() => {
    if (!menu) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent && e.key !== "Escape") return;
      if (e instanceof MouseEvent && (e.target as Element).closest?.(".tab-menu")) return;
      setMenu(null);
    };
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", close);
    window.addEventListener("blur", close);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", close);
      window.removeEventListener("blur", close);
    };
  }, [menu]);

  /** Sekmeyi fareyle sürükleyerek yeniden sırala.
   *  (Windows'ta pencereye dosya bırakma açıkken HTML5 sürükle-bırak çalışmadığı için
   *  işaretçi olaylarıyla yapılıyor.) */
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>, tab: Tab) => {
    if (e.button !== 0 || (e.target as Element).closest(".tab-close")) return;
    p.onActivate(tab.id);
    const el = e.currentTarget;
    const startX = e.clientX;
    let dragging = false;
    el.setPointerCapture(e.pointerId);

    const move = (ev: PointerEvent) => {
      if (!dragging) {
        if (Math.abs(ev.clientX - startX) < 5) return;
        dragging = true;
        setDragId(tab.id);
      }
      const list = tabsRef.current;
      const from = list.findIndex((t) => t.id === tab.id);
      const strip = stripRef.current;
      if (from < 0 || !strip) return;
      // İşaretçinin üzerinde olduğu sekmeyi bul; sabitlenmiş / normal sekmeler kendi grubunda kalır
      const els = [...strip.querySelectorAll<HTMLElement>("[data-tab]")];
      for (let i = 0; i < els.length; i++) {
        if (i === from || !!list[i]?.pinned !== !!tab.pinned) continue;
        const r = els[i].getBoundingClientRect();
        const mid = r.left + r.width / 2;
        if ((i < from && ev.clientX < mid) || (i > from && ev.clientX > mid)) {
          p.onMove(from, i);
          break;
        }
      }
    };
    const up = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      setDragId(null);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  };

  const menuTab = menu ? p.tabs.find((t) => t.id === menu.id) : null;
  const menuIndex = menuTab ? p.tabs.indexOf(menuTab) : -1;

  return (
    <div className="tabbar">
      <button
        className={`tab-home ${p.activeId === null ? "active" : ""}`}
        title="Ana sayfa / kütüphane"
        onClick={() => p.onActivate(null)}
      >
        <IconHome size={16} />
      </button>
      <div
        className="tab-strip"
        ref={stripRef}
        onWheel={(e) => {
          // Dikey tekerlek sekmeleri yatay kaydırsın
          if (e.deltaY && stripRef.current) stripRef.current.scrollLeft += e.deltaY;
        }}
      >
        {p.tabs.map((t) => (
          <div
            key={t.id}
            data-tab={t.id}
            className={`tab ${t.id === p.activeId ? "active" : ""} ${t.pinned ? "pinned" : ""} ${
              dragId === t.id ? "dragging" : ""
            }`}
            title={t.file.path}
            onPointerDown={(e) => onPointerDown(e, t)}
            onMouseDown={(e) => e.button === 1 && e.preventDefault()}
            onAuxClick={(e) => {
              if (e.button === 1) {
                e.preventDefault();
                p.onClose(t.id);
              }
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              setMenu({ x: e.clientX, y: e.clientY, id: t.id });
            }}
          >
            <span className={`tab-icon ${t.file.kind}`}>
              {t.file.kind === "pdf" ? <IconPdf size={15} /> : <IconMd size={15} />}
            </span>
            {!t.pinned && <span className="tab-title">{title(t.file.name)}</span>}
            {!t.pinned && (
              <button
                className="tab-close"
                title="Sekmeyi kapat (Ctrl+W)"
                onClick={(e) => {
                  e.stopPropagation();
                  p.onClose(t.id);
                }}
              >
                <IconClose size={13} />
              </button>
            )}
          </div>
        ))}
      </div>
      <button className="tab-new" title="Yeni sekme (Ctrl+N)" onClick={p.onNew}>
        <IconPlus size={16} />
      </button>

      {menu && menuTab && (
        <div
          className="tab-menu"
          style={{ left: Math.min(menu.x, window.innerWidth - 230), top: Math.min(menu.y, window.innerHeight - 220) }}
        >
          <button onClick={() => (p.onTogglePin(menuTab.id), setMenu(null))}>
            <IconPin size={15} /> {menuTab.pinned ? "Sabitlemeyi kaldır" : "Sekmeyi sabitle"}
          </button>
          <button onClick={() => (p.onReveal(menuTab.file.path), setMenu(null))}>Klasörde göster</button>
          <div className="tab-menu-sep" />
          <button onClick={() => (p.onClose(menuTab.id), setMenu(null))}>Kapat</button>
          <button disabled={p.tabs.length < 2} onClick={() => (p.onCloseOthers(menuTab.id), setMenu(null))}>
            Diğer sekmeleri kapat
          </button>
          <button
            disabled={menuIndex === p.tabs.length - 1}
            onClick={() => (p.onCloseRight(menuTab.id), setMenu(null))}
          >
            Sağdaki sekmeleri kapat
          </button>
        </div>
      )}
    </div>
  );
}
