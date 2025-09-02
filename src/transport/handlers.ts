import { Match } from '../models/Match';
import { rollDice, applyMove } from '../game/engine';

export async function onReqRollDice(socket: any, userId: string, roomId: string) {
    const match = await Match.findOne({ roomId });
    if (!match) return socket.emit('EVT_ERROR', { code: 'E_ROOM_NOT_FOUND', message: 'Room not found' });

    if (!match.turn || match.turn.userId !== userId) return socket.emit('EVT_ERROR', { code: 'E_NOT_YOUR_TURN', message: 'Not your turn' });

    const diceValue = rollDice();
    match.lastDice = { userId, value: diceValue, ts: Date.now() };
    match.diceHistory.push(match.lastDice);

    await match.save();
    socket.to(roomId).emit('EVT_DICE', { userId, value: diceValue, serverTs: Date.now() });
    socket.emit('EVT_DICE', { userId, value: diceValue, serverTs: Date.now() });
}

export async function onReqMove(socket: any, userId: string, roomId: string, pawnId: string, steps: number) {
    const match = await Match.findOne({ roomId });
    if (!match) return socket.emit('EVT_ERROR', { code: 'E_ROOM_NOT_FOUND', message: 'Room not found' });

    if (!match.turn || match.turn.userId !== userId) return socket.emit('EVT_ERROR', { code: 'E_NOT_YOUR_TURN', message: 'Not your turn' });

    if (!match.lastDice || match.lastDice.userId !== userId || match.lastDice.value !== steps) {
        return socket.emit('EVT_ERROR', { code: 'E_INVALID_MOVE', message: 'Invalid steps' });
    }

    // Check for board, pawns, and meta existence
    if (!match.board || !match.board.pawns || !match.meta || typeof match.meta.trackLen !== 'number') {
        return socket.emit('EVT_ERROR', { code: 'E_INVALID_MATCH', message: 'Match data incomplete' });
    }
    const result = applyMove(match.board.pawns as Map<string, any[]>, userId, pawnId, steps, match.meta.trackLen);
    if (!result.ok) return socket.emit('EVT_ERROR', { code: 'E_INVALID_MOVE', message: 'Move not valid' });

    // Persist and broadcast move
    await match.save();
    socket.to(roomId).emit('EVT_MOVE_APPLIED', result.event);
    socket.emit('EVT_MOVE_APPLIED', result.event);

    // Setup awaiting ACK, turn advance logic (to implement)
}
