// Bundles src/index.tsx into plugin/group-manager.js. React, Bootstrap, Apollo and the icons are not bundled:
// src/shim/ hands out the copies Stash lends to plugins (window.PluginApi).
import { build } from "esbuild";
import { packagePlugin } from "./tools/package.mjs";
const shim = (f) => new URL(`./src/shim/${f}.ts`, import.meta.url).pathname;
await build({
  entryPoints: ["src/index.tsx"],
  outfile: "plugin/group-manager.js",
  bundle: true,
  format: "iife",
  target: "es2020",
  jsx: "transform",
  jsxFactory: "React.createElement",
  jsxFragment: "React.Fragment",
  legalComments: "none",
  alias: {
    "react": shim("react"),
    "react-dom": shim("react-dom"),
    "react-bootstrap": shim("bootstrap"),
    "@apollo/client": shim("apollo"),
    "@fortawesome/react-fontawesome": shim("fontawesome"),
  },
  logLevel: "warning",
});
console.log("built plugin/group-manager.js");
packagePlugin();
