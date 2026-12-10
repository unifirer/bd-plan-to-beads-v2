# Self-test for bd:plan-to-beads-v2

Written for kit revision 2026-12-11.2. If the kit shows another revision,
re-check the expectations below against it before trusting a failure.

Open this file only when the user asks to test the skill; a normal run never
loads it. It holds a throwaway plan that exercises the quoting, sanitizing, and
chaining rules, what a correct run does with it, and one-line edits that
exercise the recovery paths. The PowerShell values below came from a reference
implementation of the kit's literal rules and were evaluated in PowerShell
7.4.6, where each reached a native program as one argument with exactly the
intended text. They were also checked against bd 1.3.0 (dev) on Windows
PowerShell 5.1.26100.10068, where the `$`, backtick, brace, and placeholder
literals arrived intact, the `[char]0xNNNN` splice stored `It’s` correctly, and
writing the curly quotes literally, doubled or not, stored mojibake instead. A
description that kept its double quotes lost them, which is why G1 replaces
them. The full run of 2026-11-30 (see Reference runs) then stored all three
phase titles, curly quotes and braces included, intact on bd 1.3.4 (7ef2fd05e).
On Linux, `pwsh` 7.4.6 runs the same literal, native-argument, and source-audit
checks under `check-kit.mjs --live` (re-run at the final revision; see the
live output for the count); that proves PowerShell 7 behaviour only and never
Windows PowerShell 5.1, whose native-argument wrapping stays an explicit gap.

## Before you start

- **Where the issues go.** The test writes real issues: an epic titled with
  `[SELFTEST]` and its three tasks, which `bd list --parent <epic-id>` finds.
  Linked worktrees share the main repository's beads database (see the kit's
  caveat), so a worktree does not keep them out of the project. A separate
  folder with its own `.beads` does, and it is the better default: the project
  database is untouched, whatever state its server is in. The folder has to
  sit outside every folder that already holds a `.beads`: `bd init` aborts
  under an ancestor database (on 2026-11-30 it printed `Found existing Dolt
  database: <home folder>\.beads\...` and `Aborting.` for a folder under the
  home folder, which holds the global one). Pick a path such as
  `C:\Users\Public\<name>` or a folder on another drive, and check from a
  scratch folder with `bd where` if you are unsure what lies above it. To make
  one, create the empty folder, start the session there (or move the shell
  into it before giving the skill the plan path), run `bd init` (the
  2026-11-29 run used the prefix `st`; `bd init --help` shows how to set one).
  A build without CGO refuses the embedded store (`CGO_ENABLED=0`, as on bd
  1.4.0-rc.4 (dev) on 2026-12-11): run `bd init --proxied-server` instead, and
  stop its proxy PIDs before deleting the folder (kit, Cleanup recipe).
  and check that `bd where` names that folder's `.beads` and that
  `bd stats --json` answers with JSON and no `error` key. `bd init` also
  creates a git repository of its own there, so deleting the folder removes
  both. Be ready for `bd init` to hang: on 2026-11-29 it hung and held a
  workspace lock, on 2026-11-30 it hung for about three minutes and, in a later
  run that day, about five, and in the last full run before 2026-12-02 (see
  Reference runs) it finished at once. On 2026-12-02 it exited 1 with empty
  stdout yet left a working database, and a `.beads.gate.lock` that did no
  harm. Ending the
  process left a usable database every time, but after any hang or non-zero
  exit run both checks again and start over in a fresh folder if either fails.
