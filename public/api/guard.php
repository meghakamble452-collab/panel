<?php
require __DIR__.'/config.php';
date_default_timezone_set('Asia/Kolkata');

/* Session sirf aaj ke din ke liye: raat 12 baje tak valid, naya din = naya login */
function secsToMidnight(): int { return max(60, strtotime('tomorrow') - time()); }
ini_set('session.gc_maxlifetime', '86400');
session_set_cookie_params(['lifetime'=>secsToMidnight(),'path'=>'/','httponly'=>true,'secure'=>true,'samesite'=>'Lax']);
session_start();

const ROLES = ['developer','controller','master','admin','seller'];
function rk(string $r): int { $i = array_search($r, ROLES, true); return $i === false ? 99 : $i; }
function belowRoles(string $r): array { return array_slice(ROLES, rk($r) + 1); }
function parentRoleOf(string $r): ?string { $i = rk($r); return $i > 0 && $i < 99 ? ROLES[$i - 1] : null; }

function jj($a, int $code = 200): void { http_response_code($code); header('Content-Type: application/json; charset=utf-8'); header('Cache-Control: no-store'); echo json_encode($a, JSON_UNESCAPED_UNICODE); exit; }
function body(): array { return json_decode(file_get_contents('php://input'), true) ?: []; }

function me(): ?array {
  $today = date('Y-m-d');
  // purane din ka session khatam
  if (!empty($_SESSION['uid']) && ($_SESSION['day'] ?? '') !== $today) { $_SESSION = []; }
  // browser band karke khola ho to aaj ke token se wapas login
  if (empty($_SESSION['uid']) && !empty($_COOKIE['pt']) && preg_match('/^[a-f0-9]{64}$/', (string)$_COOKIE['pt'])) {
    try {
      $t = db()->prepare('SELECT admin_id FROM panel_tokens WHERE token=? AND day=? LIMIT 1');
      $t->execute([$_COOKIE['pt'], $today]);
      $aid = $t->fetchColumn();
      if ($aid) { $_SESSION['uid'] = (int)$aid; $_SESSION['day'] = $today; }
    } catch (Throwable $e) {}
  }
  if (empty($_SESSION['uid'])) return null;
  $st = db()->prepare('SELECT * FROM admins WHERE id=? AND status="active"');
  $st->execute([$_SESSION['uid']]); return $st->fetch() ?: null;
}
function need(): array { $u = me(); if (!$u) jj(['error'=>'Not logged in'], 401); return $u; }

/* Mere neeche ke saare member ids (khud ko mila ke). Developer = [] matlab sab. */
function subIds(array $u): array {
  if ($u['role'] === 'developer') return [];
  $ids = [(int)$u['id']]; $f = [(int)$u['id']];
  for ($i = 0; $i < 6 && $f; $i++) {
    $in = implode(',', $f);
    $rows = db()->query("SELECT id FROM admins WHERE parent_id IN ($in)")->fetchAll();
    $f = array_map(fn($r) => (int)$r['id'], $rows);
    $ids = array_merge($ids, $f);
  }
  return $ids;
}
function inScope(array $ids, int $id): bool { return !$ids || in_array($id, $ids, true); }

/* Kisi member ka poora subtree (us member ko mila ke) — $all = [id => row] */
function subtreeOf(int $rootId, array $kids): array {
  $out = [$rootId]; $f = [$rootId];
  for ($i = 0; $i < 6 && $f; $i++) {
    $n = [];
    foreach ($f as $p) foreach ($kids[$p] ?? [] as $c) $n[] = $c;
    $out = array_merge($out, $n); $f = $n;
  }
  return $out;
}

function logAct(array $u, string $action, ?int $tid = null, ?string $tname = null, ?string $trole = null, string $note = ''): void {
  try {
    db()->prepare('INSERT INTO admin_logs (actor_id,actor_role,action,target_id,target_name,target_role,note,ip) VALUES (?,?,?,?,?,?,?,?)')
        ->execute([(int)$u['id'], $u['role'], $action, $tid, $tname, $trole, $note, clientIp()]);
  } catch (Throwable $e) {}
}
function clientIp(): string {
  foreach (['HTTP_CF_CONNECTING_IP','HTTP_X_FORWARDED_FOR','REMOTE_ADDR'] as $k)
    if (!empty($_SERVER[$k])) return substr(trim(explode(',', (string)$_SERVER[$k])[0]), 0, 45);
  return '';
}
function vDate(string $s): string { return preg_match('/^\d{4}-\d{2}-\d{2}$/', $s) ? $s : ''; }
