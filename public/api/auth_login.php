<?php
require __DIR__.'/guard.php';
$b = body();
$u = trim((string)($b['username'] ?? '')); $p = (string)($b['password'] ?? '');
if ($u === '' || $p === '') jj(['error'=>'Please enter username and password'], 422);
$st = db()->prepare('SELECT * FROM admins WHERE username=? LIMIT 1'); $st->execute([$u]); $a = $st->fetch();
if (!$a || !password_verify($p, $a['pass_hash'])) jj(['error'=>'Wrong username or password'], 401);
if ($a['status'] !== 'active') {
  require __DIR__.'/lib_due.php';
  // upar wala (jisse contact karna hai)
  $p = null;
  if ((int)$a['parent_id']) { $ps = db()->prepare('SELECT username, role FROM admins WHERE id=? LIMIT 1'); $ps->execute([(int)$a['parent_id']]); $p = $ps->fetch() ?: null; }
  $contact = $p ? 'Please contact your '.roleTitle($p['role']).' ('.$p['username'].').' : 'Please contact the developer.';
  $ab = dueOpenBlock((int)$a['id']);
  if ($ab && (int)$ab['cause_id'] === (int)$a['id'])
    $msg = 'Your payment of Rs. '.number_format((float)$ab['due']).' is due, so your account was blocked automatically. '.$contact;
  elseif ($ab)
    $msg = 'Payment is pending for your '.roleTitle($ab['cause_role']).' ('.$ab['cause_name'].'), so your account was blocked automatically. '.$contact;
  else
    $msg = 'Your account is deactivated. '.$contact;
  jj(['error'=>$msg], 403);
}

session_regenerate_id(true);
$today = date('Y-m-d');
$_SESSION['uid'] = (int)$a['id'];
$_SESSION['day'] = $today;

// aaj raat 12 baje tak ka login token (browser band karke kholne par bhi login rahe)
try {
  $tok = bin2hex(random_bytes(32));
  db()->prepare('INSERT INTO panel_tokens (token,admin_id,day,ip) VALUES (?,?,?,?)')->execute([$tok, (int)$a['id'], $today, clientIp()]);
  setcookie('pt', $tok, ['expires'=>strtotime('tomorrow'),'path'=>'/','httponly'=>true,'secure'=>true,'samesite'=>'Lax']);
  db()->exec("DELETE FROM panel_tokens WHERE day < CURDATE() - INTERVAL 3 DAY");
} catch (Throwable $e) {}

logAct($a, 'login', (int)$a['id'], $a['username'], $a['role']);
jj(['ok'=>true]);
