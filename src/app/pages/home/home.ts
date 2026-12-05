import { Component, signal, computed, OnInit, OnDestroy, PLATFORM_ID, inject, HostListener, AfterViewInit, ElementRef, ViewChild } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { ThreeHero } from '../../components/three-hero/three-hero';
import { MatIconModule } from '@angular/material/icon';
import { animate, stagger, inView } from 'motion';
import {
  supabase,
  Booking,
  GalleryImage,
  VIDEO_CATEGORIES,
  GALLERY_LOCAL_ITEMS_KEY,
  isVideoUrl,
  isInstagramUrl,
  enrichGalleryItem
} from '../../supabase';
import { FormsModule, ReactiveFormsModule, FormBuilder, FormGroup, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  DEFAULT_GALLERY_ITEMS,
  INSTAGRAM_HANDLE,
  INSTAGRAM_PROFILE_URL
} from '../../data/showcase-defaults';
import {
  DEFAULT_SOCIAL_PROOF,
  SocialProofBundle,
  TestimonialItem,
  loadSocialProofBundle,
  readLocalSocialProof
} from '../../data/social-proof';

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [CommonModule, ThreeHero, MatIconModule, FormsModule, ReactiveFormsModule, RouterLink],
  templateUrl: './home.html',
  styleUrls: ['./home.css'],
  host: {
    '(mousemove)': 'onMouseMove($event)'
  }
})
export class Home implements OnInit, AfterViewInit, OnDestroy {
  private platformId = inject(PLATFORM_ID);
  private isBrowser = isPlatformBrowser(this.platformId);

  @ViewChild('lightboxVideoEl') lightboxVideoEl?: ElementRef<HTMLVideoElement>;
  @ViewChild('lightboxPlayerBox') lightboxPlayerBox?: ElementRef<HTMLDivElement>;
  @ViewChild('voiceAudioEl') voiceAudioEl?: ElementRef<HTMLAudioElement>;

  // Core portfolio & booking state
  dbStatus = signal<'connecting' | 'connected' | 'error' | 'disconnected'>('connecting');
  selectedDate = signal<Date | null>(null);
  bookings = signal<Booking[]>([]);
  isBookingModalOpen = signal(false);
  isSuccessModalOpen = signal(false);
  isSubmitting = signal(false);
  isHabitModalOpen = signal(false);

  // Featured & Gallery Video State
  readonly videoCategories = ['All', ...VIDEO_CATEGORIES] as const;
  selectedCategory = signal<string>('All');
  galleryImages = signal<GalleryImage[]>(DEFAULT_GALLERY_ITEMS);
  activeFeaturedIndex = signal(0);

  // HTML5 Video Lightbox Modal State
  isLightboxOpen = signal(false);
  activeMedia = signal<GalleryImage | null>(null);
  isLightboxPlaying = signal(false);
  isLightboxMuted = signal(false);
  isLightboxLoading = signal(false);
  isLightboxError = signal(false);
  lightboxCurrentTime = signal(0);
  lightboxDuration = signal(0);

  // Admin-managed Social Proof & Voice Intro State
  socialProof = signal<SocialProofBundle>(DEFAULT_SOCIAL_PROOF);
  activeTestimonialIndex = signal(0);
  isVoicePlaying = signal(false);
  voiceNotice = signal<string | null>(null);

  readonly instagramHandle = INSTAGRAM_HANDLE;
  readonly instagramProfileUrl = INSTAGRAM_PROFILE_URL;

  private inViewCleanups: (() => void)[] = [];

  cursorPos = signal({ x: 0, y: 0 });
  timelineVisible = signal(false);
  blueprintVisible = signal(false);
  servicesVisible = signal(false);

  private fb = inject(FormBuilder);
  bookingForm: FormGroup;

  constructor() {
    this.bookingForm = this.fb.group({
      name: ['', [Validators.required, Validators.minLength(2)]],
      phone: ['', [Validators.required, Validators.pattern(/^[0-9]{10}$/)]],
      event_type: ['Wedding', Validators.required],
      message: ['']
    });
  }

  publishedItems = computed(() =>
    this.galleryImages()
      .filter(item => item.is_published !== false && !isInstagramUrl(item.url))
      .sort((a, b) => (a.display_order ?? 0) - (b.display_order ?? 0))
  );

  featuredVideos = computed(() => {
    const published = this.publishedItems();
    const explicitlyFeatured = published.filter(item => item.is_featured && this.isVideoItem(item));
    if (explicitlyFeatured.length > 0) return explicitlyFeatured;
    const anyVideos = published.filter(item => this.isVideoItem(item));
    return anyVideos.length > 0 ? [anyVideos[0]] : published.slice(0, 1);
  });

