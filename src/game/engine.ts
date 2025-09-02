export function rollDice(): number {
    return Math.floor(Math.random() * 6) + 1;
}

export function isValidMove(pawnPos: number, steps: number, trackLen: number): boolean {
    return pawnPos + steps <= trackLen;
}

export function applyMove(
    board: Map<string, any[]>,
    userId: string,
    pawnId: string,
    steps: number,
    trackLen: number,
): { ok: boolean; event?: any } {
    const pawns = board.get(userId);
    if (!pawns) return { ok: false };

    const pawn = pawns.find(p => p.pawnId === pawnId);
    if (!pawn) return { ok: false };

    if (!isValidMove(pawn.pos, steps, trackLen)) return { ok: false };

    const from = pawn.pos;
    pawn.pos += steps;
    const to = pawn.pos;

    return {
        ok: true,
        event: {
            pawnId,
            from,
            to,
            capture: false,
        },
    };
}
