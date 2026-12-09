import { Component, ElementRef, OnDestroy, OnInit, output, signal, viewChild } from '@angular/core';
import { TPipe } from '../../../core/i18n/t.pipe';

interface Controls {
  stop(): void;
}

/**
 * Lector de códigos de barras con la cámara trasera. La librería (zxing) se descarga solo al abrirlo y funciona
 * igual en Android y en iPhone. Emite el código una vez (EAN-13, EAN-8, UPC-A o UPC-E) y se detiene.
 */
@Component({
  selector: 'oh-barcode-scanner',
  imports: [TPipe],
  template: `
    @if (state() === 'error') {
      <p class="oh-alert" role="alert">{{ 'wellness.nutrition.cameraError' | t }}</p>
    } @else {
      <div class="frame" [class.on]="state() === 'on'">
        <video #video muted playsinline [attr.aria-label]="'wellness.nutrition.camera' | t"></video>
        <span class="aim" aria-hidden="true"></span>
        @if (state() === 'starting') {
          <p class="hint" role="status">{{ 'wellness.nutrition.cameraStarting' | t }}</p>
        }
      </div>
    }
  `,
  styles: `
    .frame {
      position: relative;
      aspect-ratio: 4 / 3;
      max-height: 50vh;
      overflow: hidden;
      border-radius: var(--oh-radius);
      background: #000;
    }
    video {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    /* Guía horizontal donde poner el código */
    .aim {
      position: absolute;
      inset: 38% 12%;
      border: 2px solid rgb(255 255 255 / 0.85);
      border-radius: 8px;
      box-shadow: 0 0 0 999px rgb(0 0 0 / 0.35);
    }
    .hint {
      position: absolute;
      inset: auto 0 12px;
      margin: 0;
      text-align: center;
      color: #fff;
    }
  `,
})
export class BarcodeScannerComponent implements OnInit, OnDestroy {
  readonly detected = output<string>();
  private readonly video = viewChild<ElementRef<HTMLVideoElement>>('video');
  protected readonly state = signal<'starting' | 'on' | 'error'>('starting');
  private controls: Controls | null = null;
  private done = false;

  async ngOnInit(): Promise<void> {
    try {
      const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([
        import('@zxing/browser'),
        import('@zxing/library'),
      ]);
      const hints = new Map([
        [
          DecodeHintType.POSSIBLE_FORMATS,
          [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E],
        ],
      ]);
      const reader = new BrowserMultiFormatReader(hints);
      const el = this.video()?.nativeElement;
      if (!el || this.done) return;
      this.controls = await reader.decodeFromConstraints(
        { video: { facingMode: 'environment' } },
        el,
        (result) => {
          if (!result || this.done) return;
          this.done = true;
          this.controls?.stop();
          this.detected.emit(result.getText());
        },
      );
      if (this.done) this.controls.stop();
      else this.state.set('on');
    } catch {
      this.state.set('error');
    }
  }

  ngOnDestroy(): void {
    this.done = true;
    this.controls?.stop();
  }
}