  activeFeaturedVideo = computed<GalleryImage | null>(() => {
    const list = this.featuredVideos();
    if (list.length === 0) return null;
    return list[this.activeFeaturedIndex() % list.length] ?? list[0];
  });

  filteredGalleryItems = computed(() => {
    const category = this.selectedCategory();
    const items = this.publishedItems();
    if (category === 'All') return items;
    return items.filter(item => item.category === category);
  });

  publishedTestimonials = computed<TestimonialItem[]>(() =>
    this.socialProof().testimonials.filter(t => t.is_published !== false)
  );

  activeTestimonial = computed<TestimonialItem | null>(() => {
    const list = this.publishedTestimonials();
    if (list.length === 0) return null;
    return list[this.activeTestimonialIndex() % list.length] ?? list[0];
  });

  partnerMarqueeItems = computed(() => {
    const list = this.socialProof().partners;
    return list.length > 0 ? [...list, ...list] : [];
  });

  currentMonth = signal(new Date());

  datesInMonth = computed(() => {
    const date = this.currentMonth();
    const start = new Date(date.getFullYear(), date.getMonth(), 1);
    const end = new Date(date.getFullYear(), date.getMonth() + 1, 0);
    const dates = [];

    const firstDay = start.getDay();
    for (let i = 0; i < firstDay; i++) {
      dates.push(null);
    }

    for (let i = 1; i <= end.getDate(); i++) {
      dates.push(new Date(date.getFullYear(), date.getMonth(), i, 0, 0, 0, 0));
    }
    return dates;
  });

