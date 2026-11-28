import fs from "node:fs";
import { FIXTURES } from "../lib/fixtures";

fs.mkdirSync("fixtures", { recursive: true });
for (const [name, build] of Object.entries(FIXTURES)) {
  fs.writeFileSync(`fixtures/${name}`, build());
  console.log("wrote fixtures/" + name);
}
