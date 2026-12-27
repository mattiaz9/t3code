---
title: Desktop Browser Engines - Plan
type: feat
date: 2026-12-25
topic: desktop-browser-engines
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
deepened: 2026-12-25
---

# Desktop Browser Engines - Plan

## Goal Capsule

- **Objective:** A desktop user can check a Safari or Firefox bug in the thread browser without leaving T3 Code, and the agent sees the same page.
- **Means:** Keep desktop Chromium native. Run WebKit and Firefox as one shared streamed tab on the desktop app. (KTD1)
- **Product authority:** This plan covers desktop engine switching only. Web and mobile stay on Chromium.
- **Open blockers:** None.
- **Product Contract preservation:** changed: R14, R16–R21 — planning confirmed passkeys on every desktop OS, native Chromium restore, partitioned-cookie handling, control and recording rules, and first-use install failure.

---

## Product Contract

### Summary

The desktop app can switch the current browser tab among Chromium, WebKit, and Firefox. The user and the agent share that tab. Storage copies on switch so ordinary signed-in checks can continue. Annotate, locate, and passkeys work on the streamed engine tab.

### Problem Frame

Safari and Firefox bugs are checked today by leaving T3 Code and testing in those browsers by hand. The built-in browser is Chromium only. Desktop local tabs are a native Chromium view. Web, mobile, and some remote tabs stream host Chromium. The user and the agent already share one tab. That shared view is the constraint this work keeps.

### Key Decisions

- **Approach A: stream WebKit and Firefox on desktop; keep Chromium native.** (session-settled: user-directed — chosen over streaming every engine, opening system Safari/Firefox, and native-when-the-OS-allows: shared tab, keep current Chromium, Firefox cannot be embedded.) Governs R1, R2, R3.
- **Shared tab.** User and agent always see and drive the same page. (session-settled: user-directed — chosen over a native view plus a separate agent browser: the user asked that both see the same view.) Governs R3, R4.
- **Desktop only.** Web and mobile stay Chromium. A Safari-bug report from the web app stays on Chromium and tells the user to use the desktop app. (session-settled: user-directed — chosen over switching engines on web and mobile.) Governs R5, R6.
- **Switch the current tab.** A Safari or Firefox report reloads that tab on the matching engine. (session-settled: user-directed — chosen over a new tab or a background tab: keep going in the tab already open.) Governs R7, R8.
- **Switch only the current tab.** Other tabs in the thread may stay on Chromium and drift. (session-settled: user-directed — chosen over switching every tab or blocking: do not disturb the other tabs.) Governs R9.
- **Copy cookies, localStorage, and the current tab sessionStorage on every engine switch; last engine wins.** (session-settled: user-directed — chosen over engine-private storage and cookies-only: keep the session when switching.) Governs R10, R11.
- **Do not copy IndexedDB.** (session-settled: user-directed — chosen over always copying or size-based copy: stay with the three named stores.) Governs R12.
- **Rebuild Annotate, locate, and passkeys on the streamed WebKit and Firefox tab.** Passkeys stay off for web and mobile streamed Chromium. (session-settled: user-directed — chosen over Chromium-only tools and over adding streamed passkeys on every client.) Governs R13, R14.
- **Safari and Firefox both ship in the first version.** (session-settled: user-directed — chosen over Safari-only.) Governs R1.
- **Device passkeys on every desktop OS.** (session-settled: user-directed — chosen over macOS-only or dropping passkeys: the user asked for bridges on macOS, Windows, and Linux.) Governs R14.

### Actors

- A1. Desktop user checking a page in the thread browser.
- A2. Agent using the thread preview tools on that same tab.
- A3. Web or mobile user, who stays on Chromium.

### Requirements

**Engines and surfaces**

