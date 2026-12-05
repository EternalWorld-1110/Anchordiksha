import { Component, signal, OnInit, inject, PLATFORM_ID } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import {
  supabase,
  Booking,
  GalleryImage,
  AdminAccount,
  VIDEO_CATEGORIES,
  GALLERY_LOCAL_ITEMS_KEY,
  isVideoUrl,
  isInstagramUrl,
  enrichGalleryItem,
  writeGalleryMetaEntry
} from '../../supabase';
import { FormsModule } from '@angular/forms';
import { DEFAULT_GALLERY_ITEMS, PRESET_THUMBNAILS } from '../../data/showcase-defaults';
import {
  AwardItem,
  DEFAULT_SOCIAL_PROOF,
  PartnerHighlight,
  SocialProofBundle,
  TestimonialItem,
  loadSocialProofBundle,
  saveSocialProofBundle
} from '../../data/social-proof';

@Component({
  selector: 'app-admin',
  standalone: true,
  imports: [CommonModule, MatIconModule, FormsModule],
  templateUrl: './admin.html',
  styleUrls: ['./admin.css']
})
export class Admin implements OnInit {
  private platformId = inject(PLATFORM_ID);
  private isBrowser = isPlatformBrowser(this.platformId);

  isLoggedIn = signal(false);
  isLoggingIn = signal(false);
  isUploading = signal(false);
  isUploadingThumb = signal(false);
  isSavingGallery = signal(false);
  loginStatus = signal<{ msg: string; type: 'error' | 'success' } | null>(null);
  galleryStatus = signal<{ msg: string; type: 'error' | 'success' } | null>(null);
  socialStatus = signal<{ msg: string; type: 'error' | 'success' } | null>(null);
  isUploadingVoice = signal(false);
  activeTab = signal<'bookings' | 'gallery' | 'social' | 'admins'>('bookings');

  // Login form signals
  loginEmail = signal('');
  loginPassword = signal('');

  bookings = signal<Booking[]>([]);
  gallery = signal<GalleryImage[]>([]);
  adminAccounts = signal<AdminAccount[]>([]);
  editingItemId = signal<string | null>(null);
  showPreviewModal = signal(false);

  readonly videoCategories = VIDEO_CATEGORIES;
  readonly presetThumbnails = PRESET_THUMBNAILS;

  // Video / Gallery Item Editor Form
  newImage = signal<GalleryImage>(this.createEmptyForm());

  // New Admin Form
  newAdmin = signal<AdminAccount>({
    email: '',
    password: '',
    name: ''
  });

  // Admin-managed Social Proof & Voice Intro State
  socialProof = signal<SocialProofBundle>(DEFAULT_SOCIAL_PROOF);
  editingTestimonialId = signal<string | null>(null);
  testimonialForm = signal<Omit<TestimonialItem, 'id'>>({
    client_name: '',
    role: '',
    venue: '',
    quote: '',
    rating: 5,
    is_published: true
  });
  partnerForm = signal<Omit<PartnerHighlight, 'id'>>({
    name: '',
    kind: 'Venue'
  });
  editingAwardId = signal<string | null>(null);
  awardForm = signal<Omit<AwardItem, 'id'>>({
    title: '',
    issuer: '',
    year: new Date().getFullYear().toString()
  });

  ngOnInit() {
    if (this.isBrowser && localStorage.getItem('admin_session') === 'true') {
      this.isLoggedIn.set(true);
      this.loadAllData();
    }
  }

  private createEmptyForm(): GalleryImage {
    return {
      url: '',
      thumbnail_url: PRESET_THUMBNAILS[0].url,
      title: '',
      description: '',
      category: VIDEO_CATEGORIES[0],
      aspect_ratio: '9:16',
      media_type: 'video',
      is_featured: false,
      is_published: true,
      display_order: 0
    };
  }

  updateFormField<K extends keyof GalleryImage>(field: K, value: GalleryImage[K]) {
    this.newImage.update(curr => ({ ...curr, [field]: value }));
  }

  setNewAdminField(field: 'name' | 'email' | 'password', value: string) {
    this.newAdmin.update(adm => ({ ...adm, [field]: value }));
  }

  isVideoItem(item: GalleryImage | string | null | undefined): boolean {
    if (!item) return false;
    if (typeof item === 'string') return isVideoUrl(item);
    return item.media_type === 'video' || isVideoUrl(item.url);
  }

