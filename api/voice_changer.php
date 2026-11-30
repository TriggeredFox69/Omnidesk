<?php
/**
 * Chatly persona voices (free, built in). The conversion runs in the browser
 * (assets/js/alishba-voice.js): no API, no key, no monthly limit. Chatly company only, never
 * Nunno, Metalink or any other company. Settings in data/voice_settings.json (not in Git).
 *
 *   { "enabled": true, "default_persona": "alishba",
 *     "personas": [ { "id", "name", "note", "pitch", "formant", "expressive", "brightness", "speed", "volume" } ],
 *     "users": { "<user id>": "<persona id>" | "off" } }      // Chatly admins default to default_persona
 *
 * Actions (?action=):
 *   status  GET   signed-in user: { enabled, persona: {...settings} | null }
 *   settings GET  super admin: config + the Chatly company's users
 *   save    POST  super admin: { enabled, default_persona, personas[], users{} }
 */

header('Content-Type: application/json; charset=UTF-8');
header('Cache-Control: no-cache, no-store, must-revalidate');
header('X-Content-Type-Options: nosniff');

require_once __DIR__ . '/session_user.php';

const VS_FILE = __DIR__ . '/../data/voice_settings.json';
const VS_LIMITS = ['pitch' => [150, 340], 'formant' => [1.0, 1.35], 'expressive' => [0.5, 1.8], 'brightness' => [-0.6, 0.8], 'speed' => [0.85, 1.2], 'volume' => [0.5, 1.6]];
// v2: clearly different voices (brightness < 0 = warmer/softer). Keep in sync with alishba-voice.js.
const VS_PRESETS_VERSION = 2;
const VS_PRESETS = [
    ['id' => 'alishba', 'name' => 'Alishba', 'note' => 'Teenage girl, lively',      'pitch' => 270, 'formant' => 1.21, 'expressive' => 1.25, 'brightness' => 0.12,  'speed' => 1.03, 'volume' => 1.0],
    ['id' => 'zara',    'name' => 'Zara',    'note' => 'Young teen, bubbly & fast', 'pitch' => 305, 'formant' => 1.27, 'expressive' => 1.55, 'brightness' => 0.3,   'speed' => 1.09, 'volume' => 1.0],
    ['id' => 'hira',    'name' => 'Hira',    'note' => 'Young woman, calm & warm',  'pitch' => 220, 'formant' => 1.13, 'expressive' => 0.85, 'brightness' => -0.2,  'speed' => 0.97, 'volume' => 1.0],
    ['id' => 'ayesha',  'name' => 'Ayesha',  'note' => 'Soft, mature, slow',        'pitch' => 192, 'formant' => 1.07, 'expressive' => 0.7,  'brightness' => -0.45, 'speed' => 0.93, 'volume' => 1.0],
];

function vsOut(array $d, int $code = 200): void { http_response_code($code); echo json_encode($d, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE); exit; }

/** The company named Chatly (by slug or name); never Nunno (COMP-001) or Metalink (COMP-004). */
function vsChatlyId(): string {
    $list = json_decode((string) @file_get_contents(__DIR__ . '/../data/companies.json'), true);
    foreach ((is_array($list) ? $list : []) as $co) {
        $id = (string) ($co['id'] ?? '');
        if ($id === '' || in_array($id, ['COMP-001', 'COMP-004'], true)) continue;
        if (strtolower((string) ($co['slug'] ?? '')) === 'chatly' || preg_match('/^\s*chatly\b/i', (string) ($co['name'] ?? ''))) return $id;
    }
    return '';
}

function vsPersona(array $p): ?array {
    $id = strtolower(preg_replace('/[^a-z0-9_-]/i', '', (string) ($p['id'] ?? '')));
    $name = trim(mb_substr(strip_tags((string) ($p['name'] ?? '')), 0, 30));
    if ($id === '' || $name === '') return null;
    $out = ['id' => substr($id, 0, 30), 'name' => $name, 'note' => trim(mb_substr(strip_tags((string) ($p['note'] ?? '')), 0, 60))];
    foreach (VS_LIMITS as $k => [$lo, $hi]) {
        $preset = VS_PRESETS[0][$k];
        $v = isset($p[$k]) && is_numeric($p[$k]) ? (float) $p[$k] : $preset;
        $out[$k] = round(max($lo, min($hi, $v)), 3);
    }
    return $out;
}

