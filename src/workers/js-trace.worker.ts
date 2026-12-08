import * as acorn from 'acorn';
import { generate } from 'astring';
import type {
  AnalysisResultIR,
  DiagnosticItem,
  ExecutionFrameIR,
  GraphEdgeIR,
  GraphNodeIR,
  KeyValueEntry,
  SourceSpan,
} from '../types';
import {
  buildAnalysisResult,
  cloneEdges,
  cloneNodes,
  createCallEdge,
  createDiagnostic,
  createExecutionFrame,
  createScopeNode,
  createVariableRow,
  diffVariableEntries,
  formatValuePreview,
  inferValueType,
} from '../utils/graph-builder';
import type { JsTraceWorkerRequest, JsTraceWorkerResponse } from '../types/worker.types';

interface RuntimeScopeState {
  id: string;
  parentId?: string;
  title: string;
  badge: string;
  tableTitle: string;
  vars: Map<string, KeyValueEntry>;
  state: GraphNodeIR['state'];
  source: SourceSpan;
}

function astIdentifierNames(pattern: acorn.Pattern | null | undefined): string[] {
  if (!pattern) return [];
  switch (pattern.type) {
    case 'Identifier':
      return [pattern.name];
    case 'AssignmentPattern':
      return astIdentifierNames(pattern.left);
    case 'RestElement':
      return astIdentifierNames(pattern.argument);
    case 'ArrayPattern':
      return pattern.elements.flatMap((el) => astIdentifierNames(el));
    case 'ObjectPattern':
      return pattern.properties.flatMap((prop) =>
        prop.type === 'RestElement'
          ? astIdentifierNames(prop.argument)
          : astIdentifierNames(prop.value),
      );
    default:
      return [];
  }
}

function makeTraceCall(method: string, args: acorn.Expression[]): acorn.Expression {
  return {
    type: 'CallExpression',
    callee: {
      type: 'MemberExpression',
      object: { type: 'Identifier', name: '__cvTrace' },
      property: { type: 'Identifier', name: method },
      computed: false,
      optional: false,
    },
    arguments: args,
    optional: false,
  } as acorn.Expression;
}

function literal(value: string | number | boolean): acorn.Literal {
  return { type: 'Literal', value } as acorn.Literal;
}

function objExpr(props: Record<string, acorn.Expression>): acorn.ObjectExpression {
  return {
    type: 'ObjectExpression',
    properties: Object.entries(props).map(([key, value]) => ({
      type: 'Property',
      key: { type: 'Identifier', name: key },
      value,
      kind: 'init',
      method: false,
      shorthand: false,
      computed: false,
    })),
  } as acorn.ObjectExpression;
}

function exprStmt(expression: acorn.Expression): acorn.ExpressionStatement {
  return {
    type: 'ExpressionStatement',
    expression,
    start: 0,
    end: 0,
  };
}

function blockStmt(body: acorn.Statement[]): acorn.BlockStatement {
  return {
    type: 'BlockStatement',
    body,
    start: 0,
    end: 0,
  };
}

/**
 * Instruments a JavaScript AST using Acorn so function calls, argument values,
 * local variable bindings/mutations, and return values are recorded into GraphIR frames.
 */
