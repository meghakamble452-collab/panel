<?php
require __DIR__.'/config.php';
header('Content-Type: application/json');

$key = strtoupper(trim((string)($_POST['key'] ?? '')));
$mac = strtoupper(trim((string)($_POST['mac'] ?? '')));
$sec = (string)($_POST['sec'] ?? '');
define('RESET_SEC', 'ExpressReset#2026');   // apna secret rakho, app me bhi wahi daalna

if ($key === '') { echo json_encode(['success'=>false,'message'=>'Key missing']); exit; }
if ($sec !== RESET_SEC) { echo json_encode(['success'=>false,'message'=>'Bad secret']); exit; }

$st = db()->prepare('SELECT id FROM users WHERE keycode=? AND deleted_at IS NULL LIMIT 1');
$st->execute([$key]); $u = $st->fetch();
if (!$u) { echo json_encode(['success'=>false,'message'=>'Invalid key']); exit; }

db()->prepare('UPDATE users SET mac=NULL WHERE id=?')->execute([(int)$u['id']]);

try {
  db()->prepare('INSERT INTO admin_logs (actor_id,actor_role,action,target_id,target_name,target_role,note,ip)
                 VALUES (0,"system","key_mac",?,?,"user","MAC reset from software",?)')
      ->execute([(int)$u['id'], $key, $_SERVER['REMOTE_ADDR'] ?? '']);
} catch (Throwable $e) {}

echo json_encode(['success'=>true,'message'=>'Your mac has been reset']);