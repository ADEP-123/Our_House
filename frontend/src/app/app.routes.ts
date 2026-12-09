import { Routes } from '@angular/router';
import { authGuard, guestGuard } from './core/auth/auth.guards';
import { wellnessTexts } from './core/i18n/wellness-texts.guard';
import { AuthLayoutComponent } from './features/auth/auth-layout.component';

// Rutas en español: son las que aparecen en los enlaces de los correos
export const routes: Routes = [
  // La raíz va a /inicio; sin sesión, el authGuard lleva a /ingresar.
  // Debe ir primero: si no, '/' coincide con el marco de acceso vacío de abajo.
  { path: '', pathMatch: 'full', redirectTo: 'inicio' },
  // Públicas, con o sin sesión (Google las pide para la pantalla de permisos)
  { path: 'privacidad', loadComponent: () => import('./features/legal/legal.page').then((m) => m.LegalPage), data: { doc: 'privacy' } },
  { path: 'terminos', loadComponent: () => import('./features/legal/legal.page').then((m) => m.LegalPage), data: { doc: 'terms' } },
  {
    path: '',
    component: AuthLayoutComponent,
    children: [
      {
        path: '',
        canActivateChild: [guestGuard],
        children: [
          { path: 'ingresar', loadComponent: () => import('./features/auth/login.page').then((m) => m.LoginPage) },
          { path: 'registro', loadComponent: () => import('./features/auth/register.page').then((m) => m.RegisterPage) },
          {
            path: 'revisa-tu-correo',
            loadComponent: () => import('./features/auth/check-email.page').then((m) => m.CheckEmailPage),
          },
          {
            path: 'recuperar-contrasena',
            loadComponent: () => import('./features/auth/forgot-password.page').then((m) => m.ForgotPasswordPage),
          },
        ],
      },
      // Enlaces de los correos: funcionan con o sin sesión iniciada
      {
        path: 'verificar-correo',
        loadComponent: () => import('./features/auth/verify-email.page').then((m) => m.VerifyEmailPage),
      },
      {
        path: 'confirmar-correo',
        loadComponent: () => import('./features/auth/confirm-email.page').then((m) => m.ConfirmEmailPage),
      },
      {
        path: 'restablecer-contrasena',
        loadComponent: () => import('./features/auth/reset-password.page').then((m) => m.ResetPasswordPage),
      },
    ],
  },
  {
    path: '',
    canActivate: [authGuard],
    loadComponent: () => import('./features/shell/shell.component').then((m) => m.ShellComponent),
    children: [
      { path: 'inicio', loadComponent: () => import('./features/home/home.page').then((m) => m.HomePage) },
      { path: 'mis-tareas', loadComponent: () => import('./features/tasks/my-tasks.page').then((m) => m.MyTasksPage) },
      { path: 'listas', loadComponent: () => import('./features/lists/lists.page').then((m) => m.ListsPage) },
      { path: 'listas/nueva', loadComponent: () => import('./features/lists/list-edit.page').then((m) => m.ListEditPage) },
      { path: 'listas/:id/editar', loadComponent: () => import('./features/lists/list-edit.page').then((m) => m.ListEditPage) },
      { path: 'listas/:id', loadComponent: () => import('./features/lists/list.page').then((m) => m.ListPage) },
      // Prácticas de los tutoriales: copias de las pantallas que no guardan nada
      { path: 'tutorial/listas', loadComponent: () => import('./features/tutorial/lists-practice.page').then((m) => m.ListsPracticePage) },
      { path: 'tutorial/cuenta', loadComponent: () => import('./features/tutorial/account-practice.page').then((m) => m.AccountPracticePage) },
      { path: 'tutorial/calendario', loadComponent: () => import('./features/tutorial/calendar-practice.page').then((m) => m.CalendarPracticePage) },
      { path: 'finanzas', loadComponent: () => import('./features/finance/finance.page').then((m) => m.FinancePage) },
      {
        path: 'finanzas/categorias',
        loadComponent: () => import('./features/finance/categories.page').then((m) => m.CategoriesPage),
      },
      {
        path: 'finanzas/ahorros',
        loadComponent: () => import('./features/finance/savings.page').then((m) => m.SavingsPage),
      },
      {
        path: 'finanzas/programados',
        loadComponent: () => import('./features/finance/scheduled.page').then((m) => m.ScheduledPage),
      },
      {
        path: 'finanzas/deudas',
        loadComponent: () => import('./features/finance/debts.page').then((m) => m.DebtsPage),
      },
      {
        path: 'finanzas/importar',
        loadComponent: () => import('./features/finance/import.page').then((m) => m.ImportPage),
      },
      {
        path: 'finanzas/cuentas/nueva',
        loadComponent: () => import('./features/finance/account-edit.page').then((m) => m.AccountEditPage),
      },
      {
        path: 'finanzas/cuentas/:id/editar',
        loadComponent: () => import('./features/finance/account-edit.page').then((m) => m.AccountEditPage),
      },
      {
        path: 'bienestar',
        canActivate: [wellnessTexts],
        children: [
          {
            path: '',
            pathMatch: 'full',
            loadComponent: () => import('./features/wellness/wellness.page').then((m) => m.WellnessPage),
          },
          {
            path: 'progreso/logros',
            loadComponent: () => import('./features/wellness/progress/achievements.page').then((m) => m.AchievementsPage),
          },
          {
            path: 'progreso',
            loadComponent: () => import('./features/wellness/progress/progress.page').then((m) => m.ProgressPage),
          },
          {
            path: 'ejercicios',
            loadComponent: () => import('./features/wellness/exercises/exercises.page').then((m) => m.ExercisesPage),
          },
          {
            path: 'ejercicios/nuevo',
            loadComponent: () =>
              import('./features/wellness/exercises/custom-exercise-edit.page').then((m) => m.CustomExerciseEditPage),
          },
          {
            path: 'ejercicios/propio/:customId',
            loadComponent: () =>
              import('./features/wellness/exercises/custom-exercise.page').then((m) => m.CustomExercisePage),
          },
          {
            path: 'ejercicios/propio/:customId/editar',
            loadComponent: () =>
              import('./features/wellness/exercises/custom-exercise-edit.page').then((m) => m.CustomExerciseEditPage),
          },
          {
            path: 'ejercicios/biblioteca/:libId',
            loadComponent: () =>
              import('./features/wellness/exercises/library-exercise.page').then((m) => m.LibraryExercisePage),
          },
          {
            path: 'ejercicios/:id',
            loadComponent: () => import('./features/wellness/exercises/exercise.page').then((m) => m.ExercisePage),
          },
          {
            path: 'entrenamiento',
            loadComponent: () => import('./features/wellness/training/training.page').then((m) => m.TrainingPage),
          },
          {
            path: 'entrenamiento/nuevo',
            loadComponent: () => import('./features/wellness/training/plan-edit.page').then((m) => m.PlanEditPage),
          },
          {
            path: 'entrenamiento/sesion',
            loadComponent: () => import('./features/wellness/training/live-session.page').then((m) => m.LiveSessionPage),
          },
          {
            path: 'entrenamiento/historial',
            loadComponent: () => import('./features/wellness/training/history.page').then((m) => m.HistoryPage),
          },
          {
            path: 'entrenamiento/historial/:sessionId',
            loadComponent: () => import('./features/wellness/training/session-form.page').then((m) => m.SessionFormPage),
          },
          {
            path: 'entrenamiento/registrar',
            loadComponent: () => import('./features/wellness/training/session-form.page').then((m) => m.SessionFormPage),
          },
          {
            path: 'entrenamiento/programas',
            loadComponent: () => import('./features/wellness/training/programs.page').then((m) => m.ProgramsPage),
          },
          {
            path: 'entrenamiento/plan/:planId',
            loadComponent: () => import('./features/wellness/training/plan-edit.page').then((m) => m.PlanEditPage),
          },
          {
            path: 'nutricion',
            pathMatch: 'full',
            loadComponent: () => import('./features/wellness/nutrition/nutrition-day.page').then((m) => m.NutritionDayPage),
          },
          {
            path: 'nutricion/menu',
            loadComponent: () => import('./features/wellness/nutrition/menu.page').then((m) => m.MenuPage),
          },
          {
            path: 'nutricion/ajustes',
            loadComponent: () =>
              import('./features/wellness/nutrition/nutrition-settings.page').then((m) => m.NutritionSettingsPage),
          },
          {
            path: 'nutricion/alimentos',
            loadComponent: () => import('./features/wellness/nutrition/foods.page').then((m) => m.FoodsPage),
          },
          {
            path: 'nutricion/alimentos/nuevo',
            loadComponent: () => import('./features/wellness/nutrition/food-form.page').then((m) => m.FoodFormPage),
          },
          {
            path: 'nutricion/alimentos/buscar',
            loadComponent: () => import('./features/wellness/nutrition/food-search.page').then((m) => m.FoodSearchPage),
          },
          {
            path: 'nutricion/alimentos/generico/:ndb',
            loadComponent: () => import('./features/wellness/nutrition/food.page').then((m) => m.FoodPage),
          },
          {
            path: 'nutricion/alimentos/:foodId',
            loadComponent: () => import('./features/wellness/nutrition/food.page').then((m) => m.FoodPage),
          },
          {
            path: 'nutricion/alimentos/:foodId/editar',
            loadComponent: () => import('./features/wellness/nutrition/food-form.page').then((m) => m.FoodFormPage),
          },
          {
            path: 'nutricion/recetas',
            loadComponent: () => import('./features/wellness/nutrition/recipes.page').then((m) => m.RecipesPage),
          },
          {
            path: 'nutricion/recetas/nueva',
            loadComponent: () => import('./features/wellness/nutrition/recipe-form.page').then((m) => m.RecipeFormPage),
          },
          {
            path: 'nutricion/recetas/:recipeId',
            loadComponent: () => import('./features/wellness/nutrition/recipe.page').then((m) => m.RecipePage),
          },
          {
            path: 'nutricion/recetas/:recipeId/editar',
            loadComponent: () => import('./features/wellness/nutrition/recipe-form.page').then((m) => m.RecipeFormPage),
          },
          {
            path: 'perfil',
            loadComponent: () => import('./features/wellness/profile-edit.page').then((m) => m.ProfileEditPage),
          },
        ],
      },
      {
        path: 'familias',
        loadComponent: () => import('./features/families/families.page').then((m) => m.FamiliesPage),
      },
      {
        path: 'familias/:id',
        loadComponent: () => import('./features/families/family.page').then((m) => m.FamilyPage),
      },
      {
        path: 'familias/:id/bitacora',
        loadComponent: () => import('./features/activity/activity.page').then((m) => m.ActivityPage),
      },
      {
        path: 'apariencia',
        loadComponent: () => import('./features/appearance/appearance.page').then((m) => m.AppearancePage),
      },
      { path: 'perfil', loadComponent: () => import('./features/profile/profile.page').then((m) => m.ProfilePage) },
    ],
  },
  { path: '**', redirectTo: 'inicio' },
];
