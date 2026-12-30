// npm run build-form: makes setup/import.js from scripts/import/. Needed only after a change there; a test reminds you.

import { writeFileSync } from "node:fs";
import { bundle, BUNDLE } from "./import/bundle.ts";

writeFileSync(BUNDLE, await bundle());
