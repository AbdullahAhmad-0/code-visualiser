import { ExtensionRegistry } from './ExtensionRegistry';
import { dockerFlowExtension } from './docker-flow.extension';
import { envConfigExtension } from './env-config.extension';
import { jsCoreExtension } from './js-core.extension';
import { markdownGraphExtension } from './markdown-graph.extension';
import { pythonCoreExtension } from './python-core.extension';
import { structuredConfigExtension } from './structured-config.extension';
import { xmlTreeExtension } from './xml-tree.extension';

export { ExtensionRegistry } from './ExtensionRegistry';

export function createDefaultExtensionRegistry(): ExtensionRegistry {
  const registry = new ExtensionRegistry();
  registry.register(jsCoreExtension);
  registry.register(pythonCoreExtension);
  registry.register(dockerFlowExtension);
  registry.register(structuredConfigExtension);
  registry.register(xmlTreeExtension);
  registry.register(markdownGraphExtension);
  registry.register(envConfigExtension);
  return registry;
}
