/* Query Trends Dashboard — Google Sheets TrendChart_* + comment 시트 */

const SHEET_ID = "1lhzonV37cw3JbSynihkw_l2_sDD_Usut_GqeD15Ewzo";
const COMMENT_SHEET = "comment";

/** TrendChart_ 뒤 접미사 (= 시트명) */
const TREND_CHART_CATEGORIES = [
  "FC",
  "FAN",
  "HC",
  "Heated",
  "Motorized Common",
  "Motorized Portable",
  "Motorized High Performance",
  "Motorized Frozen",
  "Robot",
];

const CATEGORY_LABELS = {
  FC: "FC Category",
  FAN: "FAN Category",
  HC: "HC Category",
  Heated: "Heated Category",
  "Motorized Common": "Motorized Common Category",
  "Motorized Portable": "Motorized Portable Category",
  "Motorized High Performance": "Motorized High Performance Category",
  "Motorized Frozen": "Motorized Frozen Category",
  Robot: "Robot Category",
};

/** General 계열 기본색 */
const GENERAL_COLOR = "#4472C4";

/** 시리즈/브랜드 색 — 위에서부터 긴·구체적 패턴 우선 매칭 */
const COLOR_RULES = [
  { match: /dyson\s*supersonic/i, color: "#FF6B00" },
  { match: /dyson\s*air(wrap|lap)/i, color: "#C5A300" },
  { match: /dyson\s*robot/i, color: "#8B6914" },
  { match: /\bdyson\b/i, color: "#FFC000" },
  { match: /\bshark\b/i, color: "#5B9BD5" },
  { match: /\blg\b/i, color: "#70AD47" },
  { match: /\bsamsung\b/i, color: "#ED7D31" },
  { match: /\broborock\b/i, color: "#A5A5A5" },
  { match: /\bninja\b/i, color: "#7030A0" },
  { match: /\bphilips\b/i, color: "#00B0F0" },
  { match: /\bxiaomi\b|\bxaomi\b/i, color: "#548235" },
  { match: /\blumena\b/i, color: "#C00000" },
  { match: /\bshinil\b/i, color: "#996633" },
  { match: /\btefal\b/i, color: "#E07B39" },
  { match: /\bnutribullet\b/i, color: "#38BDF8" },
  { match: /\bbreville\b/i, color: "#F07178" },
  { match: /\bcuisinart\b/i, color: "#34D399" },
  { match: /\bhanil\b/i, color: "#94A3B8" },
  { match: /\bvitamix\b/i, color: "#FB923C" },
  { match: /\bkichen\b|\bkitchen\b/i, color: "#4ADE80" },
  { match: /\bdreame\b/i, color: "#818CF8" },
  { match: /\becovacs\b/i, color: "#2DD4BF" },
  { match: /\bcuckoo\b/i, color: "#F472B6" },
  { match: /\binic\b/i, color: "#A78BFA" },
  { match: /pulmuone\s*steam/i, color: "#FCD34D" },
  { match: /\bpulmuone\b/i, color: "#FBBF24" },
];

const FALLBACK_COLORS = ["#64748B", "#78716C", "#0891B2", "#BE123C", "#4D7C0F", "#7C3AED"];

/** @type {Record<string, { dates: string[], series: Record<string, number[]> }>} */
let categoryCache = {};
/** @type {Record<string, string>} */
let commentByCategory = {};
let charts = {};

function categorySlug(cat) {
  return cat.replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase();
}

function categoryLabel(cat) {
  return CATEGORY_LABELS[cat] || `${cat} Category`;
}

const $ = (sel) => document.querySelector(sel);

function trendSheetUrl(category) {
  return `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(`TrendChart_${category}`)}`;
}

function commentSheetUrl() {
  return `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(COMMENT_SHEET)}`;
}

