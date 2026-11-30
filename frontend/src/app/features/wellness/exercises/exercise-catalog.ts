import { DRAWINGS } from './exercise-drawings';
import type { Drawing } from './figure-engine';
import type { EquipmentId, Muscle } from './muscles';

type Text = { es: string; en: string };

export interface Exercise {
  id: string;
  name: Text;
  primary: Muscle[];
  secondary: Muscle[];
  equipment: EquipmentId[];
  level: 'beginner' | 'intermediate';
  /** Pasos (secuencia), en los dos idiomas */
  steps: { es: string[]; en: string[] };
  tip: Text;
  drawing: Drawing;
}

type Entry = Omit<Exercise, 'id' | 'drawing'>;

const E: Record<string, Entry> = {
  // ---------- Peso corporal ----------
  squat: {
    name: { es: 'Sentadilla', en: 'Squat' },
    primary: ['quads', 'glutes'],
    secondary: ['hamstrings', 'adductors'],
    equipment: ['bodyweight'],
    level: 'beginner',
    steps: {
      es: [
        'Párate con los pies al ancho de los hombros y las puntas un poco hacia afuera.',
        'Baja llevando la cadera atrás y las rodillas en la dirección de los pies, con el pecho arriba.',
        'Llega hasta que los muslos queden paralelos al piso y sube empujando con los talones.',
      ],
      en: [
        'Stand with your feet shoulder-width apart and toes slightly out.',
        'Lower by pushing your hips back with your knees tracking over your toes and your chest up.',
        'Go down until your thighs are parallel to the floor, then drive up through your heels.',
      ],
    },
    tip: {
      es: 'No dejes que las rodillas se vayan hacia adentro.',
      en: "Don't let your knees cave in.",
    },
  },
  lunge: {
    name: { es: 'Zancada', en: 'Split squat' },
    primary: ['quads', 'glutes'],
    secondary: ['hamstrings', 'adductors'],
    equipment: ['bodyweight'],
    level: 'beginner',
    steps: {
      es: [
        'Da un paso largo adelante y apóyate en la punta del pie de atrás.',
        'Baja derecho hasta que la rodilla de atrás casi toque el piso.',
        'Sube empujando con el pie de adelante. Haz las repeticiones y cambia de pierna.',
      ],
      en: [
        'Take a long step forward and rest on the ball of your back foot.',
        'Lower straight down until your back knee almost touches the floor.',
        'Push back up through your front foot. Finish your reps, then switch legs.',
      ],
    },
    tip: {
      es: 'El torso va derecho y la rodilla de adelante no pasa mucho de la punta del pie.',
      en: 'Keep your torso upright and your front knee roughly over your foot.',
    },
  },
  bulgarian_split_squat: {
    name: { es: 'Sentadilla búlgara', en: 'Bulgarian split squat' },
    primary: ['quads', 'glutes'],
    secondary: ['hamstrings', 'adductors'],
    equipment: ['bodyweight', 'bench'],
    level: 'intermediate',
    steps: {
      es: [
        'Apoya el empeine del pie de atrás en un banco y adelanta el otro pie.',
        'Baja hasta que el muslo de adelante quede casi paralelo al piso.',
        'Sube empujando con el pie de adelante y cambia de pierna al terminar.',
      ],
      en: [
        'Rest the top of your back foot on a bench and step your other foot forward.',
        'Lower until your front thigh is almost parallel to the floor.',
        'Drive up through your front foot and switch legs when you finish.',
      ],
    },
    tip: {
      es: 'Si te cuesta el equilibrio, aléjate un poco más del banco.',
      en: 'If balance is hard, move your front foot a bit farther from the bench.',
    },
  },
  glute_bridge: {
    name: { es: 'Puente de glúteos', en: 'Glute bridge' },
    primary: ['glutes'],
    secondary: ['hamstrings', 'lower_back'],
    equipment: ['bodyweight'],
    level: 'beginner',
    steps: {
      es: [
        'Acuéstate boca arriba con las rodillas dobladas y los pies apoyados.',
        'Aprieta los glúteos y sube la cadera hasta formar una línea de las rodillas a los hombros.',
        'Sostén un segundo arriba y baja despacio.',
      ],
      en: [
        'Lie on your back with your knees bent and feet flat.',
        'Squeeze your glutes and lift your hips until your knees, hips and shoulders line up.',
        'Hold for a second at the top and lower slowly.',
      ],
    },
    tip: {
      es: 'El esfuerzo va en los glúteos, no arquees la espalda baja.',
      en: 'Work from your glutes and avoid arching your lower back.',
    },
  },
  push_up: {
    name: { es: 'Flexión de brazos', en: 'Push-up' },
    primary: ['chest', 'triceps'],
    secondary: ['shoulders', 'abs'],
    equipment: ['bodyweight'],
    level: 'beginner',
    steps: {
      es: [
        'Apoya las manos un poco más abiertas que los hombros y estira el cuerpo en línea recta.',
        'Baja el pecho hacia el piso doblando los codos hacia atrás.',
        'Empuja el piso hasta estirar los brazos sin perder la línea del cuerpo.',
      ],
      en: [
        'Place your hands slightly wider than your shoulders and keep your body in a straight line.',
        'Lower your chest toward the floor, bending your elbows back.',
        'Push the floor away until your arms are straight, keeping the line.',
      ],
    },
    tip: {
      es: 'Si aún no puedes, apoya las rodillas en el piso.',
      en: 'If it is too hard for now, do them from your knees.',
    },
  },
  bench_dip: {
    name: { es: 'Fondos en banco', en: 'Bench dip' },
    primary: ['triceps'],
    secondary: ['chest', 'shoulders'],
    equipment: ['bodyweight', 'bench'],
    level: 'beginner',
    steps: {
      es: [
        'Apoya las manos en el borde de un banco detrás de ti, con las piernas estiradas adelante.',
        'Baja doblando los codos hacia atrás hasta que formen unos 90 grados.',
        'Sube estirando los brazos.',
      ],
      en: [
        'Place your hands on the edge of a bench behind you with your legs straight out.',
        'Lower by bending your elbows back to about 90 degrees.',
        'Press back up until your arms are straight.',
      ],
    },
    tip: {
      es: 'Mantén la espalda cerca del banco y los hombros lejos de las orejas.',
      en: 'Keep your back close to the bench and your shoulders away from your ears.',
    },
  },
  plank: {
    name: { es: 'Plancha', en: 'Plank' },
    primary: ['abs'],
    secondary: ['obliques', 'shoulders', 'lower_back'],
    equipment: ['bodyweight'],
    level: 'beginner',
    steps: {
      es: [
        'Apoya los antebrazos con los codos debajo de los hombros.',
        'Estira las piernas y apoya las puntas de los pies.',
        'Aprieta abdomen y glúteos y sostén la posición respirando normal.',
      ],
      en: [
        'Rest on your forearms with your elbows under your shoulders.',
        'Straighten your legs and rest on your toes.',
        'Brace your abs and glutes and hold, breathing normally.',
      ],
    },
    tip: {
      es: 'Que la cadera no se hunda ni quede muy alta.',
      en: "Don't let your hips sag or pike up.",
    },
  },
  crunch: {
    name: { es: 'Abdominal', en: 'Crunch' },
    primary: ['abs'],
    secondary: ['obliques'],
    equipment: ['bodyweight'],
    level: 'beginner',
    steps: {
      es: [
        'Acuéstate boca arriba con las rodillas dobladas.',
        'Sube los hombros del piso apretando el abdomen.',
        'Baja despacio sin descansar del todo.',
      ],
      en: [
        'Lie on your back with your knees bent.',
        'Lift your shoulders off the floor by tightening your abs.',
        'Lower slowly without fully resting.',
      ],
    },
    tip: {
      es: 'No jales el cuello con las manos.',
      en: "Don't pull on your neck with your hands.",
    },
  },
  leg_raise: {
    name: { es: 'Elevación de piernas', en: 'Lying leg raise' },
    primary: ['abs'],
    secondary: ['obliques'],
    equipment: ['bodyweight'],
    level: 'intermediate',
    steps: {
      es: [
        'Acuéstate boca arriba con las piernas estiradas y los brazos a los lados.',
        'Sube las piernas juntas hasta que apunten al techo.',
        'Bájalas despacio sin que la espalda baja se despegue del piso.',
      ],
      en: [
        'Lie on your back with your legs straight and arms by your sides.',
        'Raise your legs together until they point at the ceiling.',
        'Lower them slowly without your lower back lifting off the floor.',
      ],
    },
    tip: {
      es: 'Si la espalda se arquea, dobla un poco las rodillas.',
      en: 'If your back arches, bend your knees a little.',
    },
  },
  superman: {
    name: { es: 'Superman', en: 'Superman' },
    primary: ['lower_back'],
    secondary: ['glutes', 'shoulders'],
    equipment: ['bodyweight'],
    level: 'beginner',
    steps: {
      es: [
        'Acuéstate boca abajo con los brazos estirados adelante.',
        'Sube a la vez brazos, pecho y piernas unos centímetros.',
        'Sostén dos segundos y baja despacio.',
      ],
      en: [
        'Lie face down with your arms stretched out in front.',
        'Lift your arms, chest and legs a few inches at the same time.',
        'Hold for two seconds and lower slowly.',
      ],
    },
    tip: {
      es: 'Mira al piso para no forzar el cuello.',
      en: 'Look at the floor to keep your neck relaxed.',
    },
  },
  calf_raise: {
    name: { es: 'Elevación de talones', en: 'Calf raise' },
    primary: ['calves'],
    secondary: [],
    equipment: ['bodyweight'],
    level: 'beginner',
    steps: {
      es: [
        'Párate derecho con los pies al ancho de la cadera.',
        'Sube en puntas de pie lo más alto que puedas.',
        'Baja los talones despacio.',
      ],
      en: [
        'Stand tall with your feet hip-width apart.',
        'Rise onto your toes as high as you can.',
        'Lower your heels slowly.',
      ],
    },
    tip: {
      es: 'Apóyate en una pared si necesitas equilibrio.',
      en: 'Hold a wall if you need balance.',
    },
  },
  mountain_climber: {
    name: { es: 'Escaladores', en: 'Mountain climber' },
    primary: ['abs'],
    secondary: ['shoulders', 'quads'],
    equipment: ['bodyweight'],
    level: 'beginner',
    steps: {
      es: [
        'Ponte en posición de flexión con los brazos estirados.',
        'Lleva una rodilla hacia el pecho.',
        'Vuelve y cambia de pierna a buen ritmo.',
      ],
      en: [
        'Get into a push-up position with your arms straight.',
        'Drive one knee toward your chest.',
        'Return it and switch legs at a steady pace.',
      ],
    },
    tip: {
      es: 'Las manos quedan debajo de los hombros todo el tiempo.',
      en: 'Keep your hands under your shoulders the whole time.',
    },
  },
  pull_up: {
    name: { es: 'Dominada', en: 'Pull-up' },
    primary: ['lats', 'biceps'],
    secondary: ['traps', 'forearms'],
    equipment: ['bodyweight', 'pullup_bar'],
    level: 'intermediate',
    steps: {
      es: [
        'Cuélgate de la barra con las manos un poco más abiertas que los hombros.',
        'Sube llevando los codos hacia abajo hasta que la barbilla pase la barra.',
        'Baja controlado hasta estirar los brazos.',
      ],
      en: [
        'Hang from the bar with your hands slightly wider than your shoulders.',
        'Pull up by driving your elbows down until your chin clears the bar.',
        'Lower under control until your arms are straight.',
      ],
    },
    tip: {
      es: 'Si aún no puedes, usa una banda elástica o baja despacio desde arriba.',
      en: 'If you cannot do one yet, use a band or lower slowly from the top.',
    },
  },
  jumping_jack: {
    name: { es: 'Saltos de tijera', en: 'Jumping jack' },
    primary: ['calves', 'shoulders'],
    secondary: ['quads', 'adductors'],
    equipment: ['bodyweight'],
    level: 'beginner',
    steps: {
      es: [
        'Párate con los pies juntos y los brazos a los lados.',
        'Salta abriendo las piernas y subiendo los brazos sobre la cabeza.',
        'Salta de nuevo para volver al inicio.',
      ],
      en: [
        'Stand with your feet together and arms by your sides.',
        'Jump your feet out while raising your arms overhead.',
        'Jump back to the start.',
      ],
    },
    tip: {
      es: 'Cae suave sobre la punta de los pies.',
      en: 'Land softly on the balls of your feet.',
    },
  },
  lateral_lunge: {
    name: { es: 'Zancada lateral', en: 'Lateral lunge' },
    primary: ['adductors', 'quads'],
    secondary: ['glutes'],
    equipment: ['bodyweight'],
    level: 'beginner',
    steps: {
      es: [
        'Párate con los pies bien separados.',
        'Baja hacia un lado doblando esa rodilla y dejando la otra pierna estirada.',
        'Vuelve al centro y repite hacia el otro lado.',
      ],
      en: [
        'Stand with your feet wide apart.',
        'Shift to one side, bending that knee and keeping the other leg straight.',
        'Return to center and repeat on the other side.',
      ],
    },
    tip: {
      es: 'Los dos pies quedan apoyados y apuntando adelante.',
      en: 'Keep both feet flat and pointing forward.',
    },
  },
  sumo_squat: {
    name: { es: 'Sentadilla sumo con mancuerna', en: 'Dumbbell sumo squat' },
    primary: ['adductors', 'glutes'],
    secondary: ['quads'],
    equipment: ['dumbbell'],
    level: 'beginner',
    steps: {
      es: [
        'Párate con los pies muy abiertos y las puntas hacia afuera, sosteniendo una mancuerna entre las piernas.',
        'Baja derecho llevando las rodillas hacia afuera.',
        'Sube apretando glúteos y la cara interna de los muslos.',
      ],
      en: [
        'Stand with a wide stance, toes turned out, holding a dumbbell between your legs.',
        'Lower straight down, pushing your knees out.',
        'Stand up by squeezing your glutes and inner thighs.',
      ],
    },
    tip: {
      es: 'El torso queda casi vertical durante todo el movimiento.',
      en: 'Keep your torso nearly upright throughout.',
    },
  },

  // ---------- Mancuernas ----------
  dumbbell_curl: {
    name: { es: 'Curl de bíceps con mancuernas', en: 'Dumbbell curl' },
    primary: ['biceps'],
    secondary: ['forearms'],
    equipment: ['dumbbell'],
    level: 'beginner',
    steps: {
      es: [
        'Párate con una mancuerna en cada mano, los brazos estirados y las palmas hacia adelante.',
        'Sube las mancuernas doblando los codos, sin moverlos de los costados.',
        'Baja despacio hasta estirar los brazos.',
      ],
      en: [
        'Stand holding a dumbbell in each hand, arms straight, palms forward.',
        'Curl the weights up by bending your elbows, keeping them at your sides.',
        'Lower slowly until your arms are straight.',
      ],
    },
    tip: {
      es: 'No balancees el cuerpo para subir el peso.',
      en: "Don't swing your body to lift the weight.",
    },
  },
  dumbbell_shoulder_press: {
    name: { es: 'Press de hombros con mancuernas', en: 'Dumbbell shoulder press' },
    primary: ['shoulders'],
    secondary: ['triceps', 'traps'],
    equipment: ['dumbbell'],
    level: 'beginner',
    steps: {
      es: [
        'Sostén las mancuernas a la altura de los hombros, con los codos abajo y afuera.',
        'Empuja hacia arriba hasta estirar los brazos.',
        'Baja controlado a la altura de los hombros.',
      ],
      en: [
        'Hold the dumbbells at shoulder height with your elbows down and out.',
        'Press up until your arms are straight.',
        'Lower under control back to shoulder height.',
      ],
    },
    tip: {
      es: 'Aprieta el abdomen para no arquear la espalda.',
      en: 'Brace your abs so your back does not arch.',
    },
  },
  lateral_raise: {
    name: { es: 'Elevaciones laterales', en: 'Lateral raise' },
    primary: ['shoulders'],
    secondary: ['traps'],
    equipment: ['dumbbell'],
    level: 'beginner',
    steps: {
      es: [
        'Párate con una mancuerna en cada mano a los lados.',
        'Sube los brazos hacia los lados hasta la altura de los hombros, con los codos un poco doblados.',
        'Baja despacio.',
      ],
      en: [
        'Stand holding a dumbbell in each hand at your sides.',
        'Raise your arms out to the sides to shoulder height, elbows slightly bent.',
        'Lower slowly.',
      ],
    },
    tip: {
      es: 'Usa poco peso: aquí manda la técnica.',
      en: 'Use a light weight: technique matters most here.',
    },
  },
  dumbbell_row: {
    name: { es: 'Remo con mancuernas', en: 'Dumbbell row' },
    primary: ['lats'],
    secondary: ['biceps', 'traps', 'lower_back'],
    equipment: ['dumbbell'],
    level: 'beginner',
    steps: {
      es: [
        'Inclina el torso adelante con la espalda recta y las rodillas un poco dobladas.',
        'Lleva las mancuernas hacia la cadera, con los codos pegados al cuerpo.',
        'Baja despacio hasta estirar los brazos.',
      ],
      en: [
        'Hinge forward with a flat back and slightly bent knees.',
        'Pull the dumbbells toward your hips, elbows close to your body.',
        'Lower slowly until your arms are straight.',
      ],
    },
    tip: {
      es: 'Junta los omóplatos al final de cada repetición.',
      en: 'Squeeze your shoulder blades together at the top.',
    },
  },
  dumbbell_bench_press: {
    name: { es: 'Press de banca con mancuernas', en: 'Dumbbell bench press' },
    primary: ['chest'],
    secondary: ['triceps', 'shoulders'],
    equipment: ['dumbbell', 'bench'],
    level: 'beginner',
    steps: {
      es: [
        'Acuéstate en el banco con una mancuerna en cada mano a la altura del pecho.',
        'Empuja hacia arriba hasta estirar los brazos.',
        'Baja controlado hasta que los codos queden un poco debajo del banco.',
      ],
      en: [
        'Lie on the bench holding a dumbbell in each hand at chest level.',
        'Press up until your arms are straight.',
        'Lower under control until your elbows are slightly below the bench.',
      ],
    },
    tip: { es: 'Los pies van firmes en el piso.', en: 'Keep your feet planted on the floor.' },
  },
  overhead_triceps_extension: {
    name: { es: 'Extensión de tríceps sobre la cabeza', en: 'Overhead triceps extension' },
    primary: ['triceps'],
    secondary: [],
    equipment: ['dumbbell'],
    level: 'beginner',
    steps: {
      es: [
        'Sostén una mancuerna con las dos manos sobre la cabeza.',
        'Bájala detrás de la cabeza doblando solo los codos.',
        'Sube estirando los brazos.',
      ],
      en: [
        'Hold one dumbbell with both hands overhead.',
        'Lower it behind your head by bending only your elbows.',
        'Extend your arms back up.',
      ],
    },
    tip: {
      es: 'Los codos apuntan al techo y quedan cerca de la cabeza.',
      en: 'Keep your elbows pointing up and close to your head.',
    },
  },
  triceps_kickback: {
    name: { es: 'Patada de tríceps', en: 'Triceps kickback' },
    primary: ['triceps'],
    secondary: [],
    equipment: ['dumbbell'],
    level: 'beginner',
    steps: {
      es: [
        'Inclina el torso adelante con la espalda recta y el brazo pegado al cuerpo.',
        'Estira el codo llevando la mancuerna hacia atrás.',
        'Vuelve despacio sin mover el brazo.',
      ],
      en: [
        'Hinge forward with a flat back and your upper arm by your side.',
        'Straighten your elbow, moving the dumbbell back.',
        'Return slowly without moving your upper arm.',
      ],
    },
    tip: { es: 'Solo se mueve el antebrazo.', en: 'Only your forearm moves.' },
  },
  goblet_squat: {
    name: { es: 'Sentadilla goblet', en: 'Goblet squat' },
    primary: ['quads', 'glutes'],
    secondary: ['abs', 'adductors'],
    equipment: ['dumbbell'],
    level: 'beginner',
    steps: {
      es: [
        'Sostén una mancuerna vertical frente al pecho.',
        'Baja en sentadilla con el pecho arriba y los codos entre las rodillas.',
        'Sube empujando con los talones.',
      ],
      en: [
        'Hold a dumbbell upright in front of your chest.',
        'Squat down with your chest up and elbows between your knees.',
        'Drive up through your heels.',
      ],
    },
    tip: {
      es: 'Es una buena forma de aprender la sentadilla.',
      en: 'A great way to learn the squat.',
    },
  },
  romanian_deadlift: {
    name: { es: 'Peso muerto rumano', en: 'Romanian deadlift' },
    primary: ['hamstrings', 'glutes'],
    secondary: ['lower_back', 'forearms'],
    equipment: ['dumbbell'],
    level: 'intermediate',
    steps: {
      es: [
        'Párate con las mancuernas frente a los muslos y las rodillas un poco dobladas.',
        'Lleva la cadera atrás bajando las mancuernas cerca de las piernas, con la espalda recta.',
        'Cuando sientas el estiramiento detrás de los muslos, sube empujando la cadera adelante.',
      ],
      en: [
        'Stand holding the dumbbells in front of your thighs, knees slightly bent.',
        'Push your hips back, sliding the weights down close to your legs with a flat back.',
        'When you feel the stretch in your hamstrings, drive your hips forward to stand.',
      ],
    },
    tip: {
      es: 'Las rodillas casi no se mueven: el movimiento sale de la cadera.',
      en: 'Your knees barely move: the motion comes from your hips.',
    },
  },
  shrug: {
    name: { es: 'Encogimiento de hombros', en: 'Dumbbell shrug' },
    primary: ['traps'],
    secondary: ['forearms'],
    equipment: ['dumbbell'],
    level: 'beginner',
    steps: {
      es: [
        'Párate con una mancuerna en cada mano a los lados.',
        'Sube los hombros hacia las orejas.',
        'Sostén un segundo y baja despacio.',
      ],
      en: [
        'Stand holding a dumbbell in each hand at your sides.',
        'Lift your shoulders toward your ears.',
        'Hold for a second and lower slowly.',
      ],
    },
    tip: {
      es: 'Sube derecho, sin girar los hombros.',
      en: 'Lift straight up without rolling your shoulders.',
    },
  },
  wrist_curl: {
    name: { es: 'Curl de muñeca', en: 'Wrist curl' },
    primary: ['forearms'],
    secondary: [],
    equipment: ['dumbbell', 'bench'],
    level: 'beginner',
    steps: {
      es: [
        'Siéntate y apoya el antebrazo en el muslo, con la muñeca fuera de la rodilla y la palma arriba.',
        'Sube la mancuerna doblando solo la muñeca.',
        'Baja despacio.',
      ],
      en: [
        'Sit and rest your forearm on your thigh, wrist past your knee, palm up.',
        'Lift the dumbbell by bending only your wrist.',
        'Lower slowly.',
      ],
    },
    tip: {
      es: 'Movimiento corto y lento; poco peso.',
      en: 'Short, slow movement with a light weight.',
    },
  },
  pullover: {
    name: { es: 'Pullover con mancuerna', en: 'Dumbbell pullover' },
    primary: ['lats', 'chest'],
    secondary: ['triceps'],
    equipment: ['dumbbell', 'bench'],
    level: 'intermediate',
    steps: {
      es: [
        'Acuéstate en el banco sosteniendo una mancuerna con las dos manos sobre el pecho.',
        'Bájala en arco por detrás de la cabeza con los codos un poco doblados.',
        'Vuelve al inicio por el mismo arco.',
      ],
      en: [
        'Lie on the bench holding one dumbbell with both hands above your chest.',
        'Lower it in an arc behind your head with your elbows slightly bent.',
        'Bring it back along the same arc.',
      ],
    },
    tip: {
      es: 'Baja solo hasta donde lo sientas cómodo en los hombros.',
      en: 'Only go as far as is comfortable for your shoulders.',
    },
  },
  side_bend: {
    name: { es: 'Inclinación lateral con mancuerna', en: 'Dumbbell side bend' },
    primary: ['obliques'],
    secondary: ['abs'],
    equipment: ['dumbbell'],
    level: 'beginner',
    steps: {
      es: [
        'Párate con una mancuerna en una mano y la otra mano en la cintura.',
        'Inclínate hacia el lado de la mancuerna sin girar el torso.',
        'Vuelve derecho apretando el costado contrario. Cambia de lado al terminar.',
      ],
      en: [
        'Stand holding a dumbbell in one hand, other hand on your waist.',
        'Bend toward the dumbbell side without twisting.',
        'Return upright using the opposite side. Switch sides when you finish.',
      ],
    },
    tip: {
      es: 'Muévete solo de lado, sin ir adelante ni atrás.',
      en: 'Move only sideways, not forward or back.',
    },
  },

  // ---------- Barra ----------
  back_squat: {
    name: { es: 'Sentadilla con barra', en: 'Barbell back squat' },
    primary: ['quads', 'glutes'],
    secondary: ['hamstrings', 'adductors', 'lower_back'],
    equipment: ['barbell'],
    level: 'intermediate',
    steps: {
      es: [
        'Apoya la barra sobre la parte alta de la espalda, no sobre el cuello.',
        'Baja con el pecho arriba y las rodillas siguiendo los pies.',
        'Sube empujando con todo el pie hasta quedar de pie.',
      ],
      en: [
        'Rest the bar on your upper back, not on your neck.',
        'Squat down with your chest up and knees tracking your toes.',
        'Drive up through your whole foot until you are standing.',
      ],
    },
    tip: { es: 'Usa un rack con topes de seguridad.', en: 'Use a rack with safety bars.' },
  },
  deadlift: {
    name: { es: 'Peso muerto', en: 'Deadlift' },
    primary: ['hamstrings', 'glutes', 'lower_back'],
    secondary: ['quads', 'traps', 'forearms'],
    equipment: ['barbell'],
    level: 'intermediate',
    steps: {
      es: [
        'Párate con la barra sobre la mitad del pie y agárrala con las manos al ancho de los hombros.',
        'Con la espalda recta, empuja el piso con las piernas y sube la barra pegada al cuerpo.',
        'Termina de pie con la cadera adelante y baja por el mismo camino.',
      ],
      en: [
        'Stand with the bar over midfoot and grip it shoulder-width apart.',
        'With a flat back, push the floor away and lift the bar close to your body.',
        'Finish standing tall with your hips through, then lower the same way.',
      ],
    },
    tip: {
      es: 'La espalda nunca se redondea; si pasa, baja el peso.',
      en: 'Never round your back; if it happens, lower the weight.',
    },
  },
  bench_press: {
    name: { es: 'Press de banca', en: 'Bench press' },
    primary: ['chest'],
    secondary: ['triceps', 'shoulders'],
    equipment: ['barbell', 'bench'],
    level: 'intermediate',
    steps: {
      es: [
        'Acuéstate con los ojos debajo de la barra y agárrala un poco más abierto que los hombros.',
        'Baja la barra hasta tocar la parte baja del pecho.',
        'Empuja hacia arriba hasta estirar los brazos.',
      ],
      en: [
        'Lie with your eyes under the bar and grip it slightly wider than your shoulders.',
        'Lower the bar to touch your lower chest.',
        'Press up until your arms are straight.',
      ],
    },
    tip: {
      es: 'Con peso alto, pide a alguien que te asista.',
      en: 'Use a spotter for heavy sets.',
    },
  },
  overhead_press: {
    name: { es: 'Press militar', en: 'Overhead press' },
    primary: ['shoulders'],
    secondary: ['triceps', 'traps', 'abs'],
    equipment: ['barbell'],
    level: 'intermediate',
    steps: {
      es: [
        'Sostén la barra a la altura de la clavícula con las manos al ancho de los hombros.',
        'Empújala derecho hacia arriba, pasando la cabeza.',
        'Bájala controlada a la clavícula.',
      ],
      en: [
        'Hold the bar at collarbone height with a shoulder-width grip.',
        'Press it straight up, moving your head out of the way.',
        'Lower it under control back to your collarbone.',
      ],
    },
    tip: {
      es: 'Aprieta glúteos y abdomen para no arquear la espalda.',
      en: 'Squeeze your glutes and abs so your back does not arch.',
    },
  },
  barbell_row: {
    name: { es: 'Remo con barra', en: 'Barbell row' },
    primary: ['lats'],
    secondary: ['biceps', 'traps', 'lower_back'],
    equipment: ['barbell'],
    level: 'intermediate',
    steps: {
      es: [
        'Inclina el torso adelante con la espalda recta y la barra colgando.',
        'Lleva la barra hacia el ombligo con los codos atrás.',
        'Baja controlado.',
      ],
      en: [
        'Hinge forward with a flat back, letting the bar hang.',
        'Pull the bar toward your belly button, elbows back.',
        'Lower under control.',
      ],
    },
    tip: {
      es: 'El torso no sube con cada repetición.',
      en: "Don't raise your torso with each rep.",
    },
  },
  barbell_curl: {
    name: { es: 'Curl con barra', en: 'Barbell curl' },
    primary: ['biceps'],
    secondary: ['forearms'],
    equipment: ['barbell'],
    level: 'beginner',
    steps: {
      es: [
        'Sostén la barra con las palmas hacia adelante y los brazos estirados.',
        'Súbela doblando los codos, sin moverlos de los costados.',
        'Baja despacio.',
      ],
      en: [
        'Hold the bar with palms forward and arms straight.',
        'Curl it up by bending your elbows, keeping them at your sides.',
        'Lower slowly.',
      ],
    },
    tip: {
      es: 'Sin impulso: si tienes que balancearte, baja el peso.',
      en: 'No momentum: if you have to swing, go lighter.',
    },
  },
  good_morning: {
    name: { es: 'Buenos días con barra', en: 'Good morning' },
    primary: ['hamstrings', 'lower_back'],
    secondary: ['glutes'],
    equipment: ['barbell'],
    level: 'intermediate',
    steps: {
      es: [
        'Apoya la barra sobre la parte alta de la espalda con las rodillas un poco dobladas.',
        'Inclina el torso adelante llevando la cadera atrás, con la espalda recta.',
        'Vuelve a estar de pie empujando la cadera adelante.',
      ],
      en: [
        'Rest the bar on your upper back with your knees slightly bent.',
        'Hinge forward by pushing your hips back with a flat back.',
        'Return to standing by driving your hips forward.',
      ],
    },
    tip: { es: 'Empieza con la barra sola.', en: 'Start with just the bar.' },
  },
  skull_crusher: {
    name: { es: 'Press francés', en: 'Skull crusher' },
    primary: ['triceps'],
    secondary: [],
    equipment: ['barbell', 'bench'],
    level: 'intermediate',
    steps: {
      es: [
        'Acuéstate en el banco con la barra sobre el pecho y los brazos estirados.',
        'Baja la barra hacia la frente doblando solo los codos.',
        'Sube estirando los brazos.',
      ],
      en: [
        'Lie on the bench holding the bar above your chest, arms straight.',
        'Lower the bar toward your forehead by bending only your elbows.',
        'Extend your arms back up.',
      ],
    },
    tip: {
      es: 'Los codos apuntan al techo; no los abras.',
      en: "Keep your elbows pointing up; don't flare them.",
    },
  },
  hip_thrust: {
    name: { es: 'Hip thrust con barra', en: 'Barbell hip thrust' },
    primary: ['glutes'],
    secondary: ['hamstrings', 'quads'],
    equipment: ['barbell', 'bench'],
    level: 'intermediate',
    steps: {
      es: [
        'Apoya la parte alta de la espalda en el banco y la barra sobre la cadera, con los pies en el piso.',
        'Sube la cadera apretando los glúteos hasta que el torso quede horizontal.',
        'Baja controlado.',
      ],
      en: [
        'Rest your upper back on the bench with the bar over your hips and feet on the floor.',
        'Drive your hips up by squeezing your glutes until your torso is level.',
        'Lower under control.',
      ],
    },
    tip: {
      es: 'Usa una almohadilla en la barra para no lastimar la cadera.',
      en: 'Use a pad on the bar to protect your hips.',
    },
  },
  upright_row: {
    name: { es: 'Remo al mentón', en: 'Upright row' },
    primary: ['shoulders', 'traps'],
    secondary: ['biceps'],
    equipment: ['barbell'],
    level: 'intermediate',
    steps: {
      es: [
        'Sostén la barra frente a los muslos con las manos al ancho de los hombros.',
        'Súbela pegada al cuerpo llevando los codos hacia arriba y afuera.',
        'Para a la altura del pecho y baja despacio.',
      ],
      en: [
        'Hold the bar in front of your thighs with a shoulder-width grip.',
        'Lift it close to your body, leading with your elbows up and out.',
        'Stop at chest height and lower slowly.',
      ],
    },
    tip: {
      es: 'No subas más allá del pecho si molestan los hombros.',
      en: 'Stop at chest height if your shoulders feel pinched.',
    },
  },
  incline_bench_press: {
    name: { es: 'Press inclinado con barra', en: 'Incline bench press' },
    primary: ['chest', 'shoulders'],
    secondary: ['triceps'],
    equipment: ['barbell', 'bench'],
    level: 'intermediate',
    steps: {
      es: [
        'Recuéstate en el banco inclinado y agarra la barra un poco más abierto que los hombros.',
        'Baja la barra hasta la parte alta del pecho.',
        'Empuja hacia arriba hasta estirar los brazos.',
      ],
      en: [
        'Lie back on the incline bench and grip the bar slightly wider than your shoulders.',
        'Lower the bar to your upper chest.',
        'Press up until your arms are straight.',
      ],
    },
    tip: {
      es: 'Una inclinación de 30 a 45 grados es suficiente.',
      en: 'An incline of 30 to 45 degrees is enough.',
    },
  },
};

/** Los ejercicios dibujados, en el orden del catálogo */
export const EXERCISES: Exercise[] = Object.entries(E).map(([id, e]) => ({
  ...e,
  id,
  drawing: DRAWINGS[id]!,
}));

export const exerciseById = (id: string) => EXERCISES.find((e) => e.id === id) ?? null;