- R1. The desktop app can show the current tab in Chromium, WebKit, or Firefox.
- R2. Desktop Chromium keeps the current Chromium presentation for that tab. Switching back to Chromium restores the tab's prior Chromium mode: native when it was native, streamed when it was streamed.
- R3. A desktop WebKit or Firefox tab is one streamed page that A1 and A2 share.
- R4. Engine switching is available in the desktop app for local environments and for remote environments opened from that app.
- R5. Web and mobile preview stay Chromium only.
- R6. If A2 is asked about a Safari or Firefox bug from the web app, it keeps testing in Chromium and tells A3 to use the desktop app.

**Switching**

- R7. A1 can switch the current desktop tab to another engine from the browser UI.
- R8. When A1 reports a Safari bug, A2 switches the current desktop tab to WebKit. When A1 reports a Firefox bug, A2 switches it to Firefox.
- R9. An engine switch changes only the current tab.
- R16. An agent engine switch is refused while A1 has control of the tab. A manual switch still works.
- R17. An in-progress recording stops when the engine changes.
- R18. If the first WebKit or Firefox download fails, the tab stays on the engine it already had.

**Storage**

- R10. On engine switch, cookies, localStorage, and the current tab sessionStorage copy from the leaving engine to the entering engine, then the same URL reloads.
- R11. Switching back copies the current engine storage onto the engine being entered.
- R12. IndexedDB is not copied. A site that keeps its login there may require signing in again.
- R19. Partitioned cookies copy when the destination engine can keep their partition. Otherwise the switch warns and does not claim the session is intact.

**Desktop tools on streamed engines**

- R13. Annotate and locate work on a desktop WebKit or Firefox tab.
- R14. Passkeys from the desktop device work on a desktop WebKit or Firefox tab on macOS, Windows, and Linux.
- R15. Chrome labels say WebKit and Firefox. A separate disclaimer says a pass is not a real Safari or Firefox result.
- R20. `preview_status` reports the tab engine, whether switching is available, and the R15 disclaimer.
- R21. The agent switches engines with one preview tool. It does not launch an external browser for a Safari or Firefox repro.

### Key Flows

- F1. Manual engine switch
  - **Trigger:** A1 chooses WebKit or Firefox on the current desktop tab.
  - **Actors:** A1, A2
  - **Steps:** Copy storage per R10. Reload the same URL on the new engine. A1 and A2 continue on that shared tab.
  - **Outcome:** The tab is on the chosen engine. Other tabs stay as they were.
  - **Covers:** R1, R3, R7, R9, R10

- F2. Agent switch after a Safari or Firefox report
  - **Trigger:** A1 reports a Safari or Firefox bug in a desktop thread.
  - **Actors:** A1, A2
  - **Steps:** A2 switches the current tab per R8 unless R16 refuses. If refused, A2 asks A1 to release control or switch manually, and does not claim the tab is already on WebKit or Firefox. After the engine matches, A2 continues testing on that same tab.
  - **Outcome:** A1 sees the agent working in the switched engine.
  - **Covers:** R3, R8, R10, R16

- F3. Web-app Safari report
  - **Trigger:** A3 reports a Safari bug in the web app.
  - **Actors:** A2, A3
  - **Steps:** A2 stays on Chromium and tells A3 to use the desktop app.
  - **Outcome:** Web preview remains Chromium.
  - **Covers:** R5, R6

- F4. Switch back to Chromium
  - **Trigger:** A1 or A2 returns the current tab to Chromium.
  - **Actors:** A1, A2
  - **Steps:** Copy storage per R11. Restore the tab's prior Chromium mode per R2.
  - **Outcome:** The tab is Chromium again, in the same presentation it had before the engine switch.
  - **Covers:** R2, R11

```mermaid
flowchart TB
  report[Safari or Firefox report]
  client{Desktop app?}
  report --> client
  client -->|no| stay[Stay on Chromium and point to desktop]
  client -->|yes| copy[Copy cookies localStorage sessionStorage]
  copy --> reload[Reload same URL on the new engine]
  reload --> shared[User and agent share that tab]
```

### Acceptance Examples

