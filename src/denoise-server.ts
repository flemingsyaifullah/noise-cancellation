// src/server.ts - Simple File Storage for Shiguredo (Browser Processing)
import express, { Request, Response } from 'express';
import multer from 'multer';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs/promises';

// ESM fix for __dirname
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static('public'));
app.use('/uploads', express.static('uploads'));

// Serve denoise-index.html as default
app.get('/', (req: Request, res: Response) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'denoise-index.html'));
});

// Configure multer for file uploads
const storage = multer.diskStorage({
  destination: async (req, file, cb) => {
    const isProcessed = file.fieldname === 'processedAudio';
    const uploadDir = isProcessed ? './uploads/processed' : './uploads/raw';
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
    const allowedTypes = /wav|webm|ogg|mp3|m4a/;
    const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
    const mimetype = allowedTypes.test(file.mimetype);
    
    if (mimetype && extname) {
      return cb(null, true);
    }
    cb(new Error('Only audio files are allowed!'));
  }
});

// ==========================================
// AI Processing Endpoint (Browser-side Shiguredo RNNoise)
// ==========================================
app.post('/api/audio/upload-ai', 
  upload.fields([
    { name: 'originalAudio', maxCount: 1 },
    { name: 'processedAudio', maxCount: 1 }
  ]), 
  async (req: Request, res: Response) => {
    try {
      const files = req.files as { [fieldname: string]: Express.Multer.File[] };
      
      if (!files.originalAudio || !files.processedAudio) {
        return res.status(400).json({ 
          error: 'Both original and processed audio required' 
        });
      }

      const originalFile = files.originalAudio[0];
      const processedFile = files.processedAudio[0];
      const noiseReductionEnabled = req.body.noiseReduction !== 'false';
      const engine = req.body.engine || '@shiguredo/rnnoise-wasm';

      console.log('📝 [AI] Received files:');
      console.log(`  - Original: ${originalFile.filename} (${originalFile.size} bytes)`);
      console.log(`  - Processed: ${processedFile.filename} (${processedFile.size} bytes)`);
      console.log(`  - AI Engine: ${engine}`);
      console.log(`  - AI Denoise: ${noiseReductionEnabled ? 'ENABLED' : 'DISABLED'}`);
      console.log(`  - Processing Location: Browser (WebAssembly)`);

      res.json({
        success: true,
        message: 'Audio saved successfully',
        data: {
          originalFile: {
            filename: originalFile.filename,
            path: `/uploads/raw/${originalFile.filename}`,
            size: originalFile.size
          },
          processedFile: {
            filename: processedFile.filename,
            path: `/uploads/processed/${processedFile.filename}`,
            size: processedFile.size
          },
          noiseReductionEnabled,
          stats: {
            algorithm: '@shiguredo/rnnoise-wasm (Browser-side AI)',
            engine: engine,
            originalSize: originalFile.size,
            processedSize: processedFile.size,
            processingLocation: 'browser (WebAssembly)',
            timestamp: new Date().toISOString()
          }
        }
      });

    } catch (error) {
      console.error('❌ [AI] Error:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to save audio',
        details: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  }
);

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
    service: 'Blue Pigeon - AI Noise Cancelling',
    timestamp: new Date().toISOString(),
    algorithm: '@shiguredo/rnnoise-wasm',
    engine: '@shiguredo/rnnoise-wasm',
    processingLocation: 'browser (WebAssembly)',
    version: '2.0',
    note: 'Processing done in browser with Shiguredo RNNoise WASM'
  });
});

// Serve denoise page
app.get('/denoise', (req: Request, res: Response) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'denoise-index.html'));
});

// Initialize server
async function startServer() {
  try {
    // Create necessary directories
    await fs.mkdir('./uploads/raw', { recursive: true });
    await fs.mkdir('./uploads/processed', { recursive: true });
    
    app.listen(PORT, () => {
      console.log('🚀 Blue Pigeon AI Noise Cancelling');
      console.log(`📡 Server running on http://localhost:${PORT}`);
      console.log(`🤖 Algorithm: @shiguredo/rnnoise-wasm`);
      console.log(`📦 Engine: @shiguredo/rnnoise-wasm (BROWSER-SIDE)`);
      console.log(`📍 Processing: Client-side WebAssembly`);
      console.log('');
      console.log('📍 Pages:');
      console.log(`  - http://localhost:${PORT}         (denoise-index.html)`);
      console.log(`  - http://localhost:${PORT}/denoise (denoise-index.html)`);
      console.log('');
      console.log('📍 API: /api/audio/upload-ai');
      console.log('');
      console.log('ℹ️  Note: Audio processing happens in the browser');
      console.log('ℹ️  Server only stores the processed files');
      console.log('');
    });
  } catch (error) {
    console.error('❌ Failed to start server:', error);
    process.exit(1);
  }
}

startServer();

export default app;