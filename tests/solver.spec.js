import { test, expect } from '@playwright/test';

test.describe('HTML5 Crossword Solver', () => {
  test('should load a JPZ puzzle successfully', async ({ page }) => {
    // Load FM.jpz
    await page.goto('/index.html?file=sample_puzzles/FM.jpz');

    // Wait for the SVG puzzle grid to load
    const grid = page.locator('#cw-puzzle-grid');
    await expect(grid).toBeVisible();

    // Check if cell rects are rendered
    const cells = page.locator('.cw-cell');
    await expect(cells.first()).toBeVisible();
    
    const count = await cells.count();
    expect(count).toBeGreaterThan(0);
  });

  test('should load an iPuz puzzle successfully', async ({ page }) => {
    // Load BB8.ipuz
    await page.goto('/index.html?file=sample_puzzles/BB8.ipuz');

    // Wait for the SVG puzzle grid to load
    const grid = page.locator('#cw-puzzle-grid');
    await expect(grid).toBeVisible();

    // Check if cell rects are rendered
    const cells = page.locator('.cw-cell');
    await expect(cells.first()).toBeVisible();
    
    const count = await cells.count();
    expect(count).toBeGreaterThan(0);
  });

  test('should allow user to select a cell and type letters', async ({ page }) => {
    // Load BB8.ipuz for interaction test
    await page.goto('/index.html?file=sample_puzzles/BB8.ipuz');

    // Wait for the SVG puzzle grid to load
    const grid = page.locator('#cw-puzzle-grid');
    await expect(grid).toBeVisible();

    // Close the automatically opened notepad modal if it appears
    const modalButton = page.locator('#modal-button');
    try {
      await modalButton.waitFor({ state: 'visible', timeout: 1000 });
      await modalButton.click();
    } catch (e) {
      // Modal did not appear within 1s, proceed
    }

    // Find the first active cell in the grid
    const cell = page.locator('rect.cw-cell').first();
    await expect(cell).toBeVisible();

    // Click to select the cell
    await cell.click();

    // Type a letter using page.keyboard
    await page.keyboard.type('X');

    // Verify that the cell has the letter 'X' drawn
    const letters = page.locator('text.cw-cell-letter');
    await expect(letters).toContainText(['X']);
  });

  test('should preserve safe inline formatting in JPZ clues', async ({ page }) => {
    await page.goto('/index.html?file=sample_puzzles/FM.jpz');

    await expect(page.locator('#cw-puzzle-grid')).toBeVisible();
    await expect(page.locator('.cw-clues-holder .cw-clue-text b', { hasText: 'not' })).toBeVisible();
    await expect(page.locator('.cw-clues-holder .cw-clue-text i', { hasText: 'FM' })).toBeVisible();
  });

  test('should sanitize XSS payloads in puzzle fields and URL config while keeping safe formatting', async ({ page }) => {
    const xssIpuz = {
      version: 'http://ipuz.org/v2',
      kind: ['http://ipuz.org/crossword#1'],
      title: 'Tom & Jerry <img src=x onerror="window.__xss=1">',
      author: 'A & B <script>window.__xss=2</script>',
      copyright: '© 2026 <svg onload="window.__xss=3">',
      notes: 'Note & details <img src=x onerror="window.__xss=4">',
      dimensions: { width: 2, height: 2 },
      puzzle: [[1, 2], [3, '#']],
      solution: [['A', 'B'], ['C', '#']],
      clues: {
        'Across & More <img src=x onerror="window.__xss=5">': [
          {
            number: '1<img src=x onerror="window.__xss=6">',
            clue: 'Has <i>italic</i>, <b>bold</b>, <span style="position:fixed">styled</span> &amp; <img src=x onerror="window.__xss=7">',
            cells: [[1, 1], [2, 1]]
          }
        ],
        Down: [
          ['1', 'Down clue with <i>italics</i>']
        ]
      }
    };

    await page.route('**/xss-test.ipuz', route =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(xssIpuz),
      })
    );

    const maliciousConfig = Buffer.from(
      JSON.stringify({ notepad_name: 'Notes <img src=x onerror="window.__xss=8">' })
    ).toString('base64');

    await page.goto(`/index.html?file=xss-test.ipuz&config=${encodeURIComponent(maliciousConfig)}`);

    await expect(page.locator('#cw-puzzle-grid')).toBeVisible();

    // Open Notepad modal to verify notepad_name and notes sanitization
    await page.locator('.cw-button-notepad').click();
    await expect(page.locator('.cw-modal')).toBeVisible();

    // Verify no XSS executed
    const xssTriggered = await page.evaluate(() => window.__xss);
    expect(xssTriggered).toBeUndefined();

    // Verify no injected img/script/svg tags inside header, clues, top bar, or modal
    await expect(page.locator('.cw-header img, .cw-header script, .cw-header svg')).toHaveCount(0);
    await expect(page.locator('.cw-clues-holder img, .cw-clues-holder script, .cw-clues-holder svg')).toHaveCount(0);
    await expect(page.locator('.cw-top-text img, .cw-top-text script, .cw-top-text svg')).toHaveCount(0);
    await expect(page.locator('.cw-modal img, .cw-modal script, .cw-modal svg')).toHaveCount(0);

    // Verify inline style attribute was stripped from <span> in clue text
    const styledSpan = page.locator('.cw-clues-holder .cw-clue-text span', { hasText: 'styled' });
    await expect(styledSpan).toBeVisible();
    expect(await styledSpan.getAttribute('style')).toBeNull();

    // Verify safe formatting and '&' entities render properly without double-escaping
    await expect(page.locator('.cw-header .cw-title')).toHaveText('Tom & Jerry');
    await expect(page.locator('.cw-clues-title').first()).toHaveText('Across & More');
    await expect(page.locator('.cw-clues-holder .cw-clue-text i', { hasText: 'italic' }).first()).toBeVisible();
    await expect(page.locator('.cw-clues-holder .cw-clue-text b', { hasText: 'bold' })).toBeVisible();
  });
});
