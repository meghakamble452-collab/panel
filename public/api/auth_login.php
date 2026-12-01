<?php
require __DIR__.'/guard.php';
$b = body();
$u = trim((string)($b['username'] ?? '')); $p = (string)($b['password'] ?? '');
if ($u === '' || $p === '') jj(['error'=>'Please enter username and password'], 422);
$st = db()->prepare('SELECT * FROM admins WHERE username=? LIMIT 1'); $st->execute([$u]); $a = $st->fetch();
if (!$a || !password_verify($p, $a['pass_hash'])) jj(['error'=>'Wrong username or password'], 401);
if ($a['status'] !== 'active') jj(['error'=>'Your account is blocked — please contact your upline'], 403);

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
