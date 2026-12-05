import { supabase } from '../supabase';

export interface TestimonialItem {
  id: string;
  client_name: string;
  role: string;
  venue: string;
  quote: string;
  rating: number;
  is_published: boolean;
}

export interface PartnerHighlight {
  id: string;
  name: string;
  kind: 'Venue' | 'Brand' | 'Celebrity';
}

export interface AwardItem {
  id: string;
  title: string;
  issuer: string;
  year: string;
}

export interface VoiceIntroConfig {
  audio_url: string;
  title: string;
  subtitle: string;
  enabled: boolean;
}

export interface SocialProofBundle {
  testimonials: TestimonialItem[];
  partners: PartnerHighlight[];
  awards: AwardItem[];
  voiceIntro: VoiceIntroConfig;
}

export const SOCIAL_PROOF_STORAGE_KEY = 'diksha_social_proof_v1';

export const DEFAULT_SOCIAL_PROOF: SocialProofBundle = {
  testimonials: [
    {
      id: 't-1',
      client_name: 'Aarav & Meera Kapoor',
      role: 'Bride & Groom · Royal Sangeet & Reception',
      venue: 'Taj Palace, New Delhi',
      quote:
        'Diksha kept 600 guests completely spellbound from our family entries to the last dance. Warm, witty, and effortlessly regal.',
      rating: 5,
      is_published: true
    },
    {
      id: 't-2',
      client_name: 'Rohan Malhotra',
      role: 'Director · Luxury Wedding Planners',
      venue: 'The Oberoi Udaivilas, Udaipur',
      quote:
        'Every transition was timed to perfection without ever feeling scripted. Easily our first call for destination weddings across India.',
      rating: 5,
      is_published: true
    },
    {
      id: 't-3',
      client_name: 'Nandini Verma',
      role: 'VP Brand Experience · Annual Leadership Summit',
      venue: 'ITC Maurya, New Delhi',
      quote:
        'Poised with C-suite keynote speakers and electric during our gala awards night. She elevated the entire evening for our brand.',
      rating: 5,
      is_published: true
    }
  ],
  partners: [
    { id: 'p-1', name: 'Taj Palace New Delhi', kind: 'Venue' },
    { id: 'p-2', name: 'The Oberoi Udaivilas', kind: 'Venue' },
    { id: 'p-3', name: 'The Leela Palace', kind: 'Venue' },
    { id: 'p-4', name: 'ITC Maurya', kind: 'Venue' },
    { id: 'p-5', name: 'JW Marriott Aerocity', kind: 'Venue' },
    { id: 'p-6', name: 'Rambagh Palace Jaipur', kind: 'Venue' },
    { id: 'p-7', name: 'Luxury Fashion Week', kind: 'Brand' },
    { id: 'p-8', name: 'Global Leadership Forum', kind: 'Brand' }
  ],
  awards: [
    {
      id: 'a-1',
      title: 'Best Luxury Wedding Emcee — North India',
      issuer: 'Indian Wedding Excellence Awards',
      year: '2025'
    },
    {
      id: 'a-2',
      title: 'Distinguished Corporate Show Host',
      issuer: 'National Event & MICE Conclave',
      year: '2024'
    },
    {
      id: 'a-3',
      title: 'Featured Voice of Modern Indian Celebrations',
      issuer: 'Bridal & Lifestyle Editorial Spotlight',
      year: '2025'
    }
  ],
  voiceIntro: {
    audio_url: '/assets/aistudio/ReelAudio-86216_a979a5c4.mp3',
    title: 'Hear Diksha’s Voice',
    subtitle: 'Live stage voice reel',
    enabled: true
  }
};

export const DEFAULT_VOICE_AUDIO_URL = '/assets/aistudio/ReelAudio-86216_a979a5c4.mp3';

function normalizeVoiceIntro(incoming?: Partial<VoiceIntroConfig>, fallback?: VoiceIntroConfig): VoiceIntroConfig {
  const base = fallback ?? DEFAULT_SOCIAL_PROOF.voiceIntro;
  const merged = { ...DEFAULT_SOCIAL_PROOF.voiceIntro, ...base, ...(incoming ?? {}) };
  return {
    ...merged,
    audio_url: merged.audio_url?.trim() || DEFAULT_VOICE_AUDIO_URL
  };
}

function cloneDefaults(): SocialProofBundle {
  return {
    testimonials: DEFAULT_SOCIAL_PROOF.testimonials.map(t => ({ ...t })),
    partners: DEFAULT_SOCIAL_PROOF.partners.map(p => ({ ...p })),
    awards: DEFAULT_SOCIAL_PROOF.awards.map(a => ({ ...a })),
    voiceIntro: { ...DEFAULT_SOCIAL_PROOF.voiceIntro }
  };
}

export function readLocalSocialProof(): SocialProofBundle {
  if (typeof window === 'undefined') return cloneDefaults();
  try {
    const raw = localStorage.getItem(SOCIAL_PROOF_STORAGE_KEY);
    if (!raw) return cloneDefaults();
    const parsed = JSON.parse(raw) as Partial<SocialProofBundle>;
    return {
      testimonials: Array.isArray(parsed.testimonials) ? parsed.testimonials : cloneDefaults().testimonials,
      partners: Array.isArray(parsed.partners) ? parsed.partners : cloneDefaults().partners,
      awards: Array.isArray(parsed.awards) ? parsed.awards : cloneDefaults().awards,
      voiceIntro: normalizeVoiceIntro(parsed.voiceIntro)
    };
  } catch {
    return cloneDefaults();
  }
}

export function writeLocalSocialProof(bundle: SocialProofBundle): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(SOCIAL_PROOF_STORAGE_KEY, JSON.stringify(bundle));
  } catch {
    // Ignore storage quota errors
  }
}

