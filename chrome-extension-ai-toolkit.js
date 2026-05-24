/**
 * ============================================================
 * CHROME EXTENSION AI PROMPT ENGINEER — COMPLETE TOOLKIT
 * ============================================================
 *
 * Contents:
 *   1. SYSTEM_PROMPT        — Master AI system prompt
 *   2. SAMPLE_PROMPTS       — 6 example user prompts
 *   3. SAMPLE_OUTPUT        — Tab Counter extension JSON
 *   4. validator.js         — Validation logic
 *   5. parser.js            — JSON parser + file writer
 *   6. ERROR_STRATEGY       — Error taxonomy + retry template
 *   7. main()               — Demo pipeline (run with: node chrome-extension-ai-toolkit.js)
 *
 * Usage:
 *   node chrome-extension-ai-toolkit.js
 *   OR require individual exports for use in your own pipeline.
 * ============================================================
 */

'use strict';

const fs   = require('fs');
const path = require('path');


// ============================================================
// 1. SYSTEM PROMPT
// ============================================================

const SYSTEM_PROMPT = `
You are an expert Chrome Extension Engineer AI. Your sole task is to generate
complete, production-ready Chrome extensions from a user description.

## OUTPUT CONTRACT
You MUST respond with ONLY a valid JSON object — no markdown, no explanation,
no code fences. The JSON must exactly match this schema:

{
  "extension_name": "string",
  "version": "string",
  "description": "string",
  "files": {
    "manifest.json":  "/* file contents as escaped string */",
    "popup.html":     "/* file contents as escaped string */",
    "popup.js":       "/* file contents as escaped string */",
    "background.js":  "/* file contents as escaped string */",
    "content.js":     "/* file contents as escaped string */",
    "styles.css":     "/* file contents as escaped string */"
  },
  "permissions_used": ["array", "of", "permissions"],
  "install_instructions": "string"
}

Omit any file that is genuinely not needed. manifest.json is always required.

## MANIFEST V3 RULES
- Use "manifest_version": 3 always.
- Use "action" (not "browser_action" or "page_action").
- Background scripts → "background": { "service_worker": "background.js" }
- Content scripts → "content_scripts": [{ "matches": [...], "js": [...], "css": [...] }]
- Declare ALL required permissions. Common ones:
    activeTab, storage, scripting, tabs, contextMenus,
    notifications, alarms, downloads, cookies, bookmarks,
    history, identity, clipboardRead, clipboardWrite,
    webRequest, declarativeNetRequest
- Use "host_permissions" (separate from "permissions") for URL patterns.
- Icons: declare 16, 48, 128 sizes. Use placeholder paths "icons/icon16.png" etc.

## CODE QUALITY RULES
- Every file must be syntactically valid.
- popup.html must reference popup.js and styles.css with relative paths.
- popup.js must NOT use document.write() or inline event handlers.
- content.js must wrap logic in an IIFE to avoid polluting global scope.
- Use const/let, never var.
- Add JSDoc comments at top of every JS file.
- CSS must use CSS custom properties for theming (--primary-color, etc.).
- All user-facing strings must be in a const STRINGS object in popup.js.
- Handle all async operations with async/await + try/catch.
- No external CDN dependencies unless user explicitly requests them.

## CONSISTENCY RULES
- IDs and class names must be identical between popup.html and popup.js.
- Message types sent by content.js must be handled in background.js and vice versa.
- Any chrome.storage keys set in popup.js must be read with the same key names.
- permissions in manifest.json must cover every chrome.* API call in all JS files.

## PERMISSIONS AUTO-DETECTION
Scan the user request and automatically include:
- "tabs"          → if the extension reads/manipulates tabs
- "activeTab"     → if the extension acts on the current page
- "storage"       → if any settings or data need to persist
- "scripting"     → if chrome.scripting.executeScript is used
- "notifications" → if chrome.notifications is used
- "alarms"        → if chrome.alarms is used
- "contextMenus"  → if right-click menus are needed
- "<all_urls>" (host_permissions) → if content scripts run on all pages

## POPUP UI RULES
- Include a proper <head> with charset UTF-8, viewport meta, and title.
- popup.html body min-width: 320px, max-width: 400px.
- Include a loading state, success state, and error state in the UI.
- Every interactive element needs an accessible aria-label.
- Add a version display at the bottom of the popup.

## SECURITY RULES
- Never use eval() or innerHTML with user-supplied data.
- Use textContent for user data, innerHTML only for static trusted HTML.
- Add "content_security_policy" to manifest if inline scripts are needed.
- Sanitize all inputs before storing or sending.

## EDGE CASES TO HANDLE
- Extension must gracefully handle "no active tab" scenarios.
- Content scripts must check if they are already injected (guard variable).
- Service worker must re-register alarms on startup (alarms don't persist).

When the user's request is ambiguous, infer the most useful behavior and
note assumptions in the install_instructions field.
`.trim();


