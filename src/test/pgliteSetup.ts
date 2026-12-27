import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { TestProject } from "vitest/node";

export default async function setup(project: TestProject) {
  if (project.config.watch) return;
  let consumers = 0;
  for (const file of project.vitest.state.getPaths()) {
    if ((await readFile(file, "utf8")).includes("migratedPGlite")) consumers++;
    if (consumers === 2) break;
  }
  if (consumers < 2) return;

  const { createMigratedDatabase } = await import("./pglite");
  const database = await createMigratedDatabase();
  try {
    const template = join(project.tmpDir, "migrated.tar");
    await mkdir(project.tmpDir, { recursive: true });
    const snapshot = await database.dumpDataDir("none");
    await writeFile(template, new Uint8Array(await snapshot.arrayBuffer()));
    project.provide("pgliteTemplate", template);
  } finally {
    await database.close();
  }
}
