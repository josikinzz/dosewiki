import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const NAME = "DeploymentIdStylesheetDependency";
const STYLESHEET = /\.css(?:\?|$)/;
const LOADER = fileURLToPath(import.meta.url);

// Rewritten only when the ID changes, so an unchanged ID keeps its mtime and
// cached stylesheets stay valid.
export function writeDeploymentIdFile(distDir, deploymentId) {
  const file = path.resolve(distDir, "cache", "deployment-id");
  let current;
  try {
    current = readFileSync(file, "utf8");
  } catch {
    current = undefined;
  }
  if (current !== deploymentId) {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, deploymentId);
  }
  return file;
}

// The loader passes the stylesheet through unchanged and records the file
// holding the deployment ID as one of its dependencies.
export default function deploymentIdDependency(source, map, meta) {
  this.addDependency(this.getOptions().idFile);
  this.callback(null, source, map, meta);
}

// Next writes the deployment ID into stylesheets (next/font `src: url(...?dpl=)`
// and css-loader asset URLs) through loader options, which webpack's
// persistent cache does not compare. Depending on the ID file rebuilds
// stylesheets, and only stylesheets, when the ID changes. The plugin adds the
// loader to each stylesheet module itself: Next turns its built-in CSS support
// off when it finds a user module rule that matches .css files.
export class DeploymentIdStylesheetDependency {
  constructor(idFile) {
    this.idFile = idFile;
  }

  apply(compiler) {
    compiler.hooks.compilation.tap(NAME, (compilation) => {
      compiler.webpack.NormalModule.getCompilationHooks(compilation).beforeLoaders.tap(NAME, (loaders, module) => {
        if (!STYLESHEET.test(module.resource ?? "")) return;
        // String options travel inside the request mini-css-extract rebuilds;
        // an object would need an ident registered in the rule set.
        loaders.push({ loader: LOADER, options: JSON.stringify({ idFile: this.idFile }), ident: undefined, type: "module" });
      });
    });
  }
}
