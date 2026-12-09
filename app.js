
import init, { analyze } from "./pkg/atcoder_writer_analysis.js";

const usernameInput = document.getElementById("username");
const analyzeButton = document.getElementById("analyzeButton");
const statusText = document.getElementById("status");
const resultsSection = document.getElementById("resultsSection");
const resultTable = document.getElementById("resultTable");
const resultSummary = document.getElementById("resultSummary");
const minContestsInput = document.getElementById("minContests");
const sortBySelect = document.getElementById("sortBy");
const downloadButton = document.getElementById("downloadButton");

const WRITERS_URL =
    "https://raw.githubusercontent.com/PQAlgo/atcoder-writer-analysis/main/writers.csv";

const RATING_API_URL =
    "https://kenkoooo.com/atcoder/proxy/users/";

let allResults = [];
let filteredResults = [];

let wasmInitialized = false;

function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (char) => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
    })[char]);
}

function formatNumber(value) {
    return Number(value).toFixed(2);
}

async function fetchJson(url) {
    const response = await fetch(url);

    if (!response.ok) {
        throw new Error(`データ取得に失敗しました（HTTP ${response.status}）`);
    }

    return await response.json();
}

async function fetchText(url) {
    const response = await fetch(url);

    if (!response.ok) {
        throw new Error(`データ取得に失敗しました（HTTP ${response.status}）`);
    }

    return await response.text();
}

async function fetchRatingHistory(username) {
    const url =
        `${RATING_API_URL}${encodeURIComponent(username)}/history/json`;

    const data = await fetchJson(url);

    if (!Array.isArray(data)) {
        throw new Error("レート履歴の形式が正しくありません。");
    }

    return data;
}

function renderResults() {
    const minContests = Math.max(1, Number(minContestsInput.value) || 1);
    const sortBy = sortBySelect.value;

    filteredResults = allResults.filter(
        (row) => row.contest_count >= minContests
    );

    const sortKeys = {
        average: "average_delta",
        lossRate: "loss_rate_percent",
        count: "contest_count",
        total: "total_delta",
    };

    const key = sortKeys[sortBy];
    const descending = sortBy === "lossRate" || sortBy === "count";

    filteredResults.sort((a, b) => {
        const difference = a[key] - b[key];
        return descending ? -difference : difference;
    });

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

analyzeButton.addEventListener("click", async () => {
    const username = usernameInput.value.trim();

    if (!username) {
        statusText.textContent = "AtCoderユーザー名を入力してください。";
        return;
    }

    try {
        analyzeButton.disabled = true;
        resultsSection.hidden = true;

        statusText.textContent = "レート履歴を取得しています…";

        // ユーザーのレート履歴とWriter情報を取得
        const [ratingHistory, writersText] = await Promise.all([
            fetchRatingHistory(username),
            fetchText(WRITERS_URL),
        ]);

        if (ratingHistory.length === 0) {
            throw new Error(
                "レート履歴が見つかりません。ユーザー名を確認してください。"
            );
        }

        statusText.textContent = "分析しています…";

        // WebAssemblyを初期化
        if (!wasmInitialized) {
            await init();
            wasmInitialized = true;
        }

        // Rust側で集計
        const resultJson = analyze(
            JSON.stringify(ratingHistory),
            writersText
        );

        allResults = JSON.parse(resultJson);

        if (allResults.length === 0) {
            statusText.textContent =
                "一致するコンテストがありません。";
            return;
        }

        const maxContests = Math.max(
            ...allResults.map((row) => row.contest_count)
        );

        minContestsInput.max = String(maxContests);
        minContestsInput.value = String(Math.min(10, maxContests));

        resultsSection.hidden = false;
        statusText.textContent =
            `${username} の分析が完了しました。`;

        renderResults();

    } catch (error) {
        console.error(error);

        statusText.textContent =
            `エラー: ${error.message ?? error}`;

    } finally {
        analyzeButton.disabled = false;
    }
});

minContestsInput.addEventListener("input", () => {
    if (allResults.length > 0) {
        renderResults();
    }
});

sortBySelect.addEventListener("change", () => {
    if (allResults.length > 0) {
        renderResults();
    }
});

downloadButton.addEventListener("click", () => {
    const headers = [
        "Writer",
        "Contest",
        "Loss",
        "Gain",
        "Unchanged",
        "Loss率 (%)",
        "平均変化",
        "合計変化",
    ];

    const rows = filteredResults.map((row) => [
        row.writer,
        row.contest_count,
        row.loss_count,
        row.gain_count,
        row.unchanged_count,
        row.loss_rate_percent,
        row.average_delta,
        row.total_delta,
    ]);

    const csvCell = (value) => {
        const text = String(value);
        return `"${text.replaceAll('"', '""')}"`;
    };

    const csv = [headers, ...rows]
        .map((row) => row.map(csvCell).join(","))
        .join("\r\n");

    const blob = new Blob(["\uFEFF", csv], {
        type: "text/csv;charset=utf-8;",
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = "writer_rating_analysis.csv";
    link.click();

    URL.revokeObjectURL(url);
});
