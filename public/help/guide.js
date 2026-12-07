const copy = {
  en: {title:"Video guides",back:"Back to studio",language:"Language",website:"Studio tour",studio:"Make a cookie",chapters:"Chapters",transcript:"Read the steps",download:"Download video",subtitles:"Silent video with English subtitles",websiteDescription:"Follow a visitor’s cookie from their phone to the kitchen print bench, and explore the gingerbread house.",studioDescription:"Pick a cookie, draw a little icing, and send your design to the kitchen."},
  yue: {title:"教學短片",back:"返工作室",language:"語言",website:"工作室導覽",studio:"一齊整曲奇",chapters:"章節",transcript:"睇步驟",download:"下載短片",subtitles:"無聲短片，配廣東話字幕",websiteDescription:"睇吓訪客點樣喺手機設計曲奇，再交畀廚房打印，仲可以探索薑餅屋。",studioDescription:"揀一塊曲奇，畫上糖霜，再將設計交畀廚房。"},
  zh: {title:"教学视频",back:"返回工作室",language:"语言",website:"工作室导览",studio:"一起做饼干",chapters:"章节",transcript:"查看步骤",download:"下载视频",subtitles:"无声视频，配普通话字幕",websiteDescription:"跟随访客从手机设计饼干，到厨房打印工作台接收作品，还可以探索姜饼屋。",studioDescription:"选一块饼干，画上糖霜，再把设计发给厨房。"}
};
const localeTags = {en:"en",yue:"yue-Hant",zh:"zh-Hans"};
const find = id => document.getElementById(id);
const movie = find("movie");
const library = await fetch("chapters.json").then(response => response.json());
const url = new URL(location.href);
let language = url.searchParams.get("lang");
if (!Object.hasOwn(copy,language)) {
  try {language = localStorage.getItem("ef-studio-language")} catch {}
}
if (!Object.hasOwn(copy,language)) language = "en";
let current = url.searchParams.get("video") === "studio" ? "studio" : "website";

function timeLabel(seconds) {
  return Math.floor(seconds / 60) + ":" + String(Math.floor(seconds % 60)).padStart(2,"0");
}
function mediaName() {
  return language === "en" ? current : current + "." + language;
}
let pending = null;
function updateText() {
  const words = copy[language];
  document.documentElement.lang = localeTags[language];
  document.title = words.title + " | Gingerbread Studio";
  document.querySelectorAll("[data-copy]").forEach(el => el.textContent = words[el.dataset.copy]);
  find("language").value = language;
  find("language").setAttribute("aria-label",words.language);
  find("guides").setAttribute("aria-label",words.title);
  find("video-title").textContent = words[current];
  find("description").textContent = words[current + "Description"];
  movie.setAttribute("aria-label",words[current]);
  document.querySelectorAll("[data-guide]").forEach(button => button.setAttribute("aria-pressed",String(button.dataset.guide === current)));
  document.querySelectorAll(".bar a").forEach(link => link.href = "../?lang=" + language);
  find("download").href = mediaName() + ".mp4";
  const chapters = find("chapters"), transcript = find("transcript");
  chapters.replaceChildren();
  transcript.replaceChildren();
  for (const chapter of library[current]) {
    const row = document.createElement("li"), jump = document.createElement("button"), time = document.createElement("span");
    time.textContent = timeLabel(chapter.start);
    jump.append(time,document.createTextNode(chapter.title[language]));
    jump.type = "button";
    jump.addEventListener("click",() => {
      if (pending) {
        pending.time = chapter.start;
        pending.play = true;
        return;
      }
      movie.currentTime = chapter.start;
      movie.play().catch(() => {});
    });
    row.append(jump);
    chapters.append(row);
    const line = document.createElement("li");
    line.textContent = chapter.text[language];
    transcript.append(line);
  }
}
function loadVideo(time = 0, play = false) {
  const file = mediaName();
  pending = {time, play, url:new URL(file + ".mp4",location.href).href};
  movie.pause();
  movie.poster = file + ".jpg";
  movie.querySelector("source").src = file + ".mp4";
  movie.load();
  updateText();
}
function syncUrl() {
  const target = new URL(location.href);
  target.searchParams.set("video",current);
  target.searchParams.set("lang",language);
  history.replaceState(null,"",target);
}
find("guides").addEventListener("click",event => {
  const button = event.target.closest("[data-guide]");
  if (!button || current === button.dataset.guide) return;
  current = button.dataset.guide;
  syncUrl();
  loadVideo();
});
find("language").addEventListener("change",event => {
  const time = pending?.time ?? movie.currentTime;
  const play = pending?.play ?? !movie.paused;
  language = event.target.value;
  try {localStorage.setItem("ef-studio-language",language)} catch {}
  syncUrl();
  loadVideo(time,play);
});
movie.addEventListener("loadedmetadata",() => {
  if (!pending || movie.currentSrc !== pending.url) return;
  const {time,play} = pending;
  pending = null;
  if (time) movie.currentTime = Math.min(time,movie.duration);
  if (play) movie.play().catch(() => {});
});
loadVideo();
