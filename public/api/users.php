<?php
require __DIR__.'/guard.php';
$u = need(); $ids = subIds($u);
$role  = $u['role'];
$isDev = $role === 'developer';
$boss  = in_array($role, ['developer','controller'], true);    // custom days + saare actions
$hide  = $isDev ? '' : " AND keycode <> 'NXDEV2026MASTER'";
$w = $ids ? 'owner_id IN ('.implode(',', $ids).')' : '1';

define('MASTER_KEY', 'NXDEV2026MASTER');
const REAL_DAYS = 31;
const DEMO_DAYS = 3;

/* ───────── Nayi key ───────── */
if ($_SERVER['REQUEST_METHOD'] === 'POST' && !isset($_GET['action'])) {
  if (!in_array($role, ['developer','controller','seller'], true)) jj(['error'=>'Only developer, controller and seller can create users'], 403);
  $b    = body();
  $key  = strtoupper(preg_replace('/[^A-Za-z0-9]/', '', (string)($b['key'] ?? '')));
  $type = (($b['type'] ?? 'real') === 'demo') ? 'demo' : 'real';
  $len  = strlen($key);
  if ($len < 5 || $len > 20) jj(['error'=>'Key must be 5 to 20 characters (now '.$len.')'], 422);

  if ($isDev) {   // sirf developer custom days daal sakta hai
    $days = (int)($b['days'] ?? 0);
    if ($days < 1 || $days > 3650) jj(['error'=>'Days must be between 1 and 3650'], 422);
  } else {
    $days = $type === 'demo' ? DEMO_DAYS : REAL_DAYS;   // baaki sab ke liye fix
  }

  // kis seller ke neeche
  if ($role === 'seller') { $owner = $u; }
  else {
    $oid = (int)($b['owner_id'] ?? 0);
    if (!$oid) jj(['error'=>'Please choose the seller this user belongs to'], 422);
    if (!inScope($ids, $oid)) jj(['error'=>'This seller is not under you'], 403);
    $os = db()->prepare('SELECT * FROM admins WHERE id=? LIMIT 1'); $os->execute([$oid]); $owner = $os->fetch();
    if (!$owner || $owner['role'] !== 'seller') jj(['error'=>'Users can only be created under a seller'], 422);
    if ($owner['status'] !== 'active') jj(['error'=>$owner['username'].' is blocked'], 422);
  }

  $chk = db()->prepare('SELECT id FROM users WHERE keycode=? LIMIT 1'); $chk->execute([$key]);
  if ($chk->fetch()) jj(['error'=>'This key already exists — please try another'], 409);

  $paid = $type === 'demo' ? 1 : 0;   // demo = paid, real = unpaid
  db()->prepare('INSERT INTO users (keycode,db_pass,days_left,key_type,paid,owner_id,created_by) VALUES (?,?,?,?,?,?,?)')
      ->execute([$key, substr($key, 0, 3), $days, $type === 'demo' ? 'demo' : 'PAID', $paid, (int)$owner['id'], (int)$u['id']]);
  $nid = (int)db()->lastInsertId();
  logAct($u, 'key_gen', $nid, $key, 'user', strtoupper($type).' · '.$days.' din · '.($paid ? 'paid' : 'unpaid').' · seller '.$owner['username']);
  jj(['ok'=>true, 'key'=>$key, 'days'=>$days, 'type'=>$type, 'paid'=>$paid, 'owner'=>$owner['username']]);
}