function instrumentJavaScript(code: string): string {
  const ast = acorn.parse(code, {
    ecmaVersion: 'latest',
    sourceType: 'module',
    locations: true,
  });

  function wrapFunctionBody(
    fnName: string,
    params: acorn.Pattern[],
    body: acorn.BlockStatement | acorn.Expression,
    startLine: number,
    endLine: number,
  ): acorn.BlockStatement {
    const paramNames = params.flatMap((p) => astIdentifierNames(p));
    const paramObject: Record<string, acorn.Expression> = {};
    for (const name of paramNames) {
      paramObject[name] = { type: 'Identifier', name } as acorn.Identifier;
    }

    const enterStmt = exprStmt(
      makeTraceCall('enter', [
        literal(fnName),
        objExpr(paramObject),
        literal(startLine),
        literal(endLine),
      ]),
    );

    const innerBlock: acorn.BlockStatement =
      body.type === 'BlockStatement'
        ? (transformNode(body) as acorn.BlockStatement)
        : blockStmt([
            {
              type: 'ReturnStatement',
              argument: transformNode(body) as acorn.Expression,
              start: 0,
              end: 0,
            },
          ]);

    const exitStmt = exprStmt(makeTraceCall('exit', [literal(fnName)]));

    const tryFinally: acorn.TryStatement = {
      type: 'TryStatement',
      block: innerBlock,
      handler: null,
      finalizer: blockStmt([exitStmt]),
      start: 0,
      end: 0,
    };

    return blockStmt([enterStmt, tryFinally]);
  }

  function transformStatements(stmts: acorn.Statement[]): acorn.Statement[] {
    const out: acorn.Statement[] = [];
    for (const stmt of stmts) {
      const transformed = transformNode(stmt) as acorn.Statement;
      if (transformed.type === 'EmptyStatement') continue;
      out.push(transformed);

      const line = stmt.loc?.start.line ?? 1;
      if (stmt.type === 'VariableDeclaration') {
        const snapshot: Record<string, acorn.Expression> = {};
        for (const decl of stmt.declarations) {
          for (const name of astIdentifierNames(decl.id)) {
            snapshot[name] = { type: 'Identifier', name } as acorn.Identifier;
          }
        }
        if (Object.keys(snapshot).length > 0) {
          out.push(exprStmt(makeTraceCall('vars', [objExpr(snapshot), literal(line)])));
        }
      }
    }
    return out;
  }

  function transformNode(node: acorn.AnyNode): acorn.AnyNode {
    switch (node.type) {
      case 'Program': {
        const body = transformStatements(
          node.body.filter(
            (item): item is acorn.Statement =>
              item.type !== 'ImportDeclaration' &&
              item.type !== 'ExportAllDeclaration' &&
              item.type !== 'ExportNamedDeclaration' &&
              item.type !== 'ExportDefaultDeclaration',
          ),
        );
        // Unwrap exported declarations so exported functions still execute and trace.
        const unwrapped: acorn.Statement[] = [];
        for (const item of node.body) {
          if (item.type === 'ExportNamedDeclaration' && item.declaration) {
            unwrapped.push(...transformStatements([item.declaration as acorn.Statement]));
          } else if (item.type === 'ExportDefaultDeclaration') {
            if (
              item.declaration.type === 'FunctionDeclaration' ||
              item.declaration.type === 'ClassDeclaration'
            ) {
              unwrapped.push(...transformStatements([item.declaration as acorn.Statement]));
            } else {
              unwrapped.push(exprStmt(transformNode(item.declaration) as acorn.Expression));
            }
          } else if (
            item.type !== 'ImportDeclaration' &&
            item.type !== 'ExportAllDeclaration'
          ) {
            unwrapped.push(...transformStatements([item as acorn.Statement]));
          }
        }
        return {
          ...node,
          sourceType: 'script',
          body: unwrapped.length > 0 ? unwrapped : body,
        };
      }

      case 'BlockStatement':
        return {
          ...node,
          body: transformStatements(node.body),
        };

      case 'FunctionDeclaration': {
        const fnName = node.id?.name ?? 'anonymous';
        const startLine = node.loc?.start.line ?? 1;
        const endLine = node.loc?.end.line ?? startLine;
        return {
          ...node,
          body: wrapFunctionBody(fnName, node.params, node.body, startLine, endLine),
        };
      }

      case 'FunctionExpression': {
        const fnName = node.id?.name ?? 'anonymous';
        const startLine = node.loc?.start.line ?? 1;
        const endLine = node.loc?.end.line ?? startLine;
        return {
          ...node,
          body: wrapFunctionBody(fnName, node.params, node.body, startLine, endLine),
        };
      }

      case 'ArrowFunctionExpression': {
        const startLine = node.loc?.start.line ?? 1;
        const endLine = node.loc?.end.line ?? startLine;
        return {
          ...node,
          expression: false,
          body: wrapFunctionBody('arrowFn', node.params, node.body, startLine, endLine),
        };
      }

      case 'VariableDeclaration':
        return {
          ...node,
          declarations: node.declarations.map((decl) => ({
            ...decl,
            init: decl.init ? (transformNode(decl.init) as acorn.Expression) : null,
          })),
        };

      case 'ReturnStatement': {
        const line = node.loc?.start.line ?? 1;
        if (!node.argument) {
          return {
            ...node,
            argument: makeTraceCall('ret', [
              { type: 'Identifier', name: 'undefined' } as acorn.Identifier,
              literal(line),
            ]),
          };
        }
        return {
          ...node,
          argument: makeTraceCall('ret', [
            transformNode(node.argument) as acorn.Expression,
            literal(line),
          ]),
        };
      }

      case 'ExpressionStatement': {
        const expr = transformNode(node.expression) as acorn.Expression;
        return { ...node, expression: expr };
      }

      case 'AssignmentExpression': {
        const line = node.loc?.start.line ?? 1;
        const right = transformNode(node.right) as acorn.Expression;
        const assignedNames =
          node.left.type === 'Identifier' ? [node.left.name] : [];
        const baseAssign: acorn.AssignmentExpression = {
          ...node,
          right,
        };
        if (assignedNames.length === 0) return baseAssign;
        const name = assignedNames[0];
        return makeTraceCall('assign', [
          literal(name),
          baseAssign,
          literal(line),
        ]);
      }

      case 'UpdateExpression': {
        const line = node.loc?.start.line ?? 1;
        if (node.argument.type !== 'Identifier') return node;
        return makeTraceCall('assign', [
          literal(node.argument.name),
          node,
          literal(line),
        ]);
      }

      case 'IfStatement':
        return {
          ...node,
          test: transformNode(node.test) as acorn.Expression,
          consequent: transformNode(node.consequent) as acorn.Statement,
          alternate: node.alternate
            ? (transformNode(node.alternate) as acorn.Statement)
            : null,
        };

      case 'ForStatement':
        return {
          ...node,
          init: node.init ? (transformNode(node.init) as acorn.VariableDeclaration | acorn.Expression) : null,
          test: node.test ? (transformNode(node.test) as acorn.Expression) : null,
          update: node.update ? (transformNode(node.update) as acorn.Expression) : null,
          body: transformNode(node.body) as acorn.Statement,
        };

      case 'WhileStatement':
        return {
          ...node,
          test: transformNode(node.test) as acorn.Expression,
          body: transformNode(node.body) as acorn.Statement,
        };

      case 'CallExpression': {
        const callee = transformNode(node.callee) as acorn.Expression;
        const args = node.arguments.map((arg) => transformNode(arg) as acorn.Expression);
        return { ...node, callee, arguments: args };
      }

      case 'BinaryExpression':
      case 'LogicalExpression':
        return {
          ...node,
          left: transformNode(node.left) as acorn.Expression,
          right: transformNode(node.right) as acorn.Expression,
        };

      case 'ConditionalExpression':
        return {
          ...node,
          test: transformNode(node.test) as acorn.Expression,
          consequent: transformNode(node.consequent) as acorn.Expression,
          alternate: transformNode(node.alternate) as acorn.Expression,
        };

      case 'ArrayExpression':
        return {
          ...node,
          elements: node.elements.map((el) => (el ? (transformNode(el) as acorn.Expression) : null)),
        };

      case 'ObjectExpression':
        return {
          ...node,
          properties: node.properties.map((prop) =>
            prop.type === 'Property'
              ? { ...prop, value: transformNode(prop.value) as acorn.Expression }
              : { ...prop, argument: transformNode(prop.argument) as acorn.Expression },
          ),
        };

      case 'TryStatement':
        return {
          ...node,
          block: transformNode(node.block) as acorn.BlockStatement,
          handler: node.handler
            ? {
                ...node.handler,
                body: transformNode(node.handler.body) as acorn.BlockStatement,
              }
            : null,
          finalizer: node.finalizer
            ? (transformNode(node.finalizer) as acorn.BlockStatement)
            : null,
        };

      default:
        return node;
    }
  }

  const instrumentedAst = transformNode(ast);
  return generate(instrumentedAst);
}

