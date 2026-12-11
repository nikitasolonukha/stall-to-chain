"""Выгрузка истории работы с Claude Code в читаемый Markdown.

Использование:
    python -X utf8 scripts/export-ai-history.py <session.jsonl> docs/ai-history.md

Журнал сессии Claude Code лежит в ~/.claude/projects/<папка>/<id сессии>.jsonl.
Скрипт берёт сообщения пользователя, текст ответов и вызовы инструментов с кратким
результатом. Служебные вставки (<system-reminder>: личные настройки, память) и
рассуждения модели не выгружаются. Личные данные заменяются плейсхолдерами:
список замен задаётся переменной окружения SCRUB как "старое=>новое;старое=>новое".
"""

import json
import os
import re
import sys

MAX_RESULT = 1200
MAX_INPUT = 900

src, dst = sys.argv[1], sys.argv[2]

SCRUB = [tuple(pair.split('=>', 1)) for pair in os.environ.get('SCRUB', '').split(';') if '=>' in pair]
# HIDE: подстроки через ';' — результат, где они встречаются, скрывается целиком
HIDE = [h for h in os.environ.get('HIDE', '').split(';') if h]
EMAIL = re.compile(r'[\w.+-]+@[\w-]+\.[\w.]+')
# Служебные идентификаторы аккаунтов и сессий и ссылки на чужие документы: в истории они не нужны
IDS = [
    (re.compile(r'https?://(?:docs|drive)\.google\.com/[^\s)`>"\]\',]*'), '<ссылка на документ Google скрыта>'),
    (re.compile(r'\b1[A-Za-z0-9_-]{30,}\b'), '<id документа>'),
    (re.compile(r'ouid=\d+'), 'ouid=<id>'),
    (re.compile(r'\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b'), '<id сессии>'),
    (re.compile(r'\ba[0-9a-f]{16}\b'), '<id агента>'),
    (re.compile(r'\b(?:799967539008|4694ce7eff9fcfa7)\b'), '<id>'),
    (re.compile(r'C--Users-+'), '<папка проекта>'),
    (re.compile(r'\bb[a-z0-9]{8}\b(?=[^\n]{0,40}(?:task|задач|сервер|dev))', re.I), '<id задачи>'),
    (re.compile(r'\bbeqjg7fb7\b'), '<id задачи>'),
    (re.compile(r'nikits-projects(?:-[0-9a-f]+)?'), '<команда Vercel>'),
    (re.compile(r'd99a6c15|1mamWAVy6mM|101337732518208079031|5d675135'), '<id>'),
]
REMINDER = re.compile(r'<system-reminder[^>]*>.*?</system-reminder[^>]*>', re.S)


AGENT_MSG = re.compile(r'<agent-message[^>]*>(.*?)</agent-message>', re.S)
TASK_NOTE = re.compile(r'<task-notification>.*?</task-notification>', re.S)


def agent_report(text: str) -> str | None:
    """Сообщение субагента: оставляем только сам отчёт, без служебной обёртки харнесса."""
    m = AGENT_MSG.search(text)
    if not m:
        return None
    body = m.group(1)
    if 'The report follows:' in body:
        body = body.split('The report follows:', 1)[1]
    lines = [l[2:] if l.startswith('  ') else l for l in body.strip('\n').split('\n')]
    return '\n'.join(lines).strip()


def scrub(text: str) -> str:
    text = REMINDER.sub('', text)
    text = TASK_NOTE.sub('', text)
    # Листинги личных папок не нужны для понимания работы — скрываем целиком
    if 'LastWriteTime' in text or any(h and h in text for h in HIDE):
        return '[список файлов личной папки скрыт]'
    for old, new in SCRUB:
        text = text.replace(old, new)
    text = EMAIL.sub('<email>', text)
    for rx, repl in IDS:
        text = rx.sub(repl, text)
    return text


def clip(text: str, limit: int) -> str:
    text = text.strip()
    if len(text) <= limit:
        return text
    return text[:limit] + f'\n… (обрезано, всего {len(text)} символов)'


def fence(text: str, lang: str = '') -> str:
    return f'```{lang}\n{text.replace("```", "ˋˋˋ")}\n```'


