// `npm run build:mock`: a production build with no real API (CI, e2e, local checks). Public pages are
// prerendered from the API at build time, so this starts the synthetic mock API on a spare port,
// builds against it, then stops it. Real deploys use `npm run build` with API_URL set.
import { spawn } from "node:child_process";

const port = process.env.BUILD_MOCK_API_PORT ?? "8199";
const win = process.platform === "win32";

const mock = spawn(process.execPath, ["e2e/mock-api.mjs"], {
  env: { ...process.env, MOCK_API_PORT: port, MOCK_API_FAIL: "0", MOCK_API_DELAY_MS: "0" },
  stdio: "inherit",
});

const until = Date.now() + 30_000;
for (;;) {
  try {
    if ((await fetch(`http://127.0.0.1:${port}/health`)).ok) break;
  } catch {
    // not up yet
  }
  if (Date.now() > until) {
    mock.kill();
    throw new Error("mock API did not start");
  }
  await new Promise((r) => setTimeout(r, 300));
}

const build = spawn("npm", ["run", "build"], {
  env: { ...process.env, API_URL: `http://127.0.0.1:${port}` },
  stdio: "inherit",
  shell: win,
});
build.on("exit", (code) => {
  mock.kill();
  process.exit(code ?? 1);
});
