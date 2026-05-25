# Migration Implementation Report

## Summary
This document records what was implemented to migrate the project from a Python desktop simulation toward a GitHub Pages-hosted web application. The migration focused on building a browser-native simulation runtime, porting core economy logic to TypeScript, and delivering a rich dark-mode visualization experience.

## Repository Restructure
The codebase was reorganized into a web-first workspace layout:
- `apps/web` for the browser app.
- `packages/sim-core` for the simulation engine.
- `data/scenarios` for scenario inputs.
- `data/baselines` reserved for calibration artifacts.

Shared workspace tooling was added with npm workspaces and shared TypeScript configuration to support package isolation and consistent typechecking.

## Simulation Engine Migration (`sim-core`)
The simulation runtime was ported into TypeScript under `packages/sim-core`.

### Core contracts and runtime model
Implemented typed contracts for:
- Simulation config
- Agent/state model
- Tick outputs
- Event counts and transaction events
- Run metadata and reproducibility markers

Implemented deterministic seeded RNG and state initialization for:
- Firms
- Households
- Banks
- Position generation
- Ownership mapping
- Sales history and EWMA buffers

### Ported phase pipeline
The kernel executes the following sequence per tick:
1. Production
2. Market
3. Payday
4. Profit distribution
5. Labor
6. Strategy
7. Banking

This includes summary metrics emission, event aggregation, and transaction stream output used by the visualization layer.

### Strategy and labor behavior
The TypeScript engine includes:
- Unified health-score strategy synthesis
- Price floor enforcement
- Hiring, layoffs, reassignment, and job switching flows
- Bankruptcy state handling and debt servicing

Run metadata includes module version markers to support future calibration and behavioral audits.

## Browser Runtime Migration (`apps/web`)
The simulation now runs in-browser via Web Worker orchestration (GitHub Pages compatible; no always-on backend required).

### Runtime control flow
Implemented worker message flow for:
- Run creation
- Start/pause
- Single-step execution
- Reset
- Tick streaming to the UI

The UI and engine are decoupled through message contracts so rendering changes do not alter core simulation logic.

## Visualization Migration
The web visualization moved from basic rendering to a richer dark-mode presentation.

### Controls and dashboard
Implemented:
- Seed input
- Tick interval control
- Create/start/pause/step/reset controls
- 4 macro metric charts:
  - Sales volume
  - Unemployment
  - Wages paid
  - Dividends paid

### Agent-space rendering
Implemented:
- Firm, household, and bank node rendering
- Ownership links (firm -> owner household)
- Bankruptcy highlighting

### Transaction animation
Implemented:
- Spending flow particles (household -> firm)
- Wage flow particles (firm -> household)
- Tick-driven spawn from simulation events with bounded particle caps

### Dark mode and visual polish
Implemented:
- Full dark-mode theme for controls, panels, charts, and canvas
- Grid/backdrop styling
- Glow/shadow effects for agents and particles
- Chart smoothing, area fill, and last-value overlays

### Crispness and blur fix
Implemented:
- Device-pixel-ratio aware canvas sizing
- Resize-aware backing store updates
- Logical-pixel rendering transforms for chart and agent canvases

This resolved the blurry canvas behavior caused by CSS scaling and non-retina backing resolutions.

### Metadata visibility UX
Implemented:
- Metadata panel hidden by default
- Toggle button in control row (`Show Metadata` / `Hide Metadata`)
- Full panel collapse behavior when hidden

## Deployment Migration
Implemented GitHub Pages CI/CD:
- Build and deploy workflow under `.github/workflows/deploy-pages.yml`
- Vite base-path configuration for repository Pages hosting

This enables static deployment of the full browser runtime with worker-based simulation.

## Scenario Artifact Migration
Copied existing config into:
- `data/scenarios/baseline.python.v1.json`

This preserves a baseline input profile for calibration and regression analysis in the web runtime.

## Validation Performed
The migrated code has been validated with:
- Workspace typechecking: `npm run typecheck`
- Workspace production build: `npm run build`
- Engine sanity run via built `sim-core`

All checks above passed after implementation updates.

## Current State
The migration has produced a runnable web-native simulation stack with:
- Ported core economy phases in TypeScript
- Worker-based in-browser execution
- Rich dark-mode visualization and particle animation
- GitHub Pages deployment support

Remaining work is primarily hardening and calibration infrastructure (formal determinism/invariant test suite, persistent run storage/export, and calibration reporting).