async function fetchSheetCsv(url, force = false) {
  const opts = {
    cache: "no-store",
    headers: force ? { "Cache-Control": "no-cache", Pragma: "no-cache" } : undefined,
  };
  const bust = `t=${Date.now()}&r=${Math.random().toString(36).slice(2)}`;
  const res = await fetch(`${url}&${bust}`, opts);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const text = await res.text();
  if (!text.trim()) throw new Error("시트가 비어 있습니다.");
  if (text.includes("<!DOCTYPE html") || text.includes("Sign in")) {
    throw new Error("구글 시트 공유 설정을 확인해 주세요. (링크가 있는 모든 사용자 보기)");
  }
  return text;
}

function parseCsvText(text) {
  return Papa.parse(text, {
    header: true,
    skipEmptyLines: true,
    transformHeader: (h) => h.trim(),
  }).data;
}

function parseSheetDate(raw) {
  const s = String(raw ?? "").trim();
  if (!s) return null;
  const m = s.match(/^(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})/);
  if (m) {
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

function toIsoDate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function formatDisplayDate(iso) {
  if (!iso) return "";
  const [y, m, d] = iso.split("-").map(Number);
  return `${y}. ${m}. ${d}.`;
}

function parseNum(val) {
  if (val == null || val === "" || val === "-") return null;
  const n = parseFloat(String(val).replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : null;
}

function findDateColumn(headers) {
  for (const h of headers) {
    const lower = h.toLowerCase();
    if (lower.includes("date") || h.includes("날짜") || h.includes("일자") || h.includes("주차")) return h;
  }
  return headers[0];
}

function pickHeader(headers, candidates) {
  for (const name of candidates) {
    const exact = headers.find((h) => h === name || h.trim() === name);
    if (exact) return exact;
  }
  for (const name of candidates) {
    const partial = headers.find((h) => h.toLowerCase().includes(name.toLowerCase()));
    if (partial) return partial;
  }
  return "";
}

function transformSheetRows(rows) {
  if (!rows.length) return { dates: [], series: {} };
  const headers = Object.keys(rows[0]);
  const dateCol = findDateColumn(headers);
  const seriesCols = headers.filter((h) => h !== dateCol);

  const dates = [];
  /** @type {Record<string, number[]>} */
  const series = {};
  seriesCols.forEach((col) => {
    series[col] = [];
  });

  for (const row of rows) {
    const d = parseSheetDate(row[dateCol]);
    if (!d) continue;
    dates.push(toIsoDate(d));
    seriesCols.forEach((col) => {
      const v = parseNum(row[col]);
      series[col].push(v == null ? null : v);
    });
  }

  return { dates, series };
}

function isGeneralSeries(name) {
  return /general|genenral/i.test(name);
}

function seriesColor(name) {
  if (isGeneralSeries(name)) return GENERAL_COLOR;

  for (const { match, color } of COLOR_RULES) {
    if (match.test(name)) return color;
  }

  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  return FALLBACK_COLORS[hash % FALLBACK_COLORS.length];
}

async function fetchCategorySheet(category, force = false) {
  const text = await fetchSheetCsv(trendSheetUrl(category), force);
  const rows = parseCsvText(text);
  const parsed = transformSheetRows(rows);
  if (!parsed.dates.length) throw new Error(`${category} 시트에 데이터가 없습니다.`);
  return parsed;
}

async function fetchCommentSheet(force = false) {
  const text = await fetchSheetCsv(commentSheetUrl(), force);
  const rows = parseCsvText(text);
  if (!rows.length) return {};

  const headers = Object.keys(rows[0]);
  const colCategory = pickHeader(headers, ["카테고리", "Category", "category", "구분"]);
  const colComment = pickHeader(headers, ["Comment", "comment", "코멘트", "Comments"]);
  const catCol = colCategory || headers[0];
  const commentCol = colComment || headers[1];

  /** @type {Record<string, string>} */
  const map = {};
  for (const row of rows) {
    const cat = String(row[catCol] ?? "").trim();
    const comment = String(row[commentCol] ?? "").trim();
    if (!cat) continue;
    map[cat] = comment;
  }
  return map;
}

function initCategoryFilterOptions() {
  const sel = $("#filterCategory");
  sel.innerHTML = '<option value="">전체</option>';
  TREND_CHART_CATEGORIES.forEach((cat) => {
    sel.appendChild(new Option(categoryLabel(cat), cat));
  });
}


async function loadData(force = false) {
  setLoading(true);
  hideError();

  const selected = $("#filterCategory").value;
  const targets = selected ? [selected] : [...TREND_CHART_CATEGORIES];

  if (force) {
    if (selected) {
      delete categoryCache[selected];
    } else {
      categoryCache = {};
    }
    commentByCategory = {};
  }

  try {
    commentByCategory = await fetchCommentSheet(force);
  } catch (e) {
    console.warn("comment 시트 로드 실패:", e);
    if (force) commentByCategory = {};
  }

  const errors = [];

  await Promise.all(
    targets.map(async (cat) => {
      if (!force && categoryCache[cat]) return;
      try {
        categoryCache[cat] = await fetchCategorySheet(cat, force);
      } catch (e) {
        errors.push(`${cat}: ${e.message}`);
        delete categoryCache[cat];
      }
    })
  );

  const visible = getDisplayCategories();
  if (!visible.length) {
    throw new Error(errors[0] || "표시할 TrendChart 데이터가 없습니다.");
  }
  if (errors.length) console.warn("일부 시트 로드 실패:", errors);

  $("#btnReload").disabled = false;
  $("#btnExport").disabled = false;
  updateExportSubtitle();
  initDateRange();
  renderDashboard();
  setLoading(false);
}

function setLoading(on) {
  $("#loadingState").classList.toggle("hidden", !on);
  $("#dashboard").classList.toggle("hidden", on);
}

function showError(msg) {
  const el = $("#loadError");
  el.textContent = msg;
  el.classList.remove("hidden");
}

function hideError() {
  $("#loadError").classList.add("hidden");
}

function getDisplayCategories() {
  const selected = $("#filterCategory").value;
  if (selected) return categoryCache[selected] ? [selected] : [];
  return TREND_CHART_CATEGORIES.filter((cat) => categoryCache[cat]);
}

function getAllDates() {
  const set = new Set();
  getDisplayCategories().forEach((cat) => {
    categoryCache[cat]?.dates.forEach((d) => set.add(d));
  });
  return [...set].sort();
}

function initDateRange() {
  const dates = getAllDates();
  if (!dates.length) return;
  const fromEl = $("#filterDateFrom");
  const toEl = $("#filterDateTo");
  if (!fromEl.value || fromEl.value < dates[0] || fromEl.value > dates[dates.length - 1]) {
    fromEl.value = dates[0];
  }
  if (!toEl.value || toEl.value > dates[dates.length - 1] || toEl.value < dates[0]) {
    toEl.value = dates[dates.length - 1];
  }
}

function filterByDateRange(dates, series) {
  const from = $("#filterDateFrom").value;
  const to = $("#filterDateTo").value;
  const indices = [];
  const filteredDates = [];

  dates.forEach((d, i) => {
    if (from && d < from) return;
    if (to && d > to) return;
    indices.push(i);
    filteredDates.push(d);
  });

  /** @type {Record<string, (number|null)[]>} */
  const filteredSeries = {};
  for (const [name, values] of Object.entries(series)) {
    filteredSeries[name] = indices.map((i) => values[i] ?? null);
  }

  return { dates: filteredDates, series: filteredSeries };
}

function destroyChart(id) {
  if (charts[id]) {
    charts[id].destroy();
    delete charts[id];
  }
}

function sortSeriesNames(names) {
  return [...names].sort((a, b) => {
    const ag = isGeneralSeries(a);
    const bg = isGeneralSeries(b);
    if (ag !== bg) return ag ? -1 : 1;
    return a.localeCompare(b, "ko");
  });
}

function makeLineChart(canvasId, dates, series) {
  destroyChart(canvasId);
  const ctx = document.getElementById(canvasId);
  if (!ctx || !dates.length) return;

  const seriesNames = sortSeriesNames(Object.keys(series));
  const labels = dates.map(formatDisplayDate);

  charts[canvasId] = new Chart(ctx, {
    type: "line",
    data: {
      labels,
      datasets: seriesNames.map((name) => {
        const general = isGeneralSeries(name);
        const color = seriesColor(name);
        return {
          label: name,
          data: series[name],
          borderColor: color,
          backgroundColor: color,
          borderWidth: general ? 3 : 1.5,
          pointRadius: general ? 4 : 2,
          pointHoverRadius: general ? 6 : 3,
          pointBackgroundColor: color,
          pointBorderColor: "#fff",
          pointBorderWidth: general ? 1.5 : 1,
          tension: 0.15,
          spanGaps: true,
          order: general ? 0 : 1,
        };
      }),
    },
    options: {
      responsive: true,
      maintainAspectRatio: true,
      aspectRatio: 2.4,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: {
          position: "top",
          align: "center",
          labels: {
            color: "#333",
            boxWidth: 12,
            boxHeight: 2,
            padding: 14,
            font: { size: 11, family: "Pretendard, sans-serif" },
            usePointStyle: false,
            generateLabels(chart) {
              const items = Chart.defaults.plugins.legend.labels.generateLabels(chart);
              return items.map((item) => ({
                ...item,
                fontColor: "#333",
                fontStyle: isGeneralSeries(item.text) ? "bold" : "normal",
              }));
            },
          },
        },
        tooltip: {
          backgroundColor: "rgba(26, 31, 46, 0.92)",
          titleFont: { size: 12 },
          bodyFont: { size: 11 },
          padding: 10,
          callbacks: {
            label: (ctx) => {
              const v = ctx.parsed.y;
              return v == null ? `${ctx.dataset.label}: —` : `${ctx.dataset.label}: ${v.toFixed(2)}`;
            },
          },
        },
      },
      scales: {
        x: {
          ticks: {
            color: "#666",
            maxRotation: 45,
            minRotation: 0,
            autoSkip: true,
            maxTicksLimit: 12,
            font: { size: 10 },
          },
          grid: { color: "rgba(0,0,0,0.06)" },
        },
        y: {
          min: 0,
          max: 100,
          ticks: {
            color: "#666",
            stepSize: 20,
            font: { size: 10 },
          },
          grid: { color: "rgba(0,0,0,0.08)" },
        },
      },
    },
  });
}

function escapeHtml(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
}

function renderComment(category) {
  const text =
    commentByCategory[category] ||
    commentByCategory[categoryLabel(category)] ||
    "";
  if (!text.trim()) {
    return '<p class="comment-empty">comment 시트에 해당 카테고리 코멘트가 없습니다.</p>';
  }
  return text
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => `<p>${escapeHtml(line)}</p>`)
    .join("");
}

