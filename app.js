
import init, { analyze } from "./pkg/atcoder_writer_analysis.js";

// DOM
const usernameInput = document.getElementById("username");
const recentContestsInput = document.getElementById("recentContests");
const analyzeButton = document.getElementById("analyzeButton");
const status = document.getElementById("status");

const resultsSection = document.getElementById("resultsSection");
const resultTable = document.getElementById("resultTable");
const resultSummary = document.getElementById("resultSummary");

const minContestsInput = document.getElementById("minContests");

const writerDetailSection = document.getElementById("writerDetailSection");
const writerDetailTitle = document.getElementById("writerDetailTitle");
const writerDetailSummary = document.getElementById("writerDetailSummary");
const writerContestTable = document.getElementById("writerContestTable");
const closeWriterDetailButton = document.getElementById("closeDetailButton");

// 公開CSV
const WRITERS_URL =
    "https://raw.githubusercontent.com/PQAlgo/atcoder-writer-analysis/main/writers.csv";

// 状態
let writersCsv = "";
let allResults = [];
let allContestRows = [];
let ratingHistory = [];
let algoHistory = [];

let isInitialized = false;
let isAnalyzing = false;
let hasLoadedHistory = false;

// ソート状態
let currentSort = "winRate";
let sortDescending = true;

// 数値表示
function formatNumber(value) {
    const number = Number(value);

    if (!Number.isFinite(number)) {
        return "-";
    }

    return number.toFixed(2);
}

// レート増減表示
function formatRatingChange(value) {
    if (value === null || value === undefined) {
        return "-";
    }

    const number = Number(value);

    if (!Number.isFinite(number)) {
        return "-";
    }

    return number > 0 ? `+${number}` : String(number);
}

// CSVパーサー
function parseCSV(text) {
    const rows = [];
    let row = [];
    let cell = "";
    let quoted = false;

    for (let i = 0; i < text.length; i++) {
        const char = text[i];
        const next = text[i + 1];

        if (char === '"') {
            if (quoted && next === '"') {
                cell += '"';
                i++;
            } else {
                quoted = !quoted;
            }
        } else if (char === "," && !quoted) {
            row.push(cell);
            cell = "";
        } else if (
            (char === "\n" || char === "\r") &&
            !quoted
        ) {
            if (char === "\r" && next === "\n") {
                i++;
            }

            row.push(cell);
            cell = "";

            if (row.some((value) => value.trim() !== "")) {
                rows.push(row);
            }

            row = [];
        } else {
            cell += char;
        }
    }

    row.push(cell);

    if (row.some((value) => value.trim() !== "")) {
        rows.push(row);
    }

    if (rows.length === 0) {
        return [];
    }

    const headers = rows[0].map((value) =>
        value.trim().replace(/^\uFEFF/, "")
    );

    return rows.slice(1).map((values) => {
        const object = {};

        headers.forEach((header, index) => {
            object[header] = (values[index] ?? "").trim();
        });

        return object;
    });
}

