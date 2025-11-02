// src/server.ts - Main Express Server
import express, { Request, Response, NextFunction } from 'express';
import multer from 'multer';
import cors from 'cors';
import path from 'path';
import fs from 'fs/promises';
import { NoiseCanceller } from './modules/audio/noise-canceller';

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static('public'));
app.use('/uploads', express.static('uploads'));

// Configure multer for file uploads
const storage = multer.diskStorage({
  destination: async (req, file, cb) => {
    const uploadDir = './uploads/raw';
    await fs.mkdir(uploadDir, { recursive: true });
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueName = `${Date.now()}-${Math.round(Math.random() * 1E9)}${path.extname(file.originalname)}`;
    cb(null, uniqueName);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 }, // 50MB
  fileFilter: (req, file, cb) => {
    const allowedTypes = /wav|webm|ogg|mp3/;
    const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
    const mimetype = allowedTypes.test(file.mimetype);
    
    if (mimetype && extname) {
      return cb(null, true);
    }
    cb(new Error('Only audio files are allowed!'));
  }
});

// Initialize Noise Canceller
const noiseCanceller = new NoiseCanceller();

// Routes
app.post('/api/audio/upload', upload.single('audio'), async (req: Request, res: Response) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No audio file uploaded' });
    }

    const enableNoiseReduction = req.body.noiseReduction !== 'false';
    const rawFilePath = req.file.path;
    
    console.log(`📝 Processing audio: ${req.file.filename}`);
    console.log(`🔊 Noise reduction: ${enableNoiseReduction ? 'ENABLED' : 'DISABLED'}`);

    let processedFilePath = rawFilePath;
    let processingStats = null;

    if (enableNoiseReduction) {
      const startTime = Date.now();
      
      // Process audio through noise canceller
      const result = await noiseCanceller.processAudio(rawFilePath);
      processedFilePath = result.outputPath;
      
      const processingTime = Date.now() - startTime;
      
      processingStats = {
        processingTimeMs: processingTime,
        noiseReductionApplied: true,
        algorithm: 'FFmpeg-afftdn',
        originalSize: req.file.size,
        processedSize: result.fileSize
      };

      console.log(`✅ Processing complete in ${processingTime}ms`);
    }

    res.json({
      success: true,
      message: 'Audio processed successfully',
      data: {
        originalFile: {
          filename: req.file.filename,
          path: `/uploads/raw/${req.file.filename}`,
          size: req.file.size
        },
        processedFile: {
          filename: path.basename(processedFilePath),
          path: `/uploads/processed/${path.basename(processedFilePath)}`,
          size: processingStats?.processedSize || req.file.size
        },
        noiseReductionEnabled: enableNoiseReduction,
        stats: processingStats
      }
    });

  } catch (error) {
    console.error('❌ Error processing audio:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to process audio',
      details: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

// Download processed audio
app.get('/api/audio/download/:type/:filename', async (req: Request, res: Response) => {
  try {
    const { type, filename } = req.params;
    
    if (!['raw', 'processed'].includes(type)) {
      return res.status(400).json({ error: 'Invalid type parameter' });
    }

    const filePath = path.join(__dirname, '..', 'uploads', type, filename);
    
    try {
      await fs.access(filePath);
      res.download(filePath);
    } catch {
      res.status(404).json({ error: 'File not found' });
    }
  } catch (error) {
    res.status(500).json({ 
      error: 'Download failed', 
      details: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

// Health check
app.get('/api/health', (req: Request, res: Response) => {
  res.json({
    status: 'healthy',
    service: 'Blue Pigeon - Noise Cancelling Module',
    timestamp: new Date().toISOString(),
    noiseCancellerReady: noiseCanceller.isReady()
  });
});

// Initialize server
async function startServer() {
  try {
    // Create necessary directories
    await fs.mkdir('./uploads/raw', { recursive: true });
    await fs.mkdir('./uploads/processed', { recursive: true });
    
    // Initialize noise canceller
    await noiseCanceller.initialize();
    
    app.listen(PORT, () => {
      console.log('🚀 Blue Pigeon Noise Cancelling Module');
      console.log(`📡 Server running on http://localhost:${PORT}`);
      console.log(`✅ Noise Canceller: Ready`);
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}

startServer();

export default app;