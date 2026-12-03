// Packaging and publishing mechanics come from reusable-dev-scripts (rds).
// Compiling (vscode:prepublish), linting and testing stay in this project's own scripts.
// Publishing reads VSCE_PAT (Visual Studio Marketplace) and OVSX_PAT (Open VSX) from the environment.
import { defineConfig } from "reusable-dev-scripts";

export default defineConfig({
  version: 1,
  vscode: { output: ".vsix/{name}-{version}.vsix" },
});
