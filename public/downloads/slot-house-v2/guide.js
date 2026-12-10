const words = {
  "compact": [
    "Download small house · one tray · T1 G-code",
    "下載小屋 · 一盤 · T1 G-code"
  ],
  "title": [
    "Revised gingerbread house",
    "新版榫接薑餅屋"
  ],
  "back": [
    "Back to studio",
    "返回工作室"
  ],
  "slice": [
    "Slice house parts",
    "為房屋組件切片"
  ],
  "kit": [
    "Download revised kit",
    "下載新版套件"
  ],
  "viewPlates": [
    "Full-size house · three trays",
    "原尺寸薑餅屋 · 三盤"
  ],
  "plates": [
    "Print plates",
    "打印盤"
  ],
  "plate1": [
    "Plate 1 · Base and both sidewalls",
    "第 1 盤 · 底板和兩塊側牆"
  ],
  "plate2": [
    "Plate 2 · Front and rear gables",
    "第 2 盤 · 前后山牆"
  ],
  "plate3": [
    "Plate 3 · Both roof sheets",
    "第 3 盤 · 兩塊屋頂板"
  ],
  "plate1zip": [
    "Plate 1 ZIP",
    "第 1 盤 ZIP"
  ],
  "plate2zip": [
    "Plate 2 ZIP",
    "第 2 盤 ZIP"
  ],
  "plate3zip": [
    "Plate 3 ZIP",
    "第 3 盤 ZIP"
  ],
  "card": [
    "Save assembly picture",
    "儲存組裝圖片"
  ],
  "pdf": [
    "Assembly guide (PDF)",
    "組裝指南（PDF）"
  ],
  "earlier": [
    "Earlier eleven-piece kit",
    "早期十一件套件"
  ],
  "assembled": [
    "Assembled",
    "組裝圖"
  ],
  "exploded": [
    "Exploded view",
    "分解圖"
  ],
  "steps": [
    "Assemble the house",
    "組裝薑餅屋"
  ],
  "views": [
    "House view",
    "薑餅屋視圖"
  ],
  "enlarge": [
    "Enlarge",
    "放大"
  ],
  "lead": [
    "Seven panels make this house. The sidewalls slot into a square base, and the roof sheets sit over tabs on the walls and gables.",
    "這座小屋由七塊板組成。側牆插入正方形底板，屋頂板套在側牆和山牆的榫頭上。"
  ],
  "dimensions": [
    "Full-size model shown · 160 × 160 mm base · Base and walls 5.0 mm thick · Gables and roofs 4.8 mm thick",
    "圖中為原尺寸模型 · 底板 160 × 160 毫米 · 底板和側牆厚 5.0 毫米 · 山牆和屋頂厚 4.8 毫米"
  ],
  "fit": [
    "Check the fit of the cooled pieces before assembly. Baking can change the width of a tab or slot.",
    "待餅干冷卻后，先檢查榫頭和榫槽是否合適。烘焙可能會改變榫頭或榫槽的闊度。"
  ],
  "altAssembled": [
    "Revised seven-piece house on its square base, with an arched doorway, four rectangular side-window openings and roof tabs.",
    "新版七件薑餅屋，包括正方形底板、拱門、四格側窗和屋頂榫頭。"
  ],
  "altExploded": [
    "Seven pieces spread apart to show two roof sheets, front and rear gables, two sidewalls and the slotted square base.",
    "七件組件分開展示，包括兩塊屋頂、前后山牆、兩塊側牆和帶榫槽的正方形底板。"
  ],
  "title1": [
    "Set down the base",
    "放好底板"
  ],
  "text1": [
    "Lay the square base flat. The four slots take the tabs on the bottom edges of the sidewalls.",
    "將正方形底板放平。四個榫槽對應兩塊側牆底邊的榫頭。"
  ],
  "alt1": [
    "The square base shows four narrow sidewall slots.",
    "方形底板上有四個窄榫槽。"
  ],
  "title2": [
    "Insert the sidewalls",
    "插入側牆"
  ],
  "text2": [
    "Hold the windowed sidewalls upright. Lower each one into its pair of base slots.",
    "將兩塊帶窗的側牆立起，分別垂直插入各自對應的一對底板榫槽。"
  ],
  "alt2": [
    "Both windowed walls stand in the slots along opposite edges of the base.",
    "兩塊帶窗側牆插在底板兩側的榫槽中。"
  ],
  "title3": [
    "Lower the gables",
    "放下前后山牆"
  ],
  "text3": [
    "Face the arched doorway forward and the divided round window back. Lower each gable until its corner notches meet the sidewall notches.",
    "拱門朝前，帶窗格的圓窗朝后。逐塊垂直放下山牆，讓四角凹口和側牆凹口咬合。"
  ],
  "alt3": [
    "The front and rear gables join the two sidewalls at all four corners.",
    "前后山牆和兩塊側牆在四個角咬合。"
  ],
  "title4": [
    "Seat the roof sheets",
    "裝上兩塊屋頂"
  ],
  "text4": [
    "Match each roof sheet’s slots with the tabs on its sidewall and both gables. Lower the sheet vertically into place, then fit the opposite side.",
    "將屋頂板的榫槽對準側牆和兩塊山牆上的榫頭，垂直放下，然后安裝另一側。"
  ],
  "alt4": [
    "The two sloping roof sheets rest over the wall and gable tabs.",
    "兩塊斜屋頂套住側牆和山牆上的榫頭。"
  ]
};
const dom=id=>document.getElementById(id);
const query=new URL(location.href);
const langs=["en","zh-Hant-HK"];
let lang=query.searchParams.get("lang");
if (!lang) {try {lang=localStorage.getItem("ef-studio-language")} catch {}}
lang=lang==="en"?"en":"zh-Hant-HK";
let view=query.searchParams.get("view")==="exploded"?"exploded":"assembled";
function apply() {
  const i=langs.indexOf(lang), label=k=>words[k][i];
  document.documentElement.lang=lang;
  document.title=label("title")+" | elevatefoods";
  dom("language").value=lang;dom("language").setAttribute("aria-label",["Language","語言"][i]);
  document.querySelectorAll("[data-i]").forEach(el=>el.textContent=label(el.dataset.i));
  document.querySelectorAll("[data-view]").forEach(el=>el.setAttribute("aria-pressed",String(el.dataset.view===view)));
  document.querySelectorAll(".return-link").forEach(el=>el.href="../../?design=house&lang="+lang);
  dom("earlier").href="../slot-house/?lang="+lang;
  dom("kit-picture").src=view+".webp";dom("kit-picture").alt=label(view==="assembled"?"altAssembled":"altExploded");
  dom("views").setAttribute("aria-label",label("views"));
  document.querySelectorAll(".steps img").forEach((el,k)=>{
    el.alt=label("alt"+(k+1));el.parentElement.setAttribute("aria-label",label("enlarge")+" · "+label("title"+(k+1)));
  });
}
function state(){
  query.searchParams.set("view",view);query.searchParams.set("lang",lang);
  history.replaceState(null,"",query);apply();
}
dom("views").addEventListener("click",e=>{const b=e.target.closest("[data-view]");if(b){view=b.dataset.view;state();}});
dom("language").addEventListener("change",()=>{lang=dom("language").value;try{localStorage.setItem("ef-studio-language",lang)}catch{}state();});
apply();
