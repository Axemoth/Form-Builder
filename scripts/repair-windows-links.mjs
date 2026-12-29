import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

// NTFS compares paths without case, but webpack identifies modules by their path spelling.
// Repair only junctions within this checkout whose target differs solely in root casing.
if (process.platform !== "win32") {
  console.log("Windows junction repair is not needed on this platform.");
  process.exit(0);
}
const root = await fs.realpath(fileURLToPath(new URL("../", import.meta.url)));
const prefix = root + path.sep;
const repairs = [];
async function inspect(directory) {
  let entries;
  try {
    entries = await fs.readdir(directory, { withFileTypes: true });
  } catch (error) {
    if (error.code === "ENOENT") return;
    throw error;
  }
  for (const entry of entries) {
    const link = path.join(directory, entry.name);
    if (entry.isSymbolicLink()) {
      const target = await fs.readlink(link);
      if (target.toLowerCase().startsWith(prefix.toLowerCase()) && !target.startsWith(prefix)) {
        const corrected = prefix + target.slice(prefix.length);
        if (corrected.toLowerCase() !== target.toLowerCase())
          throw new Error("Repair would change a target.");
        repairs.push({ link, target, corrected });
      }
    } else if (entry.isDirectory()) await inspect(link);
  }
}
await inspect(path.join(root, "node_modules"));
for (const group of ["apps", "packages"]) {
  for (const entry of await fs.readdir(path.join(root, group), { withFileTypes: true })) {
    if (entry.isDirectory()) await inspect(path.join(root, group, entry.name, "node_modules"));
  }
}
console.log(`Found ${repairs.length} package junctions with inconsistent workspace casing.`);
if (!process.argv.includes("--write")) {
  console.log(
    "Run with --write to repair those junctions. Targets and package contents are preserved.",
  );
  process.exit(0);
}
for (const { link, target, corrected } of repairs) {
  const relative = path.relative(root, link);
  if (
    relative.startsWith("..") ||
    path.isAbsolute(relative) ||
    !relative.split(path.sep).includes("node_modules")
  )
    throw new Error("Link is outside workspace dependencies.");
  if (!(await fs.lstat(link)).isSymbolicLink() || (await fs.readlink(link)) !== target)
    throw new Error("Link changed during repair.");
  await fs.unlink(link); // Unlink the junction, never the target directory.
  try {
    await fs.symlink(corrected, link, "junction");
  } catch (error) {
    await fs.symlink(target, link, "junction");
    throw error;
  }
}
console.log(`Repaired ${repairs.length} package junctions.`);
