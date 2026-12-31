import type { IWorkingCopyBackupMeta } from "@codingame/monaco-vscode-api/vscode/vs/workbench/services/workingCopy/common/workingCopy";

export interface UnsavedFile {
  readonly typeId: string;
  readonly resource: string;
  readonly contents: Uint8Array<ArrayBuffer>;
  /** The version on disk the edits started from, so a later save still detects a conflict. */
  readonly meta: IWorkingCopyBackupMeta | undefined;
}

export interface ThreadEditors {
  readonly cwd: string;
  /** VS Code's serialized editor working set: groups, tabs, and the active file. */
  readonly layout: unknown;
  readonly unsaved: ReadonlyArray<UnsavedFile>;
}

const DATABASE_NAME = "t3code:code-view-editors";
const STORE_NAME = "threads";

let database: Promise<IDBDatabase> | undefined;

function openDatabase(): Promise<IDBDatabase> {
  return (database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, 1);
    request.addEventListener("upgradeneeded", () => {
      request.result.createObjectStore(STORE_NAME);
    });
    request.addEventListener("success", () => resolve(request.result));
    request.addEventListener("error", () => reject(request.error));
  }));
}

async function run<T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const transaction = (await openDatabase()).transaction(STORE_NAME, mode);
  return new Promise((resolve, reject) => {
    const request = operation(transaction.objectStore(STORE_NAME));
    transaction.addEventListener("complete", () => resolve(request.result));
    transaction.addEventListener("abort", () => reject(transaction.error));
  });
}

// Without IndexedDB (or with a full disk) a thread's files still last until the page reloads.
const memory = new Map<string, ThreadEditors>();

export async function readThreadEditors(threadKey: string): Promise<ThreadEditors | undefined> {
  return (
    memory.get(threadKey) ??
    (await run<ThreadEditors | undefined>("readonly", (store) => store.get(threadKey)).catch(
      () => undefined,
    ))
  );
}

export async function writeThreadEditors(threadKey: string, editors: ThreadEditors): Promise<void> {
  memory.set(threadKey, editors);
  await run("readwrite", (store) => store.put(editors, threadKey)).catch(() => undefined);
}

export async function deleteThreadEditors(threadKey: string): Promise<void> {
  memory.delete(threadKey);
  await run("readwrite", (store) => store.delete(threadKey)).catch(() => undefined);
}

export async function listThreadEditorKeys(): Promise<ReadonlyArray<string>> {
  const keys = await run("readonly", (store) => store.getAllKeys()).catch(() => []);
  return keys.map(String);
}