- AE1. Manual switch keeps the URL
  - **Covers:** R7, R10
  - **Given:** A desktop tab is on Chromium at a signed-in page whose session lives in cookies.
  - **When:** A1 switches that tab to WebKit.
  - **Then:** The same URL loads in WebKit, and the copied cookies are present.

- AE2. Agent Safari report switches the current tab
  - **Covers:** R8, R3
  - **Given:** A desktop thread has a Chromium tab open.
  - **When:** A1 says the bug is on Safari.
  - **Then:** That same tab runs WebKit, and A1 sees the agent acting on it.

- AE3. Other tabs stay put
  - **Covers:** R9
  - **Given:** Two desktop tabs are open on Chromium.
  - **When:** A1 switches the current tab to Firefox.
  - **Then:** The other tab remains Chromium.

- AE4. Web app does not switch engines
  - **Covers:** R5, R6
  - **Given:** A3 is in the web app.
  - **When:** A3 reports a Safari bug.
  - **Then:** The tab stays Chromium, and A2 says to use the desktop app.

- AE5. IndexedDB login may drop
  - **Covers:** R12
  - **Given:** The Chromium tab is signed in only through IndexedDB.
  - **When:** A1 switches to WebKit.
  - **Then:** Cookies, localStorage, and sessionStorage copy, and the page may show signed out.

- AE6. Switch back restores native Chromium
  - **Covers:** R2, R11
  - **Given:** A desktop tab is on WebKit.
  - **When:** A1 switches it back to Chromium.
  - **Then:** The tab is Chromium again in its prior presentation, with storage copied from WebKit.

### Success Criteria

- A1 can retest an ordinary engine bug on a WebKit or Firefox desktop tab without leaving T3 Code. The result is not a real Safari or Firefox certification.
- A1 and A2 see the same page after the switch.
- Annotate, locate, and desktop passkeys work on the streamed engine tab.

### Scope Boundaries

- Native Safari or Firefox views inside the desktop window.
- Engine switching on web or mobile.
- Live shared storage across engines, or copying IndexedDB.
- Streamed passkeys for web and mobile Chromium.
- Treating Playwright WebKit as Safari, or Playwright Firefox as desktop Firefox.
- Playwright virtual authenticators as a stand-in for device passkeys.

### Dependencies / Assumptions

- Playwright 1.64.1 can launch patched WebKit and Firefox on the desktop host after an on-demand download.
- A WebKit pass is evidence for many engine bugs, not a Safari certification.
- Desktop remote tabs opened in the desktop app count as desktop for R4.
- Linux WebKit and Firefox need extra system libraries beyond today's Chromium preview deps.

### Sources / Research

