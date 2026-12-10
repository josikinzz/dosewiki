# Security policy

dose.wiki is an open encyclopedia of psychoactive substances for harm
reduction, research, and education. Readers rely on it for dosage,
interaction, and legality information, so we treat security reports as a
priority and thank everyone who reports a problem responsibly.

## Reporting a vulnerability

Please report vulnerabilities privately. Do not open a public issue, pull
request, or discussion for a suspected vulnerability.

1. **Preferred:** open the repository's **Security** tab on GitHub and choose
   **Report a vulnerability**, or go straight to
   <https://github.com/josikinzz/dosewiki/security/advisories/new>. This
   creates a private advisory that only the maintainers can see.
2. **Email:** if you cannot use GitHub, write to
   [contact@dose.wiki](mailto:contact@dose.wiki) with "Security" in the
   subject line.

A useful report includes:

- the affected URL, route, file, or workflow;
- the steps to reproduce, with any request and response you captured;
- the impact you expect, such as what an attacker could read, change, or
  publish;
- whether you have shared the issue with anyone else.

## What to expect

- We reply to confirm we received your report within **5 days**.
- We share our assessment and a plan, or a request for more detail, within
  **14 days**.
- We keep you informed while we fix the issue, and we tell you when the fix
  is deployed.
- With your permission we credit you in the advisory once it is published. If
  you prefer to stay anonymous, say so.

These are targets for a small volunteer team, not contractual guarantees. If
you have not heard back within 5 days, please send a short reminder through
the other channel.

## Scope

In scope:

- this repository, including its GitHub Actions workflows and build scripts;
- <https://dose.wiki> and its language mirrors;
- <https://dev.dose.wiki>, the editor deployment;
- <https://effectindex.com>.

Examples of issues we want to hear about: authentication or authorization
bypass, a way to write to or publish content without the right role, exposed
credentials or private data, injection or cross-site scripting, and anything
that lets someone tamper with the build or deployment pipeline.

Out of scope:

- third-party services we use (Vercel, PlanetScale, GitHub, and others):
  report those to the vendor;
- volumetric denial of service, spam, and social engineering of contributors
  or editors;
- reports from automated scanners with no demonstrated impact;
- missing security headers or best-practice suggestions with no exploitable
  impact. These are welcome as ordinary issues.

## Testing guidelines

We will not pursue or support legal action against anyone who acts in good
faith under this policy. Good faith means that you:

- test only against your own accounts and data, and stop as soon as you reach
  data that is not yours;
- do not access, change, or delete other people's data or published content
  beyond the minimum needed to show the issue;
- do not degrade the service for others, and keep automated testing to a
  gentle rate;
- do not attempt to sign in to the editor with accounts that are not yours;
- give us a reasonable chance to fix the issue before you disclose it.

If you are unsure whether something is allowed, ask first through one of the
channels above.

## Content errors are not security reports

A wrong dosage, interaction, or legality statement can hurt readers, but it
is a content problem, not a vulnerability. Please report it with the
feedback form on the article page, or by email to
[contact@dose.wiki](mailto:contact@dose.wiki). If you believe content was
changed maliciously, report that as a vulnerability using the steps above.

Published content is educational and is not medical advice.
