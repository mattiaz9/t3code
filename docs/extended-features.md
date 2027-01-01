# Extended features

Features this fork adds on top of upstream T3 Code. When syncing with `main`, re-check each
entry below: resolve conflicts so the described behavior survives, and update the entry if the
code it points to moved.

## Workspace views: Chat, Browser, Code

The thread header has a segmented control, centered in the header, that switches the main
content between three views:

- **Chat**: the upstream thread view (timeline, composer, terminal drawer, thread details and the
  right panel). Nothing changes here.
- **Browser**: the integrated browser fills the content below the header. It shows the thread's
  active browser tab, or the "No preview yet" empty state when the thread has none. The browser
  surface in the right panel's launcher stays as it is.
- **Code**: a Monaco workbench with VS Code extensions fills the content below the header. The
  Code tab is disabled for threads without a workspace. The workbench supplies the file explorer,
  editor tabs, extensions, and settings. The right panel file viewer stays the existing preview.
  User settings live in `vscode/settings.json` under the environment state directory. A workspace
  `.vscode/settings.json` overrides those. The editor More Actions menu and the command palette
  open those JSON files. Auto save stays off so unsaved editor tabs can show a filled circle
  in place of the close icon until the file is saved. Cmd/Ctrl+S saves the current
  file, and Cmd/Ctrl+Shift+S saves every dirty file.
  The workbench chrome follows the T3 Code theme. A color
  theme named in settings colors syntax only. The explorer hides the workspace root folder header.
  Open VSX icon-theme images load through `/api/open-vsx-unpkg` so SVG file icons still paint.
  The desktop app reaches that route cross-origin, so `httpCors.ts` must allow the workbench's
  `x-client-*` headers or every extension install fails with "Failed to fetch".
  Built-in language features cover JSON, HTML, CSS, and Markdown. TypeScript and JavaScript
  use the bundled `typescript-language-server` rather than the in-browser TypeScript worker,
  so Cmd/Ctrl+click jumps to a definition in another file, including an import path. The
  packaged app stages TypeScript 6 beside that server: TypeScript 7 workspaces ship no
  `tsserver.js`, so initialize falls back to the bundled classic compiler. Dark appearance
  loads Cursor One Dark Pro as the editor color theme so its token rules keep their
  specificity; chrome still follows the T3 Code theme. Other common languages get TextMate
  highlighting. Installing a mapped linter or formatter extension does not run that
  extension. It lets the matching language server start when the tool is present in the
  workspace or on PATH: Oxc, Biome, ESLint, Prettier, dprint, Ruff, Black, C#, CSharpier,
  Java, Swift, Kotlin, Stylelint, Astro, Vue, Svelte, MDX, and Tailwind CSS (its server is
  bundled). `extensionKind` in `boot.ts` gives these a web kind, or VS Code ignores the languages
  and grammars they declare. Other Node-only extensions cannot run. Oxc also runs through `vp` in Vite+
  projects. Oxlint starts through `effect-tsgo` when the project has it, because stock Oxlint
  rejects a config with Effect rules. Each server's formatter registers under its extension's id, so
  `editor.defaultFormatter` can name it. `editor.formatOnSave` stays off until settings enable it.
  The current line uses a light background instead of a border. Desktop CSP allows
  `unsafe-eval`, `extension-file:`, and `data:` so the extension host can load language
  features, themes, and grammars. The editor shows breadcrumbs with the file path above the
  code; they stay visible while the file scrolls. Opening or selecting a file expands the
  explorer to that file. The explorer's context menu has Reveal in Finder (File Explorer or Files
  on other systems), shown only when the environment runs on this machine. VS Code's web build
  has no such command, so `registerExplorerReveal` in `boot.ts` adds it.
  When the environment is disconnected, the view shows the error with a Refresh button. Opening the
  Code view also reconnects, and the editor attaches again once a new session is up.
  `attachCodeWorkbench` reads the settings before it changes anything, so a failed attempt can be
  repeated.

In the Browser and Code views, the thread details, terminal drawer and right panel are hidden,
along with their header toggles. Their keyboard shortcuts do nothing: `terminal.*`,
`rightPanel.*`, `threadPanel.toggle`, `diff.toggle`, `preview.toggle`, project script chords,
`chat.find`, and the desktop menu's right-panel actions. Type-to-focus, paste-to-composer and the
composer chords are off too, so keys never land in the hidden composer. Preview chords (refresh,
zoom, find, focus URL) still work in the Browser view. Switching back to Chat restores every panel
as it was, because their open state is never changed, only ignored.

