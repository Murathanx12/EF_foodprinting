import {language, localize, setLanguage, t, updateLanguageURL} from "./language.js";

const rules = [
  [/^Move piece (\d+) within reach of nozzle T(\d+)\.$/, "請移動第 $1 個組件，使其位於 T$2 噴嘴的可達範圍內。"],
  [/^Piece (\d+) extends beyond the bed\.$/, "第 $1 個組件超出打印盤範圍。"],
  [/^Pieces (\d+) and (\d+) overlap or touch\.$/, "第 $1 和第 $2 個組件重疊或互相接觸。"],
  [/^Rotate or resize piece (\d+) to fit on the bed\.$/, "請旋轉第 $1 個組件或調整其大小，使其能放入打印盤。"],
  [/^Enter a print height between (\d+) and (\d+) mm\.$/, "請輸入 $1 至 $2 毫米的打印高度。"],
  [/^(?:A plate holds up to|A plate can contain up to) (\d+) pieces\.$/, "每個打印盤最多可放置 $1 個組件。"],
  [/^T(\d+) is assigned material\. Choose a different empty travel nozzle\.$/, "T$1 已分配物料，請選擇另一個空噴嘴作空走之用。"],
  [/^Move or rotate the piece so empty T(\d+) stays over the tray during transfers\.$/, "請移動或旋轉組件，使空噴嘴 T$1 在轉移時保持在打印盤範圍內。"],
  [/^Choose (\d+)–(\d+) CAD base passes\.$/, "請選擇 $1 至 $2 層 CAD 餅底。"],
  [/^Opened (.+)$/, "已開啟 $1"]
];

export function benchMessage(source, error = false) {
  if (!source || language() === "en") return source;
  const translated = t(source);
  if (translated !== source) return translated;
  for (const [pattern, replacement] of rules) {
    if (pattern.test(source)) return source.replace(pattern, replacement);
  }
  return error ? "未能完成操作，請檢查檔案、尺寸和噴嘴設定。" : source;
}

export function setupPageLanguage(refresh, title, defaultLanguage) {
  const control = document.querySelector("#bench-language");
  setLanguage(new URLSearchParams(location.search).get("lang") || defaultLanguage);
  const apply = () => {
    control.value = language();
    localize();
    document.title = t(title) + " · elevatefoods";
    for (const link of document.querySelectorAll('a[href]')) {
      const url = new URL(link.href);
      if (url.origin !== location.origin || !["/", "/help/", "/operator.html", "/downloads/showcase-houses/", "/downloads/slot-house/", "/downloads/slot-house-v2/", "/bench.html"].includes(url.pathname)) continue;
      url.searchParams.set("lang",language());
      link.href = url.pathname + url.search + url.hash;
    }
  };
  apply();
  control.onchange = () => {
    setLanguage(control.value);
    updateLanguageURL();
    apply();
    refresh();
  };
}
