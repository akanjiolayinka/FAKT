// Preloaded before every test file (bunfig.toml). Bun loads .env automatically, so a developer
// with PROVIDER_MODE=live would otherwise make tests call the real model and search APIs,
// spending tokens and failing offline. Tests always use the fake providers.
process.env.PROVIDER_MODE = "fake";
