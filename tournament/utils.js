/**
 * Tournament HTML Escaping & Rendering Utilities
 *
 * Provides an auto-escaping `html` tagged template literal so all interpolated
 * values are HTML-escaped by default unless explicitly created via `html`...``.
 */
(function (global) {
    'use strict';

    const SAFE_HTML_BRAND = Symbol.for('crossword.tournament.SafeHtml');

    class SafeHtml {
        constructor(value) {
            this.value = value;
            this[SAFE_HTML_BRAND] = true;
        }
        toString() {
            return this.value;
        }
    }

    /**
     * Escapes characters that have special meaning in HTML element content
     * and single- or double-quoted HTML attributes.
     *
     * @param {*} value
     * @returns {string}
     */
    function escapeHtml(value) {
        if (value === null || value === undefined) return '';
        return String(value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function renderValue(value) {
        if (value === null || value === undefined || value === false) return '';
        if (value instanceof SafeHtml || value[SAFE_HTML_BRAND] === true) {
            return value.value;
        }
        if (Array.isArray(value)) {
            return value.map(renderValue).join('');
        }
        return escapeHtml(value);
    }

    /**
     * Tagged template literal that escapes every interpolated expression
     * unless it is itself a SafeHtml fragment produced by `html`...``.
     *
     * @param {TemplateStringsArray} strings
     * @param {...*} values
     * @returns {SafeHtml}
     */
    function html(strings, ...values) {
        let out = '';
        for (let i = 0; i < strings.length; i++) {
            out += strings[i];
            if (i < values.length) {
                out += renderValue(values[i]);
            }
        }
        return new SafeHtml(out);
    }

    /**
     * Safely formats a serialized submittedGrid string into monospace HTML.
     * Any unexpected characters are escaped via `html`.
     *
     * @param {string} gridStr - Flat string of grid cells.
     * @param {number} width - Grid width.
     * @param {number} height - Grid height.
     * @returns {SafeHtml}
     */
    function formatSubmittedGrid(gridStr, width, height) {
        const w = Math.min(Math.max(0, parseInt(width, 10) || 0), 100);
        const h = Math.min(Math.max(0, parseInt(height, 10) || 0), 100);
        if (!gridStr || typeof gridStr !== 'string' || !w || !h) return html``;

        const rows = [];
        for (let r = 0; r < h; r++) {
            const rowStr = gridStr.slice(r * w, (r + 1) * w);
            const cells = [];
            for (let c = 0; c < rowStr.length; c++) {
                const ch = rowStr[c] || '.';
                if (ch === '.') {
                    cells.push(html`<span class="g-block">.</span>`);
                } else if (ch === '_') {
                    cells.push(html`<span class="g-blank">_</span>`);
                } else if (ch === '*') {
                    cells.push(html`<span class="g-rebus">*</span>`);
                } else if (ch >= 'a' && ch <= 'z') {
                    cells.push(html`<span class="g-wrong">${ch.toUpperCase()}</span>`);
                } else {
                    cells.push(ch);
                }
            }
            rows.push(html`${cells}${r < h - 1 ? '\n' : ''}`);
        }
        return html`${rows}`;
    }

    /**
     * Renders an error message into a container using textContent (no HTML parsing).
     *
     * @param {HTMLElement} container
     * @param {string|Error} error
     */
    function renderError(container, error) {
        if (!container) return;
        const p = document.createElement('p');
        p.className = 'error';
        p.textContent = typeof error === 'string' ? error : (error && error.message) || 'An unknown error occurred';
        container.replaceChildren(p);
    }

    /**
     * Safely encodes a value as a CSV cell:
     * - Keeps finite numbers numeric so spreadsheets can sort/sum them.
     * - Neutralizes leading spreadsheet formula characters (=, +, -, @, tab, CR).
     * - Escapes double quotes and wraps string cells in quotes.
     *
     * @param {*} value
     * @returns {string}
     */
    function csvCell(value) {
        if (value === null || value === undefined) return '""';
        if (typeof value === 'number') {
            return Number.isFinite(value) ? String(value) : '""';
        }
        let str = String(value);
        if (/^[=+\-@\t\r]/.test(str)) {
            str = "'" + str;
        }
        return '"' + str.replace(/"/g, '""') + '"';
    }

    global.TournamentUtils = {
        escapeHtml,
        html,
        formatSubmittedGrid,
        renderError,
        csvCell,
    };
})(window);
