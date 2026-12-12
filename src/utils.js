/**
 * @file utils.js
 * @description General standalone utility functions and algorithms for the crossword solver.
 * 
 * What belongs here:
 * - Stateless, pure helper functions (like isCorrect).
 * - DOM/HTML formatting utilities (like escape, sanitize, etc., if extracted in the future).
 * - Data structure manipulation helpers that do not fit into specific domain models.
 */
export function isCorrect(entry, solution, strictRebus) {
  // if strictRebus and the string is alpha, the entry and solution must match
  if (strictRebus && /^[A-Za-z]+$/.test(solution)) {
    return entry == solution;
  }
  // if we have a rebus or non-alpha solution or no solution, accept anything
  else if (entry && (!solution || solution.length > 1 || /[^A-Za-z]/.test(solution))) {
    return true;
  }
  // otherwise, only mark as okay if we have an exact match
  else {
    return entry == solution;
  }
}

const ALLOWED_FORMATTING_TAGS = new Set(['I', 'B', 'SUP', 'SUB', 'SPAN']);
const STRIP_CONTENT_TAGS = new Set([
  'SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'NOSCRIPT', 'TEMPLATE'
]);
const SAFE_CLASS_RE = /^[a-zA-Z0-9 _-]+$/;
const SAFE_CELL_IMAGE_RE = /^data:image\/(png|jpe?g|gif|webp|bmp|avif);base64,[A-Za-z0-9+/=\s]+$/i;

/**
 * Validates that a cell background image URI is a safe base64-encoded raster data URI
 * (disallowing SVG, external URLs, and CSS/attribute breakout characters).
 */
export function sanitizeCellImage(uri) {
  if (typeof uri !== 'string') return null;
  const trimmed = uri.trim();
  if (!SAFE_CELL_IMAGE_RE.test(trimmed)) return null;
  return trimmed.replace(/\s+/g, '');
}

/**
 * Strictly escapes plain text for safe insertion into HTML content or quoted attributes.
 */
export function escapeText(string) {
  if (string === null || string === undefined) return '';
  return String(string)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function serializeSanitizedNode(node, allowFormatting) {
  if (node.nodeType === 3) {
    return escapeText(node.nodeValue);
  }
  if (node.nodeType !== 1) {
    return '';
  }
  const tag = node.tagName.toUpperCase();
  if (STRIP_CONTENT_TAGS.has(tag)) {
    return '';
  }
  let inner = '';
  for (const child of node.childNodes) {
    inner += serializeSanitizedNode(child, allowFormatting);
  }
  if (allowFormatting && ALLOWED_FORMATTING_TAGS.has(tag)) {
    const lower = tag.toLowerCase();
    const cls = node.getAttribute('class');
    if (cls && SAFE_CLASS_RE.test(cls)) {
      return `<${lower} class="${escapeText(cls)}">${inner}</${lower}>`;
    }
    return `<${lower}>${inner}</${lower}>`;
  }
  return inner;
}

function sanitizeHtml(string, allowFormatting) {
  if (string === null || string === undefined) return '';
  const str = String(string);
  if (!str) return '';
  if (typeof DOMParser === 'undefined') {
    return escapeText(str);
  }
  const doc = new DOMParser().parseFromString(str, 'text/html');
  let out = '';
  for (const child of doc.body.childNodes) {
    out += serializeSanitizedNode(child, allowFormatting);
  }
  return out;
}

/**
 * Idempotent sanitizer for plain-text puzzle fields (strips all HTML tags without
 * double-escaping existing HTML entities such as `&amp;`).
 */
export function escapePlain(string) {
  return sanitizeHtml(string, false);
}

/**
 * Idempotent sanitizer for clue/description strings: allows safe inline formatting tags
 * (<i>, <b>, <sup>, <sub>, <span> with safe class) and strips everything else.
 */
export function escape(string) {
  return sanitizeHtml(string, true);
}

const maxClueSizes = [
  [1080, 15],
  [1200, 17],
  [Infinity, 21],
];

export function resizeText(rootElement, nodeList) {
  const minSize = 7;
  const rootWidth = rootElement.width();
  const maxSize = maxClueSizes.find(bp => bp[0] > rootWidth)?.[1] ?? 24;
  const unit = 'px';

  for (let j = 0; j < nodeList.length; j++) {
    const el = nodeList[j];
    const parent = el.parentNode;
    let low = minSize;
    let high = maxSize;
    let best = minSize;

    // binary search for largest size that fits
    while (low <= high) {
      const mid = Math.ceil((low + high) / 2);
      el.style.fontSize = `${mid}${unit}`;

      const overflow = el.scrollHeight > parent.clientHeight ||
        el.scrollWidth > parent.clientWidth;

      if (overflow) {
        high = mid - 1;
      } else {
        best = mid;
        low = mid + 1;
      }
    }
    el.style.fontSize = `${best}${unit}`;
  }
}

