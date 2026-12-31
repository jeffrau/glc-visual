# **NO CI OR GITHUB ACTIONS**

**Never add, enable, trigger or rerun CI, GitHub Actions or other repository automation.** Run builds and tests locally.

This repository is the website. Keep the site at the root of `main`. Do not create a deployment branch. Keep private data, local paths, credentials and personal project files out of this public repository.

# **KEEP THE LIVE SOLVER CURRENT WITH PUBLIC GLC**

Every confirmed public GLC solver release is a handoff to update this site. Rebuild, test, publish to main and verify the hosted solver without waiting for a separate request. Respect explicit publication holds until the release is public. Use the confirmed public source commit and keep the shared native installations untouched.

Follow the manual solver update in README.md. Run the release check before every site push, including interface changes. Resolve a stale pin before proceeding. After publication, check the hosted bytes and run calculations in the live browser. Report the deployed version, revision and any blocker. If a new solver fails validation, keep the last working site online, investigate and flag the failure.
