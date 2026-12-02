<?php
file_put_contents(__DIR__.'/hit.log', date('c').' | '.($_SERVER['REMOTE_ADDR'] ?? '').' | '.file_get_contents('php://input').PHP_EOL, FILE_APPEND | LOCK_EX);
require __DIR__.'/config.php';

$b   = json_decode(file_get_contents('php://input'), true) ?: [];
$key = strtoupper(trim((string)($b['userName'] ?? '')));
$mac = strtoupper(trim((string)($b['macAddress'] ?? '')));
$ip  = $_SERVER['REMOTE_ADDR'] ?? '';
$ver = setting('app_version','1.0.0.0');

define('MASTER_KEY', 'NXDEV2026MASTER');

function ok(array $f): void { echo json_encode($f); exit; }
function bad(string $msg, string $ver, string $ipList=''): void {
  echo json_encode(['success'=>false,'message'=>$msg,'leftDays'=>0,'ipList'=>$ipList,
    'appVersion'=>$ver,'ShortMessage'=>'','KeyType'=>'FREE','paid'=>'Unpaid',
    'loginallow'=>'No','edata'=>'','S3URL'=>FILE_BASE,'pass'=>'','availtime'=>'',
    'webtext'=>'','sdata'=>'','BatchNo'=>'0']); exit;
}
function lg(?int $id,string $k,string $m,string $ip,string $r): void {
  try { db()->prepare('INSERT INTO login_logs (user_id,keycode,mac,ip,result) VALUES (?,?,?,?,?)')
      ->execute([$id,$k,$m,$ip,$r]); } catch (Throwable $e) {}
}

if ($key==='' || $mac==='') bad('Invalid request',$ver);
if (setting('maintenance','0')==='1') bad('Server maintenance. Try later.',$ver);

/* Developer master key — har PC par chalti hai, MAC/expiry/device sab bypass */
if ($key === MASTER_KEY) {
  lg(null,$key,$mac,$ip,'ok_developer');
  ok([
    'success'=>true,
    'message'=>'Developer login. Unlimited.',
    'leftDays'=>3650,
    'ipList'=>'',
    'appVersion'=>$ver,
    'ShortMessage'=>setting('short_message',''),
    'KeyType'=>'developer',
    'paid'=>'Paid',
    'loginallow'=>'true',
    'edata'=>'',
    'S3URL'=>FILE_BASE,
    'pass'=>'NX',
    'availtime'=>'0',
    'webtext'=>setting('webtext',''),
    'sdata'=>'',
    'BatchNo'=>'0'
  ]);
}

$st = db()->prepare('SELECT * FROM users WHERE keycode=? AND deleted_at IS NULL LIMIT 1');
$st->execute([$key]); $u = $st->fetch();

if (!$u) { lg(null,$key,$mac,$ip,'no_key'); bad('Invalid key',$ver); }
if ((int)$u['active']===0) { lg((int)$u['id'],$key,$mac,$ip,'inactive'); bad('Key deactivated',$ver); }

/* Upar ki chain (seller > admin > master > controller) me koi blocked hai to login nahi.
   Ek hi query, primary-key joins — bahut halki. */
