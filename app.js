
import init, { analyze } from "./pkg/atcoder_writer_analysis.js";

// DOM
const usernameInput = document.getElementById("username");
const recentContestsInput = document.getElementById("recentContests");

const analyzeButton = document.getElementById("analyzeButton");
const statusText = document.getElementById("status");

const resultsSection = document.getElementById("resultsSection");
const resultTable = document.getElementById("resultTable");
const resultSummary = document.getElementById("resultSummary");

const minContestsInput = document.getElementById("minContests");
const sortBySelect = document.getElementById("sortBy");

// CSV
const WRITERS_URL =
    "https://raw.githubusercontent.com/PQAlgo/atcoder-writer-analysis/main/writers.csv";

let allResults = [];
let filteredResults = [];
let wasmInitialized = false;

// HTMLエスケープ
function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (char) => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
    })[char]);
}

// 数値表示
function formatNumber(value) {
    return Number(value).toFixed(2);
}

// CSV取得
async function fetchText(url) {
    const response = await fetch(url);

    if (!response.ok) {
        throw new Error(
            `データ取得に失敗しました（HTTP ${response.status}）`
        );
    }

    return await response.text();
}

// レート履歴取得
async function fetchRatingHistory(username) {
    const url =
        `https://kenkoooo.com/atcoder/proxy/users/${encodeURIComponent(username)}/history/json`;

    const response = await fetch(url);

    if (!response.ok) {
        throw new Error(
            `レート履歴の取得に失敗しました: HTTP ${response.status}`
        );
    }

    const data = await response.json();

    if (!Array.isArray(data)) {
        throw new Error(
            "レート履歴の形式が配列ではありません: " +
            JSON.stringify(data)
        );
    }

    return data;
}

// 結果表示
function renderResults() {
    const minContests = Math.max(
        1,
        Math.floor(Number(minContestsInput.value) || 1)
    );

    const sortBy = sortBySelect.value;

    // 最低コンテスト数で絞り込み
    filteredResults = allResults.filter(
        (row) => row.contest_count >= minContests
    );

    // 並び替え
    const sortKeys = {
        average: "average_delta",
        lossRate: "loss_rate_percent",
        count: "contest_count",
        total: "total_delta",
    };

    const key = sortKeys[sortBy];

    const descending =
        sortBy === "lossRate" || sortBy === "count";

    filteredResults.sort((a, b) => {
        const difference = a[key] - b[key];
        return descending ? -difference : difference;
    });

    // テーブル更新
    resultTable.innerHTML = "";

    for (const row of filteredResults) {
        const tr = document.createElement("tr");

        tr.innerHTML = `
            <td>${escapeHtml(row.writer)}</td>
            <td>${row.contest_count}</td>
            <td>${row.loss_count}</td>
            <td>${formatNumber(row.loss_rate_percent)}%</td>
            <td>${formatNumber(row.average_delta)}</td>
            <td>${row.total_delta}</td>
        `;

        resultTable.appendChild(tr);
    }

    resultSummary.textContent =
        `${filteredResults.length}人を表示中（全${allResults.length}人）`;
}

// 分析ボタン
analyzeButton.addEventListener("click", async () => {
    const username = usernameInput.value.trim();

    if (!username) {
        statusText.textContent =
            "AtCoderユーザー名を入力してください。";
        return;
    }

    const rawLimit = Number(recentContestsInput.value);

    if (!Number.isInteger(rawLimit) || rawLimit < 0) {
        statusText.textContent =
            "コンテスト数は0以上の整数を入力してください。";
        return;
    }

    try {
        analyzeButton.disabled = true;
        resultsSection.hidden = true;
        allResults = [];

        statusText.textContent =
            "レート履歴を取得しています…";

        // レート履歴とWriter情報を取得
        const [ratingHistory, writersText] = await Promise.all([
            fetchRatingHistory(username),
            fetchText(WRITERS_URL),
        ]);

        if (ratingHistory.length === 0) {
            throw new Error(
                "レート履歴がありません。ユーザー名を確認してください。"
            );
        }

        // Ratedコンテストのみ抽出
        const ratedHistory = ratingHistory.filter(
            (item) => item.IsRated === true
        );

        if (ratedHistory.length === 0) {
            throw new Error(
                "Ratedコンテストの履歴がありません。"
            );
        }

        // 開催日時の新しい順に並べる
        const sortedHistory = [...ratedHistory].sort(
            (a, b) => {
                const dateA = new Date(a.EndedAt).getTime();
                const dateB = new Date(b.EndedAt).getTime();

                return dateB - dateA;
            }
        );

        // 直近N回に制限
        // 0なら全期間
        const selectedHistory =
            rawLimit === 0
                ? sortedHistory
                : sortedHistory.slice(0, rawLimit);

        console.log(
            "対象コンテスト:",
            selectedHistory.map(
                (item) => item.ContestScreenName
            )
        );

        statusText.textContent =
            "Rustで分析しています…";

        // WebAssembly初期化
        if (!wasmInitialized) {
            await init();
            wasmInitialized = true;
        }

        // Rustで集計
        const resultJson = analyze(
            JSON.stringify(selectedHistory),
            writersText
        );

        allResults = JSON.parse(resultJson);

        if (allResults.length === 0) {
            statusText.textContent =
                "一致するコンテストがありません。";
            return;
        }

        // 初期の最低コンテスト数
        const maxContests = Math.max(
            ...allResults.map((row) => row.contest_count)
        );

        minContestsInput.max = String(maxContests);

        minContestsInput.value = String(
            Math.min(10, maxContests)
        );

        // 結果表示
        resultsSection.hidden = false;

        statusText.textContent =
            `${username} の分析が完了しました。` +
            `（Rated ${selectedHistory.length} 回を対象）`;

        renderResults();

    } catch (error) {
        console.error(error);

        statusText.textContent =
            `エラー: ${error.message ?? error}`;

    } finally {
        analyzeButton.disabled = false;
    }
});

// 最低コンテスト数変更
minContestsInput.addEventListener("input", () => {
    if (allResults.length > 0) {
        renderResults();
    }
});

// 並び替え変更
sortBySelect.addEventListener("change", () => {
    if (allResults.length > 0) {
        renderResults();
    }
});