The selected view is per thread and in memory only, so a reload returns to Chat.

Each thread keeps its own open files in the Code view: tabs, split editors, the active file and
unsaved edits. They survive a reload (IndexedDB, in this browser only). Settling, archiving or
deleting the thread clears them, from this device or another. A thread with unsaved edits keeps its
files until those are saved, because the edits exist nowhere else. The workbench is a single
instance, so `threadEditors.ts` swaps its tabs on each switch, and every switch goes through
`runInWorkbenchOrder`. Unsaved files are stored as VS Code backups with the disk version they
started from, so saving over a file an agent changed meanwhile still reports a conflict.

Embedded side-chat panes always render as Chat.

Opening a thread from the sidebar selects Chat, including a click on the thread that is already
open. Search results, row keyboard activation, jump and traversal shortcuts, and a sidebar action
that opens the thread (its terminal status, or a linked pull request) do the same, so a thread
left on Browser or Code comes back to Chat. Archiving or snoozing still lands on the next thread's
own view.

**Go to file** (`Cmd/Ctrl+P`) opens the chosen file in the Code view and switches to it. Clicking a
file name in the diff panel does the same, for a file inside the thread's folder. A file link in
the chat does too, including its line and column when the link has them. A link in a side chat
stays in the host's panel, because that pane always renders as Chat. A file outside that
folder still opens in the editor, and a thread with no workspace folder still opens the file in
the sidebar.

Clicking a server in the thread details Servers list opens that URL in the Browser view and
leaves the right panel alone. A modified click still opens the system browser.

The Code view's file tree sits on the left of the file. Opening a file leaves that tree open, at its own
width, and expands it to the open file. `pinExplorer` keeps it visible beside the file. It does not
use the right panel's explorer width or hide-explorer setting, and it has no hide control.

`Ctrl+Tab` and `Ctrl+Shift+Tab` (`workspaceView.next` / `workspaceView.previous`) move to the next
or previous view and wrap. Code is skipped when the thread has no workspace. Thread switching
(`thread.next` / `thread.previous`) stays on `mod+shift+[` / `mod+shift+]`, because upstream's
desktop defaults bind Ctrl+Tab to those commands and the later rule would win. Startup also
skips upstream's late Ctrl+Tab migrations for `thread.next` and `thread.previous`. `Option+C`,
`Option+B`, and `Option+E` (`Alt+C`, `Alt+B`, and `Alt+E` on other keyboards;
`workspaceView.chat` / `workspaceView.browser` / `workspaceView.code`) open Chat, Browser, and
Code directly. The header tabs show that chord. They do nothing while a text field or the
terminal has focus, and Code does nothing when the thread has no workspace. They also run while
the Browser view's page has focus, because the desktop preview forwards those chords. A text
field in the page keeps the key. A saved copy of the original `Shift+C` / `Shift+B` / `Shift+E`
chords is moved to Option once on startup; a chord the user edited stays as they left it.

The Browser view's address bar has a locate button after Annotate. It highlights elements the
same way Annotate does. Choosing one opens that element's source in the Code view and places the
caret on the closest line. A library element opens the component in this workspace that rendered
it. The button is desktop-only, like Annotate. The page has to be a development build that
records source locations.

### Where it lives

- `apps/web/src/workspaceViewStore.ts`: per-thread view and Code view location (zustand).
- `apps/web/src/diffFileActions.ts`: a diff file name opens in the Code view.
- `apps/web/src/chatFileActions.ts`: a chat file link opens in the Code view.
- `workspaceView.next` / `workspaceView.previous` / `workspaceView.chat` / `workspaceView.browser` /
  `workspaceView.code` in `packages/shared/src/keybindings.ts`, handled in `ChatView`. The desktop
  preview forwards them from `ReopenClosedViewShortcut`.
- `apps/desktop/src/preview/SourcePickPreload.ts` and `sourceCandidates.ts`: the locate button.
  `apps/web/src/previewSourceLocation.ts` picks the workspace file. On React 19 the exact line
  comes from each fiber's `_debugStack`, mapped by `sourceMaps.ts`. React Grab's stack points at
  the start of each component and skips the inline `data:` maps dev servers serve, so it is only
  a fallback.
- `apps/web/src/components/chat/WorkspaceView.tsx`: `WorkspaceViewTabs` (header control) and
  `WorkspaceViewContent` (mounts the lazy `PreviewPanel` or `VsCodeCodeSurface`).
