import type { AnalysisMode, ProjectFile, ViewMode } from '../types';

export interface SamplePreset {
  id: string;
  name: string;
  description: string;
  defaultMode: AnalysisMode;
  defaultViewMode: ViewMode;
  activeFilePath: string;
  files: ProjectFile[];
}

export const SAMPLE_PRESETS: readonly SamplePreset[] = Object.freeze([
  {
    id: 'js-factorial',
    name: 'JS Recursive Factorial',
    description: 'Live Web Worker execution trace showing call frames and variable state updates.',
    defaultMode: 'single_file',
    defaultViewMode: 'runtime_trace',
    activeFilePath: 'factorial.js',
    files: [
      {
        path: 'factorial.js',
        content: `function factorial(n) {
  if (n <= 1) {
    return 1;
  }
  const prev = factorial(n - 1);
  const total = n * prev;
  return total;
}

const num = 4;
const result = factorial(num);
console.log("factorial(" + num + ") =", result);
`,
      },
    ],
  },
  {
    id: 'python-pipeline',
    name: 'Python Classes & Calls',
    description: 'Rust/WASM Python AST/call graph with optional Pyodide runtime tracing.',
    defaultMode: 'single_file',
    defaultViewMode: 'static_ast',
    activeFilePath: 'pipeline.py',
    files: [
      {
        path: 'pipeline.py',
        content: `from dataclasses import dataclass
import math

@dataclass
class PipelineConfig:
    batch_size: int = 32
    learning_rate: float = 0.01

def normalize(values):
    scale = math.sqrt(len(values) or 1)
    return [v / scale for v in values]

def run_epoch(samples, cfg):
    cleaned = normalize(samples)
    loss = sum(x * cfg.learning_rate for x in cleaned)
    return round(loss, 4)

config = PipelineConfig()
dataset = [4.0, 9.0, 16.0]
final_loss = run_epoch(dataset, config)
`,
      },
    ],
  },
  {
    id: 'full-polyglot-project',
    name: 'Polyglot Microservice Project',
    description: 'Full multi-file project combining JS, Python, Docker, YAML, TOML, XML, Markdown, and .env.',
    defaultMode: 'full_project',
    defaultViewMode: 'project_graph',
    activeFilePath: 'src/index.js',
    files: [
      {
        path: 'src/index.js',
        content: `import { computeScore } from './scoring.js';
import { loadSettings } from './config.js';

export function startService() {
  const cfg = loadSettings();
  const score = computeScore(4);
  return { env: cfg.env, score };
}

startService();
`,
      },
      {
        path: 'src/scoring.js',
        content: `export function computeScore(level) {
  if (level <= 1) return 10;
  return level * 10 + computeScore(level - 1);
}
`,
      },
      {
        path: 'src/config.js',
        content: `export const DEFAULT_PORT = 8080;

export function loadSettings() {
  return { env: 'production', port: DEFAULT_PORT };
}
`,
      },
      {
        path: 'worker/analyzer.py',
        content: `from worker.metrics import summarize_batch

def process_payload(items):
    report = summarize_batch(items)
    return report
`,
      },
      {
        path: 'worker/metrics.py',
        content: `def summarize_batch(items):
    count = len(items)
    total = sum(items)
    return {"count": count, "total": total}
`,
      },
      {
        path: 'Dockerfile',
        content: `FROM node:22-alpine AS builder
WORKDIR /app
COPY package.json ./
RUN npm ci --omit=dev
COPY src ./src

FROM python:3.12-slim AS runtime
WORKDIR /srv
ENV NODE_ENV=production
ENV PORT=8080
COPY --from=builder /app /srv/app
COPY worker /srv/worker
EXPOSE 8080
CMD ["node", "/srv/app/src/index.js"]
`,
      },
      {
        path: 'docker-compose.yml',
        content: `services:
  api:
    build: .
    ports:
      - "8080:8080"
    depends_on:
      - redis
    networks:
      - backend
  redis:
    image: redis:7-alpine
    ports:
      - "6379:6379"
    networks:
      - backend
networks:
  backend:
    driver: bridge
`,
      },
      {
        path: 'config/service.yaml',
        content: `service:
  name: flow-engine
  replicas: 3
  timeoutMs: 5000
defaults: &base_limits
  maxMemoryMb: 512
  retries: 3
worker:
  limits: *base_limits
  queue: jobs
`,
      },
      {
        path: 'pyproject.toml',
        content: `[project]
name = "flow-worker"
version = "0.2.0"
requires-python = ">=3.11"

[tool.visualizer]
strict = true
max_depth = 6
`,
      },
      {
        path: 'manifest.xml',
        content: `<application id="flow-suite" version="1.0">
  <module id="core" entry="src/index.js" />
  <module id="worker" ref="core" language="python" />
</application>
`,
      },
      {
        path: 'README.md',
        content: `---
title: Flow Microservice
owner: platform-team
---

# Flow Microservice

Overview of the client-side analyzed service architecture.

## Architecture
See [Service Config](./config/service.yaml) and [API Entry](./src/index.js).

## Deployment
Built via multi-stage Docker and orchestrated by Compose.
`,
      },
      {
        path: '.env',
        content: `APP_ENV=production
API_HOST=0.0.0.0
API_PORT=8080
PUBLIC_URL=https://api.local:\${API_PORT}

[telemetry]
SAMPLE_RATE=0.25
`,
      },
    ],
  },
  {
    id: 'docker-stack',
    name: 'Docker Multi-Stage & Compose',
    description: 'Inspect multi-stage Dockerfile COPY --from flows and Compose service graphs.',
    defaultMode: 'full_project',
    defaultViewMode: 'project_graph',
    activeFilePath: 'Dockerfile',
    files: [
      {
        path: 'Dockerfile',
        content: `FROM rust:1.89-slim AS wasm-builder
WORKDIR /build
COPY src/wasm ./src/wasm
RUN cargo build --release

FROM node:22-alpine AS ui-builder
WORKDIR /web
COPY --from=wasm-builder /build/target /web/wasm
RUN npm run build

FROM nginx:1.27-alpine AS production
COPY --from=ui-builder /web/dist /usr/share/nginx/html
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
`,
      },
      {
        path: 'docker-compose.yml',
        content: `services:
  gateway:
    build: .
    ports:
      - "80:80"
    depends_on:
      - api
    networks:
      - edge
  api:
    image: node:22-alpine
    ports:
      - "3000:3000"
    depends_on:
      - postgres
    networks:
      - edge
      - internal
  postgres:
    image: postgres:16-alpine
    volumes:
      - pgdata:/var/lib/postgresql/data
    networks:
      - internal
networks:
  edge:
  internal:
`,
      },
    ],
  },
]);
