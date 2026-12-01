<?php
require __DIR__.'/guard.php';
require __DIR__.'/lib_tree.php';
$u = need(); $ids = subIds($u); $myId = (int)$u['id'];
$from = vDate((string)($_GET['from'] ?? ''));
$to   = vDate((string)($_GET['to'] ?? ''));

$dr = function (string $col) use ($from, $to): string {
  $s = '';
  if ($from) $s .= " AND DATE($col) >= '$from'";
  if ($to)   $s .= " AND DATE($col) <= '$to'";
  return $s;
};
$c = fn(string $s): int => (int)db()->query($s)->fetchColumn();
$own = $ids ? ' AND x.owner_id IN ('.implode(',', $ids).')' : '';
$hide = $u['role'] === 'developer' ? '' : " AND x.keycode <> 'NXDEV2026MASTER'";

// mere neeche ke roles ke member count (sab, blocked bhi)
$members = [];
foreach (belowRoles($u['role']) as $r) {
  $members[$r] = $c("SELECT COUNT(*) FROM admins a WHERE a.role='$r' AND a.id <> $myId"
    .($ids ? ' AND a.id IN ('.implode(',', $ids).')' : '').$dr('a.created_at'));
}

// har role me kitne blocked hain aur kitno ka payment baaki hai (abhi ki halat, date filter nahi)
$flags = [];
foreach (belowRoles($u['role']) as $r) $flags[$r] = ['blocked'=>0, 'due'=>0];
try {
  [$all, $kids] = scopeMembers($ids);
  $ua = userAgg($ids); $pa = payAgg();
  foreach ($all as $m) {
    if ($m['id'] === $myId || !isset($flags[$m['role']])) continue;
    if ($m['status'] !== 'active') $flags[$m['role']]['blocked']++;
    if (memberDue($m, $kids, $ua, $pa) > 0) $flags[$m['role']]['due']++;
  }
} catch (Throwable $e) {}

// Payment: mera khud ka (upar wale ko dena hai) + meri team ka (seedhe neeche walon se lena hai)
$bill = function (array $m) use (&$kids, &$ua, &$pa): array {
  $real = 0; foreach (subtreeOf((int)$m['id'], $kids) as $i) $real += (int)($ua[$i]['real_n'] ?? 0);
  $billed = $real * (float)$m['per_id_rate']; $paid = (float)($pa[(int)$m['id']] ?? 0);
  return ['total'=>$billed, 'paid'=>min($paid, $billed), 'pending'=>max(0, $billed - $paid)];
};
$pay = ['own'=>null, 'team'=>['total'=>0, 'paid'=>0, 'pending'=>0, 'members'=>0]];
try {
  if (!isset($all)) { [$all, $kids] = scopeMembers($ids); $ua = userAgg($ids); $pa = payAgg(); }
  if ($u['role'] !== 'developer') {
    // apna bill poore tree se nikalna padega (mera subtree)
    $pay['own'] = $bill(['id'=>$myId, 'per_id_rate'=>$u['per_id_rate']]);
  }
  foreach ($kids[$myId] ?? [] as $cid) {
    if (!isset($all[$cid])) continue;
    $b = $bill($all[$cid]);
    $pay['team']['total'] += $b['total']; $pay['team']['paid'] += $b['paid']; $pay['team']['pending'] += $b['pending'];
    $pay['team']['members']++;
  }
} catch (Throwable $e) {}

// Aaj kitne software (keys) khule — login_logs se, sirf mere neeche ki keys
$opened = null;
try {
  $opened = (int)db()->query("SELECT COUNT(DISTINCT l.keycode) FROM login_logs l
    LEFT JOIN users x ON x.id=l.user_id
    WHERE l.result LIKE 'ok%' AND DATE(l.created_at)=CURDATE()"
    .($ids ? ' AND x.owner_id IN ('.implode(',', $ids).')' : '')
    .($u['role'] === 'developer' ? '' : " AND l.keycode <> 'NXDEV2026MASTER'"))->fetchColumn();
} catch (Throwable $e) { $opened = null; }

$k = db()->query("SELECT COUNT(*) total, COALESCE(SUM(x.active=1),0) active, COALESCE(SUM(x.paid=1),0) paid,
    COALESCE(SUM(x.paid=0),0) unpaid, COALESCE(SUM(x.key_type='demo'),0) demo
  FROM users x WHERE x.deleted_at IS NULL $own $hide".$dr('x.created_at'))->fetch();

$bk = ['total'=>0, 'success'=>0];
try {
  $bk = db()->query("SELECT COUNT(*) total, COALESCE(SUM(a.status='Success'),0) success FROM activities a
    JOIN users x ON x.id=a.user_id WHERE 1 $own".$dr('a.created_at'))->fetch();
} catch (Throwable $e) {}

$out = [
  'roles'   => belowRoles($u['role']),
  'members' => $members,
  'flags'   => $flags,
  'pay'     => $pay,
  'opened'  => $opened,
  'rate'    => (float)($u['per_id_rate'] ?? 0),
  'keys'    => array_map('intval', $k),
  'booked'  => ['total'=>(int)$bk['total'], 'success'=>(int)$bk['success']],
];

// sirf developer: aaj kaun kaun login hua
if ($u['role'] === 'developer') {
  $by = []; foreach (ROLES as $r) $by[$r] = ['logins'=>0, 'people'=>0];
  foreach (db()->query("SELECT actor_role r, COUNT(*) n, COUNT(DISTINCT actor_id) p FROM admin_logs
      WHERE action='login' AND DATE(created_at)=CURDATE() AND actor_id <> $myId GROUP BY actor_role")->fetchAll() as $r)
    if (isset($by[$r['r']])) $by[$r['r']] = ['logins'=>(int)$r['n'], 'people'=>(int)$r['p']];
  $list = db()->query("SELECT l.id, a.username, l.actor_role role, l.ip, l.created_at, p.username parent
    FROM admin_logs l LEFT JOIN admins a ON a.id=l.actor_id LEFT JOIN admins p ON p.id=a.parent_id
    WHERE l.action='login' AND DATE(l.created_at)=CURDATE() AND l.actor_id <> $myId ORDER BY l.id DESC LIMIT 300")->fetchAll();
  $out['logins'] = ['by_role'=>$by, 'list'=>$list];
}
jj($out);
