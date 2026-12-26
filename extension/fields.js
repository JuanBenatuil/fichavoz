/**
 * Mapa de la ficha. Es lo único que hay que tocar si Philaxmed cambia un rótulo
 * o si la IA debe buscar otra cosa para un campo.
 *
 * - `labels`: cómo puede empezar el rótulo del campo en la página (sin tildes ni mayúsculas).
 * - `window`: el campo no se escribe directo, sino en la ventana que abre su botón (ver `page/ficha.js`).
 * - `list`: en vez de un cuadro de texto, el campo es una lista de "Información de Carácter Permanente";
 *   es el nombre con que Philaxmed la distingue. Va un dato por línea y cada uno se guarda al instante.
 * - `questions`: lo que se le pregunta a la IA sobre la conversación. `example` es la respuesta para
 *   la consulta de ejemplo de `ai/organizer.js`; `prefix` se antepone a lo que se escribe.
 */
export const FIELDS = [
  {
    id: 'motivo',
    name: 'Motivo de la consulta',
    labels: ['motivo de la consulta', 'motivo de consulta', 'motivo consulta'],
    questions: [
      {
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
        ask: '¿En qué trabaja el paciente, y fuma, fumaba o toma alcohol?',
        example: 'Trabaja en una construcción\nDejó de fumar hace dos años',
      },
      {
        ask: '¿Qué vio el médico al examinar al paciente? Solo los hallazgos.',
        example: 'Conducto derecho rojo e hinchado',
        prefix: 'Examen físico: ',
      },
      {
        ask: '¿Cuánto le dura cada vez la molestia, y con qué empieza o empeora?',
        example: 'Le dura todo el día\nEmpeora al masticar',
      },
      {
        ask: '¿Qué síntomas preguntó el médico y el paciente dijo que no tiene?',
        example: 'No tiene fiebre',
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
    labels: ['examenes'],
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
      {
        ask: '¿En qué caso debe ir a urgencia?',
        example: 'Si le da fiebre alta, ir a urgencia',
      },
    ],
  },
  {
    id: 'alergias',
    name: 'Alergias',
    list: 'allergies',
    questions: [
      {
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
        ask: '¿Qué enfermedades tiene el paciente desde antes? No pongas lo de hoy ni lo de sus familiares.',
        example: 'Asma',
      },
      {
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
        ask: '¿Qué remedios toma o usa el paciente en su casa? Con la dosis. No pongas los que receta hoy el médico.',
        example: 'Salbutamol\nEnalapril de 10',
      },
    ],
  },
]
