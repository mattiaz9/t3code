/** Vite can inject `process` with only `env`. VS Code language extensions read `process.versions.node`. */
export function ensureProcessVersions(): void {
  const proc = (globalThis as { process?: { versions?: Record<string, string | undefined> } })
    .process;
  if (proc && proc.versions == null) {
    proc.versions = {};
  }
}