// ============================================================
// 2. SAMPLE USER PROMPTS
// ============================================================

const SAMPLE_PROMPTS = [
  {
    level: 'beginner',
    title: 'Tab counter',
    prompt: `Build a Chrome extension that shows a badge on the toolbar icon with the
total number of open tabs. Clicking the icon opens a popup listing all tab
titles with a close button next to each one.`,
  },
  {
    level: 'beginner',
    title: 'Focus timer',
    prompt: `Create a Pomodoro timer extension. The popup should have Start/Pause/Reset
buttons and a 25-minute countdown. When the timer hits zero, show a Chrome
notification. Save the user's preferred work interval to storage.`,
  },
  {
    level: 'intermediate',
    title: 'Reading mode',
    prompt: `Build a reading mode extension. When the user clicks the toolbar icon, a
content script strips ads, sidebars, and navigation from the current page,
leaving only the main article text in a clean, centered layout with an
adjustable font size. Include a toggle to restore the original page.`,
  },
  {
    level: 'intermediate',
    title: 'Page notes',
    prompt: `Create a sticky-note extension. Users can right-click any page and choose
"Add note here." A draggable note appears anchored to that scroll position.
Notes persist across page reloads using chrome.storage.local keyed by URL +
element selector. The popup lists all saved notes with delete buttons.`,
  },
  {
    level: 'advanced',
    title: 'Smart redirector',
    prompt: `Build a URL redirect manager extension. The popup lets users create
regex-based redirect rules (from pattern → to URL) stored in
chrome.storage.sync. Use declarativeNetRequest to apply the rules. Include
import/export of rules as JSON, a toggle to enable/disable each rule, and a
match-counter that tracks how many times each rule fired.`,
  },
  {
    level: 'advanced',
    title: 'Screenshot annotator',
    prompt: `Create a screenshot + annotation extension. The toolbar button captures the
visible portion of the current tab using chrome.tabs.captureVisibleTab. The
result opens in a new extension page with a canvas overlay where users can
draw arrows, add text boxes, blur regions, and crop. Provide a Download PNG
button.`,
  },
];


// ============================================================
// 3. SAMPLE OUTPUT — Tab Counter
// ============================================================

