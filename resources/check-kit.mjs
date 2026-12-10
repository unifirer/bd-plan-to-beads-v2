#!/usr/bin/env node
// Static consistency check for the bd:plan-to-beads-v2 files: SKILL.md, the orchestration
// kit, and SELFTEST.md. It needs no bd, no network, and no packages.
//
//   node resources/check-kit.mjs [skill-folder] [--live]
//
// The folder holds SKILL.md and resources/ (or all three files side by side) and defaults
// to the folder above this script. Exit code: 0 when nothing FAILs, 1 when something does.
// WARN means a check could not find the text it reads, so edit the check, not the skill.
//
// --live also starts every PowerShell it finds (pwsh, powershell) and makes it evaluate the
// kit's literal rules, hand them to a native program (node), and run the kit's source audit
// on SELFTEST's baseline manifest. It still needs no bd, no network, and no packages; it
// writes only to a temp folder that it removes. A FAIL there is a finding about that shell.

import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const live = args.includes('--live');
const root = resolve(args.find((a) => !a.startsWith('--')) ?? join(dirname(fileURLToPath(import.meta.url)), '..'));

const boms = [];
function read(name) {
  for (const p of [join(root, 'resources', name), join(root, name)]) {
    if (existsSync(p)) {
      const raw = readFileSync(p);
      if (raw[0] === 0xef && raw[1] === 0xbb && raw[2] === 0xbf) boms.push(name);
      return raw.toString('utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
    }
  }
  console.error(`Cannot find ${name} in ${root} or ${join(root, 'resources')}`);
  process.exit(2);
}

const skill = read('SKILL.md');
const kit = read('PLAN_TO_BEADS_ORCHESTRATION.md');
const selftest = read('SELFTEST.md');

const results = [];
const check = (name, ok, detail = '') => results.push({ name, level: ok ? 'PASS' : 'FAIL', detail });
const warn = (name, detail) => results.push({ name, level: 'WARN', detail });
const list = (items) => [...items].sort().join(', ') || '(none)';

// --- 0. Files: no byte-order mark (Windows PowerShell 5.1 and some editors write one), and SKILL.md stays lean.
check('no file starts with a byte-order mark (frontmatter has to begin at the first byte)',
  boms.length === 0, `${list(boms)}: save as UTF-8 without BOM`);
// A newline-terminated file splits into a phantom empty last element; drop it so the
// count is the number of lines a reader sees (a 499-line file must not report 500).
const skillLines = skill.replace(/\n+$/, '').split('\n').length;
check('SKILL.md stays under 500 lines (move detail into the kit instead)', skillLines < 500, `${skillLines} lines`);

// --- Kit structure: sections by '## ' heading, and the fenced prompt in the Preamble and T1-T7.
const sections = new Map();
let heading = null;
for (const line of kit.split('\n')) {
  const m = line.match(/^## (.+)$/);
  if (m) { heading = m[1]; sections.set(heading, []); } else if (heading) sections.get(heading).push(line);
}
const fenced = (lines) => {
  const out = [];
  let inside = false;
  for (const line of lines) {
    if (line.startsWith('```')) { inside = !inside; continue; }
    if (inside) out.push(line);
  }
  return out.join('\n');
};
const prompts = new Map();
for (const [title, lines] of sections) {
  const id = title.startsWith('Preamble') ? 'Preamble' : title.match(/^(T[1-7]) - /)?.[1];
  if (id) prompts.set(id, fenced(lines));
}
const expectedIds = ['Preamble', 'T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
check('the kit has a Preamble and templates T1-T7, each with a fenced prompt',
  expectedIds.every((id) => prompts.get(id)), `found: ${[...prompts.keys()].join(', ')}`);

// --- 1. Kit revision.
const revisions = {
  'SKILL.md': skill.match(/\*\*kit revision (\S+?)\*\*/i)?.[1],
  kit: kit.match(/^Kit revision: (\S+)\s*$/m)?.[1],
  'SELFTEST.md': selftest.match(/kit revision (\d{4}-\d{2}-\d{2}\.\d+)/i)?.[1],
};
const revValues = Object.values(revisions);
check('the kit revision is the same in SKILL.md, the kit, and SELFTEST.md',
  revValues.every(Boolean) && new Set(revValues).size === 1, JSON.stringify(revisions));
check('the kit revision has the form YYYY-MM-DD.N', revValues.every((v) => /^\d{4}-\d{2}-\d{2}\.\d+$/.test(v ?? '')));
{
  // F1 guard: the SELFTEST introduction must not present a stale revision or
  // a volatile pass count as current. Scope is the introduction only (before
  // the first `## ` heading after the title block); historical Reference-runs
  // mentions of old revisions below that line stay allowed.
  const introEnd = selftest.indexOf('\n## ', 10);
  const intro = introEnd === -1 ? selftest : selftest.slice(0, introEnd);
  const introRevs = [...intro.matchAll(/\d{4}-\d{2}-\d{2}\.\d+/g)].map((m) => m[0]);
  const currentRev = revValues[0];
  check('the SELFTEST introduction names only the current kit revision (no stale prose count/revision)',
    introRevs.length === 1 && introRevs[0] === currentRev && !/72 of 72/.test(intro),
    `intro revisions=${JSON.stringify(introRevs)} current=${currentRev}`);
}

// --- 2. Placeholders: used in prompts, declared in the table, and who uses them.
const PLACEHOLDER = /\{\{([A-Z][A-Z0-9_]*)\}\}/g;
const usedIn = new Map();
for (const [id, text] of prompts) {
  for (const m of text.matchAll(PLACEHOLDER)) {
    if (!usedIn.has(m[1])) usedIn.set(m[1], new Set());
    usedIn.get(m[1]).add(id);
  }
}
const declared = new Map();
const coordinatorOnly = new Set();
for (const line of sections.get('Placeholders') ?? []) {
  if (!line.startsWith('|')) continue;
  const cells = line.split('|').slice(1, -1).map((c) => c.trim());
  const names = [...(cells[0] ?? '').matchAll(PLACEHOLDER)].map((m) => m[1]);
  if (!names.length) continue;
  const users = new Set([...(cells[1] ?? '').matchAll(/\bT[1-7]\b/g)].map((m) => m[0]));
  if (/Preamble/.test(cells[1] ?? '')) users.add('Preamble');
  for (const n of names) {
    declared.set(n, users);
    if (users.size === 0 && /coordinator/i.test(cells[1] ?? '')) coordinatorOnly.add(n);
  }
}
const undeclared = [...usedIn.keys()].filter((n) => !declared.has(n));
const unused = [...declared.keys()].filter((n) => !usedIn.has(n) && !coordinatorOnly.has(n));
const mismatched = [...declared]
  .filter(([n, users]) => usedIn.has(n) && list(users) !== list(usedIn.get(n)))
  .map(([n, users]) => `${n}: table says ${list(users)}, prompts use ${list(usedIn.get(n))}`);
check('every placeholder used in a prompt is in the placeholder table', undeclared.length === 0, list(undeclared));
check('every placeholder in the table is used by some prompt', unused.length === 0, list(unused));
check('the table\'s "Used by" column matches the prompts', mismatched.length === 0, mismatched.join('; '));

// --- 3. What SKILL.md tells the coordinator to fill, against what each prompt contains.
const namesIn = (s) => new Set([...s.matchAll(/`([A-Z][A-Z0-9_]*)`/g)].map((m) => m[1]));
const placeholdersOf = (id) => new Set([...(prompts.get(id) ?? '').matchAll(PLACEHOLDER)].map((m) => m[1]));
const bullet = (text, prefix) => {
  const lines = text.split('\n');
  const i = lines.findIndex((l) => l.startsWith(prefix));
  if (i < 0) return null;
  const out = [lines[i]];
  for (let j = i + 1; j < lines.length && /^ {2,}\S/.test(lines[j]); j++) out.push(lines[j]);
  return out.join(' ');
};
const sentence = (re) => skill.match(re)?.[1];
const fills = [
  ['T1', sentence(/Dispatch T1 \(([^)]*)\)/), placeholdersOf('T1')],
  ['T3', sentence(/Fill ((?:`[A-Z][A-Z0-9_]*`|,|\s|and)+)\./), placeholdersOf('T3')],
  ['T4', sentence(/Dispatch T4 with ((?:`[A-Z][A-Z0-9_]*`|,|\s|and)+)\./), placeholdersOf('T4')],
  ['T5', bullet(skill, '- T5:'), placeholdersOf('T5')],
  ['T6', bullet(skill, '- T6:'), placeholdersOf('T6')],
  ['T7', bullet(skill, '- T7:'), placeholdersOf('T7')],
];
for (const [id, text, expected] of fills) {
  if (!text) { check(`SKILL.md names the placeholders for ${id}`, false, 'could not find the sentence or bullet (extraction must not pass vacuously)'); continue; }
  const named = namesIn(text);
  check(`SKILL.md names exactly the placeholders ${id}'s prompt needs`,
    list(named) === list(expected), `SKILL.md: ${list(named)}; kit: ${list(expected)}`);
}

// The Preamble's own placeholders are the same in every prompt, so SKILL.md names them once for all agents,
// and the Preamble has to pin bd to the one executable the coordinator checked.
const preamblePlaceholders = placeholdersOf('Preamble');
const unnamed = [...preamblePlaceholders].filter((n) => !skill.includes(`\`${n}\``));
check('SKILL.md names the Preamble\'s own placeholders', preamblePlaceholders.size > 0 && unnamed.length === 0,
  `Preamble has ${list(preamblePlaceholders)}; SKILL.md lacks ${list(unnamed)}`);
check('the Preamble pins bd with Set-Alias to {{BD_PATH_PS}}',
  /Set-Alias -Name bd -Value \{\{BD_PATH_PS\}\} -Scope Global/.test(prompts.get('Preamble') ?? ''));

// bd finds its database from the process's working directory, so every agent has to be sent to the workspace,
// and has to stop when its own `bd where` disagrees with the database Wave 0 checked (R10).
const preamble = (prompts.get('Preamble') ?? '').replace(/\s+/g, ' ');
const enterAt = preamble.search(/Set-Location -LiteralPath \{\{WORKSPACE_PS\}\}/);
const aliasAt = preamble.search(/Set-Alias -Name bd -Value \{\{BD_PATH_PS\}\} -Scope Global/);
check('the Preamble enters the workspace with Set-Location before it pins bd', enterAt >= 0 && aliasAt > enterAt,
  `Set-Location at ${enterAt}, Set-Alias at ${aliasAt}`);
check('the Preamble has every agent compare `bd where` with {{DB_ROOT}}',
  /run `bd where` once/.test(preamble) && /equal \{\{DB_ROOT\}\}/.test(preamble));
const r10Reasons = ['wrong database', 'could not enter the workspace', 'could not select bd'];
const r10At = kit.indexOf('- **R10');
const r10Text = r10At < 0 ? '' : kit.slice(r10At).replace(/\s+/g, ' ');
const reasonGaps = r10Reasons.filter((r) => !preamble.includes(`STATUS: FAILED | ${r}`) || !r10Text.includes(r));
check('each FAILED reason that R10 covers is one the Preamble tells agents to return', r10At >= 0 && reasonGaps.length === 0,
  r10At < 0 ? 'the kit has no R10' : `not in both the Preamble and R10: ${list(reasonGaps)}`);
const skillFlat = skill.replace(/\s+/g, ' ');
const skillGaps = r10Reasons.filter((r) => !skillFlat.includes(r));
check('SKILL.md names the FAILED reasons that R10 covers', skillGaps.length === 0, list(skillGaps));

// The coordinator's own shell runs the same three lines as every agent (UTF-8, the workspace, the bd alias): SKILL.md's
// Wave 0 block has to repeat the Preamble's lines exactly, or the coordinator misreads curly quotes at G3 (it once did).
const trimmedLines = (text) => text.split('\n').map((l) => l.trim());
const preambleLinesTrimmed = trimmedLines(prompts.get('Preamble') ?? '');
const skillLinesTrimmed = trimmedLines(skill);
const shellLineGaps = [
  /^\[Console\]::OutputEncoding = .*UTF8$/,
  /^Set-Location -LiteralPath \{\{WORKSPACE_PS\}\}$/,
  /^Set-Alias -Name bd -Value \{\{BD_PATH_PS\}\} -Scope Global$/,
].filter((re) => {
  const line = preambleLinesTrimmed.find((l) => re.test(l));
  return !line || !skillLinesTrimmed.includes(line);
}).map(String);
check('SKILL.md gives the coordinator the Preamble\'s three shell lines (UTF-8, Set-Location, Set-Alias) word for word',
  shellLineGaps.length === 0, `missing from SKILL.md or from the Preamble: ${shellLineGaps.join(', ')}`);

// Get-Command lists every bd on PATH, so a machine with two builds returns an array: BD_PATH has to be the first entry.
const placeholderRow = (sections.get('Placeholders') ?? []).find((l) => l.startsWith('| `{{BD_PATH_PS}}`')) ?? '';
check('SKILL.md and the kit take the first Get-Command match as BD_PATH, never the whole list',
  /@\(Get-Command bd -CommandType Application/.test(skill) && /first entry/.test(skillFlat) && /first entry/.test(placeholderRow) && /\[0\]\.Source/.test(skill),
  'SKILL.md needs `@(Get-Command bd -CommandType Application ...)` and "first entry", and the {{BD_PATH_PS}} row needs "first entry"');

// --- 4. References to rules, templates, and kit sections.
const definedR = new Set([...kit.matchAll(/^- \*\*R(\d+)\b/gm)].map((m) => m[1]));
const definedT = new Set([...kit.matchAll(/^## T(\d) - /gm)].map((m) => m[1]));
check('the kit defines recovery rules R1..Rn without gaps',
  definedR.size > 0 && [...definedR].every((n, i) => Number(n) === i + 1), list(definedR));
const headerR = kit.match(/recovery rules R1-R(\d+)/)?.[1];
if (!headerR) check('the kit header names the number of recovery rules', false, 'found no "recovery rules R1-Rn" phrase (extraction must not pass vacuously)');
else check('the kit header names the same number of recovery rules as the kit defines',
  Number(headerR) === definedR.size, `header says R1-R${headerR}; the kit defines ${definedR.size}`);
const dangling = [];
for (const [file, text] of [['SKILL.md', skill], ['kit', kit], ['SELFTEST.md', selftest]]) {
  for (const m of text.matchAll(/\bR(\d+)\b/g)) if (!definedR.has(m[1])) dangling.push(`${file}: R${m[1]}`);
  for (const m of text.matchAll(/\bT([1-9])\b/g)) if (!definedT.has(m[1])) dangling.push(`${file}: T${m[1]}`);
}
check('every R and T reference in the three files points at something the kit defines',
  dangling.length === 0, list(new Set(dangling)));
const preambleRules = new Set([...(prompts.get('Preamble') ?? '').matchAll(/^(\d+)\. /gm)].map((m) => m[1]));
const badRules = [];
for (const [file, text] of [['SKILL.md', skill], ['kit', kit], ['SELFTEST.md', selftest]]) {
  for (const m of text.matchAll(/preamble rule (\d+)\b/gi)) if (!preambleRules.has(m[1])) badRules.push(`${file}: preamble rule ${m[1]}`);
  for (const m of text.matchAll(/\brule (\d+) of the preamble\b/gi)) if (!preambleRules.has(m[1])) badRules.push(`${file}: rule ${m[1]} of the preamble`);
}
check('every "preamble rule N" reference points at a numbered rule in the Preamble',
  preambleRules.size > 0 && badRules.length === 0, list(new Set(badRules)) || 'the Preamble has no numbered rules');
const nonAscii = [];
for (const [id, text] of prompts) {
  text.split('\n').forEach((line, i) => {
    const m = line.match(/[^\x00-\x7f]/u);
    if (m) nonAscii.push(`${id} line ${i + 1}: U+${m[0].codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`);
  });
}
check('the Preamble and T1-T7 prompts are plain ASCII (non-ASCII text can reach an agent or a shell as mojibake)',
  nonAscii.length === 0, nonAscii.join('; '));
const headings = [...sections.keys()].map((h) => h.toLowerCase());
const cited = new Set();
for (const m of skillFlat.matchAll(/\(kit, ([^)]+)\)/g)) for (const part of m[1].split(';')) cited.add(part.trim());
for (const m of skillFlat.matchAll(/kit's "([^"]+)"/g)) cited.add(m[1].trim());
const absent = [...cited].filter((c) => !headings.some((h) => h.startsWith(c.toLowerCase())));
check('the kit sections that SKILL.md cites exist', cited.size > 0 && absent.length === 0, list(absent) || 'no citations found');

// --- 5. Agent totals.
const wrong = [];
let seen = 0;
for (const m of selftest.matchAll(/(\d+) agents \(([\d +]+?)[,)]/g)) {
  seen++;
  const sum = m[2].split('+').map((s) => Number(s.trim())).reduce((a, b) => a + b, 0);
  if (sum !== Number(m[1])) wrong.push(`${m[1]} agents but ${m[2].trim()} = ${sum}`);
}
for (const m of selftest.matchAll(/(\d+) agents, ([\d +]+?)[,)]/g)) {
  seen++;
  const sum = m[2].split('+').map((s) => Number(s.trim())).reduce((a, b) => a + b, 0);
  if (sum !== Number(m[1])) wrong.push(`${m[1]} agents but ${m[2].trim()} = ${sum}`);
}
if (seen === 0) check('SELFTEST agent totals add up', false, 'found no "<n> agents (a + b + c)" expressions (extraction must not pass vacuously)');
else check('SELFTEST agent totals add up', wrong.length === 0, wrong.join('; '));
check('SKILL.md gives the agent total for N phases and for N = 1', skill.includes('2 + N + 1 + 3') && skill.includes('2 + N + 3'));

// --- 6. SKILL.md frontmatter, and the recovery rules it has to cite.
const front = skill.match(/^---\n([\s\S]*?)\n---/)?.[1] ?? '';
const frontName = front.match(/^name: (.+)$/m)?.[1];
const frontDescription = front.match(/^description: (.+)$/m)?.[1];
check('SKILL.md has a name and a description of at most 1024 characters',
  Boolean(frontName && frontDescription) && frontDescription.length <= 1024,
  `name: ${frontName ?? '(none)'}; description: ${frontDescription?.length ?? 0} characters`);
const uncited = [...definedR].filter((n) => !new RegExp(`\\bR${n}\\b`).test(skill));
check('SKILL.md cites every recovery rule the kit defines', uncited.length === 0, uncited.map((n) => `R${n}`).join(', '));

// --- 7. The PowerShell-literal rules, run on the kit's own examples and on SELFTEST's values.
const CURLY = new Set([0x2018, 0x2019, 0x201a, 0x201b]);
const psLiteral = (text) => {
  let out = "'";
  let spliced = false;
  for (let i = 0; i < text.length; i++) {
    const cp = text.charCodeAt(i);
    if (cp === 0x27) out += "''";
    else if (cp > 0x7f) { out += `' + [char]0x${cp.toString(16).toUpperCase()} + '`; spliced = true; }
    else out += text[i];
  }
  out += "'";
  return spliced ? `(${out})` : out;
};
const unwrap = (cell) => (/^`.+`$/.test(cell) ? cell.slice(1, -1) : null);
const tableCells = (line) => line.split('|').slice(1, -1).map((c) => c.trim());

const kitRows = [];
for (const line of sections.get('PowerShell literals (coordinator side)') ?? []) {
  if (!line.startsWith('|')) continue;
  const [text, value] = tableCells(line).map(unwrap);
  if (text !== null && value !== null) kitRows.push([text, value]);
}
if (kitRows.length === 0) check('the kit\'s PowerShell-literal examples follow its rules', false, 'found no example rows (extraction must not pass vacuously)');
else {
  const bad = kitRows.filter(([text, value]) => psLiteral(text) !== value)
    .map(([text, value]) => `${text}: kit says ${value}, rules give ${psLiteral(text)}`);
  check('the kit\'s PowerShell-literal examples are what its rules produce', bad.length === 0, bad.join('; '));
}

const phaseRows = [...selftest.matchAll(/^\| (\d+) \| (.+?) \| (.+?) \|$/gm)].map((m) => ({ n: m[1], title: m[2], description: m[3] }));
const pasted = new Map([...selftest.matchAll(/^Phase (\d+) : (.+)\n\s+-d (.+)$/gm)].map((m) => [m[1], { title: m[2], description: m[3] }]));
if (phaseRows.length === 0 || pasted.size === 0) check('SELFTEST\'s phase values follow the literal rules', false, 'found no phase table or no "Phase n :" lines (extraction must not pass vacuously)');
else {
  const bad = [];
  for (const p of phaseRows) {
    const got = pasted.get(p.n);
    if (!got) { bad.push(`phase ${p.n}: no pasted values`); continue; }
    if (psLiteral(p.title) !== got.title) bad.push(`phase ${p.n} title: SELFTEST says ${got.title}, rules give ${psLiteral(p.title)}`);
    if (psLiteral(p.description) !== got.description) bad.push(`phase ${p.n} description: SELFTEST says ${got.description}, rules give ${psLiteral(p.description)}`);
  }
  check('SELFTEST\'s phase values are what the literal rules produce for its phase table', bad.length === 0, bad.join('; '));
}

const planName = selftest.match(/Plan name: `([^`]+)`/)?.[1];
const planSummary = selftest.match(/^Summary: `([^`]+)`/m)?.[1];
const planFiles = selftest.match(/^Files: (`[^`]+`(?:, `[^`]+`)*)\./m)?.[1]?.split(', ').map((f) => f.slice(1, -1));
const epicLine = selftest.match(/^Epic\s*: (.+)$/m)?.[1];
if (![planName, planSummary, planFiles, epicLine].every(Boolean)) check('SELFTEST\'s epic command follows the literal rules', false, 'could not find the plan name, summary, files, or Epic line (extraction must not pass vacuously)');
else {
  const expected = `bd create --title ${psLiteral(planName)} -t epic -p 1 -d ${psLiteral(`${planSummary} Files: ${planFiles.join(', ')}`)} --json`;
  check('SELFTEST\'s epic command is what the rules give for its plan', epicLine === expected, `SELFTEST: ${epicLine}; rules give: ${expected}`);
}

// --- 8. A value the agent must fill in cannot hide inside a quoted literal, as '<that path>' once did.
const hidden = [];
for (const [id, text] of prompts) for (const m of text.matchAll(/'<[^'<>\n]+>'/g)) hidden.push(`${id}: ${m[0]}`);
check('no prompt hides an unfilled <value> inside a quoted literal', hidden.length === 0, hidden.join('; '));

// --- 9. SELFTEST names the folder this script lives in.
const here = relative(root, fileURLToPath(import.meta.url)).split(sep).join('/');
const named = selftest.match(/`node ([\w./-]*check-kit\.mjs)`/)?.[1];
if (!named) check('SELFTEST.md names where check-kit.mjs lives', false, 'found no `node .../check-kit.mjs` command (extraction must not pass vacuously)');
else check('SELFTEST.md names the folder this script lives in', named === here, `SELFTEST.md says ${named}; the script is at ${here}`);

// --- 10. Receipts, the source audit, and the T1 wording that goes with them.
const bdAgents = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const dataLineOf = (id) => (prompts.get(id) ?? '').split('\n').find((l) => l.startsWith('DATA: '));
const noReceipt = bdAgents.filter((id) => !(dataLineOf(id) ?? '').startsWith('DATA: {"beads_dir": "'));
check('T2 to T7 return beads_dir as the first key of their DATA line', noReceipt.length === 0, list(noReceipt));
check('T1 never runs bd, so its prompt has no beads_dir', !/beads_dir/.test(prompts.get('T1') ?? ''));
check('the Preamble has every bd agent carry the .beads folder from bd where as beads_dir, and forbids a placeholder DATA line',
  /carry it as "beads_dir" \(rule 6\)/.test(preamble) && /starts with "beads_dir" \(rule 2\)/.test(preamble) && /never write a placeholder/.test(preamble));
const r1At = kit.indexOf('- **R1 (');
const r2At = kit.indexOf('- **R2 (');
const r1Text = r1At < 0 || r2At < 0 ? '' : kit.slice(r1At, r2At).replace(/\s+/g, ' ');
check('R1 covers a bd agent\'s result without beads_dir and a manifest that the source audit rejects',
  /beads_dir/.test(r1Text) && /source audit/.test(r1Text));
check('R10 covers a beads_dir whose parent is not DB_ROOT, and a T2 baseline from another database',
  /beads_dir/.test(r10Text) && /baseline/.test(r10Text));
check('Receipts routes a receiptless T2 with a foreign baseline to R10, checked before R1',
  /baseline catch is checked\s+first/.test(kit) && /is R10, checked before this rule/.test(r1Text));
check('the literals section says why no literal contains a double quote (sanitizing replaced it)',
  /Sanitizing already replaced every/.test(kit) && /no literal built from sanitized text contains one/.test(kit));
check('T3 ends FAILED with epic-not-found when bd cannot find its epic (coordinator decides wrong-database vs deleted epic)',
  /epic \{\{EPIC_ID\}\} not found/.test((prompts.get('T3') ?? '').replace(/\s+/g, ' ')) && /wrong database/.test(r10Text));
check('the Preamble routes a bd where that itself cannot run to could not select bd, not wrong database',
  /bd where` itself cannot run/.test(prompts.get('Preamble') ?? '')
  && !/or `bd where` fails in\s+any other way or prints no path, run no other bd command and end with\s+STATUS: FAILED \| wrong database/.test((prompts.get('Preamble') ?? '').replace(/\s+/g, ' ')));
check('Wave 2 and T3 pass titles with --title, never bare positional (a leading dash is a flag)',
  /bd create --title/.test(skill) && /bd create --title/.test(prompts.get('T3') ?? ''));
check('the Preamble does not point agents at kit sections they never see',
  !(prompts.get('Preamble') ?? '').includes('(Receipts above)'));
check('T2 keeps epics by issue_type, the field bd list --json prints',
  /issue_type/.test(prompts.get('T2') ?? ''));
check('Wave 0 names BEADS_DIR as an override of bd where',
  skill.includes('BEADS_DIR') && skill.includes('$env:BEADS_DIR'));
check('G3 treats a description absent from every child as not checked, not per-child empty',
  skillFlat.includes('If no child in the list output has either field') && skillFlat.includes('bd omits an empty description entirely'));
check('SELFTEST expects no description field at all for an omitted -d',
  selftest.includes('neither `bd show` output nor') && selftest.includes('bd omits an empty'));
check('G3 and R5 list children with --all so a closed task stays visible',
  skill.includes('bd list --parent <epic-id> --json --limit 0 --all') && kit.includes('bd list --parent <id> --json --limit 0 --all'));
check('SKILL.md and SELFTEST.md agree that not checked means compare nothing',
  skillFlat.includes('descriptions were not checked and compare nothing') && selftest.replace(/\s+/g, ' ').includes('descriptions were not checked and compare nothing') && !selftest.includes('compare them yourself with'));
check('Wave 0 reads bd where as the first line that is a path, never the first line outright',
  skillFlat.includes('first path line') && skillFlat.includes('never the first line outright'));
const t1Flat = (prompts.get('T1') ?? '').replace(/\s+/g, ' ');
check('T1 says how to write a double quote, and leaves the DATA line out on FAILED',
  /written \\" and stays a straight double quote/.test(t1Flat) && /leave the DATA line out/.test(t1Flat));
check('SKILL.md has a Receipts section, and G1 runs the source audit',
  /^## Receipts$/m.test(skill) && /beads_dir/.test(skill) && skillFlat.includes('(kit, Receipts)')
  && skillFlat.includes('(kit, Source audit)') && skillFlat.includes('SOURCE AUDIT FAILED'));

const auditText = fenced(sections.get('Source audit (gate G1)') ?? []);
check('the kit has a source audit block that prints SOURCE AUDIT OK and SOURCE AUDIT FAILED',
  auditText.includes('SOURCE AUDIT OK') && auditText.includes('SOURCE AUDIT FAILED'));
check('the source audit block is plain ASCII and has no double quote character (a host may pass a command through an argument list)',
  auditText.length > 0 && !auditText.includes('"') && !/[^\x00-\x7f]/.test(auditText));
const auditNames = new Set([...auditText.matchAll(PLACEHOLDER)].map((m) => m[1]));
check('the source audit block takes exactly the plan path and the manifest path',
  list(auditNames) === list(['PLAN_PATH_PS', 'MANIFEST_PATH_PS']), list(auditNames));
check('a placeholder that only the coordinator fills is in the source audit block and in no prompt',
  coordinatorOnly.size > 0 && [...coordinatorOnly].every((n) => auditNames.has(n) && !usedIn.has(n)), list(coordinatorOnly));

// --- 11. The concurrency cap is written in four places in SKILL.md, and they have to agree.
const wordNumbers = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };
const asNumber = (t) => (t === undefined ? undefined : /^\d+$/.test(t) ? Number(t) : wordNumbers[t.toLowerCase()]);
const caps = {
  'Concurrency section': skillFlat.match(/Send at most (\w+) Task calls/)?.[1],
  'pipeline table': skillFlat.match(/batches of (\w+)/)?.[1],
  'Wave 3': skillFlat.match(/Dispatch one T3 per phase in phase order, (\w+) per message/)?.[1],
  'anti-patterns': skillFlat.match(/more than (\w+) Task calls in one message/)?.[1],
};
const capValues = Object.values(caps).map(asNumber);
check('the concurrency cap is the same number in the Concurrency section, the pipeline table, Wave 3, and the anti-patterns',
  capValues.every(Number.isInteger) && new Set(capValues).size === 1, JSON.stringify(caps));

// --- 12. The kit's Contents list names every section, in order, and nothing else.
const contents = (sections.get('Contents') ?? []).filter((l) => l.startsWith('- ')).map((l) => l.slice(2).trim());
const sectionTitles = [...sections.keys()].filter((h) => h !== 'Contents' && !/^T\d - /.test(h));
const startsWith = (h, c) => h.toLowerCase().startsWith(c.toLowerCase());
const contentsTitles = contents.filter((c) => c !== 'Templates T1-T7');
const contentsMissing = sectionTitles.filter((h) => !contentsTitles.some((c) => startsWith(h, c)));
const contentsExtra = contentsTitles.filter((c) => !sectionTitles.some((h) => startsWith(h, c)));
const positions = contentsTitles.map((c) => sectionTitles.findIndex((h) => startsWith(h, c)));
const inOrder = positions.every((p, i) => i === 0 || p > positions[i - 1]);
check('the kit\'s Contents list names every section and no other, in the kit\'s order',
  contents.length > 0 && contents.includes('Templates T1-T7') && contentsMissing.length === 0 && contentsExtra.length === 0 && inOrder,
  `missing: ${list(contentsMissing)}; not a section: ${list(contentsExtra)}; in order: ${inOrder}`);

// --- 13. The plan-name rule, run on the kit's own table.
const planNameOf = (heading) => {
  const text = heading.replace(/^#+[ \t]*/, '');
  const label = text.match(/^plan(?:[ \t]*[:\uFF1A]|[ \t]+[-\u2013\u2014][ \t]+)[ \t]*/i);
  return (label ? text.slice(label[0].length) : text).trim();
};
const nameRows = [];
for (const line of sections.get('Plan name and title matching (T1 and gate G1)') ?? []) {
  if (!line.startsWith('|')) continue;
  const [heading, name] = tableCells(line).map(unwrap);
  if (heading !== null && name !== null) nameRows.push([heading, name]);
}
if (nameRows.length === 0) check('the kit\'s plan-name examples follow its rule', false, 'found no example rows (extraction must not pass vacuously)');
else {
  const bad = nameRows.filter(([heading, name]) => planNameOf(heading) !== name)
    .map(([heading, name]) => `${heading}: kit says ${name}, the rule gives ${planNameOf(heading)}`);
  check('the kit\'s plan-name examples are what its rule produces', bad.length === 0, bad.join('; '));
}

// A value cannot end with a backslash: Windows PowerShell 5.1 turns one before its closing quote into a literal
// quote, and no literal spelling avoids it, so the sanitize step strips them before any literal is built.
const sanitizeSection = (sections.get('Sanitizing (gate G1)') ?? []).join('\n');
check('the kit\'s sanitize removes trailing backslashes and says why, and SKILL.md repeats the rule',
  /remove every trailing backslash/i.test(sanitizeSection) && /5\.1/.test(sanitizeSection)
  && /remove trailing backslashes/i.test(skillFlat),
  `kit says so: ${/remove every trailing backslash/i.test(sanitizeSection)}; SKILL.md says so: ${/remove trailing backslashes/i.test(skillFlat)}`);
check('the sanitize step repeats trim and backslash strip to a fixpoint (one extra trim is not enough)',
  /repeat to a fixpoint/i.test(sanitizeSection) && /until the value is stable/i.test(sanitizeSection)
  && /repeated until stable/i.test(skillFlat) && !/then trim again/i.test(sanitizeSection)
  && !/and then trim\s+again \(kit, Sanitizing\)/.test(skillFlat),
  'checked on bd 1.3.4 (7ef2fd05e): `Archive J:\\old data\\ ` and `\\ \\`');
{
  const B = String.fromCharCode(92);
  const fixpoint = (s) => { let cur = s; for (;;) { const t = cur.trim().replace(/\\+$/, ''); if (t === cur) return t.trim(); cur = t; } };
  const cases = [
    ['Archive J:' + B + 'old data' + B + ' ', 'Archive J:' + B + 'old data'],
    [B + ' ' + B, ''],
    [' ' + B + ' ' + B + ' ', ''],
    [B + B + ' ' + B + B, ''],
    ['Archive J:' + B + 'old data' + B + ' ' + B, 'Archive J:' + B + 'old data'],
    ['test' + B + ' ' + B + ' ' + B, 'test'],
  ];
  const badCases = cases.filter(([input, expected]) => fixpoint(input) !== expected || fixpoint(input).endsWith(B));
  check('the sanitize fixpoint clears backslash-space-backslash values (simulated kit loop)', badCases.length === 0,
    badCases.map(([i, e]) => `${JSON.stringify(i)} -> ${JSON.stringify(fixpoint(i))}, want ${JSON.stringify(e)}`).join('; '));
}
check('SKILL.md states import.auto only conditionally (D4 probe: key exists, resurrection not proven on bd 1.3.4)',
  skillFlat.includes('this bd build auto-imports `.beads/issues.jsonl` on read')
  && skillFlat.includes('(not proven on bd 1.3.4 (7ef2fd05e))')
  && skillFlat.includes('user-consent rule')
  && !/import\.auto` is on \(the default\)/.test(skill)
  && !/import\.auto false/.test(skill + kit)
  && /if this bd build auto-imports `\.beads\/issues\.jsonl` on read/.test(kit)
  && selftest.includes('d4p-ixl') && selftest.includes('stayed deleted'),
  'probe 2026-12-08 bd 1.3.4 proxied d4p-ixl and d4p-u0u stayed deleted twice, stats 0, no issues.jsonl');
check('every children listing passes --all so closed children are visible to G3, T3, T5 and R5',
  skillFlat.includes('--limit 0 --all') && kit.includes('--limit 0 --all') && selftest.includes('--limit 0 --all'),
  'without --all, bd list hides closed children and a resume re-creates them');
{
  // F7 guard (advisory ADV-5): every machine-read children listing (one that
  // passes --json) must also pass --all, at every site, not only enumerated
  // ones. Bare `bd list --parent` prose mentions (human-readable, no --json)
  // are exempt: they describe output shape, they do not feed a resume decision.
  const badListings = [];
  let foundListings = 0;
  for (const [name, text] of [['SKILL.md', skill], ['kit', kit], ['SELFTEST.md', selftest]]) {
    const listings = text.match(/bd list[^\n`]*/g) ?? [];
    const jsonListings = listings.filter((l) => l.includes('--json') && l.includes('--parent'));
    foundListings += jsonListings.length;
    for (const l of jsonListings) if (!l.includes('--all')) badListings.push(`${name}: ${l.trim()}`);
  }
  check('every --json children listing passes --all (F7 invariant, all sites)',
    badListings.length === 0 && foundListings >= 3, badListings.join('; '));
}
{
  const badStatus = [];
  let foundStatus = 0;
  for (const [name, text] of [['SKILL.md', skill], ['kit', kit], ['SELFTEST.md', selftest]]) {
    const listings = text.match(/bd list[^\n`]*/g) ?? [];
    const statusListings = listings.filter((l) => l.includes('--json') && l.includes('--status'));
    foundStatus += statusListings.length;
    for (const l of statusListings) if (!l.includes('closed') || !l.includes('--all')) badStatus.push(`${name}: ${l.trim()}`);
  }
  check('every --json status listing includes closed and passes --all (T2 sees a prior completed import)',
    badStatus.length === 0 && foundStatus >= 1 && kit.includes('every status, closed included'), badStatus.join('; '));
}
check('G1 stops only on a non-closed match and warns on a closed prior import',
  skillFlat.includes('must contain no non-closed epic') && skillFlat.includes('prior completed import') && skillFlat.includes('name it in Warnings'));
check('G3 description-checks every child this run dispatched, including resume reused:true, but not R5 pre-existing ones',
  skillFlat.includes('whose phase this run dispatched') && skillFlat.includes('where its own earlier attempt in this run landed') && skillFlat.includes('on a fresh run or a resume') && skillFlat.includes('whose phases this run did not dispatch') && kit.includes('G3 description-checks it on the same terms') && !skill.includes('(its creator reported `reused: false`)'));
check('EXPECTED_TASKS counts new ledger issues, not dispatched creators',
  !skill.includes('number of creators you dispatched') && skillFlat.includes('number of new task issues this run') && kit.includes('number of new task issues this run'));
check('Wave 2 lost-reply recovery re-runs the list, it does not reuse the stale T2 list',
  skillFlat.includes('predates the epic and cannot contain it') && !skillFlat.includes('List the epics in T2'));
check('SKILL.md scopes the missing-receipt R1 to OK or PARTIAL results',
  skillFlat.includes('on an OK or PARTIAL result a missing one is R1') && skillFlat.includes('is R10 first'));
check('T2 accepts type when issue_type is absent and fails closed on an unknown shape',
  (prompts.get('T2') ?? '').includes('unexpected bd list shape') && (prompts.get('T2') ?? '').includes('`type` the same way'));
check('T6 does not conclude either assertion from a possibly truncated ready page',
  (prompts.get('T6') ?? '').includes('do not conclude either assertion') && !(prompts.get('T6') ?? '').includes('If a) fails and you cannot confirm'));
check('T7 lets FAILED win over PARTIAL when per-type deltas disagree',
  (prompts.get('T7') ?? '').replace(/\s+/g, ' ').includes('FAILED wins over PARTIAL'));
check('G3 listing tells the coordinator what to do if bd rejects the limit flags',
  skillFlat.includes('bd list --help'));
check('Wave 0 names the auto-import halt branch and reads BEADS_DIR before the stats read',
  skillFlat.includes('stop the run here') && skillFlat.includes('First read `$env:BEADS_DIR` (step 4)') && skillFlat.indexOf('First read `$env:BEADS_DIR`') < skillFlat.indexOf('Then run `bd stats --json`'));
check('SELFTEST manual stats step passes on total-only builds',
  selftest.includes('total-only build such as the reference builds'));
check('cleanup confirmation is per-id and drift-aware',
  kit.includes('concurrent write legitimately leaves totals above the baseline'));
check('source audit date-like skips are named in report warnings',
  kit.includes('name the skipped fields in the report warnings'));
check('T7 FAILED is not advisory under Aggregation',
  skillFlat.includes('but a T7 FAILED fails the run'));
check('plain prompt carriers state their UTF-8 prompt-route assumption',
  kit.includes('rely on the prompt route preserving UTF-8'));
// --- 2026-12-09.3 (N1-N15): each check names both sides of the fix, so a one-sided edit fails.
check('SELFTEST cleanup and snapshot are drift-aware, never exact-total',
  selftest.includes('confirm mainly per id') && selftest.includes('counts at or above the snapshot') && !selftest.includes('the counts must match') && !selftest.includes('back at the baseline'));
check('SKILL G1 names date-like skipped fields in report warnings',
  skillFlat.includes('fields the audit line lists as not audited (date-like) in the report warnings') && skillFlat.includes('fields not audited because date-like'));
check('Wave 0 reads BEADS_DIR before the stats read and warns clearing cannot reach agent shells',
  skillFlat.includes('First read `$env:BEADS_DIR` (step 4)') && skillFlat.includes('does not clear the host process environment that fresh sub-agent shells inherit'));
check('T3 epic-not-found is routed in SKILL Wave 3 and kit R2, not left to T3 alone',
  skillFlat.includes('not found ends the run too') && kit.replace(/\s+/g, ' ').includes('epic <id> not found is neither: do not rerun it'));
check('T3 POSSIBLE TRUNCATION path exists and its DATA carries truncated',
  (prompts.get('T3') ?? '').includes('FAILED | possible truncation') && (dataLineOf('T3') ?? '').includes('"truncated"'));
check('T5 POSSIBLE TRUNCATION path exists and its DATA carries truncated',
  (prompts.get('T5') ?? '').includes('FAILED | possible truncation') && (dataLineOf('T5') ?? '').includes('"truncated"'));
check('HARD-GATE counts an R6 inline substitute as arrived',
  skillFlat.includes('inline read-only substitute, reported as a recovery, counts as arrived'));
check('final report Result line can say FAIL',
  skillFlat.includes('Result: [PASS | PASS WITH WARNINGS | FAIL]') && skillFlat.includes('same block shape with `Result: FAIL`'));
check('Wave 2 lost-reply recovery keeps only epics by T2 type rule',
  skillFlat.includes('keep only its epics (T2\'s type rule)'));
check('G3 sole-bearer masking is acknowledged',
  skillFlat.includes('masks the broken child'));
check('T7 mixed stats shapes judge the total alone',
  kit.replace(/\s+/g, ' ').includes('never compute a type delta across two different shapes'));
check('Preamble prefers bd where --json path and defines a plain path line',
  preamble.includes('prefer `bd where --json`') && preamble.includes('a line holding only a path'));
check('T1 description excludes Files lines and files fence splits per line',
  /or a line starting with 'Files:'/.test((prompts.get('T1') ?? '')) && (prompts.get('T1') ?? '').includes('one entry per non-blank fence line'));
check('R3 first host-refusal skips the rerun in SKILL and kit alike',
  skillFlat.includes('an R10 or host-refusal reason skips the rerun') && kit.replace(/\s+/g, ' ').includes('Skip that rerun when the first failure'));
check('sanitize counts what was removed, not only how many',
  skillFlat.includes('Count the changed strings, what was removed from each'));
// --- 2026-12-11.1 (bd 1.4.0-rc.4 drift): missing-id show, dep duplicate, proxied init/lock.
const kitFlat = kit.replace(/\s+/g, ' ');
check('bd show missing-id exits 1 with error JSON, not an unexpected shape (Preamble rule 5 exception)',
  kitFlat.includes('no issues found matching the provided IDs') && kitFlat.includes('exits 1') && kitFlat.includes('not an unexpected shape'));
check('cleanup per-id confirm names exit-1 error JSON in kit and SELFTEST',
  kitFlat.includes('Confirm mainly per id') && kitFlat.includes('no issues found matching the provided IDs') && selftest.includes('confirm mainly per id') && selftest.includes('no issues found matching the provided IDs'));
check('T4 dep add duplicate prints the same line, verified via show',
  (prompts.get('T4') ?? '').replace(/\s+/g, ' ').includes('prints the same Added dependency line') && (prompts.get('T4') ?? '').replace(/\s+/g, ' ').includes('already present') && !(prompts.get('T4') ?? '').includes('If bd says the edge already'));
check('SELFTEST init names proxied-server fallback for CGO builds and PID stop',
  selftest.includes('--proxied-server') && selftest.includes('CGO_ENABLED=0') && selftest.includes('Stop-Process'));
check('kit cleanup stops proxied PIDs before deleting isolated folder',
  kitFlat.includes('proxy.pid') && kitFlat.includes('proxy-child.pid') && kitFlat.includes('Stop-Process'));
check('SKILL Wave 0 passes on the CGO proxied fix, not only bd dolt start',
  skillFlat.includes('--proxied-server') && skillFlat.includes('CGO_ENABLED=0'));
check('T7 total-only stats shape is named in kit (summary.open_issues, no per-type invention)',
  kitFlat.includes('summary.open_issues') && kitFlat.includes('never compute a type delta across two different shapes'));
// --- 2026-12-11.1 adversarial round: R6 scope, T6/T7 definitions, audit determinism, version warning, citation hygiene.
check('R6 inline substitute is scoped, never writes, and caps PASS (SKILL HARD-GATE + kit R6)',
  skillFlat.includes('caps the result at PASS WITH WARNINGS') && kitFlat.includes('never substituted') && kitFlat.includes('never a clean PASS'));
check('T6 ready_total is defined as the returned array length',
  kitFlat.includes('length of that returned array') && (prompts.get('T6') ?? '').includes('ready_total'));
check('Aggregation caps an R6 inline substitute at PASS WITH WARNINGS (not only HARD-GATE)',
  skillFlat.includes('and no R6 inline substitute') && skillFlat.includes('or any verdict an R6 inline substitute'));
check('T7 DATA carries no stats_fields the verdict never reads',
  !(prompts.get('T7') ?? '').includes('stats_fields') && kitFlat.includes('Prefer the total-only judgment'));
check('source audit date skip needs a time after the date, and every fallback names ExecutionPolicy Bypass',
  kit.includes('[T ]\\d{2}:\\d{2}') && kit.includes('-ExecutionPolicy Bypass -File <path>') && kitFlat.includes('detected by pattern, deterministically'));
check('source audit whole match tolerates sentence punctuation at the value end',
  kit.includes("$q + '.'" ) && kit.includes("$q + ';'" ) && kitFlat.includes('sentence punctuation at the run'));
check('Wave 0 warns on unverified-shape bd versions',
  skillFlat.includes('unverified-shape build'));
check('Preamble scope forbids create/init/delete/move of any folder (D8)',
  kitFlat.includes('Never create, initialize') && kitFlat.includes('delete, or move any folder'));
check('workspace failure stops without substituting another folder (D8)',
  kitFlat.includes('do not create, initialize, or substitute another folder'));
check('SKILL Wave 0 stops (R10) if workspace vanishes and prefers durable scratch (D8)',
  skillFlat.includes('must still exist when an agent runs') && skillFlat.includes('Prefer a durable scratch folder'));
check('SELFTEST records the D8 live run (2026-12-11.2)',
  selftest.includes('the vanished-workspace incident') && selftest.includes('SOURCE AUDIT OK: 19 pieces'));
check('no file self-cites by line number (citations rot silently)',
  !/(SKILL|SELFTEST|PLAN_TO_BEADS_ORCHESTRATION)\.md:\d+/.test(skill + kit + selftest));

// --- 14. The literal rule on tricky text: an independent reader of the produced literal has to get the text back.
const readLiteral = (literal) => {
  let s = literal.trim();
  if (s.startsWith('(') && s.endsWith(')')) s = s.slice(1, -1);
  let out = '';
  for (let i = 0; i < s.length;) {
    if (s[i] === "'") {
      i++;
      for (;;) {
        if (i >= s.length) throw new Error('unterminated quote');
        if (s[i] === "'" && s[i + 1] === "'") { out += "'"; i += 2; } else if (s[i] === "'") { i++; break; } else out += s[i++];
      }
    } else if (s.startsWith('[char]0x', i)) {
      const hex = s.slice(i).match(/^\[char\]0x([0-9A-Fa-f]{1,4})/);
      if (!hex) throw new Error('bad [char]');
      out += String.fromCharCode(parseInt(hex[1], 16));
      i += hex[0].length;
    } else if (s[i] === '+' || /\s/.test(s[i])) i++;
    else throw new Error(`unexpected ${s[i]} at ${i}`);
  }
  return out;
};
const tricky = [
  '', "'", "''", "It's", 'It\u2019s', '\u2019', '\u2018\u2019', 'a\u2019\u2019b', '\u2019\u2019', '\u201a', '\u201b',
  '\u2018Smart\u2019 start', 'Ends with \u2019', "Don't use \u2018smart\u2019 quotes", 'x \u2019; Write-Output X; \u2019 y',
  '$HOME ${env:PATH} `backtick` {braces} {{template}}', 'C:\\new\\tools\\readme', 'Copy C:\\users\\me\\notes to J:\\backup\\temp.',
  "C:\\work\\it's repo", 'Caf\u00e9 \u2014 na\u00efve \u2713', 'emoji \u{1F600} end',
  '[SELFTEST] The user\u2019s plan', 'Sync C:\\new\\tools\\readme', 'Caf\u00e9 \u2014 na\u00efve \u2713 summary text.',
  'Add caf\u00e9 \u2014 na\u00efve \u2713 support',
  "+ [char]0x41 + 'a'", '@(1) | % { $_ } # (not code)', '%PATH% ^& <tag> ;',
];
const unread = [];
for (const t of tricky) {
  const literal = psLiteral(t);
  try {
    if (readLiteral(literal) !== t) unread.push(`${JSON.stringify(t)} -> ${literal}`);
    else if (/[^\x00-\x7F]/.test(literal) || literal.includes('"')) unread.push(`${JSON.stringify(t)}: a non-ASCII character or a double quote is left in ${literal}`);
  } catch (e) { unread.push(`${JSON.stringify(t)}: ${e.message} in ${literal}`); }
}
check('the literal rule gives back the original text for apostrophes, curly quotes, paths, and shell characters',
  unread.length === 0, unread.slice(0, 3).join('; '));

// --- 15. SELFTEST's baseline DATA line is the manifest its plan table describes.
const baselineData = selftest.match(/^DATA: (\{.*\})$/m)?.[1];
let baselineManifest = null;
try { baselineManifest = baselineData ? JSON.parse(baselineData) : null; } catch { baselineManifest = null; }
if (!baselineManifest) check('SELFTEST\'s baseline DATA line matches its plan table', false, 'found no valid "DATA: {...}" line (extraction must not pass vacuously)');
else {
  const bad = [];
  if (baselineManifest.title !== planName) bad.push('title');
  if (baselineManifest.summary !== planSummary) bad.push('summary');
  if (list(baselineManifest.files ?? []) !== list(planFiles ?? [])) bad.push('files');
  if ((baselineManifest.phases ?? []).length !== phaseRows.length) bad.push('phase count');
  phaseRows.forEach((p, i) => {
    const m = baselineManifest.phases?.[i];
    if (!m || m.n !== Number(p.n) || m.title !== p.title || String(m.description).replaceAll('"', "'") !== p.description) bad.push(`phase ${p.n}`);
  });
  check('SELFTEST\'s baseline DATA line is the manifest its plan table describes (G1 turns its straight double quotes into apostrophes)',
    bad.length === 0, bad.join(', '));
}

// --- 16. Live checks (--live): the shell itself evaluates the literals, hands them to a native program, and runs the audit.
const runPs = (exe, script, timeout = 120000) =>
  spawnSync(exe, ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')],
    { encoding: 'utf8', timeout });
const units = (t) => t.split('').map((c) => c.charCodeAt(0)).join(',');
const parseLines = (stdout) => new Map((stdout ?? '').split(/\r?\n/).filter((l) => l.includes(':'))
  .map((l) => [l.slice(0, l.indexOf(':')), l.slice(l.indexOf(':') + 1)]));
const selfPlan = selftest.match(/## The plan\n\n```markdown\n([\s\S]*?)\n```/)?.[1];

function liveChecks(shell, tmp) {
  const tag = `[${shell.label}]`;
  const cases = tricky.map((text, i) => ({ text, i }));
  const readBack = `Write-Output ('IDX:' + (($s.ToCharArray() | ForEach-Object { [int]$_ }) -join ','))`;

  // (a) the shell evaluates each literal to the original text; a parse error in one literal would hide the rest, so find it one by one
  const batch = runPs(shell.exe, cases.map(({ text, i }) => `$s = ${psLiteral(text)}; ${readBack.replace('IDX', String(i))}`).join('\n'));
  let got = parseLines(batch.stdout);
  if (batch.status !== 0) {
    got = new Map();
    for (const { text, i } of cases) {
      const one = runPs(shell.exe, `$s = ${psLiteral(text)}; ${readBack.replace('IDX', String(i))}`);
      for (const [k, v] of parseLines(one.stdout)) got.set(k, v);
    }
  }
  const evalBad = cases.filter(({ text, i }) => got.get(String(i)) !== units(text))
    .map(({ text, i }) => `#${i} ${JSON.stringify(text)} came back as ${got.get(String(i)) ?? '(nothing: the shell rejected it)'}`);
  check(`${tag} the shell evaluates every literal the kit's rule produces to the original text`, evalBad.length === 0, evalBad.slice(0, 3).join('; '));

  // (b) a native program receives each value as one argument with that text (Windows PowerShell 5.1 drops empty arguments, so the kit leaves -d out instead)
  const argvJs = join(tmp, 'argv.js');
  writeFileSync(argvJs, "process.stdout.write(process.argv.slice(2).map((a) => a.split('').map((c) => c.charCodeAt(0)).join(',')).join('|') + '\\n');\n");
  const nativeCases = cases.filter(({ text }) => text !== '');
  const native = runPs(shell.exe, nativeCases.map(({ text, i }) => `Write-Output ('${i}:' + (& ${psLiteral(process.execPath)} ${psLiteral(argvJs)} ${psLiteral(text)}))`).join('\n'));
  const gotNative = parseLines(native.stdout);
  const nativeBad = nativeCases.filter(({ text, i }) => gotNative.get(String(i)) !== units(text))
    .map(({ text, i }) => `#${i} ${JSON.stringify(text)} reached node as ${gotNative.get(String(i)) ?? '(nothing)'}`);
  check(`${tag} a native program receives every value as one argument with the original text`, nativeBad.length === 0, nativeBad.slice(0, 3).join('; '));

  // (c) the source audit, on the baseline manifest and on variants that it has to accept or reject
  const block = fenced(sections.get('Source audit (gate G1)') ?? []);
  const base = baselineData;
  if (!block || !base || !selfPlan) { warn(`${tag} the source audit runs on the baseline`, 'found no audit block, DATA line, or plan'); return; }
  const dates = '{"title":"Dates","summary":"","files":[],"phases":[{"n":1,"title":"2026-12-02","description":"Ship it."}]}';
  const split = '{"title":"P","summary":"Line one. Line two.","files":["a.ts"],"phases":[{"n":1,"title":"X","description":"Do it."}]}';
  const auditCases = [
    ['accepts the baseline manifest', selfPlan, base, true],
    ['accepts it when the plan has CRLF line endings', selfPlan.replace(/\n/g, '\r\n'), base, true],
    ['accepts curly single quotes written as \\u escapes', selfPlan, base.replace(/\u2019/g, '\\u2019').replace(/\u2018/g, '\\u2018'), true],
    ['accepts a manifest that already turned " into \'', selfPlan, base.replace('\\"strict\\"', "'strict'"), true],
    ['rejects curly double quotes for ASCII ones (D1)', selfPlan, base.replace('\\"strict\\"', '\\u201cstrict\\u201d'), false, ['phase 2 description', 'U+201C', 'U+201D']],
    ['rejects a changed word', selfPlan, base.replace("Set up the user's workspace", 'Set up the users workspace'), false, ['phase 1 title']],
    ['does not fail on a date-like title', '# Plan: Dates\n\n## Phase 1: 2026-12-02\nShip it.\n', dates, true],
    ['accepts a summary that a Files: line splits', '# Plan: P\n\n## Summary\nLine one.\n\nFiles: a.ts\n\nLine two.\n\n## Phase 1: X\nDo it.\n', split, true],
  ];
  const auditBad = [];
  auditCases.forEach(([name, plan, json, accept, mentions = []], n) => {
    const planPath = join(tmp, `plan-${n}.md`);
    const manifestPath = join(tmp, `manifest-${n}.json`);
    writeFileSync(planPath, plan, 'utf8');
    writeFileSync(manifestPath, json, 'utf8');
    const script = block.replace('{{PLAN_PATH_PS}}', () => psLiteral(planPath)).replace('{{MANIFEST_PATH_PS}}', () => psLiteral(manifestPath));
    const r = runPs(shell.exe, script);
    const out = r.stdout ?? '';
    const verdict = accept ? /SOURCE AUDIT OK/.test(out) && !/SOURCE AUDIT FAILED/.test(out)
      : /SOURCE AUDIT FAILED/.test(out) && mentions.every((m) => out.includes(m));
    if (!verdict) auditBad.push(`${name}: ${out.trim().replace(/\s+/g, ' ').slice(0, 200) || (r.stderr ?? '').trim().slice(0, 200) || '(no output)'}`);
    else if (existsSync(manifestPath)) auditBad.push(`${name}: the manifest file was not deleted`);
  });
  check(`${tag} the source audit does what the kit says on ${auditCases.length} manifests`, auditBad.length === 0, auditBad.join(' | '));
}

if (live) {
  const shells = [];
  for (const exe of ['pwsh', 'powershell']) {
    const probe = runPs(exe, '$PSVersionTable.PSVersion.ToString()', 30000);
    const version = (probe.stdout ?? '').trim();
    if (!probe.error && probe.status === 0 && /^\d+\./.test(version)) shells.push({ exe, label: `${exe} ${version}` });
  }
  if (shells.length === 0) check('--live: a PowerShell to run the live checks in', false, 'found neither pwsh nor powershell on PATH: the live literal, native-argument, and source-audit checks did not run');
  const tmp = mkdtempSync(join(tmpdir(), 'p2b-live-'));
  try {
    for (const shell of shells) liveChecks(shell, tmp);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

// --- Report.
let failed = 0;
for (const r of results) {
  if (r.level === 'FAIL') failed++;
  console.log(`${r.level.padEnd(4)}  ${r.name}${r.level === 'PASS' || !r.detail ? '' : `\n        ${r.detail}`}`);
}
const count = (level) => results.filter((r) => r.level === level).length;
console.log(`\n${count('PASS')} passed, ${failed} failed, ${count('WARN')} not checked (revision ${revValues.find(Boolean) ?? '?'})`);
if (!live) console.log('Add --live to run the PowerShell checks (literals, native arguments, source audit).');
process.exit(failed ? 1 : 0);
