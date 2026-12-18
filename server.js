import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import crypto from 'node:crypto';
import http from 'node:http';
import { Server } from 'socket.io';

const app = express();
const httpServer = http.createServer(app);
const io = new Server(httpServer, {
  cors: { origin: process.env.WEBAPP_ORIGIN?.split(',') ?? [], methods: ['GET', 'POST'] }
});

app.use(cors({ origin: process.env.WEBAPP_ORIGIN?.split(',') ?? [] }));
app.use(express.json());

function verifyTelegramInitData(initData, botToken) {
  if (!initData || !botToken) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) return null;
  params.delete('hash');
  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`).join('\\n');
  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const calculated = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');
  const a = Buffer.from(calculated, 'hex');
  const b = Buffer.from(hash, 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  const authDate = Number(params.get('auth_date') || 0);
  if (!authDate || Math.abs(Date.now() / 1000 - authDate) > 86400) return null;
  try { return JSON.parse(params.get('user') || 'null'); } catch { return null; }
}

app.get('/health', (_req, res) => res.json({ ok: true, service: 'hokm-server' }));

app.post('/api/auth/telegram', (req, res) => {
  const user = verifyTelegramInitData(req.body?.initData, process.env.BOT_TOKEN);
  if (!user) return res.status(401).json({ error: 'Invalid Telegram initData' });
  // TODO: create/find user in database and issue a short-lived application session.
  res.json({ ok: true, user: { id: user.id, first_name: user.first_name, username: user.username } });
});

io.use((socket, next) => {
  const user = verifyTelegramInitData(socket.handshake.auth?.initData, process.env.BOT_TOKEN);
  if (!user) return next(new Error('Telegram authentication required'));
  socket.data.user = user;
  next();
});

io.on('connection', socket => {
  socket.emit('server:ready', { ok: true });
  // TODO: matchmaking, private rooms, authoritative turns, reconnect/resume,
  // anti-cheat validation, match results, rating and coin ledger.
});

const port = Number(process.env.PORT || 3000);
httpServer.listen(port, () => console.log(`Hokm server listening on ${port}`));
