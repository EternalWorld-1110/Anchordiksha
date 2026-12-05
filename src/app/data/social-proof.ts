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
    audio_url: '',
    title: 'Hear Diksha’s Voice',
    subtitle: '15-second personal welcome note',
    enabled: true
  }
};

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
      voiceIntro: parsed.voiceIntro
        ? { ...DEFAULT_SOCIAL_PROOF.voiceIntro, ...parsed.voiceIntro }
        : { ...DEFAULT_SOCIAL_PROOF.voiceIntro }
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

export async function loadSocialProofBundle(): Promise<SocialProofBundle> {
  const local = readLocalSocialProof();
  if (!supabase) return local;

  try {
    const { data, error } = await supabase
      .from('site_settings')
      .select('value')
      .eq('key', 'social_proof')
      .maybeSingle();

    if (!error && data && (data as { value?: Partial<SocialProofBundle> }).value) {
      const remote = (data as { value: Partial<SocialProofBundle> }).value;
      const merged: SocialProofBundle = {
        testimonials: Array.isArray(remote.testimonials) ? remote.testimonials : local.testimonials,
        partners: Array.isArray(remote.partners) ? remote.partners : local.partners,
        awards: Array.isArray(remote.awards) ? remote.awards : local.awards,
        voiceIntro: remote.voiceIntro
          ? { ...DEFAULT_SOCIAL_PROOF.voiceIntro, ...remote.voiceIntro }
          : local.voiceIntro
      };
      writeLocalSocialProof(merged);
      return merged;
    }
  } catch {
    // Optional remote table not provisioned yet; use local store cleanly
  }

  return local;
}

export async function saveSocialProofBundle(bundle: SocialProofBundle): Promise<'remote' | 'local'> {
  writeLocalSocialProof(bundle);
  if (!supabase) return 'local';

  try {
    const { error } = await supabase
      .from('site_settings')
      .upsert({ key: 'social_proof', value: bundle } as never, { onConflict: 'key' });

    if (!error) return 'remote';
  } catch {
    // Fallback to localStorage seamlessly
  }

  return 'local';
}