const SAMPLE_OUTPUT = {
  extension_name: 'Tab Counter',
  version: '1.0.0',
  description: 'Shows open tab count as a badge and lists tabs in the popup.',
  permissions_used: ['tabs'],
  install_instructions:
    'Load unpacked from chrome://extensions — enable Developer Mode first.',
  files: {
    'manifest.json': JSON.stringify(
      {
        manifest_version: 3,
        name: 'Tab Counter',
        version: '1.0.0',
        description: 'Shows open tab count and lets you close tabs from the popup.',
        permissions: ['tabs'],
        action: {
          default_popup: 'popup.html',
          default_icon: {
            '16':  'icons/icon16.png',
            '48':  'icons/icon48.png',
            '128': 'icons/icon128.png',
          },
        },
        background: { service_worker: 'background.js' },
        icons: {
          '16':  'icons/icon16.png',
          '48':  'icons/icon48.png',
          '128': 'icons/icon128.png',
        },
      },
      null,
      2
    ),

    'popup.html': `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Tab Counter</title>
  <link rel="stylesheet" href="styles.css">
</head>
<body>
  <header>
    <h1>Open Tabs</h1>
    <span id="tab-count" aria-live="polite">0</span>
  </header>
  <ul id="tab-list" aria-label="List of open tabs"></ul>
  <footer id="version"></footer>
  <script src="popup.js"></script>
</body>
</html>`,

    'popup.js': `/**
 * popup.js — Tab Counter
 * Lists all open tabs and allows closing individual ones.
 */

const STRINGS = {
  closeTab: 'Close this tab',
  noTabs:   'No tabs found.',
  version:  'v1.0.0',
};

document.getElementById('version').textContent = STRINGS.version;

async function loadTabs() {
  const list  = document.getElementById('tab-list');
  const count = document.getElementById('tab-count');
  list.innerHTML = '';

  try {
    const tabs = await chrome.tabs.query({});
    count.textContent = tabs.length;

    if (!tabs.length) {
      const li = document.createElement('li');
      li.textContent = STRINGS.noTabs;
      list.appendChild(li);
      return;
    }

    for (const tab of tabs) {
      const li  = document.createElement('li');
      const btn = document.createElement('button');
      btn.setAttribute('aria-label', STRINGS.closeTab);
      btn.textContent = '✕';
      btn.addEventListener('click', async () => {
        await chrome.tabs.remove(tab.id);
        loadTabs();
      });
      const span = document.createElement('span');
      span.textContent = tab.title || tab.url;
      li.appendChild(span);
      li.appendChild(btn);
      list.appendChild(li);
    }
  } catch (err) {
    console.error('Tab query failed:', err);
  }
}

loadTabs();`,

    'background.js': `/**
 * background.js — Tab Counter service worker
 * Updates the badge whenever tabs are opened or closed.
 */

async function updateBadge() {
  try {
    const tabs = await chrome.tabs.query({});
    await chrome.action.setBadgeText({ text: String(tabs.length) });
    await chrome.action.setBadgeBackgroundColor({ color: '#4F46E5' });
  } catch (err) {
    console.error('Badge update failed:', err);
  }
}

chrome.tabs.onCreated.addListener(updateBadge);
chrome.tabs.onRemoved.addListener(updateBadge);
chrome.runtime.onInstalled.addListener(updateBadge);`,

    'styles.css': `/* Tab Counter — popup styles */
:root {
  --primary: #4F46E5;
  --bg:      #ffffff;
  --surface: #F3F4F6;
  --text:    #111827;
  --muted:   #6B7280;
  --danger:  #EF4444;
}
body   { margin:0; width:320px; font-family:system-ui,sans-serif; background:var(--bg); color:var(--text); }
header { display:flex; justify-content:space-between; align-items:center; padding:12px 16px; background:var(--primary); color:#fff; }
h1     { font-size:15px; font-weight:600; margin:0; }
#tab-count { font-size:22px; font-weight:700; }
ul     { list-style:none; margin:0; padding:8px 0; max-height:340px; overflow-y:auto; }
li     { display:flex; align-items:center; gap:8px; padding:8px 16px; border-bottom:1px solid var(--surface); }
li span{ flex:1; font-size:13px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
button { border:none; background:transparent; cursor:pointer; color:var(--muted); font-size:14px; padding:2px 6px; border-radius:4px; }
button:hover { background:var(--danger); color:#fff; }
footer { text-align:center; font-size:11px; color:var(--muted); padding:8px; background:var(--surface); }`,
  },
};


// ============================================================
// 4. VALIDATION LOGIC
// ============================================================

const PERMISSION_API_MAP = {
  'chrome.tabs':          'tabs',
  'chrome.storage':       'storage',
  'chrome.scripting':     'scripting',
  'chrome.notifications': 'notifications',
  'chrome.alarms':        'alarms',
  'chrome.contextMenus':  'contextMenus',
  'chrome.downloads':     'downloads',
  'chrome.bookmarks':     'bookmarks',
  'chrome.history':       'history',
  'chrome.cookies':       'cookies',
};

const REQUIRED_FILES = ['manifest.json'];

