import express from 'express';
import http from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import { connectDB } from './db';
import { Match } from './models/Match';
import { rollDice, applyMove } from './game/engine';

const app = express();
app.use(cors());
app.use(express.json());

const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

// Health check endpoint
app.get('/health', (req, res) => {
    res.status(200).send('OK');
});

io.on('connection', (socket) => {
    console.log(`Client connected: ${socket.id}`);

    socket.on('CREATE_PRIVATE_ROOM', async ({ userId, userName }) => {
        // Generate roomId and joinCode
        const roomId = `${Date.now()}_${userId}`;
        const joinCode = Math.random().toString(36).substring(2, 8).toUpperCase();

        // Create initial match
        const match = new Match({
            roomId,
            joinCode,
            createdAt: new Date(),
            expiresAt: new Date(Date.now() + 10 * 60 * 1000), // 10 min
            status: 'waiting',
            players: [{ userId, userName, seat: 0, connected: true, lastSeen: Date.now() }],
            board: { pawns: new Map() },
            turn: { turnSeq: 0, userId: '', deadlineTs: 0, awaitingAckFrom: null },
            diceHistory: [],
            meta: { variant: 'mini2p', trackLen: 24 },
            bot: { active: false },
        });
        await match.save();

        socket.join(roomId);
        socket.emit('EVT_ROOM_CREATED', { roomId, joinCode, matchDeadline: match.expiresAt?.getTime() ?? Date.now() + 10 * 60 * 1000 });
    });

    socket.on('JOIN_ROOM', async ({ joinCode, userId, userName }) => {
        const match = await Match.findOne({ joinCode });
        if (!match || match.status !== 'waiting') {
            return socket.emit('EVT_ERROR', { code: 'E_ROOM_NOT_FOUND', message: 'Room not found or closed' });
        }

        if (match.players.length >= 2) {
            return socket.emit('EVT_ERROR', { code: 'E_JOIN_CLOSED', message: 'Room full' });
        }

        match.players.push({ userId, userName, seat: 1, connected: true, lastSeen: Date.now() });
        match.status = 'active';
        if (!match.turn) {
            match.turn = { turnSeq: 1, userId: match.players[0].userId, deadlineTs: Date.now() + 60000, awaitingAckFrom: '' };
        } else {
            match.turn.userId = match.players[0].userId; // randomly could be 0 or 1 in real implementation
            match.turn.turnSeq = 1;
            match.turn.deadlineTs = Date.now() + 60000; // e.g., 60s per turn
        }

        await match.save();

        if (typeof match.roomId === 'string') {
            socket.join(match.roomId);

            io.to(match.roomId).emit('EVT_ROOM_JOINED', { roomId: match.roomId, players: match.players, you: userId });
            io.to(match.roomId).emit('STATE_SYNC', {
                board: match.board,
                turnUserId: match.turn.userId,
                diceHistory: match.diceHistory,
                matchDeadline: match.expiresAt?.getTime() ?? Date.now() + 10 * 60 * 1000,
            });
        } else {
            socket.emit('EVT_ERROR', { code: 'E_ROOM_ID_INVALID', message: 'Room ID is invalid' });
            return;
        }

        io.to(match.roomId).emit('EVT_TURN', {
            userId: match.turn.userId,
            deadlineTs: match.turn.deadlineTs,
            turnSeq: match.turn.turnSeq,
        });
    });

    socket.on('REQ_ROLL_DICE', async ({ userId, roomId }) => {
        const match = await Match.findOne({ roomId });
        if (!match) return;

        if (!match.turn || match.turn.userId !== userId) {
            socket.emit('EVT_ERROR', { code: 'E_NOT_YOUR_TURN', message: 'Not your turn' });
            return;
        }

        const diceValue = rollDice();
        match.lastDice = { userId, value: diceValue, ts: Date.now() };
        match.diceHistory.push(match.lastDice);

        await match.save();

        io.to(roomId).emit('EVT_DICE', { userId, value: diceValue, serverTs: Date.now() });
    });

    socket.on('REQ_MOVE', async ({ userId, roomId, pawnId, steps }) => {
        const match = await Match.findOne({ roomId });
        if (!match) return;

        if (!match.turn || match.turn.userId !== userId) {
            socket.emit('EVT_ERROR', { code: 'E_NOT_YOUR_TURN', message: 'Not your turn' });
            return;
        }

        if (!match.lastDice || match.lastDice.value !== steps || match.lastDice.userId !== userId) {
            socket.emit('EVT_ERROR', { code: 'E_INVALID_MOVE', message: 'Invalid dice for move' });
            return;
        }

        if (!match.board || !match.board.pawns) {
            socket.emit('EVT_ERROR', { code: 'E_INVALID_BOARD', message: 'Board state is invalid' });
            return;
        }
        const trackLen = match.meta?.trackLen ?? 24;
        const moveResult = applyMove(match.board.pawns as Map<string, any[]>, userId, pawnId, steps, trackLen);
        if (!moveResult.ok) {
            socket.emit('EVT_ERROR', { code: 'E_INVALID_MOVE', message: 'Invalid move attempted' });
            return;
        }

        await match.save();

        io.to(roomId).emit('EVT_MOVE_APPLIED', moveResult.event);

        // Wait for ACK_TURN_DONE event to advance turn (not shown here)
    });

    socket.on('disconnect', () => {
        console.log(`Client disconnected: ${socket.id}`);
    });
});

const PORT = process.env.PORT || 3000;

connectDB(process.env.MONGO_URL || 'mongodb://localhost:27017/').then(() => {
    server.listen(PORT, () => console.log(`Server listening on port ${PORT}`));
});