- `docs/user/browser.md` — desktop native tabs vs streamed Chromium; streamed passkey limit.
- `docs/user/browser-import.md` — one-time cookie import, not live sync.
- `apps/server/src/preview/ServerBrowserContexts.ts` — server preview launches Chromium only.
- `apps/web/src/components/preview/PreviewView.tsx` — Annotate and locate are hidden on streamed tabs.
- `packages/contracts/src/previewAutomation.ts` — preview open has a profile, not an engine.
- Playwright 1.64.1 — CDP is Chromium-only; `page.screencast` and cookie APIs work on all engines; `credentials.install()` blocks real authenticators.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **Engine is tab state, separate from runtime and profile.** Chromium keeps today's presentation for that tab. WebKit and Firefox force a streamed Playwright page on the same `tabId`. Switching back to Chromium restores the tab's prior Chromium mode. A tab that was native must clear any streamed flag set only for the engine switch. A tab that was already streamed Chromium stays streamed. Governs R1, R2, R3.
- KTD2. **Drive WebKit and Firefox through a Playwright transport, not CDP.** `ServerTab` setup, viewer attach, input, and recording are CDP-shaped today. WebKit and Firefox must not call `newCDPSession`, `Page.startScreencast`, or `Input.dispatch*`. Use `page.screencast`, `page.mouse`, and `page.keyboard`. Firefox live frames are a ~25 fps screenshot poll. Governs R3.
- KTD3. **Two-phase storage reconcile.** Export the leaving snapshot first. Reconcile only the named stores on the entering engine: upsert and delete stale keys in that scope. Do not call `setStorageState` or wipe the whole profile. Commit the new engine only after reconcile and reload succeed. A failure before commit leaves the leaving engine and its storage unchanged. Last-engine-wins includes deletions. Partitioned cookies never downgrade to unpartitioned clones. Governs R10, R11, R12, R19.
- KTD4. **Install WebKit and Firefox on first use into a T3-owned browsers path pinned to `playwright-core`.** Follow the Chromium on-demand download pattern. Do not bundle both engines in the desktop artifact. Governs R18.
- KTD5. **Bridge device passkeys; never install Playwright virtual credentials on these tabs.** Intercept `navigator.credentials` on the streamed page and complete the ceremony with the desktop OS: existing Mac backend, Windows `webauthn.dll`, Linux platform or FIDO2 path. Trusted code supplies origin from the committed top-level URL and produces `clientDataJSON`. The page cannot choose the relying-party origin. One in-flight ceremony per tab. Match the native `Passkeys.ts` rpId and origin gates. When the page runs on a remote host, the ceremony still completes on the viewing desktop through a host-to-desktop relay. Governs R14. (session-settled: user-directed — chosen over macOS-only or dropping passkeys: every desktop OS.)
- KTD6. **Add `preview_set_engine` and status fields.** Do not overload `preview_open`. Web and mobile hosts omit the operation. The server refuses the tool unless the desktop app owns the tab. Agent switch fails while the human has control. Cookie, localStorage, and sessionStorage values never appear in tool results, RPC errors, or logs. Governs R8, R16, R20, R21.
- KTD8. **Remote desktop tabs follow today's preview routing.** If the desktop loads the environment locally or through the preview tunnel, WebKit and Firefox run on the desktop machine. If the tab streams from the host, those engines run on that host. Governs R4.
- KTD7. **Port Annotate and locate onto the streamed page.** Inject the picker into the Playwright page and return the same payloads the desktop bridge returns today. Governs R13.

### High-Level Technical Design

```mermaid
flowchart TB
  ui[Desktop browser chrome]
  agent[preview_set_engine]
  switch[Engine switch]
  ui --> switch
  agent --> switch
  switch --> copy[Copy cookies localStorage sessionStorage]
  copy --> engine{Target engine}
  engine -->|Chromium| native[Native Chromium view]
  engine -->|WebKit or Firefox| stream[Playwright streamed page]
  native --> shared[Same tabId for user and agent]
  stream --> shared
```

```mermaid
sequenceDiagram
  participant User
  participant Tab
  participant Leaving
  participant Entering
  User->>Tab: Switch engine
  Tab->>Leaving: Flush and export storage
  Tab->>Entering: Write cookies and storage
  Tab->>Entering: Reload same URL
  Tab->>User: Shared view of entering engine
```

### Assumptions

- Switching back to Chromium restores the native desktop view. Confirmed in the plan-time synthesis.
- An agent switch is refused while the user has control. Confirmed in the plan-time synthesis.
- Recording stops on switch. Confirmed in the plan-time synthesis.
- A failed first download leaves the prior engine. Confirmed in the plan-time synthesis.

### Sequencing

1. Contracts and engine field.
2. WebKit and Firefox install plus Playwright streamed backend.
3. Storage copy and switch orchestration, including Chromium restore.
4. Annotate, locate, and passkey bridges.
5. Desktop UI, agent tools, docs, and evals.

### System-Wide Impact

- Preview contracts, client-runtime preview state, desktop Manager, server browser, MCP preview tools, and agent instructions all gain an engine dimension.
- Passkey bridging is security-sensitive: origin and `clientDataJSON` come from the host, not the page.
- Web and mobile keep Chromium. They still receive contract fields and must ignore engine switching.