/* ───────── Actions ───────── */
if (isset($_GET['action'])) {
  $a = (string)$_GET['action']; $id = (int)($_GET['id'] ?? 0);
  // delete, renew (days badhana) aur reset-all sirf developer ke paas
  $allowed = $isDev
    ? ['deactivate','activate','paid','resetmac','renew','adddays','makedemo','makereal','delete','deactivateall','activateall','resetall','renewall','deleteunpaid']
    : ($boss ? ['deactivate','activate','paid','resetmac','makedemo','makereal']
             : ($role === 'seller' ? ['deactivate','activate','resetmac'] : []));
  if (!in_array($a, $allowed, true)) jj(['error'=>'You do not have permission to do this'], 403);

  if (!in_array($a, ['deactivateall','activateall','resetall','renewall','deleteunpaid'], true)) {
    $st = db()->prepare('SELECT keycode,owner_id FROM users WHERE id=? AND deleted_at IS NULL LIMIT 1');
    $st->execute([$id]); $t = $st->fetch();
    if (!$t) jj(['error'=>'Key not found'], 404);
    if (!inScope($ids, (int)$t['owner_id'])) jj(['error'=>'Access denied'], 403);
    if ($t['keycode'] === MASTER_KEY && !$isDev) jj(['error'=>'This key cannot be changed'], 403);
  }
  $days = fn($def) => max(1, min(3650, (int)($_GET['days'] ?? $def)));
  switch ($a) {
    case 'deactivate': db()->prepare('UPDATE users SET active=0 WHERE id=?')->execute([$id]); logAct($u,'key_off',$id,$t['keycode'],'user'); break;
    case 'activate':   db()->prepare('UPDATE users SET active=1 WHERE id=?')->execute([$id]); logAct($u,'key_on',$id,$t['keycode'],'user'); break;
    case 'paid':       db()->prepare('UPDATE users SET paid=1 WHERE id=?')->execute([$id]); logAct($u,'key_paid',$id,$t['keycode'],'user'); break;
    case 'resetmac':   db()->prepare('UPDATE users SET mac=NULL WHERE id=?')->execute([$id]); logAct($u,'key_mac',$id,$t['keycode'],'user'); break;
    case 'adddays':
    case 'renew':      $d = $days(REAL_DAYS); db()->prepare('UPDATE users SET days_left=days_left+? WHERE id=?')->execute([$d, $id]); logAct($u,'key_days',$id,$t['keycode'],'user',"+$d din"); break;
    case 'makedemo':
      $d = $isDev ? min(90, $days(DEMO_DAYS)) : DEMO_DAYS;
      db()->prepare("UPDATE users SET key_type='demo', paid=1, days_left=? WHERE id=?")->execute([$d, $id]);
      logAct($u,'key_demo',$id,$t['keycode'],'user',$d.' din demo'); break;
    case 'makereal':
      $d = $isDev ? $days(REAL_DAYS) : REAL_DAYS;
      db()->prepare("UPDATE users SET key_type='PAID', paid=0, days_left=? WHERE id=?")->execute([$d, $id]);
      logAct($u,'key_real',$id,$t['keycode'],'user',$d.' din real · unpaid'); break;
    case 'delete':
      if ($t['keycode'] === MASTER_KEY) jj(['error'=>'The developer master key cannot be deleted'], 422);
      $del = db()->prepare('UPDATE users SET deleted_at=NOW(), deleted_by=? WHERE id=?');
      $del->execute([(int)$u['id'], $id]);
      if ($del->rowCount() < 1) jj(['error'=>'Delete failed, please try again'], 500);
      try { db()->prepare('INSERT INTO paid_records (user_id,keycode,amount,master_id) SELECT id,keycode,0,owner_id FROM users WHERE id=?')->execute([$id]); } catch (Throwable $e) {}
      logAct($u,'key_del',$id,$t['keycode'],'user','key delete');
      break;
    case 'deactivateall': db()->exec("UPDATE users SET active=0 WHERE deleted_at IS NULL AND $w $hide"); logAct($u,'bulk_off'); break;
    case 'activateall':   db()->exec("UPDATE users SET active=1 WHERE deleted_at IS NULL AND $w $hide"); logAct($u,'bulk_on'); break;
    case 'resetall':      db()->exec("UPDATE users SET mac=NULL WHERE deleted_at IS NULL AND $w $hide"); logAct($u,'bulk_mac'); break;
    case 'renewall':
      $d = $days(REAL_DAYS);
      $n = db()->exec("UPDATE users SET days_left=days_left+".$d." WHERE deleted_at IS NULL AND $w $hide");
      logAct($u,'bulk_days',null,null,null,'+'.$d.' din · '.(int)$n.' keys');
      jj(['ok'=>true,'count'=>(int)$n]);
    case 'deleteunpaid':  db()->exec("UPDATE users SET deleted_at=NOW(), deleted_by=".(int)$u['id']." WHERE deleted_at IS NULL AND paid=0 AND $w $hide"); logAct($u,'bulk_del_unpaid'); break;
  }
  jj(['ok'=>true]);
}

/* ───────── List ───────── */
$where = ["x.deleted_at IS NULL", str_replace('owner_id', 'x.owner_id', $w), $isDev ? '1' : "x.keycode <> 'NXDEV2026MASTER'"];
$ar = [];
$q = trim((string)($_GET['q'] ?? ''));
if ($q !== '') { $where[] = '(x.keycode LIKE ? OR x.mac LIKE ? OR x.last_ip LIKE ?)'; $ar[] = "%$q%"; $ar[] = "%$q%"; $ar[] = "%$q%"; }
$ty = trim((string)($_GET['type'] ?? ''));
if ($ty === 'demo') $where[] = "x.key_type='demo'"; elseif ($ty === 'real') $where[] = "x.key_type<>'demo'";
if ($f = vDate((string)($_GET['from'] ?? ''))) { $where[] = 'DATE(x.created_at) >= ?'; $ar[] = $f; }
if ($t2 = vDate((string)($_GET['to'] ?? ''))) { $where[] = 'DATE(x.created_at) <= ?'; $ar[] = $t2; }

// kisi member ke neeche ke users (?under=ID)
$under = (int)($_GET['under'] ?? 0);
if ($under) {
  if (!inScope($ids, $under)) jj(['error'=>'Access denied'], 403);
  $kids = [];
  foreach (db()->query('SELECT id,parent_id FROM admins')->fetchAll() as $r) $kids[(int)$r['parent_id']][] = (int)$r['id'];
  $where[] = 'x.owner_id IN ('.implode(',', subtreeOf($under, $kids)).')';
}

$st = db()->prepare("SELECT x.id,x.keycode,x.mac,x.days_left,x.active,x.paid,x.key_type,x.last_ip,x.created_at,x.owner_id,
    s.username seller, s.role owner_role, a.username admin, m.username master, c.username controller
  FROM users x
  LEFT JOIN admins s ON s.id=x.owner_id
  LEFT JOIN admins a ON a.id=s.parent_id
  LEFT JOIN admins m ON m.id=a.parent_id
  LEFT JOIN admins c ON c.id=m.parent_id
  WHERE ".implode(' AND ', $where)." ORDER BY x.id DESC LIMIT 5000");
$st->execute($ar);
$rows = $st->fetchAll();
// IP sirf developer ko
if (!$isDev) foreach ($rows as &$r) $r['last_ip'] = null;
unset($r);
jj($rows);
