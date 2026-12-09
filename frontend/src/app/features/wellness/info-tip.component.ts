import { Component, input } from '@angular/core';

let next = 0;

/**
 * "ⓘ" junto a una cifra: al tocarlo explica qué es y cómo se cuenta. Usa el popover del navegador
 * (se cierra al tocar fuera o con Esc).
 */
@Component({
  selector: 'oh-info',
  template: `
    <button
      type="button"
      class="i"
      [attr.popovertarget]="id"
      [attr.aria-label]="label()"
      [title]="label()"
    >
      ⓘ
    </button>
    <span [id]="id" popover class="tip">
      <strong>{{ label() }}</strong>
      {{ text() }}
    </span>
  `,
  styles: `
    :host {
      display: inline-flex;
      vertical-align: middle;
    }
    .i {
      display: inline-grid;
      place-items: center;
      width: 24px;
      height: 24px;
      margin: -4px 0;
      padding: 0;
      border: 0;
      border-radius: 50%;
      background: transparent;
      color: var(--oh-text-muted);
      font: inherit;
      font-size: 0.9375rem;
      cursor: pointer;
    }
    .i:hover,
    .i:focus-visible {
      color: var(--oh-primary);
    }
    .i:focus-visible {
      outline: 2px solid var(--oh-primary);
    }
    .tip {
      max-width: min(340px, 88vw);
      padding: 14px 16px;
      border: 1px solid var(--oh-border);
      border-radius: var(--oh-radius);
      background: var(--oh-surface);
      color: var(--oh-text);
      box-shadow: 0 8px 28px rgb(0 0 0 / 0.2);
      font-size: 0.875rem;
      line-height: 1.45;
      text-align: left;

      strong {
        display: block;
        margin-bottom: 4px;
      }
    }
    .tip::backdrop {
      background: rgb(0 0 0 / 0.15);
    }
  `,
})
export class InfoTipComponent {
  /** Qué es (título y nombre del botón) */
  readonly label = input.required<string>();
  /** La explicación */
  readonly text = input.required<string>();
  protected readonly id = `oh-info-${++next}`;
}
