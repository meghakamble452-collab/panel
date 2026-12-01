<?php
/*
 * News / Important message for the Express software popup (frmNotice).
 *  GET  news.php           -> JSON {settings, items}   (public, used by panel preview)
 *  GET  news.php?fmt=txt   -> simple text format for the C# app (public)
 *  POST news.php           -> save (developer only)
 * Data lives in table news_config (one row, id=1).
 */
require __DIR__.'/guard.php';

function newsDefault(): array {
  $c = ['#F98C16', '#16A34A', '#2563EB', '#EA6C0A', '#7C3AED', '#0D9488', '#DB2777'];
  $t = [
    'Welcome to Express — Next-Gen Tatkal Engine',
    'Express Is Live & Ready for Fast Ticket Booking',
    'Zindagi mein \'tatkal\' faisle aksar badi kamyabi laate hain',
    'Manzil wahi paate hain, jo waqt se pehle chalna jaante hain',
    'Active QR Gateways — IPAY QR, PhonePe QR, Paytm QR',
    'Active UPI Gateways — BHIM UPI, Razorpay UPI',
    'Offer',
  ];
  $items = [];
  foreach ($t as $i => $x) $items[] = ['text'=>$x, 'color'=>$i === 0 ? '#D66004' : '', 'icon'=>$c[$i], 'bg'=>'', 'bold'=>$i === 0, 'blink'=>false, 'marquee'=>false, 'important'=>false, 'on'=>true];
  return ['settings'=>['list'=>'check', 'gap'=>0, 'line'=>22, 'size'=>14, 'color'=>'#0F224E', 'chip'=>'IMPORTANT MESSAGE', 'divider'=>true], 'items'=>$items];
}

/* icons = every PNG inside api/news_icons (drop a new .png there to add an icon) */
function newsIcons(): array {
  $out = [];
  foreach (glob(__DIR__.'/news_icons/*.png') ?: [] as $f) {
    $n = strtolower(basename($f, '.png'));
    if (preg_match('/^[a-z0-9_-]{1,30}$/', $n)) $out[] = $n;
  }
  sort($out);
  return $out;
}

function hexc($v, string $def = ''): string {
  $v = strtoupper(trim((string)$v));
  return preg_match('/^#[0-9A-F]{6}$/', $v) ? $v : $def;
}

function newsClean(array $d): array {
  $s = $d['settings'] ?? [];
  $list = in_array($s['list'] ?? '', ['check','bullet','number','none'], true) ? $s['list'] : 'check';
  $out = ['settings'=>[
    'list'    => $list,
    'gap'     => max(0, min(40, (int)($s['gap'] ?? 0))),
    'line'    => max(16, min(44, (int)($s['line'] ?? 22))),
    'size'    => max(11, min(22, (int)($s['size'] ?? 14))),
    'color'   => hexc($s['color'] ?? '', '#0F224E'),
    'chip'    => mb_substr(trim((string)($s['chip'] ?? 'IMPORTANT MESSAGE')), 0, 30) ?: 'IMPORTANT MESSAGE',
    'divider' => !empty($s['divider']),
  ], 'items'=>[]];
  foreach (array_slice((array)($d['items'] ?? []), 0, 30) as $it) {
    $text = trim(preg_replace('/[\r\n\t]+/', ' ', (string)($it['text'] ?? '')));
    if ($text === '') continue;
    $out['items'][] = [
      'text'      => mb_substr($text, 0, 300),
      'color'     => hexc($it['color'] ?? ''),
      'icon'      => hexc($it['icon'] ?? ''),
      'bg'        => hexc($it['bg'] ?? ''),
      'bold'      => !empty($it['bold']),
      'blink'     => !empty($it['blink']),
      'marquee'   => !empty($it['marquee']),
      'important' => !empty($it['important']),
      'on'        => !isset($it['on']) || !empty($it['on']),
      'lead'      => preg_match('/^[a-z0-9_-]{1,30}$/', (string)($it['lead'] ?? '')) ? (string)$it['lead'] : '',
    ];
  }
  return $out;
}

function newsLoad(): array {
  try {
    $v = db()->query('SELECT data FROM news_config WHERE id=1')->fetchColumn();
    if ($v) { $d = json_decode((string)$v, true); if (is_array($d)) return newsClean($d); }
  } catch (Throwable $e) {}
  return newsDefault();
}

/* ───────── Save (developer only) ───────── */
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
  $u = need();
  if ($u['role'] !== 'developer') jj(['error'=>'Only the developer can change news'], 403);
  $d = newsClean(body());
  if (!$d['items']) jj(['error'=>'Add at least one line'], 422);
  $json = json_encode($d, JSON_UNESCAPED_UNICODE);
  try {
    db()->prepare('INSERT INTO news_config (id,data,updated_by) VALUES (1,?,?) ON DUPLICATE KEY UPDATE data=VALUES(data), updated_by=VALUES(updated_by)')
        ->execute([$json, (int)$u['id']]);
  } catch (Throwable $e) {
    jj(['error'=>'news_config table is missing — run the SQL command first'], 500);
  }
  logAct($u, 'news_update', null, null, null, count($d['items']).' lines');
  jj(['ok'=>true, 'icons'=>newsIcons()] + $d);
}

/* ───────── Read (public) ───────── */
$d = newsLoad();
header('Access-Control-Allow-Origin: *');

if (($_GET['fmt'] ?? '') === 'txt') {
  // Simple format for the C# app. One record per line, fields split by TAB, text is base64 (UTF-8).
  //  S \t list \t gap \t line \t size \t color \t chipB64 \t divider(1/0)
  //  U \t iconBaseUrl
  //  I \t textB64 \t color \t icon \t bg \t flags \t leadIcon   (flags: b=bold k=blink m=marquee i=important)
  //  Inside text: **bold**, [#RRGGBB]coloured[/], :chrome: (icon)
  header('Content-Type: text/plain; charset=utf-8');
  header('Cache-Control: no-store');
  $s = $d['settings'];
  $o = ['S', $s['list'], $s['gap'], $s['line'], $s['size'], $s['color'], base64_encode($s['chip']), $s['divider'] ? '1' : '0'];
  echo implode("\t", $o)."\n";
  // icons: inline as :name: inside text, files at BASE_URL/api/news_icons/<name>.png
  echo "U\t".BASE_URL."/api/news_icons/\n";
  foreach ($d['items'] as $it) {
    if (!$it['on']) continue;
    $f = ($it['bold'] ? 'b' : '').($it['blink'] ? 'k' : '').($it['marquee'] ? 'm' : '').($it['important'] ? 'i' : '');
    echo implode("\t", ['I', base64_encode($it['text']), $it['color'], $it['icon'], $it['bg'], $f, $it['lead']])."\n";
  }
  exit;
}
jj(['icons'=>newsIcons()] + $d);
