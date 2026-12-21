<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['ok' => false, 'error' => 'Method not allowed'], JSON_UNESCAPED_UNICODE);
    exit;
}

$rawBody = file_get_contents('php://input');
$data = json_decode($rawBody ?: '', true);

if (!is_array($data)) {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => 'Некорректный формат запроса'], JSON_UNESCAPED_UNICODE);
    exit;
}

// Невидимая антиспам-ловушка для ботов
if (!empty($data['website'])) {
    echo json_encode(['ok' => true, 'skipped' => true], JSON_UNESCAPED_UNICODE);
    exit;
}

$name = trim((string)($data['name'] ?? ''));
$phone = trim((string)($data['phone'] ?? ''));
$page = trim((string)($data['page'] ?? 'index.html'));
$pageTitle = trim((string)($data['pageTitle'] ?? ''));
$context = trim((string)($data['context'] ?? 'Заявка с сайта'));
$url = trim((string)($data['url'] ?? ''));
$createdAt = trim((string)($data['createdAt'] ?? gmdate('c')));

function safe_strlen(string $value): int
{
    return function_exists('mb_strlen') ? mb_strlen($value, 'UTF-8') : strlen($value);
}

$phoneDigits = preg_replace('/\D+/', '', $phone) ?? '';
if (safe_strlen($name) < 2 || strlen($phoneDigits) < 11) {
    http_response_code(422);
    echo json_encode(['ok' => false, 'error' => 'Проверьте корректность имени и номера телефона'], JSON_UNESCAPED_UNICODE);
    exit;
}

$configPath = __DIR__ . '/telegram-config.php';
if (!is_file($configPath)) {
    http_response_code(500);
    echo json_encode(['ok' => false, 'error' => 'Конфигурация Telegram не найдена на сервере'], JSON_UNESCAPED_UNICODE);
    exit;
}

$config = require $configPath;
$botToken = trim((string)($config['bot_token'] ?? ''));
$chatId = trim((string)($config['chat_id'] ?? ''));

if ($botToken === '' || $chatId === '' || strpos($botToken, 'PUT_YOUR') !== false) {
    http_response_code(500);
    echo json_encode(['ok' => false, 'error' => 'Не заполнены токен бота или ID чата'], JSON_UNESCAPED_UNICODE);
    exit;
}

$payload = [
    'name'      => $name,
    'phone'     => $phone,
    'page'      => $page,
    'pageTitle' => $pageTitle,
    'context'   => $context,
    'url'       => $url,
    'createdAt' => $createdAt,
];

// Резервная запись заявки на сервере
$backupLog = trim((string)($config['backup_log'] ?? ''));
if ($backupLog !== '') {
    $logEntry = json_encode($payload + ['ip' => $_SERVER['REMOTE_ADDR'] ?? ''], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if ($logEntry !== false) {
        @file_put_contents($backupLog, $logEntry . PHP_EOL, FILE_APPEND | LOCK_EX);
    }
}

$pageLabel = $pageTitle !== '' ? ($pageTitle . ' (' . $page . ')') : $page;
$headerLine = $name . ' (' . $phone . ') ' . $pageLabel;
$jsonText = json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT);
if ($jsonText === false) {
    $jsonText = '{}';
}

$messageHtml = '<b>' . htmlspecialchars($headerLine, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8') . "</b>\n\n"
    . '<pre>' . htmlspecialchars($jsonText, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8') . '</pre>';

// Ограничение длины сообщения Telegram (лимит 4096 символов)
if (safe_strlen($messageHtml) > 4000) {
    $cut = function_exists('mb_substr') ? mb_substr($messageHtml, 0, 3990, 'UTF-8') : substr($messageHtml, 0, 3990);
    $messageHtml = $cut . '...</pre>';
}

$apiUrl = 'https://api.telegram.org/bot' . $botToken . '/sendMessage';
$postFields = json_encode([
    'chat_id'                  => $chatId,
    'text'                     => $messageHtml,
    'parse_mode'               => 'HTML',
    'disable_web_page_preview' => true,
], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

$httpCode = 0;
$responseBody = '';
$transportError = '';

if (function_exists('curl_init')) {
    $ch = curl_init($apiUrl);
    curl_setopt_array($ch, [
        CURLOPT_POST           => true,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_HTTPHEADER     => ['Content-Type: application/json; charset=utf-8'],
        CURLOPT_POSTFIELDS     => $postFields,
        CURLOPT_TIMEOUT        => 12,
        CURLOPT_CONNECTTIMEOUT => 5,
    ]);
    $result = curl_exec($ch);
    if ($result === false) {
        $transportError = curl_error($ch);
    } else {
        $responseBody = (string)$result;
    }
    $httpCode = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
} else {
    $ctx = stream_context_create([
        'http' => [
            'method'        => 'POST',
            'header'        => "Content-Type: application/json; charset=utf-8\r\n",
            'content'       => $postFields,
            'timeout'       => 12,
            'ignore_errors' => true,
        ],
    ]);
    $result = @file_get_contents($apiUrl, false, $ctx);
    if ($result === false) {
        $transportError = 'Не удалось подключиться к Telegram API';
    } else {
        $responseBody = (string)$result;
        if (isset($http_response_header[0]) && preg_match('/\s(\d{3})\s/', $http_response_header[0], $m)) {
            $httpCode = (int)$m[1];
        }
    }
}

$tgResult = json_decode($responseBody, true);
if ($transportError !== '' || $httpCode >= 400 || !is_array($tgResult) || empty($tgResult['ok'])) {
    http_response_code(502);
    echo json_encode([
        'ok'    => false,
        'error' => 'Не удалось доставить заявку в Telegram. Попробуйте позже.',
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

echo json_encode(['ok' => true], JSON_UNESCAPED_UNICODE);
