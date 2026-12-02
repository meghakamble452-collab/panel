<?php
/* ─────────────────────────────────────────────────────────────
   Payment-due auto block — shared helpers
   (used by cron_due.php, login.php, auth_login.php, payments.php,
    masters.php, autoblocks.php)

   Rules
   - seller : due pending > 24 h  → blocked (+ everyone under it)
   - admin  : due pending > 48 h  → blocked (+ everyone under it)
   - master / controller : checked only on Sunday 11:30 AM (weekly),
     any due → blocked (+ everyone under it)
   - "pending since" = later of (last payment, oldest unpaid real key)
   - Already blocked/deactivated members are never touched or listed.
   - Unblocking gives a 24 h grace so the next run does not re-block.
   ───────────────────────────────────────────────────────────── */

const DUE_HOURS  = ['seller' => 24, 'admin' => 48];
const DUE_WEEKLY = ['master', 'controller'];
const DUE_GRACE_HOURS = 24;
const ROLE_TITLE = ['developer'=>'Developer','controller'=>'Controller','master'=>'Master','admin'=>'Admin','seller'=>'Seller'];

function roleTitle(?string $r): string { return ROLE_TITLE[$r ?? ''] ?? ucfirst((string)$r); }

/* Har member ka due + "kab se pending" (unix ts, DB clock) */
function dueTable(): array {
  $all = []; $kids = [];
  foreach (db()->query('SELECT id,username,role,status,parent_id,per_id_rate FROM admins')->fetchAll() as $r) {
    $r['id'] = (int)$r['id']; $r['parent_id'] = (int)$r['parent_id']; $all[$r['id']] = $r;
  }
  foreach ($all as $r) if ($r['parent_id'] && isset($all[$r['parent_id']])) $kids[$r['parent_id']][] = $r['id'];

  // real (non-demo) keys per owner, oldest first
  $keys = [];
  foreach (db()->query("SELECT owner_id, created_at FROM users WHERE deleted_at IS NULL AND key_type<>'demo' ORDER BY created_at, id")->fetchAll() as $k)
    $keys[(int)$k['owner_id']][] = strtotime((string)$k['created_at']);

  $paid = []; $lastPay = [];
  foreach (db()->query('SELECT target_id, COALESCE(SUM(amount),0) s, MAX(CASE WHEN amount>0 THEN created_at END) lp FROM payments WHERE target_id IS NOT NULL GROUP BY target_id')->fetchAll() as $p) {
    $paid[(int)$p['target_id']] = (float)$p['s'];
    $lastPay[(int)$p['target_id']] = $p['lp'] ? strtotime((string)$p['lp']) : 0;
  }

  $out = [];
  foreach ($all as $id => $m) {
    $ts = [];
    foreach (dueSubtree($id, $kids) as $i) foreach ($keys[$i] ?? [] as $t) $ts[] = $t;
    sort($ts);
    $rate = (float)$m['per_id_rate'];
    $p = $paid[$id] ?? 0.0;
    $due = round(count($ts) * $rate - $p, 2);
    $since = 0;
    if ($due > 0.5 && $rate > 0) {
      $covered = (int)floor(max(0.0, $p) / $rate);          // itni keys ka paisa aa chuka
      $oldestUnpaid = $ts[min($covered, count($ts) - 1)] ?? 0;
      $since = max($oldestUnpaid, $lastPay[$id] ?? 0);
    }
    $out[$id] = $m + ['due' => max(0.0, $due), 'since' => $since];
  }
  return [$out, $kids];
}

/* member + uske neeche sab (ids) */
function dueSubtree(int $root, array $kids): array {
  $o = [$root]; $f = [$root];
  for ($i = 0; $i < 6 && $f; $i++) { $n = []; foreach ($f as $p) foreach ($kids[$p] ?? [] as $c) $n[] = $c; $o = array_merge($o, $n); $f = $n; }
  return $o;
}

/* Is member ka due ab kitna hai (payment ke baad check ke liye) */
function dueOf(int $id): float {
  [$t] = dueTable();
  return (float)($t[$id]['due'] ?? 0);
}

/* Ek cause (jiska due tha) ki wajah se block hue sab log wapas active + 24h grace */
function dueReleaseCause(int $causeId, ?int $byId): int {
  $st = db()->prepare('SELECT id, admin_id FROM auto_blocks WHERE cause_id=? AND released_at IS NULL');
  $st->execute([$causeId]);
  $n = 0;
  foreach ($st->fetchAll() as $r) {
    $n += dueReleaseRow((int)$r['id'], (int)$r['admin_id'], $byId);
  }
  return $n;
}
function dueReleaseRow(int $rowId, int $adminId, ?int $byId): int {
  db()->prepare('UPDATE admins SET status="active" WHERE id=? AND status="blocked"')->execute([$adminId]);
  db()->prepare('UPDATE auto_blocks SET released_at=NOW(), released_by=?, grace_until=NOW() + INTERVAL '.DUE_GRACE_HOURS.' HOUR WHERE id=?')
      ->execute([$byId, $rowId]);
  return 1;
}
/* Kisi ek member ko manually activate kiya to uski open auto-block entry band (grace ke saath) */
function dueReleaseMember(int $adminId, ?int $byId): void {
  try {
    $st = db()->prepare('SELECT id FROM auto_blocks WHERE admin_id=? AND released_at IS NULL');
    $st->execute([$adminId]);
    foreach ($st->fetchAll() as $r)
      db()->prepare('UPDATE auto_blocks SET released_at=NOW(), released_by=?, grace_until=NOW() + INTERVAL '.DUE_GRACE_HOURS.' HOUR WHERE id=?')
          ->execute([$byId, (int)$r['id']]);
  } catch (Throwable $e) {}
}

/* Is member ki open auto-block entry (kiske due ki wajah se) */
function dueOpenBlock(int $adminId): ?array {
  try {
    $st = db()->prepare('SELECT cause_id, cause_role, cause_name, due FROM auto_blocks WHERE admin_id=? AND released_at IS NULL ORDER BY id DESC LIMIT 1');
    $st->execute([$adminId]);
    return $st->fetch() ?: null;
  } catch (Throwable $e) { return null; }
}
