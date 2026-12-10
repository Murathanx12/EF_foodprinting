const translations = {
  "zh-Hant-HK": {
    "earlier": "早期版本，共十一個組件。",
    "revised": "檢視新版薑餅屋",
    "title": "榫接薑餅屋",
    "back": "返回工作室",
    "lead": "十一塊平面組件拼成一座小屋，四根小插銷固定屋頂。",
    "assembled": "組裝圖",
    "exploded": "分解圖",
    "views": "薑餅屋視圖",
    "dimensions": "牆框 160 × 138 毫米 · 板厚 4.8 毫米 · 榫槽闊 6.0 毫米",
    "kit": "下載薑餅屋套件",
    "card": "儲存組裝圖片",
    "pdf": "組裝指南（PDF）",
    "coupon": "試配件（STL）",
    "foodCoupon": "食品打印機試配檔案（ZIP）",
    "steps": "組裝薑餅屋",
    "t1": "裝上兩塊側牆",
    "s1": "托平地板，讓底面距離臺面 7.2 毫米。從兩側向內推側牆，讓四個地板榫頭插入側牆上的封閉榫槽。",
    "t2": "放下前后山牆",
    "s2": "將前后兩塊尖頂山牆垂直放下，讓四個角的凹口和側牆的凹口相互咬合。",
    "t3": "放下屋頂板",
    "s3": "垂直放下每塊屋頂板，讓榫槽套住兩個山牆定位榫和側牆上的兩個有孔榫片。",
    "t4": "插入四根插銷",
    "s4": "從每側屋簷水平向內插入兩根插銷，穿過屋頂上方的榫片。闊頭留在外側。",
    "fit": "制作全套組件前，請用相同的麵糰和烘焙方法測試試配件。烘焙會影響榫頭與榫槽的松緊。",
    "a1": "地板榫頭插入側牆。",
    "a2": "前后山牆與兩側牆咬合。",
    "a3": "兩塊屋頂套住定位榫和榫片。",
    "a4": "插銷橫穿屋頂上方的榫片。",
    "zoom": "放大",
    "altAssembled": "組裝完成的薑餅屋模型，帶有拱門、側窗和屋頂插銷。",
    "altExploded": "薑餅屋分解圖，顯示地板、兩塊側牆、兩塊山牆、兩塊屋頂和四根插銷。"
  }
};
const english = Object.fromEntries([...document.querySelectorAll("[data-i]")].map(el => [el.dataset.i,el.textContent]));
Object.assign(english,{views:"House view",zoom:"Enlarge",altAssembled:document.getElementById("kit-picture").alt,
  altExploded:"Exploded view of the floor, two sidewalls, two gables, two roof sheets and four headed keys."});
document.querySelectorAll(".steps img").forEach((img,i)=>english["a"+(i+1)]=img.alt);
translations.en=english;
const select=document.getElementById("language"), picture=document.getElementById("kit-picture");
const url=new URL(location.href);
let language=url.searchParams.get("lang");
if (!language) {try {language=localStorage.getItem("ef-studio-language")} catch {}}
language=language==="en"?"en":"zh-Hant-HK";
let view=url.searchParams.get("view")==="exploded"?"exploded":"assembled";
function sync() {
  const words=translations[language];
  select.value=language;
  select.setAttribute("aria-label",language==="en"?"Language":"語言");
  document.documentElement.lang=language;
  document.title=words.title+" | elevatefoods";
  document.querySelectorAll("[data-i]").forEach(el=>el.textContent=words[el.dataset.i]);
  document.querySelectorAll(".return-link").forEach(el=>el.href="../../?design=house&lang="+language);
  document.getElementById("revised").href="../slot-house-v2/?lang="+language;
  document.querySelectorAll("[data-view]").forEach(el=>el.setAttribute("aria-pressed",String(el.dataset.view===view)));
  document.getElementById("views").setAttribute("aria-label",words.views);
  picture.src=view+".webp";picture.alt=view==="assembled"?words.altAssembled:words.altExploded;
  document.querySelectorAll(".steps img").forEach((img,i)=>{
    img.alt=words["a"+(i+1)];
    img.parentElement.setAttribute("aria-label",words.zoom+" · "+words["t"+(i+1)]);
  });
}
function linkState() {
  url.searchParams.set("view",view);url.searchParams.set("lang",language);history.replaceState(null,"",url);
}
document.getElementById("views").addEventListener("click",event=>{
  const button=event.target.closest("[data-view]");if (!button) return;
  view=button.dataset.view;linkState();sync();
});
select.addEventListener("change",()=>{
  language=select.value;try {localStorage.setItem("ef-studio-language",language)} catch {}
  linkState();sync();
});
sync();