- `apps/web/src/vscode/`: boots `@codingame/monaco-vscode-api` in the Code tab. Files go through
  the environment RPCs. There is no VS Code workbench server.
- `apps/web/src/vscode/threadEditors.ts` and `threadEditorsStore.ts`: each thread's open files.
- `apps/web/src/components/preview/openDiscoveredPort.ts`: a Servers-list click switches to the
  Browser view.
- `apps/web/src/components/ChatView.tsx`: all wiring; search for `chatViewActive` and
  `workspaceView`.
- `apps/web/src/components/Sidebar.tsx`: `openSidebarThread` selects Chat when the sidebar opens a
  thread. `navigateToThread` leaves the next thread's view unchanged for archive and snooze advance.
- `apps/web/src/components/chat/useChatShortcuts.ts`: the `composerVisible` input.
- `apps/web/src/components/chat/ChatHeader.tsx`: the `className` prop that caps the breadcrumb
  width so it does not run under the centered control.

### Invariants to keep when merging

- `rightPanelOpen` in `ChatView` is `rightPanelState.isOpen && chatViewActive`. Everything derived
  from it (presence, maximize, titlebar ownership) then treats the panel as closed outside Chat,
  and `ChatRightPanel` itself only renders when `chatViewActive`. If upstream adds new uses of
  `rightPanelState.isOpen`, decide whether they need the same gate.
- The chat body is hidden, not unmounted: the canvas wrapper and the terminal drawers (wrapped in
  a `contents` div) get `inert` and `invisible` (`visibility: hidden`) outside Chat, and the
  overlay is positioned inside the chat column, which is `relative`. Unmounting or `display: none`
  would refit terminals to zero size and lose timeline scroll.
- The overlay must not get a z-index. On desktop the page is a `fixed` webview at the app root
  (`ElectronBrowserHost`, z-30 by default), so a stacking context on the overlay would paint over
  it and leave the Browser view blank. The find bar and agent cursor (z-40) inside the overlay must
  also stay above the webview, so raising the webview's z-index is not a fix either.
- Any new panel-opening shortcut or desktop menu action that upstream adds to `ChatView` needs the
  same `chatViewActive` gate. A handler written after the gated `rightPanelShortcuts` spread
  replaces that command, so `rightPanel.close` returns false unless `chatViewActive`.
  `useRightPanelActions` receives `embedded: embedded || !chatViewActive` only to drop its
  `preview.toggle` bus subscription.
- `workspaceView.next` and `workspaceView.previous` stay outside that gate. They switch views from
  Chat, Browser, and Code, including when the desktop preview forwards them. So do
  `workspaceView.chat`, `workspaceView.browser`, and `workspaceView.code`.
- `thread.recent.next` and `thread.recent.previous` stay unbound by default. Upstream binds
  `thread.next` and `thread.previous` to `Ctrl+Tab` and `Ctrl+Shift+Tab` when `isDesktop`, and
  the last matching rule wins, so those defaults would take the workspace-view chords. Leave
  both pairs out of the defaults, and do not migrate a saved `thread.recent` Ctrl+Tab rule onto
  `thread.next`. The commands stay in the keybinding list.
- Locate opens files in the folder `ChatView` already gives the Code view (`workspaceRoot` on
  `PreviewPanel`). A draft, and a thread whose detail loaded before its shell, are absent from
  the shell atom; reading only that atom reports that the thread has no folder.
- The preview mini player is not rendered outside Chat, so a browser tab is never presented in two
  places at once.
- A plain click on a Servers row switches to the Browser view. It does not call `openBrowser`, so
  the right panel stays as it was.
- The right panel's Files surface still keys on `useThreadFilesMutationId`. ChatView does not
  subscribe to that id: a finished tool must not re-render the chat screen. The Code view's
  Monaco workbench reads files through the environment RPCs and does not take that revision.
- The header is a `@container/chat-header`. Tab labels collapse to icons below 40rem of header
  width, and the breadcrumb's `max-w` uses the same breakpoint.
- New panel toggles rendered in the header must stay hidden outside Chat.
- The CLI stages the bundled language servers and the packages they load from disk, including
  `jsonc-parser`, `yaml`, `typescript`, and `typescript-language-server`
  (`scripts/lib/cli-external-packages.ts`). Node code that uses those packages must load them
  with `createRequire`. An ESM import fails the CLI single-executable build.
  `languageServerCatalog.ts` resolves the language servers with `createRequire` as well.
  `vscode-jsonrpc` stays staged for those language servers, and the Copilot SDK bundle still
  inlines it. Windows embeds that Linux CLI archive as the WSL runtime, so
  `validateWindowsPackagedPayload` must keep allowing package `bin.mjs` files under
  `node_modules` (`yaml` ships one). Reject only a server bundle `bin.mjs` outside
  `node_modules`. The Windows verify job runs a bundled script with no install, so
  `release-desktop.yml` must copy the real `yaml` package next to that bundle:
  `schemaYaml` loads it with `createRequire`, which esbuild cannot inline.

