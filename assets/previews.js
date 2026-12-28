// One button pauses and resumes every small running sketch on the page.
(function () {
  const button = document.querySelector("#pause-sketches");
  const frames = [...document.querySelectorAll(".sketch-frame")];
  if (!button || !frames.length) return;
  // Previews wait for Play when the visitor asked for reduced motion.
  let paused = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // The sketches run in sandboxed frames, so a message is the only way in.
  const tell = (frame) => frame.contentWindow?.postMessage(paused ? "pva-pause" : "pva-play", "*");

  const label = () => { button.textContent = paused ? "Play sketches" : "Pause sketches"; };

  label();
  button.hidden = false;
  button.addEventListener("click", () => {
    paused = !paused;
    label();
    frames.forEach(tell);
  });
  frames.forEach((frame) => frame.addEventListener("load", () => {
    // A frame that loads late, after a click on the button, still follows it.
    tell(frame);
  }));
})();
