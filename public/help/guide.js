const copy = {
  en: {title:"Video guides",back:"Back to studio",language:"Language",website:"Website tour",studio:"Decorate a cookie",chapters:"Chapters",transcript:"Read transcript",download:"Download video",audio:"English narration · Captions in three languages",websiteDescription:"Find your language, switch between projects and send a finished design to the workshop.",studioDescription:"Choose a cookie shape, add icing and place a stamp on the canvas."},
  yue: {title:"教學短片",back:"返工作室",language:"語言",website:"網站導覽",studio:"裝飾曲奇",chapters:"章節",transcript:"睇文字稿",download:"下載短片",audio:"英文旁白 · 提供三種語言字幕",websiteDescription:"揀語言、轉換作品，再將完成嘅設計交畀工作室。",studioDescription:"揀曲奇形狀、畫糖霜，再喺畫布加上印章。"},
  zh: {title:"教学视频",back:"返回工作室",language:"语言",website:"网站导览",studio:"装饰饼干",chapters:"章节",transcript:"查看文字稿",download:"下载视频",audio:"英文旁白 · 提供三种语言字幕",websiteDescription:"选择语言、切换作品，并将完成的设计提交给工作室。",studioDescription:"选择饼干形状、绘制糖霜，再在画布上添加印章。"}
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
function captions() {
  for (const track of movie.textTracks) {
    track.mode = track.language === localeTags[language] ? "showing" : "disabled";
  }
}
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
  find("download").href = current + ".mp4";
  const chapters = find("chapters"), transcript = find("transcript");
  chapters.replaceChildren();
  transcript.replaceChildren();
  for (const chapter of library[current]) {
    const row = document.createElement("li"), jump = document.createElement("button"), time = document.createElement("span");
    time.textContent = timeLabel(chapter.start);
    jump.append(time,document.createTextNode(chapter.title[language]));
    jump.type = "button";
    jump.addEventListener("click",() => {
      movie.currentTime = chapter.start;
      movie.play().catch(() => {});
    });
    row.append(jump);
    chapters.append(row);
    const line = document.createElement("li");
    line.textContent = chapter.text[language];
    transcript.append(line);
  }
  captions();
}
function loadVideo() {
  movie.pause();
  movie.poster = current + ".jpg";
  movie.querySelector("source").src = current + ".mp4";
  movie.querySelectorAll("track").forEach(track => track.remove());
  for (const [code,tag] of Object.entries(localeTags)) {
    const track = document.createElement("track");
    track.kind = "captions";
    track.srclang = tag;
    track.label = {en:"English",yue:"廣東話",zh:"普通话"}[code];
    track.src = current + "." + code + ".vtt";
    track.default = code === language;
    movie.append(track);
  }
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
  language = event.target.value;
  try {localStorage.setItem("ef-studio-language",language)} catch {}
  syncUrl();
  updateText();
});
movie.addEventListener("loadedmetadata",captions);
loadVideo();