def tool_input(name: str, inp: dict) -> str:
    if name in ('Write',):
        body = inp.get('content', '')
        return f'**Write** `{inp.get("file_path")}` ({len(body.splitlines())} строк)\n\n' + fence(clip(body, MAX_INPUT))
    if name == 'Edit':
        return f'**Edit** `{inp.get("file_path")}`\n\n' + fence(clip(f'- {inp.get("old_string", "")}\n+ {inp.get("new_string", "")}', MAX_INPUT), 'diff')
    if name in ('Bash', 'PowerShell'):
        desc = inp.get('description', '')
        return f'**{name}** — {desc}\n\n' + fence(clip(inp.get('command', ''), MAX_INPUT), 'bash')
    if name == 'Read':
        return f'**Read** `{inp.get("file_path")}`'
    if name == 'Agent':
        return f'**Agent** ({inp.get("subagent_type", "general")}) — {inp.get("description")}\n\n' + fence(clip(inp.get('prompt', ''), MAX_INPUT))
    if name == 'AskUserQuestion':
        qs = inp.get('questions', [])
        lines = []
        for q in qs:
            lines.append(f'> {q.get("question")}')
            for o in q.get('options', []):
                lines.append(f'> - **{o.get("label")}** — {o.get("description")}')
        return '**Вопрос пользователю**\n\n' + '\n'.join(lines)
    short = json.dumps(inp, ensure_ascii=False)
    return f'**{name}**\n\n' + fence(clip(short, MAX_INPUT), 'json')


def result_text(content) -> str:
    if isinstance(content, str):
        return content
    parts = []
    for c in content or []:
        if c.get('type') == 'text':
            parts.append(c.get('text', ''))
        elif c.get('type') == 'image':
            parts.append('[изображение: скриншот, который инструмент посмотрел]')
    return '\n'.join(parts)


out = ['# История работы с AI', '',
       'Claude Code, модель Claude Opus 5.5, один диалог. Порядок исходный. '
       'Служебные вставки и рассуждения модели не выгружены, длинные файлы и выводы обрезаны, '
       'личные данные заменены плейсхолдерами. Субагенты (прогоны тестов, независимые ревью, хаос-тест) '
       'показаны вызовом и отчётом под заголовком «Отчёт субагента», без служебной обёртки. '
       'Когда диалог становился длинным, инструмент сжимал старую часть: в выгрузке это видно как сообщение-резюме, '
       'а все исходные сообщения до него сохранены полностью.', '']
names = {}
for line in open(src, encoding='utf8'):
    d = json.loads(line)
    t = d.get('type')
    msg = d.get('message') or {}
    content = msg.get('content')
    if t == 'user':
        raw = content if isinstance(content, str) else ''.join(c.get('text', '') for c in content or [] if c.get('type') == 'text')
        rep = agent_report(raw)
        if rep is not None:
            out += ['### Отчёт субагента', '', scrub(rep), '']
            continue
        if isinstance(content, str):
            text = scrub(content).strip()
            if text:
                out += ['---', '', '## Пользователь', '', text, '']
            continue
        for c in content or []:
            if c.get('type') == 'text':
                text = scrub(c.get('text', '')).strip()
                if text and not text.startswith('['):
                    out += ['---', '', '## Пользователь', '', text, '']
            elif c.get('type') == 'tool_result':
                res = scrub(result_text(c.get('content')))
                name = names.get(c.get('tool_use_id'), '')
                if name in ('Write', 'Edit') and not c.get('is_error'):
                    continue
                label = 'Ошибка' if c.get('is_error') else 'Результат'
                if res.strip():
                    out += [f'<details><summary>{label}</summary>', '', fence(clip(res, MAX_RESULT)), '', '</details>', '']
    elif t == 'assistant':
        for c in content or []:
            if c.get('type') == 'text':
                text = scrub(c.get('text', '')).strip()
                if text:
                    out += ['### Claude', '', text, '']
            elif c.get('type') == 'tool_use':
                names[c.get('id')] = c.get('name')
                out += [scrub(tool_input(c.get('name'), c.get('input') or {})), '']

open(dst, 'w', encoding='utf8').write('\n'.join(out))
print(f'{dst}: {len(out)} строк')
