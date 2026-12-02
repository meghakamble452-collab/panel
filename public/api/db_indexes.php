<?php
/* ─────────────────────────────────────────────────────────────
   Missing indexes add karta hai — sirf ADD, kuchh delete/remove nahi.
   Jo index pehle se hai (same columns) use chhod deta hai.
   Chalane ka tareeka (VPS PowerShell):
     C:\PHP\php.exe -f C:\inetpub\wwwroot\api\db_indexes.php
   ───────────────────────────────────────────────────────────── */
if (PHP_SAPI !== 'cli') { http_response_code(403); exit('Forbidden'); }
require __DIR__.'/config.php';

// table => [ [index_name, [columns]] ]
$want = [
  'users'        => [['ix_u_owner',   ['owner_id','deleted_at','key_type']],
                     ['ix_u_key',     ['keycode']],
                     ['ix_u_created', ['created_at']],
                     ['ix_u_deleted', ['deleted_at']]],
  'admins'       => [['ix_a_parent',  ['parent_id']],
                     ['ix_a_user',    ['username']]],
  'payments'     => [['ix_p_target',  ['target_id','created_at']],
                     ['ix_p_actor',   ['actor_id']]],
  'admin_logs'   => [['ix_l_actor',   ['actor_id','created_at']],
                     ['ix_l_action',  ['action','target_id']],
                     ['ix_l_created', ['created_at']]],
  'activities'   => [['ix_act_user',  ['user_id','created_at']],
                     ['ix_act_created',['created_at']]],
  'login_logs'   => [['ix_ll_user',   ['user_id','created_at']],
                     ['ix_ll_created',['created_at']]],
  'panel_tokens' => [['ix_pt_token',  ['token']],
                     ['ix_pt_admin',  ['admin_id']],
                     ['ix_pt_day',    ['day']]],
];

$db = db();
$added = 0; $skip = 0;
foreach ($want as $table => $list) {
  // table hai?
  $ok = $db->prepare('SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name=?');
  $ok->execute([$table]);
  if (!(int)$ok->fetchColumn()) { echo "-- $table: table nahi mila, skip\n"; continue; }

  // table ke columns
  $cs = $db->prepare('SELECT column_name FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name=?');
  $cs->execute([$table]);
  $cols = array_map('strtolower', array_column($cs->fetchAll(PDO::FETCH_NUM), 0));

  // maujooda indexes: name => [cols in order]
  $have = [];
  foreach ($db->query("SHOW INDEX FROM `$table`")->fetchAll() as $r)
    $have[$r['Key_name']][(int)$r['Seq_in_index']] = strtolower($r['Column_name']);
  foreach ($have as &$h) ksort($h); unset($h);

  foreach ($list as [$name, $want_cols]) {
    $miss = array_diff(array_map('strtolower', $want_cols), $cols);
    if ($miss) { echo "-- $table.$name: column nahi (".implode(',', $miss)."), skip\n"; continue; }
    // pehle se koi index inhi columns se shuru hota hai?
    $covered = false;
    foreach ($have as $hn => $hc) {
      if (array_slice(array_values($hc), 0, count($want_cols)) === array_map('strtolower', $want_cols)) { $covered = $hn; break; }
    }
    if ($covered) { echo "ok $table (".implode(',', $want_cols).") — already: $covered\n"; $skip++; continue; }
    $sql = "ALTER TABLE `$table` ADD INDEX `$name` (`".implode('`,`', $want_cols)."`)";
    try { $db->exec($sql); echo "ADDED $table.$name (".implode(',', $want_cols).")\n"; $added++; }
    catch (Throwable $e) { echo "!! $table.$name: ".$e->getMessage()."\n"; }
  }
}
echo "\nDone — added $added, already present $skip\n";
