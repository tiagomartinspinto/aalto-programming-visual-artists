(function () {
  const data = window.COURSE_DATA || {};
  const lab = data.lab || {};
  const select = document.querySelector("#sketch-select");
  const preview = document.querySelector("#preview");
  const code = document.querySelector("#code");
  const status = document.querySelector("#status");
  const title = document.querySelector("#sketch-title");
  const meta = document.querySelector("#sketch-meta");
  const openPage = document.querySelector("#open-page");
  const openSource = document.querySelector("#open-source");
  const openWorksheet = document.querySelector("#open-worksheet");
  const fileWarning = document.querySelector("#file-warning");
  const params = new URLSearchParams(window.location.search);
  const isFileMode = window.location.protocol === "file:";
  const runButton = document.querySelector("#run-button");
  const resetButton = document.querySelector("#reset-button");
  const downloadButton = document.querySelector("#download-button");
  let currentSketch = null;
  let originalCode = "";
  let activeP5 = null;
  // True only while the editor holds real code for currentSketch. Nothing is
  // saved or downloaded otherwise, so a loading or failed sketch can never
  // overwrite a student's edits.
  let isLoaded = false;
  let loadCount = 0;

  // Student edits are kept per academic year and sketch. The in-page copy covers
  // browsers that refuse localStorage, for as long as the page stays open.
  const storagePrefix = `pva-lab:${data.year || window.location.pathname}:`;
  const unsavedDrafts = new Map();

  // Every p5.js function a sketch may define for p5 to call.
  const callbackNames = [
    "preload", "setup", "draw", "windowResized",
    "mousePressed", "mouseReleased", "mouseClicked", "doubleClicked",
    "mouseMoved", "mouseDragged", "mouseWheel",
    "keyPressed", "keyReleased", "keyTyped",
    "touchStarted", "touchMoved", "touchEnded",
    "deviceMoved", "deviceTurned", "deviceShaken",
  ];

  const courseSketches = (data.sketches || []).map((sketch) => ({
    id: sketch.id,
    title: sketch.title,
    session: `Session ${Number(sketch.session.replace("session-", ""))}`,
    path: sketch.path || `${sketch.id}/sketch.js`,
    page: sketch.page ? sketch.page.replace(/^web\//, "") : sketch.page,
    source: sketch.source ? `../${sketch.source}` : sketch.source,
    worksheet: `${sketch.id}/worksheet.html`,
    notes: sketch.notes || sketch.try || sketch.description || "Try a small change, then run the sketch again.",
  }));

  if (isFileMode && fileWarning) {
    fileWarning.hidden = false;
  }

  function writeStatus(message, isError = false) {
    status.textContent = message;
    status.classList.toggle("error", isError);
  }

  function readDraft(id) {
    if (unsavedDrafts.has(id)) return unsavedDrafts.get(id);
    try {
      return window.localStorage.getItem(storagePrefix + id);
    } catch {
      return null;
    }
  }

  function saveDraft() {
    if (!isLoaded) return;
    const { id } = currentSketch;
    const edited = code.value !== originalCode;
    try {
      if (edited) {
        window.localStorage.setItem(storagePrefix + id, code.value);
      } else {
        window.localStorage.removeItem(storagePrefix + id);
      }
      unsavedDrafts.delete(id);
    } catch {
      if (edited) {
        unsavedDrafts.set(id, code.value);
        writeStatus("This browser is not saving your edits. Use Download my code before you leave the page.", true);
      } else {
        unsavedDrafts.delete(id);
      }
    }
  }

  function downloadCode() {
    if (!isLoaded) return;
    const url = URL.createObjectURL(new Blob([code.value], { type: "text/javascript" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${data.year ? `${data.year}-` : ""}${currentSketch.id}.js`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // p5.js listens for mouse, touch and keyboard events on the whole window, so
  // typing in the editor or clicking a button would reach the running sketch.
  // These listeners sit one step before the window and stop every event that
  // does not belong to the preview. That covers the callbacks and also values
  // such as mouseIsPressed, keyIsDown() and mouseX.
  function limitInputToPreview() {
    const heldKeys = new Set();
    let pressStartedInPreview = null;
    const inPreview = (event) => event.composedPath().includes(preview);

    function belongsToSketch(event) {
      const inside = inPreview(event);
      // Keys also count when nothing on the page has focus.
      const forKeys = inside || event.target === document.body || event.target === document.documentElement;
      switch (event.type) {
        case "keydown":
          if (forKeys) heldKeys.add(event.code);
          else heldKeys.delete(event.code);
          return forKeys;
        case "keyup":
          // A key pressed in the sketch is also released there.
          return heldKeys.delete(event.code);
        case "keypress":
          return forKeys;
        case "mousedown":
          pressStartedInPreview = inside;
          return inside;
        case "mousemove":
          // A drag belongs to wherever it started.
          if (!event.buttons) pressStartedInPreview = null;
          return pressStartedInPreview ?? inside;
        case "mouseup":
          return pressStartedInPreview ?? inside;
        case "click":
        case "dblclick":
          return inside && pressStartedInPreview !== false;
        default:
          return inside;
      }
    }

    [
      "keydown", "keyup", "keypress",
      "mousedown", "mousemove", "mouseup", "click", "dblclick", "mouseover", "mouseout", "wheel",
      "dragover", "dragend", "touchstart", "touchmove", "touchend",
    ].forEach((type) => {
      document.addEventListener(type, (event) => {
        if (!belongsToSketch(event)) event.stopPropagation();
      }, { passive: true });
    });

    // Using the preview takes keyboard focus out of the editor, even when the
    // sketch cancels the browser's default click behaviour.
    preview.tabIndex = 0;
    preview.addEventListener("pointerdown", () => {
      if (!preview.contains(document.activeElement)) preview.focus({ preventScroll: true });
    });
  }

  // Wraps a student-defined p5 callback (setup, draw, mousePressed, ...) so
  // that a runtime error thrown while it runs is reported in the status bar
  // instead of failing silently. p5 calls draw() on its own animation loop,
  // outside the synchronous try/catch below, so this is the only place that
  // can catch an error there. Once one callback fails, every other wrapped
  // callback becomes a no-op (and the loop stops) until the student presses
  // Run or Reset, so a broken sketch does not keep re-reporting the same
  // error on every frame or click.
  function wrapCallback(p, runState, name, fn) {
    return (...args) => {
      if (runState.failed) return;
      const fail = (error) => {
        // A late error from a sketch that is no longer running does not count.
        if (runState.failed || p !== activeP5) return;
        runState.failed = true;
        writeStatus(`Error in ${name}(): ${error.message}`, true);
        if (typeof p.noLoop === "function") p.noLoop();
      };
      try {
        const result = fn.apply(p, args);
        // async functions report their errors later.
        if (typeof result?.catch === "function") result.catch(fail);
        return result;
      } catch (error) {
        activeP5 ??= p; // setup() can fail before p5 hands back the new sketch
        fail(error);
      }
    };
  }

  function removeSketch() {
    if (activeP5) {
      activeP5.remove();
      activeP5 = null;
    }
  }

  // Code copied from a web page or an AI tool is often not a plain p5.js
  // sketch. These cases can be recognised for certain, and the browser's own
  // message for them ("Unexpected token") does not help a beginner.
  function findPasteProblem(codeText) {
    const plain = codeText.replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, "");
    if (/^\s*```/m.test(plain)) return "The code contains ``` marks, which are not part of the sketch. Delete those lines and run it again.";
    if (/^\s*<(!doctype|html|head|body|script)\b/im.test(plain)) return "This is a web page (HTML). The Lab needs only the JavaScript part, the code with function setup() and function draw().";
    if (/^\s*void\s+\w+\s*\(/m.test(plain)) return "This is Processing code (void setup). The Lab runs p5.js, which starts with function setup().";
    return "";
  }

  function render(codeText) {
    removeSketch();

    preview.innerHTML = '<div id="sketch" class="sketch-mount"></div>';
    const mount = preview.querySelector("#sketch");
    writeStatus("Running your sketch with the local p5.js runtime...");

    const pasteProblem = findPasteProblem(codeText);
    if (pasteProblem) {
      writeStatus(pasteProblem, true);
      return;
    }

    const runState = { failed: false };

    try {
      activeP5 = new p5((p) => {
        // The long names cannot clash with a student's own variables, such as p.
        const install = new Function("pvaLabSketch", "pvaLabWrap", [
          "with (pvaLabSketch) {",
          codeText,
          ...callbackNames.map((name) => `if (typeof ${name} === 'function') pvaLabSketch.${name} = pvaLabWrap('${name}', ${name});`),
          "}",
        ].join("\n"));
        install(p, (name, fn) => wrapCallback(p, runState, name, fn));
      }, mount);
      if (!runState.failed) {
        if (unsavedDrafts.size) {
          writeStatus("Your sketch is running. This browser is not saving your edits: use Download my code.", true);
        } else {
          const usesKeys = activeP5.keyPressed || activeP5.keyReleased || activeP5.keyTyped;
          const keyHint = usesKeys ? " Click the preview before using its keys." : "";
          writeStatus(`Your sketch is running.${keyHint} Your edits stay in this browser.`);
        }
      }
    } catch (error) {
      writeStatus(`Error: ${error.message}`, true);
    }
  }

  function showLoadProblem(error) {
    const message = isFileMode
      ? "This browser blocked the course sketch code because the Lab was opened as a local file. Use the GitHub Pages site or start a local server, then open the Lab again."
      : `The course sketch code could not be loaded: ${error.message}`;

    removeSketch();

    preview.innerHTML = [
      '<div class="load-message">',
      "<strong>Course sketch code did not load.</strong>",
      `<span>${message}</span>`,
      "</div>",
    ].join("");
    code.value = [
      `// ${message}`,
      `// Sketch file: ${currentSketch.path}`,
      "// Your browser has not loaded editable course code yet.",
    ].join("\n");
    writeStatus(message, true);
  }

  // Saved edits are not run automatically: if they contain an endless loop,
  // reloading the page must still give the student a usable editor.
  function showSavedEdits() {
    removeSketch();
    preview.innerHTML = '<div class="load-message"><strong>Your saved edits are in the editor.</strong><span>Press Run your changes to see them.</span></div>';
    writeStatus("Loaded your saved edits. Press Run your changes, or Reset to course version to start over.");
  }

  function setLoaded(loaded) {
    isLoaded = loaded;
    code.readOnly = !loaded;
    if (downloadButton) downloadButton.disabled = !loaded;
  }

  function capitalize(text) {
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  async function loadSketch(id) {
    const loadNumber = ++loadCount;
    setLoaded(false);
    currentSketch = courseSketches.find((sketch) => sketch.id === id) || courseSketches[0];
    select.value = currentSketch.id;
    title.textContent = currentSketch.title;
    // Course text marks code words with `backticks`.
    meta.replaceChildren(...`${currentSketch.session}. ${capitalize(currentSketch.notes)}`.split("`").map((text, index) => {
      if (index % 2 === 0) return text;
      const word = document.createElement("code");
      word.textContent = text;
      return word;
    }));
    openPage.href = currentSketch.page || "#";
    openSource.href = currentSketch.source || "#";
    if (openWorksheet) openWorksheet.href = currentSketch.worksheet || "#";
    writeStatus("Loading the sketch code...");
    history.replaceState(null, "", `?sketch=${currentSketch.id}`);
    try {
      const response = await fetch(currentSketch.path);
      if (!response.ok) {
        throw new Error(`${response.status} ${response.statusText}`);
      }
      const courseCode = await response.text();
      // A newer choice in the sketch picker wins over a slow earlier one.
      if (loadNumber !== loadCount) return;
      code.value = courseCode;
      // Read back, because the editor normalizes line endings.
      originalCode = code.value;
      const draft = readDraft(currentSketch.id);
      setLoaded(true);
      if (draft !== null && draft !== originalCode) {
        code.value = draft;
        showSavedEdits();
      } else {
        render(originalCode);
      }
    } catch (error) {
      if (loadNumber !== loadCount) return;
      originalCode = "";
      showLoadProblem(error);
    }
  }

  function init() {
    if (!select || !preview || !code || !status || !title || !meta || !openPage || !openSource) return;
    if (!courseSketches.length) {
      writeStatus("No editable course sketches are listed for this Lab yet.", true);
      runButton?.setAttribute("disabled", "");
      resetButton?.setAttribute("disabled", "");
      return;
    }

    for (const sketch of courseSketches) {
      const option = document.createElement("option");
      option.value = sketch.id;
      option.textContent = `${sketch.session} - ${sketch.title}`;
      select.append(option);
    }

    downloadButton?.addEventListener("click", downloadCode);

    limitInputToPreview();
    select.addEventListener("change", () => loadSketch(select.value));
    code.addEventListener("input", saveDraft);
    runButton?.addEventListener("click", () => {
      if (isLoaded) render(code.value);
    });
    resetButton?.addEventListener("click", () => {
      if (!isLoaded) {
        loadSketch(currentSketch.id);
        return;
      }
      if (code.value !== originalCode && !window.confirm("Delete your edits to this sketch and go back to the course version?")) return;
      code.value = originalCode;
      saveDraft();
      render(originalCode);
    });
    // The page's security policy blocks files from other websites.
    document.addEventListener("securitypolicyviolation", (event) => {
      if (/^https?:/.test(event.blockedURI)) {
        writeStatus(`The Lab cannot load files from other websites: ${event.blockedURI}`, true);
      }
    });
    // Only needed when the browser could not store the edits.
    window.addEventListener("beforeunload", (event) => {
      if (unsavedDrafts.size) event.preventDefault();
    });

    loadSketch(params.get("sketch") || lab.defaultSketch || courseSketches[0].id);
  }

  init();
})();
