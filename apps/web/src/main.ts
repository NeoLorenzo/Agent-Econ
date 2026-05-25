import type { TickOutput } from "@agent-econ/sim-core";
import "./styles.css";
import { defaultConfig } from "./runtime/defaultConfig";
import type { StaticLayout, WorkerRequest, WorkerResponse } from "./runtime/types";
import { drawAgents, spawnParticlesFromTick, type Particle } from "./ui/agentCanvas";
import { drawLineChart, drawMultiLineChart, type SeriesPoint } from "./ui/charts";

const seedInput = document.querySelector<HTMLInputElement>("#seed-input");
const tickMsInput = document.querySelector<HTMLInputElement>("#tick-ms-input");
const createBtn = document.querySelector<HTMLButtonElement>("#create-btn");
const startBtn = document.querySelector<HTMLButtonElement>("#start-btn");
const pauseBtn = document.querySelector<HTMLButtonElement>("#pause-btn");
const stepBtn = document.querySelector<HTMLButtonElement>("#step-btn");
const resetBtn = document.querySelector<HTMLButtonElement>("#reset-btn");
const vizToggleBtn = document.querySelector<HTMLButtonElement>("#viz-toggle-btn");
const metaEl = document.querySelector<HTMLElement>("#run-meta");
const metaSection = document.querySelector<HTMLElement>(".meta");
const metaToggleBtn = document.querySelector<HTMLButtonElement>("#meta-toggle-btn");
const agentCanvas = document.querySelector<HTMLCanvasElement>("#agent-canvas");
const salesCanvas = document.querySelector<HTMLCanvasElement>("#sales-chart");
const unemploymentCanvas = document.querySelector<HTMLCanvasElement>("#unemployment-chart");
const wagesCanvas = document.querySelector<HTMLCanvasElement>("#wages-chart");
const postedWageCanvas = document.querySelector<HTMLCanvasElement>("#posted-wage-chart");
const actualWageCanvas = document.querySelector<HTMLCanvasElement>("#actual-wage-chart");
const dividendsCanvas = document.querySelector<HTMLCanvasElement>("#dividends-chart");
const hhMeanBalanceCanvas = document.querySelector<HTMLCanvasElement>("#hh-mean-balance-chart");
const hhMedianBalanceCanvas = document.querySelector<HTMLCanvasElement>("#hh-median-balance-chart");
const firmWealthShareCanvas = document.querySelector<HTMLCanvasElement>("#firm-wealth-share-chart");
const householdShareCanvas = document.querySelector<HTMLCanvasElement>("#household-share-chart");
const unfilledPositionsCanvas = document.querySelector<HTMLCanvasElement>("#unfilled-positions-chart");
const firmInventoryCanvas = document.querySelector<HTMLCanvasElement>("#firm-inventory-chart");
const firmPriceCanvas = document.querySelector<HTMLCanvasElement>("#firm-price-chart");
const firmCapitalCanvas = document.querySelector<HTMLCanvasElement>("#firm-capital-chart");
const firmEmployeesCanvas = document.querySelector<HTMLCanvasElement>("#firm-employees-chart");
const firmWageCanvas = document.querySelector<HTMLCanvasElement>("#firm-wage-chart");

if (
  !seedInput ||
  !tickMsInput ||
  !createBtn ||
  !startBtn ||
  !pauseBtn ||
  !stepBtn ||
  !resetBtn ||
  !vizToggleBtn ||
  !metaEl ||
  !metaSection ||
  !metaToggleBtn ||
  !agentCanvas ||
  !salesCanvas ||
  !unemploymentCanvas ||
  !wagesCanvas ||
  !postedWageCanvas ||
  !actualWageCanvas ||
  !dividendsCanvas ||
  !hhMeanBalanceCanvas ||
  !hhMedianBalanceCanvas ||
  !firmWealthShareCanvas ||
  !householdShareCanvas ||
  !unfilledPositionsCanvas ||
  !firmInventoryCanvas ||
  !firmPriceCanvas ||
  !firmCapitalCanvas ||
  !firmEmployeesCanvas ||
  !firmWageCanvas
) {
  throw new Error("UI elements missing.");
}

const appRoot = document.querySelector<HTMLDivElement>("#app");
if (!appRoot) {
  throw new Error("App root missing.");
}

const worker = new Worker(new URL("./runtime/sim.worker.ts", import.meta.url), { type: "module" });
let metadataVisible = false;
let visualizerVisible = true;
const metaSectionEl = metaSection;
const metaToggleBtnEl = metaToggleBtn;
const vizToggleBtnEl = vizToggleBtn;
const appRootEl = appRoot;

