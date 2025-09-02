import { Schema, model } from 'mongoose';

const PawnSchema = new Schema({
    pawnId: { type: String, required: true },
    pos: { type: Number, required: true },
});

const PlayerSchema = new Schema({
    userId: String,
    userName: String,
    seat: Number,
    connected: Boolean,
    lastSeen: Number,
});

const MatchSchema = new Schema({
    roomId: { type: String, unique: true },
    joinCode: String,
    createdAt: Date,
    expiresAt: Date,
    status: { type: String, enum: ['waiting', 'active', 'ended'], default: 'waiting' },
    players: [PlayerSchema],
    board: {
        pawns: { type: Map, of: [PawnSchema] },
    },
    turn: {
        userId: String,
        turnSeq: Number,
        deadlineTs: Number,
        awaitingAckFrom: { type: String, default: null },
    },
    diceHistory: [
        {
            userId: String,
            value: Number,
            ts: Number,
        },
    ],
    lastDice: {
        userId: String,
        value: Number,
        ts: Number,
    },
    meta: {
        variant: String,
        trackLen: Number,
    },
    bot: {
        active: Boolean,
        forSeat: Number,
        since: Number,
    },
});

export const Match = model('Match', MatchSchema);