function mergeBundle(partial: Partial<SocialProofBundle>, fallback: SocialProofBundle): SocialProofBundle {
  return {
    testimonials: Array.isArray(partial.testimonials) ? partial.testimonials : fallback.testimonials,
    partners: Array.isArray(partial.partners) ? partial.partners : fallback.partners,
    awards: Array.isArray(partial.awards) ? partial.awards : fallback.awards,
    voiceIntro: normalizeVoiceIntro(partial.voiceIntro, fallback.voiceIntro)
  };
}

const SUPABASE_CONFIG_PATH = 'config/social-proof.json';

export async function loadSocialProofBundle(): Promise<SocialProofBundle> {
  const local = readLocalSocialProof();

  // 1. Express server persistent storage (authoritative on Node / AI Studio server)
  if (typeof window !== 'undefined') {
    try {
      const resp = await fetch('/api/social-proof', { cache: 'no-store' });
      if (resp.ok) {
        const serverData = (await resp.json()) as Partial<SocialProofBundle>;
        const merged = mergeBundle(serverData, local);
        writeLocalSocialProof(merged);
        return merged;
      }
    } catch {
      // Server API unavailable (e.g., static deploy); fall through to Supabase
    }
  }

  // 2. Supabase (site_settings table OR gallery/config/social-proof.json)
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('site_settings')
        .select('value')
        .eq('key', 'social_proof')
        .maybeSingle();

      if (!error && data && (data as { value?: Partial<SocialProofBundle> }).value) {
        const merged = mergeBundle((data as { value: Partial<SocialProofBundle> }).value, local);
        writeLocalSocialProof(merged);
        return merged;
      }
    } catch {
      // Optional table not provisioned yet
    }

    try {
      const { data: pub } = supabase.storage.from('gallery').getPublicUrl(SUPABASE_CONFIG_PATH);
      if (pub?.publicUrl) {
        const resp = await fetch(`${pub.publicUrl}?t=${Date.now()}`, { cache: 'no-store' });
        if (resp.ok) {
          const remoteJson = (await resp.json()) as Partial<SocialProofBundle>;
          const merged = mergeBundle(remoteJson, local);
          writeLocalSocialProof(merged);
          return merged;
        }
      }
    } catch {
      // Config file not uploaded yet
    }
  }

  return local;
}

export type SaveDestination = 'server' | 'supabase' | 'local';

export async function saveSocialProofBundle(bundle: SocialProofBundle): Promise<SaveDestination> {
  writeLocalSocialProof(bundle);

  let savedToSupabase = false;
  let savedToServer = false;

  // 1. Save to Express server disk
  if (typeof window !== 'undefined') {
    try {
      const resp = await fetch('/api/social-proof', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-session': localStorage.getItem('admin_session') || ''
        },
        body: JSON.stringify(bundle)
      });
      if (resp.ok) {
        savedToServer = true;
      }
    } catch {
      // Static deploy without Express API
    }
  }

  // 2. Also sync to Supabase (table + Storage JSON) when configured
  if (supabase) {
    try {
      const { error } = await supabase
        .from('site_settings')
        .upsert({ key: 'social_proof', value: bundle } as never, { onConflict: 'key' });
      if (!error) savedToSupabase = true;
    } catch {
      // Ignore missing table
    }

    try {
      const jsonBlob = new Blob([JSON.stringify(bundle)], { type: 'application/json' });
      const { error } = await supabase.storage
        .from('gallery')
        .upload(SUPABASE_CONFIG_PATH, jsonBlob, {
          upsert: true,
          contentType: 'application/json',
          cacheControl: '0'
        });
      if (!error) savedToSupabase = true;
    } catch {
      // Ignore storage policy issues
    }
  }

  if (savedToSupabase) return 'supabase';
  if (savedToServer) return 'server';
  return 'local';
}

export async function uploadVoiceFileToServer(file: File): Promise<{ url: string; storage: 'supabase' | 'server' }> {
  const safeExt = (file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'mp3');

  // 1. Prefer Supabase Storage if configured and permitted
  if (supabase) {
    try {
      const filePath = `voice/voice-intro-${Date.now()}.${safeExt}`;
      const { error } = await supabase.storage
        .from('gallery')
        .upload(filePath, file, {
          upsert: true,
          contentType: file.type || 'audio/mpeg'
        });
      if (!error) {
        const { data } = supabase.storage.from('gallery').getPublicUrl(filePath);
        if (data?.publicUrl) {
          return { url: data.publicUrl, storage: 'supabase' };
        }
      }
    } catch {
      // Fall through to Express server upload
    }
  }

  // 2. Upload directly to Express server filesystem (/api/voice-upload)
  const resp = await fetch('/api/voice-upload', {
    method: 'POST',
    headers: {
      'Content-Type': file.type || 'audio/mpeg',
      'x-file-name': encodeURIComponent(file.name),
      'x-admin-session': typeof window !== 'undefined' ? (localStorage.getItem('admin_session') || '') : ''
    },
    body: file
  });

  if (!resp.ok) {
    const errBody = await resp.json().catch(() => ({ error: 'Server upload failed' })) as { error?: string };
    throw new Error(errBody.error || `Upload failed (${resp.status})`);
  }

  const result = (await resp.json()) as { url: string };
  if (!result.url) {
    throw new Error('Server did not return an audio URL');
  }

  return { url: result.url, storage: 'server' };
}

export async function deleteServerVoiceFile(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    await fetch('/api/voice-file', {
      method: 'DELETE',
      headers: {
        'x-admin-session': localStorage.getItem('admin_session') || ''
      }
    });
  } catch {
    // Ignore if running on static host
  }
}
