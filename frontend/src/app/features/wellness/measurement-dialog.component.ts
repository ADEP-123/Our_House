import {
  Component,
  ElementRef,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { toApiError } from '../../core/api/api-error';
import { I18n, TranslationKey } from '../../core/i18n/i18n.service';
import { TPipe } from '../../core/i18n/t.pipe';
import { ConfirmService } from '../../shared/confirm.service';
import { openModal } from '../../shared/modal';
import { ToastService } from '../../shared/toast.service';
import { navyBodyFat, type Sex } from './fitness-calc';
import {
  decimalForInput,
  lengthIn,
  lengthUnit,
  parseDecimal,
  toCm,
  toKg,
  weightIn,
  weightUnit,
} from './units';
import { FitnessMe, Measurement, Units } from './wellness.models';
import { WellnessService } from './wellness.service';

type Field = 'weight' | 'fat' | 'waist' | 'neck' | 'hip' | 'arm' | 'thigh';
const TAPE: { field: Field; label: TranslationKey }[] = [
  { field: 'waist', label: 'wellness.body.waist' },
  { field: 'neck', label: 'wellness.body.neck' },
  { field: 'hip', label: 'wellness.body.hip' },
  { field: 'arm', label: 'wellness.body.arm' },
  { field: 'thigh', label: 'wellness.body.thigh' },
];
const EMPTY: Record<Field, string> = {
  weight: '',
  fat: '',
  waist: '',
  neck: '',
  hip: '',
  arm: '',
  thigh: '',
};

/**
 * Registrar o editar las medidas de un día: peso, % de grasa y medidas con cinta (todo opcional,
 * al menos una). Si ese día ya tiene medidas, se editan esas. Muestra el % de grasa estimado al escribir.
 */
@Component({
  selector: 'oh-measurement-dialog',
  imports: [TPipe],
  template: `
    <dialog #dialog aria-labelledby="measure-title">
      <form (submit)="$event.preventDefault(); save()" novalidate>
        <h2 id="measure-title">
          @if (editing(); as m) {
            {{ 'wellness.measure.editTitle' | t: { date: dateLabel(m.date) } }}
          } @else {
            {{ 'wellness.measure.title' | t }}
          }
        </h2>

        <div class="row">
          <div class="oh-field">
            <label for="measure-weight">{{ 'wellness.measure.weight' | t }} ({{ wUnit() }})</label>
            <input
              #weightInput
              id="measure-weight"
              class="oh-input big"
              inputmode="decimal"
              autocomplete="off"
              [value]="values().weight"
              (input)="set('weight', $event)"
            />
          </div>
          <div class="oh-field">
            <label for="measure-date">{{ 'wellness.measure.date' | t }}</label>
            <input
              id="measure-date"
              class="oh-input"
              type="date"
              [max]="today()"
              [value]="date()"
              (change)="changeDate($any($event.target).value)"
            />
          </div>
        </div>
        @if (switched()) {
          <p class="oh-hint" role="status">{{ 'wellness.measure.existing' | t }}</p>
        }

        <div class="oh-field">
          <label for="measure-fat">{{ 'wellness.measure.fat' | t }}</label>
          <input
            id="measure-fat"
            class="oh-input short"
            inputmode="decimal"
            autocomplete="off"
            aria-describedby="measure-fat-hint"
            [value]="values().fat"
            (input)="set('fat', $event)"
          />
          <p id="measure-fat-hint" class="oh-hint">{{ 'wellness.measure.fatHint' | t }}</p>
        </div>

        <fieldset>
          <legend>{{ 'wellness.measure.tape' | t }}</legend>
          <p class="oh-hint">{{ 'wellness.measure.tapeHint' | t }}</p>
          <div class="tape">
            @for (t of tape; track t.field) {
              <div class="oh-field">
                <label [for]="'measure-' + t.field">{{ t.label | t }} ({{ lUnit() }})</label>
                <input
                  [id]="'measure-' + t.field"
                  class="oh-input"
                  inputmode="decimal"
                  autocomplete="off"
                  [value]="values()[t.field]"
                  (input)="set(t.field, $event)"
                />
              </div>
            }
          </div>
          @if (estimate(); as pct) {
            <p class="estimate" role="status">
              {{ 'wellness.measure.estimate' | t: { pct: pctLabel(pct) } }}
            </p>
          }
        </fieldset>

        <div class="oh-field">
          <label for="measure-note">{{ 'wellness.measure.note' | t }}</label>
          <input
            id="measure-note"
            class="oh-input"
            maxlength="200"
            autocomplete="off"
            [value]="note()"
            (input)="note.set($any($event.target).value)"
          />
        </div>

        @if (error(); as e) {
          <p class="oh-alert is-error" role="alert">{{ e }}</p>
        }
        <div class="actions">
          @if (editing()) {
            <button
              type="button"
              class="oh-btn oh-btn--text danger"
              (click)="remove()"
              [disabled]="busy()"
            >
              {{ 'wellness.measure.delete' | t }}
            </button>
          }
          <span class="spacer"></span>
          <button type="button" class="oh-btn oh-btn--text" (click)="close()">
            {{ 'wellness.measure.cancel' | t }}
          </button>
          <button type="submit" class="oh-btn oh-btn--filled" [disabled]="busy()">
            {{ 'wellness.measure.save' | t }}
          </button>
        </div>
      </form>
    </dialog>
  `,
  styleUrl: './measurement-dialog.component.scss',
})
export class MeasurementDialogComponent {
  readonly units = input.required<Units>();
  readonly sex = input.required<Sex>();
  readonly heightCm = input.required<number>();
  readonly measurements = input.required<Measurement[]>();
  readonly today = input.required<string>();
  readonly saved = output<FitnessMe>();

  private readonly service = inject(WellnessService);
  private readonly i18n = inject(I18n);
  private readonly confirm = inject(ConfirmService);
  private readonly toast = inject(ToastService);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly weightInput = viewChild<ElementRef<HTMLInputElement>>('weightInput');

  protected readonly tape = TAPE;
  protected readonly values = signal<Record<Field, string>>(EMPTY);
  protected readonly date = signal('');
  protected readonly note = signal('');
  protected readonly editing = signal<Measurement | null>(null);
  /** Se eligió una fecha que ya tenía medidas: ahora se editan esas */
  protected readonly switched = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);

  protected readonly wUnit = computed(() => weightUnit(this.units()));
  protected readonly lUnit = computed(() => lengthUnit(this.units()));

  private readonly cm = (field: Field) => {
    const n = parseDecimal(this.values()[field]);
    return n === null ? null : toCm(n, this.units());
  };

  protected readonly estimate = computed(() =>
    this.values().fat.trim()
      ? null
      : navyBodyFat(this.sex(), this.heightCm(), this.cm('waist'), this.cm('neck'), this.cm('hip')),
  );

  /** existing: editar esas medidas; si no, nuevas para hoy (o las de hoy si ya hay) */
  open(existing: Measurement | null = null): void {
    const target = existing ?? this.measurements().find((m) => m.date === this.today()) ?? null;
    this.load(target, target?.date ?? this.today());
    this.switched.set(false);
    this.error.set(null);
    openModal(this.dialog().nativeElement);
    this.weightInput()?.nativeElement.focus();
  }

  close(): void {
    this.dialog().nativeElement.close();
  }

  protected set(field: Field, event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.values.update((v) => ({ ...v, [field]: value }));
  }

  protected changeDate(date: string): void {
    const other = this.measurements().find((m) => m.date === date && m.id !== this.editing()?.id);
    if (other) {
      this.load(other, date);
      this.switched.set(true);
    } else {
      this.date.set(date);
      this.switched.set(false);
    }
  }

  private load(m: Measurement | null, date: string): void {
    const locale = this.i18n.locale();
    const u = this.units();
    const len = (cm: number | null) => decimalForInput(cm == null ? null : lengthIn(cm, u), locale);
    this.editing.set(m);
    this.date.set(date);
    this.note.set(m?.note ?? '');
    this.values.set(
      m
        ? {
            weight: decimalForInput(m.weightKg == null ? null : weightIn(m.weightKg, u), locale),
            fat: decimalForInput(m.bodyFatPct, locale),
            waist: len(m.waistCm),
            neck: len(m.neckCm),
            hip: len(m.hipCm),
            arm: len(m.armCm),
            thigh: len(m.thighCm),
          }
        : EMPTY,
    );
  }

  protected async save(): Promise<void> {
    const v = this.values();
    // Un campo escrito que no es un número no se manda vacío: se avisa
    const bad = (Object.keys(v) as Field[]).some(
      (k) => v[k].trim() !== '' && parseDecimal(v[k]) === null,
    );
    if (bad) {
      this.error.set(this.i18n.error('FITNESS_MEASURE_INVALID'));
      return;
    }
    const weight = parseDecimal(v.weight);
    const body = {
      date: this.date(),
      weightKg: weight === null ? null : toKg(weight, this.units()),
      bodyFatPct: parseDecimal(v.fat),
      waistCm: this.cm('waist'),
      neckCm: this.cm('neck'),
      hipCm: this.cm('hip'),
      armCm: this.cm('arm'),
      thighCm: this.cm('thigh'),
      note: this.note().trim() || null,
    };
    this.busy.set(true);
    this.error.set(null);
    try {
      const editing = this.editing();
      const me = editing
        ? await this.service.updateMeasurement(editing.id, body)
        : await this.service.addMeasurement(body);
      this.saved.emit(me);
      this.toast.show(this.i18n.t('wellness.measure.saved'));
      this.close();
    } catch (err) {
      const e = toApiError(err);
      const field = Object.values(e.fields)[0];
      this.error.set(this.i18n.error(field ?? e.code));
    } finally {
      this.busy.set(false);
    }
  }

  protected async remove(): Promise<void> {
    const m = this.editing();
    if (!m) return;
    const ok = await this.confirm.ask({
      title: this.i18n.t('wellness.measure.deleteTitle', { date: this.dateLabel(m.date) }),
      message: this.i18n.t('wellness.measure.deleteBody'),
      confirmLabel: this.i18n.t('wellness.measure.delete'),
      cancelLabel: this.i18n.t('wellness.measure.cancel'),
      danger: true,
    });
    if (!ok) return;
    this.busy.set(true);
    try {
      this.saved.emit(await this.service.deleteMeasurement(m.id));
      this.toast.show(this.i18n.t('wellness.measure.deleted'));
      this.close();
    } catch (err) {
      this.error.set(this.i18n.error(toApiError(err).code));
    } finally {
      this.busy.set(false);
    }
  }

  protected dateLabel(iso: string): string {
    return new Date(`${iso}T12:00:00`).toLocaleDateString(this.i18n.locale(), {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  }

  protected pctLabel(n: number): string {
    return n.toLocaleString(this.i18n.locale(), { maximumFractionDigits: 1 });
  }
}