### Not covered

- Mobile (`apps/mobile`) has its own navigation and does not have these views.
- `Ctrl+Tab` / `Ctrl+Shift+Tab` cycle views. `Option+C`, `Option+B`, and `Option+E` (`Alt` on
  other keyboards) open one view.
  Go to file (`Cmd/Ctrl+P`), a diff file name, a chat file link, and the browser's locate button
  also switch to Code, because that is where the file opens.

## Desktop updates from this fork

Desktop builds look for updates in this fork's GitHub releases instead of upstream's. No code
change is involved: build with the variable set in the shell, for example
`T3CODE_DESKTOP_UPDATE_REPOSITORY=mattiaz9/t3code vp run dist:desktop:dmg:arm64`. The build
script reads it from the environment only, not from `.env`. Without it, a local build has no
update feed and its updater is disabled; check for `app-update.yml` in the built app's
`Contents/Resources`.

When merging, check that `resolveGitHubPublishConfig` in `scripts/build-desktop-artifact.ts`
still honours `T3CODE_DESKTOP_UPDATE_REPOSITORY` and falls back to `GITHUB_REPOSITORY`.

## Product analytics off in fork builds

Upstream sends product analytics by default. Building with
`T3CODE_TELEMETRY_ENABLED=false` bakes "off" into the server bundle as the default. Setting
`T3CODE_TELEMETRY_ENABLED=true` when the app runs still turns analytics on. `release/build.txt`
sets the variable. So do the `build_bundle` job in `release-fork.yml` and the CLI
single-executable step in `release-desktop.yml`, which bundles the server again.

When merging, keep `__T3CODE_BUILD_TELEMETRY_ENABLED__` in `apps/server/vite.config.ts`,
`telemetryTierForBuild` in `apps/server/src/config.ts`, its use in
`apps/server/src/telemetry/AnalyticsService.ts` and `apps/server/src/cloud/relayTracing.ts`,
and the variable in both workflows. A saved tier applies only after the user chooses one
(`telemetryTierUpdatedAt`). Runtime `T3CODE_TELEMETRY_ENABLED=true` still turns analytics on.
If upstream adds another step that bundles the server, set the variable there too.

## Fork releases (stable and nightly)

Upstream's `release.yml` only runs on `pingdotgg/t3code`. This fork publishes its own releases
with `.github/workflows/release-fork.yml`, which builds every desktop target upstream ships on
GitHub-hosted runners and publishes them as releases on this repository. CI builds pick up
`GITHUB_REPOSITORY` as their update feed, so installs update from the fork.

- **Nightly**: runs daily from the default branch (which must be `mattiaz9`; GitHub schedules only
  run there) when there are new commits since the last nightly, or by hand with
  `channel=nightly`. Versions are `<next patch>-nightly.<date>.<run>`, where the next patch is
  above both `apps/desktop/package.json` and the newest fork stable. Each nightly rewrites
  `nightly.json` on the `update-feed` release, which the patched electron-updater reads. Never
  delete that release. An upstream sync that rebases `mattiaz9` leaves the last nightly tag off
  the branch; the scheduled run still releases that rewritten tip. It still skips when the branch
  has only moved backward behind the tag, or when nothing new has landed inside the six-hour gap.
  `shouldReleaseNightly` keeps the upstream default (skip on divergence). Only `release-fork.yml`
  passes `releaseWhenDiverged: true`. Keep that call when merging.
- **Stable**: run the workflow by hand with `channel=stable` and a `version` (for example
  `0.1.10`). It becomes the repository's latest release.

