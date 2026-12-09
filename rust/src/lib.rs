use std::collections::HashMap;

use serde_json::{json, Value};
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub fn analyze(rating_json: &str, writers_csv: &str) -> Result<String, JsValue> {
    let rating_history: Value =
        serde_json::from_str(rating_json)
            .map_err(|e| JsValue::from_str(&format!("JSONの読み込みエラー: {e}")))?;

    let records = rating_history
        .as_array()
        .ok_or_else(|| JsValue::from_str("レート履歴JSONは配列である必要があります"))?;

    // コンテストID -> レート変化
    let mut rating_by_contest: HashMap<String, i64> = HashMap::new();

    for record in records {
        if record.get("IsRated").and_then(Value::as_bool) != Some(true) {
            continue;
        }

        let Some(screen_name) = record
            .get("ContestScreenName")
            .and_then(Value::as_str)
        else {
            continue;
        };

        let Some(old_rating) = record.get("OldRating").and_then(Value::as_i64) else {
            continue;
        };

        let Some(new_rating) = record.get("NewRating").and_then(Value::as_i64) else {
            continue;
        };

        let contest_id = screen_name.split('.').next().unwrap_or(screen_name);
        rating_by_contest.insert(contest_id.to_string(), new_rating - old_rating);
    }

    // Writerごとのレート変化
    let mut stats: HashMap<String, Vec<i64>> = HashMap::new();

    let mut reader = csv::ReaderBuilder::new()
        .flexible(true)
        .from_reader(writers_csv.as_bytes());

    let headers = reader
        .headers()
        .map_err(|e| JsValue::from_str(&format!("CSVヘッダーの読み込みエラー: {e}")))?
        .clone();

    let contest_index = headers
        .iter()
        .position(|h| h == "contest_id")
        .ok_or_else(|| JsValue::from_str("CSVに contest_id 列がありません"))?;

    let writers_index = headers
        .iter()
        .position(|h| h == "writers")
        .ok_or_else(|| JsValue::from_str("CSVに writers 列がありません"))?;

    for row in reader.records() {
        let row = row.map_err(|e| JsValue::from_str(&format!("CSVの読み込みエラー: {e}")))?;

        let Some(contest_id) = row.get(contest_index) else {
            continue;
        };

        let Some(writers) = row.get(writers_index) else {
            continue;
        };

        let Some(&delta) = rating_by_contest.get(contest_id.trim()) else {
            continue;
        };

        let mut seen = std::collections::HashSet::new();

        // Writer名はカンマまたはセミコロン区切り
        for writer in writers.split([',', ';']) {
            let writer = writer.trim();
        
            if !writer.is_empty() && seen.insert(writer.to_string()) {
                stats.entry(writer.to_string()).or_default().push(delta);
            }
        }
    }

    let mut results = Vec::new();

    for (writer, deltas) in stats {
        let count = deltas.len() as i64;
        if count == 0 {
            continue;
        }

        let loss_count = deltas.iter().filter(|&&d| d < 0).count() as i64;
        let gain_count = deltas.iter().filter(|&&d| d > 0).count() as i64;
        let unchanged_count = deltas.iter().filter(|&&d| d == 0).count() as i64;
        let total_delta: i64 = deltas.iter().sum();
        let average_delta = total_delta as f64 / count as f64;
        let loss_rate = loss_count as f64 / count as f64 * 100.0;

        results.push(json!({
            "writer": writer,
            "contest_count": count,
            "loss_count": loss_count,
            "gain_count": gain_count,
            "unchanged_count": unchanged_count,
            "loss_rate_percent": loss_rate,
            "average_delta": average_delta,
            "total_delta": total_delta
        }));
    }

    serde_json::to_string(&results)
        .map_err(|e| JsValue::from_str(&format!("結果のJSON変換エラー: {e}")))
}
