import { GalleryImage, VIDEO_CATEGORIES } from '../supabase';

export const INSTAGRAM_HANDLE = '@anchordiksha_chaudhary';
export const INSTAGRAM_PROFILE_URL =
  'https://www.instagram.com/anchordiksha_chaudhary?igsh=MTBvYmRhbGltMThuZw==';

export const ORIGINAL_PHOTO_BLACK_SAREE =
  '/assets/aistudio/SaveClip.App_566496378_18432364318096612_2417298489100050349_n__2__8b1d81ec.jpg';
export const ORIGINAL_PHOTO_IVORY_KUNDAN =
  '/assets/aistudio/SaveClip.App_619231133_880155954733363_3631191840462281792_n_b09b1bf4.jpg';
export const ORIGINAL_PHOTO_FUCHSIA_LEHENGA =
  '/assets/aistudio/SaveClip.App_615912455_1205194457800961_6139629236464881795_n__1__b9df9fd8.jpg';

export const PRESET_THUMBNAILS: { label: string; url: string; category: string; aspectRatio: '16:9' | '9:16' }[] = [
  {
    label: 'Black Sequin Saree — Stage Lights (9:16)',
    url: ORIGINAL_PHOTO_BLACK_SAREE,
    category: 'Live Shows',
    aspectRatio: '9:16'
  },
  {
    label: 'Ivory Couture & Kundan Choker (9:16)',
    url: ORIGINAL_PHOTO_IVORY_KUNDAN,
    category: 'Behind The Mic',
    aspectRatio: '9:16'
  },
  {
    label: 'Festive Fuchsia Lehenga Portrait (9:16)',
    url: ORIGINAL_PHOTO_FUCHSIA_LEHENGA,
    category: 'Wedding Events',
    aspectRatio: '9:16'
  }
];

export const DEFAULT_GALLERY_ITEMS: GalleryImage[] = [
  {
    id: 'vid-wedding-1',
    url: 'https://assets.mixkit.co/videos/preview/mixkit-hands-of-a-person-playing-a-grand-piano-34444-large.mp4',
    thumbnail_url: ORIGINAL_PHOTO_FUCHSIA_LEHENGA,
    title: 'The Grand Royal Ballroom Reception',
    description:
      'Commanding a milestone destination wedding reception in New Delhi with effortless grace, family storytelling, and bespoke ceremonial cues.',
    category: VIDEO_CATEGORIES[0],
    media_type: 'video',
    aspect_ratio: '9:16',
    is_featured: true,
    is_published: true,
    display_order: 0
  },
  {
    id: 'vid-corporate-1',
    url: 'https://assets.mixkit.co/videos/preview/mixkit-city-at-night-with-light-trails-342-large.mp4',
    thumbnail_url: ORIGINAL_PHOTO_BLACK_SAREE,
    title: 'Global Leadership & Executive Awards',
    description:
      'Precision keynote introductions, C-suite panel moderation, and distinguished stage poise for international corporate forums.',
    category: VIDEO_CATEGORIES[1],
    media_type: 'video',
    aspect_ratio: '9:16',
    is_featured: true,
    is_published: true,
    display_order: 1
  },
  {
    id: 'vid-live-1',
    url: 'https://assets.mixkit.co/videos/preview/mixkit-stage-lights-flashing-at-a-concert-4017-large.mp4',
    thumbnail_url: ORIGINAL_PHOTO_BLACK_SAREE,
    title: 'Arena Live Concert & Fashion Spectacle',
    description:
      'Sustaining stadium-scale energy and live crowd momentum across headline artist transitions in Delhi NCR.',
    category: VIDEO_CATEGORIES[2],
    media_type: 'video',
    aspect_ratio: '9:16',
    is_featured: false,
    is_published: true,
    display_order: 2
  },
  {
    id: 'vid-celebrity-1',
    url: 'https://assets.mixkit.co/videos/preview/mixkit-stage-lights-flashing-at-a-concert-4017-large.mp4',
    thumbnail_url: ORIGINAL_PHOTO_IVORY_KUNDAN,
    title: 'Red Carpet Celebrity Spotlight',
    description:
      'Spontaneous red-carpet dialogues and televised fireside chats with celebrated film and fashion icons.',
    category: VIDEO_CATEGORIES[3],
    media_type: 'video',
    aspect_ratio: '9:16',
    is_featured: false,
    is_published: true,
    display_order: 3
  },
  {
    id: 'vid-audience-1',
    url: 'https://assets.mixkit.co/videos/preview/mixkit-hands-of-a-person-playing-a-grand-piano-34444-large.mp4',
    thumbnail_url: ORIGINAL_PHOTO_FUCHSIA_LEHENGA,
    title: 'Udaipur Palace Sangeet Crowd Moments',
    description:
      'Interactive crowd rhythm and celebratory courtyard warmth framed in mobile 9:16 vertical format.',
    category: VIDEO_CATEGORIES[4],
    media_type: 'video',
    aspect_ratio: '9:16',
    is_featured: false,
    is_published: true,
    display_order: 4
  },
  {
    id: 'vid-behind-1',
    url: 'https://assets.mixkit.co/videos/preview/mixkit-city-at-night-with-light-trails-342-large.mp4',
    thumbnail_url: ORIGINAL_PHOTO_IVORY_KUNDAN,
    title: 'Backstage Cueing & Showcraft',
    description:
      'Behind the curtains before showtime — scripting transitions, lighting cues, and calm vocal preparation.',
    category: VIDEO_CATEGORIES[5],
    media_type: 'video',
    aspect_ratio: '9:16',
    is_featured: false,
    is_published: true,
    display_order: 5
  }
];