The workflow only adds a file and calls the shared `release-desktop.yml` with its inputs. When
merging, check that `release-desktop.yml` inputs, artifact names (`js-bundle`, `desktop-*`,
`cli-*`) and the Windows job's wait for the job named `Build Linux <arch>` still match. The
bundle job copies `apps/server/dist/client/.vite/manifest.json` to `vite-manifest.release.json`
before that upload, the same step as `release.yml`. `release-desktop.yml` moves it back.
GitHub's artifact upload drops the hidden `.vite` directory, so skipping the copy ships a
client with no asset manifest. The macOS
arm64 leg runs on `macos-15` so the launch check can open the arm64 app. The x64 leg runs on
`macos-15-intel`, a separate hosted pool, so the two Mac builds do not both wait on arm64
capacity. If GitHub cancels one before it starts, `release-fork-retry.yml` re-runs that
release, up to five attempts. A leg that started and failed is not re-run. Keep that
workflow's trigger when merging. Signing is optional: without the Apple and Azure secrets that
`release-desktop.yml` reads, builds are unsigned and macOS cannot install in-app updates, so
users download new versions by hand. Upstream's "Require signing for stable and nightly
releases" step runs only on `pingdotgg/t3code`; keep that repository gate when merging.
Remote-server CLI updates still come from upstream (`packages/shared/src/cliRelease.ts`).

## CI and pull request checks are off

This fork runs release workflows only. Every other file in `.github/workflows` keeps its original
`on:` block commented out, with a `workflow_dispatch` trigger in its place, so pushes and pull
requests do not start checks. The workflows that stay active are `release-fork.yml`,
`release-fork-retry.yml`, `release.yml`, `release-desktop.yml`, and `publish-aur.yml` (the AUR
step `release.yml` calls).

When merging upstream, leave those triggers commented on any workflow that is not one of those
five. Upstream will otherwise turn CI, previews, and issue automation back on. A reusable
workflow that only declares `workflow_call` keeps that trigger: `mobile-eas-preview-build.yml`
and `mobile-eas-production-build.yml` have no push or pull request trigger, and their callers
are dispatch-only. Commenting out `workflow_call` would stop those callers from invoking them.

## Cursor plugin skills