### Risks & Dependencies

- Firefox stream quality is capped near 25 fps. If frames plus input are unusable on a shipping desktop OS, that engine cannot ship as a shared tab. Mitigation: prove screencast and input in U2 before UI work.
- Cross-engine login copy is best-effort. WebKit may refuse cookies Chromium accepted. Mitigation: KTD3 commit/rollback and R19 warnings.
- A mid-switch failure can wipe a login if the entering jar is cleared first. Mitigation: export first, commit last, roll back the entering engine.
- Linux hosts need GTK and GStreamer packages before WebKit or Firefox will launch. Mitigation: detect missing libraries and keep the prior engine.
- Windows and Linux passkey backends are new. macOS already has a desktop backend. Mitigation: KTD5 origin gates and per-OS ceremony tests.
- `playwright-core` bumps require reinstalling WebKit and Firefox revisions. Mitigation: pin revisions to the installed Playwright version.
- `headless` is sticky today. Mitigation: KTD1 reverse path on Chromium restore.

### Documentation / Operational Notes

- Update `docs/user/browser.md` for engine switching, labels, install, and passkeys.
- Update `docs/extended-features.md` so a main merge keeps this feature.
- Translate new desktop and web chrome strings. Run `vp run i18n:generate` and `vp run i18n:check`.
- After tool-description changes, add mcp-tool-use eval cases for desktop Safari switch and web refusal. See `evals/README.md`.

### Sources / Research

- `apps/web/src/browser/previewRuntime.ts` — native vs streamed tab selection.
- `apps/server/src/preview/ServerBrowser.ts` — CDP attach for desktop Chromium; `markHeadless` for streamed tabs.
- `apps/desktop/src/preview/Passkeys.ts` — macOS backend only; Windows Chromium delegates to Hello.
- `apps/server/src/preview/PreviewBrowser.ts` — pinned on-demand Chromium download.
- `apps/server/src/preview/passkeys.raw.js` — streamed Chromium timeout shim.

---

## Implementation Units

### U1. Engine contracts and preview state

- **Goal:** Tabs carry an engine, and clients can request a switch.
- **Requirements:** R1, R4, R5, R7, R20
- **Dependencies:** none
- **Files:** `packages/contracts/src/preview.ts`, `packages/contracts/src/previewAutomation.ts`, `packages/contracts/src/rpc.ts`, `packages/contracts/src/clientRpcPermissions.ts`, `packages/client-runtime/src/state/preview.ts`, `apps/web/src/previewStateStore.ts`, `apps/server/src/preview/Manager.ts`
- **Approach:**
  1. Add engine to the tab snapshot, open/adjust or a dedicated switch RPC, and automation status.
  2. Keep profile and runtime as they are. Engine is a third field.
  3. Guard the new client mutation like other preview commands.
- **Patterns to follow:** `PreviewSessionSnapshot`, `PreviewAdjustInput`, `CLIENT_GUARDED_RPC_SCOPES`
- **Test scenarios:**
  - A snapshot without engine still decodes as Chromium.
  - A switch request with an unknown engine is rejected.
  - Web and mobile clients can read engine and do not expose a switch control.
- **Verification:** Contract tests decode old and new snapshots. Client-runtime preview state stores engine per tab.

### U2. WebKit and Firefox install and streamed backend

- **Goal:** The desktop host can launch and stream a Playwright WebKit or Firefox page for a tab.
- **Requirements:** R3, R18, KTD2, KTD4
- **Dependencies:** U1
- **Files:** `apps/server/src/preview/ServerBrowserContexts.ts`, `apps/server/src/preview/ServerBrowser.ts`, `apps/server/src/preview/ServerBrowserPage.ts`, `apps/server/src/preview/PreviewBrowser.ts`, `apps/web/src/browser/ServerBrowserSurface.tsx`, `apps/web/src/browser/previewRuntime.ts`, `apps/web/src/browser/ElectronBrowserHost.tsx`, `apps/server/src/preview/ServerBrowserContexts.test.ts`, `apps/server/src/preview/ServerBrowser.test.ts`
- **Approach:**
  1. Download only the requested engine into a T3-owned path pinned to `playwright-core`, with size and SHA-256 checks like Chromium.
  2. Launch that engine with Playwright, not CDP.
  3. Stream JPEG frames through the existing viewer fan-out. Map pointer and keyboard to Playwright input.
  4. On install failure, keep the prior engine per R18.