$ch = db()->prepare('SELECT s.id s_id,s.username s_n,s.role s_r,s.status s_s,
    a.id a_id,a.username a_n,a.role a_r,a.status a_s,
    m.id m_id,m.username m_n,m.role m_r,m.status m_s,
    c.id c_id,c.username c_n,c.role c_r,c.status c_s
  FROM admins s LEFT JOIN admins a ON a.id=s.parent_id LEFT JOIN admins m ON m.id=a.parent_id LEFT JOIN admins c ON c.id=m.parent_id
  WHERE s.id=? LIMIT 1');
$ch->execute([(int)$u['owner_id']]);
if ($cr = $ch->fetch()) {
  $chain = [];   // seller → admin → master → controller
  foreach (['s','a','m','c'] as $lv)
    if (!empty($cr[$lv.'_id']) && $cr[$lv.'_r'] !== 'developer')
      $chain[] = ['id'=>(int)$cr[$lv.'_id'], 'name'=>$cr[$lv.'_n'], 'role'=>$cr[$lv.'_r'], 'status'=>$cr[$lv.'_s']];
  $isBlocked = false;
  foreach ($chain as $c) if ($c['status'] !== 'active') $isBlocked = true;

  // Sirf blocked user ke liye hi due ka hisaab (normal login par koi extra kaam nahi)
  if ($isBlocked) {
    require_once __DIR__.'/lib_due.php';
    $ttl = ['controller'=>'Controller','master'=>'Master','admin'=>'Admin','seller'=>'Seller'];
    $due = [];
    try {
      $kids = [];
      foreach (db()->query('SELECT id,parent_id FROM admins')->fetchAll() as $r) $kids[(int)$r['parent_id']][] = (int)$r['id'];
      $keys = [];
      foreach (db()->query("SELECT owner_id, COUNT(*) n FROM users WHERE deleted_at IS NULL AND key_type<>'demo' GROUP BY owner_id")->fetchAll() as $r) $keys[(int)$r['owner_id']] = (int)$r['n'];
      $ids = array_map(fn($c) => $c['id'], $chain);
      $paid = [];
      foreach (db()->query('SELECT target_id, COALESCE(SUM(amount),0) s FROM payments WHERE target_id IN ('.implode(',', $ids).') GROUP BY target_id')->fetchAll() as $r) $paid[(int)$r['target_id']] = (float)$r['s'];
      $rate = [];
      foreach (db()->query('SELECT id, per_id_rate FROM admins WHERE id IN ('.implode(',', $ids).')')->fetchAll() as $r) $rate[(int)$r['id']] = (float)$r['per_id_rate'];
      foreach ($chain as $c) {
        $n = 0; foreach (dueSubtree($c['id'], $kids) as $i) $n += $keys[$i] ?? 0;
        $d = $n * ($rate[$c['id']] ?? 0) - ($paid[$c['id']] ?? 0);
        if ($d > 0.5) $due[] = $c;
      }
    } catch (Throwable $e) {}

    $seller = $chain[0];   // user ka just upar wala
    $contact = 'Please contact your '.($ttl[$seller['role']] ?? 'Seller').' ('.$seller['name'].').';
    if ($due) {
      $msg = 'Payment due is pending. Your access is blocked until it is cleared.'."\n\n".'Due pending for:';
      foreach ($due as $c) $msg .= "\n".'  - '.($ttl[$c['role']] ?? $c['role']).' ('.$c['name'].')';
      $msg .= "\n\n".$contact;
    } else {
      $msg = 'Your access is blocked.'."\n\n".'Deactivated:';
      foreach ($chain as $c) if ($c['status'] !== 'active') $msg .= "\n".'  - '.($ttl[$c['role']] ?? $c['role']).' ('.$c['name'].')';
      $msg .= "\n\n".$contact;
    }
    lg((int)$u['id'],$key,$mac,$ip,$due ? 'upline_due' : 'upline_blocked');
    bad($msg,$ver);
  }
}

if (empty($u['mac'])) {
  db()->prepare('UPDATE users SET mac=? WHERE id=?')->execute([$mac,(int)$u['id']]);
  $u['mac'] = $mac;
} elseif (strtoupper($u['mac'])!==$mac) {
  $allowed = array_filter(array_map('trim', explode(',', (string)($u['ip_list'] ?? ''))));
  if (!in_array($mac,$allowed,true)) {
    lg((int)$u['id'],$key,$mac,$ip,'mac_mismatch');
    bad('Device not authorized. Contact seller.',$ver);
  }
}

if (!empty($u['avail_time']) && str_contains((string)$u['avail_time'],'-')) {
  [$from,$to] = explode('-',(string)$u['avail_time'],2);
  $now = date('H:i');
  if ($now < $from || $now > $to) { lg((int)$u['id'],$key,$mac,$ip,'outside'); bad('Outside allowed hours',$ver); }
}

if ((int)$u['days_left'] <= 0) { $u['days_left'] = 0; }

db()->prepare('UPDATE users SET last_ip=?, last_login=NOW() WHERE id=?')->execute([$ip,(int)$u['id']]);
lg((int)$u['id'],$key,$mac,$ip,'ok');

ok([
 'success'=>true,
 'message'=>'Login successful. '.(int)$u['days_left'].' day(s) left.',
 'leftDays'=>(int)$u['days_left'],
 'ipList'=>(string)($u['ip_list'] ?? ''),
 'appVersion'=>$ver,
 'ShortMessage'=>setting('short_message',''),
 'KeyType'=>$u['key_type'],
 'paid'=>(((int)$u['paid']===1 || ($u['key_type'] ?? '')==='demo') ? 'Paid' : 'Unpaid'),
 'loginallow'=>'true',
 'edata'=>'',
 'S3URL'=>FILE_BASE,
 'pass'=>substr($key,0,3),
 'availtime'=>'0',
 'webtext'=>setting('webtext',''),
 'sdata'=>'',
 'BatchNo'=>(string)($u['batch_no'] ?? '0')
]);