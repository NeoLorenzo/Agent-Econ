import type { TickOutput } from "@agent-econ/sim-core";
import "./styles.css";
import { defaultConfig } from "./runtime/defaultConfig";
import type { StaticLayout, WorkerRequest, WorkerResponse } from "./runtime/types";
import { drawAgents, spawnParticlesFromTick, type Particle } from "./ui/agentCanvas";
import { drawLineChart, type SeriesPoint } from "./ui/charts";

const seedInput = document.querySelector<HTMLInputElement>("#seed-input");
const tickMsInput = document.querySelector<HTMLInputElement>("#tick-ms-input");
const createBtn = document.querySelector<HTMLButtonElement>("#create-btn");
const startBtn = document.querySelector<HTMLButtonElement>("#start-btn");
const pauseBtn = document.querySelector<HTMLButtonElement>("#pause-btn");
const stepBtn = document.querySelector<HTMLButtonElement>("#step-btn");
const resetBtn = document.querySelector<HTMLButtonElement>("#reset-btn");
const metaEl = document.querySelector<HTMLElement>("#run-meta");
const metaSection = document.querySelector<HTMLElement>(".meta");
const metaToggleBtn = document.querySelector<HTMLButtonElement>("#meta-toggle-btn");
const agentCanvas = document.querySelector<HTMLCanvasElement>("#agent-canvas");
const salesCanvas = document.querySelector<HTMLCanvasElement>("#sales-chart");
const unemploymentCanvas = document.querySelector<HTMLCanvasElement>("#unemployment-chart");
const wagesCanvas = document.querySelector<HTMLCanvasElement>("#wages-chart");
const dividendsCanvas = document.querySelector<HTMLCanvasElement>("#dividends-chart");

if (
  !seedInput ||
  !tickMsInput ||
  !createBtn ||
  !startBtn ||
  !pauseBtn ||
  !stepBtn ||
  !resetBtn ||
  !metaEl ||
  !metaSection ||
  !metaToggleBtn ||
  !agentCanvas ||
  !salesCanvas ||
  !unemploymentCanvas ||
  !wagesCanvas ||
  !dividendsCanvas
) {
  throw new Error("UI elements missing.");
}

const worker = new Worker(new URL("./runtime/sim.worker.ts", import.meta.url), { type: "module" });
let metadataVisible = false;
const metaSectionEl = metaSection;
const metaToggleBtnEl = metaToggleBtn;

let layout: StaticLayout | null = null;
let bankruptFirmIds = new Set<number>();
let particles: Particle[] = [];
const agentCanvasEl = agentCanvas;
const salesCanvasEl = salesCanvas;
const unemploymentCanvasEl = unemploymentCanvas;
const wagesCanvasEl = wagesCanvas;
const dividendsCanvasEl = dividendsCanvas;
const salesSeries: SeriesPoint[] = [];
const unemploymentSeries: SeriesPoint[] = [];
const wagesSeries: SeriesPoint[] = [];
const dividendsSeries: SeriesPoint[] = [];
let lastKnownDpr = window.devicePixelRatio || 1;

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
  const canvases = [agentCanvasEl, salesCanvasEl, unemploymentCanvasEl, wagesCanvasEl, dividendsCanvasEl];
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
  if (series.length > 300) series.shift();
}

function redrawCharts(): void {
  drawLineChart(salesCanvasEl, "Total Sales Volume", "#0ea5e9", salesSeries);
  drawLineChart(unemploymentCanvasEl, "Unemployment Rate %", "#ef4444", unemploymentSeries);
  drawLineChart(wagesCanvasEl, "Total Wages Paid", "#10b981", wagesSeries);
  drawLineChart(dividendsCanvasEl, "Total Dividends Paid", "#8b5cf6", dividendsSeries);
}

function handleTick(output: TickOutput): void {
  pushSeries(salesSeries, { x: output.tick_index, y: output.summary_metrics.total_sales_volume });
  pushSeries(unemploymentSeries, { x: output.tick_index, y: output.summary_metrics.unemployment_rate });
  pushSeries(wagesSeries, { x: output.tick_index, y: output.summary_metrics.total_wages_paid });
  pushSeries(dividendsSeries, { x: output.tick_index, y: output.summary_metrics.total_dividends_paid });

  bankruptFirmIds = new Set(
    output.optional_snapshot?.firm_bankrupt
      .map((isBankrupt, idx) => (isBankrupt ? idx : -1))
      .filter((idx) => idx !== -1)
  );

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
    bankruptFirmIds = new Set();
    salesSeries.length = 0;
    unemploymentSeries.length = 0;
    wagesSeries.length = 0;
    dividendsSeries.length = 0;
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
    metaEl.textContent = JSON.stringify(msg.metadata, null, 2);
    return;
  }
  if (msg.type === "staticLayout") {
    layout = msg.staticLayout;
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

metaToggleBtnEl.onclick = () => {
  metadataVisible = !metadataVisible;
  syncMetadataVisibility();
};
syncMetadataVisibility();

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
