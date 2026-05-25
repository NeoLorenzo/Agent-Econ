export interface SeriesPoint {
  x: number;
  y: number;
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
  ctx.font = "12px sans-serif";
  ctx.fillText(title, 10, 16);

  const plotX = 32;
  const plotY = 24;
  const plotW = width - 44;
  const plotH = height - 36;
  ctx.strokeStyle = "rgba(148, 163, 184, 0.35)";
  ctx.strokeRect(plotX, plotY, plotW, plotH);

  ctx.strokeStyle = "rgba(148, 163, 184, 0.22)";
  ctx.lineWidth = 1;
  for (let i = 1; i <= 3; i += 1) {
    const y = plotY + (plotH * i) / 4;
    ctx.beginPath();
    ctx.moveTo(plotX, y);
    ctx.lineTo(plotX + plotW, y);
    ctx.stroke();
  }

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

  const minTxt = Number.isFinite(minY) ? minY.toFixed(1) : "0";
  const maxTxt = Number.isFinite(maxY) ? maxY.toFixed(1) : "0";
  ctx.fillStyle = "rgba(191, 219, 254, 0.8)";
  ctx.font = "10px monospace";
  ctx.fillText(maxTxt, 4, plotY + 8);
  ctx.fillText(minTxt, 4, plotY + plotH);

  const pathPoints: Array<{ x: number; y: number }> = [];
  for (const p of series) {
    const x = plotX + ((p.x - minX) / xSpan) * plotW;
    const y = plotY + plotH - ((p.y - minY) / ySpan) * plotH;
    pathPoints.push({ x, y });
  }

  const fillGrad = ctx.createLinearGradient(0, plotY, 0, plotY + plotH);
  fillGrad.addColorStop(0, `${color}55`);
  fillGrad.addColorStop(1, `${color}00`);
  ctx.beginPath();
  ctx.moveTo(pathPoints[0]!.x, plotY + plotH);
  for (const p of pathPoints) ctx.lineTo(p.x, p.y);
  ctx.lineTo(pathPoints[pathPoints.length - 1]!.x, plotY + plotH);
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
  ctx.fillStyle = "rgba(224, 242, 254, 0.92)";
  ctx.font = "10px monospace";
  ctx.fillText(`last ${lastVal.toFixed(2)}`, width - 82, 16);
}
