<?php
require __DIR__.'/config.php';
header('Content-Type: text/plain');
try {
  db()->exec("ALTER TABLE activities ADD COLUMN ip VARCHAR(45) NULL AFTER mac");
  echo "OK: ip column added\n";
} catch (Throwable $e) {
  echo "ERR: ".$e->getMessage()."\n";
}
foreach (db()->query("SHOW COLUMNS FROM activities LIKE 'ip'")->fetchAll() as $r) {
  echo $r['Field']." | ".$r['Type']." | null=".$r['Null']."\n";
}