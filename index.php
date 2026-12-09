<?php
// Página inicial em PHP (para servidores que procuram index.php): entrega o site, que é o index.html desta mesma pasta.
header('Content-Type: text/html; charset=utf-8');
header('Cache-Control: no-cache');
readfile(__DIR__ . '/index.html');
