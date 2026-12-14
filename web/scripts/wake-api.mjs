// Runs before `next build`. Public pages are prerendered at build time from the API, and the API's free
// host sleeps when idle (about a minute to wake), so wake it first and wait until it answers.
// Any HTTP answer counts as awake. If it never answers, the build goes on and fails at prerender,
// which keeps the previous deployment live instead of publishing empty pages (docs/HOSTING.md).
const base = process.env.API_URL;
if (!base) {
  console.log("wake-api: API_URL not set, skipping");
  process.exit(0);
}

const url = `${base.replace(/\/$/, "")}/api/v1/health/`;
const deadline = Date.now() + Number(process.env.WAKE_API_TIMEOUT_MS ?? 150_000);

for (let attempt = 1; ; attempt++) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
    console.log(`wake-api: ${url} answered ${res.status} (attempt ${attempt})`);
    process.exit(0);
  } catch (e) {
    if (Date.now() > deadline) {
      console.warn(`wake-api: no answer from ${url}: ${e?.cause?.code ?? e?.name ?? e}`);
      process.exit(0);
    }
    await new Promise((r) => setTimeout(r, 5_000));
  }
}
