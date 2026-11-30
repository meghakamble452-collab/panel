<?php
require __DIR__.'/config.php';
header('Content-Type: application/json');

$key = strtoupper(trim((string)($_POST['key'] ?? $_GET['key'] ?? '')));
$mac = strtoupper(trim((string)($_POST['mac'] ?? $_GET['mac'] ?? '')));
$sec = (string)($_POST['sec'] ?? $_GET['sec'] ?? '');
define('RESET_SEC', 'ExpressReset#2026');   // resetmac.php wala hi secret

if ($key === '' || $mac === '') { echo json_encode(['ok'=>false,'message'=>'Invalid request']); exit; }
if ($sec !== RESET_SEC)         { echo json_encode(['ok'=>false,'message'=>'Bad secret']); exit; }

$st = db()->prepare('SELECT mac FROM users WHERE keycode=? AND deleted_at IS NULL LIMIT 1');
$st->execute([$key]); $u = $st->fetch();
if (!$u) { echo json_encode(['ok'=>false,'message'=>'Invalid key']); exit; }

// mac khali = abhi bind nahi hua, login pe bind ho jayega -> allow
if (empty($u['mac'])) { echo json_encode(['ok'=>true]); exit; }

if (strtoupper($u['mac']) !== $mac)
{
    echo json_encode(['ok'=>false,'message'=>'you cannot use same id in more than one system']);
    exit;
}

echo json_encode(['ok'=>true]);