function executeAndTraceJs(code: string, filePath: string, maxSteps: number): AnalysisResultIR {
  const instrumented = instrumentJavaScript(code);
  const totalLines = code.split(/\r?\n/).length;

  const scopes = new Map<string, RuntimeScopeState>();
  const scopeOrder: string[] = [];
  const edges: GraphEdgeIR[] = [];
  const frames: ExecutionFrameIR[] = [];
  const diagnostics: DiagnosticItem[] = [];
  const previousNodeEntries = new Map<string, KeyValueEntry[]>();

  const mainId = 'scope_main';
  scopes.set(mainId, {
    id: mainId,
    title: 'Main Block',
    badge: 'module',
    tableTitle: 'Variables',
    vars: new Map(),
    state: 'active',
    source: { filePath, startLine: 1, endLine: totalLines },
  });
  scopeOrder.push(mainId);

  const callStack: string[] = [mainId];
  let invocationCounter = 0;
  let stepLimitHit = false;

  function materializeNodes(activeNodeId?: string): GraphNodeIR[] {
    const out: GraphNodeIR[] = [];
    for (const id of scopeOrder) {
      const scope = scopes.get(id);
      if (!scope) continue;
      const rawEntries = Array.from(scope.vars.values());
      const prevEntries = previousNodeEntries.get(id);
      const diffed = diffVariableEntries(prevEntries, rawEntries);
      previousNodeEntries.set(id, diffed);

      out.push(
        createScopeNode({
          id: scope.id,
          kind: scope.id === mainId ? 'module' : 'scope',
          parentId: undefined,
          title: scope.title,
          badge: scope.badge,
          tableTitle: scope.tableTitle,
          entries: diffed,
          state: scope.id === activeNodeId ? 'active' : scope.state,
          source: scope.source,
        }),
      );
    }
    return out;
  }

  function recordFrame(activeNodeId: string, activeEdgeId?: string): void {
    if (frames.length >= maxSteps) {
      stepLimitHit = true;
      throw new Error(`__CV_MAX_STEPS_REACHED__`);
    }
    const frameEdges = cloneEdges(edges).map((edge) => {
      const isActive = edge.id === activeEdgeId;
      return {
        ...edge,
        state: isActive ? ('active' as const) : ('default' as const),
        animated: isActive,
      };
    });

    frames.push(
      createExecutionFrame({
        stepIndex: frames.length,
        activeNodeId,
        activeEdgeId,
        nodes: cloneNodes(materializeNodes(activeNodeId)),
        edges: frameEdges,
      }),
    );
  }

  // Emit initial Main Block frame before execution begins.
  recordFrame(mainId);

  const consoleLogs: string[] = [];
  const sandboxConsole = {
    log: (...args: unknown[]) => {
      const formatted = args.map((a) => formatValuePreview(a, 36)).join(' ');
      consoleLogs.push(formatted);
      const currentId = callStack[callStack.length - 1] ?? mainId;
      const scope = scopes.get(currentId);
      if (scope) {
        scope.vars.set('console.log', createVariableRow('stdout', formatted, { valueType: 'log', changed: true }));
        recordFrame(currentId);
      }
    },
    warn: (...args: unknown[]) => sandboxConsole.log(...args),
    error: (...args: unknown[]) => sandboxConsole.log(...args),
  };

  const tracerApi = {
    enter(
      fnName: string,
      params: Record<string, unknown>,
      startLine: number,
      endLine: number,
    ): void {
      const callerId = callStack[callStack.length - 1] ?? mainId;
      invocationCounter += 1;

      const paramValues = Object.values(params);
      const argPreview = paramValues.map((v) => formatValuePreview(v, 18)).join(', ');
      const callTitle = `${fnName}(${argPreview})`;
      const nodeId = `scope_${fnName}_${invocationCounter}`;

      const vars = new Map<string, KeyValueEntry>();
      for (const [k, v] of Object.entries(params)) {
        vars.set(
          k,
          createVariableRow(k, formatValuePreview(v), {
            valueType: inferValueType(v),
            changed: true,
          }),
        );
      }

      scopes.set(nodeId, {
        id: nodeId,
        parentId: callerId,
        title: callTitle,
        badge: 'function',
        tableTitle: 'Variables',
        vars,
        state: 'active',
        source: { filePath, startLine, endLine },
      });
      scopeOrder.push(nodeId);

      const edgeId = `call_${callerId}_to_${nodeId}`;
      edges.push(
        createCallEdge({
          id: edgeId,
          sourceId: callerId,
          targetId: nodeId,
          label: 'Calls function with arguments',
          badgeText: argPreview || '()',
          state: 'active',
          animated: true,
        }),
      );

      callStack.push(nodeId);
      recordFrame(nodeId, edgeId);
    },

    vars(snapshot: Record<string, unknown>, line: number): void {
      const currentId = callStack[callStack.length - 1] ?? mainId;
      const scope = scopes.get(currentId);
      if (!scope) return;
      for (const [k, v] of Object.entries(snapshot)) {
        scope.vars.set(
          k,
          createVariableRow(k, formatValuePreview(v), {
            valueType: inferValueType(v),
          }),
        );
      }
      scope.source = {
        ...scope.source,
        startLine: scope.id === mainId ? line : scope.source.startLine,
      };
      recordFrame(currentId);
    },

    assign(name: string, value: unknown, line: number): unknown {
      const currentId = callStack[callStack.length - 1] ?? mainId;
      const scope = scopes.get(currentId);
      if (scope) {
        scope.vars.set(
          name,
          createVariableRow(name, formatValuePreview(value), {
            valueType: inferValueType(value),
          }),
        );
        if (scope.id === mainId) {
          scope.source = { ...scope.source, startLine: line };
        }
        recordFrame(currentId);
      }
      return value;
    },

    ret(value: unknown, _line: number): unknown {
      const currentId = callStack[callStack.length - 1] ?? mainId;
      const scope = scopes.get(currentId);
      if (scope) {
        scope.vars.set(
          'return',
          createVariableRow('return', formatValuePreview(value), {
            valueType: inferValueType(value),
          }),
        );
        recordFrame(currentId);
      }
      return value;
    },

    exit(_fnName: string): void {
      if (callStack.length <= 1) return;
      const exitedId = callStack.pop()!;
      const exited = scopes.get(exitedId);
      if (exited) {
        exited.state = 'completed';
      }
      const resumedId = callStack[callStack.length - 1] ?? mainId;
      recordFrame(resumedId);
    },
  };

  try {
    const runner = new Function('__cvTrace', 'console', `"use strict";\n${instrumented}`);
    runner(tracerApi, sandboxConsole);

    const mainScope = scopes.get(mainId);
    if (mainScope) {
      mainScope.state = 'completed';
      recordFrame(mainId);
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (message === '__CV_MAX_STEPS_REACHED__' || stepLimitHit) {
      diagnostics.push(
        createDiagnostic(
          filePath,
          1,
          `Trace stopped after reaching the configured limit of ${maxSteps} steps.`,
          'warning',
        ),
      );
    } else {
      const activeId = callStack[callStack.length - 1] ?? mainId;
      const activeScope = scopes.get(activeId);
      if (activeScope) {
        activeScope.state = 'error';
        activeScope.vars.set(
          'error',
          createVariableRow('error', formatValuePreview(message), {
            valueType: 'Error',
          }),
        );
        recordFrame(activeId);
      }
      diagnostics.push(createDiagnostic(filePath, 1, `Runtime error: ${message}`, 'error'));
    }
  }

  return buildAnalysisResult('runtime_trace', frames, diagnostics);
}

self.onmessage = (event: MessageEvent<JsTraceWorkerRequest>) => {
  const req = event.data;
  if (!req || req.type !== 'trace_js') return;

  try {
    const result = executeAndTraceJs(req.code, req.filePath, req.maxSteps);
    const response: JsTraceWorkerResponse = {
      id: req.id,
      ok: true,
      result,
    };
    self.postMessage(response);
  } catch (err) {
    const response: JsTraceWorkerResponse = {
      id: req.id,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
    self.postMessage(response);
  }
};
