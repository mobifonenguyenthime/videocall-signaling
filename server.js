/**
 * 📡 VideoCall Signaling Server
 * WebRTC Signaling Server dùng Socket.IO
 * 
 * Chạy: node server.js
 * Port mặc định: 3000
 */

const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const os = require('os');

const app = express();
const server = http.createServer(app);

// CORS cho tất cả origins (development)
app.use(cors());

const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  },
  transports: ['websocket', 'polling']
});

// Lưu trữ rooms: { roomName: [socketId1, socketId2] }
const rooms = {};

// Log helper
function log(msg, data = '') {
  const time = new Date().toLocaleTimeString('vi-VN');
  console.log(`[${time}] ${msg}`, data);
}

// ==============================
// Socket.IO Events
// ==============================

io.on('connection', (socket) => {
  log(`✅ Kết nối mới: ${socket.id}`);

  // User joins a room
  socket.on('join', (data) => {
    const { room, username } = data;
    
    if (!room) {
      socket.emit('error', { message: 'Tên phòng không hợp lệ' });
      return;
    }

    // Kiểm tra phòng đã đầy chưa (tối đa 2 người)
    if (rooms[room] && rooms[room].length >= 2) {
      socket.emit('room-full', { message: 'Phòng đã đầy (tối đa 2 người)' });
      log(`❌ Phòng đầy: ${room}`);
      return;
    }

    // Tham gia phòng
    socket.join(room);
    socket.username = username || socket.id;
    socket.currentRoom = room;

    if (!rooms[room]) {
      rooms[room] = [];
    }
    rooms[room].push(socket.id);

    log(`👤 ${username} đã vào phòng: ${room} (${rooms[room].length}/2 người)`);

    // Thông báo cho người kia trong phòng
    socket.to(room).emit('user-joined', {
      userId: socket.username,
      socketId: socket.id
    });

    // Thông báo thành công cho người vừa join
    socket.emit('joined', {
      room: room,
      userId: socket.id,
      usersInRoom: rooms[room].length
    });
  });

  // Forward Offer (Caller → Callee)
  socket.on('offer', (data) => {
    const room = data.room || socket.currentRoom;
    log(`📤 Offer từ ${socket.username} → phòng ${room}`);
    socket.to(room).emit('offer', {
      type: data.type,
      sdp: data.sdp,
      from: socket.username
    });
  });

  // Forward Answer (Callee → Caller)
  socket.on('answer', (data) => {
    const room = data.room || socket.currentRoom;
    log(`📤 Answer từ ${socket.username} → phòng ${room}`);
    socket.to(room).emit('answer', {
      type: data.type,
      sdp: data.sdp,
      from: socket.username
    });
  });

  // Forward ICE Candidate
  socket.on('ice-candidate', (data) => {
    const room = data.room || socket.currentRoom;
    socket.to(room).emit('ice-candidate', {
      sdpMid: data.sdpMid,
      sdpMLineIndex: data.sdpMLineIndex,
      candidate: data.candidate,
      from: socket.username
    });
  });

  // User leaves room
  socket.on('leave', (data) => {
    const room = data?.room || socket.currentRoom;
    if (room) {
      leaveRoom(socket, room);
    }
  });

  // Disconnect
  socket.on('disconnect', () => {
    log(`❌ Ngắt kết nối: ${socket.id} (${socket.username})`);
    if (socket.currentRoom) {
      leaveRoom(socket, socket.currentRoom);
    }
  });
});

// ==============================
// Helper: Leave Room
// ==============================
function leaveRoom(socket, room) {
  socket.leave(room);

  if (rooms[room]) {
    rooms[room] = rooms[room].filter(id => id !== socket.id);
    log(`👋 ${socket.username} đã rời phòng: ${room} (còn ${rooms[room].length} người)`);

    // Thông báo người còn lại
    socket.to(room).emit('user-left', {
      userId: socket.username,
      socketId: socket.id
    });

    // Xóa phòng nếu trống
    if (rooms[room].length === 0) {
      delete rooms[room];
      log(`🗑️ Phòng ${room} đã bị xóa`);
    }
  }

  socket.currentRoom = null;
}

// ==============================
// REST API
// ==============================

// Health check
app.get('/', (req, res) => {
  res.json({
    status: 'running',
    message: 'VideoCall Signaling Server đang chạy',
    rooms: Object.keys(rooms).length,
    connections: io.engine.clientsCount
  });
});

// Rooms info
app.get('/rooms', (req, res) => {
  const roomInfo = Object.entries(rooms).map(([name, users]) => ({
    name,
    users: users.length,
    full: users.length >= 2
  }));
  res.json(roomInfo);
});

// ==============================
// Start Server
// ==============================

const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => {
  // Lấy IP local
  const networkInterfaces = os.networkInterfaces();
  let localIP = 'localhost';
  for (const name of Object.keys(networkInterfaces)) {
    for (const net of networkInterfaces[name]) {
      if (net.family === 'IPv4' && !net.internal) {
        localIP = net.address;
        break;
      }
    }
  }

  console.log('');
  console.log('🚀 ==========================================');
  console.log('📡 VideoCall Signaling Server đang chạy!');
  console.log('==========================================');
  console.log(`🌐 Local:   http://localhost:${PORT}`);
  console.log(`📱 Mobile:  http://${localIP}:${PORT}`);
  console.log('');
  console.log('📱 Nhập vào app Android:');
  console.log(`   Server URL: http://${localIP}:${PORT}`);
  console.log('==========================================');
  console.log('');
});
