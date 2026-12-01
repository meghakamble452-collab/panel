<?php
/* Shared helpers: member tree + aggregates (used by masters.php and dashboard.php) */
/* scope ke saare members ek baar me */
function scopeMembers(array $ids): array {
  $w = $ids ? ' WHERE a.id IN ('.implode(',', $ids).')' : '';
  $rows = db()->query('SELECT a.id,a.username,a.pass_plain,a.role,a.status,a.per_id_rate,a.created_at,a.parent_id,
      p.username parent_name, p.role parent_role
    FROM admins a LEFT JOIN admins p ON p.id=a.parent_id'.$w)->fetchAll();
  $all = []; $kids = [];
  foreach ($rows as $r) { $r['id'] = (int)$r['id']; $r['parent_id'] = (int)$r['parent_id']; $all[$r['id']] = $r; }
  foreach ($all as $r) if ($r['parent_id'] && isset($all[$r['parent_id']])) $kids[$r['parent_id']][] = $r['id'];
  return [$all, $kids];
}
function userAgg(array $ids): array {
  $w = $ids ? ' AND owner_id IN ('.implode(',', $ids).')' : '';
  $out = [];
  foreach (db()->query("SELECT owner_id, COUNT(*) total, SUM(active=1) active, SUM(paid=1) paid, SUM(paid=0) unpaid,
      SUM(key_type='demo') demo, SUM(key_type<>'demo') real_n,
      SUM(DATE(created_at)=CURDATE()) today, SUM(key_type<>'demo' AND DATE(created_at)=CURDATE()) today_real,
      SUM(created_at >= NOW() - INTERVAL 7 DAY) week
    FROM users WHERE deleted_at IS NULL $w GROUP BY owner_id")->fetchAll() as $r) $out[(int)$r['owner_id']] = $r;
  return $out;
}
function bookAgg(array $ids): array {
  $w = $ids ? ' WHERE x.owner_id IN ('.implode(',', $ids).')' : '';
  $out = [];
  try {
    foreach (db()->query("SELECT x.owner_id, COUNT(*) total, SUM(a.status='Success') ok
      FROM activities a JOIN users x ON x.id=a.user_id $w GROUP BY x.owner_id")->fetchAll() as $r) $out[(int)$r['owner_id']] = $r;
  } catch (Throwable $e) {}
  return $out;
}
function payAgg(): array {
  $out = [];
  foreach (db()->query('SELECT target_id, COALESCE(SUM(amount),0) s FROM payments WHERE target_id IS NOT NULL GROUP BY target_id')->fetchAll() as $r)
    $out[(int)$r['target_id']] = (float)$r['s'];
  return $out;
}
const UKEYS = ['total','active','paid','unpaid','demo','real_n','today','today_real','week'];

/* Ek member ka bill: uske poore subtree ki real keys x uska rate */
function memberDue(array $m, array $kids, array $ua, array $pa): float {
  $real = 0; foreach (subtreeOf((int)$m['id'], $kids) as $i) $real += (int)($ua[$i]['real_n'] ?? 0);
  return $real * (float)$m['per_id_rate'] - ($pa[(int)$m['id']] ?? 0);
}
