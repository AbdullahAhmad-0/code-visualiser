# Code & Config Flow Visualizer

> **Live Demo:** https://abdullahahmad-0.github.io/code-visualiser/

A client-side **Code & Configuration Flow Visualizer** built with **Svelte 5 + TypeScript + Rust (WebAssembly via `wasm-pack`) + Web Workers**. All parsing, graph layout, and execution tracing run locally in the browser with zero required backend server.

## Features

- **Single-File & Full-Project Modes:** Inspect individual scripts/configs or load entire multi-file folders via file picker or drag-and-drop.
- **Rust/WASM Parsing & DAG Layout:** Fast project scanning, Python/JS static AST & dependency parsing, and layered `TB`/`LR` graph layout (`src/wasm/`).
- **Web Worker Execution Tracing:**
  - **JavaScript:** Acorn-instrumented sandboxed runtime execution tracing inside a dedicated Web Worker, capturing call frames, argument badges, variable updates, and return values.
  - **Python:** Rust/WASM static AST/call graph analysis plus optional lazy-loaded Pyodide `sys.settrace` runtime tracing in a Web Worker.
- **Modular Extension System:** Toggle built-in extensions in the **Extensions Manager** (`localStorage`-persisted) via `ExtensionRegistry`.
- **Interactive Canvas & Scrubber:** Pan/zoom dark-slate canvas with dashed scope boxes, variable diff tables, animated call edges, source line highlighting, live code editing, diagnostics drawer, and step-by-step playback controls.

## Built-in Extensions

| Extension ID | Supported Formats | Capabilities |
| --- | --- | --- |
| `js-core` | `.js`, `.jsx`, `.mjs`, `.ts`, `.tsx` | Single-file JS Web Worker runtime trace & static AST; multi-file module import/export graph |
| `python-core` | `.py`, `.pyw` | Rust/WASM Python AST, class/function/call graph; optional Pyodide runtime trace |
| `docker-flow` | `Dockerfile`, `*.dockerfile`, `docker-compose.yml`/`.yaml` | Multi-stage `FROM` / `COPY --from` build flows & Compose service/network/dependency graphs |
| `structured-config` | `.json`, `.jsonc`, `.yaml`, `.yml`, `.toml` | Hierarchical config scope trees with `$ref` and YAML alias edges |
| `xml-tree` | `.xml`, `.svg`, `.csproj`, `.plist` | Element hierarchy with attribute/text tables and ID reference links |
| `markdown-graph` | `.md`, `.mdx` | YAML frontmatter, heading hierarchy, code fence stats, and cross-document/anchor links |
| `env-config` | `.env`, `.env.*`, `.ini`, `.cfg`, `.conf` | Section/environment variable tables with `${VAR}` interpolation edges |

## Prerequisites

- **Node.js** (v20+ recommended) and **npm**
- **Rust & Cargo** with the `wasm32-unknown-unknown` target:
  ```bash
  rustup target add wasm32-unknown-unknown
  ```
- **`wasm-pack`** (included as a dev dependency via `npm install`)

## Quick Start

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment variables:**
   Copy `.env.example` to `.env` and adjust values as needed:
   ```bash
   cp .env.example .env
   ```

3. **Build the Rust/WASM package:**
   ```bash
   npm run build:wasm
   ```

4. **Start the development server:**
   ```bash
   npm run dev
   ```

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start Vite dev server |
| `npm run build:wasm` | Compile `src/wasm` to `src/wasm/pkg` via `wasm-pack` |
| `npm run build` | Build WASM package and production Vite bundle (`dist/`) |
| `npm run preview` | Preview the production build locally |
| `npm run check` | Run `svelte-check` and `tsc --noEmit` |
| `cargo test --manifest-path src/wasm/Cargo.toml` | Run Rust unit tests for scanner, parsers, and DAG layout |

## Environment Configuration

All runtime limits and defaults are centralized in `.env` and validated in `src/config/app.config.ts`:

