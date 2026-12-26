# CI execution time

One measurable opportunity in .github/workflows/ci.yml. Typecheck, test and lint each install the same tree on ubuntu-latest. One job could install once and run all three checks with separate exit reporting. Preserve required status checks if branch protection needs them. Sharing CPU could increase elapsed time.

Three separate temporary directories each contained package.json, bun.lock and bunfig.toml, no node_modules, warm Bun cache. Python perf_counter_ns around Bun 1.5.0 install --frozen-lockfile (CI uses plain bun install) measured 1.417978380, 1.408925365 and 1.396817222 seconds, all successful. Eliminating the second and third installs saves 2.805742587 aggregate runner seconds in this VM model. No queue time, checkout, setup or critical-path savings credited. Hosted runner timings may differ.

No explicit dependency cache, concurrency group or timeout-minutes. Consider cancelling superseded PR runs and setting job limits from observed CI durations. No measured credit for those controls or cache downloads. No --max-jobs 1 or repeated application build. No workflow or action reference changes required for this audit.
