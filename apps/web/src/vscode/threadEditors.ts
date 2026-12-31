import {
  getService,
  IEditorGroupsService,
  IEditorService,
  IWorkingCopyBackupService,
  IWorkingCopyService,
} from "@codingame/monaco-vscode-api";
import {
  bufferToReadable,
  readableToBuffer,
  streamToBuffer,
  VSBuffer,
} from "@codingame/monaco-vscode-api/vscode/vs/base/common/buffer";
import { CancellationToken } from "@codingame/monaco-vscode-api/vscode/vs/base/common/cancellation";
import { isReadableStream } from "@codingame/monaco-vscode-api/vscode/vs/base/common/stream";
import { URI } from "@codingame/monaco-vscode-api/vscode/vs/base/common/uri";
import { parseScopedThreadKey } from "@t3tools/client-runtime/environment";

import { threadClosedAtom } from "~/browser/desktopTabLifetime";
import { appAtomRegistry } from "~/rpc/atomRegistry";

import {
  deleteThreadEditors,
  listThreadEditorKeys,
  readThreadEditors,
  type UnsavedFile,
  writeThreadEditors,
} from "./threadEditorsStore";

/** The workbench is one instance shared by every thread, so its tabs are swapped on each switch. */
interface WorkbenchThread {
  readonly key: string;
  readonly cwd: string;
}

interface SerializedWorkingSet {
  readonly id: string;
}

let shown: WorkbenchThread | null = null;
let order: Promise<unknown> = Promise.resolve();
let saveTimer = 0;
const watchedThreads = new Set<string>();

/** Runs after earlier calls, so fast thread switches cannot interleave. */
export function runInWorkbenchOrder<T>(operation: () => Promise<T>): Promise<T> {
  const result = order.then(operation);
  order = result.catch(() => undefined);
  return result;
}

export function isShowingThread(thread: WorkbenchThread): boolean {
  return shown?.key === thread.key && shown.cwd === thread.cwd;
}

async function editorGroups() {
  const groups = await getService(IEditorGroupsService);
  // The public API names working sets but never hands out their contents.
  return groups as typeof groups & { readonly editorWorkingSets: SerializedWorkingSet[] };
}

async function captureLayout(): Promise<unknown> {
  const groups = await editorGroups();
  const saved = groups.saveWorkingSet("t3-thread");
  const layout = groups.editorWorkingSets.find((set) => set.id === saved.id);
  groups.deleteWorkingSet(saved);
  return structuredClone(layout);
}

async function applyLayout(layout: unknown): Promise<void> {
  const groups = await editorGroups();
  const set = layout as SerializedWorkingSet & { readonly name: string };
  groups.editorWorkingSets.push(set);
  try {
    await groups.applyWorkingSet(set, { preserveFocus: true });
  } finally {
    groups.deleteWorkingSet(set);
  }
}

async function captureUnsaved(): Promise<UnsavedFile[]> {
  const workingCopies = await getService(IWorkingCopyService);
  return Promise.all(
    workingCopies.dirtyWorkingCopies.map(async (copy) => {
      const { content, meta } = await copy.backup(CancellationToken.None);
      const buffer =
        content === undefined
          ? VSBuffer.alloc(0)
          : isReadableStream<VSBuffer>(content)
            ? await streamToBuffer(content)
            : readableToBuffer(content);
      return {
        typeId: copy.typeId,
        resource: copy.resource.toString(),
        contents: new Uint8Array(buffer.buffer),
        meta,
      };
    }),
  );
}

async function restoreUnsaved(files: ReadonlyArray<UnsavedFile>): Promise<void> {
  const groups = await editorGroups();
  const editorService = await getService(IEditorService);
  for (const file of files) {
    const resource = URI.parse(file.resource);
    const isOpen = () =>
      groups.groups
        .flatMap((group) => group.editors)
        .find((editor) => editor.resource?.toString() === file.resource);
    if (!isOpen()) {
      await editorService.openEditor({ resource, options: { inactive: true, pinned: true } });
    }
    // A background tab loads its backup only when resolved, and is not unsaved until then.
    await isOpen()?.resolve();
  }
}

function threadClosed(threadKey: string): boolean {
  const ref = parseScopedThreadKey(threadKey);
  return ref !== null && appAtomRegistry.get(threadClosedAtom(ref));
}

/** Clears a thread's files when it is settled, archived or deleted, here or on another device. */
function watchThread(threadKey: string): void {
  const ref = parseScopedThreadKey(threadKey);
  if (ref === null || watchedThreads.has(threadKey)) return;
  watchedThreads.add(threadKey);
  appAtomRegistry.subscribe(
    threadClosedAtom(ref),
    (closed) => {
      if (closed) void runInWorkbenchOrder(() => clearThread(threadKey));
    },
    { immediate: true },
  );
}

async function clearThread(threadKey: string): Promise<void> {
  if (shown?.key === threadKey) {
    await saveShownThread();
    const workingCopies = await getService(IWorkingCopyService);
    if (workingCopies.hasDirty) return;
    await (await editorGroups()).applyWorkingSet("empty", { preserveFocus: true });
    return;
  }
  // Unsaved edits exist nowhere else, so they outlive settling.
  if ((await readThreadEditors(threadKey))?.unsaved.length) return;
  await deleteThreadEditors(threadKey);
}

async function saveShownThread(): Promise<void> {
  if (shown === null) return;
  const { key, cwd } = shown;
  const [layout, unsaved] = await Promise.all([captureLayout(), captureUnsaved()]);
  if (unsaved.length === 0 && threadClosed(key)) {
    await deleteThreadEditors(key);
    return;
  }
  await writeThreadEditors(key, { cwd, layout, unsaved });
  watchThread(key);
}

export async function watchThreadEditors(): Promise<void> {
  const editorService = await getService(IEditorService);
  const workingCopies = await getService(IWorkingCopyService);
  const scheduleSave = () => {
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => void runInWorkbenchOrder(saveShownThread), 300);
  };
  editorService.onDidEditorsChange(scheduleSave);
  editorService.onDidActiveEditorChange(scheduleSave);
  workingCopies.onDidChangeDirty(scheduleSave);
  workingCopies.onDidChangeContent(scheduleSave);
  for (const key of await listThreadEditorKeys()) watchThread(key);
}

/** Saves the shown thread's files and leaves the workbench with nothing open. */
export async function hideThreadEditors(): Promise<void> {
  await saveShownThread();
  shown = null;
  const workingCopies = await getService(IWorkingCopyService);
  // VS Code would carry unsaved files into the next thread. Their edits are in the saved copy.
  for (const copy of workingCopies.dirtyWorkingCopies) await copy.revert({ soft: true });
  await (await editorGroups()).applyWorkingSet("empty", { preserveFocus: true });
}

export async function showThreadEditors(thread: WorkbenchThread): Promise<void> {
  const editors = await readThreadEditors(thread.key);
  const usable =
    editors !== undefined &&
    (editors.unsaved.length > 0 || (editors.cwd === thread.cwd && !threadClosed(thread.key)));
  if (usable) {
    const backups = await getService(IWorkingCopyBackupService);
    for (const file of editors.unsaved) {
      await backups.backup(
        { typeId: file.typeId, resource: URI.parse(file.resource) },
        bufferToReadable(VSBuffer.wrap(file.contents)),
        undefined,
        file.meta,
      );
    }
    await applyLayout(editors.layout);
    await restoreUnsaved(editors.unsaved);
  }
  shown = thread;
}
