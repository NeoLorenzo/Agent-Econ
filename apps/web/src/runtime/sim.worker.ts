/// <reference lib="webworker" />

import { SimulationEngine, type SimulationConfig } from "@agent-econ/sim-core";
import type { WorkerRequest, WorkerResponse } from "./types";

let engine: SimulationEngine | null = null;
let timer: number | null = null;
let cachedConfig: SimulationConfig | null = null;

function post(message: WorkerResponse): void {
  self.postMessage(message);
}

function emitTick(): void {
  if (!engine) return;
  post({ type: "tick", output: engine.step() });
}

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;
  try {
    if (msg.type === "createRun") {
      cachedConfig = msg.config;
      engine = new SimulationEngine(msg.config);
      const staticLayout = engine.getStaticLayout();
      post({ type: "created", metadata: engine.metadata, staticLayout });
      return;
    }

    if (!engine) {
      throw new Error("Run not created.");
    }

    if (msg.type === "start") {
      if (timer !== null) clearInterval(timer);
      timer = setInterval(emitTick, msg.tickMs) as unknown as number;
      return;
    }

    if (msg.type === "pause") {
      if (timer !== null) {
        clearInterval(timer);
        timer = null;
      }
      post({ type: "paused" });
      return;
    }

    if (msg.type === "step") {
      emitTick();
      return;
    }

    if (msg.type === "reset") {
      if (timer !== null) {
        clearInterval(timer);
        timer = null;
      }
      if (!cachedConfig) throw new Error("No cached config to reset.");
      engine = new SimulationEngine(cachedConfig);
      post({ type: "reset", metadata: engine.metadata });
      post({ type: "staticLayout", staticLayout: engine.getStaticLayout() });
      return;
    }

    if (msg.type === "getStaticLayout") {
      post({ type: "staticLayout", staticLayout: engine.getStaticLayout() });
      return;
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown worker error";
    post({ type: "error", message });
  }
};

