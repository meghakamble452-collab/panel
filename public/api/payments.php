<?php
require __DIR__.'/guard.php';
require __DIR__.'/lib_due.php';
$u = need(); $ids = subIds($u);
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
  if ($u['role'] === 'seller') jj(['error'=>'You cannot add payments'], 403);
  $b = body();
  $amt = round((float)($b['amount'] ?? 0), 2);
  $tid = (int)($b['target_id'] ?? 0);
  $remark = trim((string)($b['remark'] ?? '')) ?: 'Payment received';
  if ($amt <= 0) jj(['error'=>'Amount must be greater than 0'], 422);
  if ($amt > 10000000) jj(['error'=>'Amount is too large'], 422);
  if (!$tid) jj(['error'=>'Please choose a member'], 422);
  if ($tid === (int)$u['id'] || !inScope($ids, $tid)) jj(['error'=>'This member is not under you'], 403);
  $st = db()->prepare('SELECT id,username,role,status FROM admins WHERE id=? LIMIT 1'); $st->execute([$tid]); $t = $st->fetch();
  if (!$t) jj(['error'=>'Member not found'], 404);
  // balance due se zyada payment nahi
  $dueNow = dueOf($tid);
  if ($dueNow <= 0.5) jj(['error'=>'Nothing is due from '.$t['username']], 422);
  if ($amt > round($dueNow, 2) + 0.001) jj(['error'=>'Amount cannot be more than the balance due (Rs. '.number_format($dueNow, 2).')'], 422);
  // payment-due ki wajah se auto-block hua member ka payment add ho sakta hai
  if ($t['status'] !== 'active' && !dueOpenBlock((int)$t['id'])) jj(['error'=>$t['username'].' is blocked — activate the member first'], 409);

  db()->prepare('INSERT INTO payments (amount,remark,actor_id,target_id) VALUES (?,?,?,?)')
      ->execute([$amt, (function_exists('mb_substr') ? mb_substr($remark, 0, 200) : substr($remark, 0, 200)), (int)$u['id'], $tid]);
  logAct($u, 'addpay', $tid, $t['username'], $t['role'], '₹'.$amt.' · '.$remark);
  $s = db()->prepare('SELECT COALESCE(SUM(amount),0) FROM payments WHERE target_id=?'); $s->execute([$tid]);
  $paidTotal = (float)$s->fetchColumn();
  // poora due clear ho gaya → is wajah se block hue sab log wapas active
  $released = 0;
  try { if (dueOf($tid) <= 0.5) $released = dueReleaseCause($tid, (int)$u['id']); } catch (Throwable $e) {}
  if ($released) logAct($u, 'auto_unblock', $tid, $t['username'], $t['role'], 'due cleared · '.$released.' members');
  jj(['ok'=>true, 'paid_total'=>$paidTotal, 'released'=>$released]);
}
$sc = $ids ? ' WHERE p.actor_id IN ('.implode(',', $ids).') OR p.target_id IN ('.implode(',', $ids).')' : '';
$rows = db()->query('SELECT p.id,p.amount,p.remark,p.created_at,a.username target,a.role target_role,b.username actor,b.role actor_role
  FROM payments p LEFT JOIN admins a ON a.id=p.target_id LEFT JOIN admins b ON b.id=p.actor_id'.$sc.' ORDER BY p.id DESC LIMIT 1000')->fetchAll();
$t = db()->query('SELECT COUNT(*) c, COALESCE(SUM(amount),0) s FROM payments p'.$sc)->fetch();
jj(['rows'=>$rows, 'records'=>(int)$t['c'], 'total'=>(float)$t['s']]);
