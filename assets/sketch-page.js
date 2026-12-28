// Runs on every sketch page. On its own the page shows the sketch with its
// title and links. Inside a preview frame only the canvas stays, and a small
// drawn pointer shows what the mouse does until a real one arrives.
(function () {
  if (window.self === window.top) return;
  document.documentElement.classList.add("embedded");

  const demo = new URLSearchParams(window.location.search).get("demo");
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const maxClicks = 12;
  let paused = still;
  let looped = false;
  let realPointer = false;
  let clicks = 0;
  let lastClick = 0;
  let time = 0;
  let previous = 0;
  let arrow = null;

  function setPaused(next) {
    paused = next;
    if (typeof window.isLooping !== "function") return;
    if (paused) {
      looped = window.isLooping();
      window.noLoop();
    } else if (looped) {
      window.loop();
    }
  }

  function send(type, x, y) {
    window.dispatchEvent(new MouseEvent(type, { clientX: x, clientY: y, bubbles: true, cancelable: true }));
  }

  function step(now) {
    requestAnimationFrame(step);
    const elapsed = Math.min(50, now - previous);
    previous = now;
    if (paused || realPointer) return;
    arrow.hidden = false;
    time += elapsed / 1000;
    const x = window.innerWidth * (0.5 + 0.36 * Math.sin(time * 0.9 + 0.6));
    const y = window.innerHeight * (0.5 + 0.34 * Math.sin(time * 1.3));
    arrow.style.transform = `translate(${x}px, ${y}px)`;
    send("mousemove", x, y);
    if (demo === "click" && clicks < maxClicks && time - lastClick > 1.6) {
      lastClick = time;
      clicks += 1;
      send("mousedown", x, y);
      send("mouseup", x, y);
    }
  }

  function startDemo() {
    arrow = document.createElement("div");
    arrow.className = "pointer-demo";
    arrow.setAttribute("aria-hidden", "true");
    arrow.hidden = true;
    arrow.innerHTML = '<svg viewBox="0 0 18 26"><path d="M1 1v20l5-4.5 3.4 7.8 3.6-1.6-3.4-7.6H17z" fill="#000" stroke="#fff" stroke-width="1.5"/></svg>';
    document.body.append(arrow);
    window.addEventListener("mousemove", (event) => {
      if (!event.isTrusted) return;
      realPointer = true;
      arrow.hidden = true;
    });
    document.documentElement.addEventListener("mouseleave", () => {
      realPointer = false;
    });
    requestAnimationFrame(step);
  }

  window.addEventListener("message", (event) => {
    if (event.source !== window.parent) return;
    if (event.data === "pva-pause" && !paused) setPaused(true);
    if (event.data === "pva-play" && paused) setPaused(false);
  });
  window.addEventListener("load", () => {
    if (demo) startDemo();
    // With reduced motion, show one moment of the sketch and wait for Play.
    if (still) {
      setTimeout(() => {
        if (paused) setPaused(true);
      }, 400);
    }
  });
})();
