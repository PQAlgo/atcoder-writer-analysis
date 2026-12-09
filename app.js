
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

    // BOM除去
    const headers = rows[0].map((value) =>
        value.trim().replace(/^\uFEFF/, "")
    );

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


// ContestScreenNameやURLからcontest_idを取得
function getContestId(value) {
    if (!value) return "";

    let id = String(value).trim().toLowerCase();

    id = id.replace(/^https?:\/\//, "");

    if (id.includes("/contests/")) {
        id = id.split("/contests/")[1];
    }

    return id.split(/[./?#]/)[0];
}


// レート増減を取得
function getRatingChange(history) {
    if (!history) return null;

    const oldRating = Number(history.OldRating);
    const newRating = Number(history.NewRating);

    if (
        history.OldRating === null ||
        history.OldRating === undefined ||
        history.NewRating === null ||
        history.NewRating === undefined ||
        history.OldRating === "" ||
        history.NewRating === "" ||
        !Number.isFinite(oldRating) ||
        !Number.isFinite(newRating)
    ) {
        return null;
    }

    return newRating - oldRating;
}


// レート増減の表示
function formatRatingChange(change) {
    if (change === null || change === undefined) {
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

    // Contest IDからレート履歴を検索
    const historyMap = new Map();

    for (const item of ratingHistory) {
        const id = getContestId(item.ContestScreenName);

        if (id) {
            historyMap.set(id, item);
        }
    }

    // CSVの全コンテストを対象にする
    const result = csvRows.map((row, index) => {
        const id = getContestId(row.contest_id);
        const history = historyMap.get(id);

        return {
            contest_id: id,
            contest_name: row.contest_name,

            writers: (row.writers ?? "")
                .split(",")
                .map((writer) => writer.trim())
                .filter((writer) => writer.length > 0),

            ratingChange: getRatingChange(history),

            endTime: history?.EndTime ?? "",

            csvIndex: index,
        };
    });

    // 新しい順
    result.sort((a, b) => {
        const timeA = a.endTime
            ? new Date(a.endTime).getTime()
            : -Infinity;

        const timeB = b.endTime
            ? new Date(b.endTime).getTime()
            : -Infinity;

        return timeB - timeA || a.csvIndex - b.csvIndex;
    });

    // デバッグ用
    console.log("レート履歴の例:", ratingHistory.slice(0, 3));
    console.log("CSVの例:", csvRows.slice(0, 3));
    console.log(
        "対応付けの例:",
        Array.from(historyMap.entries()).slice(0, 3)
    );

    return result;
}


// Writerの担当コンテストを表示
function renderWriterDetails(writer) {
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

        const nameTd = document.createElement("td");
        const link = document.createElement("a");

        link.className = "contest-link";
        link.href = contestUrl;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = contest.contest_name;

        nameTd.appendChild(link);

        const idTd = document.createElement("td");
        idTd.textContent = contest.contest_id;

        const ratingTd = document.createElement("td");
        ratingTd.textContent = ratingChange;

        tr.append(nameTd, idTd, ratingTd);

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

    // 絞り込みで現在のWriterが消えた場合は閉じる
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

        // CSVに登録されている全コンテストを取得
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
            "分析対象コンテスト:",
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
