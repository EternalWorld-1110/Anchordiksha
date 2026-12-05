import { createClient } from '@supabase/supabase-js';

// Access constants defined during build
const supabaseUrl = typeof VITE_SUPABASE_URL !== 'undefined' ? VITE_SUPABASE_URL : null;
const supabaseAnonKey = typeof VITE_SUPABASE_ANON_KEY !== 'undefined' ? VITE_SUPABASE_ANON_KEY : null;

// Only initialize if keys are present and not placeholders
const isValid = (val: string | null) => val && val !== 'YOUR_SUPABASE_URL' && val !== 'YOUR_SUPABASE_ANON_KEY';

export const supabase = (isValid(supabaseUrl) && isValid(supabaseAnonKey))
  ? createClient(supabaseUrl!, supabaseAnonKey!, {
      auth: {
        persistSession: false, // Avoid localStorage access during SSR
        autoRefreshToken: false,
        detectSessionInUrl: false
      }
    })
  : null as unknown as ReturnType<typeof createClient>;

export const VIDEO_CATEGORIES = [
  'Wedding Events',
  'Corporate Events',
  'Live Shows',
  'Celebrity Interactions',
  'Audience Engagement',
  'Behind The Mic'
] as const;

export type VideoCategory = typeof VIDEO_CATEGORIES[number];

export interface Booking {
  id?: string;
  name: string;
  phone: string;
  event_type: string;
  event_date: string;
  status: 'booked' | 'completed';
  message?: string;
  created_at?: string;
}

export interface GalleryImage {
  id?: string;
  url: string;
  title: string;
  description?: string;
  category?: VideoCategory | string;
  thumbnail_url?: string;
  media_type?: 'image' | 'video';
  aspect_ratio?: '16:9' | '9:16';
  is_featured?: boolean;
  is_published?: boolean;
  display_order?: number;
  created_at?: string;
}

export interface AdminAccount {
  id?: string;
  email: string;
  password?: string;
  name: string;
  created_at?: string;
}

export const GALLERY_META_STORAGE_KEY = 'diksha_gallery_meta_v4';
export const GALLERY_LOCAL_ITEMS_KEY = 'diksha_gallery_local_items_v4';

export function isInstagramUrl(url?: string | null): boolean {
  if (!url) return false;
  return /instagram\.com\//i.test(url);
}

export function isVideoUrl(url?: string | null): boolean {
  if (!url || isInstagramUrl(url)) return false;
  if (url.startsWith('blob:') || url.startsWith('data:video/')) return true;
  const clean = url.split('?')[0].toLowerCase();
  return /\.(mp4|webm|mov|m4v|ogg)$/.test(clean) || url.includes('#video');
}

export type GalleryItemMeta = Partial<
  Pick<
    GalleryImage,
    'description' | 'category' | 'thumbnail_url' | 'aspect_ratio' | 'is_featured' | 'is_published' | 'media_type'
  >
>;

export function readGalleryMetaMap(): Record<string, GalleryItemMeta> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(GALLERY_META_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, GalleryItemMeta>) : {};
  } catch {
    return {};
  }
}

export function writeGalleryMetaEntry(key: string, meta: GalleryItemMeta): void {
  if (typeof window === 'undefined' || !key) return;
  try {
    const map = readGalleryMetaMap();
    map[key] = { ...(map[key] ?? {}), ...meta };
    localStorage.setItem(GALLERY_META_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota issues
  }
}

export function enrichGalleryItem(item: GalleryImage, fallbackIndex = 0): GalleryImage {
  const map = readGalleryMetaMap();
  const stored = (item.id && map[item.id]) || map[item.url] || {};
  const fallbackThumbs = [
    '/assets/aistudio/SaveClip.App_566496378_18432364318096612_2417298489100050349_n__2__8b1d81ec.jpg',
    '/assets/aistudio/SaveClip.App_619231133_880155954733363_3631191840462281792_n_b09b1bf4.jpg',
    '/assets/aistudio/SaveClip.App_615912455_1205194457800961_6139629236464881795_n__1__b9df9fd8.jpg'
  ];

  const resolvedMediaType: 'image' | 'video' =
    item.media_type ?? stored.media_type ?? (isVideoUrl(item.url) ? 'video' : 'image');

  return {
    ...item,
    description: item.description ?? stored.description ?? '',
    category: item.category ?? stored.category ?? VIDEO_CATEGORIES[fallbackIndex % VIDEO_CATEGORIES.length],
    thumbnail_url:
      item.thumbnail_url ??
      stored.thumbnail_url ??
      (resolvedMediaType === 'video' ? fallbackThumbs[fallbackIndex % fallbackThumbs.length] : item.url),
    media_type: resolvedMediaType,
    aspect_ratio: item.aspect_ratio ?? stored.aspect_ratio ?? '9:16',
    is_featured: item.is_featured ?? stored.is_featured ?? false,
    is_published: item.is_published ?? stored.is_published ?? true
  };
}