let layout: StaticLayout | null = null;
let bankruptFirmIds = new Set<number>();
let particles: Particle[] = [];
const agentCanvasEl = agentCanvas;
const salesCanvasEl = salesCanvas;
const unemploymentCanvasEl = unemploymentCanvas;
const wagesCanvasEl = wagesCanvas;
const postedWageCanvasEl = postedWageCanvas;
const actualWageCanvasEl = actualWageCanvas;
const dividendsCanvasEl = dividendsCanvas;
const hhMeanBalanceCanvasEl = hhMeanBalanceCanvas;
const hhMedianBalanceCanvasEl = hhMedianBalanceCanvas;
const firmWealthShareCanvasEl = firmWealthShareCanvas;
const householdShareCanvasEl = householdShareCanvas;
const unfilledPositionsCanvasEl = unfilledPositionsCanvas;
const firmInventoryCanvasEl = firmInventoryCanvas;
const firmPriceCanvasEl = firmPriceCanvas;
const firmCapitalCanvasEl = firmCapitalCanvas;
const firmEmployeesCanvasEl = firmEmployeesCanvas;
const firmWageCanvasEl = firmWageCanvas;
const salesSeries: SeriesPoint[] = [];
const unemploymentSeries: SeriesPoint[] = [];
const wagesSeries: SeriesPoint[] = [];
const postedWageSeries: SeriesPoint[] = [];
const actualWageSeries: SeriesPoint[] = [];
const dividendsSeries: SeriesPoint[] = [];
const hhMeanBalanceSeries: SeriesPoint[] = [];
const hhMedianBalanceSeries: SeriesPoint[] = [];
const firmWealthShareSeries: SeriesPoint[] = [];
const householdShareSeries: SeriesPoint[] = [];
const unfilledPositionsSeries: SeriesPoint[] = [];
let firmInventorySeries: SeriesPoint[][] = [];
let firmPriceSeries: SeriesPoint[][] = [];
let firmCapitalSeries: SeriesPoint[][] = [];
let firmEmployeesSeries: SeriesPoint[][] = [];
let firmWageSeries: SeriesPoint[][] = [];
let lastKnownDpr = window.devicePixelRatio || 1;
const MAX_POINTS = 300;
const FIRM_COLORS = ["#60a5fa", "#f97316", "#22c55e", "#f43f5e", "#facc15", "#2dd4bf", "#a78bfa", "#fb7185"];

function initFirmSeries(firmCount: number): SeriesPoint[][] {
  return Array.from({ length: firmCount }, () => []);
}

function ensureFirmSeriesCount(firmCount: number): void {
  if (firmInventorySeries.length === firmCount) return;
  firmInventorySeries = initFirmSeries(firmCount);
  firmPriceSeries = initFirmSeries(firmCount);
  firmCapitalSeries = initFirmSeries(firmCount);
  firmEmployeesSeries = initFirmSeries(firmCount);
  firmWageSeries = initFirmSeries(firmCount);
}

function clearSeries(series: SeriesPoint[]): void {
  series.length = 0;
}

function clearAllSeries(): void {
  clearSeries(salesSeries);
  clearSeries(unemploymentSeries);
  clearSeries(wagesSeries);
  clearSeries(postedWageSeries);
  clearSeries(actualWageSeries);
  clearSeries(dividendsSeries);
  clearSeries(hhMeanBalanceSeries);
  clearSeries(hhMedianBalanceSeries);
  clearSeries(firmWealthShareSeries);
  clearSeries(householdShareSeries);
  clearSeries(unfilledPositionsSeries);
  for (const lines of [firmInventorySeries, firmPriceSeries, firmCapitalSeries, firmEmployeesSeries, firmWageSeries]) {
    for (const series of lines) {
      clearSeries(series);
    }
  }
}

function resizeCanvasForDpr(canvas: HTMLCanvasElement): boolean {
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  const cssWidth = Math.max(1, Math.round(rect.width));
  const cssHeight = Math.max(1, Math.round(rect.height));
  const targetWidth = Math.max(1, Math.round(cssWidth * dpr));
  const targetHeight = Math.max(1, Math.round(cssHeight * dpr));
  if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    return true;
  }
  return false;
}

function resizeAllCanvasesForDpr(force = false): boolean {
  const dprNow = window.devicePixelRatio || 1;
  const dprChanged = dprNow !== lastKnownDpr;
  if (dprChanged) lastKnownDpr = dprNow;

  let changed = false;
  const canvases = [
    agentCanvasEl,
    salesCanvasEl,
    unemploymentCanvasEl,
    wagesCanvasEl,
    postedWageCanvasEl,
    actualWageCanvasEl,
    dividendsCanvasEl,
    hhMeanBalanceCanvasEl,
    hhMedianBalanceCanvasEl,
    firmWealthShareCanvasEl,
    householdShareCanvasEl,
    unfilledPositionsCanvasEl,
    firmInventoryCanvasEl,
    firmPriceCanvasEl,
    firmCapitalCanvasEl,
    firmEmployeesCanvasEl,
    firmWageCanvasEl
  ];
  for (const c of canvases) {
    if (force || dprChanged) {
      changed = resizeCanvasForDpr(c) || changed;
    } else {
      changed = resizeCanvasForDpr(c) || changed;
    }
  }
  return changed;
}

