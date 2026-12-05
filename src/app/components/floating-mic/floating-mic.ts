import {
  Component,
  ElementRef,
  Input,
  Output,
  EventEmitter,
  OnInit,
  OnDestroy,
  ViewChild,
  PLATFORM_ID,
  inject,
  signal
} from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

@Component({
  selector: 'app-floating-mic',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div
      #floatingShell
      class="fixed top-0 left-0 z-[95] select-none will-change-transform transition-[width,height] duration-700 ease-out"
      [class]="isFloating()
        ? 'w-28 h-28 sm:w-40 sm:h-40'
        : 'w-16 h-16 sm:w-20 sm:h-20'">

      <!-- Ambient Golden Halo Glow -->
      <div
        class="pointer-events-none absolute inset-2 rounded-full blur-2xl transition-all duration-700"
        [class]="isPlaying
          ? 'bg-gold/35 scale-110 animate-pulse'
          : (isFloating() ? 'bg-gold/25 scale-100' : 'bg-gold/10 scale-90')">
      </div>

      <!-- Interactive 3D Canvas Button -->
      <button
        type="button"
        (click)="handleMicClick()"
        (mouseenter)="isHovered.set(true)"
        (mouseleave)="isHovered.set(false)"
        [attr.aria-label]="isFloating() ? 'Tap floating 3D microphone to hear Diksha’s voice' : (isPlaying ? 'Pause Diksha’s voice' : 'Play Diksha’s voice')"
        class="group relative w-full h-full rounded-full cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold flex items-center justify-center"
        [class.bg-black/45]="!isFloating()"
        [class.backdrop-blur-xl]="!isFloating()"
        [class.border]="!isFloating()"
        [class.border-gold/45]="!isFloating()"
        [class.shadow-[0_0_30px_rgba(212,175,55,0.28)]]="!isFloating()">

        <div #canvasHost class="w-full h-full pointer-events-none"></div>

        <!-- Expanding Pulse Ring while floating or playing -->
        @if (isFloating() || isPlaying) {
          <span
            class="pointer-events-none absolute inset-3 rounded-full border border-gold/40 animate-ping"
            style="animation-duration: 2.8s;"></span>
        }

        <!-- Minimal Luxury Label -->
        <span
          class="pointer-events-none absolute left-1/2 -translate-x-1/2 whitespace-nowrap px-3 py-1 rounded-full bg-black/80 border border-gold/40 text-gold text-[9px] uppercase tracking-[0.28em] font-black shadow-lg backdrop-blur-md transition-all duration-300"
          [class]="isFloating()
            ? '-bottom-2 opacity-95 group-hover:bg-gold group-hover:text-black'
            : '-top-7 opacity-0 group-hover:opacity-100'">
          @if (isFloating()) {
            {{ isHovered() ? 'Tap to Hear' : 'Tap Mic' }}
          } @else {
            {{ isPlaying ? 'Pause' : 'Play Voice' }}
          }
        </span>
      </button>
    </div>
  `,
  styles: [`
    :host {
      display: contents;
    }
  `]
})
export class FloatingMic implements OnInit, OnDestroy {
  @ViewChild('floatingShell', { static: true }) floatingShell!: ElementRef<HTMLDivElement>;
  @ViewChild('canvasHost', { static: true }) canvasHost!: ElementRef<HTMLDivElement>;

  @Input() isPlaying = false;
  @Output() micClicked = new EventEmitter<void>();

  private platformId = inject(PLATFORM_ID);
  private isBrowser = isPlatformBrowser(this.platformId);

  isFloating = signal(true);
  isHovered = signal(false);

  private currentX = 24;
  private currentY = 180;
  private floatPhase = 0;
  private lastTickMs = 0;
  private positionInitialized = false;

  private scene?: THREE.Scene;
  private camera?: THREE.PerspectiveCamera;
  private renderer?: THREE.WebGLRenderer;
  private envTexture?: THREE.Texture;
  private micGroup?: THREE.Group;
  private outerHalo?: THREE.Mesh;
  private innerHalo?: THREE.Mesh;
  private ledMesh?: THREE.Mesh;
  private ledMaterial?: THREE.MeshStandardMaterial;
  private sparklePoints?: THREE.Points;
  private proceduralTextures: THREE.Texture[] = [];

  private isSoftwareGl = false;
  private frameId = 0;
  private startTime = 0;
  private resizeObserver?: ResizeObserver;
  private disposed = false;

  ngOnInit(): void {
    if (!this.isBrowser) return;
    this.initScene();
  }

  handleMicClick(): void {
    if (this.isFloating()) {
      this.isFloating.set(false);
    }
    this.micClicked.emit();
  }

  private detectSoftwareGl(): boolean {
    try {
      const probeCanvas = document.createElement('canvas');
      const gl = probeCanvas.getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    } catch {
      return true;
    }
  }

  private createGrilleMeshTextures(): { bumpMap: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } {
    const size = 256;
    const bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = size;
    bumpCanvas.height = size;
    const bCtx = bumpCanvas.getContext('2d');

    const roughCanvas = document.createElement('canvas');
    roughCanvas.width = size;
    roughCanvas.height = size;
    const rCtx = roughCanvas.getContext('2d');

    if (bCtx && rCtx) {
      bCtx.fillStyle = '#181818';
      bCtx.fillRect(0, 0, size, size);

      rCtx.fillStyle = '#b5b5b5';
      rCtx.fillRect(0, 0, size, size);

      const step = 16;
      bCtx.lineWidth = 4;
      rCtx.lineWidth = 4;

      for (let i = -size; i < size * 2; i += step) {
        // Woven diagonal strands A
        bCtx.strokeStyle = '#f2f2f2';
        bCtx.beginPath();
        bCtx.moveTo(i, 0);
        bCtx.lineTo(i + size, size);
        bCtx.stroke();

        rCtx.strokeStyle = '#282828';
        rCtx.beginPath();
        rCtx.moveTo(i, 0);
        rCtx.lineTo(i + size, size);
        rCtx.stroke();

        // Woven diagonal strands B
        bCtx.strokeStyle = '#d4d4d4';
        bCtx.beginPath();
        bCtx.moveTo(i + size, 0);
        bCtx.lineTo(i, size);
        bCtx.stroke();

        rCtx.strokeStyle = '#363636';
        rCtx.beginPath();
        rCtx.moveTo(i + size, 0);
        rCtx.lineTo(i, size);
        rCtx.stroke();
      }
    }

    const bumpMap = new THREE.CanvasTexture(bumpCanvas);
    bumpMap.wrapS = THREE.RepeatWrapping;
    bumpMap.wrapT = THREE.RepeatWrapping;
    bumpMap.repeat.set(4, 3);

    const roughnessMap = new THREE.CanvasTexture(roughCanvas);
    roughnessMap.wrapS = THREE.RepeatWrapping;
    roughnessMap.wrapT = THREE.RepeatWrapping;
    roughnessMap.repeat.set(4, 3);

    this.proceduralTextures.push(bumpMap, roughnessMap);
    return { bumpMap, roughnessMap };
  }

  private initScene(): void {
    const host = this.canvasHost.nativeElement;
    const width = Math.max(host.clientWidth || 160, 64);
    const height = Math.max(host.clientHeight || 160, 64);

    this.isSoftwareGl = this.detectSoftwareGl();

    try {
      const renderer = new THREE.WebGLRenderer({
        antialias: !this.isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance'
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.2;
      renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(width, height, false);
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.style.display = 'block';

      while (host.firstChild) {
        host.removeChild(host.firstChild);
      }
      host.appendChild(renderer.domElement);
      this.renderer = renderer;

      const scene = new THREE.Scene();
      this.scene = scene;

      // Studio environment reflections for crisp metallic gold & satin black highlights
      const pmrem = new THREE.PMREMGenerator(renderer);
      this.envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environment = this.envTexture;
      pmrem.dispose();

      const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 50);
      camera.position.set(0, 0.1, 6.2);
      this.camera = camera;

      // Warm luxury 3-point stage lighting
      const ambient = new THREE.AmbientLight(0xfff5db, 0.45);
      scene.add(ambient);

      const keyLight = new THREE.DirectionalLight(0xfff0c4, 2.6);
      keyLight.position.set(4, 6, 5);
      scene.add(keyLight);

      const goldRim = new THREE.PointLight(0xd4af37, 6.5, 18);
      goldRim.position.set(-3.5, 2.5, -2.5);
      scene.add(goldRim);

      const fillLight = new THREE.PointLight(0xffffff, 2.2, 16);
      fillLight.position.set(2.5, -3.5, 4);
      scene.add(fillLight);

      this.buildLuxuryMicrophone(scene);
      this.buildOrbitingSparkles(scene);

      // Observe host container size changes (e.g. smooth shrink from floating -> docked)
      if (typeof ResizeObserver !== 'undefined') {
        this.resizeObserver = new ResizeObserver(() => this.handleResize());
        this.resizeObserver.observe(host);
      }

      this.startTime = performance.now();
      this.lastTickMs = this.startTime;
      this.tick();
    } catch (err) {
      console.error('FloatingMic WebGL initialization failed:', err);
    }
  }

  private buildLuxuryMicrophone(scene: THREE.Scene): void {
    const group = new THREE.Group();
    this.micGroup = group;

    const { bumpMap, roughnessMap } = this.createGrilleMeshTextures();

    // Materials (varied roughness >= 0.25 between metallic gold & satin obsidian grip)
    const polishedGold = new THREE.MeshStandardMaterial({
      color: 0xe7c666,
      metalness: 0.96,
      roughness: 0.14
    });

    const champagneGoldMesh = new THREE.MeshStandardMaterial({
      color: 0xdcb64b,
      metalness: 0.92,
      roughness: 0.26,
      bumpMap,
      bumpScale: 0.045,
      roughnessMap
    });

    const deepGoldTrim = new THREE.MeshStandardMaterial({
      color: 0xb88b22,
      metalness: 0.95,
      roughness: 0.22
    });

    const satinObsidian = new THREE.MeshStandardMaterial({
      color: 0x15151a,
      metalness: 0.25,
      roughness: 0.56
    });

    const acousticFoam = new THREE.MeshStandardMaterial({
      color: 0x0b0b0d,
      metalness: 0.0,
      roughness: 0.94
    });

    this.ledMaterial = new THREE.MeshStandardMaterial({
      color: 0xf9e29c,
      emissive: 0xd4af37,
      emissiveIntensity: 1.8,
      metalness: 0.2,
      roughness: 0.2
    });

    // 1. Inner matte acoustic foam core
    const foamCore = new THREE.Mesh(new THREE.SphereGeometry(0.49, 28, 20), acousticFoam);
    foamCore.position.y = 1.04;
    group.add(foamCore);

    // 2. Sculpted outer gold woven-mesh capsule (slightly elongated vocal silhouette)
    const capsuleMesh = new THREE.Mesh(new THREE.SphereGeometry(0.54, 40, 32), champagneGoldMesh);
    capsuleMesh.scale.set(1, 1.07, 1);
    capsuleMesh.position.y = 1.04;
    group.add(capsuleMesh);

    // 3. Secondary subtle wireframe diamond shimmer cage over the capsule
    const wireCage = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.552, 2),
      new THREE.MeshStandardMaterial({
        color: 0xf9e29c,
        metalness: 1.0,
        roughness: 0.18,
        wireframe: true,
        transparent: true,
        opacity: 0.3
      })
    );
    wireCage.scale.set(1, 1.06, 1);
    wireCage.position.y = 1.04;
    group.add(wireCage);

    // 4. Equatorial polished gold bezel ring around the capsule center
    const equatorBand = new THREE.Mesh(new THREE.TorusGeometry(0.545, 0.036, 16, 48), polishedGold);
    equatorBand.rotation.x = Math.PI / 2;
    equatorBand.position.y = 1.03;
    group.add(equatorBand);

    // 5. Chamfered upper gold collar (LatheGeometry)
    const collarPoints = [
      new THREE.Vector2(0.32, 0.44),
      new THREE.Vector2(0.40, 0.50),
      new THREE.Vector2(0.43, 0.56),
      new THREE.Vector2(0.38, 0.62)
    ];
    const collar = new THREE.Mesh(new THREE.LatheGeometry(collarPoints, 36), polishedGold);
    group.add(collar);

    // 6. Sculpted satin-black ergonomic wireless handle (LatheGeometry)
    const handlePoints = [
      new THREE.Vector2(0.19, -1.22),
      new THREE.Vector2(0.22, -1.05),
      new THREE.Vector2(0.26, -0.50),
      new THREE.Vector2(0.295, 0.08),
      new THREE.Vector2(0.325, 0.44)
    ];
    const handle = new THREE.Mesh(new THREE.LatheGeometry(handlePoints, 40), satinObsidian);
    group.add(handle);

    // 7. Luxury gold accent trim rings along handle
    const upperRing = new THREE.Mesh(new THREE.TorusGeometry(0.325, 0.022, 12, 42), deepGoldTrim);
    upperRing.rotation.x = Math.PI / 2;
    upperRing.position.y = 0.41;
    group.add(upperRing);

    const midRing = new THREE.Mesh(new THREE.TorusGeometry(0.285, 0.018, 12, 42), polishedGold);
    midRing.rotation.x = Math.PI / 2;
    midRing.position.y = -0.08;
    group.add(midRing);

    const lowerRing = new THREE.Mesh(new THREE.TorusGeometry(0.222, 0.02, 12, 42), polishedGold);
    lowerRing.rotation.x = Math.PI / 2;
    lowerRing.position.y = -1.05;
    group.add(lowerRing);

    // 8. Recessed illuminated power/mute bezel + glowing gold indicator
    const switchBezel = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.14, 6, 12), polishedGold);
    switchBezel.position.set(0, 0.14, 0.285);
    switchBezel.scale.set(1, 1, 0.45);
    group.add(switchBezel);

    this.ledMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.028, 0.09, 6, 12), this.ledMaterial);
    this.ledMesh.position.set(0, 0.14, 0.312);
    this.ledMesh.scale.set(1, 1, 0.4);
    group.add(this.ledMesh);

    // 9. Bottom gold wireless end-cap & subtle tapered antenna tip
    const baseCapPoints = [
      new THREE.Vector2(0.0, -1.48),
      new THREE.Vector2(0.09, -1.46),
      new THREE.Vector2(0.16, -1.36),
      new THREE.Vector2(0.195, -1.22)
    ];
    const baseCap = new THREE.Mesh(new THREE.LatheGeometry(baseCapPoints, 32), polishedGold);
    group.add(baseCap);

    // 10. Orbiting luxury sound-wave gold halo rings around capsule
    this.outerHalo = new THREE.Mesh(
      new THREE.TorusGeometry(0.92, 0.014, 12, 64),
      new THREE.MeshStandardMaterial({
        color: 0xf9e29c,
        emissive: 0xd4af37,
        emissiveIntensity: 0.75,
        metalness: 0.9,
        roughness: 0.15,
        transparent: true,
        opacity: 0.7
      })
    );
    this.outerHalo.position.y = 0.88;
    this.outerHalo.rotation.set(Math.PI / 2.6, 0.35, 0);
    group.add(this.outerHalo);

    this.innerHalo = new THREE.Mesh(
      new THREE.TorusGeometry(0.74, 0.01, 10, 56),
      new THREE.MeshStandardMaterial({
        color: 0xd4af37,
        emissive: 0xd4af37,
        emissiveIntensity: 0.55,
        metalness: 0.9,
        roughness: 0.2,
        transparent: true,
        opacity: 0.5
      })
    );
    this.innerHalo.position.y = 0.94;
    this.innerHalo.rotation.set(Math.PI / 1.75, -0.45, 0.2);
    group.add(this.innerHalo);

    // Signature luxury diagonal tilt
    group.rotation.z = -0.32;
    group.position.y = 0.05;
    scene.add(group);
  }

  private buildOrbitingSparkles(scene: THREE.Scene): void {
    const count = 28;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2;
      const radius = 0.95 + (i % 5) * 0.18;
      positions[i * 3] = Math.cos(angle) * radius;
      positions[i * 3 + 1] = ((i % 7) - 3) * 0.34;
      positions[i * 3 + 2] = Math.sin(angle) * radius;
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xf9e29c,
      size: 0.065,
      transparent: true,
      opacity: 0.75,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });

    this.sparklePoints = new THREE.Points(geom, mat);
    scene.add(this.sparklePoints);
  }

  private handleResize(): void {
    if (!this.renderer || !this.camera || !this.canvasHost) return;
    const host = this.canvasHost.nativeElement;
    const width = Math.max(host.clientWidth, 48);
    const height = Math.max(host.clientHeight, 48);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  private afterDraw(cb: () => void): void {
    if (!this.renderer || this.disposed) return;
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed || !this.renderer || !this.scene || !this.camera) return;

    const now = performance.now();
    const dt = Math.min((now - (this.lastTickMs || now)) * 0.001, 0.1);
    this.lastTickMs = now;
    const t = (now - this.startTime) * 0.001;
    const floating = this.isFloating();
    const hovered = this.isHovered();

    // Compute smooth full-viewport roaming path while floating, or dock neatly bottom-left once clicked
    const vw = window.innerWidth || 1024;
    const vh = window.innerHeight || 768;
    const isSmall = vw < 640;
    const size = floating ? (isSmall ? 112 : 160) : (isSmall ? 64 : 80);

    if (floating) {
      // Gently slow down movement while hovered so the visitor can click effortlessly
      this.floatPhase += dt * (hovered ? 0.08 : 0.42);
      const padX = isSmall ? 12 : 28;
      const topPad = isSmall ? 84 : 96;
      const bottomPad = isSmall ? 110 : 120;
      const maxX = Math.max(padX, vw - size - padX);
      const maxY = Math.max(topPad, vh - size - bottomPad);

      // Wide graceful Lissajous figure-8 roaming across the entire screen
      const normX = 0.5 + 0.5 * Math.sin(this.floatPhase * 0.85 - 0.6);
      const normY = 0.5 + 0.5 * Math.sin(this.floatPhase * 1.35 + 0.35);
      const targetX = padX + normX * (maxX - padX);
      const targetY = topPad + normY * (maxY - topPad);

      if (!this.positionInitialized) {
        this.currentX = targetX;
        this.currentY = targetY;
        this.positionInitialized = true;
      } else {
        const follow = hovered ? 0.04 : 0.06;
        this.currentX += (targetX - this.currentX) * follow;
        this.currentY += (targetY - this.currentY) * follow;
      }
    } else {
      const dockX = isSmall ? 20 : 32;
      const dockY = Math.max(16, vh - size - (isSmall ? 28 : 32));
      if (!this.positionInitialized) {
        this.currentX = dockX;
        this.currentY = dockY;
        this.positionInitialized = true;
      } else {
        this.currentX += (dockX - this.currentX) * 0.14;
        this.currentY += (dockY - this.currentY) * 0.14;
      }
    }

    if (this.floatingShell?.nativeElement) {
      this.floatingShell.nativeElement.style.transform =
        `translate3d(${this.currentX.toFixed(1)}px, ${this.currentY.toFixed(1)}px, 0)`;
    }

    if (this.micGroup) {
      if (floating) {
        // Continuous sculptural 3D spin + smooth levitation
        this.micGroup.position.y = Math.sin(t * 2.2) * 0.14;
        this.micGroup.rotation.y = t * (hovered ? 1.85 : 1.0);
        this.micGroup.rotation.z = -0.3 + Math.sin(t * 1.4) * 0.1;
        this.micGroup.rotation.x = Math.cos(t * 1.1) * 0.08;

        const targetScale = hovered ? 1.1 : 1.0;
        const s = this.micGroup.scale.x + (targetScale - this.micGroup.scale.x) * 0.12;
        this.micGroup.scale.setScalar(s);
      } else {
        // Settled, upright docked pose after user clicks
        this.micGroup.position.y += (0 - this.micGroup.position.y) * 0.14;
        this.micGroup.rotation.z += (-0.18 - this.micGroup.rotation.z) * 0.14;
        this.micGroup.rotation.x += (0 - this.micGroup.rotation.x) * 0.14;
        if (this.isPlaying) {
          this.micGroup.rotation.y += 0.025;
        } else {
          const targetY = 0.25;
          this.micGroup.rotation.y += (targetY - (this.micGroup.rotation.y % (Math.PI * 2))) * 0.08;
        }
        const dockedScale = hovered ? 1.08 : 0.98;
        const s = this.micGroup.scale.x + (dockedScale - this.micGroup.scale.x) * 0.14;
        this.micGroup.scale.setScalar(s);
      }
    }

    if (this.outerHalo && this.innerHalo) {
      this.outerHalo.rotation.z = t * (this.isPlaying ? 1.9 : 0.65);
      this.innerHalo.rotation.z = -t * (this.isPlaying ? 2.4 : 0.85);
      const pulse = this.isPlaying ? 1 + Math.sin(t * 9) * 0.12 : (floating ? 1 + Math.sin(t * 2.4) * 0.05 : 0.88);
      this.outerHalo.scale.setScalar(pulse);
      this.innerHalo.scale.setScalar(floating || this.isPlaying ? pulse : 0.85);
      this.outerHalo.visible = floating || this.isPlaying;
      this.innerHalo.visible = floating || this.isPlaying;
    }

    if (this.ledMaterial) {
      this.ledMaterial.emissiveIntensity = this.isPlaying
        ? 2.4 + Math.sin(t * 10) * 1.2
        : (floating ? 1.4 + Math.sin(t * 3) * 0.6 : 0.6);
    }

    if (this.sparklePoints) {
      this.sparklePoints.visible = floating || this.isPlaying;
      this.sparklePoints.rotation.y = -t * 0.45;
      this.sparklePoints.rotation.x = Math.sin(t * 0.5) * 0.15;
    }

    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = window.requestAnimationFrame(this.tick);
    }
  };

  ngOnDestroy(): void {
    this.disposed = true;
    if (!this.isBrowser) return;

    if (this.frameId) {
      window.cancelAnimationFrame(this.frameId);
      window.clearTimeout(this.frameId);
    }
    this.resizeObserver?.disconnect();

    if (this.scene) {
      this.scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.Points) {
          obj.geometry?.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach(m => m.dispose());
          } else {
            obj.material?.dispose();
          }
        }
      });
    }

    this.proceduralTextures.forEach(tex => tex.dispose());
    this.envTexture?.dispose();
    this.renderer?.dispose();
    if (this.renderer?.domElement?.parentElement) {
      this.renderer.domElement.parentElement.removeChild(this.renderer.domElement);
    }
  }
}
