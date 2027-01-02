import * as NodeOS from "node:os";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "vite-plus/test";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import type * as Scope from "effect/Scope";
import { symlinksSupported } from "@t3tools/shared/testing/symlinks";

import { cursorEnabledPluginsFromResponse } from "./enabledPlugins.ts";
import {
  cursorInvokedSkillNames,
  discoverCursorSessionSkills,
  discoverCursorSkills,
  probeCursorSkills,
  rewriteCursorSkillMentions,
} from "./skills.ts";

const runNode = <A, E>(
  effect: Effect.Effect<A, E, FileSystem.FileSystem | Path.Path | Scope.Scope>,
) => effect.pipe(Effect.scoped, Effect.provide(NodeServices.layer), Effect.runPromise);

describe("Cursor skills", () => {
  it("discovers project skills up to the Git root, then user and built-in skills by precedence", async () =>
    await runNode(
      Effect.gen(function* () {
        const fileSystem = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const userHome = yield* fileSystem
          .makeTempDirectoryScoped({
            directory: NodeOS.tmpdir(),
            prefix: "cursor-skills-home-",
          })
          .pipe(Effect.flatMap((directory) => fileSystem.realPath(directory)));
        const outside = yield* fileSystem
          .makeTempDirectoryScoped({
            directory: NodeOS.tmpdir(),
            prefix: "cursor-skills-workspace-",
          })
          .pipe(Effect.flatMap((directory) => fileSystem.realPath(directory)));
        const repoRoot = path.join(outside, "repo");
        const workspace = path.join(repoRoot, "packages", "app");
        const writeSkill = Effect.fn("writeCursorSkill")(function* (
          root: string,
          name: string,
          contents: string,
        ) {
          const skillDirectory = path.join(root, name);
          yield* fileSystem.makeDirectory(skillDirectory, { recursive: true });
          yield* fileSystem.writeFileString(path.join(skillDirectory, "SKILL.md"), contents);
        });

        yield* writeSkill(
          path.join(userHome, ".cursor", "skills"),
          "review",
          "---\ndescription: user review\n---\n",
        );
        yield* writeSkill(
          path.join(userHome, ".cursor", "skills"),
          "release",
          "---\ndescription: user release\n---\n",
        );
        yield* writeSkill(path.join(outside, ".agents", "skills"), "outside-repo", "Outside");
        yield* writeSkill(
          path.join(repoRoot, ".cursor", "skills"),
          "review",
          "---\ndescription: repo review\n---\n",
        );
        yield* writeSkill(
          path.join(repoRoot, ".agents", "skills"),
          "release",
          "---\ndescription: repo release\n---\n",
        );
        yield* writeSkill(
          path.join(repoRoot, "packages", ".agents", "skills"),
          "packages",
          "Between",
        );
        // Linked worktrees and submodules have a `.git` file instead of a directory.
        yield* fileSystem.writeFileString(path.join(repoRoot, ".git"), "gitdir: elsewhere\n");
        yield* writeSkill(
          path.join(workspace, ".agents", "skills", "nested"),
          "review",
          "---\nname: Review changes\ndescription: project review\n---\n",
        );
        yield* writeSkill(
          path.join(workspace, ".cursor", "skills"),
          "internal",
          "---\nuser-invocable: false\n---\n",
        );
        yield* writeSkill(
          path.join(workspace, ".cursor", "skills"),
          "oversized",
          "x".repeat(1_000_001),
        );
        const builtinRoot = path.join(userHome, ".cursor", "skills-cursor");
        yield* writeSkill(builtinRoot, "loop", "---\ndescription: builtin loop\n---\n");
        yield* writeSkill(builtinRoot, "review", "---\ndescription: builtin review\n---\n");
        yield* writeSkill(builtinRoot, "goal", "---\ndescription: builtin goal\n---\n");
        yield* writeSkill(builtinRoot, "ide-only", "---\nmetadata:\n  surfaces:\n    - ide\n---\n");
        yield* fileSystem.makeDirectory(path.join(userHome, ".codex"), { recursive: true });
        yield* fileSystem.writeFileString(
          path.join(userHome, ".codex", "skills"),
          "not a directory",
        );

        const skills = yield* discoverCursorSkills(workspace, { HOME: userHome });
        expect(skills).toEqual([
          {
            name: "internal",
            path: path.join(workspace, ".cursor", "skills", "internal", "SKILL.md"),
            scope: "project",
            enabled: true,
            userInvocable: false,
          },
          {
            name: "loop",
            description: "builtin loop",
            path: path.join(builtinRoot, "loop", "SKILL.md"),
            scope: "system",
            enabled: true,
          },
          {
            name: "oversized",
            path: path.join(workspace, ".cursor", "skills", "oversized", "SKILL.md"),
            scope: "project",
            enabled: true,
          },
          {
            name: "packages",
            path: path.join(repoRoot, "packages", ".agents", "skills", "packages", "SKILL.md"),
            scope: "project",
            enabled: true,
          },
          {
            name: "release",
            description: "repo release",
            path: path.join(repoRoot, ".agents", "skills", "release", "SKILL.md"),
            scope: "project",
            enabled: true,
          },
          {
            name: "review",
            displayName: "Review changes",
            description: "project review",
            path: path.join(workspace, ".agents", "skills", "nested", "review", "SKILL.md"),
            scope: "project",
            enabled: true,
          },
        ]);
        expect(
          (yield* probeCursorSkills(workspace, { HOME: userHome }).pipe(Effect.result))._tag,
        ).toBe("Failure");
      }),
    ));

  it("discovers skills shipped by a user-local Cursor plugin", async () =>
    await runNode(
      Effect.gen(function* () {
        const fileSystem = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const userHome = yield* fileSystem
          .makeTempDirectoryScoped({ directory: NodeOS.tmpdir(), prefix: "cursor-plugin-home-" })
          .pipe(Effect.flatMap((directory) => fileSystem.realPath(directory)));
        const pluginRoot = path.join(userHome, ".cursor", "plugins", "local", "acme");
        yield* fileSystem.makeDirectory(path.join(pluginRoot, ".cursor-plugin"), {
          recursive: true,
        });
        yield* fileSystem.writeFileString(
          path.join(pluginRoot, ".cursor-plugin", "plugin.json"),
          JSON.stringify({ name: "acme" }),
        );
        const skillDirectory = path.join(pluginRoot, "skills", "acme-deploy");
        yield* fileSystem.makeDirectory(skillDirectory, { recursive: true });
        yield* fileSystem.writeFileString(
          path.join(skillDirectory, "SKILL.md"),
          "---\ndescription: plugin deploy\n---\n",
        );

        const writeCachedSkill = Effect.fn("writeCachedCursorPluginSkill")(function* (
          marketplace: string,
          plugin: string,
          skill: string,
          manifest: object,
          revision = "sha",
        ) {
          const root = path.join(
            userHome,
            ".cursor",
            "plugins",
            "cache",
            marketplace,
            plugin,
            revision,
          );
          yield* fileSystem.makeDirectory(path.join(root, ".cursor-plugin"), { recursive: true });
          yield* fileSystem.writeFileString(path.join(root, ".cache-complete"), "");
          yield* fileSystem.writeFileString(
            path.join(root, ".cursor-plugin", "plugin.json"),
            JSON.stringify(manifest),
          );
          yield* fileSystem.makeDirectory(path.join(root, skill), { recursive: true });
          yield* fileSystem.writeFileString(path.join(root, skill, "SKILL.md"), "Do the thing.\n");
        });
        yield* writeCachedSkill("cursor-public", "demo", "skills/review", { name: "demo" });
        yield* writeCachedSkill("acme-team", "ops", "playbooks/rollback", {
          skills: ["./playbooks/", "../../../../../skills"],
        });
        yield* writeCachedSkill("cursor-public", "turned-off", "skills/stale", {});
        // An update leaves the previous revision on disk until Cursor next prunes the cache.
        yield* writeCachedSkill("cursor-public", "demo", "skills/removed", {}, "0-previous");
        yield* fileSystem.utimes(
          path.join(
            userHome,
            ".cursor/plugins/cache/cursor-public/demo/0-previous/.cache-complete",
          ),
          0,
          0,
        );

        const enabledPlugins = Effect.succeed([
          { marketplace: "cursor-public", name: "demo" },
          { marketplace: "acme-team", name: "ops" },
        ]);
        const skills = yield* discoverCursorSkills(undefined, { HOME: userHome }, enabledPlugins);
        expect(
          skills.map((skill) => [skill.name, skill.scope, skill.userInvocationOnly ?? false]),
        ).toEqual([
          ["acme-deploy", "user", false],
          ["review", "user", false],
          ["rollback", "user", true],
        ]);
        const session = yield* discoverCursorSessionSkills(
          undefined,
          { HOME: userHome },
          enabledPlugins,
        );
        expect(session.unlisted.map((skill) => skill.name)).toEqual(["rollback"]);
        expect(
          (yield* discoverCursorSkills(undefined, { HOME: userHome })).map((skill) => skill.name),
        ).toEqual(["acme-deploy"]);
      }),
    ));

  it("reads the account's enabled plugins and their marketplaces", () => {
    expect(
      cursorEnabledPluginsFromResponse({
        plugins: [
          { isEnabled: true, plugin: { name: "demo", marketplace: { name: "cursor-public" } } },
          { isEnabled: true, plugin: { name: "ops", marketplaceId: "7" } },
          { isEnabled: false, plugin: { name: "turned-off", marketplaceId: "7" } },
          { isEnabled: true, plugin: { name: "orphan", marketplaceId: "8" } },
        ],
        marketplaces: [{ id: "7", name: "acme-team" }],
      }),
    ).toEqual([
      { marketplace: "cursor-public", name: "demo" },
      { marketplace: "acme-team", name: "ops" },
    ]);
  });

  it.skipIf(!symlinksSupported)(
    "follows the first in-root alias and treats outside skills as package boundaries",
    async () =>
      await runNode(
        Effect.gen(function* () {
          const fileSystem = yield* FileSystem.FileSystem;
          const path = yield* Path.Path;
          const userHome = yield* fileSystem.makeTempDirectoryScoped({
            directory: NodeOS.tmpdir(),
            prefix: "cursor-skills-home-",
          });
          const workspace = yield* fileSystem
            .makeTempDirectoryScoped({
              directory: NodeOS.tmpdir(),
              prefix: "cursor-skills-workspace-",
            })
            .pipe(Effect.flatMap((directory) => fileSystem.realPath(directory)));
          const library = yield* fileSystem.makeTempDirectoryScoped({
            directory: NodeOS.tmpdir(),
            prefix: "cursor-skills-library-",
          });
          const writeSkill = Effect.fn("writeCursorSkill")(function* (
            directory: string,
            contents: string,
          ) {
            yield* fileSystem.makeDirectory(directory, { recursive: true });
            yield* fileSystem.writeFileString(path.join(directory, "SKILL.md"), contents);
          });

          yield* writeSkill(path.join(library, "shared-review"), "---\ndescription: shared\n---\n");
          yield* writeSkill(path.join(library, "shared-review", "hidden"), "---\n---\n");
          const root = path.join(workspace, ".cursor", "skills");
          const collection = path.join(root, "collection");
          yield* writeSkill(path.join(collection, "nested"), "Nested skill");
          yield* fileSystem.symlink(collection, path.join(root, "alias"));
          yield* fileSystem.symlink(path.join(collection, "nested"), path.join(root, "copy"));
          yield* fileSystem.symlink(path.join(library, "shared-review"), path.join(root, "review"));

          const skills = yield* discoverCursorSkills(workspace, { HOME: userHome });
          expect(skills).toEqual([
            {
              name: "nested",
              path: path.join(root, "alias", "nested", "SKILL.md"),
              scope: "project",
              enabled: true,
            },
            {
              name: "review",
              description: "shared",
              path: path.join(root, "review", "SKILL.md"),
              scope: "project",
              enabled: true,
            },
          ]);
          expect(
            (yield* probeCursorSkills(workspace, { HOME: userHome }).pipe(Effect.result))._tag,
          ).toBe("Success");
        }),
      ),
  );

  it("rewrites only discovered skill mentions into Cursor slash invocations", () => {
    expect(cursorInvokedSkillNames("use $Review_Pr:V2 here")).toEqual(new Set(["Review_Pr:V2"]));
    expect(cursorInvokedSkillNames("please $review this")).toEqual(new Set(["review"]));
    expect(
      rewriteCursorSkillMentions("use $review, keep $HOME and 5$review", new Set(["review"])),
    ).toBe("use /review, keep $HOME and 5$review");
    expect(rewriteCursorSkillMentions("please $review this", new Set(["review"]))).toBe(
      "please /review this",
    );
    const rewritten = rewriteCursorSkillMentions("请用，$review。", new Set(["review"]));
    expect(rewritten).toBe("请用，/review。");
    expect(cursorInvokedSkillNames(rewritten)).toEqual(new Set(["review"]));
  });
});
