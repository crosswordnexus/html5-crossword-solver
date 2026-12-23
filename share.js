(() => {
  'use strict';

  const fileInput = document.getElementById("fileInput");
  const fileUploadDetails = document.getElementById("fileUploadDetails");
  const status = document.getElementById("status");
  const customization = document.getElementById("customization");
  const gridCustomization = document.getElementById("gridCustomization");
  const gridPreview = document.getElementById("gridPreview");
  const cellActions = document.getElementById("cellActions");
  const selectedCellLabel = document.getElementById("selectedCellLabel");
  const primaryColorEl = document.getElementById("primaryColor");
  const secondaryColorEl = document.getElementById("secondaryColor");
  const cellColorPicker = document.getElementById("cellColorPicker");
  const colorHistoryEl = document.getElementById("colorHistory");
  const cellImageInput = document.getElementById("cellImageInput");
  const clearCellOverrides = document.getElementById("clearCellOverrides");
  const clearCellColor = document.getElementById("clearCellColor");
  const chooseCellColorButton = document.getElementById("chooseCellColor");
  const replaceCirclesCheckbox = document.getElementById("replaceCircles");
  const results = document.getElementById("results");
  const shareLink = document.getElementById("shareLink");
  const shortenPzButton = document.getElementById("shortenPz");
  const shortLinkContainer = document.getElementById("shortLinkContainer");
  const shortLink = document.getElementById("shortLink");
  const copyShortLinkButton = document.getElementById("copyShortLink");
  const shortenerStatus = document.getElementById("shortenerStatus");
  const shortenerDisclosure = document.getElementById("shortenerDisclosure");
  const embedCode = document.getElementById("embedCode");
  const submitCustomization = document.getElementById("submitCustomization");
  const dropZone = document.getElementById("dropZone");
  const PZ_SHORTENER_ENDPOINT = "https://crossword.nexus/pz/create.php";
  const OFFICIAL_ORIGIN = "https://crosswordnexus.github.io";
  const OFFICIAL_PATH_PREFIX = "/html5-crossword-solver/";
  const canUsePzShortener =
    window.location.origin === OFFICIAL_ORIGIN &&
    window.location.pathname.startsWith(OFFICIAL_PATH_PREFIX);
  // Keep the resized asset predictable so shared URLs stay short.
  const CELL_IMAGE_MAX_DIMENSION = 150;
  const CELL_IMAGE_QUALITY = 0.7;
  const CELL_IMAGE_TYPE = "image/jpeg";
  const SAFE_CELL_IMAGE_RE = /^data:image\/(png|jpe?g|gif|webp|bmp|avif);base64,[A-Za-z0-9+/=\s]+$/i;

  function sanitizeCellImage(uri) {
    if (typeof uri !== "string") return null;
    const trimmed = uri.trim();
    if (!SAFE_CELL_IMAGE_RE.test(trimmed)) return null;
    return trimmed.replace(/\s+/g, "");
  }

  const LS_KEY = "xwSharerPrefs";
  const COLOR_HISTORY_KEY = "xwSharerColorHistory";

  const DEFAULT_PREFS = {
    primaryColor: "#FEE300",
    secondaryColor: "#FF4136",
    replaceCircles: false
  };

  let originalPuzzle = null;
  let workingPuzzle = null;
  let colorHistory = [];
  let cellCustomizations = {};
  let selectedCellKey = null;
  let primaryPickr = null;
  let secondaryPickr = null;
  let cellPickr = null;

  function createColorPicker(el, defaultColor, onSave) {
    const PickrCtor = typeof globalThis !== "undefined" ? globalThis.Pickr : undefined;
    if (!PickrCtor || !el) return null;
    const instance = PickrCtor.create({
      el,
      theme: "classic",
      default: defaultColor,
      swatches: [
        DEFAULT_PREFS.primaryColor,
        DEFAULT_PREFS.secondaryColor,
        "#ffffff",
        "#c9c9ca",
        "#a8dadc",
        "#b5e48c",
        "#ffd166",
        "#f4a261"
      ],
      components: {
        preview: true,
        opacity: false,
        hue: true,
        interaction: {
          hex: true,
          rgba: true,
          input: true,
          save: true
        }
      }
    });
    if (typeof onSave === "function") {
      instance.on("save", (color, inst) => onSave(color, inst));
    }
    return instance;
  }

  function getPickrHex(pickr, fallback) {
    if (!pickr) return fallback;
    const color = pickr.getColor();
    return color ? color.toHEXA().toString() : fallback;
  }

  function setPickrHex(pickr, color) {
    if (!pickr || !color) return;
    pickr.setColor(color, true);
  }

  // Convert a hex or rgba color string into an RGB object for brightness calculations.
  function hexToRgb(hex) {
    if (!hex || typeof hex !== "string") return null;
    let value = hex.trim();
    if (value.startsWith("rgba")) {
      const match = value.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
      if (match) {
        return { r: Number(match[1]), g: Number(match[2]), b: Number(match[3]) };
      }
    }
    if (value.startsWith("#")) {
      value = value.slice(1);
    }
    if (value.length === 3) {
      value = value
        .split("")
        .map(char => char + char)
        .join("");
    }
    if (value.length !== 6) return null;
    const intVal = parseInt(value, 16);
    return {
      r: (intVal >> 16) & 255,
      g: (intVal >> 8) & 255,
      b: intVal & 255
    };
  }

  // Choose either black or white depending on perceived brightness to keep letters legible.
  function getContrastColor(hex) {
    const rgb = hexToRgb(hex);
    if (!rgb) {
      return "#111";
    }
    const brightness = (rgb.r * 299 + rgb.g * 587 + rgb.b * 114) / 1000;
    return brightness > 150 ? "#111" : "#fff";
  }

  // Load saved customization defaults (colors & circle shading) into the controls.
  function loadPrefs() {
    let prefs = { ...DEFAULT_PREFS };
    try {
      const saved = JSON.parse(localStorage.getItem(LS_KEY));
      if (saved && typeof saved === "object") {
        prefs = { ...prefs, ...saved };
      }
    } catch (err) {
      console.warn("Could not load prefs:", err);
    }
    setPickrHex(primaryPickr, prefs.primaryColor);
    setPickrHex(secondaryPickr, prefs.secondaryColor);
    replaceCirclesCheckbox.checked = prefs.replaceCircles;
  }

  // Persist control state so the user’s next visit sees the same defaults.
  function savePrefs() {
    const prefs = {
      primaryColor: getPickrHex(primaryPickr, DEFAULT_PREFS.primaryColor),
      secondaryColor: getPickrHex(secondaryPickr, DEFAULT_PREFS.secondaryColor),
      replaceCircles: replaceCirclesCheckbox.checked
    };
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(prefs));
    } catch (err) {
      console.warn("Could not save prefs:", err);
    }
  }

  // Pull the recent-color list from storage (fallback to an empty array).
  function loadColorHistory() {
    try {
      const saved = JSON.parse(localStorage.getItem(COLOR_HISTORY_KEY));
      if (Array.isArray(saved)) {
        return saved;
      }
    } catch (err) {
      console.warn("Could not load color history:", err);
    }
    return [];
  }

  // Persist the recent-color list so it survives reloads.
  function saveColorHistory() {
    try {
      localStorage.setItem(COLOR_HISTORY_KEY, JSON.stringify(colorHistory));
    } catch (err) {
      console.warn("Could not persist color history:", err);
    }
  }

  // Render the recent-color pills into the UI and hook their click actions.
  function renderColorHistory() {
    colorHistoryEl.innerHTML = "";
    colorHistory.forEach(color => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.style.backgroundColor = color;
      btn.title = color;
      btn.dataset.color = color;
      btn.addEventListener("click", () => applyColorToActiveCell(color, false));
      colorHistoryEl.appendChild(btn);
    });
  }

  // Keep the recent-color list de-duplicated and sized within an eleven entry cap.
  function updateColorHistory(color) {
    const normalized = color.toLowerCase();
    colorHistory = colorHistory.filter(c => c.toLowerCase() !== normalized);
    colorHistory.unshift(color);
    if (colorHistory.length > 10) {
      colorHistory = colorHistory.slice(0, 10);
    }
    saveColorHistory();
    renderColorHistory();
  }

  // Promise wrapper around FileReader to get raw puzzle bytes.
  async function readFileAsArrayBuffer(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = e => resolve(e.target.result);
      reader.onerror = reject;
      reader.readAsArrayBuffer(file);
    });
  }

  // Helper used by the image uploader to turn files into embeddable data URIs.
  async function readFileAsDataURL(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  async function loadImageForCompression(file) {
    const url = URL.createObjectURL(file);
    return new Promise((resolve, reject) => {
      const img = new Image();
      // Attach handlers to resolve/reject once the image finishes decoding.
      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = err => {
        URL.revokeObjectURL(url);
        reject(err);
      };
      img.src = url;
    });
  }

  // Estimate raw byte size from a base64 data URL so we can log what hits the share link.
  function dataUrlByteSize(dataUrl) {
    // Base64 strings expand storage by 33%, so reverse that to estimate raw bytes.
    const base64 = dataUrl.split(",")[1] || "";
    if (!base64) return 0;
    const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
    return Math.round((base64.length * 3) / 4) - padding;
  }

  // Fallback resizing path when Compressor.js is unavailable; uses the canvas API directly.
  async function canvasCompressCellImage(file) {
    const img = await loadImageForCompression(file);
    const maxSide = Math.max(img.width, img.height, 1);
    const scale = Math.min(1, CELL_IMAGE_MAX_DIMENSION / maxSide);
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    // Redraw the decoded image into a smaller context to enforce the 150px cap.
    ctx.drawImage(img, 0, 0, width, height);
    const dataUrl = canvas.toDataURL(CELL_IMAGE_TYPE, CELL_IMAGE_QUALITY);
    return {
      dataUrl,
      size: dataUrlByteSize(dataUrl)
    };
  }

  // Prefer the CDN-provided Compressor.js constructor when possible but keep a canvas backup.
  async function compressCellImage(file) {
    const CompressorCtor = typeof globalThis !== "undefined" ? globalThis.Compressor : undefined;
    if (!CompressorCtor) {
      // Library not loaded yet? Use our own canvas path instead.
      return canvasCompressCellImage(file);
    }
    return new Promise((resolve, reject) => {
      new CompressorCtor(file, {
        type: CELL_IMAGE_TYPE,
        quality: CELL_IMAGE_QUALITY,
        maxWidth: CELL_IMAGE_MAX_DIMENSION,
        maxHeight: CELL_IMAGE_MAX_DIMENSION,
        convertSize: 0,
        success(blob) {
          // The compressor always emits a Blob, but we store base64 so keep the logging data consistent.
          readFileAsDataURL(blob).then(dataUrl => resolve({ dataUrl, size: blob.size }), reject);
        },
        error(err) {
          reject(err);
        }
      });
    });
  }

  // Deep-copy a JSCrossword instance so we can mutate a working copy safely.
  function clonePuzzle(xw) {
    const data = JSON.parse(JSON.stringify({
      metadata: xw.metadata,
      cells: xw.cells,
      words: xw.words,
      clues: xw.clues
    }));
    return new JSCrossword(data.metadata, data.cells, data.words, data.clues);
  }

  // Keep the label near the cell editor in sync with the selected coordinates/image state.
  function updateSelectedCellLabel() {
    if (!selectedCellKey) return;
    const [x, y] = selectedCellKey.split("-").map(Number);
    const customization = cellCustomizations[selectedCellKey];
    let label = `Cell (${x}, ${y})`;
    if (customization && customization.image) {
      label += " • image added";
    }
    selectedCellLabel.textContent = label;
  }

  // Apply the currently picked color to the active cell and optionally refresh history.
  function applyColorToActiveCell(color, updateHistory = true) {
    if (!selectedCellKey) return;
    const customization = cellCustomizations[selectedCellKey] || {};
    customization.color = color;
    cellCustomizations[selectedCellKey] = customization;
    setPickrHex(cellPickr, color);
    rebuildWorkingPuzzle();
    if (updateHistory) {
      updateColorHistory(color);
    }
  }

  // Attach an uploaded image to the selected cell for sharing.
  function applyImageToActiveCell(dataUrl) {
    if (!selectedCellKey) return;
    const customization = cellCustomizations[selectedCellKey] || {};
    customization.image = dataUrl;
    cellCustomizations[selectedCellKey] = customization;
    rebuildWorkingPuzzle();
    updateSelectedCellLabel();
  }

  // Flood the UI with info for the selected grid cell.
  function selectCell(cellKey) {
    selectedCellKey = cellKey;
    const customization = cellCustomizations[cellKey];
    setPickrHex(cellPickr, (customization && customization.color) || "#ffffff");
    cellActions.classList.remove("hidden");
    updateSelectedCellLabel();
    renderGridPreview();
  }

  // Rebuild workingPuzzle (used for serialization) and respect any per-cell overrides.
  function rebuildWorkingPuzzle() {
    if (!originalPuzzle) return;
    workingPuzzle = clonePuzzle(originalPuzzle);
    const shade = replaceCirclesCheckbox.checked;
    if (shade) {
      for (const cell of workingPuzzle.cells) {
        const key = `${cell.x}-${cell.y}`;
        const customization = cellCustomizations[key];
        if (cell["background-shape"] === "circle" && (!customization || (!customization.color && !customization.image))) {
          delete cell["background-shape"];
          cell["background-color"] = "#c9c9ca";
        }
      }
    }
    const cellMap = new Map();
    workingPuzzle.cells.forEach(cell => cellMap.set(`${cell.x}-${cell.y}`, cell));
    Object.entries(cellCustomizations).forEach(([key, customization]) => {
      const targetCell = cellMap.get(key);
      if (!targetCell) return;
      if (customization.color) {
        targetCell["background-color"] = customization.color;
      } else {
        delete targetCell["background-color"];
      }
      if (customization.image) {
        targetCell.image = customization.image;
      } else {
        delete targetCell.image;
      }
    });
    renderGridPreview();
  }

  // Redraw the grid preview so it reflects the current workingPuzzle and selection.
  function renderGridPreview() {
    if (!workingPuzzle) {
      gridPreview.innerHTML = "";
      return;
    }
    const { width, height } = workingPuzzle.metadata;
    gridPreview.style.gridTemplateColumns = `repeat(${width}, minmax(0, 1fr))`;
    gridPreview.style.gridTemplateRows = `repeat(${height}, minmax(0, 1fr))`;
    gridPreview.innerHTML = "";
    const cellMap = new Map();
    workingPuzzle.cells.forEach(cell => cellMap.set(`${cell.x}-${cell.y}`, cell));

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const key = `${x}-${y}`;
        const cell = cellMap.get(key);
        const cellEl = document.createElement("button");
        cellEl.type = "button";
        cellEl.className = "grid-cell";
        cellEl.dataset.cellKey = key;
        if (!cell) {
          cellEl.classList.add("block");
          cellEl.disabled = true;
        } else if (cell.type === "block") {
          cellEl.classList.add("block");
        }

        const baseFill = cell && cell["background-color"] ? cell["background-color"] : (cell && cell.type === "block" ? "#111" : "#ffffff");
        cellEl.style.backgroundColor = baseFill;
        const safeImage = cell ? sanitizeCellImage(cell.image) : null;
        if (safeImage) {
          cellEl.style.backgroundImage = `url("${safeImage}")`;
          cellEl.style.backgroundSize = "cover";
          cellEl.style.backgroundPosition = "center";
        } else {
          cellEl.style.backgroundImage = "";
        }

        if (selectedCellKey === key) {
          cellEl.classList.add("selected");
        }

        const letterColor = getContrastColor(baseFill);

        if (cell && cell.number) {
          const numberSpan = document.createElement("span");
          numberSpan.className = "grid-letter";
          numberSpan.textContent = cell.number;
          numberSpan.style.color = letterColor;
          cellEl.appendChild(numberSpan);
        }

        const solutionLetter =
          cell && cell.type !== "block"
            ? (cell.solution || cell.letter || "").trim()
            : "";
        if (solutionLetter && !cell.image) {
          const letterSpan = document.createElement("span");
          letterSpan.className = "grid-letter-solution";
          letterSpan.textContent = solutionLetter[0].toUpperCase();
          letterSpan.style.color = letterColor;
          cellEl.appendChild(letterSpan);
        }

        if (cell) {
          cellEl.addEventListener("click", () => selectCell(key));
        }
        gridPreview.appendChild(cellEl);
      }
    }
  }

  function resetShortenerOutput() {
    shortLink.value = "";
    shortLinkContainer.classList.add("hidden");
    shortenerStatus.textContent = "";
    shortenerStatus.classList.remove("error");
  }

  function setupPuzzle(xw) {
    originalPuzzle = xw;
    cellCustomizations = {};
    selectedCellKey = null;
    cellActions.classList.add("hidden");
    gridCustomization.classList.remove("hidden");
    results.classList.add("hidden");
    resetShortenerOutput();
    const title = xw.metadata && xw.metadata.title ? xw.metadata.title : "Untitled";
    const author = xw.metadata && xw.metadata.author ? ` by ${xw.metadata.author}` : "";
    status.textContent = `✅ "${title}"${author}`;
    customization.classList.remove("hidden");
    submitCustomization.classList.remove("hidden");
    rebuildWorkingPuzzle();
  }

  async function loadPuzzleFile(file) {
    status.textContent = `Reading ${file.name}...`;
    results.classList.add("hidden");
    customization.classList.add("hidden");
    submitCustomization.classList.add("hidden");
    try {
      const buf = await readFileAsArrayBuffer(file);
      const xw = JSCrossword.fromData(new Uint8Array(buf));
      setupPuzzle(xw);
    } catch (err) {
      console.error(err);
      status.textContent = "❌ Could not parse puzzle: " + err.message;
    }
  }

  function base64ToBytes(b64) {
    let sanitized = decodeURIComponent(b64).trim().replace(/-/g, "+").replace(/_/g, "/");
    sanitized = sanitized.replace(/\s+/g, "");
    while (sanitized.length % 4 !== 0) {
      sanitized += "=";
    }
    const binary = atob(sanitized);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }

  async function decompressGzip(bytes) {
    if (typeof DecompressionStream === "undefined") {
      throw new Error("DecompressionStream is not supported");
    }
    const blob = new Blob([bytes]);
    const stream = blob.stream().pipeThrough(new DecompressionStream("gzip"));
    const response = new Response(stream);
    const buffer = await response.arrayBuffer();
    return new Uint8Array(buffer);
  }

  async function loadPuzzleFromFragment() {
    const rawHash = window.location.hash ? window.location.hash.replace(/^#/, "") : "";
    const hash = rawHash.trim();
    if (!hash) return;
    try {
      const compressedBytes = base64ToBytes(hash);
      const decompressedBytes = await decompressGzip(compressedBytes);
      const text = new TextDecoder("utf-8").decode(decompressedBytes);
      JSON.parse(text);
      const xw = JSCrossword.fromData(decompressedBytes);
      if (xw && xw.metadata && xw.cells) {
        setupPuzzle(xw);
        if (fileUploadDetails) {
          fileUploadDetails.open = false;
        }
      }
    } catch (err) {
      console.warn("Could not parse fragment as base64'd gzipped ipuz:", err);
    }
  }

  fileInput.addEventListener("change", async () => {
    const file = fileInput.files[0];
    if (file) {
      await loadPuzzleFile(file);
    }
  });

  chooseCellColorButton.addEventListener("click", () => {
    applyColorToActiveCell(getPickrHex(cellPickr, "#ffffff"));
  });

  cellImageInput.addEventListener("change", async () => {
    const file = cellImageInput.files[0];
    if (!file) return;
    try {
      const originalSize = file.size;
      const { dataUrl, size: compressedSize } = await compressCellImage(file);
      const ratio = originalSize ? (compressedSize / originalSize) * 100 : 0;
      // Report the before/after sizes so we can judge how much the share URL shrinks.
      console.log(
        `[cell image] "${file.name}": ${originalSize} → ${compressedSize} bytes (${ratio.toFixed(1)}%)`
      );
      applyImageToActiveCell(dataUrl);
    } finally {
      cellImageInput.value = "";
    }
  });

  clearCellOverrides.addEventListener("click", () => {
    if (!selectedCellKey) return;
    delete cellCustomizations[selectedCellKey];
    setPickrHex(cellPickr, "#ffffff");
    rebuildWorkingPuzzle();
    updateSelectedCellLabel();
  });

  clearCellColor.addEventListener("click", () => {
    if (!selectedCellKey) return;
    const customization = cellCustomizations[selectedCellKey];
    if (customization) {
      delete customization.color;
      if (!customization.image) {
        delete cellCustomizations[selectedCellKey];
      }
    }
    setPickrHex(cellPickr, "#ffffff");
    rebuildWorkingPuzzle();
    updateSelectedCellLabel();
  });

  replaceCirclesCheckbox.addEventListener("change", rebuildWorkingPuzzle);

  submitCustomization.addEventListener("click", () => {
    if (!originalPuzzle) return;
    const primary = getPickrHex(primaryPickr, DEFAULT_PREFS.primaryColor);
    const secondary = getPickrHex(secondaryPickr, DEFAULT_PREFS.secondaryColor);
    const shade = replaceCirclesCheckbox.checked;
    savePrefs();
    rebuildWorkingPuzzle();
    const config = {
      color_selected: secondary,
      color_word: primary,
      replace_circles: shade
    };
    const configB64 = btoa(JSON.stringify(config));
    console.log(workingPuzzle);
    const encoded = workingPuzzle.serialize();
    const basePath = window.location.pathname.replace(/[^/]+$/, "");
    const baseUrl = `${window.location.origin}${basePath}`;
    const playUrl = `${baseUrl}?config=${configB64}#${encoded}`;
    shareLink.value = playUrl;
    embedCode.value = `<iframe allowfullscreen="true" height="600" width="100%" style="border:none;width: 100% !important;position: static;display: block !important;margin: 0 !important;" src="${playUrl}"></iframe>`;
    resetShortenerOutput();
    if (canUsePzShortener) {
      shortenPzButton.classList.remove("hidden");
      shortenerDisclosure.classList.remove("hidden");
    } else {
      shortenPzButton.classList.add("hidden");
      shortenerDisclosure.classList.add("hidden");
    }
    results.classList.remove("hidden");
  });

  async function copyText(el, btn) {
    try {
      await navigator.clipboard.writeText(el.value);
      showCopiedMessage(btn);
    } catch (err) {
      console.error("Clipboard failed:", err);
    }
  }

  function showCopiedMessage(btn) {
    let msg = btn.nextElementSibling;
    if (!msg || !msg.classList.contains("copy-status")) {
      msg = document.createElement("span");
      msg.className = "copy-status";
      msg.style.margin = "0.5rem";
      msg.style.color = "green";
      btn.insertAdjacentElement("afterend", msg);
    }
    msg.textContent = "Copied!";
    msg.style.opacity = 1;
    setTimeout(() => {
      msg.style.transition = "opacity 0.5s";
      msg.style.opacity = 0;
    }, 1500);
  }

  document.getElementById("copyLink").onclick = e => copyText(shareLink, e.target);
  copyShortLinkButton.onclick = e => copyText(shortLink, e.target);
  document.getElementById("copyEmbed").onclick = e => copyText(embedCode, e.target);

  shortenPzButton.onclick = async () => {
    if (!canUsePzShortener) return;
    const longUrl = shareLink.value.trim();
    if (!longUrl) {
      shortenerStatus.textContent = "Please generate a link first.";
      shortenerStatus.classList.add("error");
      return;
    }

    shortenPzButton.disabled = true;
    shortenerStatus.classList.remove("error");
    shortenerStatus.textContent = "Creating short link...";
    try {
      const response = await fetch(PZ_SHORTENER_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: longUrl })
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data || typeof data.short_url !== "string") {
        throw new Error((data && data.error) || `Request failed (${response.status})`);
      }
      shortLink.value = data.short_url;
      shortLinkContainer.classList.remove("hidden");
      shortenerStatus.textContent = "";
    } catch (err) {
      shortenerStatus.textContent = `Could not create short link: ${err.message}`;
      shortenerStatus.classList.add("error");
    } finally {
      shortenPzButton.disabled = false;
    }
  };

  ["dragenter", "dragover", "dragleave", "drop"].forEach(eventName => {
    dropZone.addEventListener(eventName, e => e.preventDefault());
    document.body.addEventListener(eventName, e => e.preventDefault());
  });

  ["dragenter", "dragover"].forEach(eventName => {
    dropZone.addEventListener(eventName, () => dropZone.classList.add("dragover"));
  });

  ["dragleave", "drop"].forEach(eventName => {
    dropZone.addEventListener(eventName, () => dropZone.classList.remove("dragover"));
  });

  dropZone.addEventListener("drop", async e => {
    const file = e.dataTransfer.files[0];
    if (!file) return;
    fileInput.files = e.dataTransfer.files;
    await loadPuzzleFile(file);
  });

  primaryPickr = createColorPicker(primaryColorEl, DEFAULT_PREFS.primaryColor, (_color, instance) => {
    savePrefs();
    instance.hide();
  });
  secondaryPickr = createColorPicker(secondaryColorEl, DEFAULT_PREFS.secondaryColor, (_color, instance) => {
    savePrefs();
    instance.hide();
  });
  cellPickr = createColorPicker(cellColorPicker, "#ffffff", (color, instance) => {
    if (!color) return;
    applyColorToActiveCell(color.toHEXA().toString());
    instance.hide();
  });

  loadPrefs();
  colorHistory = loadColorHistory();
  if (colorHistory.length === 0) {
    colorHistory = [DEFAULT_PREFS.primaryColor, DEFAULT_PREFS.secondaryColor];
  }
  renderColorHistory();
  loadPuzzleFromFragment();
  window.addEventListener("hashchange", loadPuzzleFromFragment);
})();
