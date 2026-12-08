import type { AnalysisResultIR } from '../types';
import type {
  PyodideTraceWorkerRequest,
  PyodideTraceWorkerResponse,
} from '../types/worker.types';

interface PyodideRuntime {
  runPythonAsync: (code: string) => Promise<unknown>;
  globals: {
    set: (key: string, value: unknown) => void;
  };
}

let pyodideInstance: PyodideRuntime | null = null;
let pyodideLoaderPromise: Promise<PyodideRuntime> | null = null;

async function ensurePyodide(indexUrl: string): Promise<PyodideRuntime> {
  if (pyodideInstance) return pyodideInstance;
  if (!pyodideLoaderPromise) {
    pyodideLoaderPromise = (async () => {
      const normalized = indexUrl.endsWith('/') ? indexUrl : `${indexUrl}/`;
      const mod = await import(/* @vite-ignore */ `${normalized}pyodide.mjs`);
      const loadPyodide = mod.loadPyodide as (opts: { indexURL: string }) => Promise<PyodideRuntime>;
      const runtime = await loadPyodide({ indexURL: normalized });
      pyodideInstance = runtime;
      return runtime;
    })();
  }
  return pyodideLoaderPromise;
}

const PYTHON_TRACER_HARNESS = `
import json
import sys

def __cv_run_trace(user_code, file_path, max_steps):
    frames = []
    diagnostics = []
    nodes_order = []
    nodes_map = {}
    edges = []
    call_stack = []
    prev_entries = {}
    counter = {"n": 0}
    limit_hit = {"flag": False}

    main_id = "py_scope_main"
    nodes_order.append(main_id)
    nodes_map[main_id] = {
        "id": main_id,
        "kind": "module",
        "title": "Main Block",
        "badge": "module",
        "tableTitle": "Variables",
        "entries": [],
        "state": "active",
        "source": {"filePath": file_path, "startLine": 1}
    }
    call_stack.append(main_id)

    def fmt_val(v):
        try:
            r = repr(v)
        except Exception:
            r = str(type(v).__name__)
        return r if len(r) <= 48 else r[:45] + "..."

    def extract_entries(locals_dict):
        entries = []
        for k, v in locals_dict.items():
            if k.startswith("__") or callable(v):
                continue
            entries.append({
                "key": str(k),
                "value": fmt_val(v),
                "valueType": type(v).__name__,
                "changed": False,
            })
        return entries[:18]

    def snapshot(active_id, active_edge_id=None):
        if len(frames) >= max_steps:
            limit_hit["flag"] = True
            raise RuntimeError("__CV_MAX_STEPS__")
        out_nodes = []
        for nid in nodes_order:
            node = dict(nodes_map[nid])
            raw_entries = list(node["entries"])
            old_map = prev_entries.get(nid, {})
            diffed = []
            for e in raw_entries:
                changed = (e["key"] in old_map and old_map[e["key"]] != e["value"]) or (len(old_map) == 0 and e.get("changed", False))
                diffed.append({**e, "changed": changed})
            prev_entries[nid] = {e["key"]: e["value"] for e in diffed}
            node["entries"] = diffed
            node["state"] = "active" if nid == active_id else node["state"]
            out_nodes.append(node)

        out_edges = []
        for ed in edges:
            is_act = ed["id"] == active_edge_id
            out_edges.append({
                **ed,
                "state": "active" if is_act else "default",
                "animated": is_act,
            })

        frames.append({
            "stepIndex": len(frames),
            "activeNodeId": active_id,
            "activeEdgeId": active_edge_id,
            "nodes": out_nodes,
            "edges": out_edges,
        })

    def trace_fn(frame, event, arg):
        if frame.f_code.co_filename != file_path:
            return None
        func_name = frame.f_code.co_name
        if event == "call":
            if func_name == "<module>":
                return trace_fn
            counter["n"] += 1
            caller_id = call_stack[-1] if call_stack else main_id
            nid = f"py_scope_{func_name}_{counter['n']}"
            arg_names = frame.f_code.co_varnames[:frame.f_code.co_argcount]
            arg_vals = [fmt_val(frame.f_locals.get(a)) for a in arg_names]
            arg_preview = ", ".join(arg_vals)
            nodes_order.append(nid)
            nodes_map[nid] = {
                "id": nid,
                "kind": "scope",
                "title": f"{func_name}({arg_preview})",
                "badge": "function",
                "tableTitle": "Variables",
                "entries": [{**e, "changed": True} for e in extract_entries(frame.f_locals)],
                "state": "active",
                "source": {"filePath": file_path, "startLine": frame.f_lineno},
            }
            eid = f"py_call_{caller_id}_to_{nid}"
            edges.append({
                "id": eid,
                "sourceId": caller_id,
                "targetId": nid,
                "label": "Calls function with arguments",
                "badgeText": arg_preview or "()",
                "state": "active",
                "animated": True,
            })
            call_stack.append(nid)
            snapshot(nid, eid)
            return trace_fn

        elif event == "line":
            nid = call_stack[-1] if call_stack else main_id
            nodes_map[nid]["entries"] = extract_entries(frame.f_locals)
            nodes_map[nid]["source"] = {"filePath": file_path, "startLine": frame.f_lineno}
            snapshot(nid)
            return trace_fn

        elif event == "return":
            nid = call_stack[-1] if call_stack else main_id
            entries = extract_entries(frame.f_locals)
            if func_name != "<module>":
                entries.append({
                    "key": "return",
                    "value": fmt_val(arg),
                    "valueType": type(arg).__name__,
                    "changed": True,
                })
            nodes_map[nid]["entries"] = entries
            snapshot(nid)
            if func_name != "<module>" and len(call_stack) > 1:
                popped = call_stack.pop()
                nodes_map[popped]["state"] = "completed"
                snapshot(call_stack[-1])
            return trace_fn

        return trace_fn

    snapshot(main_id)
    compiled = compile(user_code, file_path, "exec")
    ns = {"__name__": "__main__"}
    sys.settrace(trace_fn)
    try:
        exec(compiled, ns, ns)
        nodes_map[main_id]["state"] = "completed"
        snapshot(main_id)
    except Exception as exc:
        if limit_hit["flag"]:
            diagnostics.append({
                "filePath": file_path,
                "line": 1,
                "message": f"Python trace stopped at max steps ({max_steps}).",
                "severity": "warning",
            })
        else:
            active_id = call_stack[-1] if call_stack else main_id
            nodes_map[active_id]["state"] = "error"
            diagnostics.append({
                "filePath": file_path,
                "line": 1,
                "message": f"Python runtime error: {exc}",
                "severity": "error",
            })
            snapshot(active_id)
    finally:
        sys.settrace(None)

    return json.dumps({
        "viewMode": "runtime_trace",
        "frames": frames,
        "diagnostics": diagnostics,
    })
`;

self.onmessage = async (event: MessageEvent<PyodideTraceWorkerRequest>) => {
  const req = event.data;
  if (!req || req.type !== 'trace_python') return;

  try {
    const pyodide = await ensurePyodide(req.pyodideIndexUrl);
    await pyodide.runPythonAsync(PYTHON_TRACER_HARNESS);
    pyodide.globals.set('__cv_user_code', req.code);
    pyodide.globals.set('__cv_file_path', req.filePath);
    pyodide.globals.set('__cv_max_steps', req.maxSteps);
    const jsonResult = (await pyodide.runPythonAsync(
      '__cv_run_trace(__cv_user_code, __cv_file_path, int(__cv_max_steps))',
    )) as string;

    const result = JSON.parse(jsonResult) as AnalysisResultIR;
    const response: PyodideTraceWorkerResponse = {
      id: req.id,
      ok: true,
      result,
    };
    self.postMessage(response);
  } catch (err) {
    const response: PyodideTraceWorkerResponse = {
      id: req.id,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
    self.postMessage(response);
  }
};