  hasInstagramLink(url?: string): boolean {
    return isInstagramUrl(url);
  }

  getThumbnailPreview(item: GalleryImage): string {
    return item.thumbnail_url || (this.isVideoItem(item) ? PRESET_THUMBNAILS[0].url : item.url);
  }

  async login() {
    this.isLoggingIn.set(true);
    this.loginStatus.set(null);
    const identifier = this.loginEmail().trim();
    const password = this.loginPassword().trim();

    if (identifier.toLowerCase() === 'anchordiksha' && password === 'royalDelhi') {
      this.isLoggedIn.set(true);
      if (this.isBrowser) {
        localStorage.setItem('admin_session', 'true');
        localStorage.setItem('admin_email', 'Anchordiksha');
      }
      this.isLoggingIn.set(false);
      this.loadAllData();
      return;
    }

    if (!supabase) {
      this.loginStatus.set({
        msg: 'Access Denied: Invalid credentials.',
        type: 'error'
      });
      this.isLoggingIn.set(false);
      return;
    }

    try {
      const { data, error } = await supabase
        .from('admins')
        .select('*')
        .or(`email.ilike.${identifier},name.ilike.${identifier}`)
        .eq('password', password)
        .limit(1)
        .maybeSingle();

      if (data && !error) {
        this.isLoggedIn.set(true);
        if (this.isBrowser) {
          localStorage.setItem('admin_session', 'true');
          localStorage.setItem('admin_email', data.email);
        }
        this.loadAllData();
      } else {
        this.loginStatus.set({
          msg: 'Access Denied: Invalid username/email or password.',
          type: 'error'
        });
      }
    } catch (err) {
      console.error('Unexpected login error:', err);
      this.loginStatus.set({
        msg: 'Connection error. Please check your configuration.',
        type: 'error'
      });
    } finally {
      this.isLoggingIn.set(false);
    }
  }

  logout() {
    this.isLoggedIn.set(false);
    if (this.isBrowser) {
      localStorage.removeItem('admin_session');
    }
  }

  async loadAllData() {
    this.fetchGallery();
    this.fetchSocialProof();
    if (!supabase) return;
    this.fetchBookings();
    this.fetchAdmins();
  }

  async fetchSocialProof() {
    const bundle = await loadSocialProofBundle();
    this.socialProof.set(bundle);
  }

  async fetchBookings() {
    if (!supabase) return;
    const { data, error } = await supabase
      .from('bookings')
      .select('*')
      .order('event_date', { ascending: false });

    if (error) console.error('Error fetching bookings:', error);
    if (data) this.bookings.set(data);
  }

  async fetchGallery() {
    if (supabase) {
      const { data, error } = await supabase
        .from('gallery_images')
        .select('*')
        .order('display_order', { ascending: true });

      if (!error && data && data.length > 0) {
        const enriched = (data as GalleryImage[]).map((item, idx) => enrichGalleryItem(item, idx));
        this.gallery.set(enriched);
        return;
      }
    }

    if (this.isBrowser) {
      try {
        const raw = localStorage.getItem(GALLERY_LOCAL_ITEMS_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as GalleryImage[];
          if (Array.isArray(parsed) && parsed.length > 0) {
            this.gallery.set(parsed.map((item, idx) => enrichGalleryItem(item, idx)));
            return;
          }
        }
      } catch {
        // Fallback to defaults
      }
    }

    this.gallery.set(DEFAULT_GALLERY_ITEMS.map((item, idx) => enrichGalleryItem(item, idx)));
  }

  private persistLocalGallerySnapshot(items: GalleryImage[]) {
    if (!this.isBrowser) return;
    try {
      localStorage.setItem(GALLERY_LOCAL_ITEMS_KEY, JSON.stringify(items));
    } catch {
      // Ignore quota exceeded
    }
  }

  async updateStatus(booking: Booking, status: 'booked' | 'completed') {
    if (!supabase) return;
    const { error } = await supabase
      .from('bookings')
      .update({ status })
      .eq('id', booking.id);

    if (!error) {
      this.fetchBookings();
    }
  }

  async deleteBooking(id: string) {
    if (!id) return;
    if (this.isBrowser && !confirm('Are you sure you want to delete this booking?')) return;
    if (!supabase) return;

    try {
      const { error } = await supabase
        .from('bookings')
        .delete()
        .eq('id', id);

      if (error) {
        console.error('Delete Error:', error);
        return;
      }
      this.fetchBookings();
    } catch (err) {
      console.error('Unexpected error during booking deletion:', err);
    }
  }