function pushSeries(series: SeriesPoint[], point: SeriesPoint): void {
  series.push(point);
  if (series.length > MAX_POINTS) series.shift();
}

function pushFirmSeries(seriesByFirm: SeriesPoint[][], tick: number, values: number[]): void {
  const count = Math.min(seriesByFirm.length, values.length);
  for (let i = 0; i < count; i += 1) {
    const series = seriesByFirm[i]!;
    series.push({ x: tick, y: values[i]! });
    if (series.length > MAX_POINTS) series.shift();
  }
}

function firmLineSeries(seriesByFirm: SeriesPoint[][]): Array<{ label: string; color: string; points: SeriesPoint[] }> {
  return seriesByFirm.map((points, index) => ({
    label: `F${index}`,
    color: FIRM_COLORS[index % FIRM_COLORS.length]!,
    points
  }));
}

function redrawCharts(): void {
  drawLineChart(salesCanvasEl, "Total Sales Volume", "#0ea5e9", salesSeries);
  drawLineChart(unemploymentCanvasEl, "Unemployment Rate %", "#ef4444", unemploymentSeries);
  drawLineChart(wagesCanvasEl, "Total Wages Paid", "#10b981", wagesSeries);
  drawLineChart(postedWageCanvasEl, "Avg Posted Wage (Vacancy-Weighted)", "#f59e0b", postedWageSeries);
  drawLineChart(actualWageCanvasEl, "Avg Actual Wage Paid (Worker-Weighted)", "#14b8a6", actualWageSeries);
  drawLineChart(dividendsCanvasEl, "Total Dividends Paid", "#8b5cf6", dividendsSeries);
  drawLineChart(hhMeanBalanceCanvasEl, "HH Mean Balance", "#38bdf8", hhMeanBalanceSeries);
  drawLineChart(hhMedianBalanceCanvasEl, "HH Median Balance", "#34d399", hhMedianBalanceSeries);
  drawLineChart(firmWealthShareCanvasEl, "Firm Cash Share % (No Bank)", "#f59e0b", firmWealthShareSeries);
  drawLineChart(householdShareCanvasEl, "HH Cash Share % (No Bank)", "#22c55e", householdShareSeries);
  drawLineChart(unfilledPositionsCanvasEl, "Labor Unfilled Positions (Active Firms)", "#f87171", unfilledPositionsSeries);
  drawMultiLineChart(firmInventoryCanvasEl, "Firm Inventory (Per Firm)", firmLineSeries(firmInventorySeries));
  drawMultiLineChart(firmPriceCanvasEl, "Firm Price (Per Firm)", firmLineSeries(firmPriceSeries));
  drawMultiLineChart(firmCapitalCanvasEl, "Firm Capital (Per Firm)", firmLineSeries(firmCapitalSeries));
  drawMultiLineChart(firmEmployeesCanvasEl, "Firm Employees (Per Firm)", firmLineSeries(firmEmployeesSeries));
  drawMultiLineChart(firmWageCanvasEl, "Firm Break-Even Wage (Per Firm)", firmLineSeries(firmWageSeries));
}

function handleTick(output: TickOutput): void {
  const snapshot = output.optional_snapshot;
  pushSeries(salesSeries, { x: output.tick_index, y: output.summary_metrics.total_sales_volume });
  pushSeries(unemploymentSeries, { x: output.tick_index, y: output.summary_metrics.unemployment_rate });
  pushSeries(wagesSeries, { x: output.tick_index, y: output.summary_metrics.total_wages_paid });
  pushSeries(dividendsSeries, { x: output.tick_index, y: output.summary_metrics.total_dividends_paid });

  if (snapshot) {
    pushSeries(postedWageSeries, { x: output.tick_index, y: snapshot.avg_posted_wage_vacancy_weighted });
    pushSeries(actualWageSeries, { x: output.tick_index, y: snapshot.avg_actual_wage_worker_weighted });
    bankruptFirmIds = new Set(
      snapshot.firm_bankrupt.map((isBankrupt, idx) => (isBankrupt ? idx : -1)).filter((idx) => idx !== -1)
    );
    ensureFirmSeriesCount(snapshot.firm_inventory.length);
    pushSeries(hhMeanBalanceSeries, { x: output.tick_index, y: snapshot.household_mean_balance });
    pushSeries(hhMedianBalanceSeries, { x: output.tick_index, y: snapshot.household_median_balance });
    pushSeries(firmWealthShareSeries, { x: output.tick_index, y: snapshot.firm_share_excluding_bank_pct });
    pushSeries(householdShareSeries, { x: output.tick_index, y: snapshot.household_share_excluding_bank_pct });
    pushSeries(unfilledPositionsSeries, { x: output.tick_index, y: snapshot.unfilled_positions_active_firms_only });
    pushFirmSeries(firmInventorySeries, output.tick_index, snapshot.firm_inventory);
    pushFirmSeries(firmPriceSeries, output.tick_index, snapshot.firm_price);
    pushFirmSeries(firmCapitalSeries, output.tick_index, snapshot.firm_capital);
    pushFirmSeries(firmEmployeesSeries, output.tick_index, snapshot.firm_total_workers);
    pushFirmSeries(firmWageSeries, output.tick_index, snapshot.firm_break_even_wage);
  }

  particles.push(...spawnParticlesFromTick(output, agentCanvasEl, layout));
  if (particles.length > 3200) {
    particles = particles.slice(-2800);
  }

  redrawCharts();
}

