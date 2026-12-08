const movie = document.querySelector("#movie");
for (const button of document.querySelectorAll("[data-time]")) {
  button.addEventListener("click", () => {
    movie.currentTime = Number(button.dataset.time);
    movie.play().catch(() => movie.focus());
  });
}