  private formatDate(d: Date): string {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  navItems = [
    { label: 'Origins', href: '#hero' },
    { label: 'Philosophy', href: '#about' },
    { label: 'Offerings', href: '#services' },
    { label: 'Portfolio', href: '#gallery' },
    { label: 'Timeline', href: '#events' },
    { label: 'Enquire', href: '#booking' }
  ];

  @HostListener('window:scroll', [])
  onWindowScroll() {
    if (this.isBrowser) {
      const scrollProgress = document.getElementById('scroll-progress');
      if (scrollProgress) {
        const totalHeight = document.documentElement.scrollHeight - window.innerHeight;
        const progress = totalHeight > 0 ? (window.scrollY / totalHeight) * 100 : 0;
        scrollProgress.style.width = `${progress}%`;
      }
    }
  }

  milestones = [
    {
      metric: '12+',
      label: 'Years of Magic',
      desc: 'A decade of defining luxury standards across the globe with precision and grace.',
      icon: 'favorite',
      color: 'text-rose-500',
      num: '01'
    },
    {
      metric: '1000+',
      label: 'Corporate Milestones',
      desc: 'Precision and professionalism for global brands and international summits.',
      icon: 'work',
      color: 'text-amber-500',
      num: '02'
    },
    {
      metric: '500+',
      label: 'Grand Live Spectacles',
      desc: 'Unstoppable energy for massive crowds and televised spectacles.',
      icon: 'thunderstorm',
      color: 'text-sky-400',
      num: '03'
    }
  ];

  events = [
    { title: 'Grand Delhi Wedding', location: 'New Delhi', date: 'April 2026' },
    { title: 'Tech Innovation Summit', location: 'Gurugram', date: 'May 2026' },
    { title: 'Global Icon Awards 2026', location: 'Delhi NCR', date: 'June 2026' }
  ];

  ngOnInit() {
    this.loadLocalGalleryOverrides();
    this.fetchBookings();
    this.loadSocialProof();

    const now = new Date();
    if (now.getFullYear() < 2026) {
      this.currentMonth.set(new Date(2026, 3, 1));
    }
  }

  private async loadSocialProof() {
    if (!this.isBrowser) return;
    this.socialProof.set(readLocalSocialProof());
    const bundle = await loadSocialProofBundle();
    this.socialProof.set(bundle);
  }

  ngAfterViewInit() {
    if (this.isBrowser) {
      this.initLuxuryAnimations();

      const hasOnboarded = localStorage.getItem('onboarded');
      if (!hasOnboarded) {
        setTimeout(() => this.isHabitModalOpen.set(true), 2000);
      }
    }
  }

  ngOnDestroy() {
    this.inViewCleanups.forEach(stop => stop());
    this.inViewCleanups = [];
  }

  private loadLocalGalleryOverrides() {
    if (!this.isBrowser) return;
    try {
      const raw = localStorage.getItem(GALLERY_LOCAL_ITEMS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as GalleryImage[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          this.galleryImages.set(parsed.map((item, idx) => enrichGalleryItem(item, idx)));
          return;
        }
      }
      this.galleryImages.set(DEFAULT_GALLERY_ITEMS.map((item, idx) => enrichGalleryItem(item, idx)));
    } catch {
      this.galleryImages.set(DEFAULT_GALLERY_ITEMS);
    }
  }

  private initLuxuryAnimations() {
    const heroTargets = document.querySelectorAll('.luxury-reveal');
    if (heroTargets.length > 0) {
      animate(
        heroTargets,
        { opacity: [0, 1], y: [40, 0] },
        { duration: 1.4, ease: [0.22, 1, 0.36, 1], delay: 0.4 }
      );
    }

    if (document.querySelector('#spotlight')) {
      this.inViewCleanups.push(
        inView('#spotlight', (element) => {
          animate(
            element,
            { opacity: [0.3, 1], y: [24, 0] },
            { duration: 0.75, ease: 'easeOut' }
          );
        })
      );
    }

    if (document.querySelector('#milestones')) {
      this.inViewCleanups.push(
        inView('#milestones', (element) => {
          const cards = element.querySelectorAll('.milestone-card');
          if (cards.length > 0) {
            animate(
              cards,
              { opacity: [0, 1], y: [30, 0] },
              { delay: stagger(0.15), duration: 0.8, ease: 'easeOut' }
            );
          }
        })
      );
    }

    if (document.querySelector('#gallery-grid')) {
      this.inViewCleanups.push(
        inView('#gallery-grid', (element) => {
          const cards = element.querySelectorAll('.gallery-card');
          if (cards.length > 0) {
            animate(
              cards,
              { opacity: [0, 1], y: [20, 0] },
              { delay: stagger(0.08), duration: 0.6, ease: 'easeOut' }
            );
          }
        })
      );
    }

    if (document.querySelector('#services')) {
      this.inViewCleanups.push(
        inView('#services', () => {
          this.servicesVisible.set(true);
        })
      );
    }

    if (document.querySelector('#events')) {
      this.inViewCleanups.push(
        inView('#events', () => {
          this.timelineVisible.set(true);
        })
      );
    }
  }

  async fetchBookings() {
    if (!supabase) {
      this.dbStatus.set('disconnected');
      return;
    }

    this.dbStatus.set('connecting');

    const bookingsPromise = supabase
      .from('bookings')
      .select('event_date, status');

    const galleryPromise = supabase
      .from('gallery_images')
      .select('*')
      .order('display_order', { ascending: true });

    const [bookingsRes, galleryRes] = await Promise.all([bookingsPromise, galleryPromise]);

    if (bookingsRes.error || galleryRes.error) {
      console.error('Supabase connection error:', bookingsRes.error || galleryRes.error);
      this.dbStatus.set('connected');
    } else {
      this.dbStatus.set('connected');
      if (bookingsRes.data) this.bookings.set(bookingsRes.data as Booking[]);
      if (galleryRes.data && galleryRes.data.length > 0) {
        const dbItems = (galleryRes.data as GalleryImage[])
          .filter(item => item.url && !item.url.includes('images.unsplash.com') && !isInstagramUrl(item.url))
          .map((item, idx) => enrichGalleryItem(item, idx));
        if (dbItems.length > 0) {
          this.galleryImages.set(dbItems);
        }
      }
    }
  }

  onMouseMove(e: MouseEvent) {
    if (this.isBrowser) {
      this.cursorPos.set({ x: e.clientX, y: e.clientY });
    }
  }

  prevMonth() {
    const d = this.currentMonth();
    const newMonth = new Date(d.getFullYear(), d.getMonth() - 1, 1);
    if (newMonth < new Date(2026, 3, 1)) return;
    this.currentMonth.set(newMonth);
  }

  nextMonth() {
    const d = this.currentMonth();
    const newMonth = new Date(d.getFullYear(), d.getMonth() + 1, 1);
    if (newMonth > new Date(2027, 11, 1)) return;
    this.currentMonth.set(newMonth);
  }

  getDateStatus(date: Date | null) {
    if (!date) return '';

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const checkDate = new Date(date);
    checkDate.setHours(0, 0, 0, 0);

    if (checkDate < today) return 'disabled';

    const dateStr = this.formatDate(date);
    const booking = this.bookings().find(b => b.event_date === dateStr);
    if (booking) return booking.status;
    return 'available';
  }

  onDateClick(date: Date | null) {
    if (!date) return;
    const status = this.getDateStatus(date);
    if (status === 'available') {
      this.selectedDate.set(date);
      this.isBookingModalOpen.set(true);
    }
  }

  async submitBooking() {
    if (!supabase) {
      alert('Database connection not configured. Please check your environment variables.');
      return;
    }

    if (this.bookingForm.invalid) {
      alert('Please fill all required fields correctly. Check the form for red highlights.');
      this.bookingForm.markAllAsTouched();
      return;
    }

    const date = this.selectedDate();
    if (!date) return;
    const dateStr = this.formatDate(date);

    this.isSubmitting.set(true);

    try {
      const formValue = this.bookingForm.value;
      const newBooking: Booking = {
        name: formValue.name,
        phone: formValue.phone,
        event_type: formValue.event_type,
        message: formValue.message || '',
        event_date: dateStr,
        status: 'booked'
      };

      const { error } = await supabase
        .from('bookings')
        .insert([newBooking]);

      if (!error) {
        this.isBookingModalOpen.set(false);
        this.bookingForm.reset({ event_type: this.bookingForm.value.event_type });
        this.isSuccessModalOpen.set(true);
        this.fetchBookings();
        setTimeout(() => this.isSuccessModalOpen.set(false), 4000);
      } else {
        console.error('Supabase booking error:', error);
        alert(`Booking Error: ${error.message}`);
      }
    } catch (err: unknown) {
      console.error('Unexpected submission error:', err);
      alert('An unexpected error occurred. Please try again later.');
    } finally {
      this.isSubmitting.set(false);
    }
  }

  // Video & Gallery Helpers
  isVideoItem(item: GalleryImage | null | undefined): boolean {
    if (!item) return false;
    return item.media_type === 'video' || isVideoUrl(item.url);
  }

  getThumbnailUrl(item: GalleryImage | null | undefined): string {
    const fallback = '/assets/aistudio/SaveClip.App_566496378_18432364318096612_2417298489100050349_n__2__8b1d81ec.jpg';
    if (!item) return fallback;
    return item.thumbnail_url || (this.isVideoItem(item) ? fallback : item.url);
  }

  setCategory(category: string) {
    this.selectedCategory.set(category);
  }

  setFeaturedIndex(index: number) {
    this.activeFeaturedIndex.set(index);
  }

  pauseOtherVideos(except?: HTMLVideoElement) {
    if (!this.isBrowser) return;
    const allVideos = document.querySelectorAll('video');
    allVideos.forEach(vid => {
      if (vid !== except && !vid.paused) {
        vid.pause();
      }
    });
  }

  onInlineVideoPlay(event: Event) {
    const vid = event.target as HTMLVideoElement;
    if (vid) {
      this.pauseOtherVideos(vid);
    }
  }

  openLightbox(item: GalleryImage) {
    this.pauseOtherVideos();
    this.activeMedia.set(item);
    this.lightboxCurrentTime.set(0);
    this.lightboxDuration.set(0);
    this.isLightboxError.set(false);
    this.isLightboxPlaying.set(false);
    this.isLightboxLoading.set(this.isVideoItem(item));
    this.isLightboxOpen.set(true);

    if (this.isBrowser && this.isVideoItem(item)) {
      setTimeout(() => {
        const video = this.lightboxVideoEl?.nativeElement;
        if (video) {
          this.pauseOtherVideos(video);
          video.muted = this.isLightboxMuted();
          video.play()
            .then(() => {
              this.isLightboxPlaying.set(true);
              this.isLightboxLoading.set(false);
            })
            .catch(() => {
              this.isLightboxLoading.set(false);
              this.isLightboxPlaying.set(false);
            });
        }
      }, 60);
    }
  }

  closeLightbox() {
    const video = this.lightboxVideoEl?.nativeElement;
    if (video) {
      video.pause();
      video.removeAttribute('src');
      video.load();
    }
    this.isLightboxPlaying.set(false);
    this.isLightboxLoading.set(false);
    this.isLightboxError.set(false);
    this.isLightboxOpen.set(false);
    this.activeMedia.set(null);
  }

  nextLightboxItem() {
    const items = this.filteredGalleryItems();
    const current = this.activeMedia();
    if (!items.length || !current) return;
    const idx = items.findIndex(i => (i.id && i.id === current.id) || i.url === current.url);
    const nextIdx = idx === -1 ? 0 : (idx + 1) % items.length;
    this.openLightbox(items[nextIdx]);
  }

  prevLightboxItem() {
    const items = this.filteredGalleryItems();
    const current = this.activeMedia();
    if (!items.length || !current) return;
    const idx = items.findIndex(i => (i.id && i.id === current.id) || i.url === current.url);
    const prevIdx = idx === -1 ? 0 : (idx - 1 + items.length) % items.length;
    this.openLightbox(items[prevIdx]);
  }

  toggleLightboxPlay() {
    const video = this.lightboxVideoEl?.nativeElement;
    if (!video) return;
    if (video.paused) {
      this.pauseOtherVideos(video);
      video.play()
        .then(() => this.isLightboxPlaying.set(true))
        .catch(() => this.isLightboxPlaying.set(false));
    } else {
      video.pause();
      this.isLightboxPlaying.set(false);
    }
  }

  toggleLightboxMute() {
    const nextMuted = !this.isLightboxMuted();
    this.isLightboxMuted.set(nextMuted);
    const video = this.lightboxVideoEl?.nativeElement;
    if (video) {
      video.muted = nextMuted;
    }
  }

  seekLightboxVideo(event: Event) {
    const input = event.target as HTMLInputElement;
    const video = this.lightboxVideoEl?.nativeElement;
    const time = Number(input?.value ?? 0);
    if (video && Number.isFinite(time)) {
      video.currentTime = time;
      this.lightboxCurrentTime.set(time);
    }
  }

  toggleLightboxFullscreen() {
    if (!this.isBrowser) return;
    const container = this.lightboxPlayerBox?.nativeElement ?? this.lightboxVideoEl?.nativeElement;
    if (!container) return;

    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {
        this.isLightboxOpen.set(true);
      });
    } else if (container.requestFullscreen) {
      container.requestFullscreen().catch(() => {
        const video = this.lightboxVideoEl?.nativeElement as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | undefined;
        video?.webkitEnterFullscreen?.();
      });
    }
  }

  onLightboxVideoWaiting() {
    this.isLightboxLoading.set(true);
  }

  onLightboxVideoCanPlay() {
    this.isLightboxLoading.set(false);
    this.isLightboxError.set(false);
  }

  onLightboxVideoLoadedMetadata(event: Event) {
    const video = event.target as HTMLVideoElement;
    if (video && Number.isFinite(video.duration)) {
      this.lightboxDuration.set(video.duration);
    }
    this.isLightboxLoading.set(false);
  }

  onLightboxVideoTimeUpdate(event: Event) {
    const video = event.target as HTMLVideoElement;
    if (!video) return;
    this.lightboxCurrentTime.set(video.currentTime || 0);
    if (Number.isFinite(video.duration) && video.duration > 0) {
      this.lightboxDuration.set(video.duration);
    }
  }

  onLightboxVideoError() {
    this.isLightboxLoading.set(false);
    this.isLightboxPlaying.set(false);
    this.isLightboxError.set(true);
  }

  formatMediaTime(seconds: number): string {
    if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${String(secs).padStart(2, '0')}`;
  }

  closeOnboarding() {
    if (this.isBrowser) {
      localStorage.setItem('onboarded', 'true');
    }
    this.isHabitModalOpen.set(false);
  }

  // Testimonials & Voice Intro Controls
  setTestimonialIndex(index: number) {
    this.activeTestimonialIndex.set(index);
  }

  prevTestimonial() {
    const len = this.publishedTestimonials().length;
    if (len < 2) return;
    this.activeTestimonialIndex.set((this.activeTestimonialIndex() - 1 + len) % len);
  }

  nextTestimonial() {
    const len = this.publishedTestimonials().length;
    if (len < 2) return;
    this.activeTestimonialIndex.set((this.activeTestimonialIndex() + 1) % len);
  }

  starArray(rating: number): number[] {
    const clamped = Math.max(1, Math.min(5, Math.round(rating || 5)));
    return Array.from({ length: clamped }, (_, i) => i);
  }

  toggleVoiceIntro() {
    if (!this.isBrowser) return;
    const url = this.socialProof().voiceIntro.audio_url?.trim();
    if (!url) {
      this.voiceNotice.set('Voice welcome note can be uploaded inside the Admin Portal → Social Proof & Voice.');
      setTimeout(() => this.voiceNotice.set(null), 5000);
      return;
    }

    const audio = this.voiceAudioEl?.nativeElement;
    if (!audio) return;

    this.voiceNotice.set(null);
    if (audio.paused) {
      this.pauseOtherVideos();
      audio.play().catch(() => {
        this.isVoicePlaying.set(false);
        this.voiceNotice.set('Unable to play the audio file. Please verify the clip in Admin Portal.');
      });
    } else {
      audio.pause();
    }
  }

  onVoiceEnded() {
    this.isVoicePlaying.set(false);
  }
}