| Variable | Default | Description |
| --- | --- | --- |
| `VITE_APP_NAME` | `"Code & Config Flow Visualizer"` | Application title shown in header and document title |
| `VITE_BASE_PATH` | `"/"` | Vite public base path (set automatically by GitHub Pages workflow, e.g. `"/code-visualiser/"`) |
| `VITE_DEFAULT_LAYOUT_DIRECTION` | `"TB"` | Default graph layout direction (`TB` or `LR`) |
| `VITE_MAX_TRACE_STEPS` | `500` | Maximum captured runtime execution frames before stopping |
| `VITE_MAX_PROJECT_FILES` | `2000` | Maximum number of files analyzed in full-project mode |
| `VITE_ENABLE_PYODIDE_TRACE` | `true` | Enables lazy-loaded Pyodide runtime tracing for Python |
| `VITE_WORKER_TIMEOUT_MS` | `15000` | Timeout in milliseconds for Web Worker requests |
| `VITE_PYODIDE_INDEX_URL` | `"https://cdn.jsdelivr.net/pyodide/v0.27.4/full/"` | Base URL used when loading Pyodide inside the Python trace worker |

## Deployment (GitHub Pages)

This repository includes an automated GitHub Actions workflow at [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) that compiles the Rust/WASM crate, runs `cargo test` and `npm run check`, builds the Vite bundle with the repository base path, and publishes `dist/` to GitHub Pages.

To enable it on GitHub:

1. Push your changes to the `main` branch.
2. Open your repository **Settings → Pages**.
3. Under **Build and deployment → Source**, select **GitHub Actions**.
4. After the **Deploy to GitHub Pages** workflow finishes, your site will be live at https://abdullahahmad-0.github.io/code-visualiser/.

## Project Structure

```text
src/
├── config/       # Env loader (APP_CONFIG), theme tokens, layout metrics, extension defaults
├── types/        # Shared GraphIR, Extension, and Worker message contracts
├── utils/        # File pattern matchers, GraphIR factories, tree walker, WASM & worker bridges
├── wasm/         # Rust crate (Cargo.toml, scanner, Python/JS parsers, DAG layout engine)
├── extensions/   # ExtensionRegistry and built-in modular extensions
├── workers/      # Web Workers for JS tracing, Pyodide tracing, and WASM analysis/layout
├── services/     # Unified analysis orchestration and built-in sample workspaces
├── stores/       # Reactive Svelte stores for workspace files, frames, playback, and extensions
└── components/   # TopBar, Sidebar, CodeViewer, GraphCanvas, ScopeNodeCard, Scrubber, Modals
```

## Contributing

Contributions are welcome! Whether you are fixing a parser edge case, improving the DAG layout, adding UI polish, or building a new language/config extension, please follow the workflow below.

### Development Workflow

1. **Fork** the repository and create a feature branch from `main`:
   ```bash
   git checkout -b feat/your-feature-name
   ```
2. **Install dependencies & set up `.env`:**
   ```bash
   npm install
   cp .env.example .env
   npm run build:wasm
   ```
3. **Make your changes** while following the project conventions below.
4. **Run all verification checks** before committing:
   ```bash
   cargo test --manifest-path src/wasm/Cargo.toml
   npm run check
   npm run build
   ```
5. **Commit** with clear, descriptive messages and open a **Pull Request** against `main`.

### Adding a New Extension

Extensions are modular and configured centrally:

1. Add the extension metadata, priority, supported modes, and file patterns in `src/config/extensions.config.ts`.
2. Create `src/extensions/<your-ext>.extension.ts` using `defineConfigBackedExtension(...)` from `src/extensions/base-extension.ts`.
3. Reuse shared helpers from `src/utils/` (`createScopeNode`, `createVariableRow`, `createCallEdge`, `buildHierarchyGraph`, `matchesFilePattern`) so every extension outputs normalized `AnalysisResultIR`.
4. Register the extension inside `createDefaultExtensionRegistry()` in `src/extensions/index.ts`.

### Coding Standards

- **No hardcoded tokens or limits:** Put colors/typography in `src/config/theme.config.ts`, layout numbers in `src/config/layout.config.ts`, and runtime limits/env settings in `.env.example` + `src/config/app.config.ts`.
- **Keep components focused:** Keep Svelte components (`src/components/`) focused on UI; place parsing, tracing, and orchestration in `src/extensions/`, `src/workers/`, `src/services/`, and `src/wasm/`.
- **Avoid duplicating logic:** Use the shared `GraphIR` builders, file matchers, and tree walkers in `src/utils/`.
- **Add tests for Rust/WASM changes:** Add unit tests in `src/wasm/src/lib.rs` whenever modifying scanners, parsers, or layout logic.

### Reporting Bugs & Feature Requests

Open a GitHub Issue and include:
- A minimal code/config snippet (or project structure) that reproduces the issue
- The active mode (`Single File` or `Full Project`) and enabled extensions
- Expected vs. actual graph nodes, edges, or diagnostics

## License

This project is licensed under the [MIT License](LICENSE).
