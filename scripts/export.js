/* Production export with Metro's tree shaking turned on.
 *
 * Expo 58 ships tree shaking behind two environment flags, and reads them
 * only in a production bundle (metroOptions.js gates `optimize` on
 * mode === "production"), so this cannot affect `expo start`:
 *
 *   EXPO_UNSTABLE_METRO_OPTIMIZE_GRAPH  bundles eagerly, uncached, after the
 *                                       whole graph is built — the pass that
 *                                       tree shaking needs to see the graph.
 *   EXPO_UNSTABLE_TREE_SHAKING          drops unused exports (`usedExports`).
 *
 * The CLI refuses TREE_SHAKING without OPTIMIZE_GRAPH, which is why both are
 * set here rather than in .env — a .env would also slow the dev server down,
 * since eager bundling is "less optimized for development bundling".
 *
 * Both are marked unstable by Expo. Run this, install the build, and walk the
 * app before shipping it; if a screen breaks, drop the flags and the export
 * is back to the default bundler.
 *
 *   node scripts/export.js --platform android
 *   npm run export:shaken -- --platform ios
 */
const { spawn } = require("node:child_process");

const args = process.argv.slice(2);
const child = spawn(
  "npx",
  ["expo", "export", ...(args.length ? args : ["--platform", "android"])],
  {
    /* shell: true — on Windows, npx is npx.cmd, and spawning a .cmd without a
     * shell fails with EINVAL on Node 20+. The arguments here are ours, not
     * anyone's input, so the shell has nothing to re-interpret. */
    shell: true,
    stdio: "inherit",
    env: {
      ...process.env,
      EXPO_UNSTABLE_METRO_OPTIMIZE_GRAPH: "1",
      EXPO_UNSTABLE_TREE_SHAKING: "1",
    },
  },
);

child.on("exit", (code) => process.exit(code ?? 1));
