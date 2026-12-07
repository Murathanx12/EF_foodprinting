const translations = {
  yue: {
    earlier:"較早版本，包含十一個組件。",revised:"睇新版薑餅屋",
    title:"榫接薑餅屋", back:"返工作室", lead:"十一塊平面組件砌成一間屋，四支小插銷固定屋頂。", assembled:"組裝圖", exploded:"分解圖", views:"薑餅屋視圖",
    dimensions:"牆框 160 × 138 毫米 · 餅片厚 4.8 毫米 · 榫槽闊 6.0 毫米",
    kit:"下載薑餅屋套件", card:"儲存組裝圖片", pdf:"組裝指南（PDF）", coupon:"試配件（STL）", foodCoupon:"食物打印機試配檔（ZIP）", steps:"組裝薑餅屋",
    t1:"裝兩塊側牆",s1:"托平地板，底面離枱 7.2 毫米。由兩邊向內推側牆，等四個地板榫頭插入側牆嘅封閉榫槽。",
    t2:"放低前後山牆",s2:"將前後兩塊尖頂山牆垂直放落去，四隻角嘅凹口要同側牆嘅凹口互相扣合。",
    t3:"放低兩塊屋頂",s3:"將每塊屋頂垂直放落去，對準兩個山牆定位榫同側牆上兩個帶孔榫片。",
    t4:"插入四支插銷",s4:"由每邊屋簷水平向內插入兩支插銷，穿過屋頂上方嘅榫片。闊頭留喺外面。",
    fit:"做全套之前，先用你嘅麵糰同烘焙方法試印試配件。烘焙可以改變榫頭同榫槽嘅鬆緊。",
    a1:"地板榫頭插入兩塊側牆。",a2:"前後兩塊山牆同兩邊側牆扣合。",a3:"兩塊屋頂套住定位榫同榫片。",a4:"插銷橫穿屋頂上方嘅榫片。",zoom:"放大",altAssembled:"組裝好嘅薑餅屋模型，可以見到拱門、側窗同屋頂插銷。",altExploded:"薑餅屋分解圖，列出地板、兩塊側牆、兩塊山牆、兩塊屋頂同四支插銷。"
  },
  zh: {
    earlier:"早期版本，共十一个组件。",revised:"查看新版姜饼屋",
    title:"榫接姜饼屋", back:"返回工作室", lead:"十一块平面组件拼成一座小屋，四根小插销固定屋顶。", assembled:"组装图", exploded:"分解图", views:"姜饼屋视图",
    dimensions:"墙框 160 × 138 毫米 · 板厚 4.8 毫米 · 榫槽宽 6.0 毫米",
    kit:"下载姜饼屋套件",card:"保存组装图片",pdf:"组装指南（PDF）",coupon:"试配件（STL）",foodCoupon:"食品打印机试配文件（ZIP）",steps:"组装姜饼屋",
    t1:"装上两块侧墙",s1:"托平地板，让底面距离台面 7.2 毫米。从两侧向内推侧墙，让四个地板榫头插入侧墙上的封闭榫槽。",
    t2:"放下前后山墙",s2:"将前后两块尖顶山墙垂直放下，让四个角的凹口和侧墙的凹口相互咬合。",
    t3:"放下屋顶板",s3:"垂直放下每块屋顶板，让榫槽套住两个山墙定位榫和侧墙上的两个带孔榫片。",
    t4:"插入四根插销",s4:"从每侧屋檐水平向内插入两根插销，穿过屋顶上方的榫片。宽头留在外侧。",
    fit:"制作全套组件前，请用相同的面团和烘焙方法测试试配件。烘焙会影响榫头与榫槽的松紧。",
    a1:"地板榫头插入侧墙。",a2:"前后山墙与两侧墙咬合。",a3:"两块屋顶套住定位榫和榫片。",a4:"插销横穿屋顶上方的榫片。",zoom:"放大",altAssembled:"组装完成的姜饼屋模型，带有拱门、侧窗和屋顶插销。",altExploded:"姜饼屋分解图，显示地板、两块侧墙、两块山墙、两块屋顶和四根插销。"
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
if (!Object.hasOwn(translations,language)) {try {language=localStorage.getItem("ef-studio-language")} catch {}}
if (!Object.hasOwn(translations,language)) language="en";
let view=url.searchParams.get("view")==="exploded"?"exploded":"assembled";
function sync() {
  const words=translations[language];
  select.value=language;
  select.setAttribute("aria-label",language==="en"?"Language":language==="yue"?"語言":"语言");
  document.documentElement.lang={en:"en",yue:"yue-Hant-HK",zh:"zh-Hans"}[language];
  document.title=words.title+" | Elevate Foods";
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
