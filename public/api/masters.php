<?php
require __DIR__.'/guard.php';
require __DIR__.'/lib_tree.php';
require __DIR__.'/lib_due.php';
$u = need(); $ids = subIds($u); $myId = (int)$u['id'];
$canCreate = belowRoles($u['role']);
if ($u['role'] === 'seller') $canCreate = [];


/* ───────── Dropdown: kis ke neeche banana hai (?parents=master) ───────── */
if (isset($_GET['parents'])) {
  $role = (string)$_GET['parents'];
  if (!in_array($role, ROLES, true) || rk($role) <= rk($u['role'])) jj([]);
  [$all, $kids] = scopeMembers($ids);
  $ua = $role === 'seller' ? userAgg($ids) : [];
  $out = [];
  foreach ($all as $r) {
    if ($r['role'] !== $role) continue;   // blocked bhi bhejo, frontend unhe disabled dikhata hai
    $out[] = ['id'=>$r['id'], 'username'=>$r['username'], 'role'=>$r['role'], 'status'=>$r['status'], 'created_at'=>$r['created_at'],
      'parent'=>$r['parent_name'], 'kids'=>count($kids[$r['id']] ?? []),
      'keys'=>(int)($ua[$r['id']]['total'] ?? 0)];
  }
  usort($out, fn($a, $b) => strcmp((string)$b['created_at'], (string)$a['created_at']));
  jj($out);
}

