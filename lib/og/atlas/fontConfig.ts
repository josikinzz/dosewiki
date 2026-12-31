import { join } from "node:path";

// Load this before sharp. Pango needs a font set and writable cache on
// serverless hosts even for the first request after a deployment.
process.env.FONTCONFIG_FILE ??= join(process.cwd(), "lib/og/atlas/fonts.conf");
