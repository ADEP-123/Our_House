import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { RateStatus } from './finance.models';

export interface RateResult {
  rate: number;
  /** auto: la del día; pending: la última guardada en el dispositivo (sin conexión, sin confirmar) */
  status: Extract<RateStatus, 'auto' | 'pending'>;
  /** Cuándo se obtuvo (para mostrar la fecha y hora de una tasa sin confirmar) */
  at: string;
}

const key = (from: string, to: string) => `oh_rate_${from}_${to}`;

/**
 * Tasas de cambio para la moneda por cuenta. Cada tasa que llega se guarda en el dispositivo:
 * sin conexión se usa la última, marcada como pendiente con su fecha y hora (el servidor la
 * confirma con la del día al volver la conexión).
 */
@Injectable({ providedIn: 'root' })
export class RatesService {
  private readonly http = inject(HttpClient);

  async rate(from: string, to: string, date?: string): Promise<RateResult | null> {
    if (from === to) return { rate: 1, status: 'auto', at: new Date().toISOString() };
    try {
      const params: Record<string, string> = { from, to, ...(date ? { date } : {}) };
      const res = await firstValueFrom(
        this.http.get<{ rate: number | null }>('/api/rates', { params }),
      );
      if (res.rate) {
        const at = new Date().toISOString();
        this.remember(from, to, res.rate, at);
        return { rate: res.rate, status: 'auto', at };
      }
    } catch {
      // sin conexión: la última guardada
    }
    const cached = this.cached(from, to);
    return cached ? { ...cached, status: 'pending' } : null;
  }

  private remember(from: string, to: string, rate: number, at: string): void {
    try {
      localStorage.setItem(key(from, to), JSON.stringify({ rate, at }));
    } catch {
      // almacenamiento no disponible
    }
  }

  cached(from: string, to: string): { rate: number; at: string } | null {
    try {
      const v = JSON.parse(localStorage.getItem(key(from, to)) ?? 'null') as {
        rate: number;
        at: string;
      } | null;
      return v && v.rate > 0 ? v : null;
    } catch {
      return null;
    }
  }
}
