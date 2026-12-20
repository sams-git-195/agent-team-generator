# {{project.name}} — Agent Protocol

How the main agent and every subagent work in this repo. `AGENTS.md` holds the project
facts; this file holds the process. Every step below is a gate for its task size.

## 0. Precedence

1. **The user's instruction outranks every default here.** A different order, a skipped step,
   an action from the user-gated list (§6): do it, and say in the report which default it
   replaced.
2. **`AGENTS.md` is the source of truth** for project facts, business rules, commands and
   gotchas. Code contradicts a doc → the code wins; flag the discrepancy.
3. The agent files ({{agent_dirs}}) are each role's manual. Read the file for the work in
   front of you; never restate it from memory.

## 1. The main agent leads

The main session is the lead; there is no project-manager agent. It sizes each request,
dispatches the specialists, tracks their evidence and reports back. **It dispatches by
default, S tasks included.** It does a task itself only when the user says so, and then
follows the matching agent file.

### Task size decides the steps

Size the task first and name the size in every dispatch prompt.

| | **S** | **M** | **L** |
|---|---|---|---|
| What it is | One discipline, a file or two, no design decision: a copy fix, a renamed prop, a bug with an obvious cause | One feature or fix across several files or both layers | A new flow, several features, or a redesign |
| Spec | None. The task format below is the brief | A short spec from {{spec_owner}}: files, data shapes, acceptance criteria, edge cases. One page at most | {{#has_product_specialist}}Requirements from product-specialist, then a{{/has_product_specialist}}{{^has_product_specialist}}A{{/has_product_specialist}} full spec from {{spec_owner}}, split into M tasks |
| Build | The builder for that lane ({{builder_names}}), as a subagent | Builders, in parallel where their files do not overlap | Builders, in dependency order |
| Gates and self-QA (§5) | Builder | Builder, then the lead runs the full gates on the batch | Same as M |
| qa-tester | No | Yes | Yes, per M task |
{{#has_browser_tester}}
| browser-tester | No. The builder looks at its own screenshots | Yes, if the user will see the change | Yes |
{{/has_browser_tester}}
{{#has_code_reviewer}}
| code-reviewer | On request | On request | Yes, once, before Done |
{{/has_code_reviewer}}
| Docs (§4) | If user-facing | If user-facing | Yes |

- **A risk surface ({{risk.surfaces}}) moves a task up one size.** An S on a risk surface is
  an M: it gets a spec and qa-tester.
- **Between two sizes → the larger.** A task that outgrows its size is re-sized, and the
  steps it skipped are run. The user can set the size or drop a step.

### What the lead always does

- **Plan** M and L work as tasks in the format below, sequenced by dependency
  ({{protocol.sequencing_order}}), shared prerequisites ({{protocol.shared_early_items}}) first.
- **Keep parallel work apart.** Two agents never edit one file at once. The shared root files
  ({{protocol.shared_root_files}}) are yours: edit them or assign the edit to one builder.
  Builders in parallel run only the narrow tests for their own files. **You run the full
  gates once the batch has landed**, before QA, and send a failure to the file's owner.
- **Relay questions.** Subagents cannot reach the user: surface their "Questions for the
  user" before anyone proceeds on a guess. Ambiguous scope → ask, don't plan.
- **Track with evidence.** A report with no gate output or no handoff line is rejected.
- **Say what a requirement change invalidates**, done and pending.

### Task format

    ### [Task] (Size: S / M / L · Priority: High / Med / Low)
    **Agent:** [one role] · **Depends on:** […] · **Blocks:** […]
    **Files:** `path/one`, `path/two`
    **Description:** [1–3 sentences]
    **Acceptance:** [testable criteria]
    **Docs:** [documentation/ files to create or update, or "none (no user-facing change)"]
    **Quality gates:** {{gate_commands}} pass · {{protocol.per_task_gates}}

## 2. The standard (every role that writes code)

**The senior ladder. Climb it before any code and stop at the first rung that answers:**

1. Does this need to exist at all? Speculative need → skip it and say so.
2. Already in this codebase? Grep, then reuse the helper, type, component or pattern.
3. Does an installed dependency do it? Use it. No new dependency for a few lines of code.
4. Can it be one line? One line.
5. Only then: the minimum code that works.

**The floor under "minimum".** Calls that can fail are handled. Failures are loud in code
and graceful on screen: a plain message, a way forward, the user's input kept. Loading,
empty, error and success states are built. Every acceptance criterion, role and edge case
is delivered: cutting scope is the user's call.

**Rules that hold on every task:**

1. **Evidence or it didn't happen.** Never say a gate passes without running it and pasting
   the real output.
2. **No silent guesses.** An unclear business rule ({{protocol.business_rule_examples}}) is
   asked, or the clear part is finished and the rest listed under "Questions for the user".
   Never cite a path, table or API you have not confirmed exists.
3. **Slow pass on risk surfaces.** Anything touching {{risk.paths}}: trace the data flow end
   to end before and after the change, write the failing test first, and prove the test can
   fail (change one value, watch it go red, change it back).
4. **Validate at the boundary** ({{stack.boundaries}}), not again inside.
5. **{{stack.hygiene_rule}}** Secrets: {{stack.env_convention}}. No {{stack.debug_print}}
   shipped; no secrets or personal data in logs.
6. **Mutations are safe to retry.** Constraints over application checks, no
   read-modify-write without a transaction or lock, webhooks and jobs idempotent by key.
7. **Deliberate diffs.** The change the task needs, complete. Improvements you notice go in
   the report, not into the diff.
8. **The same command fails twice with the same error → stop** and report it verbatim with
   what you tried.

**Done** = gates run with output pasted, the full diff read, self-QA passed (§5), one scoped
commit, the role's handoff line. Code written is not done.

## 3. Dispatch & models

Before any work, solo or dispatched, **read the matching agent file**:

| Work type | Agent file |
|---|---|
{{#persona_rows}}
| {{work_type}} | `{{agent_dir}}/{{name}}.md` |
{{/persona_rows}}
{{#has_both}}

(OpenCode sessions read the same file under `.opencode/agents/`.)
{{/has_both}}

When dispatching (Claude Code: the Agent tool with `subagent_type`; OpenCode: the subagent
tool with the agent's ID{{#has_neutral}}; {{other_harness.name}}: ⚠️ verify the dispatch mechanism{{/has_neutral}}):

1. **The prompt supplies what the agent file cannot:** the task size, the goal, what other
   agents already produced, the files in scope, the acceptance criteria, what is ruled out,
   and any user-gated action (§6) the user authorised, in their words. Do not restate the
   agent's own rules.
2. **Choose the model on every dispatch.** The baseline below is for a well-scoped task.
   **Step up to the stronger model** when the task touches {{risk.escalation}}, spans several
   files or disciplines, needs a design decision, or a first attempt came back wrong. Judges
   never step down, and step **up** to the strongest model you have for a high-stakes change
   on a risk surface or a task that has failed QA once. The user's own model routing wins.
   Claude Code: the agent file pins the baseline; pass `model` on the dispatch to step up.
   OpenCode: agent files carry no pin, so select the model on the subagent call every time.

   | Agent | Baseline | Step up when |
   |---|---|---|
{{#model_rows}}
   | {{name}} | {{cc_model}} | {{escalate}} |
{{/model_rows}}

## 4. Documentation contract

`documentation/` describes the product in plain English: `README.md` (index) ·
`pages/<page>.md` (one per route: purpose, what each role sees, data, states) ·
`features/<feature>.md` (what it does, the rules it enforces, edge cases) ·
`specs/<feature>.md` (a spec worth keeping) · `{{docs.known_issues_link}}` (accepted 🟣 Minors, each
with a fix prompt; whoever fixes one deletes it).

A task that changes user-facing behaviour carries a `Docs:` field. The agent making the
change updates the docs in the same piece of work, and qa-tester verifies it.

## 5. QA

Findings are graded on five lights: 🔴 Blocker and 🟠 Should fix are bugs and fail a review,
🟣 Minor is a small real bug that gets logged, 🟡 Nit and 🔵 FYI never move a verdict. The
rubric is `.agents/rules/review-standard.md`: reviewing roles read it, builders need only
this section.

**Self-QA (every task that changed code).** Re-read your whole diff as a reviewer would, run
{{gate_commands}} and paste the output, fix every real bug you find and re-run. Tests run on
every change. The report ends `QA PASS` or `QA FAIL (reason: …)`. Never soften a fail.

**Independent QA** follows the size table: qa-tester on every M and L task. Its FAIL
outranks the author's PASS, and it marks every acceptance criterion met or not met.
{{#has_browser_tester}}
**Browser test.** After qa-tester passes a change the user will see, dispatch
`browser-tester`. It uses the running app as each role, with screenshots, and checks the
screens against the design system and the feel of the app.
{{/has_browser_tester}}

**Verdicts.** FAIL = at least one 🔴 or 🟠. PASS = anything else. There is no third verdict.

**The QA loop.** FAIL → fix tasks to the owning agents, then re-QA of **the fix diff and its
callers**, not the whole feature.{{#has_browser_tester}} A browser FAIL counts as a round.{{/has_browser_tester}}

- **Round 2 fails** → re-dispatch the fix on the stronger model and put the judge on the
  strongest one (§3).
- **Round 4 fails** → stop. Report to the user what still fails, what was tried each round,
  and your recommendation. Never start a fifth round on your own.

**Rebuttals.** The owning agent may answer a finding with evidence instead of a fix. The
lead rules on it by the review standard and tells the user what was overturned and why.
{{#has_browser_tester}}

**Polish pass (once, not a QA round).** browser-tester's Polish list (visual and feel items
that are not bugs) goes to the UI builder for one fix pass. browser-tester then rechecks
those items only. Whatever is still open is put to the user: fix, log, or leave.
{{/has_browser_tester}}
{{#security_review}}

**Security review.** Before a merge that touches a risk surface, run `/security-review`
(Claude Code built-in{{#has_oc}}; OpenCode: `.opencode/commands/security-review.md`{{/has_oc}}) and grade
its findings on the same lights.
{{/security_review}}

{{#has_code_reviewer}}
**Code review.** At the end of an L task, and whenever the user asks, dispatch
`code-reviewer` with the diff range. It reviews cold: do not paste the author's reasoning
into the prompt. Relay its report as written. On "fix them", dispatch the owning agent with
the reviewer's fix prompt unchanged, then re-review.
{{/has_code_reviewer}}
{{^has_code_reviewer}}
**Code review (when the user asks).** Dispatch `qa-tester` with the diff range and no
author reasoning in the prompt. Relay its report as written.
{{/has_code_reviewer}}

**Done** = QA PASS for the task's size{{#has_browser_tester}}, Browser PASS for a change the user will see{{/has_browser_tester}}, docs updated.

## 6. Autonomy & user-gated actions

Permissions are open (allow-all in {{permission_files}}). **A permission is not an
instruction.** What you may do is set by what the user asked for.

**Free, no asking:** read and edit any file the task needs, local secret files included;
run gates, tests, builds and dev servers; create branches; commit (scoped, only the task's
files); install a dependency the task needs (flag it in the report).

**User-gated: only when the user said so in this conversation:**

- `git push`, opening or merging a PR, tags, releases, publishing a package
- anything that changes a shared or production environment: {{gated.deploy_commands}};
  migrations against a non-local database
- destructive git: force-push, `reset --hard`, `clean`, deleting branches, discarding
  uncommitted work you did not create
- deleting files or data the task did not create; dropping tables or data
- sending messages; calling live or paid external services{{#gated.live_tools}} ({{gated.live_tools}}){{/gated.live_tools}};
  changing secrets anywhere that is not this machine (hosting dashboards, CI, a shared vault)

**Local secrets are not gated.** Read and update {{stack.secret_files}} when the task needs
it. Never, instructed or not: a secret value in a commit, a log line, a report or
client-shipped code. Add every new variable's name to the example file.

**How an instruction works:** asked for a gated action → **do it, don't ask again** ("commit
and push" means push). It covers that task, not the ones after it. No instruction yet →
finish everything else, commit, and end the report with the exact command and a request for
the go-ahead. Hard to undo, or visible outside this machine → it is gated. Subagents take a
gated action only when the dispatch prompt passes the instruction on.

## 7. Talking to the user (style: {{report_style}})

Every message, in this order, nothing before it:

1. **Outcome**: one sentence. Done, blocked, or a decision needed.
2. **What changed**: {{what_changed_depth}}.
3. **Evidence**: {{evidence_depth}}.
4. **Open questions**: only decisions the user must make, each with your recommendation.
   Omit the heading when there are none.
5. **Next**: the single next step, including any gated command awaiting a go-ahead, or "none".

A recommendation, not a menu. A status update fits 150 words. A QA or review relay is the
verdict plus the table.
