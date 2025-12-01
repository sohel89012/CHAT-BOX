const path = require('path');
const fs = require('fs');
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const multer = require('multer');
const cors = require('cors');
const mongoose = require('mongoose');
const { connectToDatabase } = require('./database');

const PORT = process.env.PORT || 3000;

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: uploadsDir,
  filename: (_req, file, cb) => {
    const timestamp = Date.now();
    const ext = path.extname(file.originalname);
    cb(null, `${file.fieldname}-${timestamp}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Only image files are allowed'));
    }
  },
});

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.use('/uploads', express.static(uploadsDir));

const roomSchema = new mongoose.Schema(
  {
    code: { type: String, unique: true },
  },
  { timestamps: true }
);

const messageSchema = new mongoose.Schema(
  {
    roomCode: String,
    sender: String,
    text: String,
    imageUrl: String,
  },
  { timestamps: true }
);

const Room = mongoose.model('Room', roomSchema);
const Message = mongoose.model('Message', messageSchema);

function generateRoomCode() {
  return Math.random().toString(36).slice(2, 8).toUpperCase();
}

app.post('/api/rooms', async (_req, res) => {
  try {
    let code = generateRoomCode();
    while (await Room.exists({ code })) {
      code = generateRoomCode();
    }
    const room = await Room.create({ code });
    return res.status(201).json({ code: room.code });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to create room' });
  }
});

app.get('/api/rooms/:code', async (req, res) => {
  try {
    const room = await Room.findOne({ code: req.params.code.toUpperCase() });
    if (!room) {
      return res.status(404).json({ message: 'Room not found' });
    }
    return res.json({ code: room.code });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to fetch room' });
  }
});

app.post('/api/upload', upload.single('image'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ message: 'No image uploaded' });
  }

  const relativePath = `/uploads/${req.file.filename}`;
  return res.status(201).json({ url: relativePath });
});

io.on('connection', (socket) => {
  socket.on('joinRoom', async ({ username, roomCode }) => {
    const code = roomCode.toUpperCase();
    const room = await Room.findOne({ code });
    if (!room) {
      socket.emit('errorMessage', 'Room does not exist.');
      return;
    }

    socket.join(code);
    const recentMessages = await Message.find({ roomCode: code })
      .sort({ createdAt: -1 })
      .limit(25)
      .lean();
    socket.emit('chatHistory', recentMessages.reverse());

    socket.to(code).emit('systemMessage', `${username} joined the room`);

    socket.on('sendMessage', async (payload) => {
      if (payload.roomCode !== code) return;

      const message = await Message.create({
        roomCode: code,
        sender: payload.username,
        text: payload.text || '',
        imageUrl: payload.imageUrl || '',
      });

      io.to(code).emit('message', message);
    });

    socket.on('disconnect', () => {
      socket.to(code).emit('systemMessage', `${username} left the room`);
    });
  });
});

async function start() {
  try {
    await connectToDatabase();
    server.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
    });
  } catch (error) {
    console.error('Failed to start server', error);
    process.exit(1);
  }
}

start();