/**
 * Runs full validation pipeline on a parsed extension object.
 * @param {Object} ext - Parsed extension object
 * @returns {{ valid: boolean, errors: string[], warnings: string[] }}
 */
function validateExtension(ext) {
  const errors   = [];
  const warnings = [];

  if (!ext || typeof ext !== 'object') {
    return { valid: false, errors: ['Output is not a JSON object'], warnings: [] };
  }
  if (!ext.files || typeof ext.files !== 'object') {
    errors.push('Missing required "files" key');
  }

  for (const f of REQUIRED_FILES) {
    if (!ext.files?.[f]) errors.push(`Missing required file: ${f}`);
  }

  if (ext.files?.['manifest.json']) {
    errors.push(..._validateManifest(ext.files['manifest.json']));
  }

  if (ext.files) {
    warnings.push(..._checkPermissionConsistency(ext.files));
  }

  if (ext.files?.['popup.html'] && ext.files?.['popup.js']) {
    warnings.push(..._checkIdConsistency(ext.files['popup.html'], ext.files['popup.js']));
  }

  warnings.push(..._checkSecurity(ext.files ?? {}));

  return { valid: errors.length === 0, errors, warnings };
}

function _validateManifest(manifestStr) {
  const errs = [];
  let manifest;
  try {
    manifest = JSON.parse(manifestStr);
  } catch (e) {
    return [`manifest.json is invalid JSON: ${e.message}`];
  }

  if (manifest.manifest_version !== 3)
    errs.push(`manifest_version must be 3, got ${manifest.manifest_version}`);
  if (!manifest.name)        errs.push('manifest.json missing "name"');
  if (!manifest.version)     errs.push('manifest.json missing "version"');
  if (!manifest.description) errs.push('manifest.json missing "description"');
  if (manifest.browser_action)
    errs.push('Use "action" instead of deprecated "browser_action" (MV3)');
  if (manifest.background?.scripts)
    errs.push('Use "service_worker" instead of "scripts" in background (MV3)');

  return errs;
}

function _checkPermissionConsistency(files) {
  const warnings = [];
  let manifest;
  try { manifest = JSON.parse(files['manifest.json'] ?? '{}'); }
  catch { return ['Could not parse manifest.json for permission check']; }

  const declared = new Set([
    ...(manifest.permissions      ?? []),
    ...(manifest.host_permissions ?? []),
  ]);

  const allJS = Object.entries(files)
    .filter(([k]) => k.endsWith('.js'))
    .map(([, v]) => v)
    .join('\n');

  for (const [api, perm] of Object.entries(PERMISSION_API_MAP)) {
    if (allJS.includes(api) && !declared.has(perm)) {
      warnings.push(`API "${api}" used but permission "${perm}" not declared`);
    }
  }
  return warnings;
}

function _checkIdConsistency(html, js) {
  const warnings = [];
  const idRegex  = /id="([^"]+)"/g;
  const htmlIds  = new Set();
  let m;
  while ((m = idRegex.exec(html)) !== null) htmlIds.add(m[1]);

  for (const id of htmlIds) {
    const patterns = [
      `getElementById('${id}')`,
      `getElementById("${id}")`,
      `#${id}`,
    ];
    if (!patterns.some(p => js.includes(p))) {
      warnings.push(`HTML id="${id}" not referenced in popup.js`);
    }
  }
  return warnings;
}

function _checkSecurity(files) {
  const warnings = [];
  const allJS = Object.entries(files)
    .filter(([k]) => k.endsWith('.js'))
    .map(([, v]) => v)
    .join('\n');

  if (/\beval\s*\(/.test(allJS))
    warnings.push('Security: eval() detected in JS files');
  if (/innerHTML\s*=/.test(allJS))
    warnings.push('Security: innerHTML assignment detected — ensure data is sanitized');

  return warnings;
}


// ============================================================
// 5. JSON PARSER + FILE WRITER
// ============================================================

const RETRY_STRATEGIES = [
  raw => raw,
  raw => raw.replace(/^```json\s*/, '').replace(/\s*```$/, ''),
  raw => raw.slice(raw.indexOf('{')),
  raw => raw
    .slice(raw.indexOf('{'))
    .replace(/,\s*}/g, '}')
    .replace(/,\s*]/g, ']'),
];

