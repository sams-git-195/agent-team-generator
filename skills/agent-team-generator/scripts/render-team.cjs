#!/usr/bin/env node
/**
 * render-team.cjs — renders a generated agent team from `team.json` and the skill's templates.
 *
 *   node <skill-dir>/scripts/render-team.cjs [path/to/team.json] [--no-verify] [--dry-run]
 *
 * Version 2.0.1 (VERSION below; .agents/.rendered.json records it as "generator").
 *
 * Run from the target project's root (default team.json: .agents/team.json). Writes CLAUDE.md,
 * the protocol, the review standard, every agent file for the chosen harness(es), the allow-all permission files
 * (merged into what is there), copies verify-team.cjs into .agents/ and runs it. Plain Node, no
 * dependencies; .cjs so it runs inside a `"type": "module"` project too.
 *
 * Safe to re-run on a project that has grown its own files:
 *   - AGENTS.md is written whole only when missing. Afterwards only the block between
 *     <!-- team:start --> and <!-- team:end --> is replaced; with no markers the file is left
 *     alone and the render goes to .agents/AGENTS.generated.md for the user to merge.
 *   - documentation/ and the OpenCode security-review command are seeded only when missing.
 *   - Any path in team.json `keep` that exists is never written.
 *   - A file whose content would not change is not rewritten.
 *   - .agents/.rendered.json lists what this skill owns, so the verifier checks only those.
 *
 * Template syntax (references/templates/*.md): {{key}} value (arrays of strings join with
 * newlines; a missing key is an error) · {{#key}}…{{/key}} render when truthy (arrays iterate,
 * objects merge into scope) · {{^key}}…{{/key}} render when falsy · {{> name}} include
 * references/templates/partials/<name>.md · {{.}} the current array item. Numbered lists are
 * renumbered after rendering, so a conditional rule can drop out without leaving a gap.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const VERSION = '2.0.1';
const skillDir = path.join(__dirname, '..');
const templatesDir = path.join(skillDir, 'references', 'templates');
const partialsDir = path.join(templatesDir, 'partials');

const argv = process.argv.slice(2);
const flags = new Set(argv.filter((a) => a.startsWith('--')));
const teamArg = argv.find((a) => !a.startsWith('--'));
const root = process.cwd();
const teamPath = path.resolve(root, teamArg || path.join('.agents', 'team.json'));
const dryRun = flags.has('--dry-run');

function die(msg) { console.error(`render-team: ${msg}`); process.exit(1); }
const read = (p) => fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
const exists = (p) => fs.existsSync(p);

// ----------------------------------------------------------------- template engine
const TAG = /\{\{(\/|#|\^|>)?\s*([\w.-]+)\s*\}\}/g;

function lookup(ctx, key) {
  if (key === '.') return ctx['.'];
  let cur = ctx;
  for (const part of key.split('.')) {
    if (cur === null || cur === undefined || typeof cur !== 'object') return undefined;
    cur = cur[part];
  }
  return cur;
}
const truthy = (v) => (Array.isArray(v) ? v.length > 0 : v !== undefined && v !== null && v !== false && v !== '');
function stringify(v, key, file) {
  if (v === undefined || v === null) throw new Error(`missing field "${key}" (used by ${file})`);
  if (Array.isArray(v)) return v.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join('\n');
  if (typeof v === 'object') throw new Error(`field "${key}" is an object; use {{#${key}}}…{{/${key}}} (in ${file})`);
  return String(v);
}

function findClose(src, from, name, file) {
  const re = new RegExp(TAG.source, 'g');
  re.lastIndex = from;
  let depth = 1; let m;
  while ((m = re.exec(src))) {
    if (m[2] !== name) continue;
    if (m[1] === '#' || m[1] === '^') depth++;
    else if (m[1] === '/') { depth--; if (depth === 0) return { start: m.index, end: re.lastIndex }; }
  }
  throw new Error(`unclosed {{#${name}}} in ${file}`);
}

const partialCache = {};
function partial(name) {
  if (!partialCache[name]) {
    const p = path.join(partialsDir, `${name}.md`);
    if (!exists(p)) throw new Error(`unknown partial {{> ${name}}} (expected ${p})`);
    partialCache[name] = read(p);
  }
  return partialCache[name];
}

function renderTemplate(src, ctx, file) {
  // Standalone section tags do not leave an empty line behind.
  src = src.replace(/^[ \t]*(\{\{[#^/][^}]*\}\})[ \t]*\n/gm, '$1');
  let out = ''; let pos = 0;
  const re = new RegExp(TAG.source, 'g');
  let m;
  while ((m = re.exec(src))) {
    out += src.slice(pos, m.index);
    const [, sigil, name] = m;
    if (sigil === '/') throw new Error(`stray {{/${name}}} in ${file}`);
    if (sigil === '>') { out += renderTemplate(partial(name), ctx, `partials/${name}.md`); pos = re.lastIndex; continue; }
    if (sigil === '#' || sigil === '^') {
      const close = findClose(src, re.lastIndex, name, file);
      const inner = src.slice(re.lastIndex, close.start);
      const val = lookup(ctx, name);
      if (sigil === '#' && truthy(val)) {
        if (Array.isArray(val)) for (const item of val) out += renderTemplate(inner, typeof item === 'object' ? { ...ctx, ...item, '.': item } : { ...ctx, '.': item }, file);
        else if (typeof val === 'object') out += renderTemplate(inner, { ...ctx, ...val, '.': val }, file);
        else out += renderTemplate(inner, ctx, file);
      } else if (sigil === '^' && !truthy(val)) out += renderTemplate(inner, ctx, file);
      pos = close.end; re.lastIndex = pos; continue;
    }
    out += stringify(lookup(ctx, name), name, file);
    pos = re.lastIndex;
  }
  return out + src.slice(pos);
}

function renumber(text) {
  // Sequential numbers per tight numbered list; a heading or an unindented non-list paragraph resets.
  const lines = text.split('\n');
  let n = 0; let inFence = false;
  return lines.map((line) => {
    if (/^\s*```/.test(line)) { inFence = !inFence; n = 0; return line; }
    if (inFence) return line;
    const m = line.match(/^(\d+)\.\s/);
    if (m) { n++; return `${n}.${line.slice(m[1].length + 1)}`; }
    if (line.trim() !== '' && !/^\s/.test(line) && !/^[-*|>]/.test(line)) n = 0;
    return line;
  }).join('\n');
}

function squeeze(text) {
  return text.replace(/\n{3,}/g, '\n\n').replace(/\s+$/, '') + '\n';
}

// ----------------------------------------------------------------- YAML-safe frontmatter
// Harnesses parse agent frontmatter as YAML, so a value with ": " or " #" in it, or one that
// starts with a YAML indicator, must be quoted or the agent fails to load. Every scalar the
// renderer writes goes through yamlScalar, whatever the template or team.json says.
const YAML_RESERVED = /^(?:true|false|yes|no|on|off|y|n|null|~|[-+]?(?:\d[\d_]*(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?|[-+]?0x[0-9a-f_]+|[-+]?0o?[0-7_]+|[-+]?\.inf|\.nan|\d+(?::[0-5]?\d)+(?:\.\d*)?)$/i;
const QUOTED = /^(?:"(?:[^"\\]|\\.)*"|'(?:[^']|'')*')$/;
function plainOk(s, { allowReserved = false } = {}) {
  return s !== '' && s === s.trim()
    && !/[\u0000-\u001f\u007f\u0085\u2028\u2029\ufeff]/.test(s)
    && !/^[-?:,[\]{}#&*!|>'"%@`]/.test(s)
    && !/: |:$| #/.test(s)
    && (allowReserved || !YAML_RESERVED.test(s));
}
function yamlQuote(s) {
  const esc = { '\\': '\\\\', '"': '\\"', '\n': '\\n', '\r': '\\r', '\t': '\\t', '\u0085': '\\N', '\u2028': '\\L', '\u2029': '\\P' };
  return `"${String(s).replace(/[\\"\n\r\t\u0085\u2028\u2029]/g, (c) => esc[c]).replace(/[\u0000-\u001f\u007f\ufeff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`)}"`;
}
const yamlScalar = (v) => (plainOk(String(v)) ? String(v) : yamlQuote(String(v)));
const fmLine = (key, value) => `${key}: ${yamlScalar(value)}`;
// For frontmatter that came out of a template (the security-review command): any top-level
// value that is neither a valid plain scalar nor a valid quoted one is quoted.
function safeFrontmatter(text) {
  const m = text.match(/^---\n([\s\S]*?)\n---\n/);
  if (!m) return text;
  const fm = m[1].split('\n').map((line) => {
    const kv = line.match(/^([\w-]+):[ \t]+(.*?)[ \t]*$/);
    if (!kv || kv[2] === '' || QUOTED.test(kv[2]) || plainOk(kv[2], { allowReserved: true })) return line;
    return fmLine(kv[1], kv[2]);
  }).join('\n');
  return `---\n${fm}\n---\n${text.slice(m[0].length)}`;
}
function yamlUnquote(v) {
  if (/^"(?:[^"\\]|\\.)*"$/.test(v)) {
    const esc = { n: '\n', r: '\r', t: '\t', '"': '"', '\\': '\\', '/': '/', '0': '\0', N: '\u0085', L: '\u2028', P: '\u2029', _: '\u00a0', ' ': ' ' };
    return v.slice(1, -1).replace(/\\(x[0-9a-fA-F]{2}|u[0-9a-fA-F]{4}|U[0-9a-fA-F]{8}|.)/g, (_, e) => (e.length > 1 ? String.fromCodePoint(parseInt(e.slice(1), 16)) : e in esc ? esc[e] : e));
  }
  if (/^'(?:[^']|'')*'$/.test(v)) return v.slice(1, -1).replace(/''/g, "'");
  return v;
}

function frontmatterSplit(src, file) {
  const m = src.match(/^---\n([\s\S]*?)\n---\n/);
  if (!m) return { meta: {}, body: src };
  const meta = {};
  for (const line of m[1].split('\n')) {
    const kv = line.match(/^([\w-]+):\s*(.*?)\s*$/);
    if (kv) meta[kv[1]] = yamlUnquote(kv[2]);
  }
  return { meta, body: src.slice(m[0].length) };
}

// ----------------------------------------------------------------- prettier-shaped JSON
// JSON.stringify spreads every array over several lines; prettier puts an array of plain
// values on one line when it fits. Writing prettier's shape keeps `prettier --check` green.
function prettierOptions() {
  const opts = { printWidth: 80, tabWidth: 2 };
  const sources = ['.prettierrc', '.prettierrc.json', '.prettierrc.json5', '.prettierrc.yaml', '.prettierrc.yml', '.prettierrc.js', '.prettierrc.cjs', '.prettierrc.mjs', 'prettier.config.js', 'prettier.config.cjs', 'prettier.config.mjs']
    .map((f) => path.join(root, f)).filter(exists).map(read);
  try { const pkg = JSON.parse(read(path.join(root, 'package.json'))); if (pkg.prettier && typeof pkg.prettier === 'object') sources.unshift(JSON.stringify(pkg.prettier)); } catch (e) { /* no package.json */ }
  for (const text of sources) {
    const pw = text.match(/["']?printWidth["']?\s*:\s*(\d+)/); if (pw) opts.printWidth = Number(pw[1]);
    const tw = text.match(/["']?tabWidth["']?\s*:\s*(\d+)/); if (tw) opts.tabWidth = Number(tw[1]);
    if (pw || tw) break;
  }
  return opts;
}
function formatJson(value, { printWidth, tabWidth }) {
  const unit = ' '.repeat(tabWidth);
  const scalarLike = (x) => x === null || typeof x !== 'object' || Object.keys(x).length === 0;
  const fmt = (v, ind, before, after) => {
    if (Array.isArray(v)) {
      if (!v.length) return '[]';
      if (v.every(scalarLike)) {
        const flat = `[${v.map((x) => JSON.stringify(x === undefined ? null : x)).join(', ')}]`;
        if (before + flat.length + after <= printWidth) return flat;
      }
      const inner = ind + unit;
      return `[\n${v.map((x, i) => inner + fmt(x === undefined ? null : x, inner, inner.length, i < v.length - 1 ? 1 : 0)).join(',\n')}\n${ind}]`;
    }
    if (v && typeof v === 'object') {
      const keys = Object.keys(v).filter((k) => v[k] !== undefined && typeof v[k] !== 'function');
      if (!keys.length) return '{}';
      const inner = ind + unit;
      return `{\n${keys.map((k, i) => { const head = `${inner}${JSON.stringify(k)}: `; return head + fmt(v[k], inner, head.length, i < keys.length - 1 ? 1 : 0); }).join(',\n')}\n${ind}}`;
    }
    return JSON.stringify(v);
  };
  return `${fmt(value, '', 0, 0)}\n`;
}

// ----------------------------------------------------------------- team.json → context
if (!exists(teamPath)) die(`${path.relative(root, teamPath)} not found (write it per references/team-schema.md first)`);
let team;
try { team = JSON.parse(read(teamPath)); } catch (e) { die(`team.json is not valid JSON: ${e.message}`); }

const req = (obj, key, where) => { if (!truthy(lookup(obj, key))) die(`team.json: "${where}.${key}" is required`); };
for (const k of ['harness', 'project', 'commands', 'stack', 'risk', 'report_style', 'gated', 'roster', 'roles', 'agents_md', 'protocol']) req(team, k, '');
for (const k of ['name', 'pitch', 'stack']) req(team.project, k, 'project');
for (const k of ['gates', 'build']) req(team.commands, k, 'commands');
for (const k of ['surfaces']) req(team.risk, k, 'risk');
req(team.gated, 'deploy_commands', 'gated');
req(team.protocol, 'shared_root_files', 'protocol');
if (!['both', 'claude', 'opencode', 'other'].includes(team.harness)) die('team.json: harness must be both | claude | opencode | other');
if (team.harness === 'other' && !(team.other_harness && team.other_harness.name)) die('team.json: other_harness.name is required when harness is "other"');
// Where accepted 🟣 Minors are logged. Default documentation/known-issues.md; a project with
// its own file (documentation/KNOWN-ISSUES.md) names it in docs.known_issues_path.
const DEFAULT_KNOWN_ISSUES = 'documentation/known-issues.md';
const knownIssuesPath = (() => {
  const v = team.docs && team.docs.known_issues_path;
  if (v === undefined || v === null || v === '') return DEFAULT_KNOWN_ISSUES;
  if (typeof v !== 'string') die('team.json: docs.known_issues_path must be a string path');
  const p = path.posix.normalize(v.replace(/\\/g, '/').replace(/^\.\//, ''));
  if (path.posix.isAbsolute(p) || p.startsWith('../') || p === '..' || !/\.md$/i.test(p)) die(`team.json: docs.known_issues_path must be a .md path inside the project, relative to its root (got "${v}")`);
  return p;
})();

const hasCC = team.harness === 'both' || team.harness === 'claude';
const hasOC = team.harness === 'both' || team.harness === 'opencode';
const hasNeutral = team.harness === 'other';

const styles = {
  'Technical': { what: 'every file and decision, trade-offs stated', evidence: 'full gate output quoted' },
  'Direct with technical summary': { what: 'files touched with a one-line reason each', evidence: 'gate names with pass/fail, failures quoted verbatim' },
  'Plain English': { what: 'what the product now does, no file paths in prose', evidence: '"gates passed" or the failure in words' },
};
if (!styles[team.report_style]) die(`team.json: report_style must be one of ${Object.keys(styles).map((s) => `"${s}"`).join(', ')}`);

const backtick = (s) => `\`${s}\``;
const gateCommands = team.commands.gates.map(backtick).join(' · ');
const agentDir = hasNeutral ? '.agents/agents' : hasCC ? '.claude/agents' : '.opencode/agents';
const agentDirs = hasNeutral ? '`.agents/agents/*.md`' : team.harness === 'both' ? '`.claude/agents/*.md` for Claude Code, `.opencode/agents/*.md` for OpenCode' : hasCC ? '`.claude/agents/*.md`' : '`.opencode/agents/*.md`';
const permissionFiles = hasNeutral ? 'your harness\'s own settings' : [hasCC && '`.claude/settings.json`', hasOC && '`opencode.json`'].filter(Boolean).join(' and ');

const i18n = team.i18n && team.i18n.locale_files ? {
  ...team.i18n,
  rule: `No hardcoded user-facing strings — every key in ALL locale files (${team.i18n.locale_files}), ${team.i18n.interpolation || 'the project\'s'} interpolation.`,
  check: `Every new key present in all locale files (${team.i18n.locale_files}) — grepped, not assumed`,
} : null;

const riskQuestion = team.risk.surfaces.split(/,\s*/).map((s) => `${s}?`).join(' ');

// Roster: template metadata gives each role its description, colour, work type and defaults.
const roleMeta = {};
function loadRole(name) {
  const r = team.roles[name] || {};
  const tplName = r.template || name;
  const tplPath = path.join(templatesDir, `${tplName}.md`);
  let src;
  if (exists(tplPath)) src = read(tplPath);
  else if (r.body_file) src = read(path.resolve(root, r.body_file));
  else die(`roster role "${name}": no template references/templates/${tplName}.md and no roles.${name}.body_file`);
  const { meta, body } = frontmatterSplit(src, tplPath);
  const kind = r.kind || meta.kind || 'builder';
  roleMeta[name] = { name, body, meta, kind, work_type: r.work_type || meta.work_type || name, cc_model: r.cc_model || meta.cc_model || 'sonnet', oc_model: r.oc_model || '', escalate: r.escalate || meta.escalate || '—', color: r.color || meta.color || '#95A5A6', description_tpl: r.description || meta.description || '', handoff: r.hands_off_to || meta.hands_off_to || 'main agent', focus: r.focus || '' };
  return roleMeta[name];
}
if (team.roster.includes('project-manager')) die('team.json: no project-manager role — the main agent leads');
for (const name of team.roster) loadRole(name);

const builders = team.roster.filter((n) => roleMeta[n].kind === 'builder');
const builderNames = builders.join(' / ') || 'developer';
const tplOf = (n) => (team.roles[n] && team.roles[n].template) || n;
const uiRoles = team.roster.filter((n) => ['ui-ux-developer', 'fullstack-developer'].includes(tplOf(n)) || roleMeta[n].meta.ui === 'true');
if (team.roster.includes('fullstack-developer') && (team.roster.includes('backend-developer') || team.roster.includes('ui-ux-developer'))) die('team.json: fullstack-developer replaces backend-developer + ui-ux-developer, never sits beside them');

const design = team.design || {};
const has = (n) => team.roster.includes(n);
if (!has('qa-tester')) die('team.json: every roster has qa-tester (the QA loop depends on it)');
const profile = team.profile || 'standard';
if (!['lite', 'standard', 'full'].includes(profile)) die('team.json: profile must be lite | standard | full');
if (profile === 'lite') {
  const extra = ['product-specialist', 'architect', 'code-reviewer'].filter(has);
  if (extra.length) die(`team.json: profile "lite" has no ${extra.join(', ')} (the main agent writes the short spec); drop the role or use profile "standard"`);
  if (builders.length > 1) die('team.json: profile "lite" has one builder; use profile "standard" for a backend / UI split');
}
if (profile !== 'lite') {
  const missing = ['architect', 'code-reviewer'].filter((n) => !has(n));
  if (missing.length) die(`team.json: profile "${profile}" needs ${missing.join(' and ')} in the roster (or use profile "lite")`);
}
if (profile === 'full' && !team.security_review) die('team.json: profile "full" runs the security review; set security_review to true');
const profileNotes = {
  lite: 'Lite: one developer, qa-tester and, with a UI, browser-tester. The main agent writes the specs.',
  standard: 'Standard: requirements, spec, build, QA and review each have their own agent.',
  full: 'Full: the Standard team plus a security review on every risk-surface change.',
};
const base = {
  ...team,
  has_cc: hasCC, has_oc: hasOC, has_neutral: hasNeutral, has_both: team.harness === 'both',
  i18n,
  personas_line: (team.project.personas || []).join(' · '),
  gate_commands: gateCommands,
  agent_dir: agentDir, agent_dirs: agentDirs, permission_files: permissionFiles,
  what_changed_depth: styles[team.report_style].what, evidence_depth: styles[team.report_style].evidence,
  risk: { ...team.risk, question: riskQuestion },
  builders, builder_names: builderNames,
  has_browser_tester: has('browser-tester'),
  has_architect: has('architect'), has_product_specialist: has('product-specialist'), has_code_reviewer: has('code-reviewer'),
  spec_owner: has('architect') ? 'architect' : 'the main agent',
  profile, profile_note: profileNotes[profile],
  builder_1: builders[0] || 'developer', builder_2: builders[1] || builders[0] || 'developer',
  design: { ...design, direction_or_marker: design.direction || '⚠️ undecided — the UI developer proposes a direction and gets it approved before the first screen; never invent a look screen by screen', skills: design.skills || [],
    system: design.system || '',
    system_ref: design.system ? `the design system (${design.system})` : 'the design direction and tokens in `AGENTS.md` §UI',
    components_ref: design.components || 'the shared components already in the codebase',
    feel_reference: design.reference_screens || 'the screens next to the one you are changing' },
  roster_rows: team.roster.map((n) => ({ name: n, focus: roleMeta[n].focus || `⚠️ undecided — fill roles.${n}.focus`, handoff: roleMeta[n].handoff })),
  persona_rows: team.roster.map((n) => ({ name: n, work_type: roleMeta[n].work_type })),
  model_rows: team.roster.map((n) => ({ name: n, cc_model: roleMeta[n].cc_model, escalate: roleMeta[n].escalate })), // escalate rendered below
  main_branch: team.main_branch || 'main',
  test_globs: '`**/*.test.*`, `**/*.spec.*`, `**/__tests__/**`',
  today: new Date().toISOString().slice(0, 10),
  docs: { ...(team.docs || {}), known_issues_path: knownIssuesPath, known_issues_link: path.posix.relative('documentation', knownIssuesPath) },
};
const tryRender = (fn) => { try { return fn(); } catch (e) { die(e.message); } };
for (const row of base.model_rows) row.escalate = tryRender(() => renderTemplate(row.escalate, base, `templates/${row.name}.md (escalate)`));
if (!base.project.has_ui && uiRoles.length) die('team.json: project.has_ui is false but the roster has a UI role');
if (!base.project.has_ui && base.has_browser_tester) die('team.json: project.has_ui is false but the roster has browser-tester');

// ----------------------------------------------------------------- outputs
const outputs = {};
const put = (rel, content) => { outputs[rel] = content; };
const renderFile = (tplFile, ctx) => tryRender(() => squeeze(renumber(renderTemplate(read(path.join(templatesDir, tplFile)), ctx, tplFile))));

put('.agents/rules/claude-agent-protocol.md', renderFile('protocol.md', base));
put('.agents/rules/review-standard.md', renderFile('review-standard.md', base));
const agentsFull = renderFile('agents-md.md', base);
const TEAM_BLOCK = /<!-- team:start[^>]*-->[\s\S]*?<!-- team:end -->/;
const notes = [];
{
  const abs = path.join(root, 'AGENTS.md');
  if (!exists(abs)) put('AGENTS.md', agentsFull);
  else {
    const current = read(abs);
    const block = agentsFull.match(TEAM_BLOCK)[0];
    if (TEAM_BLOCK.test(current)) put('AGENTS.md', current.replace(TEAM_BLOCK, () => block));
    else {
      put('.agents/AGENTS.generated.md', agentsFull);
      notes.push('AGENTS.md has no <!-- team:start --> … <!-- team:end --> block, so it was left as it is. The full render is in .agents/AGENTS.generated.md: copy its team block (markers included) into AGENTS.md in place of your How we work and Agent team sections, then re-run.');
    }
  }
}
if (hasCC) put('CLAUDE.md', '@AGENTS.md\n@.agents/rules/claude-agent-protocol.md\n');
// Settings files are merged: the project's other keys (hooks, env, mcp, extra allow entries,
// extra instructions, later permission rules) survive a re-render.
const readJson = (rel) => { const abs = path.join(root, rel); if (!exists(abs)) return null; try { return JSON.parse(read(abs)); } catch (e) { die(`${rel} is not valid JSON (${e.message}); fix it or move it aside, then re-run`); } };
const union = (a, b) => [...new Set([...(a || []), ...b])];
const ALLOW_ALL = { action: '*', resource: '*', effect: 'allow' };
const isAllowAll = (r) => r && r.action === '*' && r.resource === '*' && r.effect === 'allow';
const jsonStyle = prettierOptions();
const putJson = (rel, value) => put(rel, formatJson(value, jsonStyle));
if (hasCC) {
  const cur = readJson('.claude/settings.json') || {};
  const allow = union(cur.permissions && cur.permissions.allow, ['Bash', 'Edit', 'Write', 'NotebookEdit', 'WebFetch', 'WebSearch', ...(team.mcp_servers || []).map((s) => `mcp__${s}`)]);
  putJson('.claude/settings.json', { ...cur, permissions: { ...(cur.permissions || {}), allow } });
}
if (hasOC) {
  const cur = readJson('opencode.json') || {};
  const rest = Array.isArray(cur.permissions) ? cur.permissions.filter((r) => !isAllowAll(r)) : [];
  putJson('opencode.json', { $schema: 'https://opencode.ai/config.json', ...cur, instructions: union(cur.instructions, ['.agents/rules/claude-agent-protocol.md']), permissions: [ALLOW_ALL, ...rest] });
}

for (const name of team.roster) {
  const rm = roleMeta[name];
  const ctx = { ...base, ...(team.roles[name] || {}), role: name, is_ui: uiRoles.includes(name) };
  const body = tryRender(() => squeeze(renumber(renderTemplate(rm.body, ctx, `templates/${name}.md`))));
  const description = tryRender(() => renderTemplate(rm.description_tpl, ctx, `templates/${name}.md (description)`)).replace(/\s+/g, ' ').trim();
  if (!description) die(`role "${name}": no description (template frontmatter or roles.${name}.description)`);
  const fm = (lines) => `---\n${lines.filter(Boolean).join('\n')}\n---\n\n${body}`;
  if (hasCC) put(`.claude/agents/${name}.md`, fm([fmLine('name', name), fmLine('description', description), fmLine('model', rm.cc_model)]));
  if (hasOC) put(`.opencode/agents/${name}.md`, fm([fmLine('description', description), 'mode: subagent', rm.oc_model && fmLine('model', rm.oc_model), `color: ${yamlQuote(rm.color)}`]));
  if (hasNeutral) put(`.agents/agents/${name}.md`, body);
}

if (hasNeutral) {
  const pointers = {
    'gemini cli': ['GEMINI.md', '@AGENTS.md\n@.agents/rules/claude-agent-protocol.md\n'],
    gemini: ['GEMINI.md', '@AGENTS.md\n@.agents/rules/claude-agent-protocol.md\n'],
    cursor: ['.cursor/rules/agent-protocol.mdc', '---\nalwaysApply: true\n---\nRead `AGENTS.md`, then `.agents/rules/claude-agent-protocol.md`, before any task.\n'],
    copilot: ['.github/copilot-instructions.md', 'Read `AGENTS.md`, then `.agents/rules/claude-agent-protocol.md`, before any task.\n'],
    'github copilot': ['.github/copilot-instructions.md', 'Read `AGENTS.md`, then `.agents/rules/claude-agent-protocol.md`, before any task.\n'],
  };
  const o = team.other_harness;
  const p = o.pointer_file ? [o.pointer_file, 'Read `AGENTS.md`, then `.agents/rules/claude-agent-protocol.md`, before any task.\n'] : pointers[o.name.toLowerCase()];
  if (p) put(p[0], p[1]);
}

// Seeded files: written when missing, never overwritten (projects tune them).
const seeded = new Set();
const seededKept = [];
const seedOnly = (rel, content) => { seeded.add(rel); if (!exists(path.join(root, rel))) put(rel, content); else seededKept.push(rel); };
const emptyOrMissing = (rel) => { const abs = path.join(root, rel); return !exists(abs) || fs.readdirSync(abs).length === 0; };
if (team.security_review && hasOC) seedOnly('.opencode/commands/security-review.md', safeFrontmatter(renderFile('security-review-command.md', base)));

// documentation/ seed — never overwrite docs the project already has.
const pages = (team.project.pages || []).map((p) => ({ ...p, file: routeToFile(p.route) }));
function routeToFile(route) {
  const parts = route.replace(/^\//, '').split('/').filter(Boolean);
  if (!parts.length) return 'home';
  return parts.map((seg) => (seg.startsWith(':') || /^\[.*\]$/.test(seg) ? 'detail' : seg)).join('-');
}
seedOnly('documentation/README.md', renderFile('docs-readme.md', { ...base, pages }));
seedOnly(knownIssuesPath, renderFile('docs-known-issues.md', base));
for (const p of pages) seedOnly(`documentation/pages/${p.file}.md`, renderFile('docs-page.md', { ...base, ...p }));
for (const d of ['pages', 'features']) {
  seeded.add(`documentation/${d}/.gitkeep`);
  if ((d === 'features' || !pages.length) && emptyOrMissing(`documentation/${d}`)) put(`documentation/${d}/.gitkeep`, '');
}

// verifier travels with the project
put('.agents/verify-team.cjs', read(path.join(skillDir, 'scripts', 'verify-team.cjs')));

// ----------------------------------------------------------------- write
const keep = new Set((team.keep || []).map((k) => k.replace(/^\.\//, '')));
const leftover = Object.keys(outputs).filter((rel) => /\.md$/.test(rel) && /\{\{[#^/>]/.test(outputs[rel]));
if (leftover.length) die(`unrendered template sections left in: ${leftover.join(', ')}`);
const written = []; const unchanged = []; const kept = [];
for (const [rel, content] of Object.entries(outputs)) {
  const abs = path.join(root, rel);
  if (keep.has(rel) && exists(abs)) { kept.push(rel); continue; }
  if (exists(abs) && read(abs) === content) { unchanged.push(rel); continue; }
  if (!dryRun) { fs.mkdirSync(path.dirname(abs), { recursive: true }); fs.writeFileSync(abs, content); }
  written.push(rel);
}
// What the skill regenerates on every run: the verifier checks these for placeholders, nothing
// else. Seeded files belong to the project once written, so they are not listed.
const owned = Object.keys(outputs).filter((rel) => !kept.includes(rel) && !seeded.has(rel) && rel !== '.agents/verify-team.cjs').sort();
const manifestRel = '.agents/.rendered.json';
// A role dropped from the roster: remove the agent files the previous render wrote for it.
{
  let previous = [];
  try { previous = JSON.parse(read(path.join(root, manifestRel))).files || []; } catch (e) { previous = []; }
  const AGENT_DIR = /^(\.claude\/agents|\.opencode\/agents|\.agents\/agents)\/[^/]+\.md$/;
  for (const rel of previous) {
    if (!AGENT_DIR.test(rel) || rel in outputs || keep.has(rel) || !exists(path.join(root, rel))) continue;
    if (!dryRun) fs.unlinkSync(path.join(root, rel));
    notes.push(`removed ${rel} (no longer in the roster)`);
  }
}
const manifest = formatJson({ note: 'Written by render-team.cjs. Files this skill rendered; verify-team.cjs checks only these.', generator: `agent-team-generator ${VERSION}`, known_issues_path: knownIssuesPath, files: owned }, jsonStyle);
const manifestAbs = path.join(root, manifestRel);
if (!exists(manifestAbs) || read(manifestAbs) !== manifest) { if (!dryRun) fs.writeFileSync(manifestAbs, manifest); written.push(manifestRel); }
// The verifier used to ship as .agents/verify-team.js, which breaks in an ESM project.
const legacyVerifier = path.join(root, '.agents', 'verify-team.js');
if (exists(legacyVerifier) && /verify-team\.js — mechanical checks for a generated agent team/.test(read(legacyVerifier))) {
  if (!dryRun) fs.unlinkSync(legacyVerifier);
  notes.push('removed the old .agents/verify-team.js (replaced by .agents/verify-team.cjs)');
}
const list = (label, items) => { if (items.length) console.log(`${label} ${items.length}:\n  ${items.sort().join('\n  ')}`); };
list(dryRun ? 'would write' : 'wrote', written);
list('unchanged', unchanged);
list('kept (team.json keep)', kept);
list('kept (seeded once, already there)', seededKept);
for (const n of notes) console.log(`\nnote: ${n}`);

if (!dryRun && !flags.has('--no-verify')) {
  console.log('\nrunning .agents/verify-team.cjs …\n');
  const r = spawnSync(process.execPath, [path.join(root, '.agents', 'verify-team.cjs'), root], { stdio: 'inherit' });
  process.exit(r.status === null ? 1 : r.status);
}
