#!/usr/bin/env node
/**
 * Smoke test: installer works end-to-end and the skill payload is internally consistent.
 * No dependencies — plain Node. Run with `npm test`.
 */
'use strict';

const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const root = path.join(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const skillDir = path.join(root, 'skills', 'agent-team-generator');
const templatesDir = path.join(skillDir, 'references', 'templates');

let failures = 0;
function check(ok, label) {
  console.log(`${ok ? 'ok' : 'FAIL'} - ${label}`);
  if (!ok) failures++;
}

// --- 1. Installer round-trip into a temp project dir ---------------------------------
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'atg-test-'));
try {
  const cli = path.join(root, 'bin', 'cli.js');
  execFileSync(process.execPath, [cli, '--project'], { cwd: tmp });
  const installed = path.join(tmp, '.claude', 'skills', 'agent-team-generator');
  check(fs.existsSync(path.join(installed, 'SKILL.md')), 'CLI --project installs SKILL.md');
  check(
    fs.existsSync(path.join(installed, 'references', 'templates', 'code-reviewer.md')),
    'CLI --project installs references/templates'
  );

  let refusedRerun = false;
  try {
    execFileSync(process.execPath, [cli, '--project'], { cwd: tmp, stdio: 'pipe' });
  } catch (e) {
    refusedRerun = e.status === 1;
  }
  check(refusedRerun, 'CLI refuses to overwrite without --force');

  execFileSync(process.execPath, [cli, '--project', '--force'], { cwd: tmp });
  check(fs.existsSync(path.join(installed, 'SKILL.md')), 'CLI --force reinstalls');

  execFileSync(process.execPath, [cli, '--project', '--uninstall'], { cwd: tmp });
  check(!fs.existsSync(installed), 'CLI --uninstall removes the install');

  // Other harness presets and explicit directories.
  execFileSync(process.execPath, [cli, '--harness', 'opencode', '--project'], { cwd: tmp });
  const opencodeInstalled = path.join(tmp, '.opencode', 'skills', 'agent-team-generator');
  check(
    fs.existsSync(path.join(opencodeInstalled, 'SKILL.md')),
    'CLI --harness opencode --project installs to .opencode/skills'
  );
  execFileSync(process.execPath, [cli, '--harness', 'opencode', '--project', '--uninstall'], { cwd: tmp });
  check(!fs.existsSync(opencodeInstalled), 'CLI --uninstall works with --harness');

  const customDir = path.join(tmp, 'custom');
  execFileSync(process.execPath, [cli, '--to', customDir], { cwd: tmp });
  check(
    fs.existsSync(path.join(customDir, 'agent-team-generator', 'SKILL.md')),
    'CLI --to <dir> installs into <dir>/agent-team-generator'
  );

  let rejectedHarness = false;
  try {
    execFileSync(process.execPath, [cli, '--harness', 'bogus'], { cwd: tmp, stdio: 'pipe' });
  } catch (e) {
    rejectedHarness = e.status === 1;
  }
  check(rejectedHarness, 'CLI --harness bogus exits 1');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

// --- 2. Template integrity ------------------------------------------------------------
// Templates are rendered by scripts/render-team.cjs from team.json: {{tags}}, partials, no
// hand-filled {PLACEHOLDERS}. Permissions are allow-all in both harnesses; protocol §6 guards.
function readText(p) { return fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n'); }
const ref = (name) => readText(path.join(skillDir, 'references', name));
const tpl = (name) => readText(path.join(templatesDir, name));
const partial = (name) => readText(path.join(templatesDir, 'partials', `${name}.md`));

const ROLE_TEMPLATES = ['architect.md', 'backend-developer.md', 'browser-tester.md', 'code-reviewer.md', 'fullstack-developer.md', 'product-specialist.md', 'qa-tester.md', 'ui-ux-developer.md'];
const templates = fs.readdirSync(templatesDir).filter((f) => f.endsWith('.md'));
check(ROLE_TEMPLATES.every((t) => templates.includes(t)), `core role templates present (${ROLE_TEMPLATES.join(', ')})`);
check(!templates.includes('project-manager.md'), 'no project-manager template (the main agent leads)');
for (const f of ['protocol.md', 'review-standard.md', 'agents-md.md', 'docs-readme.md', 'docs-page.md', 'docs-known-issues.md', 'security-review-command.md']) check(templates.includes(f), `template ${f} present`);
for (const p of ['design-bar', 'gated-builder', 'grounding']) check(fs.existsSync(path.join(templatesDir, 'partials', `${p}.md`)), `partial ${p} present`);
for (const gone of ['fable-playbook.md', 'permission-policy.md', 'design-standard.md', 'protocol-template.md', 'agents-md-template.md', 'documentation-convention.md']) check(!fs.existsSync(path.join(skillDir, 'references', gone)), `references/${gone} removed (superseded by templates/ and partials/)`);
check(!/Fable|mid-level/.test(templates.map(tpl).join('\n') + ['design-bar', 'gated-builder', 'grounding'].map(partial).join('\n')), 'templates carry no "Fable-level" or "mid-level model" framing');

for (const file of ROLE_TEMPLATES) {
  const text = tpl(file);
  const fm = (text.match(/^---\n([\s\S]*?)\n---\n/) || [])[1] || '';
  check(/^description: .+/m.test(fm) && /^color: /m.test(fm) && /^cc_model: (sonnet|opus)$/m.test(fm) && /^kind: (builder|reporter)$/m.test(fm) && /^work_type: /m.test(fm), `${file}: frontmatter has description, color, cc_model, kind, work_type`);
  check(!/^(tools|permissions?|temperature|mode|name):/m.test(fm), `${file}: no harness frontmatter in the template (the renderer adds it)`);
  check(!/\{[A-Z][A-Z0-9_]+[^}]*\}/.test(text), `${file}: no old-style {PLACEHOLDER} tokens`);
  check(/## Scope & focus/.test(text), `${file}: has Scope & focus`);
  check(/user-gated/i.test(text) || /\{\{> gated-builder\}\}/.test(text), `${file}: states the user-gated rule`);
  check(/## Handoff/.test(text) && /→ main agent/.test(text) && !/project-manager/.test(text), `${file}: hands off to the main agent`);
  check(/\{\{risk\.surfaces\}\}/.test(text), `${file}: names the risk surfaces`);
  const bare = [...text.matchAll(/.{0,12}\{\{risk\.surfaces\}\}/g)].map((m) => m[0]).filter((x) => !/\(\{\{risk\.surfaces\}\}$/.test(x));
  check(bare.length === 0, `${file}: risk.surfaces only appears as a bracketed list${bare.length ? ` (${bare.join(' | ')})` : ''}`);
}
for (const file of ['backend-developer.md', 'ui-ux-developer.md', 'fullstack-developer.md']) {
  const text = tpl(file);
  check(/\{\{> gated-builder\}\}/.test(text) && /\{\{> grounding\}\}/.test(text), `${file}: uses the gated-builder and grounding partials`);
  check(/\{\{stack\.hygiene_rule\}\}/.test(text) && !/zero `any`/.test(text), `${file}: language hygiene comes from team.json, not hard-coded`);
  check(/\{\{gate_commands\}\}\. Tests included, on every change/.test(text), `${file}: runs every gate, tests included, on every change`);
  check(/\{\{expensive_mistake\}\}/.test(text), `${file}: carries the expensive-mistake contrast`);
}
check(/senior ladder/.test(partial('grounding')) && /error handling/.test(partial('grounding')) && /task size/.test(partial('grounding')), 'grounding partial: senior ladder with its floor, and the task size');
check(/without\s+asking again/.test(partial('gated-builder')) && /\{\{gated\.deploy_commands\}\}/.test(partial('gated-builder')), 'gated-builder partial: deploy commands named, no re-asking once instructed');
for (const file of ['ui-ux-developer.md', 'fullstack-developer.md']) {
  check(/\{\{> design-bar\}\}/.test(tpl(file)) && /Design bar and Usability bar/.test(tpl(file)) && /Look at it and polish it/.test(tpl(file)) && /- \[ \] Design system followed/.test(tpl(file)) && /^ui: true$/m.test(tpl(file)), `${file}: embeds the Design bar partial, polishes before handing off, is flagged ui`);
}
check(!/design-bar/.test(tpl('backend-developer.md')), 'backend-developer: no Design bar');
const designBlock = partial('design-bar');
for (const s of ['## Design bar', '## Usability bar', "Hick's law", "Fitts's law", "Jakob's law", '{{project.core_flows}}', '{{#design.system}}', '{{^design.system}}', 'Adding to the system is fine', 'Match the feel of the app', 'Motion is welcome when it helps the user', 'prefers-reduced-motion', '{{#project.takes_payments}}', '{{#design.skills}}']) {
  check(designBlock.includes(s), `design-bar partial carries ${s}`);
}

const protocolTpl = tpl('protocol.md');
const reviewTpl = tpl('review-standard.md');
check(/## 1\. The main agent leads/.test(protocolTpl) && /## 6\. Autonomy & user-gated actions/.test(protocolTpl) && /don't ask again/.test(protocolTpl), 'protocol: main agent leads; §6 user-gated, no re-asking');
check(/### Task size decides the steps/.test(protocolTpl) && /\| \| \*\*S\*\* \| \*\*M\*\* \| \*\*L\*\* \|/.test(protocolTpl) && /It dispatches by\s+default, S tasks included/.test(protocolTpl) && /only when the user says so/.test(protocolTpl), 'protocol §1: S / M / L size table; S is still dispatched unless the user says otherwise');
check(/\| Spec \| None\.[^\n]*\| A short spec from \{\{spec_owner\}\}/.test(protocolTpl) && /\| qa-tester \| No \| Yes \| Yes/.test(protocolTpl) && /moves a task up one size/.test(protocolTpl), 'protocol §1: M has a spec and qa-tester; a risk surface moves a task up a size');
check(/The senior ladder/.test(protocolTpl) && /The floor/.test(protocolTpl) && /Evidence or it didn't happen/.test(protocolTpl) && /No silent guesses/.test(protocolTpl) && !/Red flags/.test(protocolTpl), 'protocol §2: senior ladder, floor, evidence, no guesses; no red-flags list');
check(!/What counts as a bug/.test(protocolTpl) && !/\| 🔴 \*\*Blocker\*\*/.test(protocolTpl) && /\.agents\/rules\/review-standard\.md/.test(protocolTpl), 'protocol: the grading rubric is not in the always-loaded file, only a pointer to it');
for (const light of ['🔴 **Blocker**', '🟠 **Should fix**', '🟡 **Nit**', '🔵 **FYI**', '🟣 **Minor**']) check(reviewTpl.includes(light), `review standard defines ${light}`);
check(/What counts as a bug/.test(reviewTpl) && /Expected behaviour has a source/.test(reviewTpl) && /Who does it reach\?/.test(reviewTpl) && /Seen or unseen\?/.test(reviewTpl) && /Can it actually happen\?/.test(reviewTpl) && /Triaged out/.test(reviewTpl), 'review standard: one bug test for every light, and Triaged out');
check(/\*\*Reproduced:\*\*/.test(reviewTpl) && /\*\*Traced:\*\*/.test(reviewTpl) && /\*\*Suspected:\*\*/.test(reviewTpl) && /Confidence is not a grade/.test(reviewTpl), 'review standard: evidence levels replace confidence');
check(/\*\*FAIL:\*\* at least one 🔴 or 🟠/.test(reviewTpl) && /\*\*PASS:\*\* only 🟡 🔵 🟣/.test(reviewTpl) && !/WARN/.test(reviewTpl + protocolTpl) && /There is no third verdict/.test(protocolTpl), 'FAIL on 🔴 or 🟠, PASS otherwise, no third verdict');
check(/\| 🔴 \*\*Blocker\*\* \| Critical\./.test(reviewTpl) && /\| 🟠 \*\*Should fix\*\* \| High or medium impact\./.test(reviewTpl) && /\| 🟣 \*\*Minor\*\* \| Low impact\./.test(reviewTpl), 'review standard: each bug light names its impact band');
check(/\| 🔴 \*\*Blocker\*\* \|[^\n]*\| FAIL \|/.test(reviewTpl) && /\| 🟠 \*\*Should fix\*\* \|[^\n]*\| FAIL \|/.test(reviewTpl), 'review standard: the lights table agrees with the verdicts');
check(/Torn between two lights → the lower one/.test(reviewTpl) && /never defaults to 🔴/.test(reviewTpl) && /Zero findings is a valid report/.test(reviewTpl) && /The fix fits the bug/.test(reviewTpl), 'review standard: grading rules lean away from inflation');
check(/Introduced by this change/.test(reviewTpl) && /## Late finds/.test(reviewTpl) && /A late 🔴 still blocks/.test(reviewTpl), 'review standard: 🔴/🟠 are introduced by the change; late finds only block at 🔴');
check(/Tests and docs/.test(reviewTpl) && /A failing gate[^\n]*is 🔴/.test(reviewTpl) && /test\s+that cannot fail[^.]*is 🟠/.test(reviewTpl) && /off a risk surface with no test is 🟡/.test(reviewTpl) && /a 🔴 fix ships with a test that fails without it/.test(reviewTpl), 'review standard: where tests sit on the scale');
check(/Acceptance comes first/.test(reviewTpl) && /\*\*Round 2 fails\*\*/.test(protocolTpl) && /\*\*Round 4 fails\*\* → stop/.test(protocolTpl) && /Never start a fifth round/.test(protocolTpl) && /\*\*Rebuttals\.\*\*/.test(protocolTpl) && /## Rebuttals/.test(reviewTpl), 'acceptance check, four-round limit, rebuttals');
check(/You run the full\s+gates once the batch has landed/.test(protocolTpl) && /step \*\*up\*\* to the strongest\s+model you have/.test(protocolTpl), 'protocol: main agent gates a parallel batch; judges step up');
check(/\{\{#has_browser_tester\}\}\n\*\*Browser test\.\*\*[\s\S]*?\{\{\/has_browser_tester\}\}/.test(protocolTpl) && /Polish pass \(once, not a QA round\)/.test(protocolTpl), 'protocol §5: browser test and the one polish pass, only with a browser-tester');
check(/\{\{#project\.has_ui\}\}\n\n## Polish \(UI changes\)/.test(reviewTpl) && /A visible break from the design system is 🟠/.test(reviewTpl) && /A new element or component is not a break/.test(reviewTpl) && /joins the system/.test(reviewTpl) && /The Polish list never moves the verdict/.test(reviewTpl), 'review standard: a design-system break fails, a fitting new component joins the system, other polish never moves the verdict');
{
  const bt = tpl('browser-tester.md');
  check(/^cc_model: sonnet$/m.test(bt) && /^kind: reporter$/m.test(bt) && /Use it, don't read it/.test(bt) && /screenshot/i.test(bt) && /\{\{project\.roles\}\}/.test(bt) && /^Browser PASS → main agent/m.test(bt) && /^Browser FAIL → main agent/m.test(bt), 'browser-tester: small visual model, reporter, walks roles with screenshots, PASS/FAIL');
  check(/\*\*Design check\.\*\*/.test(bt) && /\{\{design\.system_ref\}\}/.test(bt) && /\{\{design\.feel_reference\}\}/.test(bt) && /\*\*Polish\*\*: \| # \| Screen \|/.test(bt) && /On a polish recheck/.test(bt) && /review-standard\.md/.test(bt), 'browser-tester: checks each screen against the design system and the feel of the app, reports a Polish list');
}
check(/\*\*Acceptance\*\*[^\n]*\| Criterion \| Met\? \|/.test(tpl('qa-tester.md')), 'qa-tester: reports each acceptance criterion');
check(!/no tests for new behaviour/.test(reviewTpl) && !/the more serious/.test(reviewTpl), 'review standard: no blanket 🔴 for missing tests, no tie-break upward');
check(/names a failure scenario/.test(reviewTpl) && /Unverified concerns/.test(reviewTpl) && /A usability breach/.test(reviewTpl), 'review standard: failure scenarios, unverified concerns, a usability breach is 🟠 only through the bug test');
check(/Tests run on\s+every change/.test(protocolTpl), 'protocol §5: tests are a gate on every change');
check(/Step up to the stronger model/.test(protocolTpl) && /Judges\s+never step down/.test(protocolTpl) && /\{\{#model_rows\}\}/.test(protocolTpl), 'protocol §3: builders step up per dispatch; judges stay on the strong model');
check(/Local secrets are not gated/.test(protocolTpl) && /\{\{protocol\.shared_root_files\}\}/.test(protocolTpl), 'protocol §6: local secrets readable; shared root files owned by the main agent');
check(/\{\{#security_review\}\}/.test(protocolTpl) && /\{\{#security_review\}\}/.test(tpl('qa-tester.md')), 'security review has a slot in protocol §5 and the qa-tester checklist');
check(/\{\{#has_code_reviewer\}\}\n\*\*Code review\.\*\* At the end of an L task/.test(protocolTpl) && /\{\{\^has_code_reviewer\}\}/.test(protocolTpl), 'protocol §5: code review ends an L task; without a code-reviewer, qa-tester reviews on request');
check(!/→ project-manager|PM_STYLE|permission tier/i.test(protocolTpl), 'protocol: no project-manager persona, no permission tiers');

const qa = tpl('qa-tester.md');
check(/review-standard\.md/.test(qa) && !/protocol §5/.test(qa) && !/\*\*(Critical|High|Medium|Low)\*\*:/.test(qa) && /Any 🔴 or 🟠 ⇒ FAIL/.test(qa), 'qa-tester: grades on the review standard, no second scale, fails on 🔴 or 🟠');
check(/^QA PASS → main agent/m.test(qa) && /^QA FAIL → main agent/m.test(qa) && !/WARN/.test(qa), 'qa-tester: two handoff lines');
check(/bug test/.test(qa) && /reproduced/.test(qa) && /traced/.test(qa) && /late find/.test(qa) && /Smallest fix/.test(qa), 'qa-tester: bug test, evidence, late finds, smallest fix');
check(!/none = 🔴/.test(qa) && !/🟣 gate/.test(qa), 'qa-tester: missing tests are not a blanket 🔴; no separate 🟣 gate');
check(/\{\{#project\.has_ui\}\}[\s\S]*Design bar[\s\S]*Usability bar[\s\S]*\{\{\/project\.has_ui\}\}/.test(qa), 'qa-tester: Design/Usability checks only when the project has a UI');
check(/Prove the tests can fail/.test(qa) && /Triaged out/.test(qa) && /Unverified concerns/.test(qa), 'qa-tester: mutation proof, triaged out, unverified concerns');
const reviewer = tpl('code-reviewer.md');
check(/Use when the user asks for a code review, and once at the end of an L task/.test(reviewer), 'code-reviewer: runs on request and at the end of an L task');
check(/Mutation check/.test(reviewer) && /shasum/.test(reviewer), 'code-reviewer: mutation check with a restore proof');
check(/`FAIL` \(any 🔴 or 🟠\)/.test(reviewer) && /`PASS` \(only 🟡 🔵 🟣/.test(reviewer) && !/FIX FIRST|BLOCKED|CLEAR|WARN/.test(reviewer), 'code-reviewer: same two verdicts as QA');
check(/bug\s+test/.test(reviewer) && /Reproduce each 🔴/.test(reviewer) && /late find/.test(reviewer) && /Smallest fix/.test(reviewer) && /the lower\s+one/.test(reviewer), 'code-reviewer: bug test, proof for 🔴, late finds, smallest fix, tie-break down');
check(!/no tests for\s+new behaviour/i.test(reviewer) && !/the more serious/.test(reviewer) && !/anything\s+below the standard/.test(reviewer), 'code-reviewer: 🟠 is not a standards bucket');
check(/Security review: PASS \| FAIL/.test(tpl('security-review-command.md')), 'security review uses the same verdicts');
check(/Fix prompt — required/.test(reviewer) && /\{\{docs\.known_issues_path\}\}/.test(reviewer) && /review-standard\.md/.test(reviewer), 'code-reviewer: fix prompts, logs minors, grades on the review standard');
check(!/documentation\/known-issues\.md|`known-issues\.md`/.test(templates.map(tpl).join('\n')), 'templates name the known-issues file through docs.known_issues_path, never a hard-coded path');
check(!/small direct changes/.test(tpl('agents-md.md')) && /dispatches every task, S included/.test(tpl('agents-md.md')) && /dispatches every task, S tasks included,\s+unless the user says otherwise/.test(readText(path.join(skillDir, 'SKILL.md'))), 'main agent dispatches every task, S included, in AGENTS.md and SKILL.md (no "small direct changes")');
check(/\*\*Who:\*\*/.test(tpl('docs-known-issues.md')) && /\*\*Happens:\*\*/.test(tpl('docs-known-issues.md')) && /bug test/.test(tpl('docs-known-issues.md')) && /review-standard\.md/.test(tpl('docs-known-issues.md')), 'known-issues seed records who / seen / happens / effect and names the bug test');
check(/## How we work/.test(tpl('agents-md.md')) && /The main agent leads/.test(tpl('agents-md.md')) && /Senior ladder/.test(tpl('agents-md.md')) && /user-gated/i.test(tpl('agents-md.md')), 'AGENTS.md template: How we work (main agent, user-gated, senior ladder)');

const standard = ref('engineering-standard.md');
for (const stack of ['TypeScript / JS', 'Python', 'Go', 'Rust', 'Other']) check(standard.includes(`| **${stack}**`), `engineering-standard: stack hygiene row for ${stack}`);

// Every {{tag}} a template uses is documented in team-schema.md (as a field or a derived key).
{
  const schema = ref('team-schema.md');
  const documented = new Set([...schema.matchAll(/`([\w.<>]+)`/g)].map((m) => m[1]));
  const roots = (k) => { const parts = k.split('.'); return [k, parts[0], parts.slice(0, 2).join('.'), parts.slice(-1)[0], parts.slice(-2).join('.')]; };
  const used = new Set();
  const all = [...templates.map(tpl), ...['design-bar', 'gated-builder', 'grounding'].map(partial)];
  for (const text of all) for (const m of text.matchAll(/\{\{[#^]?\s*([\w.-]+)\s*\}\}/g)) if (m[1] !== '.') used.add(m[1]);
  const scoped = new Set(['rule', 'module', 'state_step', 'check', 'locale_files', 'interpolation', 'name', 'focus', 'handoff', 'work_type', 'cc_model', 'oc_model', 'escalate', 'cmd', 'note', 'route', 'one_liner', 'file', 'pages']);
  const docList = [...documented];
  const undocumented = [...used].filter((k) => !scoped.has(k) && !roots(k).some((r) => documented.has(r) || docList.some((d) => d.endsWith(`.${r}`))));
  check(undocumented.length === 0, `team-schema.md documents every template tag${undocumented.length ? ` (missing: ${undocumented.join(', ')})` : ''}`);
}

// --- 3. Skill/interview cross-references ------------------------------------------------
const skillMd = readText(path.join(skillDir, 'SKILL.md'));
const interview = ref('interview.md');
check(/render-team\.cjs/.test(skillMd) && /team-schema\.md/.test(skillMd) && /team\.json/.test(skillMd), 'SKILL.md: team.json → render-team.cjs workflow');
check(/Step 0/.test(skillMd) && /team\.json`\s+exists, this is a re-run/.test(skillMd), 'SKILL.md: survey step detects a re-run');
check(/## 1\. Intake/.test(interview) && /## 2\. Summary table/.test(interview) && /## 3\. The gates/.test(interview), 'interview: one-message intake, summary table, gates');
for (const gate of ['Harness', 'Team size', 'Builder split', 'Report style', 'Security review', 'Design skill']) check(new RegExp(`\\*\\*${gate}\\*\\*`).test(interview), `interview gate: ${gate}`);
check(/Claude Code only/.test(interview) && /OpenCode\s+only/.test(interview) && /Another/.test(interview), 'interview: harness offers CC / OC / both / other');
check(/AskUserQuestion\)/.test(interview) && /numbered list in chat/.test(interview), 'interview: harness-neutral questioning with a Claude Code fallback named');
check(/risk surfaces and the\s+never-do list/.test(interview), 'interview: risk surfaces and never-do list always confirmed explicitly');
check(!/permission tier|Autonomous|Guarded|Strict/.test(interview + skillMd), 'no permission tiers anywhere in the skill flow');
check(/sonnet for\s+product-specialist and builders, opus for architect, qa-tester and code-reviewer/.test(interview) && /no per-agent pins are asked/.test(interview), 'interview: sonnet builders / opus judges default matrix, no OpenCode pins');
check(/frontend-design/.test(ref('add-ons.md')) && /Security review/.test(ref('add-ons.md')), 'add-ons: design skills and the security-review option');
check(/production-ready from the first commit/.test(ref('greenfield.md')) && /Every gate runs on every change/.test(ref('greenfield.md')), 'greenfield: strict gates, every gate on every change');
check(fs.existsSync(path.join(skillDir, 'fixtures', 'sample-brief.md')) && fs.existsSync(path.join(skillDir, 'fixtures', 'team.json')), 'fixtures: sample-brief.md and team.json exist');

// --- 3a. render-team.cjs end to end on the fixture ---------------------------------------
const render = path.join(skillDir, 'scripts', 'render-team.cjs');
const verify = path.join(skillDir, 'scripts', 'verify-team.cjs');
check(fs.existsSync(render) && fs.existsSync(verify), 'scripts/render-team.cjs and verify-team.cjs exist');
const fixture = JSON.parse(readText(path.join(skillDir, 'fixtures', 'team.json')));

function writeTree(dir, files) {
  for (const [rel, content] of Object.entries(files)) {
    const p = path.join(dir, rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, content);
  }
}
const SCAFFOLD = {
  'package.json': JSON.stringify({ name: 't', scripts: { dev: 'x', lint: 'x', typecheck: 'x', test: 'x', build: 'x' } }),
  Makefile: 'lint:\n\ttrue\ntypecheck:\n\ttrue\ntest:\n\ttrue\n',
};
function runRender(team, extraFiles = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atg-render-'));
  try {
    writeTree(dir, { ...SCAFFOLD, ...extraFiles, '.agents/team.json': JSON.stringify(team) });
    let r;
    try { r = { code: 0, out: execFileSync(process.execPath, [render], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) }; }
    catch (e) { r = { code: e.status, out: String(e.stdout) + String(e.stderr) }; }
    const snapshot = {};
    (function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else snapshot[path.relative(dir, p).split(path.sep).join('/')] = readText(p); } })(dir);
    const file = (rel) => (rel in snapshot ? snapshot[rel] : null);
    return { ...r, file };
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
{
  const r = runRender(fixture);
  check(r.code === 0 && /verify-team: all checks passed/.test(r.out), `render-team renders the fixture and the verifier passes${r.code ? `\n${r.out.split('\n').filter((l) => /FAIL|render-team:/.test(l)).join('\n')}` : ''}`);
  if (r.code === 0) {
    const proto = r.file('.agents/rules/claude-agent-protocol.md') || '';
    const agents = r.file('AGENTS.md') || '';
    const backend = r.file('.claude/agents/backend-developer.md') || '';
    const ui = r.file('.claude/agents/ui-ux-developer.md') || '';
    const ocQa = r.file('.opencode/agents/qa-tester.md') || '';
    check(!r.file('.claude/agents/project-manager.md') && !r.file('.opencode/agents/project-manager.md'), 'rendered: no project-manager file');
    check(/fly deploy/.test(proto) && /alembic upgrade head/.test(proto) && /stripe` CLI in live mode/.test(proto), 'rendered protocol §6 names the deploy channels and live tools');
    check(/\| backend-developer \| sonnet \| up to opus for money/.test(proto) && /\| qa-tester \| opus \|/.test(proto), 'rendered protocol §3: sonnet builders with a step-up trigger, opus judges');
    check(/no bare `except:`/.test(backend) && /zero `any`/.test(backend) && /money\.py/.test(backend) && /Never edit an applied migration/.test(backend), 'rendered backend-developer: merged TS + Python hygiene, money module, migration rule');
    check(/^1\. \*\*One database session/m.test(backend) && /^8\. \*\*Unclear data shape/m.test(backend), 'rendered backend-developer: numbered rules stay sequential');
    check(/## Design bar/.test(ui) && /## Usability bar/.test(ui) && /create invoice → send/.test(ui) && /Load the `frontend-design` skill/.test(ui) && /Trust before payment/.test(ui), 'rendered ui-ux-developer: Design + Usability bars with core flows, design skill, payments rule');
    check(/^mode: subagent$/m.test(ocQa) && !/^model:/m.test(ocQa) && !/^name:/m.test(ocQa), 'rendered OpenCode file: subagent, no model pin (selected on dispatch), no name');
    check(/select the model on the subagent call/.test(proto.replace(/\s+/g, ' ')), 'rendered protocol §3: OpenCode selects the model on dispatch');
    check(/⚠️ undecided — the UI developer proposes a direction/.test(agents) && /Refund window \| ⚠️ undecided/.test(agents) && /Load the `frontend-design` skill/.test(agents), 'rendered AGENTS.md: undecided markers and the design-skill line');
    check(r.file('documentation/pages/invoices-new.md') !== null && /agent: qa-tester/.test(r.file('.opencode/commands/security-review.md') || ''), 'rendered docs page from route and the OpenCode security-review command');
    check((JSON.parse(r.file('opencode.json')).instructions || []).includes('.agents/rules/claude-agent-protocol.md') && /@\.agents\/rules\/claude-agent-protocol\.md/.test(r.file('CLAUDE.md') || ''), 'rendered: the protocol is loaded for every agent in both harnesses');
    check(/^model: sonnet$/m.test(r.file('.claude/agents/browser-tester.md') || '') && r.file('.opencode/agents/browser-tester.md') !== null && /\*\*Browser test\.\*\*/.test(r.file('.agents/rules/claude-agent-protocol.md') || '') && /\| browser-tester \| sonnet \|/.test(r.file('.agents/rules/claude-agent-protocol.md') || ''), 'rendered: browser-tester on sonnet, named in protocol §3 and §5');
    check(JSON.parse(r.file('opencode.json')).permissions.length === 1 && JSON.parse(r.file('.claude/settings.json')).permissions.allow.includes('Bash'), 'rendered permissions: allow-all in both harnesses');
    check(r.file('.agents/verify-team.cjs') !== null && r.file('.agents/verify-team.js') === null, 'rendered: verifier copied into .agents/ as .cjs');
    check(/<!-- team:start[^>]*-->\n## How we work[\s\S]*## Agent team[\s\S]*<!-- team:end -->\n\n## Dev commands/.test(agents), 'rendered AGENTS.md: How we work and the team table sit inside the team block');
    const manifest = JSON.parse(r.file('.agents/.rendered.json') || '{}').files || [];
    check(manifest.includes('AGENTS.md') && manifest.includes('.claude/agents/qa-tester.md') && !manifest.includes('documentation/README.md') && !manifest.includes('.agents/verify-team.cjs'), 'rendered: .agents/.rendered.json lists the regenerated files, not the seeded docs');
    const review = r.file('.agents/rules/review-standard.md') || '';
    check(/What counts as a bug/.test(review) && /## Polish \(UI changes\)/.test(review) && manifest.includes('.agents/rules/review-standard.md') && !/What counts as a bug/.test(proto), 'rendered: the review standard is its own file, outside the always-loaded protocol');
    check(/\| Spec \| None\.[^\n]*\| A short spec from architect:[^\n]*\| Requirements from product-specialist, then a full spec from architect/.test(proto) && /\| code-reviewer \| On request \| On request \| Yes, once, before Done \|/.test(proto) && /\| browser-tester \| No\./.test(proto), 'rendered protocol §1: the size table names this roster\'s spec owner, browser-tester and code-reviewer');
    check(/There is no design system yet/.test(ui) && /Generic is a defect/.test(ui) && !/This project has a design system/.test(ui) && /Motion is welcome when it helps the user/.test(ui), 'rendered ui-ux-developer: no design system on record renders the direction-first Design bar');
    check(/^Standard: /m.test(agents) && /\*\*Size first\.\*\*/.test(agents), 'rendered AGENTS.md: names the profile and the size rule');
    // Word budgets: what every session loads, and what each agent reads before it starts.
    const wc = (t) => (t || '').split(/\s+/).filter(Boolean).length;
    const budgets = [['.agents/rules/claude-agent-protocol.md', 2600], ['.agents/rules/review-standard.md', 1600], ['.claude/agents/ui-ux-developer.md', 1900], ['.claude/agents/backend-developer.md', 1050], ['.claude/agents/qa-tester.md', 1300], ['.claude/agents/code-reviewer.md', 1100], ['.claude/agents/browser-tester.md', 1150], ['.claude/agents/architect.md', 900], ['.claude/agents/product-specialist.md', 800]];
    for (const [rel, max] of budgets) check(wc(r.file(rel)) <= max, `rendered ${rel} is within its word budget (${wc(r.file(rel))}/${max})`);
    check(!/word\(s\)|is \d+ words \(budget/.test(r.out), 'the verifier raises no word-budget warning on the fixture');
  }
}
{
  const claudeOnly = runRender({ ...fixture, harness: 'claude' });
  check(claudeOnly.code === 0 && claudeOnly.file('CLAUDE.md') !== null && claudeOnly.file('.opencode/agents/qa-tester.md') === null && claudeOnly.file('opencode.json') === null, 'render-team: harness claude writes no OpenCode files');
  const other = runRender({ ...fixture, harness: 'other', other_harness: { name: 'Gemini CLI' } });
  check(other.code === 0 && other.file('GEMINI.md') !== null && other.file('.agents/agents/architect.md') !== null && other.file('.claude/settings.json') === null && !/^---/.test(other.file('.agents/agents/architect.md')), 'render-team: another harness gets body-only files and a pointer file');
  {
    const noBt = runRender({ ...fixture, roster: fixture.roster.filter((n) => n !== 'browser-tester') });
    check(noBt.code === 0 && noBt.file('.claude/agents/browser-tester.md') === null && !/browser-tester|Browser PASS/.test(noBt.file('.agents/rules/claude-agent-protocol.md') || 'browser-tester'), 'render-team: without browser-tester the protocol does not mention it');
  }
  {
    // A design system on record: the short follow-the-system Design bar, and the tester checks against it.
    const sys = runRender({ ...fixture, design: { ...fixture.design, system: 'shadcn/ui themed in `web/src/styles/tokens.css`', components: '`web/src/components/ui/`', reference_screens: '`/invoices` and `/settings`' } });
    const ui = sys.file('.claude/agents/ui-ux-developer.md') || '';
    const bt = sys.file('.claude/agents/browser-tester.md') || '';
    const plain = runRender(fixture).file('.claude/agents/ui-ux-developer.md') || '';
    check(sys.code === 0 && /This project has a design system: shadcn\/ui/.test(ui) && /Adding to the system is fine/.test(ui) && /web\/src\/components\/ui/.test(ui) && !/Generic is a defect/.test(ui) && !/There is no design system yet/.test(ui), 'render-team: a design system renders the short follow-the-system Design bar');
    check(ui.split(/\s+/).length < plain.split(/\s+/).length - 100, 'render-team: the UI developer file is shorter with a design system than without');
    check(/beside the design system \(shadcn\/ui[^)]*\) and\s+`\/invoices` and `\/settings`/.test(bt) && /Design system:\*\* shadcn\/ui/.test(sys.file('AGENTS.md') || ''), 'render-team: browser-tester and AGENTS.md name the design system and the reference screens');
  }
  {
    // Lite: one developer, qa-tester, browser-tester. The main agent writes the spec.
    const { 'backend-developer': _b, 'ui-ux-developer': u, architect: _a, 'product-specialist': _p, 'code-reviewer': _c, ...restRoles } = fixture.roles;
    const lite = { ...fixture, profile: 'lite', roster: ['fullstack-developer', 'qa-tester', 'browser-tester'], roles: { ...restRoles, 'fullstack-developer': { ...u, focus: 'all application code', owned_paths: '`web/` and `api/`', forbidden_paths: 'none' } } };
    const r = runRender(lite);
    const proto = r.file('.agents/rules/claude-agent-protocol.md') || '';
    check(r.code === 0 && /verify-team: all checks passed/.test(r.out) && r.file('.claude/agents/architect.md') === null && r.file('.claude/agents/fullstack-developer.md') !== null, `render-team: profile lite renders one developer, qa-tester and browser-tester${r.code ? `\n${r.out.slice(-600)}` : ''}`);
    check(/A short spec from the main agent/.test(proto) && !/code-reviewer|product-specialist|architect/.test(proto) && /Dispatch `qa-tester` with the diff range/.test(proto) && /^Lite: /m.test(r.file('AGENTS.md') || ''), 'render-team: lite protocol has the main agent write specs and names no role that is not on the team');
    const liteFiles = ['.claude/agents/fullstack-developer.md', '.claude/agents/qa-tester.md', '.claude/agents/browser-tester.md', '.agents/rules/review-standard.md'].map((f) => r.file(f) || '').join('\n');
    check(!/code-reviewer|product-specialist/.test(liteFiles), 'render-team: lite agent files name no role that is not on the team');
    const bad = runRender({ ...lite, roster: [...lite.roster, 'architect'], roles: { ...lite.roles, architect: fixture.roles.architect } });
    check(bad.code === 1 && /profile "lite" has no architect/.test(bad.out), 'render-team refuses an architect in a lite roster');
    const noQa = runRender({ ...fixture, roster: fixture.roster.filter((n) => n !== 'qa-tester') });
    check(noQa.code === 1 && /every roster has qa-tester/.test(noQa.out), 'render-team refuses a roster without qa-tester');
    const full = runRender({ ...fixture, profile: 'full', security_review: false });
    check(full.code === 1 && /profile "full" runs the security review/.test(full.out), 'render-team: profile full needs the security review');
  }
  const pm = runRender({ ...fixture, roster: [...fixture.roster, 'project-manager'] });
  check(pm.code === 1 && /no project-manager/.test(pm.out), 'render-team refuses a project-manager role');
  const fs2 = runRender({ ...fixture, roster: [...fixture.roster, 'fullstack-developer'], roles: { ...fixture.roles, 'fullstack-developer': { oc_model: 'x/y', focus: 'x', owned_paths: 'x', forbidden_paths: 'x', expensive_mistake: 'x' } } });
  check(fs2.code === 1 && /fullstack-developer replaces/.test(fs2.out), 'render-team refuses fullstack-developer beside the two builders');
  const missing = runRender({ ...fixture, stack: { ...fixture.stack, client_rule: undefined } });
  check(missing.code === 1 && /missing field "stack\.client_rule"/.test(missing.out), 'render-team names a missing field');
  const pinned = runRender({ ...fixture, roles: { ...fixture.roles, architect: { ...fixture.roles.architect, oc_model: 'anthropic/claude-opus-5-5#high' } } });
  check(pinned.code === 0 && /^model: anthropic\/claude-opus-5-5#high$/m.test(pinned.file('.opencode/agents/architect.md') || ''), 'render-team honours an explicit oc_model override');
}

// --- 3a''. YAML-safe frontmatter, known-issues path, JSON shape, version ------------------
const fmOf = (text) => ((text || '').match(/^---\n([\s\S]*?)\n---\n/) || [])[1] || '';
const yamlText = (fm, key) => { const m = fm.match(new RegExp(`^${key}: (.*)$`, 'm')); if (!m) return null; const v = m[1]; return /^"/.test(v) ? JSON.parse(v) : v; };
{
  // The architect template's own description has ": " in it; team.json overrides can carry anything.
  const nasty = 'Use for data work: tables, RLS # and policies. "Quoted" \\ backslash';
  const team = { ...fixture, project: { ...fixture.project, name: 'Acme: Billing' }, roles: { ...fixture.roles, 'backend-developer': { ...fixture.roles['backend-developer'], description: nasty }, 'product-specialist': { ...fixture.roles['product-specialist'], description: '*Starts with a star' }, 'qa-tester': { ...fixture.roles['qa-tester'], description: 'true' } } };
  const r = runRender(team);
  const arch = fmOf(r.file('.claude/agents/architect.md'));
  const ocArch = fmOf(r.file('.opencode/agents/architect.md'));
  check(r.code === 0 && /verify-team: all checks passed/.test(r.out) && /frontmatter is valid YAML/.test(r.out), `render-team writes YAML-safe frontmatter and the verifier passes it${r.code ? `\n${r.out.split('\n').filter((l) => /FAIL|render-team:/.test(l)).join('\n')}` : ''}`);
  check(/^description: "Use ONLY to design M and L work[^\n]*questions: short for M/m.test(arch) && /^description: "Use ONLY/m.test(ocArch) && /^color: "#9B59B6"$/m.test(ocArch), 'a template description with ": " is quoted in both harnesses; colour stays quoted');
  check(yamlText(fmOf(r.file('.claude/agents/backend-developer.md')), 'description') === nasty && yamlText(fmOf(r.file('.opencode/agents/backend-developer.md')), 'description') === nasty, 'a team.json description with ": ", " #", quotes and a backslash round-trips exactly');
  check(/^description: "\*Starts with a star"$/m.test(fmOf(r.file('.claude/agents/product-specialist.md'))) && /^description: "true"$/m.test(fmOf(r.file('.claude/agents/qa-tester.md'))), 'a description starting with a YAML special character, or reading as true, is quoted');
  check(/^description: Use after qa-tester passes/m.test(fmOf(r.file('.claude/agents/browser-tester.md'))) && /^name: browser-tester$/m.test(fmOf(r.file('.claude/agents/browser-tester.md'))) && /^model: sonnet$/m.test(fmOf(r.file('.claude/agents/browser-tester.md'))), 'a description that is already safe stays unquoted, so a re-render does not churn it');
  check(/^description: "Security review of the current diff for Acme: Billing/m.test(fmOf(r.file('.opencode/commands/security-review.md'))) && /^agent: qa-tester$/m.test(r.file('.opencode/commands/security-review.md') || ''), 'the security-review command frontmatter is made YAML-safe too');
}
{
  // docs.known_issues_path: every mention follows it; the default file is not seeded beside it.
  const custom = { ...fixture, docs: { known_issues_path: 'documentation/KNOWN-ISSUES.md' }, roles: { ...fixture.roles, 'code-reviewer': { ...fixture.roles['code-reviewer'], focus: 'Independent review of a diff on request' } } };
  const r = runRender(custom, { 'documentation/KNOWN-ISSUES.md': '# Ours\n\n### KI-7 kept\n' });
  const all = ['.claude/agents/qa-tester.md', '.claude/agents/code-reviewer.md', '.agents/rules/review-standard.md', '.agents/rules/claude-agent-protocol.md', 'AGENTS.md', 'documentation/README.md'].map((f) => r.file(f) || '').join('\n');
  check(r.code === 0 && /verify-team: all checks passed/.test(r.out) && /documentation\/KNOWN-ISSUES\.md exists/.test(r.out), `docs.known_issues_path: renders and the verifier checks the custom file${r.code ? `\n${r.out.slice(-600)}` : ''}`);
  check(r.file('documentation/known-issues.md') === null && r.file('documentation/KNOWN-ISSUES.md') === '# Ours\n\n### KI-7 kept\n', 'docs.known_issues_path: the default file is not seeded and the existing custom file is left alone');
  check(!/known-issues\.md/.test(all) && /documentation\/KNOWN-ISSUES\.md/.test(r.file('.claude/agents/qa-tester.md') || '') && /`KNOWN-ISSUES\.md` \(accepted/.test(r.file('.agents/rules/claude-agent-protocol.md') || '') && /\[KNOWN-ISSUES\.md\]\(KNOWN-ISSUES\.md\)/.test(r.file('documentation/README.md') || ''), 'docs.known_issues_path: agents, protocol, review standard, AGENTS.md and the docs index all name the custom file');
  check(JSON.parse(r.file('.agents/.rendered.json')).known_issues_path === 'documentation/KNOWN-ISSUES.md', 'docs.known_issues_path is recorded in .agents/.rendered.json for the verifier');
  const seeded = runRender({ ...fixture, docs: { known_issues_path: 'docs/issues.md' } });
  check(seeded.code === 0 && seeded.file('docs/issues.md') !== null && seeded.file('documentation/known-issues.md') === null && /\[\.\.\/docs\/issues\.md\]/.test(seeded.file('documentation/README.md') || ''), 'docs.known_issues_path: a missing custom file is seeded at that path, linked from the docs index');
  const outside = runRender({ ...fixture, docs: { known_issues_path: '../issues.md' } });
  check(outside.code === 1 && /docs\.known_issues_path must be a \.md path inside the project/.test(outside.out), 'render-team refuses a known_issues_path outside the project');
}
{
  // JSON in prettier's shape: short arrays on one line, long ones spread; printWidth honoured.
  const r = runRender(fixture);
  const oc = r.file('opencode.json') || '';
  check(/^  "instructions": \[".agents\/rules\/claude-agent-protocol\.md"\],$/m.test(oc) && /^  "permissions": \[\n    \{\n      "action": "\*",$/m.test(oc), 'opencode.json: a short instructions array stays on one line, rule objects are spread (prettier\'s shape)');
  check(/^    "allow": \["Bash", "Edit", "Write", "NotebookEdit", "WebFetch", "WebSearch"\]$/m.test(r.file('.claude/settings.json') || ''), '.claude/settings.json: an allow list that fits in 80 columns is on one line');
  const narrow = runRender(fixture, { '.prettierrc': '{ "printWidth": 40 }\n' });
  check(/^  "instructions": \[\n    ".agents/m.test(narrow.file('opencode.json') || '') && /^    "allow": \[\n      "Bash",$/m.test(narrow.file('.claude/settings.json') || ''), 'JSON files: the project\'s prettier printWidth is honoured, and an array that does not fit is one entry per line');
  const versionOf = (f) => (readText(f).match(/const VERSION = '([^']+)'/) || [])[1];
  check(versionOf(render) === pkg.version && versionOf(verify) === pkg.version && JSON.parse(r.file('.agents/.rendered.json')).generator === `agent-team-generator ${pkg.version}` && new RegExp(`^verify-team ${pkg.version.replace(/\./g, '\\.')}$`, 'm').test(r.out), `renderer, verifier and the rendered stamp all carry ${pkg.version}`);
  check(!/small direct changes/.test(r.file('AGENTS.md') || '') && /\| \*\*Main agent\*\*[^\n]*dispatches every task, S included, and builds one itself only when the user says so/.test(r.file('AGENTS.md') || ''), 'rendered AGENTS.md: the main agent row dispatches every task, S included');
}

// --- 3a'. re-running on a project that has grown its own files ---------------------------
// Renders once, lets the "project" change things, renders again in the same directory.
function rerender(team, { before = {}, between = () => {}, teamAfter = team, pkgType } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atg-rerun-'));
  const run = () => { try { return { code: 0, out: execFileSync(process.execPath, [render], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) }; } catch (e) { return { code: e.status, out: String(e.stdout) + String(e.stderr) }; } };
  try {
    const scaffold = pkgType ? { ...SCAFFOLD, 'package.json': JSON.stringify({ ...JSON.parse(SCAFFOLD['package.json']), type: pkgType }) } : SCAFFOLD;
    writeTree(dir, { ...scaffold, ...before, '.agents/team.json': JSON.stringify(team) });
    const first = run();
    between(dir);
    writeTree(dir, { '.agents/team.json': JSON.stringify(teamAfter) });
    const second = run();
    const snapshot = {};
    (function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else snapshot[path.relative(dir, p).split(path.sep).join('/')] = readText(p); } })(dir);
    const file = (rel) => (rel in snapshot ? snapshot[rel] : null);
    return { first, second, file };
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
const edit = (dir, rel, fn) => fs.writeFileSync(path.join(dir, rel), fn(readText(path.join(dir, rel))));
{
  // 1. An ESM project: render and verify both run.
  const r = rerender(fixture, { pkgType: 'module' });
  check(r.first.code === 0 && /verify-team: all checks passed/.test(r.first.out), `render + verify run in a "type": "module" project${r.first.code ? `\n${r.first.out.slice(-600)}` : ''}`);
}
{
  // 2. Hand-written specs with braces do not fail the verifier.
  const r = rerender(fixture, { between: (dir) => writeTree(dir, { 'documentation/specs/tz.md': '# TZ\n\nZones: {UTC, America/Los_Angeles}\nURL: {SUPABASE_URL}\n', 'documentation/pages/extra.md': 'Tap target {TOUCH_TARGET}\n' }) });
  check(r.second.code === 0 && /verify-team: all checks passed/.test(r.second.out), `verifier ignores braces in hand-written docs and specs${r.second.code ? `\n${r.second.out.split('\n').filter((l) => /FAIL/.test(l)).join('\n')}` : ''}`);
}
{
  // 3. AGENTS.md: only the team block is rewritten; the rest survives a roster change.
  const r = rerender(fixture, {
    between: (dir) => edit(dir, 'AGENTS.md', (t) => t.replace('## Critical gotchas\n', '## Critical gotchas\n- **§7.3 hand-written gotcha** survives.\n') + '\n## 12. Our own section\nKeep me. {LEDGER_ID}\n'),
    teamAfter: { ...fixture, roster: fixture.roster.filter((n) => n !== 'browser-tester') },
  });
  const a = r.file('AGENTS.md') || '';
  check(r.second.code === 0 && /§7\.3 hand-written gotcha/.test(a) && /## 12\. Our own section\nKeep me/.test(a) && !/\| browser-tester \|/.test(a) && /\| qa-tester \|/.test(a), `re-render rewrites only the AGENTS.md team block${r.second.code ? `\n${r.second.out.slice(-600)}` : ''}`);
  check(r.file('.claude/agents/browser-tester.md') === null && r.file('.opencode/agents/browser-tester.md') === null && r.file('.claude/agents/qa-tester.md') !== null, 're-render removes the agent files of a role dropped from the roster');
}
{
  // 3b. A hand-maintained AGENTS.md with no markers is left alone.
  const own = '# Mine — Agent Guide\n\n## How we work\nOurs.\n\n## Agent team\n| Agent | Focus | Hands off to |\n|---|---|---|\n| qa-tester | x | main agent |\n';
  const r = rerender(fixture, { between: (dir) => writeTree(dir, { 'AGENTS.md': own }) });
  check(r.file('AGENTS.md') === own && /team:start/.test(r.file('.agents/AGENTS.generated.md') || '') && /left as it is/.test(r.second.out), 're-render leaves an AGENTS.md without markers alone and writes .agents/AGENTS.generated.md');
}
{
  // 4. A tuned security-review command and a `keep` path are not overwritten.
  const tuned = '---\ndescription: tuned\nagent: qa-tester\n---\nOur RLS, impersonation and ledger checks.\n';
  const r = rerender(fixture, {
    between: (dir) => { writeTree(dir, { '.opencode/commands/security-review.md': tuned }); edit(dir, '.claude/agents/architect.md', (t) => t + '\nLocal tweak.\n'); },
    teamAfter: { ...fixture, keep: ['.claude/agents/architect.md'] },
  });
  check(r.file('.opencode/commands/security-review.md') === tuned, 're-render keeps a tuned security-review command');
  check(/Local tweak\./.test(r.file('.claude/agents/architect.md') || '') && /kept \(team\.json keep\)/.test(r.second.out) && !(JSON.parse(r.file('.agents/.rendered.json')).files.includes('.claude/agents/architect.md')), 're-render honours team.json keep and drops kept files from the manifest');
}
{
  // 5. No .gitkeep beside real docs; settings merged, and an unchanged re-run rewrites nothing.
  const noPages = { ...fixture, project: { ...fixture.project, pages: [] } };
  const r = rerender(noPages, {
    before: { 'documentation/pages/home.md': '# Home\n', '.claude/settings.json': JSON.stringify({ permissions: { allow: ['Bash', 'Edit', 'Write', 'NotebookEdit', 'WebFetch', 'WebSearch', 'mcp__linear'] }, hooks: { Stop: [] } }), 'opencode.json': JSON.stringify({ mcp: { servers: { x: { type: 'local', command: ['x'] } } }, permissions: [{ action: '*', resource: '*', effect: 'allow' }, { action: 'shell', resource: 'rm -rf *', effect: 'ask' }] }) },
  });
  check(r.file('documentation/pages/.gitkeep') === null && r.file('documentation/features/.gitkeep') !== null, '.gitkeep is seeded only into an empty docs folder');
  const cc = JSON.parse(r.file('.claude/settings.json'));
  const oc = JSON.parse(r.file('opencode.json'));
  check(cc.hooks && cc.permissions.allow.includes('mcp__linear') && cc.permissions.allow.includes('Bash'), 'settings.json merged: hooks and extra allow entries kept');
  check(oc.mcp && oc.mcp.servers.x && oc.permissions.length === 2 && oc.permissions[0].action === '*' && oc.permissions[1].resource === 'rm -rf *' && oc.instructions.includes('.agents/rules/claude-agent-protocol.md'), 'opencode.json merged: mcp and later rules kept, allow-all first, protocol in instructions');
  check(/^unchanged \d+:/m.test(r.second.out) && !/^wrote \d+:/m.test(r.second.out), `an unchanged re-run rewrites no file${/^wrote/m.test(r.second.out) ? `\n${r.second.out.split('unchanged')[0]}` : ''}`);
}
{
  // 6. The old .agents/verify-team.js left by an earlier version is removed; someone else's file is not.
  const old = '#!/usr/bin/env node\n/**\n * verify-team.js — mechanical checks for a generated agent team.\n */\n';
  const r = rerender(fixture, { before: { '.agents/verify-team.js': old } });
  check(r.file('.agents/verify-team.js') === null && r.file('.agents/verify-team.cjs') !== null, 'the old .agents/verify-team.js is replaced by .cjs');
  const mine = rerender(fixture, { before: { '.agents/verify-team.js': 'console.log("ours")\n' } });
  check(mine.file('.agents/verify-team.js') === 'console.log("ours")\n', 'a different .agents/verify-team.js is left alone');
}

// --- 3b. verify-team.cjs against a synthetic generated tree ------------------------------
const BODY = (name) => `# ${name}\n\n## Scope & focus\nYour lane: x. User-gated actions (protocol §6): only on the user's instruction.\n\n## Handoff\nDone → main agent\n`;
const ocAgent = (name, extra = '') => `---\ndescription: x\nmode: subagent\nmodel: anthropic/claude-opus-5-5#high\n${extra}---\n${BODY(name)}`;
const ccAgent = (name, extra = '') => `---\nname: ${name}\ndescription: x\nmodel: opus\n${extra}---\n${BODY(name)}`;
const rule = (action, resource, effect) => ({ action, resource, effect });
const CC_ALLOW = ['Bash', 'Edit', 'Write', 'WebFetch'];
const ROLES = ['backend-developer', 'ui-ux-developer', 'qa-tester', 'code-reviewer'];
const goodTree = {
  'AGENTS.md': `# T — Agent Guide\n\n## How we work\nThe main agent leads. Open permissions, user-gated actions.\n\n## Agent team\n| Agent | Focus (owns) | Hands off to |\n|---|---|---|\n| **Main agent** (the session itself — no file) | plans | all |\n${ROLES.map((r) => `| ${r} | x | main agent |`).join('\n')}\n\n## Dev commands\n- \`npm run lint\`\n`,
  'CLAUDE.md': '@AGENTS.md\n@.agents/rules/claude-agent-protocol.md\n',
  '.agents/rules/claude-agent-protocol.md': '# Protocol\n\nThe senior ladder. See documentation/ and run `npm run lint`. Handoff `{ROLE} Complete → …`.\n\n### Task size decides the steps\n| | **S** | **M** | **L** |\n|---|---|---|---|\n\n## 6. Autonomy & user-gated actions\nx\n',
  '.agents/rules/review-standard.md': '# Review Standard\n\nWhat counts as a bug.\n',
  '.claude/settings.json': JSON.stringify({ permissions: { allow: CC_ALLOW } }, null, 2),
  'opencode.json': JSON.stringify({ permissions: [rule('*', '*', 'allow')] }, null, 2),
  'documentation/README.md': '# Docs\n',
  'documentation/known-issues.md': '# Known Issues\n',
  'documentation/pages/.gitkeep': '',
  'documentation/features/.gitkeep': '',
  'package.json': JSON.stringify({ name: 't', scripts: { lint: 'x' } }),
};
for (const r of ROLES) {
  goodTree[`.claude/agents/${r}.md`] = ccAgent(r);
  goodTree[`.opencode/agents/${r}.md`] = ocAgent(r);
}
function runVerify(dir) {
  try { return { code: 0, out: execFileSync(process.execPath, [verify, dir], { encoding: 'utf8' }) }; }
  catch (e) { return { code: e.status, out: String(e.stdout) }; }
}
function withTree(files, fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atg-verify-'));
  try { writeTree(dir, Object.fromEntries(Object.entries(files).filter(([, v]) => v !== null))); return fn(runVerify(dir)); } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
const failLines = (r) => r.out.split('\n').filter((l) => l.startsWith('FAIL'));

withTree(goodTree, (r) => check(r.code === 0, `verify-team passes on a consistent generated tree${r.code ? `\n${failLines(r).join('\n')}` : ''}`));
withTree({ ...goodTree, '.claude/agents/qa-tester.md': ccAgent('qa-tester') + 'word '.repeat(2100) }, (r) => check(r.code === 0 && /warn - \.claude\/agents\/qa-tester\.md is \d+ words \(budget 2000\)/.test(r.out), 'verify-team warns, without failing, when an agent file passes its word budget'));
withTree({ ...goodTree, '.claude/agents/qa-tester.md': ccAgent('qa-tester').replace('description: x', 'description: "Produces a spec without questions: short for M, # full for L"') },
  (r) => check(r.code === 0 && /qa-tester\.md: frontmatter is valid YAML/.test(r.out), `verify-team accepts a quoted description with ": " and " #"${r.code ? `\n${failLines(r).join('\n')}` : ''}`));
withTree({ ...goodTree, 'documentation/known-issues.md': null, 'documentation/KNOWN-ISSUES.md': '# KI\n', '.agents/team.json': JSON.stringify({ docs: { known_issues_path: 'documentation/KNOWN-ISSUES.md' } }) },
  (r) => check(r.code === 0 && /documentation\/KNOWN-ISSUES\.md exists/.test(r.out), `verify-team follows docs.known_issues_path in team.json${r.code ? `\n${failLines(r).join('\n')}` : ''}`));
withTree({ ...goodTree, 'AGENTS.md': goodTree['AGENTS.md'] + '\n## Business rules\n| Role | Sees |\n|---|---|\n| translator | own invoices |\n' },
  (r) => check(r.code === 0, `verify-team reads roster rows from the Agent team section only${r.code ? `\n${failLines(r).join('\n')}` : ''}`));

const agentsNoGuard = goodTree['AGENTS.md'].replace('## How we work\nThe main agent leads. Open permissions, user-gated actions.\n\n', '');
const cases = [
  ['unfilled placeholder', { 'AGENTS.md': goodTree['AGENTS.md'] + '\nColors: {PALETTE}\n' }, /no unfilled placeholders/],
  ['unrendered template section', { 'AGENTS.md': goodTree['AGENTS.md'] + '\n{{#has_ui}}x{{/has_ui}}\n' }, /no unfilled placeholders/],
  ['a project-manager file', { '.claude/agents/project-manager.md': ccAgent('project-manager') }, /no \.claude\/agents\/project-manager\.md/],
  ['a legacy .opencode/agent directory', { '.opencode/agent/qa-tester.md': ocAgent('qa-tester') }, /no legacy OpenCode 1 directory/],
  ['OpenCode 1 frontmatter keys', { '.opencode/agents/qa-tester.md': ocAgent('qa-tester', 'temperature: 0.1\npermission:\n  edit: deny\n') }, /no OpenCode 1 frontmatter keys/],
  ['a per-agent permissions list', { '.opencode/agents/qa-tester.md': ocAgent('qa-tester', 'permissions:\n  - action: edit\n    resource: "*"\n    effect: deny\n') }, /no per-agent permissions list/],
  ['a model without a provider', { '.opencode/agents/qa-tester.md': ocAgent('qa-tester').replace('anthropic/claude-opus-5-5#high', 'opus') }, /model is provider\/model/],
  ['OpenCode 1 action names in opencode.json', { 'opencode.json': JSON.stringify({ permissions: [rule('*', '*', 'allow'), rule('bash', 'git push *', 'ask')] }) }, /OpenCode 2 action names/],
  ['an OpenCode 1 permission map', { 'opencode.json': JSON.stringify({ permission: { bash: { '*': 'allow' } } }) }, /"permissions" rule list/],
  ['a first rule that is not allow-all', { 'opencode.json': JSON.stringify({ permissions: [rule('shell', '*', 'ask')] }) }, /first permission rule is the allow-all/],
  ['an edit deny rule', { 'opencode.json': JSON.stringify({ permissions: [rule('*', '*', 'allow'), rule('edit', 'src/*', 'deny')] }) }, /no edit deny rule/],
  ['CC settings without Bash', { '.claude/settings.json': JSON.stringify({ permissions: { allow: ['Edit'] } }) }, /allows Edit and Bash/],
  ['CC agent with a tools: line', { '.claude/agents/qa-tester.md': ccAgent('qa-tester', 'tools: Read, Grep\n') }, /no tools: line/],
  ['handoff to a project-manager', { '.claude/agents/qa-tester.md': ccAgent('qa-tester').replace('→ main agent', '→ project-manager') }, /hands off to the main agent/],
  ['agent missing the user-gated rule', { '.claude/agents/qa-tester.md': ccAgent('qa-tester').replace(/User-gated[^\n]*/, '') }, /states the user-gated rule/],
  ['AGENTS.md missing How we work', { 'AGENTS.md': agentsNoGuard }, /How we work/],
  ['protocol missing §6', { '.agents/rules/claude-agent-protocol.md': '# Protocol\n\nThe senior ladder. documentation/ `npm run lint` `{ROLE} Complete`.\n' }, /§6 Autonomy/],
  ['protocol missing the size table', { '.agents/rules/claude-agent-protocol.md': '# Protocol\n\nThe senior ladder. documentation/ `npm run lint` `{ROLE} Complete`.\n\n## 6. Autonomy & user-gated actions\nx\n' }, /S \/ M \/ L size table/],
  ['missing review standard', { '.agents/rules/review-standard.md': null }, /review-standard\.md exists/],
  ['missing known-issues.md', { 'documentation/known-issues.md': null }, /known-issues\.md exists/],
  ['template prose above the AGENTS.md heading', { 'AGENTS.md': '`AGENTS.md` template below.\n\n' + goodTree['AGENTS.md'] }, /starts with its heading/],
  ['make gate missing from the Makefile', { 'AGENTS.md': goodTree['AGENTS.md'] + '- `make lint`\n', Makefile: 'test:\n\ttrue\n' }, /exists in the Makefile/],
  ['gate script missing from package.json', { 'package.json': JSON.stringify({ name: 't', scripts: {} }) }, /exists in package.json/],
  ['roster/file mismatch', { '.claude/agents/mobile-developer.md': ccAgent('mobile-developer') }, /== AGENTS\.md roster/],
  ['an unquoted ": " in a description', { '.claude/agents/qa-tester.md': ccAgent('qa-tester').replace('description: x', 'description: Produces a spec without questions: short for M, full for L') }, /qa-tester\.md: frontmatter is valid YAML \(line 3: "description" has an unquoted ": "/],
  ['an unquoted " #" in a description', { '.opencode/agents/qa-tester.md': ocAgent('qa-tester').replace('description: x', 'description: Runs gates #1 to #4') }, /frontmatter is valid YAML \([^)]*" #"/],
  ['a description starting with a YAML special character', { '.claude/agents/qa-tester.md': ccAgent('qa-tester').replace('description: x', 'description: *Use* after every task') }, /frontmatter is valid YAML \([^)]*starts with "\*"/],
  ['an unrendered {{tag}} as a description', { '.opencode/agents/qa-tester.md': ocAgent('qa-tester').replace('description: x', 'description: {{stack.data_layer_summary}}') }, /frontmatter is valid YAML \([^)]*reads as a collection/],
  ['a description that is not closed', { '.claude/agents/qa-tester.md': ccAgent('qa-tester').replace('description: x', 'description: "Use when: x') }, /frontmatter is valid YAML \([^)]*not closed/],
  ['an empty description', { '.claude/agents/qa-tester.md': ccAgent('qa-tester').replace('description: x', 'description:') }, /frontmatter is valid YAML \([^)]*"description" is empty/],
  ['a broken security-review command', { '.opencode/commands/security-review.md': '---\ndescription: Security review for Acme: Billing\nagent: qa-tester\n---\nx\n' }, /security-review\.md: frontmatter is valid YAML/],
  ['a missing custom known-issues file', { '.claude/agents/code-reviewer.md': ccAgent('code-reviewer'), '.agents/team.json': JSON.stringify({ docs: { known_issues_path: 'documentation/KNOWN-ISSUES.md' } }) }, /documentation\/KNOWN-ISSUES\.md exists/],
];
for (const [label, mutation, expected] of cases) {
  const files = { ...goodTree, ...mutation };
  for (const k of Object.keys(files)) if (files[k] === null) delete files[k];
  withTree(files, (r) => check(r.code === 1 && failLines(r).some((l) => expected.test(l)), `verify-team catches: ${label}`));
}

// --- 4. Plugin/marketplace/package metadata agree ---------------------------------------
const plugin = JSON.parse(readText(path.join(root, '.claude-plugin', 'plugin.json')));
const marketplace = JSON.parse(readText(path.join(root, '.claude-plugin', 'marketplace.json')));
check(pkg.name === plugin.name && plugin.name === marketplace.plugins[0].name, 'package/plugin/marketplace names agree');
check(pkg.version === plugin.version, `package and plugin versions agree (${pkg.version})`);
check(pkg.files.includes('skills'), 'npm files list includes skills/');

console.log(failures === 0 ? '\nAll checks passed.' : `\n${failures} check(s) FAILED.`);
process.exit(failures === 0 ? 0 : 1);
