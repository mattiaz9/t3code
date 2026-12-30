import { getService, ILanguageFeaturesService } from "@codingame/monaco-vscode-api";
import { ExtensionIdentifier } from "@codingame/monaco-vscode-api/vscode/vs/platform/extensions/common/extensions";
import type { VsCodeLanguageServer } from "@t3tools/contracts/vscode";

const OWNER_PREFIX = "t3-formatter=";
const OWNER_PATTERN = /t3-formatter=([\w.-]+)/;

/**
 * Language clients share one anonymous extension, so `editor.defaultFormatter` cannot name them.
 * The selector's pattern is the only caller-controlled value that reaches the formatter registry;
 * the extra brace alternative carries the extension id there and never matches a real file.
 */
export function documentSelectorFor(
  server: VsCodeLanguageServer,
): { readonly language: string; readonly pattern?: string }[] {
  return server.languageIds.map((language) =>
    server.extensionId === undefined
      ? { language }
      : { language, pattern: `**/{*,${OWNER_PREFIX}${server.extensionId}}` },
  );
}

interface FormatterProvider {
  readonly extensionId?: ExtensionIdentifier;
  readonly displayName?: string;
}

interface FormatterRegistry<Provider extends FormatterProvider, Registration> {
  register(selector: unknown, provider: Provider): Registration;
}

export async function identifyLanguageClientFormatters(): Promise<void> {
  const features = await getService(ILanguageFeaturesService);
  identifyFormatters(features.documentFormattingEditProvider as FormatterRegistry<never, unknown>);
  identifyFormatters(
    features.documentRangeFormattingEditProvider as FormatterRegistry<never, unknown>,
  );
}

function identifyFormatters<Provider extends FormatterProvider, Registration>(
  registry: FormatterRegistry<Provider, Registration>,
): void {
  const register = registry.register.bind(registry);
  registry.register = (selector, provider) => {
    const owner = OWNER_PATTERN.exec(JSON.stringify(selector))?.[1];
    return register(
      selector,
      owner === undefined
        ? provider
        : { ...provider, extensionId: new ExtensionIdentifier(owner), displayName: owner },
    );
  };
}
