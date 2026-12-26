/**
 * Mapa de la ficha. Es lo único que hay que tocar si Philaxmed cambia un rótulo
 * o si la IA debe buscar otra cosa para un campo.
 *
 * - `labels`: cómo puede empezar el rótulo del campo en la página (sin tildes ni mayúsculas).
 *   Sin rótulos, el dato solo se muestra en el panel para anotarlo a mano.
 * - `questions`: lo que se le pregunta a la IA sobre la conversación. `example` es la respuesta para
 *   la consulta de ejemplo de `ai/organizer.js`; `prefix` se antepone a lo que se escribe.
 * - `kind`: qué se acepta en el campo (ver `ai/check.js`).
 */
export const FIELDS = [
  {
    id: 'motivo',
    name: 'Motivo de la consulta',
    labels: ['motivo de la consulta', 'motivo de consulta', 'motivo consulta'],
    questions: [
      {
        ask: '¿Por qué molestia viene hoy el paciente? Una sola línea corta. No pongas el diagnóstico.',
        example: 'Dolor de oído derecho',
      },
    ],
  },
  {
    id: 'anamnesis',
    name: 'Anamnesis y examen físico',
    labels: ['anamnesis'],
    questions: [
      {
        ask: '¿Qué contó el paciente de su molestia: desde cuándo, qué síntomas, fiebre, hábitos? No pongas antecedentes, alergias, remedios ni lo que dijo el médico.',
        example:
          'Hace tres días\nEmpezó después de ir a la piscina\nSe despierta en la noche por el dolor\nSin fiebre',
      },
      {
        ask: '¿Qué vio el médico al examinar al paciente? Solo los hallazgos.',
        example: 'Conducto derecho rojo e hinchado',
        prefix: 'Examen físico: ',
      },
    ],
  },
  {
    id: 'hipotesis',
    name: 'Hipótesis diagnóstica',
    labels: ['hipotesis diagnostica', 'hipotesis'],
    questions: [{ ask: '¿Qué diagnóstico dijo el médico?', example: 'Otitis externa' }],
  },
  {
    id: 'examenes',
    name: 'Exámenes',
    labels: ['examenes'],
    kind: 'exam',
    questions: [
      {
        ask: '¿Qué exámenes pidió hacer el médico (radiografía, escáner, sangre, audiometría)? Los remedios, lavados y controles no son exámenes.',
        example: 'Audiometría',
      },
    ],
  },
  {
    id: 'tratamiento',
    name: 'Tratamiento',
    labels: ['tratamiento'],
    kind: 'treatment',
    questions: [
      {
        ask: '¿Qué remedios, gotas, espray o lavados recetó hoy el médico? Con la dosis y los días si los dijo. No pongas exámenes ni remedios que el paciente ya tomaba.',
        example: 'Gotas de ciprofloxacino, 4 gotas cada 12 horas por 7 días',
      },
    ],
  },
  {
    id: 'indicaciones',
    name: 'Indicaciones',
    labels: ['indicaciones'],
    questions: [
      {
        ask: '¿Qué cuidados aconsejó el médico y cuándo debe volver? No repitas remedios ni exámenes.',
        example: 'No mojarse el oído\nControl en una semana',
      },
    ],
  },
  {
    id: 'alergias',
    name: 'Alergias',
    labels: [],
    questions: [
      {
        ask: '¿A qué es alérgico el paciente y qué le pasa? Si dijo que no tiene alergias, escríbelo.',
        example: 'Alergia a la dipirona, se hincha',
      },
    ],
  },
  {
    id: 'enfermedades',
    name: 'Enfermedades y cirugías',
    labels: [],
    kind: 'history',
    questions: [
      {
        ask: '¿Qué enfermedades tiene el paciente desde antes y de qué lo han operado? No pongas lo de hoy ni lo de sus familiares.',
        example: 'Asma\nOperación de apendicitis en 2012',
      },
    ],
  },
  {
    id: 'familiares',
    name: 'Antecedentes familiares',
    labels: [],
    questions: [
      { ask: '¿Qué enfermedades tienen o tuvieron sus familiares? Di cuál familiar.', example: 'Papá sordo' },
    ],
  },
  {
    id: 'medicamentos',
    name: 'Medicamentos que toma',
    labels: [],
    kind: 'current',
    questions: [
      {
        ask: '¿Qué remedios toma el paciente todos los días desde antes? No pongas los que dejó ni los que receta hoy el médico.',
        example: 'Salbutamol',
      },
    ],
  },
]
