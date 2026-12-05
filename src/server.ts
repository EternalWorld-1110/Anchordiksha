import {
  AngularNodeAppEngine,
  createNodeRequestHandler,
  isMainModule,
  writeResponseToNodeResponse,
} from '@angular/ssr/node';
import express from 'express';
import { existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const browserDistFolder = join(import.meta.dirname, '../browser');
const dataDir = resolve(process.cwd(), 'data');
const socialProofFile = join(dataDir, 'social-proof.json');

const ALLOWED_AUDIO_EXTENSIONS = new Set(['mp3', 'm4a', 'wav', 'ogg', 'webm', 'aac']);
const AUDIO_MIME_BY_EXT: Record<string, string> = {
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  webm: 'audio/webm',
  aac: 'audio/aac',
};
const VOICE_FILENAME_PATTERN = /^voice-intro-\d+\.(mp3|m4a|wav|ogg|webm|aac)$/;

function ensureDataDir(): void {
  if (!existsSync(dataDir)) {
    mkdirSync(dataDir, { recursive: true });
  }
}

function resolveAudioExt(filenameHeader?: string, contentType?: string): string | null {
  if (filenameHeader) {
    const ext = filenameHeader.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') ?? '';
    if (ALLOWED_AUDIO_EXTENSIONS.has(ext)) return ext;
  }
  const mime = (contentType || '').split(';')[0].trim().toLowerCase();
  if (mime === 'audio/mpeg' || mime === 'audio/mp3') return 'mp3';
  if (mime === 'audio/mp4' || mime === 'audio/x-m4a' || mime === 'audio/m4a') return 'm4a';
  if (mime === 'audio/wav' || mime === 'audio/wave' || mime === 'audio/x-wav') return 'wav';
  if (mime === 'audio/ogg') return 'ogg';
  if (mime === 'audio/webm') return 'webm';
  if (mime === 'audio/aac') return 'aac';
  return null;
}

function isAdminRequest(req: express.Request): boolean {
  return req.headers['x-admin-session'] === 'true';
}

const app = express();
const angularApp = new AngularNodeAppEngine({
  allowedHosts: ['localhost', '127.0.0.1'],
});

/**
 * Server-side persistence for Social Proof & Voice Intro audio
 */
app.get('/api/social-proof', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (!existsSync(socialProofFile)) {
      res.status(404).json({ error: 'Not initialized yet' });
      return;
    }
    const raw = readFileSync(socialProofFile, 'utf-8');
    res.status(200).json(JSON.parse(raw));
  } catch (err) {
    console.error('Failed to read social proof config:', err);
    res.status(500).json({ error: 'Failed to load configuration' });
  }
});

app.put('/api/social-proof', express.json({ limit: '1mb' }), (req, res) => {
  if (!isAdminRequest(req)) {
    res.status(401).json({ error: 'Admin authorization required' });
    return;
  }
  const body = req.body as Record<string, unknown> | null;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    res.status(400).json({ error: 'Invalid payload' });
    return;
  }
  try {
    ensureDataDir();
    writeFileSync(socialProofFile, JSON.stringify(body, null, 2), 'utf-8');
    res.status(200).json({ ok: true });
  } catch (err) {
    console.error('Failed to save social proof config:', err);
    res.status(500).json({ error: 'Failed to save configuration' });
  }
});

app.post(
  '/api/voice-upload',
  express.raw({ type: () => true, limit: '15mb' }),
  (req, res) => {
    if (!isAdminRequest(req)) {
      res.status(401).json({ error: 'Admin authorization required' });
      return;
    }

    const buf = req.body;
    if (!Buffer.isBuffer(buf) || buf.length === 0) {
      res.status(400).json({ error: 'Empty audio upload' });
      return;
    }

    const filenameHeader = typeof req.headers['x-file-name'] === 'string' ? req.headers['x-file-name'] : '';
    const ext = resolveAudioExt(filenameHeader, req.headers['content-type']);
    if (!ext) {
      res.status(400).json({ error: 'Unsupported audio format. Please upload MP3, M4A, WAV, OGG, WEBM, or AAC.' });
      return;
    }

    try {
      ensureDataDir();
      // Remove older voice-intro files so storage stays clean
      for (const existing of readdirSync(dataDir)) {
        if (VOICE_FILENAME_PATTERN.test(existing)) {
          try {
            unlinkSync(join(dataDir, existing));
          } catch {
            // Ignore cleanup failure
          }
        }
      }

      const safeFilename = `voice-intro-${Date.now()}.${ext}`;
      writeFileSync(join(dataDir, safeFilename), buf);
      res.status(200).json({ url: `/api/voice-file/${safeFilename}`, filename: safeFilename });
    } catch (err) {
      console.error('Failed to store voice upload:', err);
      res.status(500).json({ error: 'Server failed to save audio file' });
    }
  },
);

app.get('/api/voice-file/:filename', (req, res) => {
  const filename = req.params['filename'] ?? '';
  if (!VOICE_FILENAME_PATTERN.test(filename)) {
    res.status(400).json({ error: 'Invalid filename' });
    return;
  }
  const fullPath = join(dataDir, filename);
  if (!existsSync(fullPath)) {
    res.status(404).json({ error: 'Audio file not found' });
    return;
  }
  const ext = filename.split('.').pop()?.toLowerCase() ?? 'mp3';
  res.setHeader('Content-Type', AUDIO_MIME_BY_EXT[ext] || 'audio/mpeg');
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.sendFile(fullPath);
});

app.delete('/api/voice-file', (req, res) => {
  if (!isAdminRequest(req)) {
    res.status(401).json({ error: 'Admin authorization required' });
    return;
  }
  try {
    if (existsSync(dataDir)) {
      for (const existing of readdirSync(dataDir)) {
        if (VOICE_FILENAME_PATTERN.test(existing)) {
          unlinkSync(join(dataDir, existing));
        }
      }
    }
    res.status(200).json({ ok: true });
  } catch (err) {
    console.error('Failed to delete voice file:', err);
    res.status(500).json({ error: 'Failed to delete audio file' });
  }
});

/**
 * Serve static files from /browser
 */
app.use(
  express.static(browserDistFolder, {
    maxAge: '1y',
    index: false,
    redirect: false,
  }),
);

/**
 * Handle all other requests by rendering the Angular application.
 */
app.use((req, res, next) => {
  angularApp
    .handle(req)
    .then((response) =>
      response ? writeResponseToNodeResponse(response, res) : next(),
    )
    .catch(next);
});

/**
 * Start the server if this module is the main entry point, or it is ran via PM2.
 * The server listens on the port defined by the `PORT` environment variable, or defaults to 4000.
 */
if (isMainModule(import.meta.url) || process.env['pm_id']) {
  const port = process.env['PORT'] || 4000;
  app.listen(port, (error) => {
    if (error) {
      throw error;
    }

    console.log(`Node Express server listening on http://localhost:${port}`);
  });
}

/**
 * Request handler used by the Angular CLI (for dev-server and during build) or Firebase Cloud Functions.
 */
export const reqHandler = createNodeRequestHandler(app);