// コンテストIDの正規化
function getContestId(value) {
    if (!value) {
        return "";
    }

    let id = String(value).trim().toLowerCase();

    id = id.replace(/^https?:\/\//, "");
    id = id.split("/")[0];
    id = id.split("?")[0];
    id = id.split("#")[0];
    id = id.split(".")[0];

    return id;
}

// レート増減
function getRatingChange(historyItem) {
    if (!historyItem) {
        return null;
    }

    const oldRating = Number(historyItem.OldRating);
    const newRating = Number(historyItem.NewRating);

    if (
        historyItem.OldRating === null ||
        historyItem.OldRating === undefined ||
        historyItem.NewRating === null ||
        historyItem.NewRating === undefined ||
        !Number.isFinite(oldRating) ||
        !Number.isFinite(newRating)
    ) {
        return null;
    }

    return newRating - oldRating;
}

// 全コンテスト一覧を構築
function buildContestRows(csvText, history) {
    const contests = parseCSV(csvText);
    const historyMap = new Map();

    for (const item of history) {
        const id = getContestId(item.ContestScreenName);

        if (!id) {
            continue;
        }

        historyMap.set(id, item);
    }

    const rows = contests.map((contest, index) => {
        const id = getContestId(contest.contest_id);
        const historyItem = historyMap.get(id);

        const writers = (contest.writers || "")
            .split(/[,;]/)
            .map((writer) => writer.trim())
            .filter(Boolean);

        return {
            id,
            name: contest.contest_name || id,
            writers,
            ratingChange: getRatingChange(historyItem),
            endTime: historyItem?.EndTime ?? null,
            csvIndex: index,
        };
    });

    rows.sort((a, b) => {
        if (a.endTime && b.endTime) {
            return new Date(b.endTime) - new Date(a.endTime);
        }

        if (a.endTime) return -1;
        if (b.endTime) return 1;

        return a.csvIndex - b.csvIndex;
    });

    return rows;
}

// Writerの詳細表示
function renderWriterDetails(writer) {
    const contests = allContestRows.filter((contest) =>
        contest.writers.includes(writer)
    );

    writerDetailTitle.textContent = `${writer} の参加コンテスト`;
    writerDetailSummary.textContent =
        `登録コンテスト数: ${contests.length}`;

    writerContestTable.replaceChildren();

    for (const contest of contests) {
        const tr = document.createElement("tr");

        const contestCell = document.createElement("td");
        const link = document.createElement("a");

        link.href =
            `https://atcoder.jp/contests/${encodeURIComponent(contest.id)}`;
        link.textContent = contest.name;
        link.target = "_blank";
        link.rel = "noopener noreferrer";

        contestCell.appendChild(link);

        const idCell = document.createElement("td");
        idCell.textContent = contest.id || "-";

        const ratingCell = document.createElement("td");
        ratingCell.textContent = formatRatingChange(contest.ratingChange);

        tr.append(contestCell, idCell, ratingCell);
        writerContestTable.appendChild(tr);
    }

    writerDetailSection.hidden = false;

    writerDetailSection.scrollIntoView({
        behavior: "smooth",
        block: "start",
    });
}

// 分析結果の並び替え
function getSortedResults() {
    const minContests = Math.max(
        0,
        Number(minContestsInput.value) || 0
    );

    const filtered = allResults.filter((row) =>
        Number(row.contest_count) >= minContests
    );

    const sorted = [...filtered];

    const keys = {
        count: "contest_count",
        wins: "gain_count",
        winRate: "win_rate_percent",
        average: "average_delta",
        total: "total_delta",
    };

    const key = keys[currentSort];

    sorted.sort((a, b) => {
        const diff = Number(a[key]) - Number(b[key]);

        return sortDescending ? -diff : diff;
    });

    return sorted;
}

// ソートボタンの表示更新
function updateSortButtons() {
    document.querySelectorAll(".sort-button").forEach((button) => {
        const isActive = button.dataset.sort === currentSort;

        button.classList.toggle("active", isActive);

        button.classList.toggle(
            "ascending",
            isActive && !sortDescending
        );

        button.setAttribute(
            "aria-sort",
            isActive
                ? (sortDescending ? "descending" : "ascending")
                : "none"
        );
    });
}

// 分析結果の描画
function renderResults() {
    const sorted = getSortedResults();

    resultTable.replaceChildren();

    for (const row of sorted) {
        const contestCount = Number(row.contest_count) || 0;
        const winCount = Number(row.gain_count) || 0;
        const winRate = Number(row.win_rate_percent);

        const tr = document.createElement("tr");

        const writerCell = document.createElement("td");
        const writerButton = document.createElement("button");

        writerButton.textContent = row.writer;
        writerButton.className = "writer-button";
        writerButton.type = "button";

        writerButton.addEventListener("click", () => {
            renderWriterDetails(row.writer);
        });

        writerCell.appendChild(writerButton);

        const countCell = document.createElement("td");
        countCell.textContent = String(contestCount);

        const winCountCell = document.createElement("td");
        winCountCell.textContent = String(winCount);

        const winRateCell = document.createElement("td");
        winRateCell.textContent = Number.isFinite(winRate)
            ? `${formatNumber(winRate)}%`
            : "-";

        const averageCell = document.createElement("td");
        averageCell.textContent = formatNumber(row.average_delta);

        const totalCell = document.createElement("td");
        totalCell.textContent = formatNumber(row.total_delta);

        tr.append(
            writerCell,
            countCell,
            winCountCell,
            winRateCell,
            averageCell,
            totalCell
        );

        resultTable.appendChild(tr);
    }

    resultSummary.textContent =
        `表示件数: ${sorted.length} / 全Writer数: ${allResults.length}`;

    updateSortButtons();

    resultsSection.hidden = false;
}

// 保持済みの履歴から分析
function analyzeHistory() {
    const recentLimit = Math.max(
        0,
        Math.floor(Number(recentContestsInput.value) || 0)
    );

    // 直近N件。0なら全件
    const selectedHistory =
        recentLimit === 0
            ? algoHistory
            : algoHistory.slice(-recentLimit);

    status.textContent =
        `分析中...（対象コンテスト数: ${selectedHistory.length}）`;

    // Rust/WASMで分析
    const resultJson = analyze(
        JSON.stringify(selectedHistory),
        writersCsv
    );

    allResults = JSON.parse(resultJson);

    if (!Array.isArray(allResults)) {
        throw new Error("分析結果の形式が不正です");
    }

    renderResults();

    status.textContent =
        `分析完了（対象コンテスト数: ${selectedHistory.length}）`;
}

// 初期化
async function initialize() {
    analyzeButton.disabled = true;
    status.textContent = "初期化中...";

    try {
        await init();

        const response = await fetch(WRITERS_URL, {
            cache: "no-cache",
        });

        if (!response.ok) {
            throw new Error(
                `writers.csv の取得に失敗しました (${response.status})`
            );
        }

        writersCsv = await response.text();

        if (!writersCsv.trim()) {
            throw new Error("writers.csv が空です");
        }

        const contests = parseCSV(writersCsv);

        if (
            contests.length === 0 ||
            !("contest_id" in contests[0]) ||
            !("writers" in contests[0])
        ) {
            throw new Error("writers.csv の形式が不正です");
        }

        isInitialized = true;
        analyzeButton.disabled = false;

        status.textContent = "準備完了";
    } catch (error) {
        console.error(error);

        isInitialized = false;
        analyzeButton.disabled = true;

        status.textContent =
            `初期化エラー: ${error.message}`;
    }
}

// 全履歴を取得して分析
async function runAnalysis() {
    if (!isInitialized) {
        status.textContent = "初期化が完了していません";
        return;
    }

    if (isAnalyzing) {
        return;
    }

    const username = usernameInput.value.trim();

    if (!username) {
        status.textContent = "AtCoderユーザー名を入力してください";
        return;
    }

    if (!/^[a-zA-Z0-9_-]+$/.test(username)) {
        status.textContent = "ユーザー名の形式を確認してください";
        return;
    }

    isAnalyzing = true;
    analyzeButton.disabled = true;

    resultsSection.hidden = true;
    writerDetailSection.hidden = true;

    hasLoadedHistory = false;

    try {
        status.textContent = "レート履歴を取得中...";

        const url =
            `https://kenkoooo.com/atcoder/proxy/users/${encodeURIComponent(username)}/history/json`;

        const response = await fetch(url);

        if (!response.ok) {
            throw new Error(
                `レート履歴の取得に失敗しました (${response.status})`
            );
        }

        ratingHistory = await response.json();

        if (!Array.isArray(ratingHistory)) {
            throw new Error("レート履歴の形式が不正です");
        }

        // Writer分析用: ratedコンテストのみ、AHCは除外
        algoHistory = ratingHistory
            .filter((item) => item.IsRated === true)
            .filter((item) => {
                const id = getContestId(item.ContestScreenName);
                return id && !id.startsWith("ahc");
            })
            .sort((a, b) => {
                return new Date(a.EndTime) - new Date(b.EndTime);
            });

        // 詳細表示用。全履歴を使用
        allContestRows = buildContestRows(writersCsv, ratingHistory);

        hasLoadedHistory = true;

        // 現在の設定で分析
        analyzeHistory();
    } catch (error) {
        console.error(error);

        hasLoadedHistory = false;
        status.textContent = `エラー: ${error.message}`;
    } finally {
        isAnalyzing = false;
        analyzeButton.disabled = !isInitialized;
    }
}

// イベント

// 分析ボタン
analyzeButton.addEventListener("click", runAnalysis);

// 直近コンテスト数の変更
recentContestsInput.addEventListener("input", () => {
    if (!hasLoadedHistory || isAnalyzing) {
        return;
    }

    try {
        analyzeHistory();
    } catch (error) {
        console.error(error);
        status.textContent = `エラー: ${error.message}`;
    }
});

// 最低コンテスト数
minContestsInput.addEventListener("input", () => {
    if (allResults.length > 0) {
        renderResults();
    }
});

// 表の見出しクリックでソート
document.querySelectorAll(".sort-button").forEach((button) => {
    button.addEventListener("click", () => {
        const sort = button.dataset.sort;

        if (currentSort === sort) {
            sortDescending = !sortDescending;
        } else {
            currentSort = sort;
            sortDescending = true;
        }

        renderResults();
    });
});

// Writer詳細を閉じる
closeWriterDetailButton.addEventListener("click", () => {
    writerDetailSection.hidden = true;
});

// 起動
initialize();