function vsLoad(): array {
    $c = json_decode((string) @file_get_contents(VS_FILE), true);
    if (!is_array($c)) $c = [];
    // Saved before the v2 voices: the 4 built-in voices take their new, distinct settings once
    // (names, custom voices and who-uses-which are kept).
    if (!empty($c['personas']) && (int) ($c['presets_version'] ?? 1) < VS_PRESETS_VERSION) {
        $byId = array_column(VS_PRESETS, null, 'id');
        foreach ($c['personas'] as &$sp) {
            if (is_array($sp) && isset($byId[$sp['id'] ?? ''])) $sp = array_merge($byId[$sp['id']], ['name' => $sp['name'] ?? $byId[$sp['id']]['name']]);
        }
        unset($sp);
        $c['presets_version'] = VS_PRESETS_VERSION;
        vsSave($c);
    }
    $personas = [];
    foreach ((array) ($c['personas'] ?? VS_PRESETS) as $p) if (is_array($p) && ($q = vsPersona($p))) $personas[$q['id']] = $q;
    if (!$personas) foreach (VS_PRESETS as $p) $personas[$p['id']] = $p;
    $default = (string) ($c['default_persona'] ?? 'alishba');
    if (!isset($personas[$default])) $default = array_key_first($personas);
    $users = [];
    foreach ((array) ($c['users'] ?? []) as $uid => $pid) {
        $pid = (string) $pid;
        if ($pid === 'off' || isset($personas[$pid])) $users[(string) $uid] = $pid;
    }
    return ['enabled' => !array_key_exists('enabled', $c) || !empty($c['enabled']), 'default_persona' => $default,
        'personas' => array_values($personas), 'users' => $users];
}

function vsSave(array $c): bool {
    $c['updated_at'] = date('c');
    $tmp = VS_FILE . '.tmp.' . uniqid('', true);
    if (@file_put_contents($tmp, json_encode($c, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE)) === false) return false;
    return @rename($tmp, VS_FILE);
}

$me = chatlySessionUser();
if (session_status() === PHP_SESSION_ACTIVE) session_write_close();
if (!$me) vsOut(['success' => false, 'error' => 'Please sign in.'], 401);
$action = (string) ($_GET['action'] ?? 'status');
$cfg = vsLoad();
$chatlyId = vsChatlyId();

if ($action === 'status') {
    $persona = null;
    if ($cfg['enabled'] && $chatlyId !== '' && !chatlyIsSuperAdmin($me) && chatlyUserCompany($me) === $chatlyId) {
        $pid = $cfg['users'][(string) ($me['id'] ?? '')] ?? (chatlyIsCompanyAdmin($me) ? $cfg['default_persona'] : 'off');
        foreach ($cfg['personas'] as $p) if ($p['id'] === $pid) { $persona = $p; break; }
    }
    vsOut(['success' => true, 'enabled' => $persona !== null, 'persona' => $persona]);
}

if (!chatlyIsSuperAdmin($me)) vsOut(['success' => false, 'error' => 'Only the super admin can change voices.'], 403);

$chatlyUsers = [];
if ($chatlyId !== '') {
    foreach ((json_decode((string) @file_get_contents(__DIR__ . '/../data/users.json'), true) ?: []) as $u) {
        if (($u['company_id'] ?? '') !== $chatlyId) continue;
        $chatlyUsers[] = ['id' => (string) ($u['id'] ?? ''), 'name' => (string) ($u['name'] ?? ''), 'username' => (string) ($u['username'] ?? ''),
            'role' => (string) ($u['role'] ?? ''), 'admin' => chatlyIsCompanyAdmin($u)];
    }
}

if ($action === 'settings') {
    vsOut(['success' => true, 'config' => $cfg, 'chatly_company' => $chatlyId, 'users' => $chatlyUsers, 'limits' => VS_LIMITS, 'presets' => VS_PRESETS]);
}

if ($action === 'save') {
    if (strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? 'GET')) !== 'POST') vsOut(['success' => false, 'error' => 'Send this as a POST.'], 405);
    $in = json_decode((string) file_get_contents('php://input'), true);
    if (!is_array($in)) vsOut(['success' => false, 'error' => 'Invalid request.'], 400);
    $personas = [];
    foreach (array_slice((array) ($in['personas'] ?? []), 0, 12) as $p) if (is_array($p) && ($q = vsPersona($p))) $personas[$q['id']] = $q;
    if (!$personas) vsOut(['success' => false, 'error' => 'Keep at least one voice.'], 400);
    $default = (string) ($in['default_persona'] ?? '');
    if (!isset($personas[$default])) $default = array_key_first($personas);
    $known = array_flip(array_column($chatlyUsers, 'id'));
    $users = [];
    foreach ((array) ($in['users'] ?? []) as $uid => $pid) {
        $uid = (string) $uid; $pid = (string) $pid;
        if (isset($known[$uid]) && ($pid === 'off' || isset($personas[$pid]))) $users[$uid] = $pid;
    }
    $new = ['enabled' => !empty($in['enabled']), 'default_persona' => $default, 'personas' => array_values($personas), 'users' => $users,
        'presets_version' => VS_PRESETS_VERSION];
    if (!vsSave($new)) vsOut(['success' => false, 'error' => 'Could not save on the server (data folder not writable).'], 500);
    vsOut(['success' => true, 'config' => vsLoad()]);
}

vsOut(['success' => false, 'error' => 'Unknown action.'], 400);
