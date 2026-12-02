<?php
/* Auto-blocked list (payment due) + one-click unblock */
require __DIR__.'/guard.php';
require __DIR__.'/lib_due.php';
$u = need(); $ids = subIds($u);
if ($u['role'] === 'seller') jj(['error'=>'Access denied'], 403);
$me = (int)$u['id'];
// sirf mere neeche wale causes (khud ka nahi)
$sc = $ids ? ' AND b.cause_id IN ('.implode(',', $ids).') AND b.cause_id <> '.$me : '';

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
  $a = (string)($_GET['action'] ?? '');
  if ($a === 'release') {
    $cid = (int)($_GET['cause'] ?? 0);
    if (!$cid || !inScope($ids, $cid) || ($ids && $cid === $me)) jj(['error'=>'Access denied'], 403);
    $n = dueReleaseCause($cid, $me);
    logAct($u, 'auto_unblock', $cid, null, null, $n.' members');
    jj(['ok'=>true, 'count'=>$n]);
  }
  if ($a === 'releaseall') {
    $n = 0;
    foreach (db()->query('SELECT DISTINCT b.cause_id FROM auto_blocks b WHERE b.released_at IS NULL'.$sc)->fetchAll() as $r)
      $n += dueReleaseCause((int)$r['cause_id'], $me);
    logAct($u, 'auto_unblock_all', null, null, null, $n.' members');
    jj(['ok'=>true, 'count'=>$n]);
  }
  jj(['error'=>'Unknown action'], 400);
}

/* ───────── Block log (developer dashboard): run → cause → members, filters ke saath ───────── */
if (isset($_GET['log'])) {
  if ($u['role'] !== 'developer') jj(['error'=>'Developer only'], 403);
  $w = ['1']; $ar = [];
  if ($f = vDate((string)($_GET['from'] ?? ''))) { $w[] = 'DATE(b.blocked_at) >= ?'; $ar[] = $f; }
  if ($t2 = vDate((string)($_GET['to'] ?? ''))) { $w[] = 'DATE(b.blocked_at) <= ?'; $ar[] = $t2; }
  $role = (string)($_GET['role'] ?? '');
  if (in_array($role, ['seller','admin','master','controller'], true)) { $w[] = 'b.cause_role = ?'; $ar[] = $role; }
  $kind = (string)($_GET['kind'] ?? '');
  if (in_array($kind, ['regular','weekly'], true)) { $w[] = 'COALESCE(r.kind,"regular") = ?'; $ar[] = $kind; }
  $stt = (string)($_GET['status'] ?? '');
  if ($stt === 'blocked') $w[] = 'b.released_at IS NULL'; elseif ($stt === 'released') $w[] = 'b.released_at IS NOT NULL';
  $q = trim((string)($_GET['q'] ?? ''));
  if ($q !== '') { $w[] = '(b.admin_name LIKE ? OR b.cause_name LIKE ?)'; $ar[] = "%$q%"; $ar[] = "%$q%"; }

  $st = db()->prepare('SELECT b.*, r.kind run_kind, r.ran_at, r.blocked run_blocked, rb.username released_by_name
    FROM auto_blocks b LEFT JOIN due_runs r ON r.id=b.batch_id LEFT JOIN admins rb ON rb.id=b.released_by
    WHERE '.implode(' AND ', $w).' ORDER BY b.batch_id DESC, b.id ASC LIMIT 3000');
  $st->execute($ar);
  $runs = []; $sum = ['runs'=>0, 'blocked'=>0, 'still'=>0, 'released'=>0, 'causes'=>0];
  $causeSeen = [];
  foreach ($st->fetchAll() as $r) {
    $bid = (int)$r['batch_id'];
    if (!isset($runs[$bid])) $runs[$bid] = ['id'=>$bid, 'kind'=>$r['run_kind'] ?: 'regular', 'at'=>$r['ran_at'] ?: $r['blocked_at'], 'total'=>(int)$r['run_blocked'], 'causes'=>[]];
    $ck = (int)$r['cause_id'];
    if (!isset($runs[$bid]['causes'][$ck])) {
      $runs[$bid]['causes'][$ck] = ['id'=>$ck, 'name'=>$r['cause_name'], 'role'=>$r['cause_role'], 'due'=>(float)$r['due'], 'members'=>[]];
      $causeSeen[$bid.'-'.$ck] = true;
    }
    $runs[$bid]['causes'][$ck]['members'][] = ['id'=>(int)$r['admin_id'], 'name'=>$r['admin_name'], 'role'=>$r['admin_role'], 'self'=>$r['reason'] === 'due',
      'released_at'=>$r['released_at'], 'released_by'=>$r['released_by_name'], 'auto'=>$r['released_at'] && !$r['released_by']];
    $sum['blocked']++; $r['released_at'] ? $sum['released']++ : $sum['still']++;
  }
  foreach ($runs as &$x) { $x['causes'] = array_values($x['causes']); $x['shown'] = array_sum(array_map(fn($c) => count($c['members']), $x['causes'])); }
  unset($x);
  $sum['runs'] = count($runs); $sum['causes'] = count($causeSeen);
  jj(['runs'=>array_values($runs), 'summary'=>$sum]);
}

$open = ($_GET['view'] ?? 'open') !== 'released';
$rows = db()->query('SELECT b.* FROM auto_blocks b WHERE '.($open ? 'b.released_at IS NULL' : 'b.released_at IS NOT NULL AND b.released_at > NOW() - INTERVAL 30 DAY')
  .$sc.' ORDER BY b.id DESC LIMIT 2000')->fetchAll();

// cause ke hisaab se group
$g = [];
foreach ($rows as $r) {
  $k = $r['cause_id'].'-'.($open ? 'o' : $r['batch_id']);
  if (!isset($g[$k])) $g[$k] = ['cause_id'=>(int)$r['cause_id'], 'cause_name'=>$r['cause_name'], 'cause_role'=>$r['cause_role'],
    'due'=>(float)$r['due'], 'blocked_at'=>$r['blocked_at'], 'released_at'=>$r['released_at'], 'members'=>[]];
  $g[$k]['members'][] = ['id'=>(int)$r['admin_id'], 'username'=>$r['admin_name'], 'role'=>$r['admin_role'], 'self'=>$r['reason'] === 'due'];
}
// current due bhi (payment ke baad kitna bacha)
if ($open && $g) {
  [$t] = dueTable();
  foreach ($g as &$x) $x['due_now'] = (float)($t[$x['cause_id']]['due'] ?? 0);
  unset($x);
}
$last = db()->query('SELECT kind, ran_at, blocked FROM due_runs WHERE blocked > 0 ORDER BY id DESC LIMIT 1')->fetch() ?: null;
jj(['groups'=>array_values($g), 'last_run'=>$last]);
