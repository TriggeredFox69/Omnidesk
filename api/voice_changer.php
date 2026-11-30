<?php
/**
 * "Alishba" voice for Chatly's own admin: is it on for the signed-in user?
 *
 * The conversion itself runs in the browser (assets/js/alishba-voice.js): free, offline, no
 * API key and no monthly limit. (It replaced ElevenLabs, whose free plan was not allowed for
 * business use and got blocked from servers.) Only the Chatly company's admin account(s) get it;
 * never Nunno, Metalink or any other company, and never closers.
 *
 *   GET ?action=status  ->  { success, enabled, persona }
 */

header('Content-Type: application/json; charset=UTF-8');
header('Cache-Control: no-cache, no-store, must-revalidate');
header('X-Content-Type-Options: nosniff');

require_once __DIR__ . '/session_user.php';

const VC_PERSONA = 'Alishba';

function vcOut(array $d, int $code = 200): void { http_response_code($code); echo json_encode($d, JSON_UNESCAPED_SLASHES); exit; }

/** The company named Chatly (by slug or name), never Nunno (COMP-001) or Metalink (COMP-004). */
function vcIsChatly(string $companyId): bool {
    if ($companyId === '' || in_array($companyId, ['COMP-001', 'COMP-004', 'GLOBAL'], true)) return false;
    $list = json_decode((string) @file_get_contents(__DIR__ . '/../data/companies.json'), true);
    foreach ((is_array($list) ? $list : []) as $co) {
        if (($co['id'] ?? '') !== $companyId) continue;
        return strtolower((string) ($co['slug'] ?? '')) === 'chatly' || preg_match('/^\s*chatly\b/i', (string) ($co['name'] ?? '')) === 1;
    }
    return false;
}

$me = chatlySessionUser();
if (session_status() === PHP_SESSION_ACTIVE) session_write_close();
if (!$me) vcOut(['success' => false, 'error' => 'Please sign in.'], 401);

$on = chatlyIsCompanyAdmin($me) && !chatlyIsSuperAdmin($me) && vcIsChatly(chatlyUserCompany($me));
vcOut(['success' => true, 'enabled' => $on, 'persona' => $on ? VC_PERSONA : '']);
