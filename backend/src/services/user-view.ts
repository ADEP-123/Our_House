import type { UserRow } from '../repositories/users.repository.js';

/** Lo que el frontend puede ver del usuario (nunca el hash ni los contadores internos). */
export function toUserView(user: UserRow) {
  return {
    id: user.id,
    email: user.email,
    nickname: user.nickname,
    firstName: user.first_name,
    lastName: user.last_name,
    avatarUrl: user.avatar_url,
    avatarPreset: user.avatar_preset,
    theme: user.theme,
    locale: user.locale,
    timezone: user.timezone,
    notifications: {
      newLists: user.email_new_lists,
      assignments: user.email_assignments,
      reminders: user.email_reminders,
      secretViews: user.email_secret_views,
      finance: user.email_finance,
      scheduled: user.email_scheduled,
    },
    /** Los mismos avisos por push y las horas de silencio (en la zona horaria de la persona) */
    push: {
      newLists: user.push_new_lists,
      assignments: user.push_assignments,
      reminders: user.push_reminders,
      secretViews: user.push_secret_views,
      finance: user.push_finance,
      scheduled: user.push_scheduled,
      quietStart: user.quiet_start,
      quietEnd: user.quiet_end,
    },
    /** Avisos de Bienestar (solo push) y la hora del de entrenamiento */
    wellnessPush: {
      training: user.push_training,
      weigh: user.push_weigh,
      water: user.push_water,
      meals: user.push_meals,
      protein: user.push_protein,
      familyMeals: user.push_family_meals,
      weekSummary: user.push_week_summary,
      celebrations: user.push_celebrations,
      groupCelebrations: user.push_group_celebrations,
      trainingHour: user.training_push_hour,
    },
    /** Modo sin números en Bienestar */
    hideNumbers: user.hide_numbers,
    /** Recordatorios de tareas con fecha: valores por defecto de esta persona */
    reminders: {
      hour: user.reminder_hour,
      startDays: user.reminder_start_days,
      everyDays: user.reminder_every_days,
    },
    /** Ya no mostrar el aviso de conectar Google Calendar al poner una fecha */
    calendarPromptDismissed: user.calendar_prompt_dismissed,
    /** Tutoriales vistos, saltados o a medias */
    tutorials: user.tutorials,
  };
}

export type UserView = ReturnType<typeof toUserView>;