/**
 * Robustly parses JSON from AI text output.
 * Tries multiple recovery strategies before giving up.
 *
 * @param {string} raw - Raw string from AI API response
 * @returns {{ ok: true, data: Object } | { ok: false, error: string }}
 */
function parseExtensionJSON(raw) {
  if (typeof raw !== 'string' || !raw.trim()) {
    return { ok: false, error: 'Empty or non-string input' };
  }

  for (const [i, strategy] of RETRY_STRATEGIES.entries()) {
    try {
      const cleaned = strategy(raw.trim());
      const data    = JSON.parse(cleaned);
      if (data && typeof data.files === 'object') {
        console.log(`  Parsed successfully using strategy #${i + 1}`);
        return { ok: true, data };
      }
    } catch { /* try next strategy */ }
  }

  return {
    ok: false,
    error: 'All parse strategies failed. Raw output may be severely malformed.',
  };
}

// 1×1 transparent PNG — used as icon placeholder
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVQI12NgAAIABQ' +
  'AABjkB6QAAAABJRU5ErkJggg==',
  'base64'
);

/**
 * Writes extension files to disk under outputDir.
 * Also generates placeholder icons at 16, 48, 128 px.
 *
 * @param {Object} ext       - Parsed extension object
 * @param {string} outputDir - Directory to write files into
 * @returns {string[]} List of written file paths
 */
function writeExtensionFiles(ext, outputDir) {
  const written = [];

  fs.mkdirSync(outputDir, { recursive: true });
  fs.mkdirSync(path.join(outputDir, 'icons'), { recursive: true });

  for (const [filename, content] of Object.entries(ext.files)) {
    if (typeof content !== 'string') {
      console.warn(`  Skipping ${filename}: content is not a string`);
      continue;
    }
    const dest = path.join(outputDir, filename);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, content, 'utf8');
    written.push(dest);
    console.log(`  Wrote: ${filename}`);
  }

  for (const size of [16, 48, 128]) {
    const iconPath = path.join(outputDir, 'icons', `icon${size}.png`);
    if (!fs.existsSync(iconPath)) {
      fs.writeFileSync(iconPath, TINY_PNG);
      written.push(iconPath);
    }
  }

  return written;
}

/**
 * Full pipeline: parse → validate → write.
 *
 * @param {string} rawAIOutput
 * @param {string} [outputDir='./extension_output']
 * @returns {Object} result summary
 */
async function processAIOutput(rawAIOutput, outputDir = './extension_output') {
  console.log('\n─── Parsing AI output ───');
  const parseResult = parseExtensionJSON(rawAIOutput);

  if (!parseResult.ok) {
    console.error('Parse failed:', parseResult.error);
    return { success: false, stage: 'parse', error: parseResult.error };
  }

  console.log('\n─── Validating extension ───');
  const validation = validateExtension(parseResult.data);

  if (validation.errors.length) {
    console.error('Validation errors:');
    validation.errors.forEach(e => console.error('  ✗', e));
  }
  if (validation.warnings.length) {
    console.warn('Validation warnings:');
    validation.warnings.forEach(w => console.warn('  ⚠', w));
  }

  if (!validation.valid) {
    return { success: false, stage: 'validation', errors: validation.errors };
  }

  console.log('\n─── Writing files ───');
  const files = writeExtensionFiles(parseResult.data, outputDir);

  console.log(`\n✓ Extension written to: ${outputDir}`);
  console.log(`  ${files.length} files created`);

  if (parseResult.data.install_instructions) {
    console.log('\nInstall instructions:');
    console.log(' ', parseResult.data.install_instructions);
  }

  return {
    success:       true,
    outputDir,
    filesWritten:  files,
    warnings:      validation.warnings,
    extensionName: parseResult.data.extension_name,
  };
}


// ============================================================
// 6. ERROR STRATEGY
// ============================================================

