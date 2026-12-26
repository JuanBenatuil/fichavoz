/**
 * Mapa de la ficha. Es lo único que hay que tocar si Philaxmed cambia un rótulo
 * o si la IA debe buscar otra cosa para un campo.
 *
 * - `labels`: cómo puede empezar el rótulo del campo en la página (sin tildes ni mayúsculas).
 * - `window`: el campo no se escribe directo, sino en la ventana que abre su botón (ver `page/ficha.js`).
 * - `list`: en vez de un cuadro de texto, el campo es una lista de "Información de Carácter Permanente";
 *   es el nombre con que Philaxmed la distingue. Va un dato por línea y cada uno se guarda al instante.
 * - `orders`: va en las órdenes de laboratorio y de imágenes, solo lo que tiene código (ver `page/catalog.js`).
 * - `recipe`: además, lo que es un remedio favorito del médico va a la receta con la dosis que él guardó.
 * - `questions`: lo que se le pregunta a la IA sobre la conversación. `example` es la respuesta para
 *   la consulta de ejemplo de `ai/organizer.js`; `prefix` se antepone a lo que se escribe.
 *   `topic`: es algo de antes, que solo cambia si se vuelve a hablar de eso (ver `ai/changes.js`).
 */
export const FIELDS = [
  {
    id: 'motivo',
    name: 'Motivo de la consulta',
    labels: ['motivo de la consulta', 'motivo de consulta', 'motivo consulta'],
    questions: [
      {
        topic: 'motivo',
        ask: '¿Por qué molestia viene hoy el paciente? Una sola línea corta, con el tiempo si lo dijo. No pongas el diagnóstico.',
        example: 'Dolor de oído derecho hace tres días',
      },
    ],
  },
  {
    id: 'anamnesis',
    name: 'Anamnesis y examen físico',
    labels: ['anamnesis'],
    questions: [
      {
        ask: '¿Qué contó el paciente de su molestia: desde cuándo, qué síntomas, qué la empeora, fiebre? No pongas antecedentes, alergias, remedios ni lo que dijo el médico.',
        example:
          'Hace tres días\nEmpezó después de ir a la piscina\nSe despierta en la noche por el dolor\nSin fiebre',
      },
      {
        topic: 'habitos',
        ask: '¿En qué trabaja el paciente, y fuma, fumaba o toma alcohol?',
        example: 'Trabaja en una construcción\nDejó de fumar hace dos años',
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
    window: 'diagnosis',
    questions: [{ ask: '¿Qué diagnóstico dijo el médico?', example: 'Otitis externa' }],
  },
  {
    id: 'examenes',
    name: 'Exámenes',
    orders: true,
    questions: [
      {
        ask: '¿Qué exámenes pidió hacer el médico (sangre, orina, ecografía, escáner, audiometría)? Los remedios, lavados y controles no son exámenes.',
        example: 'Audiometría',
      },
    ],
  },
  {
    id: 'tratamiento',
    name: 'Tratamiento',
    labels: ['tratamiento'],
    recipe: true,
    questions: [
      {
        ask: '¿Qué remedios, gotas, espray o lavados recetó hoy el médico? Con la dosis y los días si los dijo. Si se corrigió, pon solo lo último. No pongas exámenes ni remedios que el paciente ya tomaba.',
        example: 'Gotas de ciprofloxacino, 4 gotas cada 12 horas por 7 días',
      },
      {
        ask: '¿Qué procedimiento o maniobra le hizo el médico hoy en la consulta?',
        example: 'Aseo de oído',
      },
    ],
  },
  {
    id: 'indicaciones',
    name: 'Indicaciones',
    window: 'indications',
    questions: [
      {
        ask: '¿Qué cuidados aconsejó el médico, qué hay que evitar y cuándo debe volver? No repitas remedios ni exámenes.',
        example: 'No mojarse el oído\nControl en una semana',
      },
    ],
  },
  {
    id: 'alergias',
    name: 'Alergias',
    list: 'allergies',
    questions: [
      {
        topic: 'alergias',
        ask: '¿A qué es alérgico el paciente y qué le pasa? Si dijo que no tiene alergias, escríbelo.',
        example: 'Dipirona, se hincha',
      },
    ],
  },
  {
    id: 'enfermedades',
    name: 'Enfermedades y cirugías',
    list: 'seriousDiseases',
    questions: [
      {
        topic: 'enfermedades',
        ask: '¿Qué enfermedades tiene el paciente desde antes? No pongas lo de hoy ni lo de sus familiares.',
        example: 'Asma',
      },
      {
        topic: 'operaciones',
        ask: '¿De qué han operado al paciente y cuándo?',
        example: 'Apendicitis en 2012',
        prefix: 'Operación: ',
      },
    ],
  },
  {
    id: 'familiares',
    name: 'Antecedentes familiares',
    list: 'familiarDiseases',
    questions: [
      {
        topic: 'familiares',
        ask: '¿Qué enfermedades tienen o tuvieron sus familiares? Escribe familiar: enfermedad. La enfermedad puede estar en la pregunta del médico.',
        example: 'Papá: sordera',
      },
    ],
  },
  {
    id: 'medicamentos',
    name: 'Medicamentos que toma',
    list: 'medicineConsumption',
    questions: [
      {
        topic: 'medicamentos',
        ask: '¿Qué remedios toma o usa el paciente en su casa? Con la dosis. No pongas los que receta hoy el médico.',
        example: 'Salbutamol\nEnalapril de 10',
      },
    ],
  },
]