/* ───────── Journey: ek member ki poori detail (?journey=ID) ───────── */
if (isset($_GET['journey'])) {
  $jid = (int)$_GET['journey'];
  if (!inScope($ids, $jid)) jj(['error'=>'Access denied'], 403);
  [$all, $kids] = scopeMembers([]);   // chain ke liye poora tree
  if (!isset($all[$jid])) jj(['error'=>'Member not found'], 404);
  $m = $all[$jid];
  $tree = subtreeOf($jid, $kids);
  $ua = userAgg($tree); $ba = bookAgg($tree); $pa = payAgg();

  // upar ki chain (sirf jitna mujhe dikhna chahiye)
  $chain = []; $p = $m['parent_id']; $guard = 0;
  while ($p && isset($all[$p]) && $guard++ < 8) {
    if (!inScope($ids, $p) && $p !== $myId) break;
    array_unshift($chain, ['id'=>$p, 'username'=>$all[$p]['username'], 'role'=>$all[$p]['role']]);
    $p = $all[$p]['parent_id'];
  }

  $sum = function (array $set) use ($ua, $ba) {
    $s = array_fill_keys(UKEYS, 0); $s['booked'] = 0; $s['success'] = 0;
    foreach ($set as $i) {
      foreach (UKEYS as $k) $s[$k] += (int)($ua[$i][$k] ?? 0);
      $s['booked'] += (int)($ba[$i]['total'] ?? 0); $s['success'] += (int)($ba[$i]['ok'] ?? 0);
    }
    return $s;
  };

  // har level (role) ke members
  $levels = [];
  foreach (belowRoles($m['role']) as $role) {
    $items = [];
    foreach ($tree as $i) {
      if ($i === $jid || ($all[$i]['role'] ?? '') !== $role) continue;
      $st = subtreeOf($i, $kids); $s = $sum($st);
      $cnt = [];
      foreach (belowRoles($role) as $br) $cnt[$br] = count(array_filter($st, fn($x) => $x !== $i && ($all[$x]['role'] ?? '') === $br));
      $items[] = ['id'=>$i, 'username'=>$all[$i]['username'], 'status'=>$all[$i]['status'], 'created_at'=>$all[$i]['created_at'],
        'parent'=>$all[$i]['parent_name'], 'counts'=>$cnt, 'users'=>$s['total'], 'paid'=>$s['paid'], 'unpaid'=>$s['unpaid'],
        'demo'=>$s['demo'], 'booked'=>$s['booked'], 'success'=>$s['success']];
    }
    usort($items, fn($a, $b) => strcmp((string)$b['created_at'], (string)$a['created_at']));
    $levels[] = ['role'=>$role, 'count'=>count($items), 'items'=>array_slice($items, 0, 300)];
  }

  $tot = $sum($tree);
  $billed = $tot['real_n'] * (float)$m['per_id_rate'];
  $paidAmt = $pa[$jid] ?? 0;

  $by = db()->prepare("SELECT a.username, a.role, l.created_at FROM admin_logs l LEFT JOIN admins a ON a.id=l.actor_id
    WHERE l.action='create' AND l.target_id=? ORDER BY l.id ASC LIMIT 1");
  $by->execute([$jid]); $createdBy = $by->fetch() ?: null;

  $lg = db()->prepare('SELECT id,action,target_name,target_role,note,ip,created_at FROM admin_logs WHERE actor_id=? ORDER BY id DESC LIMIT 40');
  $lg->execute([$jid]);

  jj([
    'member'=>['id'=>$jid, 'username'=>$m['username'], 'role'=>$m['role'], 'status'=>$m['status'], 'created_at'=>$m['created_at'],
      'rate'=>(float)$m['per_id_rate'], 'parent'=>$m['parent_name'], 'parent_role'=>$m['parent_role'], 'created_by'=>$createdBy],
    'chain'=>$chain, 'levels'=>$levels, 'users'=>$tot,
    'money'=>['billed'=>$billed, 'paid'=>$paidAmt, 'due'=>max(0, $billed - $paidAmt)],
    'logs'=>array_map(function ($r) use ($u) { if ($u['role'] !== 'developer') $r['ip'] = null; return $r; }, $lg->fetchAll()),
  ]);
}

/* ───────── Naya member ───────── */
if ($_SERVER['REQUEST_METHOD'] === 'POST' && !isset($_GET['action'])) {
  $b = body();
  $un = trim((string)($b['username'] ?? '')); $pw = (string)($b['password'] ?? '');
  $role = (string)($b['role'] ?? '');
  $rate = (float)($b['rate'] ?? 500);
  if (!in_array($role, $canCreate, true)) jj(['error'=>'You cannot create this role'], 403);
  if (!preg_match('/^[A-Za-z0-9_.@-]{3,40}$/', $un)) jj(['error'=>'Username must be 3-40 characters (A-Z, 0-9, _ . @ -)'], 422);
  if (strlen($pw) < 4) jj(['error'=>'Password must be at least 4 characters'], 422);
  if ($rate < 0) jj(['error'=>'Invalid rate'], 422);

  $pRole = parentRoleOf($role);
  if ($pRole === $u['role']) { $parent = $u; }
  else {
    $pid = (int)($b['parent_id'] ?? 0);
    if (!$pid) jj(['error'=>'Please choose the '.$pRole.' this '.$role.' will be created under'], 422);
    if (!inScope($ids, $pid)) jj(['error'=>'This '.$pRole.' is not under you'], 403);
    $ps = db()->prepare('SELECT * FROM admins WHERE id=? LIMIT 1'); $ps->execute([$pid]); $parent = $ps->fetch();
    if (!$parent || $parent['role'] !== $pRole) jj(['error'=>'Invalid '.$pRole.' selected'], 422);
    if ($parent['status'] !== 'active') jj(['error'=>$parent['username'].' is blocked — cannot create members under it'], 422);
  }

  $ex = db()->prepare('SELECT 1 FROM admins WHERE username=? LIMIT 1'); $ex->execute([$un]);
  if ($ex->fetch()) jj(['error'=>'This username already exists — please choose another'], 409);
  try {
    db()->prepare('INSERT INTO admins (username,pass_hash,pass_plain,role,parent_id,per_id_rate) VALUES (?,?,?,?,?,?)')
        ->execute([$un, password_hash($pw, PASSWORD_BCRYPT), $pw, $role, (int)$parent['id'], $rate]);
  } catch (PDOException $e) { jj(['error'=>'This username already exists — please choose another'], 409); }
  $nid = (int)db()->lastInsertId();
  logAct($u, 'create', $nid, $un, $role, 'under '.$parent['role'].' '.$parent['username'].' · rate ₹'.$rate);
  jj(['ok'=>true, 'member'=>['id'=>$nid, 'username'=>$un, 'password'=>$pw, 'role'=>$role, 'rate'=>$rate,
      'parent'=>$parent['username'], 'parent_role'=>$parent['role']]]);
}

/* ───────── Actions ───────── */
if (isset($_GET['action'])) {
  $id = (int)($_GET['id'] ?? 0);
  $st = db()->prepare('SELECT id,username,role FROM admins WHERE id=? LIMIT 1');
  $st->execute([$id]); $t = $st->fetch();
  if (!$t) jj(['error'=>'Account not found'], 404);
  if (!inScope($ids, $id)) jj(['error'=>'Access denied'], 403);
  if ($id === $myId) jj(['error'=>'You cannot do this on your own account'], 409);

  switch ($_GET['action']) {
    case 'delete':
      if (!in_array($t['role'], $canCreate, true)) jj(['error'=>'You can only delete roles below you'], 403);
      $k = db()->prepare('SELECT COUNT(*) FROM admins WHERE parent_id=?'); $k->execute([$id]);
      if ((int)$k->fetchColumn() > 0) jj(['error'=>$t['username'].' has members under it — remove them first or block instead'], 409);
      $k = db()->prepare('SELECT COUNT(*) FROM users WHERE owner_id=? AND deleted_at IS NULL'); $k->execute([$id]);
      if ((int)$k->fetchColumn() > 0) jj(['error'=>$t['username'].' has keys — cannot delete, block instead'], 409);
      db()->prepare('DELETE FROM admins WHERE id=?')->execute([$id]);
      logAct($u, 'delete', $id, $t['username'], $t['role']);
      break;
    case 'activate':
      db()->prepare('UPDATE admins SET status="active" WHERE id=?')->execute([$id]);
      dueReleaseMember($id, (int)$u['id']);   // auto-block entry band + 24h grace
      logAct($u, 'activate', $id, $t['username'], $t['role']);
      break;
    case 'block':
      db()->prepare('UPDATE admins SET status="blocked" WHERE id=?')->execute([$id]);
      logAct($u, 'block', $id, $t['username'], $t['role']);
      break;
    case 'setpass':
      $p = (string)($_GET['p'] ?? '');
      if (strlen($p) < 4) jj(['error'=>'Password must be at least 4 characters'], 422);
      db()->prepare('UPDATE admins SET pass_plain=?, pass_hash=? WHERE id=?')->execute([$p, password_hash($p, PASSWORD_BCRYPT), $id]);
      logAct($u, 'setpass', $id, $t['username'], $t['role']);
      break;
    default: jj(['error'=>'Invalid action'], 422);
  }
  jj(['ok'=>true]);
}

/* ───────── List ───────── */
[$all, $kids] = scopeMembers($ids);
$ua = userAgg($ids); $ba = bookAgg($ids); $pa = payAgg();
$lc = [];
foreach (db()->query('SELECT actor_id, COUNT(*) c FROM admin_logs GROUP BY actor_id')->fetchAll() as $r) $lc[(int)$r['actor_id']] = (int)$r['c'];

// payment-due ki wajah se auto-block hue members
$abk = [];
try { foreach (db()->query('SELECT DISTINCT admin_id FROM auto_blocks WHERE released_at IS NULL')->fetchAll() as $x) $abk[(int)$x['admin_id']] = true; } catch (Throwable $e) {}

$out = [];
foreach ($all as $r) {
  if ($r['id'] === $myId) continue;
  $tree = subtreeOf($r['id'], $kids);
  $s = array_fill_keys(UKEYS, 0); $bk = 0; $ok = 0;
  foreach ($tree as $i) {
    foreach (UKEYS as $k) $s[$k] += (int)($ua[$i][$k] ?? 0);
    $bk += (int)($ba[$i]['total'] ?? 0); $ok += (int)($ba[$i]['ok'] ?? 0);
  }
  $cnt = [];
  foreach (belowRoles($r['role']) as $br) $cnt[$br] = count(array_filter($tree, fn($x) => $x !== $r['id'] && ($all[$x]['role'] ?? '') === $br));
  $rate = (float)$r['per_id_rate'];
  $billed = $s['real_n'] * $rate; $paid = $pa[$r['id']] ?? 0;
  $out[] = [
    'id'=>$r['id'], 'username'=>$r['username'], 'pass_plain'=>$r['pass_plain'], 'role'=>$r['role'], 'status'=>$r['status'],
    'created_at'=>$r['created_at'], 'rate'=>$rate, 'parent'=>$r['parent_name'], 'parent_role'=>$r['parent_role'],
    'counts'=>$cnt, 'users'=>$s['total'], 'active_users'=>$s['active'], 'paid_users'=>$s['paid'], 'unpaid_users'=>$s['unpaid'],
    'demo_users'=>$s['demo'], 'today'=>$s['today'], 'week'=>$s['week'], 'today_reward'=>$s['today_real'] * $rate,
    'booked'=>$bk, 'success'=>$ok, 'billed'=>$billed, 'paid_amt'=>$paid, 'due'=>max(0, $billed - $paid),
    'act_count'=>$lc[$r['id']] ?? 0, 'auto_block'=>isset($abk[$r['id']]),
  ];
}
usort($out, fn($a, $b) => $b['id'] <=> $a['id']);
jj($out);
