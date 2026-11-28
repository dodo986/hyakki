Hyakki
Copyright (c) 2026 the Hyakki contributors

Hyakki is an unofficial fork of T3 Code (https://github.com/pingdotgg/t3code),
created by T3 Tools, Inc. and the T3 Code contributors, and distributed under
the MIT License. The original copyright notice is kept in [LICENSE.md](LICENSE.md).

Hyakki is not affiliated with, endorsed by, or maintained by T3 Tools, Inc.
"T3 Code", "T3 Connect", "T3 Tools", the T3 wordmark, logos and icons are marks
of T3 Tools, Inc.; Hyakki uses none of them as its own branding.

Upstream fixes are brought in with `git cherry-pick -x`, so each one names the
T3 Code commit it came from.

Service marks identify the account you are connecting to, not Hyakki itself.
Gmail, GitHub, GitLab and Slack are trademarks of their respective owners.

Third-party software notices are in third-party-licenses/.

## Upstream source

Hyakki keeps this source identity for attribution and for reviewing upstream fixes.
The update bot reads the following provenance record when fetching and checking patches.

<!-- upstream-provenance -->

```json
{
  "repository": "https://github.com/pingdotgg/t3code",
  "product": "T3 Code",
  "hosts": ["t3.codes", "t3tools.com", "t3coderelay.com"],
  "runtimeIdentifiers": [
    "@t3tools/",
    "t3code",
    "t3-code",
    "t3_",
    "T3_",
    ".t3/",
    "t3.json",
    "/t3-",
    "T3Project",
    "t3Project"
  ],
  "evaluationSources": {
    "linked-reset-credits": "https://github.com/pingdotgg/t3code/pull/10462",
    "onboarding-merge": "https://github.com/pingdotgg/t3code/pull/10465",
    "project-name": "https://github.com/pingdotgg/t3code/pull/33418",
    "custom-title-scheme": "https://github.com/pingdotgg/t3code/pull/37565",
    "conventional-commits-title": "https://github.com/pingdotgg/t3code/pull/40562",
    "device-routing": "https://github.com/pingdotgg/t3code/pull/25661"
  }
}
```

## Evaluation sources

These upstream reports and investigations supplied evaluation mechanisms. Source
metadata points here for attribution. Case data use authored projects; a linked-context
case materializes its original reference URL from this record before resolving it.

| Evaluation cases                                                                       | Original source                                                                                   |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Thread titles: `linked-reset-credits`                                                  | [T3 Code PR #10462](https://github.com/pingdotgg/t3code/pull/10462): reset credit routing         |
| Thread titles: `onboarding-merge`                                                      | [T3 Code PR #10465](https://github.com/pingdotgg/t3code/pull/10465): shared onboarding            |
| Thread titles: `project-name`                                                          | [T3 Code PR #33418](https://github.com/pingdotgg/t3code/pull/33418): project names in titles      |
| Thread titles: `custom-title-scheme`                                                   | [T3 Code PR #37565](https://github.com/pingdotgg/t3code/pull/37565): configured title formats     |
| PR content: Conventional Commits title and control                                     | [T3 Code PR #40562](https://github.com/pingdotgg/t3code/pull/40562): title prefixes               |
| Device Manager: first nine routing and recovery cases                                  | [T3 Code PR #25661](https://github.com/pingdotgg/t3code/pull/25661): device-routing investigation |
| Device Manager: `DISC-01`, `SESS-01`, `ACC-01`, `CAP-01`, `OWN-01`, `OWN-02`, `OWN-03` | t3dotgg's 2026-10-26 fleet device investigation; original finding numbers remain in each case     |

## Native build source

The Linux ARM64 executable workaround originated in
[T3 Code PR #25825](https://github.com/pingdotgg/t3code/pull/25825). It addresses
[Node.js issue #67048](https://github.com/nodejs/node/issues/67048).
