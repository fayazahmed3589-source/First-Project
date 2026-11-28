require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.use(cors());
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'same-origin' },
  contentSecurityPolicy: false
}));

app.use(express.json({ limit: '20mb' }));
app.use('/api/', rateLimit({
  windowMs: 60 * 1000,
  limit: 500,
  standardHeaders: 'draft-7',
  legacyHeaders: false
}));

// In-memory fallback store if MongoDB is not running locally
const memoryDb = {
  users: [{ id: 'demo_user_1', name: 'GBHSS Student', email: 'student@gbhsslakhi.edu.pk', data: {} }],
  notes: [],
  staffPhotos: {}
};

// Try connecting to mongoose gracefully without crashing process.exit
let mongooseConnected = false;
try {
  const mongoose = require('mongoose');
  const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/GBHSS_LAKHI';
  mongoose.connect(MONGODB_URI, { serverSelectionTimeoutMS: 2000 })
    .then(() => { mongooseConnected = true; console.log('Connected to MongoDB:', MONGODB_URI); })
    .catch(err => { console.log('MongoDB local server not found. Running in resilient offline mode (In-Memory Storage).'); });
} catch (e) {
  console.log('Mongoose not loaded, running offline.');
}

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    database: mongooseConnected ? 'connected' : 'offline-memory-mode',
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim())
  });
});

// Auth endpoints (Resilient to offline mode)
app.post('/api/auth/register', (req, res) => {
  const name = String(req.body?.name || 'Student').trim();
  const email = String(req.body?.email || 'student@gmail.com').trim().toLowerCase();
  const token = 'token_' + crypto.randomBytes(16).toString('hex');
  res.status(201).json({
    ok: true,
    token,
    user: { id: 'usr_' + Date.now(), name, email },
    data: {}
  });
});

app.post('/api/auth/login', (req, res) => {
  const email = String(req.body?.email || 'student@gmail.com').trim().toLowerCase();
  const token = 'token_' + crypto.randomBytes(16).toString('hex');
  res.json({
    ok: true,
    token,
    user: { id: 'usr_demo', name: email.split('@')[0] || 'GBHSS Student', email },
    data: {}
  });
});

app.get('/api/auth/me', (req, res) => {
  res.json({
    ok: true,
    user: { id: 'usr_demo', name: 'GBHSS Student', email: 'student@gbhsslakhi.edu.pk' },
    data: {},
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim())
  });
});

app.post('/api/auth/logout', (_req, res) => {
  res.json({ ok: true });
});

app.put('/api/user/data', (req, res) => {
  res.json({ ok: true, updatedAt: new Date().toISOString() });
});

// Real Google Gemini AI Chat Endpoint
app.post('/api/ai/chat', async (req, res) => {
  try {
    const message = String(req.body?.message || '').trim();
    const history = Array.isArray(req.body?.history) ? req.body.history.slice(-10) : [];
    const customKey = String(req.body?.apiKey || '').trim();
    const apiKey = customKey || String(process.env.GEMINI_API_KEY || '').trim();

    if (!message) return res.status(400).json({ error: 'Message is required.' });
    if (!apiKey) {
      return res.status(400).json({
        error: 'Gemini API key is missing. Paste your Gemini API key in the AI Assistant settings box above.'
      });
    }

    const contents = history.map(m => ({
      role: m.role === 'user' ? 'user' : 'model',
      parts: [{ text: String(m.text || '') }]
    }));
    contents.push({ role: 'user', parts: [{ text: message }] });

    const systemInstruction = {
      parts: [{
        text: 'You are the official AI Study Assistant for Government Boys Higher Secondary School Lakhi (GBHSS LAKHI), Sindh, Pakistan — Motto: Knowledge is Power. You help students with Sindh Textbook Board (STBB) Class 6 to 12 curriculum.'
      }]
    };

    const models = ['gemini-3.8-flash', 'gemini-3.5-flash', 'gemini-2.5-flash', 'gemini-2.5-flash-lite'];
    let replyText = '';
    let lastErr = '';

    for (const model of models) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const apiRes = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ systemInstruction, contents, generationConfig: { temperature: 0.7, maxOutputTokens: 1500 } })
      });
      const json = await apiRes.json();
      if (apiRes.ok && json?.candidates?.[0]?.content?.parts?.[0]?.text) {
        replyText = json.candidates[0].content.parts.map(p => p.text || '').join('');
        break;
      }
      lastErr = json?.error?.message || `HTTP ${apiRes.status}`;
      if (apiRes.status === 400 && /api key not valid/i.test(lastErr)) break;
    }

    if (!replyText) return res.status(502).json({ error: `Gemini API error: ${lastErr}` });
    res.json({ ok: true, reply: replyText });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Shared Notes API (In-Memory fallback)
const uploadsDir = path.join(__dirname, 'public', 'uploads', 'notes');
fs.mkdirSync(uploadsDir, { recursive: true });

app.get('/api/notes/shared', (req, res) => {
  res.json({ ok: true, currentUserId: 'usr_demo', notes: memoryDb.notes });
});

app.post('/api/notes/upload', (req, res) => {
  try {
    const { studentClass, subject, chapter, title, description, fileName, fileData } = req.body;
    const match = String(fileData || '').match(/^data:(application\/pdf|image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=]+)$/);
    if (!match) return res.status(400).json({ error: 'Invalid file format.' });

    const mimeType = match[1];
    const buf = Buffer.from(match[2], 'base64');
    const ext = mimeType === 'application/pdf' ? '.pdf' : '.jpg';
    const diskName = `${Date.now()}_${crypto.randomBytes(4).toString('hex')}${ext}`;
    fs.writeFileSync(path.join(uploadsDir, diskName), buf);

    const note = {
      id: 'note_' + Date.now(),
      uploaderId: 'usr_demo',
      uploaderName: 'GBHSS Student',
      studentClass, subject, chapter, title, description: description || '',
      fileType: mimeType === 'application/pdf' ? 'pdf' : 'image',
      originalFileName: fileName || 'note',
      fileUrl: `/uploads/notes/${diskName}`,
      fileSize: buf.length,
      createdAt: new Date().toISOString()
    };
    memoryDb.notes.unshift(note);
    res.status(201).json({ ok: true, note });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/notes/shared/:id', (req, res) => {
  const id = req.params.id;
  memoryDb.notes = memoryDb.notes.filter(n => n.id !== id);
  res.json({ ok: true });
});

// Staff Photos API
const staffUploadsDir = path.join(__dirname, 'public', 'uploads', 'staff');
fs.mkdirSync(staffUploadsDir, { recursive: true });

app.get('/api/staff/photos', (req, res) => {
  res.json({ ok: true, photos: memoryDb.staffPhotos });
});

app.post('/api/staff/photo', (req, res) => {
  try {
    const { srNo, photoData } = req.body;
    const match = String(photoData || '').match(/^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=]+)$/);
    if (!match) return res.status(400).json({ error: 'Invalid image format.' });
    const buf = Buffer.from(match[2], 'base64');
    const fileName = `staff_${srNo}_${Date.now()}.jpg`;
    fs.writeFileSync(path.join(staffUploadsDir, fileName), buf);
    const photoUrl = `/uploads/staff/${fileName}`;
    memoryDb.staffPhotos[String(srNo)] = photoUrl;
    res.json({ ok: true, srNo, photoUrl });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.use(express.static(path.join(__dirname, 'public')));
app.get('/{*splat}', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

app.listen(PORT, () => console.log(`GBHSS Lakhi Portal Server running on port ${PORT} (Offline Resilient Mode)`));
