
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

// Writer詳細
const writerDetailSection =
    document.getElementById("writerDetailSection");
const writerDetailTitle =
    document.getElementById("writerDetailTitle");
const writerDetailSummary =
    document.getElementById("writerDetailSummary");
const writerContestTable =
    document.getElementById("writerContestTable");
const closeDetailButton =
    document.getElementById("closeDetailButton");

// CSV
const WRITERS_URL =
    "https://raw.githubusercontent.com/PQAlgo/atcoder-writer-analysis/main/writers.csv";

// 状態
let allResults = [];
let filteredResults = [];
let allContestRows = [];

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


// テキスト取得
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


// CSVパーサー
function parseCSV(text) {
    const rows = [];

    let row = [];
    let field = "";
    let quoted = false;

    for (let i = 0; i < text.length; i++) {
        const char = text[i];

        if (quoted) {
            if (char === '"') {
                if (text[i + 1] === '"') {
                    field += '"';
                    i++;
                } else {
                    quoted = false;
                }
            } else {
                field += char;
            }
        } else {
            if (char === '"') {
                quoted = true;
            } else if (char === ",") {
                row.push(field);
                field = "";
            } else if (char === "\n") {
                row.push(field);
                rows.push(row);
                row = [];
                field = "";
            } else if (char !== "\r") {
                field += char;
            }
        }
    }

    if (field.length > 0 || row.length > 0) {
        row.push(field);
        rows.push(row);
    }

    if (rows.length === 0) {
        return [];
    }

    const headers = rows[0].map((value) => value.trim());

    return rows.slice(1)
        .filter((row) => row.some((value) => value.trim() !== ""))
        .map((row) => {
            const obj = {};

            headers.forEach((header, index) => {
                obj[header] = (row[index] ?? "").trim();
            });

            return obj;
        });
}


// ContestScreenNameからcontest_idを取得
function getContestId(contestScreenName) {
    if (!contestScreenName) {
        return "";
    }

    return contestScreenName.split(".")[0];
}


// レート増減を取得
function getRatingChange(history) {
    if (!history || history.IsRated !== true) {
        return null;
    }

    const oldRating = history.OldRating;
    const newRating = history.NewRating;

    if (
        oldRating === null ||
        oldRating === undefined ||
        newRating === null ||
        newRating === undefined ||
        oldRating === "" ||
        newRating === ""
    ) {
        return null;
    }

    const oldValue = Number(oldRating);
    const newValue = Number(newRating);

    if (
        !Number.isFinite(oldValue) ||
        !Number.isFinite(newValue)
    ) {
        return null;
    }

    return newValue - oldValue;
}


// レート増減の表示
function formatRatingChange(change) {
    if (change === null) {
        return "-";
    }

    if (change > 0) {
        return `+${change}`;
    }

    return String(change);
}


// CSVとレート履歴から全コンテスト情報を作成
function buildContestRows(csvText, ratingHistory) {
    const csvRows = parseCSV(csvText);

    // コンテストIDからレート履歴を検索できるようにする
    const historyMap = new Map();

    for (const item of ratingHistory) {
        const id = getContestId(item.ContestScreenName);

        if (id) {
            historyMap.set(id, item);
        }
    }

    // CSVにある全コンテストを対象にする
    return csvRows.map((row, index) => {
        const history = historyMap.get(row.contest_id);

        return {
            contest_id: row.contest_id,
            contest_name: row.contest_name,

            writers: row.writers
                .split(",")
                .map((writer) => writer.trim())
                .filter((writer) => writer.length > 0),

            ratingChange: getRatingChange(history),

            // CSV内での順番を保持
            csvIndex: index,
        };
    });
}


