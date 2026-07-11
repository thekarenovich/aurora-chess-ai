from __future__ import annotations

import random
import time
from dataclasses import dataclass

import chess

PIECE_VALUES = {
    chess.PAWN: 100,
    chess.KNIGHT: 320,
    chess.BISHOP: 330,
    chess.ROOK: 500,
    chess.QUEEN: 900,
    chess.KING: 20_000,
}

CENTER = {chess.D4, chess.E4, chess.D5, chess.E5}
EXTENDED_CENTER = {chess.C3, chess.D3, chess.E3, chess.F3, chess.C4, chess.F4,
                   chess.C5, chess.F5, chess.C6, chess.D6, chess.E6, chess.F6}


@dataclass(frozen=True)
class SearchConfig:
    depth: int
    randomness: float
    time_limit: float


CONFIGS = {
    "beginner": SearchConfig(depth=1, randomness=0.65, time_limit=0.25),
    "easy": SearchConfig(depth=2, randomness=0.35, time_limit=0.55),
    "medium": SearchConfig(depth=3, randomness=0.10, time_limit=1.20),
    "hard": SearchConfig(depth=4, randomness=0.02, time_limit=2.25),
    "master": SearchConfig(depth=5, randomness=0.0, time_limit=4.00),
}


def evaluate(board: chess.Board) -> int:
    if board.is_checkmate():
        return -1_000_000 if board.turn == chess.WHITE else 1_000_000
    if board.is_stalemate() or board.is_insufficient_material():
        return 0

    score = 0
    for piece_type, value in PIECE_VALUES.items():
        score += len(board.pieces(piece_type, chess.WHITE)) * value
        score -= len(board.pieces(piece_type, chess.BLACK)) * value

    for square in CENTER:
        piece = board.piece_at(square)
        if piece:
            score += 25 if piece.color == chess.WHITE else -25

    for square in EXTENDED_CENTER:
        piece = board.piece_at(square)
        if piece:
            score += 8 if piece.color == chess.WHITE else -8

    # Mobility and king safety.
    mobility = board.legal_moves.count()
    score += mobility * (2 if board.turn == chess.WHITE else -2)

    if board.has_kingside_castling_rights(chess.WHITE):
        score += 16
    if board.has_kingside_castling_rights(chess.BLACK):
        score -= 16

    return score


def ordered_moves(board: chess.Board) -> list[chess.Move]:
    def key(move: chess.Move) -> int:
        value = 0
        if board.is_capture(move):
            victim = board.piece_at(move.to_square)
            attacker = board.piece_at(move.from_square)
            if victim and attacker:
                value += 10 * PIECE_VALUES[victim.piece_type] - PIECE_VALUES[attacker.piece_type]
        if move.promotion:
            value += PIECE_VALUES.get(move.promotion, 0)
        board.push(move)
        if board.is_check():
            value += 60
        board.pop()
        return value

    return sorted(board.legal_moves, key=key, reverse=True)


def minimax(
    board: chess.Board,
    depth: int,
    alpha: int,
    beta: int,
    maximizing: bool,
    deadline: float,
) -> int:
    if time.monotonic() >= deadline:
        return evaluate(board)
    if depth == 0 or board.is_game_over():
        return evaluate(board)

    if maximizing:
        best = -10**9
        for move in ordered_moves(board):
            board.push(move)
            best = max(best, minimax(board, depth - 1, alpha, beta, False, deadline))
            board.pop()
            alpha = max(alpha, best)
            if beta <= alpha or time.monotonic() >= deadline:
                break
        return best

    best = 10**9
    for move in ordered_moves(board):
        board.push(move)
        best = min(best, minimax(board, depth - 1, alpha, beta, True, deadline))
        board.pop()
        beta = min(beta, best)
        if beta <= alpha or time.monotonic() >= deadline:
            break
    return best


def choose_move(board: chess.Board, difficulty: str) -> tuple[chess.Move | None, int]:
    if board.is_game_over():
        return None, evaluate(board)

    config = CONFIGS.get(difficulty, CONFIGS["medium"])
    moves = ordered_moves(board)

    if random.random() < config.randomness:
        move = random.choice(moves)
        board.push(move)
        score = evaluate(board)
        board.pop()
        return move, score

    deadline = time.monotonic() + config.time_limit
    maximizing = board.turn == chess.WHITE
    scored: list[tuple[int, chess.Move]] = []

    for move in moves:
        board.push(move)
        score = minimax(
            board,
            config.depth - 1,
            -10**9,
            10**9,
            not maximizing,
            deadline,
        )
        board.pop()
        scored.append((score, move))
        if time.monotonic() >= deadline:
            break

    if not scored:
        return moves[0], 0

    scored.sort(key=lambda item: item[0], reverse=maximizing)
    best_score, best_move = scored[0]

    # Softer play on lower levels.
    if difficulty in {"easy", "medium"} and len(scored) > 2 and random.random() < config.randomness:
        best_score, best_move = random.choice(scored[: min(4, len(scored))])

    return best_move, best_score
