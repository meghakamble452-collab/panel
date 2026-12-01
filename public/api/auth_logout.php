<?php
require __DIR__.'/guard.php';
if (!empty($_COOKIE['pt'])) {
  try { db()->prepare('DELETE FROM panel_tokens WHERE token=?')->execute([(string)$_COOKIE['pt']]); } catch (Throwable $e) {}
  setcookie('pt', '', ['expires'=>time() - 3600,'path'=>'/','httponly'=>true,'secure'=>true,'samesite'=>'Lax']);
}
$_SESSION = [];
session_destroy(); jj(['ok'=>true]);
