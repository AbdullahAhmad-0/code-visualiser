import type { FilePatternMatcher, ProjectFile } from '../types';

export function normalizePath(filePath: string): string {
  return filePath.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+/g, '/');
}

export function getFileName(filePath: string): string {
  const normalized = normalizePath(filePath);
  const lastSlash = normalized.lastIndexOf('/');
  return lastSlash >= 0 ? normalized.slice(lastSlash + 1) : normalized;
}

export function getFileExtension(filePath: string): string {
  const name = getFileName(filePath);
  const dotIdx = name.lastIndexOf('.');
  if (dotIdx <= 0) return '';
  return name.slice(dotIdx).toLowerCase();
}

function globToRegex(glob: string): RegExp {
  const escaped = glob
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*/g, '.*')
    .replace(/\*/g, '[^/]*')
    .replace(/\?/g, '.');
  return new RegExp(`(^|/)${escaped}$`, 'i');
}

/**
 * Shared file pattern matcher used by ExtensionRegistry and all extensions
 * so file filtering logic is implemented in one place.
 */
export function matchesFilePattern(
  filePath: string,
  matchers: readonly FilePatternMatcher[],
): boolean {
  const normalized = normalizePath(filePath);
  const fileName = getFileName(normalized);

  return matchers.some((matcher) => {
    if (matcher instanceof RegExp) {
      matcher.lastIndex = 0;
      return matcher.test(normalized) || matcher.test(fileName);
    }
    if (matcher.includes('*') || matcher.includes('?')) {
      return globToRegex(matcher).test(normalized);
    }
    const lowerMatcher = matcher.toLowerCase();
    return (
      normalized.toLowerCase().endsWith(lowerMatcher) ||
      fileName.toLowerCase() === lowerMatcher
    );
  });
}

export function filterFilesByPatterns(
  files: readonly ProjectFile[],
  matchers: readonly FilePatternMatcher[],
): ProjectFile[] {
  return files.filter((file) => matchesFilePattern(file.path, matchers));
}

export function formatPatternLabel(matcher: FilePatternMatcher): string {
  if (matcher instanceof RegExp) {
    return matcher.source;
  }
  return matcher;
}

/**
 * Resolves a relative import/link target against a base file path inside a project.
 */
export function resolveRelativeProjectPath(
  fromFilePath: string,
  specifier: string,
  availablePaths: ReadonlySet<string>,
  candidateExtensions: readonly string[] = ['', '.ts', '.tsx', '.js', '.jsx', '.mjs', '.py', '.md', '.json', '.yaml', '.yml'],
): string | undefined {
  const cleanSpec = specifier.split('#')[0].split('?')[0].trim();
  if (!cleanSpec) return undefined;

  const normalizedFrom = normalizePath(fromFilePath);
  const baseDirParts = normalizedFrom.split('/').slice(0, -1);

  let targetBase: string;
  if (cleanSpec.startsWith('.')) {
    const parts = [...baseDirParts];
    for (const seg of cleanSpec.split('/')) {
      if (!seg || seg === '.') continue;
      if (seg === '..') {
        parts.pop();
      } else {
        parts.push(seg);
      }
    }
    targetBase = parts.join('/');
  } else {
    targetBase = normalizePath(cleanSpec);
  }

  for (const ext of candidateExtensions) {
    const candidate = `${targetBase}${ext}`;
    if (availablePaths.has(candidate)) {
      return candidate;
    }
    if (ext && availablePaths.has(`${targetBase}/index${ext}`)) {
      return `${targetBase}/index${ext}`;
    }
    if (ext === '.py' && availablePaths.has(`${targetBase}/__init__.py`)) {
      return `${targetBase}/__init__.py`;
    }
  }

  return undefined;
}