function updateExportSubtitle() {
  const el = $("#exportSubtitle");
  if (!el) return;
  const cat = $("#filterCategory").value;
  const catLabel = cat ? categoryLabel(cat) : "전체 카테고리";
  const from = $("#filterDateFrom").value;
  const to = $("#filterDateTo").value;
  const period = from && to ? `${formatDisplayDate(from)} – ${formatDisplayDate(to)}` : "";
  el.textContent = [catLabel, period].filter(Boolean).join(" · ");
}

function exportFileStamp() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}`;
}

async function captureExportRoot() {
  const wrapper = $("#exportWrapper");
  if (!wrapper) throw new Error("내보낼 영역을 찾을 수 없습니다.");
  updateExportSubtitle();
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  return html2canvas(wrapper, {
    scale: 2,
    useCORS: true,
    backgroundColor: "#d9dce3",
    logging: false,
    ignoreElements: (el) => el.classList?.contains("header-toolbar"),
  });
}

async function exportToPng() {
  const canvas = await captureExportRoot();
  const link = document.createElement("a");
  link.download = `QueryTrends_${exportFileStamp()}.png`;
  link.href = canvas.toDataURL("image/png");
  link.click();
}

async function exportToPdf() {
  const canvas = await captureExportRoot();
  const imgData = canvas.toDataURL("image/png");
  const { jsPDF } = window.jspdf;
  const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 10;
  const contentWidth = pageWidth - margin * 2;
  const contentHeight = (canvas.height * contentWidth) / canvas.width;
  let heightLeft = contentHeight;
  let position = margin;

  pdf.addImage(imgData, "PNG", margin, position, contentWidth, contentHeight);
  heightLeft -= pageHeight - margin * 2;

  while (heightLeft > 0) {
    pdf.addPage();
    position = margin - (contentHeight - heightLeft);
    pdf.addImage(imgData, "PNG", margin, position, contentWidth, contentHeight);
    heightLeft -= pageHeight - margin * 2;
  }

  pdf.save(`QueryTrends_${exportFileStamp()}.pdf`);
}

async function runExport() {
  const btn = $("#btnExport");
  const type = $("#exportFormat")?.value || "png";
  if (!btn || btn.disabled) return;
  const prev = btn.textContent;
  btn.disabled = true;
  btn.classList.add("is-busy");
  btn.textContent = "저장 중…";
  try {
    if (type === "pdf") await exportToPdf();
    else await exportToPng();
  } catch (e) {
    showError(e.message || "파일 저장에 실패했습니다.");
  } finally {
    btn.disabled = false;
    btn.classList.remove("is-busy");
    btn.textContent = prev;
  }
}

function renderDashboard() {
  updateExportSubtitle();
  const categories = getDisplayCategories();
  const container = $("#dashboard");
  container.innerHTML = "";

  if (!categories.length) {
    container.innerHTML = '<div class="empty-state">표시할 카테고리가 없습니다.</div>';
    return;
  }

  categories.forEach((cat) => {
    const raw = categoryCache[cat];
    const { dates, series } = filterByDateRange(raw.dates, raw.series);
    const slug = categorySlug(cat);
    const canvasId = `chart-${slug}`;
    const label = categoryLabel(cat);

    const card = document.createElement("section");
    card.className = "category-card";
    card.innerHTML = `
      <div class="category-header">${escapeHtml(label)}</div>
      <div class="chart-wrap"><canvas id="${canvasId}"></canvas></div>
      <div class="insight-box" id="comment-${slug}"></div>
    `;
    container.appendChild(card);

    makeLineChart(canvasId, dates, series);
    document.getElementById(`comment-${slug}`).innerHTML = renderComment(cat);
  });
}

function initEvents() {
  $("#filterCategory").addEventListener("change", async () => {
    try {
      await loadData(true);
    } catch (e) {
      showError(e.message || "카테고리 데이터 로드 실패");
      setLoading(false);
    }
  });

  const onDateChange = () => {
    updateExportSubtitle();
    renderDashboard();
  };
  $("#filterDateFrom").addEventListener("change", onDateChange);
  $("#filterDateTo").addEventListener("change", onDateChange);

  $("#btnExport").addEventListener("click", () => runExport());

  $("#btnReload").addEventListener("click", async () => {
    const btn = $("#btnReload");
    btn.disabled = true;
    const prev = btn.textContent;
    btn.textContent = "새로고침 중…";
    try {
      await loadData(true);
      hideError();
    } catch (e) {
      showError(e.message || "데이터 새로고침 실패");
      setLoading(false);
    } finally {
      btn.disabled = false;
      btn.textContent = prev;
    }
  });
}

document.addEventListener("DOMContentLoaded", () => {
  initCategoryFilterOptions();
  initEvents();
  loadData(false).catch((e) => {
    showError(e.message || "자동 로드 실패");
    setLoading(false);
  });
});
