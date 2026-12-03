# Security policy

## Reporting a vulnerability

Please do not open a public issue for a suspected vulnerability. Instead, use
[GitHub private vulnerability reporting](https://github.com/luckeyfaraday/gta4-webmap/security/advisories/new)
and include:

- the affected file, route, or extraction step;
- steps to reproduce the issue;
- the likely impact; and
- any suggested mitigation.

Do not access data that is not yours, disrupt other people's machines, or
perform denial-of-service testing. You may expect an initial response within
seven days. Fix timing depends on severity and maintainer availability.

Only the current default branch is supported with security updates.

## Dependency validation (2026-12-03)

The current locked dependency graph passed `npm audit`: zero vulnerabilities
at all severities. The four previously reported moderate findings belonged to
the development-only glTF CLI's Caporal / glob / minimatch chain. A narrowly
scoped override retains glTF Transform CLI 4.5.0 and upgrades its glob to 15.0.0
and minimatch to 11.0.10. Real model inspection and bench optimization were
tested after the change. Production browser dependencies remain Three.js only;
the public build includes its required loaders and decoders locally.

The obsolete one-off artifact apply workflow is retired and has no write
permissions. It cannot restore an old dependency artifact over current main.
The normal dependency repair workflow still installs, audits, builds and runs
browser checks before emitting a fresh artifact for review.
