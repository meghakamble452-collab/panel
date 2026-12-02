<?php
/* ─────────────────────────────────────────────────────────────
   Payment-due auto block - Windows Task Scheduler runs this every 15 min:
     php.exe -f C:\inetpub\wwwroot\api\cron_due.php
   Test without changing anything:
     php.exe -f C:\inetpub\wwwroot\api\cron_due.php -- --dry
   ───────────────────────────────────────────────────────────── */
if (PHP_SAPI !== 'cli') { http_response_code(403); exit('Forbidden'); }   // browser se nahi chalega

require __DIR__.'/config.php';
require __DIR__.'/lib_due.php';
date_default_timezone_set('Asia/Kolkata');

$dry = in_array('--dry', $argv ?? [], true);
$logf = dirname(__DIR__, 2).'/express_cron_due.log';   // web folder ke bahar: C:/inetpub/express_cron_due.log
// log sirf tab file me likha jata hai jab is run me koi block hua ho
$buf = '';
function say(string $s): void { global $buf, $dry; $line = date('Y-m-d H:i:s').($dry ? ' [DRY] ' : ' ').$s.PHP_EOL; echo $line; $buf .= $line; }

// ── hit.log safai ──
// hit.log me sirf aakhri HIT_KEEP_DAYS din ka data rehta hai, usse purani lines permanently delete.
// Kaam tabhi hota hai jab sabse pehli line purani ho (warna sirf 1 line padhi jaati hai).
const HIT_KEEP_DAYS = 3;
$hit = __DIR__.'/hit.log';
if (!$dry && is_file($hit)) {
  $cut = time() - HIT_KEEP_DAYS * 86400;
  $first = ''; if ($fh = @fopen($hit, 'rb')) { $first = (string)fgets($fh); fclose($fh); }
  $ft = strtotime(substr($first, 0, 25));
  if ($ft && $ft < $cut && ($fp = @fopen($hit, 'c+b'))) {
    if (flock($fp, LOCK_EX)) {                               // login us waqt kuchh ms ruk ke likhega
      $keep = []; $isOld = true;
      while (($ln = fgets($fp)) !== false) {
        $t = strtotime(substr($ln, 0, 25));
        if ($t) $isOld = $t < $cut;                         // bina date wali line pichhli line ke saath
        if (!$isOld) $keep[] = $ln;
      }
      ftruncate($fp, 0); rewind($fp); fwrite($fp, implode('', $keep)); fflush($fp);
      flock($fp, LOCK_UN);
    }
    fclose($fp);
  }
  // pichhle version ki archive files (C:/inetpub/express_logs/hit_*.log) - 3 din se purani delete
  foreach (glob(dirname(__DIR__, 2).'/express_logs/hit_*.log') ?: [] as $f)
    if (@filemtime($f) < $cut) @unlink($f);
}

// ek time par ek hi run
if (!db()->query("SELECT GET_LOCK('express_due_cron', 0)")->fetchColumn()) { say('another run is active - skip'); exit; }

$dbNow = strtotime((string)db()->query('SELECT NOW()')->fetchColumn());

// Sunday 11:30 AM ke baad, us din ka pehla run = weekly (master + controller)
$weekly = false;
if (date('N') === '7' && date('H:i') >= '11:30') {
  $done = db()->query("SELECT COUNT(*) FROM due_runs WHERE kind='weekly' AND DATE(ran_at)=CURDATE()")->fetchColumn();
  $weekly = !(int)$done;
}
if ($dry && in_array('--weekly', $argv ?? [], true)) $weekly = true;   // test: master/controller check bhi dikhao

[$t, $kids] = dueTable();

// grace wale (abhi unblock hue) skip
$grace = [];
foreach (db()->query('SELECT DISTINCT admin_id FROM auto_blocks WHERE grace_until > NOW()')->fetchAll() as $g) $grace[(int)$g['admin_id']] = true;

// kaun block hoga - upar wale pehle, taaki neeche walon ka cause sahi likha jaye
$order = ['controller' => 0, 'master' => 1, 'admin' => 2, 'seller' => 3];
$causes = [];
foreach ($t as $id => $m) {
  if ($m['status'] !== 'active' || $m['due'] <= 0.5 || isset($grace[$id])) continue;
  $role = $m['role'];
  if (isset(DUE_HOURS[$role])) {
    if ($m['since'] && ($dbNow - $m['since']) >= DUE_HOURS[$role] * 3600) $causes[] = $id;
  } elseif ($weekly && in_array($role, DUE_WEEKLY, true)) {
    $causes[] = $id;
  }
}
usort($causes, fn($a, $b) => ($order[$t[$a]['role']] ?? 9) <=> ($order[$t[$b]['role']] ?? 9));

// run ka record (due_runs) sirf tab banta hai jab kisi ko block karna ho - ya Sunday ka weekly marker
$batch = 0;
if (!$dry && ($causes || $weekly)) {
  $pdo = db();
  $pdo->prepare('INSERT INTO due_runs (kind, blocked) VALUES (?,0)')->execute([$weekly ? 'weekly' : 'regular']);
  $batch = (int)$pdo->lastInsertId();   // same handle - db() dobara bulane se id 0 aa jata tha
}
$blocked = 0; $done = [];
foreach ($causes as $cid) {
  if (isset($done[$cid])) continue;                     // upar wale ki wajah se pehle hi block ho gaya
  $c = $t[$cid];
  $hrs = $c['since'] ? round(($dbNow - $c['since']) / 3600, 1) : 0;
  say(sprintf('DUE  %s %s  due=%.2f  pending=%sh', $c['role'], $c['username'], $c['due'], $hrs));
  foreach (dueSubtree($cid, $kids) as $mid) {
    if (isset($done[$mid]) || !isset($t[$mid]) || $t[$mid]['status'] !== 'active') continue;   // pehle se blocked → chhodo
    $done[$mid] = true;
    $m = $t[$mid];
    say(sprintf('  block %s %s%s', $m['role'], $m['username'], $mid === $cid ? '' : '  (because of '.$c['username'].')'));
    if ($dry) { $blocked++; continue; }
    $up = db()->prepare('UPDATE admins SET status="blocked" WHERE id=? AND status="active"');
    $up->execute([$mid]);
    if ($up->rowCount() < 1) continue;
    db()->prepare('INSERT INTO auto_blocks (batch_id,admin_id,admin_role,admin_name,cause_id,cause_role,cause_name,due,reason) VALUES (?,?,?,?,?,?,?,?,?)')
        ->execute([$batch, $mid, $m['role'], $m['username'], $cid, $c['role'], $c['username'], $c['due'], $mid === $cid ? 'due' : 'under']);
    try { db()->prepare('DELETE FROM panel_tokens WHERE admin_id=?')->execute([$mid]); } catch (Throwable $e) {}   // session khatam
    $blocked++;
  }
}

if ($batch) {
  if ($blocked || $weekly) db()->prepare('UPDATE due_runs SET blocked=? WHERE id=?')->execute([$blocked, $batch]);
  else db()->prepare('DELETE FROM due_runs WHERE id=?')->execute([$batch]);   // koi block nahi hua → record nahi
}
say(($weekly ? 'weekly' : 'regular').' run #'.$batch.' done - blocked '.$blocked);
if (!$dry && $blocked) @file_put_contents($logf, $buf.PHP_EOL, FILE_APPEND);
db()->query("SELECT RELEASE_LOCK('express_due_cron')");
