export interface SeriesPoint {
  x: number;
  y: number;
}

export interface MultiSeriesLine {
  label: string;
  color: string;
  points: SeriesPoint[];
}

interface PlotBounds {
  x: number;
  y: number;
  w: number;
  h: number;
}

function getLogicalSize(canvas: HTMLCanvasElement): { width: number; height: number } {
  const width = canvas.clientWidth > 0 ? canvas.clientWidth : canvas.width;
  const height = canvas.clientHeight > 0 ? canvas.clientHeight : canvas.height;
  return {
    width: Math.max(1, width),
    height: Math.max(1, height)
  };
}

function smoothSeries(points: SeriesPoint[], alpha = 0.35): SeriesPoint[] {
  if (points.length === 0) return [];
  const result: SeriesPoint[] = [];
  let last = points[0]!.y;
  for (const p of points) {
    last = alpha * p.y + (1 - alpha) * last;
    result.push({ x: p.x, y: last });
  }
  return result;
}

function formatTickValue(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${(value / 1_000).toFixed(1)}k`;
  if (abs >= 100) return value.toFixed(0);
  if (abs >= 10) return value.toFixed(1);
  return value.toFixed(2);
}

function drawAxesAndGrid(
  ctx: CanvasRenderingContext2D,
  plot: PlotBounds,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number
): void {
  const xSpan = Math.max(1, maxX - minX);
  const ySpan = Math.max(1e-9, maxY - minY);
  const yTicks = 5;
  const xTicks = 6;

  ctx.strokeStyle = "rgba(148, 163, 184, 0.35)";
  ctx.strokeRect(plot.x, plot.y, plot.w, plot.h);

  ctx.strokeStyle = "rgba(148, 163, 184, 0.2)";
  ctx.lineWidth = 1;
  ctx.font = "10px monospace";
  ctx.fillStyle = "rgba(191, 219, 254, 0.8)";

  for (let i = 0; i <= yTicks; i += 1) {
    const ratio = i / yTicks;
    const y = plot.y + plot.h - ratio * plot.h;
    const value = minY + ratio * ySpan;
    ctx.beginPath();
    ctx.moveTo(plot.x, y);
    ctx.lineTo(plot.x + plot.w, y);
    ctx.stroke();
    ctx.fillText(formatTickValue(value), 4, y + 3);
  }

  for (let i = 0; i <= xTicks; i += 1) {
    const ratio = i / xTicks;
    const x = plot.x + ratio * plot.w;
    const value = minX + ratio * xSpan;
    ctx.beginPath();
    ctx.moveTo(x, plot.y);
    ctx.lineTo(x, plot.y + plot.h);
    ctx.stroke();
    const label = Math.round(value).toString();
    const textW = ctx.measureText(label).width;
    ctx.fillText(label, x - textW / 2, plot.y + plot.h + 12);
  }
}

function toPlotPoint(p: SeriesPoint, plot: PlotBounds, minX: number, xSpan: number, minY: number, ySpan: number): { x: number; y: number } {
  return {
    x: plot.x + ((p.x - minX) / xSpan) * plot.w,
    y: plot.y + plot.h - ((p.y - minY) / ySpan) * plot.h
  };
}

export function drawLineChart(
  canvas: HTMLCanvasElement,
  title: string,
  color: string,
  points: SeriesPoint[]
): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const dpr = Math.max(1, canvas.width / Math.max(1, canvas.clientWidth || 1));
  const { width, height } = getLogicalSize(canvas);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  const bg = ctx.createLinearGradient(0, 0, 0, height);
  bg.addColorStop(0, "#0f172a");
  bg.addColorStop(1, "#111827");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = "#dbeafe";
  ctx.font = "11px sans-serif";
  ctx.fillText(title, 10, 15);

  const plotX = 40;
  const plotY = 24;
  const plotW = Math.max(40, width - (plotX + 32));
  const plotH = Math.max(40, height - 44);
  const plot: PlotBounds = { x: plotX, y: plotY, w: plotW, h: plotH };

  if (points.length < 2) return;
  const series = smoothSeries(points);

  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const p of series) {
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  if (minY === maxY) {
    minY -= 1;
    maxY += 1;
  }

  const minX = series[0]!.x;
  const maxX = series[series.length - 1]!.x;
  const xSpan = Math.max(1, maxX - minX);
  const ySpan = Math.max(1e-9, maxY - minY);
  drawAxesAndGrid(ctx, plot, minX, maxX, minY, maxY);

  const pathPoints: Array<{ x: number; y: number }> = [];
  for (const p of series) {
    pathPoints.push(toPlotPoint(p, plot, minX, xSpan, minY, ySpan));
  }

  const fillGrad = ctx.createLinearGradient(0, plot.y, 0, plot.y + plot.h);
  fillGrad.addColorStop(0, `${color}55`);
  fillGrad.addColorStop(1, `${color}00`);
  ctx.beginPath();
  ctx.moveTo(pathPoints[0]!.x, plot.y + plot.h);
  for (const p of pathPoints) ctx.lineTo(p.x, p.y);
  ctx.lineTo(pathPoints[pathPoints.length - 1]!.x, plot.y + plot.h);
  ctx.closePath();
  ctx.fillStyle = fillGrad;
  ctx.fill();

  ctx.beginPath();
  ctx.lineWidth = 2.1;
  ctx.strokeStyle = color;
  for (let i = 0; i < pathPoints.length; i += 1) {
    const p = pathPoints[i]!;
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
  ctx.stroke();

  const last = pathPoints[pathPoints.length - 1]!;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(last.x, last.y, 2.8, 0, Math.PI * 2);
  ctx.fill();

  const lastVal = series[series.length - 1]!.y;
  const labelX = plot.x + plot.w + 5;
  const labelY = Math.max(plot.y + 10, Math.min(plot.y + plot.h - 4, last.y + 3));
  ctx.strokeStyle = "rgba(191, 219, 254, 0.5)";
  ctx.beginPath();
  ctx.moveTo(last.x + 3, last.y);
  ctx.lineTo(labelX - 2, labelY - 3);
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.font = "11px monospace";
  ctx.textAlign = "left";
  ctx.fillText(formatTickValue(lastVal), labelX, labelY);
}

export function drawMultiLineChart(
  canvas: HTMLCanvasElement,
  title: string,
  lines: MultiSeriesLine[]
): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const dpr = Math.max(1, canvas.width / Math.max(1, canvas.clientWidth || 1));
  const { width, height } = getLogicalSize(canvas);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);

  const bg = ctx.createLinearGradient(0, 0, 0, height);
  bg.addColorStop(0, "#0f172a");
  bg.addColorStop(1, "#111827");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = "#dbeafe";
  ctx.font = "11px sans-serif";
  ctx.fillText(title, 10, 15);

  const smoothLines = lines
    .map((line) => ({ ...line, points: smoothSeries(line.points) }))
    .filter((line) => line.points.length >= 2);

  if (smoothLines.length === 0) return;

  ctx.font = "11px monospace";
  let maxLabelWidth = 0;
  for (const line of smoothLines) {
    const lastVal = line.points[line.points.length - 1]!.y;
    const labelText = `${line.label}: ${formatTickValue(lastVal)}`;
    maxLabelWidth = Math.max(maxLabelWidth, ctx.measureText(labelText).width);
  }

  const plotX = 40;
  const plotY = 24;
  const rightLabelReserve = Math.max(52, Math.ceil(maxLabelWidth) + 18);
  const plotW = Math.max(40, width - (plotX + rightLabelReserve));
  const plotH = Math.max(40, height - 44);
  const plot: PlotBounds = { x: plotX, y: plotY, w: plotW, h: plotH };

  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  for (const line of smoothLines) {
    for (const p of line.points) {
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
    }
  }

  if (minY === maxY) {
    minY -= 1;
    maxY += 1;
  }

  const ySpan = Math.max(1e-9, maxY - minY);
  const xSpan = Math.max(1, maxX - minX);
  drawAxesAndGrid(ctx, plot, minX, maxX, minY, maxY);

  const currentLabels: Array<{ text: string; color: string; x: number; y: number }> = [];

  for (const line of smoothLines) {
    const pathPoints = line.points.map((p) => toPlotPoint(p, plot, minX, xSpan, minY, ySpan));

    ctx.beginPath();
    ctx.lineWidth = 1.7;
    ctx.strokeStyle = line.color;
    for (let i = 0; i < pathPoints.length; i += 1) {
      const p = pathPoints[i]!;
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();

    const last = pathPoints[pathPoints.length - 1]!;
    ctx.fillStyle = line.color;
    ctx.beginPath();
    ctx.arc(last.x, last.y, 2.2, 0, Math.PI * 2);
    ctx.fill();

    const lastVal = line.points[line.points.length - 1]!.y;
    currentLabels.push({
      text: `${line.label}: ${formatTickValue(lastVal)}`,
      color: line.color,
      x: last.x,
      y: last.y
    });
  }

  currentLabels.sort((a, b) => a.y - b.y);
  const minGap = 11;
  for (let i = 1; i < currentLabels.length; i += 1) {
    const prev = currentLabels[i - 1]!;
    const current = currentLabels[i]!;
    if (current.y < prev.y + minGap) {
      current.y = prev.y + minGap;
    }
  }
  if (currentLabels.length > 0) {
    const overflow = currentLabels[currentLabels.length - 1]!.y - (plot.y + plot.h - 4);
    if (overflow > 0) {
      for (const label of currentLabels) {
        label.y -= overflow;
      }
    }
  }

  const labelX = plot.x + plot.w + 8;
  ctx.font = "11px monospace";
  ctx.textAlign = "left";
  for (const label of currentLabels) {
    const clampedY = Math.max(plot.y + 10, Math.min(plot.y + plot.h - 4, label.y));
    ctx.strokeStyle = "rgba(191, 219, 254, 0.45)";
    ctx.beginPath();
    ctx.moveTo(label.x + 2, label.y);
    ctx.lineTo(labelX - 2, clampedY - 3);
    ctx.stroke();
    ctx.fillStyle = label.color;
    ctx.fillText(label.text, labelX, clampedY);
  }
}
