import { ExtensionHostKind, registerExtension } from "@codingame/monaco-vscode-api/extensions";

import kotlinGrammarUrl from "./grammars/kotlin.tmLanguage.json?url";
import tomlGrammarUrl from "./grammars/toml.tmLanguage.json?url";

export async function registerExtraCodeLanguages(): Promise<void> {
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

  await Promise.all([toml.whenReady(), kotlin.whenReady()]);
}
