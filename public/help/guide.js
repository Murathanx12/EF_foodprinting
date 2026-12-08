const movie = document.querySelector("#movie");
const controls = [...document.querySelectorAll("[data-lang]")];
const chapters = [...document.querySelectorAll("[data-time]")];
const summary = document.querySelector("#summary");
const audioInfo = document.querySelector("#audio-info");
const worksheet = document.querySelector("#worksheet");
const download = document.querySelector("#download");
const track = movie.querySelector("track");
const heading = document.querySelector("h1");
const back = document.querySelector(".back");
const detailsHeading = document.querySelector(".details h2");
const text = {
  yue: {
    title: heading.textContent, back: back.textContent, heading: detailsHeading.textContent,
    summary: summary.textContent, audio: audioInfo.textContent, worksheet: worksheet.textContent,
    download: download.textContent, chapters: chapters.map(button => button.querySelector("b").textContent),
    stem: "studio.yue", label: "廣東話", name: "Cantonese", description: movie.getAttribute("aria-label")
  },
  en: {
    title: "Make a gingerbread friend", back: "Back to the studio ↗", heading: "Follow along",
    summary: "Draw a gingerbread person on paper, then add a photo to see your honeycomb cookie. Or start with a solid cookie and draw a smile in icing.",
    audio: "English subtitles are built into the video. You can watch with the sound off.",
    worksheet: "Open the A4 worksheet ↗", download: "Download the tutorial ↓",
    chapters: ["Draw your gingerbread person", "Mark the honeycomb circle", "Add your worksheet photo",
               "Start a fresh solid cookie", "Draw an icing smile", "Add your name and send"],
    stem: "studio", label: "English", name: "English", description: "Gingerbread Studio English tutorial"
  }
};

let language = "yue";
let resumeAfterLoad = null;
const storageKey = "elevatefoods.guide.language";
function choose(next, updateURL) {
  if (!Object.hasOwn(text, next)) return;
  const copy = text[next];
  if (updateURL) {
    const url = new URL(location.href);
    url.searchParams.set("lang", next);
    history.replaceState(null, "", url);
  }
  try { localStorage.setItem(storageKey, next); } catch {}
  if (language === next) return;
  language = next;
  const resume = resumeAfterLoad || { time: movie.currentTime, play: !movie.paused && !movie.ended };
  resumeAfterLoad = resume;
  movie.pause();
  document.documentElement.lang = next === "en" ? "en" : "yue-Hant-HK";
  document.title = copy.title + " | ElevateFoods";
  heading.textContent = copy.title;
  back.textContent = copy.back;
  detailsHeading.textContent = copy.heading;
  summary.textContent = copy.summary;
  audioInfo.textContent = copy.audio;
  download.textContent = copy.download;
  worksheet.textContent = copy.worksheet;
  chapters.forEach((button, i) => { button.querySelector("b").textContent = copy.chapters[i]; });
  controls.forEach(button => button.setAttribute("aria-pressed", String(button.dataset.lang === next)));
  movie.poster = copy.stem + ".jpg";
  movie.setAttribute("aria-label", copy.description);
  const filename = copy.stem + ".mp4";
  movie.querySelector("source").src = filename;
  download.href = filename;
  download.download = "ElevateFoods-Gingerbread-Studio-" + copy.name + ".mp4";
  track.src = "studio." + next + ".vtt";
  track.srclang = next;
  track.label = copy.label;
  movie.load();
}
movie.addEventListener("loadedmetadata", () => {
  if (!resumeAfterLoad) return;
  const {time, play} = resumeAfterLoad;
  resumeAfterLoad = null;
  if (time) movie.currentTime = Math.min(time, movie.duration);
  if (play) movie.play().catch(() => movie.focus());
});
controls.forEach(button => button.addEventListener("click", () => choose(button.dataset.lang, true)));
chapters.forEach(button => button.addEventListener("click", () => {
  const time = Number(button.dataset.time);
  if (movie.readyState) {
    movie.currentTime = time;
    movie.play().catch(() => movie.focus());
  } else {
    resumeAfterLoad = { time, play: true };
    movie.load();
  }
}));
const requested = new URLSearchParams(location.search).get("lang");
let saved;
try { saved = localStorage.getItem(storageKey); } catch {}
choose(Object.hasOwn(text, requested) ? requested : saved || "yue", false);
