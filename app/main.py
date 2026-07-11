from pathlib import Path

import chess
from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from .engine import CONFIGS, choose_move

BASE_DIR = Path(__file__).resolve().parent.parent
STATIC_DIR = BASE_DIR / "static"

app = FastAPI(
    title="Aurora Chess AI",
    version="1.0.0",
    description="Adaptive chess application with a FastAPI chess engine.",
)

# Both routes are supported:
# /assets/... when the application is opened at http://127.0.0.1:8000/
# /static/assets/... when index.html is opened through /static/index.html
app.mount("/assets", StaticFiles(directory=STATIC_DIR / "assets"), name="assets")
app.mount("/static", StaticFiles(directory=STATIC_DIR, html=True), name="static")


class MoveRequest(BaseModel):
    fen: str
    difficulty: str = Field(default="medium")


class MoveResponse(BaseModel):
    move: str | None
    san: str | None
    fen: str
    score: int
    game_over: bool
    result: str | None


@app.get("/api/health")
def health() -> dict:
    return {
        "status": "ok",
        "engine": "alpha-beta",
        "levels": list(CONFIGS),
    }


@app.post("/api/ai-move", response_model=MoveResponse)
def ai_move(payload: MoveRequest) -> MoveResponse:
    if payload.difficulty not in CONFIGS:
        raise HTTPException(status_code=422, detail="Unknown difficulty")

    try:
        board = chess.Board(payload.fen)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail="Invalid FEN") from exc

    if board.is_game_over():
        return MoveResponse(
            move=None,
            san=None,
            fen=board.fen(),
            score=0,
            game_over=True,
            result=board.result(),
        )

    move, score = choose_move(board, payload.difficulty)
    if move is None:
        raise HTTPException(status_code=409, detail="No legal move available")

    san = board.san(move)
    board.push(move)
    return MoveResponse(
        move=move.uci(),
        san=san,
        fen=board.fen(),
        score=score,
        game_over=board.is_game_over(),
        result=board.result() if board.is_game_over() else None,
    )


@app.get("/")
def index() -> FileResponse:
    return FileResponse(STATIC_DIR / "index.html")


@app.get("/{path:path}")
def spa_fallback(path: str) -> FileResponse:
    candidate = STATIC_DIR / path
    if candidate.is_file():
        return FileResponse(candidate)
    return FileResponse(STATIC_DIR / "index.html")
