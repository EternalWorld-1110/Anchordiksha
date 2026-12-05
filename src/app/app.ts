import { ChangeDetectionStrategy, Component, ElementRef, inject, OnInit, PLATFORM_ID, signal, ViewChild } from '@angular/core';
import { RouterOutlet, Router, NavigationEnd } from '@angular/router';
import { filter } from 'rxjs/operators';
import { isPlatformBrowser } from '@angular/common';
import { Navbar } from './components/navbar/navbar';
import { FloatingMic } from './components/floating-mic/floating-mic';
import { DEFAULT_VOICE_AUDIO_URL, loadSocialProofBundle, readLocalSocialProof } from './data/social-proof';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-root',
  imports: [RouterOutlet, Navbar, FloatingMic],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App implements OnInit {
  @ViewChild('globalVoiceAudio') globalVoiceAudio?: ElementRef<HTMLAudioElement>;

  private router = inject(Router);
  private platformId = inject(PLATFORM_ID);
  private isBrowser = isPlatformBrowser(this.platformId);

  isAdminRoute = signal(false);
  isVoicePlaying = signal(false);
  voiceAudioUrl = signal(DEFAULT_VOICE_AUDIO_URL);

  ngOnInit() {
    this.updateRouteFlag(this.router.url);

    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd)
    ).subscribe((event) => {
      this.updateRouteFlag(event.urlAfterRedirects);
      if (this.isBrowser) {
        window.scrollTo(0, 0);
      }
    });

    if (this.isBrowser) {
      this.voiceAudioUrl.set(readLocalSocialProof().voiceIntro.audio_url || DEFAULT_VOICE_AUDIO_URL);
      loadSocialProofBundle().then((bundle) => {
        if (bundle.voiceIntro.audio_url) {
          this.voiceAudioUrl.set(bundle.voiceIntro.audio_url);
        }
      });
    }
  }

  private updateRouteFlag(url: string): void {
    const onAdmin = url.startsWith('/admin');
    this.isAdminRoute.set(onAdmin);
    if (this.isBrowser && onAdmin) {
      const audio = this.globalVoiceAudio?.nativeElement;
      if (audio && typeof audio.pause === 'function' && !audio.paused) {
        audio.pause();
      }
    }
  }

  toggleGlobalVoice(): void {
    if (!this.isBrowser) return;
    const audio = this.globalVoiceAudio?.nativeElement;
    if (!audio) return;

    if (audio.paused) {
      // Pause any other audio or video playing on the page
      document.querySelectorAll('audio, video').forEach((el) => {
        if (el !== audio && !(el as HTMLMediaElement).paused) {
          (el as HTMLMediaElement).pause();
        }
      });
      audio.play().catch(() => this.isVoicePlaying.set(false));
    } else {
      audio.pause();
    }
  }
}