  // Video & Photo Upload to Supabase Storage
  async onVideoFileSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    const isVideoFile = file.type.startsWith('video/') || /\.(mp4|webm|mov|m4v)$/i.test(file.name);

    if (!supabase) {
      // Allow local preview fallback when Supabase is not configured
      if (this.isBrowser) {
        const previewUrl = URL.createObjectURL(file);
        this.newImage.update(curr => ({
          ...curr,
          url: previewUrl,
          media_type: isVideoFile ? 'video' : 'image'
        }));
        this.galleryStatus.set({
          msg: 'Loaded local preview. Connect Supabase Storage to permanently host MP4 uploads.',
          type: 'success'
        });
      }
      return;
    }

    this.isUploading.set(true);
    this.galleryStatus.set(null);
    const folder = isVideoFile ? 'videos' : 'images';
    const fileName = `${Date.now()}-${file.name.replace(/\s+/g, '_')}`;
    const filePath = `${folder}/${fileName}`;

    try {
      const { error } = await supabase.storage
        .from('gallery')
        .upload(filePath, file, { upsert: true });

      if (error) throw error;

      const { data: { publicUrl } } = supabase.storage
        .from('gallery')
        .getPublicUrl(filePath);

      this.newImage.update(img => ({
        ...img,
        url: publicUrl,
        media_type: isVideoFile ? 'video' : 'image'
      }));
      this.galleryStatus.set({
        msg: isVideoFile ? 'MP4 video uploaded to Supabase Storage. Preview below and publish.' : 'Media uploaded to Supabase Storage.',
        type: 'success'
      });
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      this.galleryStatus.set({ msg: 'Video upload failed: ' + errorMessage, type: 'error' });
    } finally {
      this.isUploading.set(false);
    }
  }

  // Client-Side Compressed Thumbnail Upload to Supabase Storage
  async onThumbnailFileSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    this.isUploadingThumb.set(true);
    this.galleryStatus.set(null);

    try {
      const compressedBlob = await this.compressThumbnailImage(file);
      if (!supabase) {
        const dataUrl = await this.blobToDataUrl(compressedBlob);
        this.updateFormField('thumbnail_url', dataUrl);
        this.galleryStatus.set({ msg: 'Compressed thumbnail preview ready.', type: 'success' });
        return;
      }

      const fileName = `thumb-${Date.now()}.jpg`;
      const filePath = `thumbnails/${fileName}`;
      const { error } = await supabase.storage
        .from('gallery')
        .upload(filePath, compressedBlob, { contentType: 'image/jpeg', upsert: true });

      if (error) throw error;

      const { data: { publicUrl } } = supabase.storage
        .from('gallery')
        .getPublicUrl(filePath);

      this.updateFormField('thumbnail_url', publicUrl);
      this.galleryStatus.set({ msg: 'Custom thumbnail compressed and uploaded.', type: 'success' });
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      this.galleryStatus.set({ msg: 'Thumbnail upload failed: ' + errorMessage, type: 'error' });
    } finally {
      this.isUploadingThumb.set(false);
    }
  }

  private compressThumbnailImage(file: File): Promise<Blob> {
    if (!this.isBrowser) return Promise.resolve(file);
    return new Promise((resolve) => {
      const img = new Image();
      const reader = new FileReader();
      reader.onload = () => {
        img.onload = () => {
          const maxDim = 1280;
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(file);
            return;
          }
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          canvas.toBlob(
            blob => resolve(blob ?? file),
            'image/jpeg',
            0.82
          );
        };
        img.onerror = () => resolve(file);
        img.src = String(reader.result);
      };
      reader.onerror = () => resolve(file);
      reader.readAsDataURL(file);
    });
  }

  private blobToDataUrl(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }

  editGalleryItem(item: GalleryImage) {
    this.editingItemId.set(item.id ?? null);
    this.newImage.set({
      ...this.createEmptyForm(),
      ...item,
      thumbnail_url: this.getThumbnailPreview(item)
    });
    this.galleryStatus.set({ msg: `Editing "${item.title}". Update fields below and save.`, type: 'success' });
    if (this.isBrowser) {
      window.scrollTo({ top: 180, behavior: 'smooth' });
    }
  }

  cancelEdit() {
    this.editingItemId.set(null);
    this.newImage.set(this.createEmptyForm());
    this.galleryStatus.set(null);
  }

  async saveGalleryItem() {
    this.galleryStatus.set(null);
    const form = this.newImage();
    const url = form.url.trim();
    const title = form.title.trim();

    if (!url || !title) {
      this.galleryStatus.set({ msg: 'Please provide a video/image file or URL and a title.', type: 'error' });
      return;
    }

    if (isInstagramUrl(url)) {
      this.galleryStatus.set({
        msg: 'External Instagram links cannot stream directly on site. Please upload the original MP4 video file or paste a direct MP4 URL.',
        type: 'error'
      });
      return;
    }

    this.isSavingGallery.set(true);
    const editingId = this.editingItemId();
    const resolvedMediaType: 'video' | 'image' = isVideoUrl(url) ? 'video' : (form.media_type ?? 'image');

    const fullPayload = {
      url,
      title,
      description: form.description?.trim() || '',
      category: form.category || VIDEO_CATEGORIES[0],
      thumbnail_url: form.thumbnail_url?.trim() || PRESET_THUMBNAILS[0].url,
      media_type: resolvedMediaType,
      aspect_ratio: form.aspect_ratio || '9:16',
      is_featured: !!form.is_featured,
      is_published: form.is_published !== false,
      display_order: editingId ? (form.display_order ?? 0) : this.gallery().length
    };

    const metaEntry = {
      description: fullPayload.description,
      category: fullPayload.category,
      thumbnail_url: fullPayload.thumbnail_url,
      media_type: fullPayload.media_type,
      aspect_ratio: fullPayload.aspect_ratio,
      is_featured: fullPayload.is_featured,
      is_published: fullPayload.is_published
    };

    writeGalleryMetaEntry(url, metaEntry);

    if (supabase) {
      try {
        if (editingId && !editingId.startsWith('vid-') && !editingId.startsWith('img-')) {
          writeGalleryMetaEntry(editingId, metaEntry);
          const { error } = await supabase
            .from('gallery_images')
            .update(fullPayload)
            .eq('id', editingId);

          if (error) {
            // Progressive fallback if remote schema only has core (url, title, display_order) columns
            const { error: coreErr } = await supabase
              .from('gallery_images')
              .update({
                url: fullPayload.url,
                title: fullPayload.title,
                display_order: fullPayload.display_order
              })
              .eq('id', editingId);
            if (coreErr) throw coreErr;
          }
          await this.fetchGallery();
        } else if (!editingId) {
          const { data: inserted, error } = await supabase
            .from('gallery_images')
            .insert([fullPayload])
            .select('id')
            .single();

          if (error) {
            const { data: coreInserted, error: coreErr } = await supabase
              .from('gallery_images')
              .insert([{
                url: fullPayload.url,
                title: fullPayload.title,
                display_order: fullPayload.display_order
              }])
              .select('id')
              .single();
            if (coreErr) throw coreErr;
            if (coreInserted?.id) writeGalleryMetaEntry(coreInserted.id, metaEntry);
          } else if (inserted?.id) {
            writeGalleryMetaEntry(inserted.id, metaEntry);
          }
          await this.fetchGallery();
        } else {
          // Updating default/local item snapshot
          const updated = this.gallery().map(item =>
            item.id === editingId ? { ...item, ...fullPayload, id: editingId } : item
          );
          this.gallery.set(updated);
          this.persistLocalGallerySnapshot(updated);
        }

        this.editingItemId.set(null);
        this.newImage.set(this.createEmptyForm());
        this.galleryStatus.set({
          msg: editingId ? 'Video & gallery changes saved.' : 'New portfolio item saved.',
          type: 'success'
        });
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        this.galleryStatus.set({ msg: 'Error saving item: ' + msg, type: 'error' });
      } finally {
        this.isSavingGallery.set(false);
      }
      return;
    }

    // Browser-local fallback when Supabase is disconnected
    const nextList = editingId
      ? this.gallery().map(item => (item.id === editingId ? { ...item, ...fullPayload, id: editingId } : item))
      : [...this.gallery(), { ...fullPayload, id: `local-${Date.now()}` }];
    this.gallery.set(nextList);
    this.persistLocalGallerySnapshot(nextList);
    this.editingItemId.set(null);
    this.newImage.set(this.createEmptyForm());
    this.isSavingGallery.set(false);
    this.galleryStatus.set({ msg: 'Saved to local portfolio state.', type: 'success' });
  }

  async toggleItemFlag(item: GalleryImage, field: 'is_featured' | 'is_published') {
    const nextVal = field === 'is_published' ? !(item.is_published !== false) : !item.is_featured;
    const key = item.id || item.url;
    writeGalleryMetaEntry(key, { [field]: nextVal });
    writeGalleryMetaEntry(item.url, { [field]: nextVal });

    const updated = this.gallery().map(curr =>
      curr.id === item.id && curr.url === item.url ? { ...curr, [field]: nextVal } : curr
    );
    this.gallery.set(updated);
    this.persistLocalGallerySnapshot(updated);

    if (supabase && item.id && !item.id.startsWith('vid-') && !item.id.startsWith('img-') && !item.id.startsWith('local-')) {
      await supabase
        .from('gallery_images')
        .update({ [field]: nextVal })
        .eq('id', item.id);
    }

    this.galleryStatus.set({
      msg:
        field === 'is_featured'
          ? nextVal
            ? `"${item.title}" marked as Featured.`
            : `"${item.title}" removed from Featured.`
          : nextVal
            ? `"${item.title}" published to website.`
            : `"${item.title}" unpublished (hidden from visitors).`,
      type: 'success'
    });
  }

  async deleteImage(item: GalleryImage) {
    const id = item.id;
    if (!id) return;
    if (this.isBrowser && !confirm(`Delete "${item.title}" permanently?`)) return;

    if (!supabase || id.startsWith('vid-') || id.startsWith('img-') || id.startsWith('local-')) {
      const filtered = this.gallery().filter(curr => curr.id !== id);
      this.gallery.set(filtered);
      this.persistLocalGallerySnapshot(filtered);
      this.galleryStatus.set({ msg: 'Item removed from portfolio.', type: 'success' });
      return;
    }

    try {
      const { error } = await supabase
        .from('gallery_images')
        .delete()
        .eq('id', id);

      if (error) {
        this.galleryStatus.set({ msg: `Error deleting item: ${error.message}`, type: 'error' });
        return;
      }

      if (item.url) {
        const galleryPart = '/gallery/';
        const partIndex = item.url.indexOf(galleryPart);
        if (partIndex !== -1) {
          const filePath = item.url.substring(partIndex + galleryPart.length);
          await supabase.storage.from('gallery').remove([filePath]);
        }
      }

      this.galleryStatus.set({ msg: 'Video & record deleted.', type: 'success' });
      this.fetchGallery();
    } catch (err) {
      console.error('Unexpected error during deletion:', err);
      this.galleryStatus.set({ msg: 'Unexpected error during deletion.', type: 'error' });
    }
  }

  async updateImageOrder(image: GalleryImage, direction: 'up' | 'down') {
    const list = [...this.gallery()];
    const index = list.findIndex(img => img.id === image.id && img.url === image.url);
    if (direction === 'up' && index <= 0) return;
    if (direction === 'down' && index === list.length - 1) return;

    const swapWithIndex = direction === 'up' ? index - 1 : index + 1;
    const otherImage = list[swapWithIndex];

    const currentOrder = image.display_order ?? index;
    const otherOrder = otherImage.display_order ?? swapWithIndex;

    list[index] = { ...otherImage, display_order: currentOrder };
    list[swapWithIndex] = { ...image, display_order: otherOrder };
    this.gallery.set(list);
    this.persistLocalGallerySnapshot(list);

    if (
      supabase &&
      image.id &&
      otherImage.id &&
      !image.id.startsWith('vid-') &&
      !image.id.startsWith('img-') &&
      !image.id.startsWith('local-')
    ) {
      await supabase.from('gallery_images').update({ display_order: otherOrder }).eq('id', image.id);
      await supabase.from('gallery_images').update({ display_order: currentOrder }).eq('id', otherImage.id);
      this.fetchGallery();
    }
  }

  // Admin Management Methods
  async fetchAdmins() {
    if (!supabase) return;
    const { data } = await supabase.from('admins').select('id, email, name, created_at');
    if (data) this.adminAccounts.set(data as AdminAccount[]);
  }

  async addAdmin() {
    if (!supabase) return;
    if (!this.newAdmin().email || !this.newAdmin().password || !this.newAdmin().name) {
      return;
    }

    const { error } = await supabase.from('admins').insert([this.newAdmin()]);
    if (!error) {
      this.newAdmin.set({ email: '', password: '', name: '' });
      this.fetchAdmins();
    } else {
      console.error('Error creating admin:', error);
    }
  }

  async deleteAdmin(id: string) {
    if (!id) return;
    if (this.isBrowser && !confirm('Are you sure you want to delete this admin account?')) return;
    if (!supabase) return;

    try {
      const { error } = await supabase
        .from('admins')
        .delete()
        .eq('id', id);

      if (error) {
        console.error('Database Error:', error);
        return;
      }
      this.fetchAdmins();
    } catch (err) {
      console.error('Unexpected exception:', err);
    }
  }

  // Social Proof & Voice Intro Admin Methods
  private async persistSocialProof(updated: SocialProofBundle, successMsg: string) {
    this.socialProof.set(updated);
    const mode = await saveSocialProofBundle(updated);
    this.socialStatus.set({
      msg: mode === 'remote' ? `${successMsg} (synced to database)` : `${successMsg} (saved locally for this browser)`,
      type: 'success'
    });
    setTimeout(() => this.socialStatus.set(null), 4000);
  }

  updateTestimonialField<K extends keyof Omit<TestimonialItem, 'id'>>(field: K, value: Omit<TestimonialItem, 'id'>[K]) {
    this.testimonialForm.update(f => ({ ...f, [field]: value }));
  }

  async saveTestimonial() {
    const f = this.testimonialForm();
    if (!f.client_name.trim() || !f.quote.trim()) {
      this.socialStatus.set({ msg: 'Please enter both client name and quote.', type: 'error' });
      return;
    }

    const current = this.socialProof();
    const editingId = this.editingTestimonialId();
    const entry: TestimonialItem = {
      id: editingId ?? `t-${Date.now()}`,
      client_name: f.client_name.trim(),
      role: f.role.trim() || 'Wedding & Event Client',
      venue: f.venue.trim(),
      quote: f.quote.trim(),
      rating: Math.max(1, Math.min(5, Number(f.rating) || 5)),
      is_published: f.is_published !== false
    };

    const testimonials = editingId
      ? current.testimonials.map(t => (t.id === editingId ? entry : t))
      : [entry, ...current.testimonials];

    this.cancelEditTestimonial();
    await this.persistSocialProof({ ...current, testimonials }, editingId ? 'Testimonial updated.' : 'Testimonial added.');
  }

  editTestimonial(item: TestimonialItem) {
    this.editingTestimonialId.set(item.id);
    this.testimonialForm.set({
      client_name: item.client_name,
      role: item.role,
      venue: item.venue,
      quote: item.quote,
      rating: item.rating,
      is_published: item.is_published !== false
    });
  }

  cancelEditTestimonial() {
    this.editingTestimonialId.set(null);
    this.testimonialForm.set({
      client_name: '',
      role: '',
      venue: '',
      quote: '',
      rating: 5,
      is_published: true
    });
  }

  async toggleTestimonialPublished(item: TestimonialItem) {
    const current = this.socialProof();
    const testimonials = current.testimonials.map(t =>
      t.id === item.id ? { ...t, is_published: t.is_published === false } : t
    );
    await this.persistSocialProof({ ...current, testimonials }, 'Testimonial visibility updated.');
  }

  async deleteTestimonial(id: string) {
    const current = this.socialProof();
    const testimonials = current.testimonials.filter(t => t.id !== id);
    await this.persistSocialProof({ ...current, testimonials }, 'Testimonial removed.');
  }

  updatePartnerField<K extends keyof Omit<PartnerHighlight, 'id'>>(field: K, value: Omit<PartnerHighlight, 'id'>[K]) {
    this.partnerForm.update(f => ({ ...f, [field]: value }));
  }

  async addPartner() {
    const f = this.partnerForm();
    if (!f.name.trim()) {
      this.socialStatus.set({ msg: 'Please enter a venue, brand, or celebrity name.', type: 'error' });
      return;
    }

    const current = this.socialProof();
    const entry: PartnerHighlight = {
      id: `p-${Date.now()}`,
      name: f.name.trim(),
      kind: f.kind
    };
    this.partnerForm.set({ name: '', kind: f.kind });
    await this.persistSocialProof(
      { ...current, partners: [...current.partners, entry] },
      'Venue / Brand highlight added.'
    );
  }

  async deletePartner(id: string) {
    const current = this.socialProof();
    const partners = current.partners.filter(p => p.id !== id);
    await this.persistSocialProof({ ...current, partners }, 'Highlight removed.');
  }

  updateAwardField<K extends keyof Omit<AwardItem, 'id'>>(field: K, value: Omit<AwardItem, 'id'>[K]) {
    this.awardForm.update(f => ({ ...f, [field]: value }));
  }

  async saveAward() {
    const f = this.awardForm();
    if (!f.title.trim()) {
      this.socialStatus.set({ msg: 'Please enter an award or press feature title.', type: 'error' });
      return;
    }

    const current = this.socialProof();
    const editingId = this.editingAwardId();
    const entry: AwardItem = {
      id: editingId ?? `a-${Date.now()}`,
      title: f.title.trim(),
      issuer: f.issuer.trim() || 'Official Recognition',
      year: f.year.trim()
    };

    const awards = editingId
      ? current.awards.map(a => (a.id === editingId ? entry : a))
      : [entry, ...current.awards];

    this.cancelEditAward();
    await this.persistSocialProof({ ...current, awards }, editingId ? 'Recognition updated.' : 'Recognition added.');
  }

  editAward(item: AwardItem) {
    this.editingAwardId.set(item.id);
    this.awardForm.set({
      title: item.title,
      issuer: item.issuer,
      year: item.year
    });
  }

  cancelEditAward() {
    this.editingAwardId.set(null);
    this.awardForm.set({
      title: '',
      issuer: '',
      year: new Date().getFullYear().toString()
    });
  }

  async deleteAward(id: string) {
    const current = this.socialProof();
    const awards = current.awards.filter(a => a.id !== id);
    await this.persistSocialProof({ ...current, awards }, 'Recognition removed.');
  }

  updateVoiceField(field: 'audio_url' | 'title' | 'subtitle' | 'enabled', value: string | boolean) {
    this.socialProof.update(curr => ({
      ...curr,
      voiceIntro: {
        ...curr.voiceIntro,
        [field]: value
      }
    }));
  }

  async saveVoiceIntro() {
    await this.persistSocialProof(this.socialProof(), 'Voice intro settings saved.');
  }

  async onVoiceFileSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    this.isUploadingVoice.set(true);
    this.socialStatus.set(null);

    try {
      if (supabase) {
        const ext = file.name.split('.').pop() || 'mp3';
        const filePath = `voice-intro-${Date.now()}.${ext}`;
        const { error: uploadError } = await supabase.storage
          .from('gallery')
          .upload(filePath, file, { upsert: true, contentType: file.type || 'audio/mpeg' });

        if (!uploadError) {
          const { data } = supabase.storage.from('gallery').getPublicUrl(filePath);
          if (data?.publicUrl) {
            this.updateVoiceField('audio_url', data.publicUrl);
            await this.persistSocialProof(this.socialProof(), 'Voice intro uploaded.');
            return;
          }
        }
      }

      if (file.size > 3.5 * 1024 * 1024) {
        this.socialStatus.set({
          msg: 'Audio file exceeds 3.5 MB for local browser storage. Please use a shorter MP3 clip or paste a hosted URL.',
          type: 'error'
        });
        return;
      }

      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read audio file'));
        reader.readAsDataURL(file);
      });

      this.updateVoiceField('audio_url', dataUrl);
      await this.persistSocialProof(this.socialProof(), 'Voice intro clip saved.');
    } catch {
      this.socialStatus.set({ msg: 'Could not upload audio clip. Try an MP3/M4A file or direct URL.', type: 'error' });
    } finally {
      this.isUploadingVoice.set(false);
      input.value = '';
    }
  }

  async clearVoiceAudio() {
    this.updateVoiceField('audio_url', '');
    await this.persistSocialProof(this.socialProof(), 'Voice intro audio cleared.');
  }

  async resetSocialProofDefaults() {
    if (this.isBrowser && !confirm('Reset testimonials, venues/brands, awards, and voice intro to starter defaults?')) {
      return;
    }
    const fresh: SocialProofBundle = {
      testimonials: DEFAULT_SOCIAL_PROOF.testimonials.map(t => ({ ...t })),
      partners: DEFAULT_SOCIAL_PROOF.partners.map(p => ({ ...p })),
      awards: DEFAULT_SOCIAL_PROOF.awards.map(a => ({ ...a })),
      voiceIntro: { ...DEFAULT_SOCIAL_PROOF.voiceIntro }
    };
    await this.persistSocialProof(fresh, 'Restored starter social proof items.');
  }
}
