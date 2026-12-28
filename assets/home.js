// The working sketch at the top of the home page. It draws the same picture as
// the code beside it, and every boxed number can be typed over or dragged.
(function () {
  const canvas = document.querySelector("#live-sketch");
  const inputs = [...document.querySelectorAll(".live-code input")];
  const context = canvas?.getContext("2d");
  if (!context || !inputs.length) return;

  const width = canvas.width;
  const height = canvas.height;
  const scale = Math.min(3, window.devicePixelRatio || 1);
  canvas.width = width * scale;
  canvas.height = height * scale;

  // Smooth noise: random values on a grid, blended between neighbors.
  let table = [];
  function newNoise() {
    table = Array.from({ length: 4096 }, () => Math.random());
  }
  const at = (x, y) => table[(x + y * 57) & 4095];
  const ease = (t) => t * t * (3 - 2 * t);
  function noise(x, y) {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = ease(x - x0);
    const fy = ease(y - y0);
    const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * fx;
    const bottom = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * fx;
    return top + (bottom - top) * fy;
  }

  function read(input) {
    const text = input.value.trim().replace(",", ".");
    const value = Number(text);
    const safe = text === "" || Number.isNaN(value) ? Number(input.defaultValue) : value;
    return Math.min(Number(input.max), Math.max(Number(input.min), safe));
  }

  function draw() {
    const v = Object.fromEntries(inputs.map((input) => [input.name, read(input)]));
    context.setTransform(scale, 0, 0, scale, 0, 0);
    context.clearRect(0, 0, width, height);
    context.fillStyle = `rgb(${v.red}, ${v.green}, ${v.blue})`;
    for (let row = 0; row < v.rows; row++) {
      for (let col = 0; col < v.cols; col++) {
        const size = noise(col * v.scale, row * v.scale) * v.size;
        context.beginPath();
        context.arc(30 + col * 50, 30 + row * 50, size / 2, 0, Math.PI * 2);
        context.fill();
      }
    }
  }

  inputs.forEach((input) => {
    const step = Number(input.step);
    const decimals = (input.step.split(".")[1] || "").length;
    let start = null;

    input.addEventListener("input", draw);
    input.addEventListener("change", () => {
      input.value = read(input).toFixed(decimals);
      draw();
    });
    input.addEventListener("keydown", (event) => {
      const direction = { ArrowUp: 1, ArrowDown: -1 }[event.key];
      if (!direction) return;
      event.preventDefault();
      const next = Math.min(Number(input.max), Math.max(Number(input.min), read(input) + direction * step));
      input.value = next.toFixed(decimals);
      draw();
    });
    input.addEventListener("pointerdown", (event) => {
      start = { x: event.clientX, value: read(input) };
      input.setPointerCapture(event.pointerId);
    });
    input.addEventListener("pointermove", (event) => {
      if (!start || Math.abs(event.clientX - start.x) < 3) return;
      const range = (Number(input.max) - Number(input.min)) / step;
      const pixelsPerStep = Math.max(1, 160 / range);
      const moved = Math.round((event.clientX - start.x) / pixelsPerStep) * step;
      const next = Math.min(Number(input.max), Math.max(Number(input.min), start.value + moved));
      input.value = next.toFixed(decimals);
      draw();
    });
    ["pointerup", "pointercancel"].forEach((type) => input.addEventListener(type, () => { start = null; }));
  });

  canvas.addEventListener("click", () => {
    newNoise();
    draw();
  });

  newNoise();
  draw();
})();
