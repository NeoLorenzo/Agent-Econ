import type { StaticLayout } from "../runtime/types";
import type { TickOutput } from "@agent-econ/sim-core";

export interface AgentVisualState {
  bankruptFirmIds: Set<number>;
  particles: Particle[];
}

export interface Particle {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  color: string;
  lifeMs: number;
  ageMs: number;
  size: number;
}

function easeOutCubic(t: number): number {
  const p = 1 - t;
  return 1 - p * p * p;
}

function getLogicalSize(canvas: HTMLCanvasElement): { width: number; height: number } {
  const width = canvas.clientWidth > 0 ? canvas.clientWidth : canvas.width;
  const height = canvas.clientHeight > 0 ? canvas.clientHeight : canvas.height;
  return {
    width: Math.max(1, width),
    height: Math.max(1, height)
  };
}

function toPx(canvas: HTMLCanvasElement, x: number, y: number): { x: number; y: number } {
  const { width, height } = getLogicalSize(canvas);
  return {
    x: 20 + x * (width - 40),
    y: 20 + y * (height - 40)
  };
}

function drawBackdrop(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, "#0b1220");
  grad.addColorStop(1, "#080d18");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = "rgba(79, 93, 125, 0.16)";
  ctx.lineWidth = 1;
  const spacing = 32;
  for (let x = 0; x <= w; x += spacing) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let y = 0; y <= h; y += spacing) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
}

function drawParticles(ctx: CanvasRenderingContext2D, particles: Particle[], dtMs: number): void {
  for (let i = particles.length - 1; i >= 0; i -= 1) {
    const p = particles[i]!;
    p.ageMs += dtMs;
    const raw = p.ageMs / p.lifeMs;
    const t = Math.min(1, Math.max(0, raw));
    const eased = easeOutCubic(t);
    const x = p.x0 + (p.x1 - p.x0) * eased;
    const y = p.y0 + (p.y1 - p.y0) * eased;
    const alpha = 1 - t;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = p.color;
    ctx.shadowColor = p.color;
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.arc(x, y, p.size, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    if (t >= 1) {
      particles.splice(i, 1);
    }
  }
}

export function drawAgents(
  canvas: HTMLCanvasElement,
  layout: StaticLayout | null,
  visualState: AgentVisualState,
  dtMs: number
): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const dpr = Math.max(1, canvas.width / Math.max(1, canvas.clientWidth || 1));
  const { width, height } = getLogicalSize(canvas);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  drawBackdrop(ctx, width, height);

  drawParticles(ctx, visualState.particles, dtMs);

  if (!layout) return;
  const mapToPx = (x: number, y: number) => toPx(canvas, x, y);

  ctx.strokeStyle = "rgba(124, 201, 255, 0.18)";
  ctx.lineWidth = 1.2;
  for (const [firmIdStr, ownerId] of Object.entries(layout.firm_owner_map)) {
    const firmId = Number(firmIdStr);
    const firmPos = layout.firm_positions[firmId];
    const ownerPos = layout.household_positions[ownerId];
    if (!firmPos || !ownerPos) continue;
    const f = mapToPx(firmPos.x, firmPos.y);
    const h = mapToPx(ownerPos.x, ownerPos.y);
    ctx.beginPath();
    ctx.moveTo(f.x, f.y);
    ctx.lineTo(h.x, h.y);
    ctx.stroke();
  }

  for (const bankPos of layout.bank_positions) {
    const p = mapToPx(bankPos.x, bankPos.y);
    ctx.save();
    ctx.fillStyle = "#f59e0b";
    ctx.shadowColor = "#f59e0b";
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  for (let i = 0; i < layout.household_positions.length; i += 1) {
    const p = mapToPx(layout.household_positions[i]!.x, layout.household_positions[i]!.y);
    ctx.save();
    ctx.fillStyle = "#38bdf8";
    ctx.shadowColor = "#0ea5e9";
    ctx.shadowBlur = 4;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 2.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  for (let i = 0; i < layout.firm_positions.length; i += 1) {
    const p = mapToPx(layout.firm_positions[i]!.x, layout.firm_positions[i]!.y);
    const isBankrupt = visualState.bankruptFirmIds.has(i);
    const fill = isBankrupt ? "#ef4444" : "#22c55e";
    const glow = isBankrupt ? "#ef4444" : "#22c55e";
    ctx.save();
    ctx.fillStyle = fill;
    ctx.shadowColor = glow;
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = "rgba(255,255,255,0.6)";
    ctx.stroke();
    ctx.restore();
  }
}

export function spawnParticlesFromTick(
  output: TickOutput,
  canvas: HTMLCanvasElement,
  layout: StaticLayout | null
): Particle[] {
  if (!layout) return [];
  const spawned: Particle[] = [];
  const maxParticlesPerTick = 220;
  let emitted = 0;

  for (const evt of output.events) {
    if (emitted >= maxParticlesPerTick) break;
    if (evt.type === "spending") {
      const from = layout.household_positions[evt.from_id];
      const to = layout.firm_positions[evt.to_id];
      if (!from || !to) continue;
      const p0 = toPx(canvas, from.x, from.y);
      const p1 = toPx(canvas, to.x, to.y);
      spawned.push({
        x0: p0.x,
        y0: p0.y,
        x1: p1.x,
        y1: p1.y,
        color: "#60a5fa",
        lifeMs: 550,
        ageMs: 0,
        size: 2.1
      });
      emitted += 1;
    } else if (evt.type === "wage") {
      const from = layout.firm_positions[evt.from_id];
      const to = layout.household_positions[evt.to_id];
      if (!from || !to) continue;
      const p0 = toPx(canvas, from.x, from.y);
      const p1 = toPx(canvas, to.x, to.y);
      spawned.push({
        x0: p0.x,
        y0: p0.y,
        x1: p1.x,
        y1: p1.y,
        color: "#34d399",
        lifeMs: 620,
        ageMs: 0,
        size: 2.3
      });
      emitted += 1;
    }
  }

  return spawned;
}