- **Execution note:** Prove WebKit and Firefox screencast plus input on the desktop host before building the rest of the switch UI.
- **Patterns to follow:** `PreviewBrowser.ts` download, hash, and progress; `ServerBrowserSurface` stream client
- **Test scenarios:**
  - Missing WebKit binary starts a download; failure leaves Chromium.
  - A WebKit page emits frames and accepts a click through Playwright input.
  - `newCDPSession` is not called for a WebKit or Firefox tab.
  - A wrong-hash download is rejected and the tab stays on the prior engine.
  - A local Chromium tab stays native; a WebKit snapshot uses the streamed surface.
- **Verification:** A desktop WebKit or Firefox tab is visible as a stream and accepts user and agent input.

### U3. Storage copy and engine switch

- **Goal:** Switching the current tab copies the named stores and restores the tab's prior Chromium mode on the way back.
- **Requirements:** R2, R9, R10, R11, R12, R16, R17, R19, F1, F4, AE1, AE3, AE5, AE6
- **Dependencies:** U1, U2
- **Files:** `apps/server/src/preview/ServerBrowser.ts`, `apps/desktop/src/preview/Manager.ts`, `apps/desktop/src/preview/BrowserImport/ChromiumCookies.ts`, `apps/web/src/components/preview/PreviewView.tsx`
- **Approach:**
  1. Pause input and stop recording. Export the leaving snapshot before mutating the entering engine.
  2. Reconcile the named stores on the entering engine per KTD3. Reload the same URL. Keep the same `tabId`.
  3. Commit the new engine only after reload succeeds. On failure, stay on the leaving engine.
  4. Switching to Chromium restores the tab's prior Chromium mode per KTD1. Tear down the leaving page only after commit.
  5. Export and reconcile errors never emit raw cookie or storage values.
  6. Leave other tabs unchanged.
- **Patterns to follow:** Browser import cookie mapping; `flushLocalStorage`
- **Test scenarios:**
  - Covers AE1. Chromium cookie session is present after a WebKit switch.
  - Covers AE3. The other tab stays Chromium.
  - Covers AE5. IndexedDB is not copied.
  - Covers AE6. Switch back restores the tab's prior Chromium mode.
  - A partitioned cookie the destination cannot represent produces a warning.
  - Agent switch during human control is refused.
  - A failed write during switch leaves the Chromium tab signed in.
  - A cookie deleted on WebKit is gone after switching back to Chromium.
- **Verification:** Manual switch and switch-back keep the URL and the shared tab. Other tabs do not change engine.

### U4. Annotate, locate, and passkeys on streamed engines

- **Goal:** Desktop WebKit and Firefox tabs keep Annotate, locate, and device passkeys.
- **Requirements:** R13, R14, KTD5, KTD7
- **Dependencies:** U2, U3
- **Files:** `apps/web/src/components/preview/PreviewView.tsx`, `apps/desktop/src/preview/Passkeys.ts`, `apps/desktop/src/preview/PasskeyBackend.ts`, `apps/desktop/src/preview/PasskeyBackendMac.ts`, `apps/desktop/src/preview/PageWorld.ts`, `apps/server/src/preview/ServerBrowser.ts`
- **Approach:**
  1. Enable Annotate and locate on streamed WebKit and Firefox tabs by injecting the picker into the Playwright page.
  2. Intercept WebAuthn on those pages and run the OS ceremony. Add Windows and Linux backends.
  3. Trusted code supplies origin and `clientDataJSON` per KTD5. Reject a mismatched rpId or a second concurrent ceremony.
  4. Do not install Playwright virtual credentials. Do not use the streamed Chromium timeout shim on these desktop engine tabs.
