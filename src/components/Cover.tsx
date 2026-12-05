import { useEffect, useRef, useState } from "react";
import { cachedThumb, getThumb } from "../lib/thumbs";
import type { FileEntry } from "../lib/types";
import { IconMd, IconPdf } from "./Icons";

/** PDF kapak görseli (ilk sayfa). Görsel yalnızca kart ekrana yaklaşınca üretilir,
 *  sonra diskten okunur. Markdown dosyalarında simge gösterilir.
 *  file null ise (dosya henüz taranmadıysa) yer tutucu gösterilir. */
export default function Cover({
  f,
  kind,
  size = "normal",
  showTag = true,
}: {
  f: FileEntry | null;
  kind: "pdf" | "md";
  size?: "normal" | "small";
  showTag?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [src, setSrc] = useState<string | null>(() => (f ? cachedThumb(f.path) ?? null : null));
  const [failed, setFailed] = useState(false);
  // Aynı dosyanın boyutu / tarihi değişirse yeni kapak üretilsin
  const ident = f ? `${f.path}|${f.size}|${f.modified}` : "";

  useEffect(() => {
    setFailed(false);
    if (!f || f.kind !== "pdf") {
      setSrc(null);
      return;
    }
    const cached = cachedThumb(f.path);
    if (cached) {
      setSrc(cached);
      return;
    }
    setSrc(null);
    const el = ref.current;
    if (!el) return;
    let alive = true;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        getThumb(f).then((url) => {
          if (!alive) return;
          if (url) setSrc(url);
          else setFailed(true);
        });
      },
      { rootMargin: "300px" },
    );
    io.observe(el);
    return () => {
      alive = false;
      io.disconnect();
    };
  }, [ident]);

  const iconSize = size === "small" ? 22 : 34;
  return (
    <div ref={ref} className={`cover ${kind} ${size === "small" ? "cover-sm" : ""}`}>
      {src ? (
        <img src={src} alt="" draggable={false} />
      ) : (
        <div className="cover-placeholder">
          {kind === "pdf" ? <IconPdf size={iconSize} /> : <IconMd size={iconSize} />}
          {kind === "pdf" && f && !failed && size !== "small" && <span className="spinner small" />}
        </div>
      )}
      {showTag && <span className={`kind-tag ${kind}`}>{kind === "pdf" ? "PDF" : "MD"}</span>}
    </div>
  );
}
