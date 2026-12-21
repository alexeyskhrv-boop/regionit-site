<?php
/**
 * Шаблон конфигурации Telegram для сайта РегионИТ.
 * Скопируйте этот файл на сервер под именем telegram-config.php
 * и впишите актуальные значения токена бота и ID чата.
 */

return [
    'bot_token' => 'PUT_YOUR_BOT_TOKEN_HERE',
    'chat_id'   => 'PUT_YOUR_CHAT_ID_HERE',
    // Необязательно: путь к резервному логу заявок на сервере (пустая строка отключает запись)
    'backup_log' => __DIR__ . '/leads-backup.jsonl',
];