// Writerの担当コンテストを表示
function renderWriterDetails(writer) {
    // 分析対象に関係なく全コンテストから検索
    const contests = allContestRows.filter((row) =>
        row.writers.includes(writer)
    );

    writerDetailTitle.textContent = writer;

    writerDetailSummary.textContent =
        `担当コンテスト: ${contests.length}件`;

    writerContestTable.innerHTML = "";

    for (const contest of contests) {
        const tr = document.createElement("tr");

        const contestUrl =
            `https://atcoder.jp/contests/${encodeURIComponent(contest.contest_id)}`;

        const ratingChange =
            formatRatingChange(contest.ratingChange);

        tr.innerHTML = `
            <td>
                <a
                    class="contest-link"
                    href="${escapeHtml(contestUrl)}"
                    target="_blank"
                    rel="noopener noreferrer"
                >
                    ${escapeHtml(contest.contest_name)}
                </a>
            </td>

            <td>
                ${escapeHtml(contest.contest_id)}
            </td>

            <td>
                ${escapeHtml(ratingChange)}
            </td>
        `;

        writerContestTable.appendChild(tr);
    }

    if (contests.length === 0) {
        writerContestTable.innerHTML = `
            <tr>
                <td colspan="3">
                    担当コンテストがありません。
                </td>
            </tr>
        `;
    }

    writerDetailSection.hidden = false;

    writerDetailSection.scrollIntoView({
        behavior: "smooth",
        block: "start",
    });
}


// 詳細を閉じる
closeDetailButton.addEventListener("click", () => {
    writerDetailSection.hidden = true;
    delete writerDetailSection.dataset.writer;
});


// Writer別の結果表示
function renderResults() {
    const minContests = Math.max(
        1,
        Math.floor(Number(minContestsInput.value) || 1)
    );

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

    const descending =
        sortBy === "lossRate" || sortBy === "count";

    filteredResults.sort((a, b) => {
        const difference = a[key] - b[key];
        return descending ? -difference : difference;
    });

    resultTable.innerHTML = "";

    for (const row of filteredResults) {
        const tr = document.createElement("tr");

        tr.innerHTML = `
            <td>
                <button
                    type="button"
                    class="writer-button"
                    data-writer="${escapeHtml(row.writer)}"
                >
                    ${escapeHtml(row.writer)}
                </button>
            </td>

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

    // 現在表示中のWriterが絞り込みで消えた場合
    const currentWriter = writerDetailSection.dataset.writer;

    if (currentWriter) {
        const exists = filteredResults.some(
            (row) => row.writer === currentWriter
        );

        if (!exists) {
            writerDetailSection.hidden = true;
            delete writerDetailSection.dataset.writer;
        }
    }
}


// Writerクリック処理
resultTable.addEventListener("click", (event) => {
    const button = event.target.closest(".writer-button");

    if (!button) {
        return;
    }

    const writer = button.dataset.writer;

    writerDetailSection.dataset.writer = writer;

    renderWriterDetails(writer);
});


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
        writerDetailSection.hidden = true;

        allResults = [];
        filteredResults = [];
        allContestRows = [];

        statusText.textContent =
            "レート履歴を取得しています…";

        const [ratingHistory, writersText] = await Promise.all([
            fetchRatingHistory(username),
            fetchText(WRITERS_URL),
        ]);

        if (ratingHistory.length === 0) {
            throw new Error(
                "レート履歴がありません。ユーザー名を確認してください。"
            );
        }

        // CSVから全コンテスト情報を作成
        // ここでは直近N回による制限をかけない
        allContestRows = buildContestRows(
            writersText,
            ratingHistory
        );

        // Ratedコンテストのみ抽出
        const ratedHistory = ratingHistory.filter(
            (item) => item.IsRated === true
        );

        if (ratedHistory.length === 0) {
            throw new Error(
                "Ratedコンテストの履歴がありません。"
            );
        }

        // AHCを除外
        const algoHistory = ratedHistory.filter(
            (item) =>
                !item.ContestScreenName.startsWith("ahc")
        );

        // 開催終了日時の新しい順
        const sortedHistory = [...algoHistory].sort((a, b) => {
            return new Date(b.EndTime).getTime()
                 - new Date(a.EndTime).getTime();
        });

        // 直近N回（0なら全期間）
        const selectedHistory = rawLimit === 0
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

        if (!wasmInitialized) {
            await init();
            wasmInitialized = true;
        }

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

        const maxContests = Math.max(
            ...allResults.map((row) => row.contest_count)
        );

        minContestsInput.max = String(maxContests);
        minContestsInput.value = "1";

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
