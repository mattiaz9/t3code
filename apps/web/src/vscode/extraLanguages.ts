import { ExtensionHostKind, registerExtension } from "@codingame/monaco-vscode-api/extensions";

import kotlinGrammarUrl from "./grammars/kotlin.tmLanguage.json?url";
import tomlGrammarUrl from "./grammars/toml.tmLanguage.json?url";
import oneDarkProSyntaxUrl from "./oneDarkProSyntax.json?url";

export const ONE_DARK_PRO_SYNTAX_THEME = "Cursor One Dark Pro Syntax";

export async function registerExtraCodeLanguages(): Promise<void> {
  const syntaxTheme = registerExtension(
    {
      name: "t3-one-dark-pro-syntax",
      publisher: "t3",
      version: "1.0.0",
      engines: { vscode: "*" },
      contributes: {
        themes: [
          {
            id: ONE_DARK_PRO_SYNTAX_THEME,
            label: ONE_DARK_PRO_SYNTAX_THEME,
            uiTheme: "vs-dark",
            path: "./oneDarkProSyntax.json",
          },
        ],
      },
    },
    ExtensionHostKind.LocalProcess,
    { system: true },
  );
  syntaxTheme.registerFileUrl("./oneDarkProSyntax.json", oneDarkProSyntaxUrl);

  const toml = registerExtension(
    {
      name: "t3-toml",
      publisher: "t3",
      version: "1.0.0",
      engines: { vscode: "*" },
      contributes: {
        languages: [
          {
            id: "toml",
            aliases: ["TOML", "toml"],
            extensions: [".toml"],
            filenames: ["Cargo.lock", "Pipfile", "poetry.lock"],
          },
        ],
        grammars: [{ language: "toml", scopeName: "source.toml", path: "./toml.tmLanguage.json" }],
      },
    },
    ExtensionHostKind.LocalProcess,
    { system: true },
  );
  toml.registerFileUrl("./toml.tmLanguage.json", tomlGrammarUrl);

  const kotlin = registerExtension(
    {
      name: "t3-kotlin",
      publisher: "t3",
      version: "1.0.0",
      engines: { vscode: "*" },
      contributes: {
        languages: [
          {
            id: "kotlin",
            aliases: ["Kotlin", "kotlin"],
            extensions: [".kt", ".kts"],
          },
        ],
        grammars: [
          { language: "kotlin", scopeName: "source.kotlin", path: "./kotlin.tmLanguage.json" },
        ],
      },
    },
    ExtensionHostKind.LocalProcess,
    { system: true },
  );
  kotlin.registerFileUrl("./kotlin.tmLanguage.json", kotlinGrammarUrl);

  const frameworks = registerExtension(
    {
      name: "t3-framework-languages",
      publisher: "t3",
      version: "1.0.0",
      engines: { vscode: "*" },
      contributes: {
        languages: [
          { id: "vue", aliases: ["Vue"], extensions: [".vue"] },
          { id: "svelte", aliases: ["Svelte"], extensions: [".svelte"] },
          { id: "astro", aliases: ["Astro"], extensions: [".astro"] },
        ],
      },
    },
    ExtensionHostKind.LocalProcess,
    { system: true },
  );

  await Promise.all([
    syntaxTheme.whenReady(),
    toml.whenReady(),
    kotlin.whenReady(),
    frameworks.whenReady(),
  ]);
}