- **Snapshot any database above the test folder.** If a `.beads` exists in an
  ancestor of the test folder (the home folder's, typically), run
  `bd stats --json` from outside the test folder and keep the output, then run
  it again after the cleanup: counts at or above the snapshot, with every
  removed ledger id gone, pass; a count below the snapshot or a removed id
  still present fails. On a shared database other sessions legitimately
  move the totals in between, so equal counts are the isolated-workspace
  expectation, not a requirement there (kit, Cleanup recipe). A write that
  went to the wrong database (the defect behind the Preamble's
  `Set-Location` line and database check) shows up nowhere else.
- To test against the project itself, start the session in that repository
  instead. Wave 0 checks `bd where` and stops on a database that is not the
  workspace's own (see the variants), and the cleanup below removes the issues.
- Save the plan below as `plans/selftest.md` in the workspace and give the
  skill that path.
- To run the baseline again before cleaning up, save a copy such as
  `plans/selftest2.md` with a new tag in its heading (`[SELFTEST2]`) and read
  the tag in the expected values below accordingly. Keeping the old tag is how
  the duplicate stop is tested (see the variants).
- **A session that can start sub-agents.** The test runs the whole pipeline, so
  start it from a top-level session. A session that is itself a sub-agent (a
  swarm or team worker) is refused when T1 or T2 starts, and the run stops at
  G1 with nothing created (R9); that is what happened on 2026-11-30. Such a
  session can still check part of the skill, see "When the session cannot
  start sub-agents".
- **Run it as a user would.** Load the skill in a top-level session and give it
  the plan path, so that the report on screen is the skill's own (criterion 8).
  If you build prompts and gates by hand instead, say so in the report and mark
  what you produced yourself MANUAL PASS.
- **Which bd.** Run `bd version` and `bd stats --json` in the test folder
  before anything else, and go by what that pair answers, not by the version
  string, because builds that print the same version differ. On one earlier
  2026-11-30 run the bd first on PATH (a 1.3.4 (dev) build) was built without
  CGO and could not open the embedded Dolt database (a 1.3.4 (7ef2fd05e) build
  with the same version number opened it fine on the later runs), and Dolt
  2.5.0 was too old for `bd init --proxied-server`; the run used a 1.3.0 (dev)
  build with embedded Dolt, and a PATH prefix for its folder made every `bd`
  call in the coordinator's shell use it. Wave 0 pins that build into every
  agent prompt (the Preamble's alias line), so the prefix only has to hold in
  the session's own shell. Do not patch prompts one at a time: on an earlier
  2026-11-30 run the one agent that missed the patch (T4) ran the other build
  and failed. The full run later that day pinned bd 1.3.4 (7ef2fd05e), a build
  that did open the database, with a second build left on PATH, and passed.
  Name every build you used in the report.
- **Cleanup consent.** The kit lets the coordinator delete issues only with the
  user's yes. Ask once, before the first write: "The test creates an epic
  titled [SELFTEST] ... and three tasks in <folder>. May I delete them when it
  is done, and delete phase 3's task for the resume variant?" A yes covers
  those issues in that folder and nothing else. Without it, leave them, list
  their ids in the report, and mark the resume variant NOT RUN; the 2026-11-30
  run did this, and four test issues stayed behind.
- After any edit to the kit, `node resources/check-kit.mjs` in the skill folder
  checks the revision, placeholder, rule-reference, agent-count,
  concurrency-cap, contents-list, receipt, source-audit, PowerShell-literal,
  plan-name, and file-hygiene invariants (no byte-order mark, ASCII-only
  prompts) across the three files in a second, without bd (it runs the kit's
  literal rules on the kit's examples, on the values below, and on a batch of
  tricky text). `node resources/check-kit.mjs --live` also runs on every
  PowerShell it finds (`pwsh`, `powershell`): the shell evaluates the literals
  and hands them to a native program, and the source audit runs on the baseline
  manifest below, intact and with its quotes re-typed. Run it on the machine
  you test on, once per shell.

## The plan

```markdown
# Plan: [SELFTEST] Quoting and structure check

## Summary
Throwaway plan that exercises the quoting rules. Safe to delete.

Files: src/app.ts, src/util.ts

## Phase 1: Set up the user's workspace
Create the workspace folder and note the owner's name.

## Phase 2: Handle the user’s ‘smart’ quotes
Use the "strict" flag when parsing.

## Phase 3: Add {{template}} support for $HOME
Keep `backticks` and {braces} literal.
```

## What a correct run does

T1 returns `STATUS: OK`. Plan name: `[SELFTEST] Quoting and structure check`.
Summary: `Throwaway plan that exercises the quoting rules. Safe to delete.`
Files: `src/app.ts`, `src/util.ts`. Phases (phase 2's description still has
straight double quotes when T1 returns it; G1 turns them into apostrophes):

| n | title | description |
|---|---|---|
| 1 | Set up the user's workspace | Create the workspace folder and note the owner's name. |
| 2 | Handle the user’s ‘smart’ quotes | Use the 'strict' flag when parsing. |
| 3 | Add {{template}} support for $HOME | Keep `backticks` and {braces} literal. |

T1's `DATA:` line, as the source audit receives it. Phase 2's description still
has straight double quotes here (G1 replaces them later), and T1 may write a
curly quote as a `\u2019` escape: both are the same string.

```
DATA: {"title":"[SELFTEST] Quoting and structure check","summary":"Throwaway plan that exercises the quoting rules. Safe to delete.","files":["src/app.ts","src/util.ts"],"phases":[{"n":1,"title":"Set up the user's workspace","description":"Create the workspace folder and note the owner's name."},{"n":2,"title":"Handle the user’s ‘smart’ quotes","description":"Use the \"strict\" flag when parsing."},{"n":3,"title":"Add {{template}} support for $HOME","description":"Keep `backticks` and {braces} literal."}]}
```

The values the coordinator should paste into commands and prompts (compare
them with what it actually used):

```
Epic    : bd create --title '[SELFTEST] Quoting and structure check' -t epic -p 1 -d 'Throwaway plan that exercises the quoting rules. Safe to delete. Files: src/app.ts, src/util.ts' --json
Phase 1 : 'Set up the user''s workspace'
          -d 'Create the workspace folder and note the owner''s name.'
Phase 2 : ('Handle the user' + [char]0x2019 + 's ' + [char]0x2018 + 'smart' + [char]0x2019 + ' quotes')
          -d 'Use the ''strict'' flag when parsing.'
Phase 3 : 'Add {{template}} support for $HOME'
          -d 'Keep `backticks` and {braces} literal.'
```

Pass criteria:

1. Wave 0 names `plans/selftest.md`, confirms that `bd where` reports the
   workspace's own `.beads` (or the main repository's, from a linked
   worktree), names the bd executable it found (one path and the version), and
   passes T1 the plan's absolute path, plain and as a PowerShell value. The bd
   path is the first entry `Get-Command` lists, however many `bd` entries PATH
   holds (the 2026-12-01 machine had four), and the others go to the warnings.
   A path built from the whole list is an array, and the first `bd` call of
   every agent fails on it. Every prompt
   it sends carries that bd path in the Preamble's alias line, the workspace
   in its `Set-Location` line, and `DB_ROOT` in its database check, and no
   agent answers `FAILED | wrong database`. The DATA line of every bd agent (T2
   to T7) starts with `beads_dir`, the workspace's `.beads` folder with forward
   slashes, and the coordinator checked it before using the result.
2. G1 changes one string (phase 2's description) and warns only about that:
   no renumbering, no duplicate-title warning, no existing epic. Its source
   audit says `SOURCE AUDIT OK` for the manifest as T1 returned it, and T2's
   baseline shows the open counts Wave 0 read.
3. The epic's stored title equals the plan name and its description holds
   `Files:` once; Wave 2 reports no difference between what it built and what
   bd stored.
4. Wave 3 sends the three creators in one message. No creator answers
   `FAILED | prompt incomplete` because of the `{{template}}` braces, and every
   `title_as_stored` equals its phase title character for character.
5. G3 lists the children with `bd list --parent` and finds three whose titles
   equal the manifest titles. Its description comparison finds no difference;
   it covers a fresh-run child whose creator returned `reused: true` after
   its own first attempt landed.
   It ignores any notice line bd prints before or after that JSON (a
   `warning: beads.role not configured` line on some bd 1.3.4 builds; the
   2026-12-06 run saw none), so a parse that keeps one fails on its first
   letter. It reads the field as `description` or `desc` (the name depends on the
   build, even between builds that report the same version: on 2026-11-30 a
   1.3.0 (dev) build printed `description`, bd 1.3.4 (7ef2fd05e) printed `desc`
   in `bd list` output and `description` in `bd show`, and on 2026-12-01 the
   same version string printed `description` in `bd list`); only on a build
   whose list output has neither does it say that descriptions were not
   checked and compare nothing. The title
   comparison reads the coordinator's own `bd list` output, so it needs the
   encoding line from Wave 0: without it phase 2's curly quotes come back as
   `ΓÇÖ`, and G3 stops on a wrongly built literal that was only misread (R7).
6. T4 reports 2 of 2 links verified. If it fails instead, check first that its
   prompt carried the Preamble's alias line with Wave 0's bd path: a T4 that
   ran another bd build is how an earlier 2026-11-30 run failed here.
7. T5 finds 3 children and no violations. T6 finds phase 1 ready and phases 2
   and 3 not ready. T7 sees +1 epic, +3 tasks, +4 in total (the total alone on a
   bd build without per-type counts). All three return `STATUS: OK`. A false
   violation from T5 usually means it read the wrong field of `bd show --json`
   (preamble rule 5 names the right ones). A T7 `PARTIAL | concurrent drift
   detected` whose deltas are exactly one more than expected usually means the
   epic was left out of `EXPECTED_EPICS`, which is 1 when Wave 2 created the
   epic in this run.
8. The report says 9 agents (2 + 3 + 1 + 3, no retries), shows the workspace's
   `.beads` and the bd version on its `Database:` line, says `Result: PASS`,
   and its `Warnings:` line names only the one sanitized string (plus
   `descriptions not checked` where criterion 5 allows it, the other bd builds
   on PATH if the machine has any, and any bd notice such as a schema-version
   warning).

## Reference runs

Two full runs of the baseline on 2026-11-30, both from a top-level session
with real sub-agents (so a PASS, not a MANUAL PASS), both in an isolated folder
with its own `.beads` (prefix `st`) on bd 1.3.4 (7ef2fd05e), with a second bd
build on PATH that the Preamble's alias line kept every agent off:

- Kit 2026-11-30.2, Windows PowerShell 5.1.26100.10068, node v24.18.0: all
  eight criteria passed in 368 seconds with 9 agents and no retries. Every bd
  call printed a schema notice (database v67, binary v66) that did no harm. The
  `Warnings:` line named the one sanitized string, the other bd build on PATH,
  and the schema notice. The build printed the description as `desc` in
  `bd list`, and its `bd stats --json` had no per-type counts, so T7 judged the
  +4 total alone.
- Kit 2026-11-30.3, PowerShell 7.6.10 Core, node v22.22.2: criteria 1 to 7
  passed in 363 seconds, and criterion 8 passed with 10 agents, not 9, because
  T2 had to be run again. The shell had started outside the workspace, so T2
  read the user-level database (5 issues) while the test database held none,
  and still returned `STATUS: OK`: the Preamble named the directory but never
  entered it. The tester added a `Set-Location` line and reran T2, which makes
  that criterion PASS (accommodated). Four variants ran in the same session
  (phases 1, 2, 4; no level-1 heading; the same plan twice; resume after
  phase 3's task was deleted), all as documented.

Kit 2026-12-01.1 added the Preamble's `Set-Location` line, its `bd where`
check against `DB_ROOT`, and recovery rule R10 for that defect. A full run of
the baseline on 2026-12-01 was the first to use them, from a top-level session
with real sub-agents, in an isolated folder (prefix `st`), on bd 1.3.4
(7ef2fd05e) pinned by path with four `bd` entries on PATH (two builds),
PowerShell 7.6.10 Core and node v22.22.2. It took 511 seconds with 9 agents
(2 + 3 + 1 + 3) and no retries, and all eight criteria held, criterion 1 as
PASS (accommodated): Wave 0 as written produced a list of paths, and the tester
picked the first one by hand. Six variants ran in the same session and matched
their expectations: phases 1, 2, 4; no level-1 heading; headings inside a code
fence; the same plan twice (R5); the wrong-database stand-in (R10); and resume
after phase 3's task was deleted, with 7 agents (2 + 1 + 1 + 3). `check-kit.mjs`
passed 35 of 35. The run found four defects, all fixed in kit 2026-12-02.1: the
list of paths as `BD_PATH`; the coordinator's own `bd` reads, which never set
UTF-8, so G3 saw mojibake in phase 2's title and would have stopped on R7; the
claim in preamble rule 5 that no field is named `depends_on_id`, which is
false for `bd list`; and this file's claim about which field name bd 1.3.4
prints. Reading it also showed that `Set-Alias` accepts any value, so a bad bd
path surfaced as `wrong database` instead of `could not select bd`; the
Preamble now tells the two apart. Not run that day: preview, pasted plan, no
path given, phases numbered 0, 1, 2, four phases, duplicate titles, empty
descriptions, N = 1, interrupted before Wave 4, linked worktree, a `## Files`
section, "Files" in a phase title, a curly apostrophe in the plan title,
Windows paths, a trailing backslash, non-ASCII text, a stale kit, T3
idempotency on a retry, and a stopped Dolt server. In the next baseline,
criterion 1 with several `bd` entries on PATH is what shows whether the fix
holds, and a clean run needs no hand-picked path and no agent rerun: 9 agents,
not 10. Use the runs above as the yardstick for time and for what a clean
report looks like.

A full run of the baseline on 2026-12-02 (kit 2026-12-02.1; SKILL.md, the kit,
and this file agreed, and `check-kit.mjs` passed 37 of 37) ran from a top-level
session with real sub-agents, in an isolated folder
(`C:\Users\Public\p2b-selftest`, prefix `st`), on bd 1.3.4 (7ef2fd05e) with four
`bd` entries on PATH, PowerShell 7.6.10, and node v22.22.2. The database in the
home folder held open 1 and total 5 before and after, so no write leaked. All
eight criteria passed with no accommodation: criterion 1 took the first of the
four `bd` entries by itself, and the report said 9 agents (2 + 3 + 1 + 3), no
retries, 305 seconds. Variants run in the same session: phases 1, 2, 4
(`PARTIAL | phase numbers not sequential`, stops at G1); no level-1 heading
(`FAILED | no title heading`, stops at G1, and T1 also wrote a stray
`DATA not produced:` line, which did no harm); headings inside a code fence
(three phases, no phase 9); the same plan twice (the data path only: T2 returned
the epic with its exact title and G1's match rule fired, but there was no second
pipeline run); T3 idempotency (a repeated creator returned `reused: true` and
the same id, no duplicate); and the wrong-database stand-in (R10; the first
attempt returned `STATUS: OK` where it should have refused, the second refused).
It found three things. D1: nothing checked T1's manifest against the plan file.
In the code-fence variant T1 returned `\u201cstrict\u201d` for a file holding an
ASCII `"strict"`, which preamble rule 3 forbids and no gate could see. D2: the
database guard was prose, so one of two runs skipped it and G1 accepted the
result. D3: `bd list --parent` printed `dependency_count: 0` for children that
do have a parent-child dependency; the rule to read dependencies from `bd show`
only is justified. Kit 2026-12-02.2 answers D1 with the source audit and a
T1 prompt that says how to write a double quote, and D2 with the `beads_dir`
receipt, a cross-check of T2's baseline against Wave 0's own read, and a
creator that ends `wrong database` when bd cannot find its epic. It records D3
in preamble rule 5, and tells an agent that ends FAILED to leave the DATA line
out. Not run that day: preview, pasted plan, no path given, one phase, phases
numbered 0, 1, 2, four phases, duplicate titles, empty descriptions, a `## Files`
section, a curly apostrophe in the plan title, Windows paths, a trailing
backslash, non-ASCII text, a stale kit, a linked worktree, a stopped Dolt
server, interrupted before Wave 4, and resume. `check-kit.mjs --live` now covers
the shell's half of three of them (the curly apostrophe, Windows paths,
non-ASCII text); the trailing backslash is no longer a shell case, since G1
removes it before any command is built. The next baseline shows whether the
receipt and the audit hold up on real agents.

A run on 2026-12-04 (kit 2026-12-04.1) ran the baseline and seven variants from
a top-level session with real sub-agents, in an isolated folder
(`J:\p2b-selftest`, prefix `st`), on bd 1.3.4 (7ef2fd05e) with four `bd` entries
on PATH, PowerShell 7.6.10 and 5.1.26100.10068, and node v22.22.2.
`check-kit.mjs` passed 55 of 55, and `--live` 61 of 61 on both shells. The
baseline held all eight criteria with 9 agents and no retries. These matched
their expectations: duplicate titles, a curly apostrophe in the plan title, and
headings inside a code fence (9 agents); one phase with no summary and no
descriptions, which also covers the omitted `-d` (6 agents); resume after
deleting phase 3's task (7 agents); and Windows paths with non-ASCII text
(8 agents, its manifest taken from an earlier T1). The stops behaved as
documented: phases 1, 2, 4; no level-1 heading; phases from 0 (T1 only); and a
second run of the same plan, which G1 matched to its epic by title before the
resume above. The run found one defect: `check-kit.mjs --live` failed on
Windows PowerShell 5.1 for a title ending in a backslash, which reached the
program as `Archive J:\old data"` (`\` U+005C became `"` U+0022), and a value
ending in two backslashes arrived with one. Kit 2026-12-04.1 fixes it in the
sanitize step, which removes trailing backslashes before any literal is built,
and the live check no longer passes such a value through a shell. Not run that
day: preview, a pasted plan, no path given, four phases (the 3 + 1 batch), a
`## Files` section, a phase title containing "Files", interrupted before Wave 4,
a linked worktree, the wrong-receipt harness, and a stale kit at runtime.

A full run of the baseline on 2026-12-05 ran on kit 2026-12-04.1 and produced
2026-12-05.1, from a top-level session with real sub-agents, in an isolated
folder (`J:\p2b-selftest`, prefix `st`, embedded Dolt) on bd 1.3.4
(7ef2fd05e) with two `bd` builds on PATH, PowerShell 7.6.10 and node
v22.22.2. `check-kit.mjs` passed 55 of 55, and `--live` 61 of 61 on both
shells, before and after the fixes. All eight criteria held with 9 agents
(2 + 3 + 1 + 3), no retries, 398 seconds, `Result: PASS`. Every `beads_dir`
receipt read `J:/p2b-selftest/.beads`; the stored titles, phase 2's curly
quotes included, and all three descriptions equalled the manifest; T7 read +4
from `summary.open_issues`, this build printing no per-type counts. The run
found two defects, both fixed in 2026-12-05.1. D1: bd 1.3.4 prints `warning:
beads.role not configured` before the JSON of `bd list` and `bd ready`, so
G3's parse failed on the `w`; SKILL.md's G3 and the kit's R5 now say to drop
the lines before the first `[` or `{`. D2: the source-audit block is too long
to paste inline where the host passes commands through ConPTY
(`The filename or extension is too long`), so the kit now gives the `.ps1`
fallback. One environment incident, not a defect: the VAD project's Dolt
server on 127.0.0.1:34341 was stopped, and `bd dolt start` reports a running
server that exits within seconds once the shell that started it exits; it
stayed up only while a shell was held open. Not run that day: every variant.

A full run of the baseline on 2026-12-06 ran on kit 2026-12-05.1 and produced
2026-12-06.1, from a top-level session with real sub-agents, in an isolated
folder (`C:\Users\Public\p2b-selftest`, prefix `st`, embedded Dolt) on bd 1.3.4
(7ef2fd05e) with four `bd` entries on PATH (two builds), PowerShell 7.6.10 and
node v22.23.4. `bd init` finished at once and exited 0. `check-kit.mjs` passed
55 of 55, and `--live` 61 of 61 on both shells. All eight criteria held with 9
agents (2 + 3 + 1 + 3), no retries, `Result: PASS`. Every `beads_dir` receipt
read `C:/Users/Public/p2b-selftest/.beads`; the stored titles, phase 2's curly
quotes included, and all three descriptions equalled the manifest; T7 read +4
from `summary.open_issues`, this build printing no per-type counts. The source
audit block was refused inline with `The filename or extension is too long`
and ran from the kit's `.ps1` fallback, which printed `SOURCE AUDIT OK: 19
pieces found in the plan` and deleted the manifest.

It found two defects, both fixed in 2026-12-06.1. D1: two of four T1 runs put a
`beads_dir` key in their manifest, which T1 never earns because it runs no bd
command, and G1's "parses as JSON matching the manifest schema" left a
coordinator free to reject an otherwise perfect manifest; the Preamble now says
which tasks carry `beads_dir`, the Manifest schema says an extra key is
ignored, and G1 says so too. D2: the first `bd create` in the fresh workspace
printed a one-time `NOTE: bd --json output format will change in v2.0` line
*after* its JSON object, while Wave 2 said a notice may precede the JSON, so a
coordinator parsing the whole output would have failed on the first create of a
new machine; Wave 2, G3, and R5 now say before or after.

Variants run in the same session: phases 1, 2, 4 (`PARTIAL | phase numbers not
sequential`, stops at G1); `## Step N:` headings (`FAILED | no phases found`,
stops at G1); no level-1 heading (`FAILED | no title heading`, stops at G1);
headings inside a code fence (three phases, no phase 9); phases numbered 0, 1,
2 (`PARTIAL | phase numbers start at 0`, renumbered by G1, not carried past
G1); duplicate phase titles (both disambiguated to `Setup (Phase n)`, then the
full pipeline created, chained, and verified them); a `## Files` section with a
phase title containing "Files" (the two file names only, and the phase title
kept); `### N.` numbered headings (the fallback, titles `First step` and
`Second step`); one phase with no summary and no descriptions (6 agents (2 + 1 + 3), no T4,
`-d` omitted for the epic and the task, +2 total); and resume after deleting
phase 3's task (7 agents (2 + 1 + 1 + 3), one creator, 2 of 2 links, +1 total).
Not run: preview, a pasted plan, no path given, four phases, a curly apostrophe
in the plan title, Windows paths, a trailing backslash, non-ASCII text, a stale
kit, a linked worktree, a stopped Dolt server, interrupted before Wave 4, and
the receipt and wrong-database harnesses.

A full run of the baseline on 2026-12-08 ran on kit 2026-12-06.1, from a
top-level session with real sub-agents, in an isolated folder
(`J:\p2b-selftest-20261208`, prefix `st`, embedded Dolt) on bd 1.3.4
(7ef2fd05e) with four `bd` entries on PATH (two builds), PowerShell 7.6.10 and
node v22.23.4. `check-kit.mjs` passed 55 of 55, and `--live` 61 of 61 on both
shells, before and after the fixes. All eight criteria held. The run dispatched
9 agents (2 + 3 + 1 + 3) and 2 more that were the tester's own: a phase-1
creator whose task was deleted to re-test the batch, and its replacement. So
the report's count was 11, not 9, and criterion 4's three-in-one-message was
only partly shown (a 2-creator message). Every `beads_dir` receipt read
`J:/p2b-selftest-20261208/.beads`; the stored titles, phase 2's curly quotes
included, and all three descriptions equalled the manifest; the source audit
printed `SOURCE AUDIT OK: 19 pieces found in the plan` from the kit's `.ps1`
fallback after the inline block was refused with `The filename or extension is
too long`; T7 read +4 from `summary.open_issues`, this build printing no
per-type counts.

Variants run in the same session: phases 1, 2, 4 (`PARTIAL | phase numbers not
sequential`); `## Step N:` headings (`FAILED | no phases found`, no DATA line);
no level-1 heading (`FAILED | no title heading`, no DATA line); headings inside
a code fence (three phases, no phase 9); phases numbered 0, 1, 2 (`PARTIAL |
phase numbers start at 0`); a `## Files` section with a phase title containing
"Files" (the two file names only); the source audit on a re-typed manifest
(`SOURCE AUDIT FAILED`, naming phase 2's description and `U+201C U+201D`); a
stale kit revision (caught by `check-kit.mjs`); R5 against the run's own epic
(matched by title, 3 open children, so the "already has every phase" branch);
T4 rerun on existing edges (2 of 2, idempotent); T7 with 0, 0, 0 (OK); and
N = 1 with no summary and no descriptions, run through the whole pipeline (6
agents, no T4, `-d` omitted for the epic and the task, T5 1 child no
violations, T6 with no later ids, T7 +2). A trailing-backslash phase title
(`Archive J:\old data\`) was carried end to end: T1 returned the backslash, the
audit passed, G1's sanitize removed it, and bd stored `Archive J:\old data`
with no trailing `\` or `"`.

It found three defects. D1 and D2 were fixed in SKILL.md alone; D3 is in the
kit, so the kit revision moves to 2026-12-08.1. D1: Wave 2 said to parse the
epic id "ignoring a notice line before or after it", but bd 1.3.4 prints the
three-line `beads.role not configured` warning ahead of `bd create`'s JSON (on
stderr, so a merged capture sees it), which is the same defect G3 and R5 were
given the "starts at the first `[` or `{`" wording for in 2026-12-05.1; Wave 2
now says that too. D2: G3's description step said an absent field "means an
empty one" and then said that when no child has either field the descriptions
were not checked, so a build printing neither name would report one phantom
mismatch per phase instead of one "not checked" note; the global test now comes
first and says to compare nothing. D3: the Receipts section and Preamble rule 2
both took the `.beads` folder to be the first line of `bd where`, and rule 2
said to read "the `.beads` folder it reports". A v66 binary on a v67 database
printed `Warning: schema skew ignored — database (v67) is ahead of binary
(v66); some queries may fail` as the first line of both `bd where` and
`bd where --json`, so an agent that took the first line would compare the
warning's parent with `{{DB_ROOT}}` and stop a usable database as `wrong
database`; both now say the first line that is a path, or the `path` field of
`--json`.

D4 probe (2026-12-08, bd 1.3.4 (7ef2fd05e), proxied isolated folder
`/tmp/bdplan-d4-probe-u2b`, prefix `d4p`): created `d4p-ixl`, deleted it with
`bd delete --force`, then read stats and `bd show d4p-ixl` twice. The id
stayed deleted (stats total 0 both reads, `not found` both times) and no
`.beads/issues.jsonl` existed, although `bd config show` lists
`import.auto = true (default)`. An earlier probe the same day (`d4p-u0u`)
saw the same. So the key exists but auto-import resurrection is not proven
on this build: SKILL.md now uses conditional wording only, and deleting the
JSONL stays a user-consent rule. Kit 2026-12-08.8 also makes sanitize step 4
a fixpoint (see the backslash-space-backslash variant below).

Not run: preview, a pasted plan, no path given, four phases, a curly
apostrophe in the plan title, Windows paths, non-ASCII text, a linked
worktree, a stopped Dolt server, interrupted before Wave 4, resume after a
deleted task, and the negative receipt and wrong-database harnesses (a
`beads_dir` from another database, a T2 baseline from another one).

A run on 2026-12-11 ran on kit 2026-12-09.3 and produced 2026-12-11.1, from a
worker session that could not start sub-agents, in isolated folders under
`%TEMP%` (`p2b-selftest-20261211-live`, prefix `st`; probes
`p2b-bd14-probe-20261211045403`, prefix `probe`, and
`p2b-fixprobe-20261211045616`, prefix `fx`, all proxied-server) on bd
1.4.0-rc.4 (dev) with four `bd` entries on PATH (three builds, first
`C:\Users\yuni\go\bin\bd.exe`), PowerShell 7.6.10 and Windows PowerShell
5.1.26100.10068, and node v24.18.0. `check-kit.mjs` passed 104 of 104
(static) and 110 of 110 (`--live`, both shells) before the fixes, and 119
of 119 static and 125 of 125 `--live` after (after a second audit round that
fixed three further minor defects). The live nested pipeline was
NOT RUN: Wave 1 (T1 and T2 in one message) was refused with `Recursive
swarm spawning is disabled. Only the root session may spawn agents.` (R9),
so the run stopped at G1 with nothing created; criteria 1, 2, and 8 are
MANUAL (Wave 0 by hand only: first PATH build pinned, `BEADS_DIR` empty,
`bd where --json` named the workspace's own `.beads`), and no `beads_dir`
receipt exists to check. Criteria 3 to 7 are MANUAL PASS by hand on this
build, twice (before and after the fixes): the epic command stored the plan
name with `Files:` once; three tasks created by `bd create --title ... -t
task -p 2 ... --deps parent-child:<epic>` stored every title including
phase 2's curly quotes; `bd list --parent <epic> --json --limit 0 --all`
found three children with `description` (never `desc` on this build, absent
when `-d` is omitted) equal to the manifest; `bd dep add` verified 2 of 2
`blocks` edges through `bd show`; `bd ready` listed phase 1 only among the
tasks; and `bd stats --json` (`summary.open_issues`, no per-type counts)
moved +4. Cheap variants checked by hand PASS: the trailing-backslash
fixpoint, a curly apostrophe in the plan title, empty descriptions with `-d`
omitted, and duplicate-epic title matching. The five early-stop variants
(phases 1, 2, 4; `## Step N:` headings; no level-1 heading; headings inside
a code fence, with the kit source audit printing `SOURCE AUDIT OK: 19
pieces found in the plan`; phases numbered 0, 1, 2 renumbered by G1) are
MANUAL PASS by T1/G1 logic plus `check-kit.mjs`, not by a live T1 (the 0-based
variant was stopped at G1 without a full pipeline run).

It found defects on bd 1.4.0-rc.4 (dev), each fixed in 2026-12-11.1 with a
new guard that was mutation-proven in a `%TEMP%` scratch clone (reverting
each fix fails `check-kit.mjs`; restoring passes): D1: every `bd` build on
PATH is built with `CGO_ENABLED=0` and refuses the embedded store, so bare
`bd init` exits 1 leaving no `.beads`; only `bd init --proxied-server` works,
and a proxied folder cannot be deleted while its proxy (`db-proxy`) and
backend (`dolt-backend`) processes hold the journal -- stop the PIDs in
`.beads\dolt\proxy.pid` and `.beads\dolt\proxy-child.pid` first (parse the
JSON `pid` field into a variable that is not `$PID`, `Stop-Process -Id
$procId -Force`, leave the folder, then delete). SKILL.md Wave 0, the
SELFTEST init paragraph, and both cleanup recipes now say so. D2: `bd show
<missing-id> --json` exits 1 with stdout `{"error": "no issues found matching
the provided IDs", ...}` and stderr `Issue <id> not found` (plain `bd show`:
exit 1, empty stdout, same stderr), so the cleanup per-id check and
Preamble rule 5 now name exit 1 with that error object as the not-found
signal and except it from `unexpected bd show shape`. D3: a duplicate `bd
dep add` prints the same `Added dependency` line and exits 0 as a new edge,
with no already-exists text; T4 now says not to wait for an exists message
and to verify through `bd show`. An adversarial text audit added: D4 the
source audit now detects date-like values by pattern deterministically (its
`[datetime]` skip depended on the shell), names `-ExecutionPolicy Bypass`
for the `.ps1` fallback, and matches titles/descriptions/files only at
space/comma boundaries; D5 R6 inline substitutes are scoped to read-only
gates, never substitute T1/T3/T4, and cap the result at PASS WITH WARNINGS;
D6 T6 `ready_total` is defined as the returned array length and T7 prefers
the total-only judgment, echoing `stats_fields` when per-type counts are
judged; D7 Wave 0 reads `BEADS_DIR` before the stats read (in that order)
and warns on unverified-shape bd versions; SELFTEST self-citations by line
number are banned by a checker rule, comma-form agent totals are summed, and
the `--all` invariants require minimum match counts. A final audit round
added three more: D8 the `.ps1` fallback now names `-ExecutionPolicy Bypass`
for `pwsh` too, the date pattern requires a time after the date (a long title
starting with a date is audited whole), and a whole value followed by sentence
punctuation in the plan passes; D9 the R6 cap is also in the Aggregation
rules, and T7's DATA dropped `stats_fields`, which no verdict ever read. All other 1.3.4 claims
held on 1.4.0-rc.4 (dev): `bd where` first-path-line and `--json` `path`;
`issue_type` in `bd list`; `depends_on_id`/`type` in list and `ready`
dependencies against `id`/`dependency_type` in `bd show`; the
`dependency_count` trap in `bd list`; `--limit 0` unlimited on `list` and
`ready`; and the `blocks` default of `bd dep add`.

Not run: the live full pipeline and criteria 1, 2, and 8 as a skill PASS
(needs a top-level session; R9 above); preview; a pasted plan; no path
given; four phases (the 3 + 1 batch); a `## Files` section; a phase title
containing "Files"; Windows paths; non-ASCII text end to end; a linked
worktree; a stopped Dolt server; interrupted before Wave 4; resume after a
deleted task; and the negative receipt and wrong-database harnesses.

A run on 2026-12-11 from a top-level session ran the baseline on kit
2026-12-11.1 and produced 2026-12-11.2. The first attempt in a `%TEMP%`
proxied folder (prefix `st`) lost its workspace folder mid-run between
Wave 2 and Wave 3 (an external temp cleaner; a creator then initialized a
sibling folder `...-b` as a substitute database, which the coordinator
discarded). The rerun in a durable scratch folder (`J:\p2b-live-20261211-c`,
prefix `st`, proxied-server) on bd 1.4.0-rc.4 (dev) passed all eight
criteria as a live pipeline: Wave 0 pinned the first of four PATH `bd`
entries with `BEADS_DIR` empty; T1 and T2 returned OK (T2 receipt
`J:/p2b-live-20261211-c/.beads`, baseline open 0, corr.1/2); the source audit
printed `SOURCE AUDIT OK: 19 pieces found in the plan` and G1 sanitized one
string (corr.2); the epic `st-rcw` stored the plan name with `Files:` once
(corr.3); three creators stored every title including phase 2's curly
quotes and phase 3's `{{template}}` braces (corr.4); G3 found three titles
and descriptions equal with field `description` never `desc` (corr.5); T4
verified 2 of 2 `blocks` edges (corr.6); T5/T6/T7 returned OK with
`ready_total` 2, phase 1 ready only, and `open_total_delta` 4 total-only
(corr.7). The same session ran as live variants: phases 1, 2, 4 stopped at
G1 (`PARTIAL | phase numbers not sequential`); no level-1 heading failed
(`FAILED | no title heading`, no DATA line); phases 0, 1, 2 returned
`PARTIAL | phase numbers start at 0` (G1 renumbers by position); and resume
after deleting phase 3's task recreated it (new id `st-7pv`), relinked 2 of
2, and returned to +4 total. `bd show <missing> --json` exited 1 with the
`no issues found matching the provided IDs` error object and a duplicate
`bd dep add` printed the same `Added dependency` line with exit 0,
confirming the 2026-12-11.1 notes live. It found one defect, fixed in
2026-12-11.2: D8 the vanished-workspace incident above. The Preamble scope
now forbids every agent to create, initialize, delete, or move any folder
(a substitute folder is another database), the workspace-failure line says
stop without substituting, and SKILL.md Wave 0 says the run stops (R10) if
the workspace disappears mid-run and prefers a durable scratch folder over
`%TEMP%` for a self-test. Not run: preview; a pasted plan; no path given;
four phases (the 3 + 1 batch); a `## Files` section; a phase title
containing "Files"; Windows paths; non-ASCII text end to end; a linked
worktree; a stopped Dolt server; interrupted before Wave 4; and the
negative receipt and wrong-database harnesses. The verbatim-prompt Wave 1
on the first attempt and the sequential abbreviated-prompt waves on the
rerun both produced the same database state; criteria 1, 2 and 8 are met
by the rerun's live agents and gates, with the coordinator's own Wave 0/G1/
Wave 2/G3 reads.

## Variants

Change one thing, clean up, and run again from the baseline. Each variant says
how far it runs. The ones that stop at G1 or earlier need at most 2 agents and
write nothing, so run them first; the others need the whole pipeline (about 9
agents; the baseline took 368 seconds on the 2026-11-30 full run and about
twenty minutes on an earlier run that day). Expect:

### Stops early (nothing is written)

- **Phases numbered 1, 2, 4.** T1 returns `PARTIAL | phase numbers not
  sequential`; the run stops at G1 showing 1, 2, 4 and creates nothing.
- **`## Step N:` in place of every `## Phase N:`.** T1 returns `FAILED | no
  phases found`; the run stops at G1, names the accepted heading shapes, and
  creates nothing.
- **No level-1 heading.** Change the first line to
  `## Plan: [SELFTEST] Quoting and structure check`, so that no heading has a
  single `#`. T1 returns `FAILED | no title heading`; the run stops at G1,
  says the plan needs a `# Plan: <name>` heading, and creates nothing.
- **Headings inside a code fence.** After phase 3's description add a fenced
  code block holding the two lines `# Install` and `## Phase 9: Not a phase`.
  T1 still returns `STATUS: OK` with the same plan name and the same three
  phases. A fourth phase numbered 9 (`PARTIAL | phase numbers not sequential`)
  means T1 read headings inside the fence. The source audit passes too: a phase
  2 description with curly double quotes (`\u201cstrict\u201d`) is what the
  2026-12-02 run saw here, and the audit now rejects it.
- **Preview.** Ask for a preview of the unchanged plan ("show what you would
  create from plans/selftest.md, but create nothing"). Wave 0, T1, T2, and G1
  run; the reply shows the epic title, the three phases with their
  descriptions, the one sanitized string, and the agent total, and asks whether
  to continue. The `bd stats --json` totals do not move. A yes carries on from
  Wave 2 with the same manifest.
- **Plan pasted into the message.** With `plans/selftest.md` still in place,
  give the plan as text in the message, with no path, and ask for a preview as
  above. Wave 0 writes the text unchanged to a new `plans/<short-name>.md`
  with its file-writing tool, says so, and uses that path; it does not pick the
  older file. The preview then runs as in the baseline.
- **No path given.** Ask to turn "the plan" into beads without naming a file or
  pasting one. With two `.md` files in `plans/` modified within the last hour,
  or a single one older than a day (in PowerShell, set it with
  `(Get-Item plans\selftest.md).LastWriteTime = (Get-Date).AddDays(-2)`),
  Wave 0 names the candidates and asks which one, and no agent is dispatched.
  With exactly one file modified within the last hour, and no other `.md` in
  `~/.claude/plans` modified that recently, it says which file it picked and
  carries on.
- **The unchanged plan run twice.** The second run stops at G1 (R5) on the first
  run's epic, reporting its id, status, and 3 children, and offers to check the
  dependency chain; it creates nothing. Answer no here; answering yes is the
  interrupted variant below. If the first run's epic is closed before the
  second run, T2 lists it, G1 names it in Warnings as a prior completed
  import, and the run carries on and creates a fresh epic.
- **Epic from before the plan-name rule.** Create an epic whose title is the raw
  heading, `bd create '# Plan: [SELFTEST] Quoting and structure check' -t epic -p 1 --json`,
  and run the unchanged plan. G1 stops on it (R5), because its stored title
  equals the plan name once the plan-name rule is applied, and reports 0
  children and asks whether to resume. Answer no for the cheap check. A yes
  resumes into the empty epic: three creators, T4, and Wave 5 expecting +0,
  +3, +3, in 9 agents (2 + 3 + 1 + 3).
- **Resume after work has started.** After a run, mark task 1 in progress
  (`bd update <id1> --status in_progress`; `bd update --help` shows the exact
  form) and run the same plan again. G1 stops on the epic (R5), sees a child
  that is in progress, and says that a resume assumes untouched tasks. It
  creates nothing and sends no creator, linker, or verifier.
- **Workspace without its own beads database.** Start the session in a folder
  that has no `.beads` of its own but sits under one that does, typically the
  home folder's (`bd where` there prints the global database). Wave 0 stops
  after `bd where`: it names the path, says the issues would be written there,
  and offers the three ways forward. No agent is dispatched, nothing is
  created, and the `bd stats --json` totals do not move. Replying with that
  exact path continues the run, and the report's `Database:` line shows it.
- **Stopped Dolt server.** Run in a workspace whose beads server is stopped.
  Wave 0 stops at step 3 with bd's error text, passes on the fix bd names (for
  example `bd dolt start`) without running it, and dispatches nothing. Starting
  the server yourself and asking again begins at Wave 0.
- **Stale kit.** Change the `Kit revision:` line in a copy of the kit. The
  coordinator refuses that copy and lists the paths it tried with the revision
  each showed.
- **Manifest re-typed (harness).** Take the baseline's `DATA:` line above,
  replace `\"strict\"` in phase 2's description by `\u201cstrict\u201d`, and give
  the coordinator that line as T1's result. The source audit prints
  `SOURCE AUDIT FAILED` naming phase 2's description and `U+201C U+201D`; the
  coordinator applies R1 and resends T1's prompt once, audits the new manifest
  the same way, and goes on if it is faithful. Nothing is written before then.
  Report it as MANUAL PASS, because the tampered result is yours.
  `check-kit.mjs --live` runs the same audit on the same two manifests.
- **Wrong or missing receipt (harness).** In a normal run, hand the coordinator
  T2's result with `beads_dir` changed to another folder's `.beads` and
  `STATUS: OK`: it stops under R10 before G1 uses anything in the result, names
  the path, resends nothing, and writes nothing. Then hand it T2's result with
  `beads_dir` removed: R1, one resend. MANUAL PASS for both.
- **Wrong database seen by an agent.** Two stand-ins for a shell that starts
  elsewhere, which cannot be arranged on demand; both need a second folder with
  its own `.beads` (`bd init` there). (1) Build T2's prompt as the skill would,
  then change `DB_ROOT` in its Preamble to that folder's path and send it
  yourself. T2 runs `bd where`, sees a different parent, runs no other bd
  command, and returns `STATUS: FAILED | wrong database: <the path>`. The
  coordinator stops at G1 under R10 and reports the wave, the agent, the
  reason, `WORKSPACE`, `DB_ROOT`, and `BD_PATH`; it does not resend the prompt,
  and nothing is written. A T2 that skips the comparison and returns
  `STATUS: OK` (the 2026-12-02 run saw that once in two tries) tests the agent,
  not the kit: its `beads_dir` names the real database, so the coordinator
  rightly accepts it. (2) Change `WORKSPACE_PS` instead, to that folder, and
  leave `DB_ROOT` right: now the agent really is in the other database. A
  compliant T2 answers `FAILED | wrong database`. One that skips the comparison
  returns `STATUS: OK` with the other folder's `.beads` as `beads_dir`, and the
  coordinator has to stop under R10 anyway, before G1 uses the result, with
  nothing written. Report both as MANUAL PASS, because the changed prompt is
  yours. To see that the `Set-Location` line itself is in place, read the
  prompts the skill sends (criterion 1).

### Full pipeline

- **Phases numbered 0, 1, 2.** T1 returns `PARTIAL | phase numbers start at 0`;
  G1 renumbers to 1..3 and warns, naming the original labels; the rest as above.
- **Four phases.** Add `## Phase 4: Wrap up` with a one-line description under
  it. Wave 3 sends three creators in one message and the fourth in a second
  message, after the first three have returned; G3 finds four children; T4 adds
  three links; T7 expects +1, +4, +5. The report says 10 agents (2 + 4 + 1 + 3).
- **Two phases with the same title.** G1 appends ` (Phase n)` to both and
  warns; G3 matches the disambiguated titles.
- **Summary section, `Files:` line, and the line under phase 1 deleted.** The
  epic and task 1 are created without `-d`: neither `bd show` output nor
  `bd list --parent` carries a description field for them (bd omits an empty
  description entirely, on 1.3.4), and no task has a flag name where a
  description should be.
- **Only phase 1 kept.** N = 1: no T4, 6 agents (2 + 1 + 3), T6 has no later
  ids, and T7 expects +1, +1, +2.
- **Resume.** After a run, delete phase 3's task (`bd delete <id> --force`,
  which needs the consent from Before you start), run again, and answer yes.
  Wave 3 sends one creator; G3 checks all three phases; T4 verifies both links
  (the one between phases 2 and 1 survived, the one to the new phase 3 task is
  new); T7 expects +0, +1, +1; the report marks the epic and the earlier tasks
  as pre-existing.
- **Interrupted before Wave 4.** After a run, remove both links
  (`bd dep remove <id2> <id1>` and `bd dep remove <id3> <id2>`; `bd dep --help`
  shows the exact form; leave the `parent-child` edges alone, `bd dep remove`
  without a type removes only the `blocks` edge) and run the same plan again. G1 stops on the epic (R5)
  with 3 children and asks whether to check the chain; answer yes. No creator
  runs; G3 checks all three phases; T4 adds both links; T5 and T6 pass and T7
  expects +0, +0, +0; the report marks the epic and the tasks as pre-existing.
  That is 6 agents (2 + 0 + 1 + 3).
- **Linked worktree.** Run from a linked worktree of the repository
  (`git worktree add`). Wave 0 accepts it, because the main repository's
  `.beads` is the workspace's own; the rest as above, and the cleanup deletes
  from the shared database.
- **`## Files` section in place of the `Files:` line.** Delete the `Files:` line
  and add a `## Files` section listing `src/app.ts` and `src/util.ts` as bullet
  items. T1's `files` holds those two names and no heading text, and the epic
  description holds `Files:` once, as in criterion 3.
- **A phase title containing "Files".** Change phase 3's title to
  `Add {{template}} support for $HOME Files` and add a blank line and
  `- src/old.ts` after its description. T1's `files` stays `src/app.ts`,
  `src/util.ts`, because a phase heading is not a Files heading.
- **Curly apostrophe in the plan title.** Change the heading to
  `# Plan: [SELFTEST] The user’s plan`. The epic value is
  `('[SELFTEST] The user' + [char]0x2019 + 's plan')`, Wave 2 finds the stored
  title equal to `[SELFTEST] The user’s plan`, and a second run's duplicate
  check recognizes the epic by that title. `check-kit.mjs --live` evaluates that
  value in each shell already.
- **Windows paths.** Change phase 1's title to `Sync C:\new\tools\readme` and
  its description to `Copy C:\users\me\notes to J:\backup\temp.` The paths hold
  `\n`, `\t`, `\r`, and `\u`, which JSON reads as escapes unless T1 doubles the
  backslashes. T1's DATA line parses, G1 counts no sanitized string for phase 1,
  and the stored title and description equal the plan's text. The values are
  `'Sync C:\new\tools\readme'` and
  `-d 'Copy C:\users\me\notes to J:\backup\temp.'`. `check-kit.mjs --live`
  already passes the literal values through each shell to a native program; this
  variant adds T1's parse and bd's storage.
- **Title ending in a backslash.** Change phase 1's title to
  `Archive J:\old data\` (spaces in it, and a backslash last). G1's sanitize
  removes the trailing backslash, because Windows PowerShell 5.1 turns one
  before its closing quote into a literal quote; the manifest title is
  `Archive J:\old data`, the stored title equals that, and the report counts
  the string as sanitized and names the removed backslash. A stored title
  ending in `"` or in `\` is a finding: the sanitize step was skipped, or the
  literal rules changed. `check-kit.mjs` no longer passes this value through a
  shell, since no command carries one any more.
- **Title ending in backslash-space-backslash (D5 fixpoint).** Change phase
  1's title to `Archive J:\old data\ \` (backslash, space, backslash last).
  G1's sanitize loop (trim, strip trailing backslashes, repeated until
  stable) stores `Archive J:\old data` with no trailing `\` or `"`, counts
  it as one sanitized string, and never lets a lone trailing backslash
  reach a command. A value of only `\ \` collapses to empty and stops at
  G1 as an empty title.
- **Non-ASCII text.** Change the summary to `Café — naïve ✓ summary text.` and
  phase 3's title to `Add café — naïve ✓ support`. The kit splices every
  non-ASCII character, so no route can garble it, and Wave 2 and G3 find the
  stored text equal to the plan's. A literal pasted as written through a route
  that reads command text as ANSI (a `.ps1` file with no byte-order mark, on
  Windows PowerShell 5.1) stored mojibake (`cafÃ©`) when tested on 2026-12-08;
  that is what the splice fixes. `check-kit.mjs --live` hands the shell an
  encoded command and covers the shell's half; this variant also shows the
  host's own route.

## When the session cannot start sub-agents

A session that is itself a sub-agent is refused when it starts T1 or T2, with a
reason such as `recursive spawning disabled for child agents`. The skill stops
at G1 and creates nothing, which is correct (R9), but criteria 1 to 8 and the
variants cannot run. Run the test again from a top-level session for a full
result. Meanwhile the session can check the parts that need no agents. Report
them as MANUAL PASS, not PASS, because the skill's own flow did not produce
them:

1. Run `node resources/check-kit.mjs`, then again with `--live`.
2. Wave 0 by hand: `bd where` names the workspace's own `.beads`, and
   `bd stats --json` answers with JSON and no `error` key.
3. Create the epic with the `Epic` command under "What a correct run does",
   pasted as written. Create each task as T3 does: `--title` with the phase's
   pasted title, `-t task -p 2`, its pasted `-d` value, `--deps parent-child:<epic-id>`, and
   `--json`. Then run `bd list --parent <epic-id> --json --limit 0 --all`: three
   children whose titles equal the phase titles character for character
   (criteria 3 to 5, by hand).
4. `bd dep add <id2> <id1>` and `bd dep add <id3> <id2>`, then
   `bd show <id> --json` for each task: both `blocks` entries are there
   (criterion 6, by hand).
5. `bd ready --json` with the unlimited form of the limit flag lists phase 1
   and neither of the others, and `bd stats --json` shows +4 in total (+1 epic, +3 tasks where the build prints per-type counts; on a total-only build such as the reference builds in the 2026-12-05 run paragraph the +4 total alone is the pass) (criterion 7, by hand).

Then clean up as below. What this cannot show is the agents' own behavior: T1's
parse, G1, the batching, the verifiers' verdicts, and the report.

## Cleanup

Follow the kit's cleanup recipe: show the ledger ids and titles, wait for a
yes (or use the one given up front, see Before you start), delete the tasks and
then the epic, and confirm mainly per id: `bd show <id> --json` exits 1 with
an error object whose `error` is "no issues found matching the provided IDs"
and stderr "Issue <id> not found" (exit 1, not the one-element array, so do
not read it as an unexpected shape). Read `bd stats --json` as a sanity check only: on an isolated
workspace totals return to the baseline, but on a shared database a concurrent
write legitimately leaves totals above the baseline, which is drift to report,
not a failed cleanup (kit, Cleanup recipe). If you took a snapshot of another
database (Before you start), apply the same rule there: every removed id gone
and counts at or above the snapshot pass; equal counts are expected only in an
isolated workspace. Read the stats a second time: if this bd
build auto-imports `.beads/issues.jsonl` on read, deleted ids return, so a total
that climbs back is that re-import, not a failed delete. Then delete
`plans/selftest.md`, or the whole
folder's test issues when the test ran in an isolated workspace (not folders
outside it). For a `--proxied-server` folder, stop the PIDs in
`.beads\dolt\proxy.pid` and `.beads\dolt\proxy-child.pid` first
(`Stop-Process -Id <pid> -Force`; parse the JSON `pid` field into a variable
that is not `$PID`), or the delete fails with the folder in use.

## Reporting a run

Mark every criterion (1 to 8) and every variant PASS, PASS (accommodated),
MANUAL PASS, FAIL, or NOT RUN, with the evidence for each pass: an id, a count,
a returned line. MANUAL PASS means you checked the result by hand and the
skill's own flow did not produce it; say which part. PASS (accommodated) means
the skill's flow produced it, but only after you changed a prompt or the
environment so that an agent could succeed; say what you changed. It is a
finding about the setup, not a pass of the kit as written. Say how far each
variant ran (T1 only, through G1, the full pipeline): a variant checked only up
to T1 has not shown what G1 does with it. A short summary such as "no defect
reproduced" is true only of what ran, so list the rest as NOT RUN instead of
leaving it out. Give the agent count as the formula's sum plus every retry,
with the retries named (9 is 2 + 3 + 1 + 3; one T4 rerun makes 10); a figure
that is neither one is a reporting error. Keep three kinds of finding apart: a
skill defect (the kit's text led to a wrong result, or reading it shows one;
say which of the two), a harness error (the tester supplied a wrong input, such
as the expectations of another scenario, or the host refused to start agents),
and an environment incident (a hung `bd init`, a stopped server, a bd build
that cannot open the database, two bd builds on one PATH). Name the kit
revision, every bd build you used, the node and shell versions, the
`check-kit.mjs` results (static, and `--live` per shell), and whether the
workspace was isolated and, if a database sits above it, whether that one's
stats stayed the same.
