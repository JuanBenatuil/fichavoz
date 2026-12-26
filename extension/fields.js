/**
 * Mapa de la ficha. Es lo único que hay que tocar si Philaxmed cambia un rótulo
 * o si se quiere dictar un campo con otra palabra.
 *
 * - `labels`: cómo puede empezar el rótulo del campo en la página (sin tildes ni mayúsculas).
 * - `keywords`: palabras que cambian de campo solo al empezar una frase o después de "campo".
 * - `phrases`: frases tan específicas que cambian de campo en cualquier parte.
 */
export const FIELDS = [
  {
    id: 'motivo',
    name: 'Motivo de la consulta',
    labels: ['motivo de la consulta', 'motivo de consulta', 'motivo consulta'],
    keywords: ['motivo'],
    phrases: ['motivo de la consulta', 'motivo de consulta'],
  },
  {
    id: 'anamnesis',
    name: 'Anamnesis y examen físico',
    labels: ['anamnesis'],
    keywords: [],
    phrases: ['anamnesis'],
  },
  {
    id: 'hipotesis',
    name: 'Hipótesis diagnóstica',
    labels: ['hipotesis diagnostica', 'hipotesis'],
    keywords: ['hipotesis', 'diagnostico'],
    phrases: ['hipotesis diagnostica'],
  },
  {
    id: 'examenes',
    name: 'Exámenes',
    labels: ['examenes'],
    keywords: ['examenes'],
    phrases: [],
  },
  {
    id: 'tratamiento',
    name: 'Tratamiento',
    labels: ['tratamiento'],
    keywords: ['tratamiento'],
    phrases: [],
  },
  {
    id: 'indicaciones',
    name: 'Indicaciones',
    labels: ['indicaciones'],
    keywords: ['indicaciones'],
    phrases: [],
  },
]
