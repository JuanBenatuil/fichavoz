/**
 * Consultas inventadas para medir las sugerencias de diagnóstico, cortadas antes de que el médico examine.
 * `espera`: lo que tiene que aparecer entre las sugerencias. Vacío: no hay nada que sugerir.
 * Se escribieron después de cerrar las reglas; una vez que se corrige mirando una, ya no mide sin sesgo.
 */
export const CASOS = {
  hematuriaTaxista: {
    espera: ['cáncer de vejiga'],
    lines:
      'Pase, don Hernán.|Vengo porque oriné sangre, doctor.|¿Cuántas veces?|Tres veces, la semana pasada y ayer.|¿Le dolió?|No me duele nada.|¿Usted fuma?|Fumé hasta los sesenta.|¿A qué se dedica?|Manejo un taxi.',
  },
  torsionAdolescente: {
    espera: ['torsión testicular'],
    lines:
      '¿Qué te pasó, Benjamín?|Me empezó a doler un testículo jugando play, de la nada.|¿Hace cuánto rato?|Como cuatro horas.|¿Se te hinchó?|Sí, y está como más arriba que el otro.|¿Te habían pegado?|No.',
  },
  noduloDuro: {
    espera: ['cáncer de testículo'],
    lines:
      'Cuénteme.|En la ducha me toqué algo raro abajo, en el testículo izquierdo.|¿Cómo es?|Como una piedrecita, dura.|¿Hace cuánto?|Lo noté hace tres semanas.|¿Le molesta?|No, no duele.',
  },
  chorroDebil: {
    espera: ['hiperplasia benigna de próstata'],
    lines:
      '¿En qué lo ayudo, don Luis?|Es que me demoro mucho en orinar.|¿Y cómo sale?|Cortito, a goteras, y quedo con ganas.|¿En la noche se levanta?|Unas cuatro veces.|¿Desde cuándo?|Un par de años, cada vez peor.|¿Edad?|Setenta.',
  },
  psaAlto: {
    espera: ['cáncer de próstata'],
    lines:
      'Me hicieron un chequeo en la empresa y salió algo malo.|Muéstreme, el PSA está en doce.|¿Eso es mucho?|Está alto. ¿Orina bien?|Sí, normal.|¿Le duele algún hueso?|La cadera, hace un mes.',
  },
  piedraConFiebre: {
    espera: ['cólico renal infectado', 'pielonefritis'],
    lines:
      'Doctor, no aguanto el costado izquierdo.|¿Desde cuándo?|Desde la madrugada, me viene por oleadas.|¿Le baja a alguna parte?|Hacia la ingle.|¿Ha tenido fiebre?|Sí, treinta y nueve, y estoy tiritando.|¿Náuseas?|Vomité recién.',
  },
  cistitisJoven: {
    espera: ['cistitis'],
    lines:
      'Hola, Antonia.|Hola, me arde cuando voy al baño.|¿A orinar?|Sí, y voy como veinte veces al día.|¿Desde cuándo?|Desde ayer.|¿Fiebre?|No.|¿Dolor de espalda?|Tampoco.',
  },
  urgencia: {
    espera: ['vejiga hiperactiva'],
    lines:
      'Me da vergüenza, pero no alcanzo a llegar al baño.|¿Le dan ganas de repente?|Sí, de un momento a otro, y se me escapa.|¿Le arde?|No.|¿Y al toser se le escapa?|No, ahí no.|¿Cuántas veces va en el día?|Unas quince.',
  },
  fournier: {
    espera: ['gangrena de Fournier'],
    lines:
      'Mi papá está muy mal, doctor, con fiebre.|¿Qué le duele?|Los testículos, los tiene hinchados y la piel se le puso negra.|¿Desde cuándo?|Partió antes de ayer.|¿Es diabético?|Sí, y no se cuida.',
  },
  parafimosis: {
    espera: ['parafimosis'],
    lines:
      'Me pasó algo feo, doctor.|Cuénteme.|Me eché el cuero para atrás para lavarme y ahora no vuelve.|¿Hace cuánto?|Anoche.|¿Está hinchado?|Sí, la cabeza está enorme y me duele.',
  },
  colgajo: {
    espera: ['varicocele'],
    lines:
      '¿Qué te trae, Felipe?|Me pesa el lado izquierdo, abajo.|¿El testículo?|Sí, sobre todo después del gimnasio.|¿Y acostado?|Se me pasa.|¿Se ve algo?|Unas venas gordas.',
  },
  secrecion: {
    espera: ['infección de transmisión sexual'],
    lines:
      'Doctor, me arde al orinar.|¿Algo más?|Mancho el calzoncillo, me sale como pus.|¿Pareja estable?|No, estuve con alguien hace diez días.|¿Con condón?|No.|¿Fiebre?|No.',
  },
  disfoniaMinero: {
    espera: ['cáncer de laringe'],
    lines:
      'Se me cambió la voz, doctora.|¿Desde cuándo?|Uf, harto, unos cuatro meses.|¿Le duele al tragar?|Me raspa.|¿Fuma?|Dos cajetillas diarias, toda la vida.|¿Ha adelgazado?|Un poco.',
  },
  locutora: {
    espera: ['nódulos de las cuerdas vocales'],
    lines:
      'Trabajo en un call center y me quedo ronca.|¿Todos los días?|A la tarde ya no me sale la voz, y el domingo amanezco bien.|¿Hace cuánto?|Medio año.|¿Fuma?|No, nunca.',
  },
  sorderaRepentina: {
    espera: ['sordera súbita'],
    lines:
      'Ayer estaba viendo tele y de repente se me apagó un oído.|¿Cuál?|El derecho, no escucho nada por ahí.|¿Zumbido?|Sí, constante.|¿Dolor?|No.|¿Resfriado?|Tampoco.',
  },
  acvCerebelo: {
    espera: ['ataque cerebral'],
    lines:
      'Mi mamá amaneció muy mareada.|¿Todo le da vueltas?|Sí, y ve doble, y no puede caminar sola.|¿Escucha bien?|Sí.|¿Qué enfermedades tiene?|Presión alta y una arritmia.',
  },
  vertigoCama: {
    espera: ['vértigo posicional'],
    lines:
      'Doctora, me mareo horrible.|¿Cuándo?|Al acostarme, y cuando me agacho a buscar algo.|¿Cuánto rato?|Cortito, medio minuto, pero me asusta.|¿Pito en el oído?|No.|¿Escucha igual?|Sí.',
  },
  papaCaliente: {
    espera: ['absceso periamigdalino'],
    lines:
      'Hola, Matías, ¿qué tienes?|La garganta, me duele el lado izquierdo no más.|¿Cuántos días?|Seis, y ya tomé amoxicilina.|Abre grande.|No puedo, me duele mucho abrir.|¿Fiebre?|Sí, treinta y ocho y medio.',
  },
  arvejaNariz: {
    espera: ['cuerpo extraño en la nariz'],
    lines:
      'La Emilia tiene un olor muy feo en la nariz.|¿Por los dos lados?|No, solo por el izquierdo, y le sale moco verde.|¿Cuántos años tiene?|Dos y medio.|¿Fiebre?|No, juega normal.',
  },
  oidoDiabetico: {
    espera: ['otitis externa maligna'],
    lines:
      'El dolor de oído no me deja dormir, doctora.|¿Hace cuánto?|Un mes, y me dieron gotas dos veces y nada.|¿Enfermedades?|Diabetes, me pincho insulina.|¿Le sale líquido?|Sí, un poco.|¿Edad?|Setenta y tres.',
  },
  alergia: {
    espera: ['rinitis alérgica'],
    lines:
      'Todas las primaveras es lo mismo, doctora.|¿Qué le pasa?|Estornudo sin parar y me pica la nariz.|¿Los mocos cómo son?|Como agüita.|¿Los ojos?|Me lloran y me pican.|¿Fiebre?|No.',
  },
  ronca: {
    espera: ['apnea del sueño'],
    lines:
      'Me mandó mi señora.|¿Por qué?|Dice que ronco y que me ahogo durmiendo.|¿Amanece cansado?|Muerto, y me quedé dormido manejando.|¿Peso?|Ciento diez kilos.',
  },
  N_receta: {
    espera: [],
    lines:
      'Buenas, doctor.|¿Cómo anda?|Bien, vengo solo a que me renueve la receta.|¿Alguna molestia nueva?|Ninguna, todo igual.|¿Se está tomando los remedios?|Sí, todos los días.',
  },
  N_postvasectomia: {
    espera: [],
    lines:
      'Vengo con el espermiograma, doctor.|A ver, cero espermios. Quedó listo.|Qué bueno.|¿Alguna molestia?|No, nada.|¿Dolor, hinchazón?|No, todo perfecto.',
  },
  N_audiometria: {
    espera: [],
    lines:
      'Me piden una audiometría para entrar a trabajar.|¿Escucha bien?|Sí, impecable.|¿Ha tenido otitis, pitos, mareos?|No, nunca nada.|¿Trabaja con ruido?|Voy a entrar a una bodega.',
  },
  N_controlOido: {
    espera: [],
    lines:
      '¿Cómo siguió ese oído?|Bien, doctora, se me pasó todo.|¿Terminó las gotas?|Sí, los siete días.|¿Dolor?|No, nada.|¿Escucha igual por los dos lados?|Sí, igual.',
  },
}
