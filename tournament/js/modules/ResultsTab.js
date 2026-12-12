import { SCORES_COLLECTION } from './Constants.js';
import { html, renderError, csvCell } from './Utils.js';

/**
 * Renders the Recent Results tab.
 * @param {HTMLElement} container - The container to render into.
 * @param {firebase.firestore.Firestore} db - The Firestore database instance.
 */
export async function renderResultsTab(container, db) {
    try {
        const querySnapshot = await db.collection(SCORES_COLLECTION)
            .orderBy('submittedAt', 'desc')
            .limit(150)
            .get();

        const results = [];
        const rows = [];

        querySnapshot.forEach(doc => {
            const data = doc.data();
            results.push(data);
            rows.push(html`
                <tr>
                    <td>
                        <strong>${data.solverName}</strong><br>
                        <small>${data.submittedAt?.toDate().toLocaleString() || 'N/A'}</small>
                    </td>
                    <td>${data.division}</td>
                    <td>#${data.puzzleNumber}: ${data.puzzleName}</td>
                    <td><strong class="score-cell">${data.totalScore}</strong></td>
                    <td>${data.correctWords}/${data.totalWords}</td>
                    <td>${Math.floor(data.timeTaken/60)}m ${data.timeTaken%60}s</td>
                </tr>
            `);
        });

        container.innerHTML = html`
            <div class="admin-section-header">
                <h2>Recent Results</h2>
                <button id="exportResultsBtn" class="secondary-btn btn-sm">Export CSV</button>
            </div>
            <div class="admin-card" style="padding:0">
                <table class="results-table">
                    <thead>
                        <tr>
                            <th>Solver</th>
                            <th>Division</th>
                            <th>Puzzle</th>
                            <th>Score</th>
                            <th>Correct</th>
                            <th>Time</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${results.length === 0 ? html`<tr><td colspan="6" class="empty-state">No results found.</td></tr>` : rows}
                    </tbody>
                </table>
            </div>
        `;

        container.querySelector('#exportResultsBtn').onclick = () => {
            const headers = ['Solver', 'Division', 'Puzzle ID', 'Puzzle Name', 'Score', 'Correct', 'Total', 'Time', 'Submitted'];
            const csvRows = [headers.map(csvCell).join(',')];
            
            results.forEach(r => {
                const row = [
                    csvCell(r.solverName || ''),
                    csvCell(r.division || ''),
                    csvCell(r.puzzleId || ''),
                    csvCell(r.puzzleName || ''),
                    csvCell(r.totalScore),
                    csvCell(r.correctWords),
                    csvCell(r.totalWords),
                    csvCell(r.timeTaken),
                    csvCell(r.submittedAt?.toDate().toISOString() || '')
                ];
                csvRows.push(row.join(','));
            });

            const csvContent = csvRows.join('\n') + '\n';
            const blob = new Blob(["\uFEFF", csvContent], { type: 'text/csv;charset=utf-8;' });
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = 'results.csv';
            a.click();
            window.URL.revokeObjectURL(url);
        };
    } catch (e) {
        renderError(container, e);
    }
}
