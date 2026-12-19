# Security policy

## Reporting a vulnerability

Please **do not** open a public GitHub issue for security problems.

Report privately through GitHub: **Security → Report a vulnerability** on this repository
(private vulnerability reporting), or email the maintainer at the address on the GitHub profile.

Please include:

- what you found and where (URL, endpoint or file)
- steps to reproduce
- the impact you think it has

We will acknowledge within 5 working days and keep you updated until it is fixed.
Only test against your own local copy or an environment you have permission to test.
Do not access, change or delete other people's data.

## Supported versions

Only the latest version on the `main` branch receives security fixes.

## How this project protects data

Access control is enforced on the server for every request, data is isolated per organization,
secrets are encrypted at rest, inputs are validated, and security headers (CSP, HSTS) are on by default.