Upstream [pingdotgg/t3code#63657](https://github.com/pingdotgg/t3code/pull/63657) lists enabled
plugin skills in the composer and rewrites `$name` mentions. It does not put team-marketplace
skills in the model's catalog. This fork still lists those skills to the agent on the first
message of a conversation (and again after a compaction or rollback). The Cursor SDK only puts
public marketplace plugins in the model's own catalog, so a team plugin's skill travels in the
prompt.

When merging `main`, keep the catalog listing. Take upstream's discovery, picker, and mention
rewrites. The files below are the ones that conflict.

### Where it lives

- `packages/provider-cursor/src/server/enabledPlugins.ts`: reads the account's enabled plugins.
- `packages/provider-cursor/src/server/skills.ts`: scans `~/.cursor/plugins/local` and the newest
  completed cache revision of each enabled plugin, and collects team-plugin skills the SDK omits.
- `packages/provider-cursor/src/server/adapter.ts`: rewrites `$name` to `/name`, attaches an
  invoked skill's text, and appends the team-plugin catalog.
- `packages/provider-cursor/src/server/driver.ts`: caches the enabled-plugin lookup, invalidates
  it on sign-in and sign-out, and passes a failed lookup to the session as `undefined`.

### Invariants to keep when merging

- A failed or timed-out lookup is `undefined` for the session, not `[]`. The session does not
  mark the catalog as delivered, so the next message asks again. The picker still lists folder
  and local plugin skills from an empty fallback.
- Only the cache revision whose `.cache-complete` marker is newest is read.
- A team plugin (`marketplace !== "cursor-public"`) is `userInvocationOnly` in the picker. Its
  skill is also named in the prompt until the catalog has been delivered.
- With no team plugin enabled, the first turn skips the plugin scan. Folder skills and local
  plugins are still listed when the account lookup fails.
- A compaction (`/compress`) or a thread rollback clears the delivered flag so the catalog is
  sent again. A conversation this process has not sent to is assumed already told when
  `nativeThreadHasTurns` (or `runOrdinal > 1`) is set.

## Git fetch when a checkout becomes current

Opening a new thread, changing that draft's project, selecting a thread in the sidebar, or changing the branch in the thread details panel fetches that checkout's upstream immediately. The background poll can wait minutes when a checkout has been idle, so the branch list and ahead/behind counts would otherwise stay stale until the next tick. Battery saver (fetch interval `0`) still skips the network fetch; the server treats this like any other status refresh.

### Where it lives

- `requestCheckoutGitFetch` in `packages/client-runtime/src/state/vcsStatusRevalidation.ts`.
- Web: `apps/web/src/hooks/useHandleNewThread.ts` (New thread), `apps/web/src/lib/moveDraftToProject.ts` and `apps/web/src/components/chat/useDraftEnvironmentRouting.ts` (the draft's project or machine changes), `apps/web/src/components/Sidebar.tsx` (selecting a thread or draft), `apps/web/src/components/BranchToolbarBranchSelector.tsx` (a branch change in the thread details panel).
- Mobile: `setProject` and `selectEnvironment` in `apps/mobile/src/features/threads/new-task-flow-provider.tsx`, and selecting a thread in `apps/mobile/src/features/home/HomeRouteScreen.tsx`. Checking out a branch already refreshes status from the git actions.
- Nitro: `beginNewChat`, `beginNewChatFromPullRequest`, and a project change in `updateNewChat` (`apps/mobile-nitro/src/state/newChat.ts`), and selecting a thread in `apps/mobile-nitro/src/features/home/ThreadListRow.tsx`. Checking out a branch already refreshes status from the thread git actions.

### Invariants to keep when merging

- Fetch the checkout the thread is using (`worktreePath`, otherwise the project's `workspaceRoot`), through `vcs.refreshStatus`, and do not wait on it.
- A draft, and a thread that has not run yet, fetches again when its details panel subscribes. An explicit refresh publishes the current remote status even when the counts are unchanged, so Pull can replace the hidden up-to-date button. The background poll still publishes only when the counts change.
- A draft that stays on the same project does not fetch again just because its machine-routing mode changed. Changing the branch from the composer strip does not fetch. Changing it from the thread details panel does. An automatic default base branch does not.
- Multi-selecting sidebar rows does not fetch. Opening the row does, including search, keyboard, and jump.
- Leave the background interval, idle backoff, and the 15-second fetch cache alone.

## Portless URLs in thread servers

The Servers list keeps every listener as `localhost:<port>`. When a listener's environment has
`PORTLESS_URL` and that value is an http(s) URL without credentials, one extra row shows that
name (`myapp.localhost`, a worktree prefix, or a custom TLD). Several sockets often share the
variable, so the name is not repeated and the ports stay visible. Stop and port forward still
target the app's listen port, not the proxy port in the name. A remote desktop preview opens
that listen port. Windows listeners stay `localhost:<port>`. A plain click opens the row in the
Browser view, the same as any other server.

### Where it lives

- `apps/server/src/preview/PortScanner.ts`: reads `PORTLESS_URL` and adds one named row.
- `apps/web/src/discoveredServerAddress.ts`: the label, and which URL a click or forward uses.
- `apps/web/src/components/chat/ThreadServersPanel.tsx`: the Servers row.
- `apps/web/src/components/preview/openDiscoveredPort.ts`: the click opens the Browser view.

### Invariants to keep when merging

- Listener rows stay `localhost:<port>`. The named row is extra, once per `PORTLESS_URL`.
- Its `port` is the app's listen port, not the proxy port published in the URL.
- A configured preview URL for a listen port still wins on that listener row.
- Reject credentials and non-http values. Do not probe the named URL during discovery.
- A plain click opens the Browser view and does not open the right panel.

## Composer usage gauges

The chat composer's footer shows the selected model's provider usage as one or more
circular gauges immediately before the model button. Each gauge is the remaining
percent of one allowance. Grok Build shows two: Grok Models and Other Models. Other
providers show the allowances that apply to the selected model (Antigravity keeps the
matching model family; OpenCode Go windows only appear for Go models).

The rings follow the provider already on the server snapshot, so changing model swaps
them at once. A limits refresh also runs when the gauges first appear, when the model
changes, and after a turn finishes, so the numbers move once that provider reports
again. A turn always reads again. Other refreshes wait a minute between reads of the
same account.

### Where it lives

- `usageGaugeWindows` in `packages/shared/src/usageLimits.ts`: which windows become gauges.
- `usageGaugeLabel` in `packages/shared/src/usageLimitsCopy.ts`: Grok Build's pool names.
- `apps/web/src/components/chat/ComposerUsageGauges.tsx`: the rings and the refresh.
- `ComposerControlsBar` places them before the model picker. The resting-controls
  measurement counts their width so the permissions chip still collapses.

### Invariants to keep when merging

- Grok Build keeps both plan pools and hides the overall total when both are present.
- A Claude weekly window named for one model (`seven_day_<model>`) shows only when the
  selected model matches it. `windowLimitsModel` is that check.
- The gauges show remaining percent, including when Settings is set to show used on the
  Usage page.
- Desktop uses this web composer. Mobile and Nitro do not have the rings.
- The refresh is `limitsOnly` for the selected instance. A finished turn passes `fresh`.
