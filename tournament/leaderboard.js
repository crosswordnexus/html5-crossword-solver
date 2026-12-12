/**
 * Shared Leaderboard Logic
 * This file is used by both the Participant Solver and the Admin Dashboard.
 */

window.TournamentLeaderboard = {
    /**
     * Helper to format error messages and linkify Firebase index URLs.
     */
    formatError(error) {
        const { html } = window.TournamentUtils;
        const msg = typeof error === 'string' ? error : (error && error.message) || 'An unknown error occurred';
        const firebaseUrlRegex = /(https:\/\/console\.firebase\.google\.com\/[^\s"'<>]+)/g;
        const parts = msg.split(firebaseUrlRegex);
        return html`${parts.map((part, i) => {
            if (i % 2 === 1) {
                return html`<br><br><strong>Action Required:</strong> Click the link below and then click <strong>"Create Index"</strong> (or "Save") in the Firebase Console:<br><br><a href="${part}" target="_blank" rel="noopener noreferrer" style="color: #3498db; font-weight: bold; text-decoration: underline; word-break: break-all;">${part}</a>`;
            }
            return part;
        })}`;
    },

    /**
     * Renders a live leaderboard into the specified container.
     * @param onCellClick Callback function(uid, puzzleId, currentData)
     */
    async render(container, db, division, tournamentPuzzles = null, isMeCallback = null, onCellClick = null) {
        const { html } = window.TournamentUtils;
        container.innerHTML = html`<p>Loading standings for <strong>${division}</strong>...</p>`;

        // LIVE LISTENER: Aggregate scores into a grid
        return db.collection('scores')
            .where('division', '==', division)
            .onSnapshot((scoresSnapshot) => {
                const solverScores = {};
                const discoveredPuzzles = {};
                scoresSnapshot.forEach(doc => {
                    const data = doc.data();
                    if (data.puzzleId && !discoveredPuzzles[data.puzzleId]) {
                        discoveredPuzzles[data.puzzleId] = {
                            id: data.puzzleId,
                            puzzleNumber: data.puzzleNumber ?? 1,
                            name: data.puzzleName || `Puzzle ${data.puzzleNumber || ''}`
                        };
                    }
                    if (!solverScores[data.uid]) {
                        solverScores[data.uid] = {
                            uid: data.uid,
                            name: data.solverName,
                            totalScore: 0,
                            totalTime: 0,
                            puzzles: {}
                        };
                    }
                    solverScores[data.uid].totalScore += data.totalScore;
                    solverScores[data.uid].totalTime += data.timeTaken;
                    solverScores[data.uid].puzzles[data.puzzleId] = {
                        puzzleId: data.puzzleId,
                        puzzleName: data.puzzleName,
                        score: data.totalScore,
                        time: data.timeTaken,
                        correctWords: data.correctWords,
                        totalWords: data.totalWords,
                        isFullyCorrect: data.isFullyCorrect !== undefined ? data.isFullyCorrect : (data.correctWords === data.totalWords && data.totalWords > 0),
                        solverName: data.solverName,
                        submittedGrid: data.submittedGrid,
                        gridWidth: data.gridWidth,
                        gridHeight: data.gridHeight
                    };
                });

                const activePuzzles = (Array.isArray(tournamentPuzzles) && tournamentPuzzles.length > 0)
                    ? tournamentPuzzles
                    : Object.values(discoveredPuzzles).sort((a, b) => (a.puzzleNumber ?? 0) - (b.puzzleNumber ?? 0));

                const leaderboardData = Object.values(solverScores).sort((a, b) => {
                    if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
                    return a.totalTime - b.totalTime;
                });

                if (leaderboardData.length === 0) {
                    container.innerHTML = html`<p>No submissions for <strong>${division}</strong> yet.</p>`;
                    return;
                }

                // Generate Table with Dynamic Columns
                const rows = leaderboardData.map((entry, index) => {
                    const isMe = isMeCallback ? isMeCallback(entry) : false;
                    return html`
                        <tr class="${isMe ? 'current-user' : ''}">
                            <td class="rank">${index + 1}</td>
                            <td style="white-space: nowrap;">
                                ${isMe ? html`<strong>${entry.name} (You)</strong>` : entry.name}
                            </td>
                            <td class="score-cell">${entry.totalScore}</td>
                            ${activePuzzles.map(p => {
                                const pResult = entry.puzzles[p.id];
                                if (pResult) {
                                    const clickableClass = onCellClick ? 'score-cell-clickable cursor-pointer' : '';
                                    const cleanClass = pResult.isFullyCorrect ? 'clean-solve' : '';
                                    const wordRatio = (pResult.correctWords !== undefined && pResult.totalWords !== undefined)
                                        ? html`<div>${pResult.correctWords}/${pResult.totalWords}</div>`
                                        : '';
                                    return html`<td class="${clickableClass}" data-uid="${entry.uid}" data-pid="${p.id}" style="font-size: 0.85em; color: #666;">
                                                <div class="puzzle-score ${cleanClass}">${pResult.score}</div>
                                                <div>${Math.floor(pResult.time / 60)}m&nbsp;${pResult.time % 60}s</div>
                                                ${wordRatio}
                                            </td>`;
                                } else {
                                    const clickableClass = onCellClick ? 'score-cell-clickable cursor-pointer score-cell-empty' : '';
                                    return html`<td class="${clickableClass}" data-uid="${entry.uid}" data-pid="${p.id}" title="${onCellClick ? 'Click to enter score' : ''}" style="color: #bbb; text-align: center;">—</td>`;
                                }
                            })}
                            <td style="white-space: nowrap;">${Math.floor(entry.totalTime / 60)}m ${entry.totalTime % 60}s</td>
                        </tr>
                    `;
                });

                container.innerHTML = html`
                    <table class="leaderboard-table">
                        <thead>
                            <tr>
                                <th class="rank">Rank</th>
                                <th>Solver</th>
                                <th>Total Score</th>
                                ${activePuzzles.map(p => html`<th>P${p.puzzleNumber}</th>`)}
                                <th>Total Time</th>
                            </tr>
                        </thead>
                        <tbody id="leaderboard-body">
                            ${rows}
                        </tbody>
                    </table>
                `;

                // Add click listeners to cells if callback provided
                if (onCellClick) {
                    container.querySelectorAll('.score-cell-clickable').forEach(cell => {
                        cell.onclick = () => {
                            const uid = cell.dataset.uid;
                            const pid = cell.dataset.pid;
                            const entry = solverScores[uid];
                            const pMatch = activePuzzles.find(p => p.id === pid);
                            const pData = (entry && entry.puzzles[pid]) ? entry.puzzles[pid] : {
                                isNew: true,
                                puzzleId: pid,
                                puzzleName: pMatch ? (pMatch.name || `Puzzle ${pMatch.puzzleNumber}`) : '',
                                puzzleNumber: pMatch ? (pMatch.puzzleNumber ?? null) : null,
                                solverName: entry ? entry.name : '',
                                division: division,
                                score: '',
                                time: 0
                            };
                            onCellClick(uid, pid, pData);
                        };
                    });
                }

            }, (error) => {
                console.error('Leaderboard error:', error);
                container.innerHTML = html`<div class="error-message" style="display:block; text-align:left;">${this.formatError(error)}</div>`;
            });
    },

    /**
     * Exports leaderboard data for a division as a CSV download.
     */
    async exportCsv(db, division, tournamentPuzzles = null) {
        try {
            const scoresSnap = await db.collection('scores')
                .where('division', '==', division)
                .get();

            const solverScores = {};
            const discoveredPuzzles = {};
            scoresSnap.forEach(doc => {
                const data = doc.data();
                if (data.puzzleId && !discoveredPuzzles[data.puzzleId]) {
                    discoveredPuzzles[data.puzzleId] = {
                        id: data.puzzleId,
                        puzzleNumber: data.puzzleNumber ?? 1,
                        name: data.puzzleName || `Puzzle ${data.puzzleNumber || ''}`
                    };
                }
                if (!solverScores[data.uid]) {
                    solverScores[data.uid] = { 
                        name: data.solverName, 
                        totalScore: 0, 
                        totalTime: 0, 
                        puzzles: {} 
                    };
                }
                solverScores[data.uid].totalScore += data.totalScore;
                solverScores[data.uid].totalTime += data.timeTaken;
                solverScores[data.uid].puzzles[data.puzzleId] = data.totalScore;
            });

            const activePuzzles = (Array.isArray(tournamentPuzzles) && tournamentPuzzles.length > 0)
                ? tournamentPuzzles
                : Object.values(discoveredPuzzles).sort((a, b) => (a.puzzleNumber ?? 0) - (b.puzzleNumber ?? 0));

            const leaderboardData = Object.values(solverScores).sort((a, b) => {
                if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
                return a.totalTime - b.totalTime;
            });

            const { csvCell } = window.TournamentUtils;
            const headers = ['Solver Name', 'Total Score', 'Total Time (sec)', ...activePuzzles.map(p => `Puzzle ${p.puzzleNumber} Score`)];
            const csvRows = [headers.map(csvCell).join(',')];

            leaderboardData.forEach(entry => {
                const row = [
                    csvCell(entry.name || ''),
                    csvCell(entry.totalScore),
                    csvCell(entry.totalTime),
                    ...activePuzzles.map(p => csvCell(entry.puzzles[p.id] || 0))
                ];
                csvRows.push(row.join(','));
            });
            const csvContent = csvRows.join('\n') + '\n';

            const safeDivision = String(division || '').replace(/[^a-zA-Z0-9_-]/g, '_');
            const blob = new Blob(["\uFEFF", csvContent], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.setAttribute("href", url);
            link.setAttribute("download", `leaderboard_${safeDivision}_${new Date().toISOString().slice(0,10)}.csv`);
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(url);
        } catch (e) {
            console.error('Export error:', e);
            if (window.Toast) window.Toast.error('Export failed: ' + e.message);
        }
    }
};