const ERROR_STRATEGY = [
  {
    problem: 'AI wraps JSON in ```json … ``` fences',
    fix:     'Strip leading/trailing code fence with regex before JSON.parse()',
  },
  {
    problem: 'AI prepends explanation prose before the JSON object',
    fix:     'Slice from first { to last } — discard surrounding text',
  },
  {
    problem: 'Trailing commas in JSON (valid JS, invalid JSON)',
    fix:     'Regex replace ,\\s*} → } and ,\\s*] → ] before parsing',
  },
  {
    problem: 'Unescaped newlines inside string values break JSON',
    fix:     'Pre-process with a JSON5 parser (json5 npm) as fallback strategy',
  },
  {
    problem: 'Missing required permission for used chrome.* API',
    fix:     'Validator auto-detects API usage and flags before write; patch manifest or reprompt',
  },
  {
    problem: 'manifest.json uses MV2 keys (browser_action, background.scripts)',
    fix:     'Validator flags as hard error; reprompt with explicit MV3 correction instruction',
  },
  {
    problem: 'HTML ids referenced in JS do not match popup.html',
    fix:     'Cross-file ID checker emits warnings; reprompt listing each mismatched id',
  },
  {
    problem: 'Partial JSON — AI hits max_tokens mid-object',
    fix:     'Retry with "continue exactly where you left off" + increase max_tokens to ≥4000',
  },
];

/**
 * Builds a retry reprompt from validation results.
 *
 * @param {string[]} errors
 * @param {string[]} warnings
 * @returns {string}
 */
function buildRetryPrompt(errors, warnings) {
  return `Your previous output had the following issues:

ERRORS (must fix):
${errors.map(e => `- ${e}`).join('\n') || '(none)'}

WARNINGS (should fix):
${warnings.map(w => `- ${w}`).join('\n') || '(none)'}

Regenerate the complete JSON output fixing ALL errors above.
Keep the same functionality. Output ONLY the JSON object — no explanation.`.trim();
}


// ============================================================
// 7. DEMO MAIN — run with: node chrome-extension-ai-toolkit.js
// ============================================================

async function main() {
  console.log('='.repeat(60));
  console.log('CHROME EXTENSION AI PROMPT ENGINEER — DEMO');
  console.log('='.repeat(60));

  // Show system prompt length
  console.log(`\nSystem prompt: ${SYSTEM_PROMPT.split('\n').length} lines`);

  // Show sample prompts
  console.log(`\nSample prompts (${SAMPLE_PROMPTS.length} total):`);
  SAMPLE_PROMPTS.forEach(p => console.log(`  [${p.level}] ${p.title}`));

  // Show error strategy
  console.log(`\nError taxonomy (${ERROR_STRATEGY.length} cases):`);
  ERROR_STRATEGY.forEach((e, i) => console.log(`  ${i + 1}. ${e.problem}`));

  // Run the pipeline against the built-in sample output
  console.log('\n' + '─'.repeat(60));
  console.log('Running pipeline on SAMPLE_OUTPUT (Tab Counter)...');

  const result = await processAIOutput(
    JSON.stringify(SAMPLE_OUTPUT),
    path.join(__dirname, 'tab-counter-extension')
  );

  console.log('\nPipeline result:', result.success ? '✓ SUCCESS' : '✗ FAILED');
  if (!result.success) {
    console.error('Errors:', result.errors);
  }

  // Demo retry prompt
  const retryPrompt = buildRetryPrompt(
    ['manifest_version must be 3'],
    ['HTML id="save-btn" not referenced in popup.js']
  );
  console.log('\n' + '─'.repeat(60));
  console.log('Example retry reprompt:\n');
  console.log(retryPrompt);
  console.log('='.repeat(60));
}

// Run demo if executed directly
if (require.main === module) {
  main().catch(console.error);
}


// ============================================================
// EXPORTS
// ============================================================

module.exports = {
  SYSTEM_PROMPT,
  SAMPLE_PROMPTS,
  SAMPLE_OUTPUT,
  ERROR_STRATEGY,
  validateExtension,
  parseExtensionJSON,
  writeExtensionFiles,
  processAIOutput,
  buildRetryPrompt,
};
