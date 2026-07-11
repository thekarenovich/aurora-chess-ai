# Aurora Chess AI

Красивое адаптивное шахматное приложение на **FastAPI** с режимами «игрок против игрока» и «игрок против AI».

## Возможности

- 5 уровней сложности AI
- серверный alpha-beta движок на Python
- браузерный AI для GitHub Pages
- игра вдвоём на одном устройстве
- легальные шахматные правила через chess.js / python-chess
- рокировка, взятие на проходе, превращение пешки
- история ходов, подсказки, FEN
- оценка позиции и AI Insight
- таймеры 3/5/10 минут
- статистика, звук, темы, PWA
- адаптация под desktop, tablet и mobile

## Запуск в PyCharm

```bash
python -m venv .venv
```

macOS/Linux:

```bash
source .venv/bin/activate
```

Windows:

```bash
.venv\Scripts\activate
```

```bash
pip install -r requirements.txt
python run.py
```

Приложение: `http://127.0.0.1:8000`  
Swagger: `http://127.0.0.1:8000/docs`

## GitHub Pages

1. Создайте публичный репозиторий.
2. Выполните `git add .`, `git commit`, `git push`.
3. На GitHub откройте `Settings → Pages`.
4. В `Source` выберите `GitHub Actions`.
5. Workflow `.github/workflows/pages.yml` опубликует папку `static`.

Адрес будет:

```text
https://USERNAME.github.io/REPOSITORY/
```

На GitHub Pages FastAPI не запускается, поэтому приложение автоматически использует встроенный браузерный AI. Локально используется FastAPI engine.

## API

`POST /api/ai-move`

```json
{
  "fen": "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1",
  "difficulty": "medium"
}
```


## Если интерфейс отображается без стилей

Запускайте проект командой:

```bash
python run.py
```

и открывайте строго:

```text
http://127.0.0.1:8000/
```

Не открывайте `static/index.html` двойным кликом из файловой системы.

Если браузер показывает старый интерфейс:

1. Откройте DevTools.
2. Перейдите в `Application → Service Workers`.
3. Нажмите `Unregister`.
4. В `Application → Storage` нажмите `Clear site data`.
5. Выполните жёсткое обновление: `Cmd+Shift+R` или `Ctrl+Shift+R`.
