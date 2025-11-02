// src/modules/audio/noise-canceller.ts
import fs from 'fs/promises';
import path from 'path';
import ffmpeg, { FfprobeData } from 'fluent-ffmpeg';

interface ProcessingResult {
  success: boolean;
  outputPath: string;
  fileSize: number;
}

interface AudioMetrics {
  duration?: number;
  bitRate?: number;
  sampleRate?: number;
  channels?: number;
  codec?: string;
}

export class NoiseCanceller {
  private ready: boolean = false;
  private outputDir: string = './uploads/processed';

  async initialize(): Promise<void> {
    try {
      await fs.mkdir(this.outputDir, { recursive: true });
      this.ready = true;
      console.log('✅ Noise Canceller initialized');
    } catch (error) {
      console.error('Failed to initialize Noise Canceller:', error);
      throw error;
    }
  }

  isReady(): boolean {
    return this.ready;
  }

  /**
   * Process audio file with noise reduction
   * @param inputPath - Path to input audio file
   * @returns Processing result with output path
   */
  async processAudio(inputPath: string): Promise<ProcessingResult> {
    if (!this.ready) {
      throw new Error('Noise Canceller not initialized');
    }

    try {
      // Convert to WAV format first (required for processing)
      const wavPath = await this.convertToWav(inputPath);
      
      // Apply noise reduction using FFmpeg
      const outputPath = await this.applyNoiseReduction(wavPath);
      
      // Get file stats
      const stats = await fs.stat(outputPath);
      
      // Cleanup temporary WAV if different from input
      if (wavPath !== inputPath && path.extname(inputPath) !== '.wav') {
        await fs.unlink(wavPath).catch(() => {});
      }

      return {
        success: true,
        outputPath,
        fileSize: stats.size
      };
    } catch (error) {
      console.error('Error in processAudio:', error);
      throw error;
    }
  }

  /**
   * Convert audio to WAV format (16kHz, mono, 16-bit PCM)
   */
  private convertToWav(inputPath: string): Promise<string> {
    const outputPath = path.join(
      this.outputDir,
      `temp-${Date.now()}.wav`
    );

    return new Promise((resolve, reject) => {
      ffmpeg(inputPath)
        .audioFrequency(16000)
        .audioChannels(1)
        .audioCodec('pcm_s16le')
        .output(outputPath)
        .on('end', () => resolve(outputPath))
        .on('error', (err: Error) => reject(err))
        .run();
    });
  }

  /**
   * Apply noise reduction using FFmpeg's audio filters
   */
  private applyNoiseReduction(inputPath: string): Promise<string> {
    const filename = path.basename(inputPath, path.extname(inputPath));
    const outputPath = path.join(
      this.outputDir,
      `${filename}-denoised.wav`
    );

    return new Promise((resolve, reject) => {
      ffmpeg(inputPath)
        .audioFilters([
          {
            filter: 'highpass',
            options: 'f=200'
          },
          {
            filter: 'lowpass',
            options: 'f=3000'
          },
          {
            filter: 'afftdn',
            options: {
              nr: 20,        // Noise reduction amount
              nf: -25,       // Noise floor (dB)
              tn: 1,         // Track noise
              om: 'o'        // Output mode
            }
          }
        ])
        .audioFrequency(16000)
        .audioChannels(1)
        .audioCodec('pcm_s16le')
        .output(outputPath)
        .on('end', () => {
          console.log('✅ Noise reduction applied successfully');
          resolve(outputPath);
        })
        .on('error', (err: Error) => {
          console.error('❌ FFmpeg error:', err);
          reject(err);
        })
        .run();
    });
  }

  /**
   * Get audio metrics for comparison
   */
  async getAudioMetrics(filePath: string): Promise<AudioMetrics> {
    return new Promise((resolve, reject) => {
      ffmpeg.ffprobe(filePath, (err: Error | null, metadata: FfprobeData) => {
        if (err) return reject(err);
        
        const audioStream = metadata.streams.find((s: any) => s.codec_type === 'audio');
        resolve({
          duration: metadata.format.duration,
          bitRate: metadata.format.bit_rate,
          sampleRate: audioStream?.sample_rate,
          channels: audioStream?.channels,
          codec: audioStream?.codec_name
        });
      });
    });
  }
}