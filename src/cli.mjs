import fs from "node:fs/promises";
import { stage } from "./stageInventory.mjs";
const [inputPath, priorPath] = process.argv.slice(2);
if (!inputPath) {
  process.stderr.write("usage: node src/cli.mjs INPUT.json [PRIOR.json]\n");
  process.exit(2);
}
const inputs = JSON.parse(await fs.readFile(inputPath, "utf8"));
const prior = priorPath ? JSON.parse(await fs.readFile(priorPath, "utf8")) : [];
process.stdout.write(JSON.stringify(stage(inputs, prior), null, 2) + "\n");