- **Patterns to follow:** `PasskeyBridge`, `PasskeyBackend`, origin checks in `Passkeys.ts`
- **Test scenarios:**
  - Annotate on a WebKit tab returns an element payload.
  - Locate on a Firefox tab can resolve a workspace source when the page has source maps.
  - A macOS WebKit passkey assertion uses the device authenticator.
  - Windows and Linux ceremonies succeed or fail with the same NotAllowed path as cancel.
  - Web and mobile streamed Chromium still cannot use device passkeys.
- **Verification:** A desktop WebKit or Firefox tab can annotate, locate, and complete a device passkey ceremony on each shipping desktop OS.

### U5. Desktop UI, agent tools, docs, and evals

- **Goal:** The user and the agent can switch engines, and web agents refuse.
- **Requirements:** R6, R7, R8, R15, R20, R21, F2, F3, AE2, AE4
- **Dependencies:** U1, U2, U3
- **Files:** `apps/web/src/components/preview/PreviewChromeRow.tsx`, `apps/web/src/components/preview/PreviewView.tsx`, `apps/server/src/mcp/toolkits/preview/tools.ts`, `apps/server/src/mcp/toolkits/preview/handlers.ts`, `packages/provider-core/src/server/orchestrationInstructions.ts`, `docs/user/browser.md`, `docs/extended-features.md`, `evals/mcp-tool-use/`
- **Approach:**
  1. Put the engine control in the desktop browser chrome. Label engines per R15. Disable the control and show loading while a switch is in flight. On rollback, tell the user the tab stayed on the prior engine.
  2. When R17 stops a recording, or R19 cannot keep a partitioned cookie, show a non-blocking warning.
  3. Add `preview_set_engine`. Report engine and availability on `preview_status`.
  4. Teach agents to switch on desktop Safari/Firefox reports and to refuse on web.
  5. Update user docs and the fork extended-features note. Add eval cases.
- **Patterns to follow:** Existing preview chrome buttons; `preview_resize` tool wiring; browser-routing evals
- **Test scenarios:**
  - Covers AE2. Desktop Safari report switches the current tab.
  - Covers AE4. Web Safari report stays Chromium and points to the desktop app.
  - `preview_status` names WebKit and includes the disclaimer.
  - Unsupported host returns a clear error and does not launch Playwright from a shell.
- **Verification:** Desktop chrome can switch engines. Agent tools switch on desktop and refuse on web. Docs and evals match the new tool text.

---

## Verification Contract

- `vp test run` on the touched contract, server preview, desktop passkey, and web preview tests.
- `vp run check` on the touched paths.
- `vp run i18n:check` after chrome string changes.
- Desktop smoke: switch Chromium → WebKit → Firefox → Chromium on a local page; confirm shared agent view, storage copy, and Annotate.
- Passkey matrix: one WebKit and one Firefox device ceremony on macOS, Windows, and Linux.
- After MCP text changes, run the mcp-tool-use cases named in `evals/mcp-tool-use/README.md` for browser routing plus the new engine cases.

## Definition of Done

- Every R-ID in the Product Contract is implemented or explicitly out of scope.
- Desktop Chromium keeps each tab's prior Chromium presentation. WebKit and Firefox are shared streamed tabs.
- If Firefox cannot sustain shared-tab frames and input on a shipping desktop OS, v1 does not ship until that gate passes. Firefox is not silently dropped.
- Web and mobile stay Chromium. Agent web Safari reports refuse the switch.
- Passkeys on desktop WebKit and Firefox use the device authenticator on macOS, Windows, and Linux.
- Docs, translations, and evals match the shipped behavior.
- Abandoned experiment code from engine or passkey spikes is removed.
