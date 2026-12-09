import init, { analyze } from "./pkg/atcoder_writer_analysis.js";

const ratingFile = document.getElementById("ratingFile");
const writersFile = document.getElementById("writersFile");
const analyzeButton = document.getElementById("analyzeButton");
const statusText = document.getElementById("status");
const resultsSection = document.getElementById("resultsSection");
const resultTable = document.getElementById("resultTable");
const resultSummary = document.getElementById("resultSummary");
const minContestsInput = document.getElementById("minContests");
const sortBySelect = document.getElementById("sortBy");
const downloadButton = document.getElementById("downloadButton");

let allResults = [];
let filteredResults = [];

function updateButton() {
    analyzeButton.disabled = !(ratingFile.files.length && writersFile.files.length);
}

ratingFile.addEventListener("change", updateButton);
writersFile.addEventListener("change", updateButton);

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
    try {
        statusText.textContent = "ファイルを読み込んでいます…";
        analyzeButton.disabled = true;

        const ratingText = await ratingFile.files[0].text();
        const writersText = await writersFile.files[0].text();

        // RustのWebAssemblyを初期化
        await init();

        // Rust側で集計
        const resultJson = analyze(ratingText, writersText);
        allResults = JSON.parse(resultJson);

        if (allResults.length === 0) {
            statusText.textContent =
                "一致するコンテストがありません。CSVの列名やコンテストIDを確認してください。";
            resultsSection.hidden = true;
            return;
        }

        const maxContests = Math.max(
            ...allResults.map((row) => row.contest_count)
        );

        minContestsInput.max = String(maxContests);
        minContestsInput.value = String(Math.min(10, maxContests));

        resultsSection.hidden = false;
        statusText.textContent = "分析が完了しました。";
        renderResults();
    } catch (error) {
        console.error(error);
        statusText.textContent = `エラー: ${error.message ?? error}`;
        resultsSection.hidden = true;
    } finally {
        updateButton();
    }
});

minContestsInput.addEventListener("input", renderResults);
sortBySelect.addEventListener("change", renderResults);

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