function post(message: WorkerRequest): void {
  worker.postMessage(message);
}

worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
  const msg = event.data;
  if (msg.type === "created") {
    layout = msg.staticLayout;
    ensureFirmSeriesCount(msg.staticLayout.firm_positions.length);
    bankruptFirmIds = new Set();
    clearAllSeries();
    particles = [];
    redrawCharts();
    metaEl.textContent = JSON.stringify(msg.metadata, null, 2);
    localStorage.setItem("agent-econ-last-meta", metaEl.textContent);
    return;
  }
  if (msg.type === "tick") {
    handleTick(msg.output);
    return;
  }
  if (msg.type === "reset") {
    bankruptFirmIds = new Set();
    clearAllSeries();
    particles = [];
    redrawCharts();
    metaEl.textContent = JSON.stringify(msg.metadata, null, 2);
    return;
  }
  if (msg.type === "staticLayout") {
    layout = msg.staticLayout;
    ensureFirmSeriesCount(msg.staticLayout.firm_positions.length);
    return;
  }
  if (msg.type === "error") {
    metaEl.textContent = `Worker error: ${msg.message}`;
  }
};

createBtn.onclick = () => {
  const seed = Number(seedInput.value || defaultConfig.seed);
  const config = { ...defaultConfig, seed };
  post({ type: "createRun", config });
};

startBtn.onclick = () => {
  const tickMs = Math.max(10, Number(tickMsInput.value || 250));
  post({ type: "start", tickMs });
};

pauseBtn.onclick = () => post({ type: "pause" });
stepBtn.onclick = () => post({ type: "step" });
resetBtn.onclick = () => post({ type: "reset" });

const lastMeta = localStorage.getItem("agent-econ-last-meta");
if (lastMeta) {
  metaEl.textContent = lastMeta;
}

function syncMetadataVisibility(): void {
  if (metadataVisible) {
    metaSectionEl.classList.remove("collapsed");
    metaToggleBtnEl.textContent = "Hide Metadata";
    metaToggleBtnEl.setAttribute("aria-expanded", "true");
  } else {
    metaSectionEl.classList.add("collapsed");
    metaToggleBtnEl.textContent = "Show Metadata";
    metaToggleBtnEl.setAttribute("aria-expanded", "false");
  }
}

function syncVisualizerVisibility(): void {
  if (visualizerVisible) {
    appRootEl.classList.remove("visualizer-collapsed");
    vizToggleBtnEl.textContent = "Hide Visualizer";
    vizToggleBtnEl.setAttribute("aria-expanded", "true");
  } else {
    appRootEl.classList.add("visualizer-collapsed");
    vizToggleBtnEl.textContent = "Show Visualizer";
    vizToggleBtnEl.setAttribute("aria-expanded", "false");
  }
  resizeAllCanvasesForDpr(true);
  redrawCharts();
}

metaToggleBtnEl.onclick = () => {
  metadataVisible = !metadataVisible;
  syncMetadataVisibility();
};

vizToggleBtnEl.onclick = () => {
  visualizerVisible = !visualizerVisible;
  syncVisualizerVisibility();
};

syncMetadataVisibility();
syncVisualizerVisibility();

resizeAllCanvasesForDpr(true);
redrawCharts();

let lastFrameTs = performance.now();
function animate(ts: number): void {
  const dt = Math.min(50, ts - lastFrameTs);
  lastFrameTs = ts;
  if (resizeAllCanvasesForDpr()) {
    redrawCharts();
  }
  drawAgents(agentCanvasEl, layout, { bankruptFirmIds, particles }, dt);
  requestAnimationFrame(animate);
}
requestAnimationFrame(animate);

window.addEventListener("resize", () => {
  resizeAllCanvasesForDpr(true);
  redrawCharts();
});
