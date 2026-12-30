/**
 * Red de seguridad: datos que un modelo chico se salta y que se reconocen por cómo se dicen, como los
 * remedios, las operaciones, el tabaco y el próximo control. Solo copia trozos de lo que se dijo.
 */
import { plain } from './repair.js'
import { CHRONIC, CONDITIONS, EXAMS } from './vocabulary.js'
import {
  answersNo,
  contentOf,
  drugFromStart,
  drugsIn,
  fold,
  guessDrug,
  isFamilyAllergy,
  isUnknownDrug,
  sameWord,
  words,
} from './words.js'

/** Una frase hablada sigue con otra cosa después de esto. */
const CUT =
  /\s(?:y (?!media|medio)|pero |porque |antes |mientras|para |sí |no |doctora?\b|con el |con la |que |le |me |nos )/i
const until = (text) => text.split(CUT)[0].trim()
/** Trozo de la frase original desde donde calza el patrón: `fold` no cambia el largo del texto. */
const from = (line, pattern) => {
  const at = fold(line).search(pattern)
  return at < 0 ? null : line.normalize('NFC').slice(at)
}

/** La voz corta en cada pausa: la dosis puede haber quedado en la frase siguiente. */
export function doseAfter(rest, next = '') {
  if (!/^\S+(?: (?:de )?\d+(?:,\d+)?(?: (?:mg|miligramos))?)?$/.test(rest.trim())) return ''
  const dose = next.match(
    /^(?:(?:una?o?|dos|tres|medi[oa]|\d+) .*?(?:cada|al d[ií]a|veces)|en la (?:mañana|noche)|por \d+ d[ií]as).*?(?= (?:si|l[ao] veo|nos vemos|y) |$)/i,
  )
  return dose ? `, ${dose[0]}` : ''
}

const PRESCRIBED =
  /\b((les?|te) ((voy|iba|vamos) a )?(dar|dejo|dejar|doy|receto|recetar|mando|poner|pongo|indico)|(vas?|puedes?) (a )?(tomar|usar)|tomese|tomate|pon(ga|te)(se)?|(partamos|empecemos|empezamos|partimos)( solo)? con|por (un|una|\d+|dos|tres|cuatro|cinco|seis|siete|ocho|diez|quince) (dias?|semanas?|mes(es)?))\b/
const TAKEN = /\b(tomas?|tomo|uso|usas?|tomando|usando|(?<!\bde )remedios?|medicamentos?)\b/
const STOPPED = /\b(antes|me dieron|tomaba|usaba|deje|(?<!\ble )dejo|sacaron|suspend\w+)\b/

const SURGERY =
  /\b(me (sacaron|operaron)|me (pusieron|instalaron) (un |una )?(stent|marcapasos?|protesis|valvula|malla|cateter|implante|esfinter|placa)|(me hice|me hicieron) (una |la )?(vasectomia|circuncision|litotricia|biopsia|rtu)|(?:(?:una|dos|tres|cuatro|\d) )?cesareas?|operacion de|operad[oa] de)\b/
/** "Mi hijo" no: en una consulta de niños, es el paciente. */
const FAMILY =
  /\bmi (mam[aá]|pap[aá]|madre|padre|herman[oa]|abuel[oa]|t[ií][oa]|prim[oa]) (?:también )?(?:es|era|tiene|tuvo|tenía|murió de|ha tenido|han tenido|sufre de) (?:una? |el |la )?(.+?)(?= y (?:mi|yo) |$)/gi
const FAMILY_CANCER =
  /\bmi (mam[aá]|pap[aá]|madre|padre|herman[oa]|abuel[oa]|t[ií][oa]|prim[oa]),? (?:tuvo |murió )?(?:cáncer )?(?:de|al?) (?:la |el )?(próstata|mama|colon|pulmón|estómago|vejiga|riñón|tiroides|laringe|garganta|hígado|páncreas|útero)/gi
const FIRST_PERSON = /\b(me|tengo|siento|ando|estoy|escucho|vomite|tuve|vi|bote|amanezco)\b/
const FAMILY_FIRST = /^mi \w+ |\bme (operaron|sacaron)\b/
/** Molestias que conviene no perder. El patrón también dice si ya están en la anamnesis. */
const SYMPTOMS = [
  [/me mueve|da(n|r)? vueltas?|doy vuelta|girar/],
  [/vomit/],
  [/pit(o|ito|ido)s?\b|zumb|tinnitus/],
  [/fiebre/],
  [/duele|dolor/],
  [/sangr/],
  [/orin|mear|miccion|chorro|goteo/],
  [/\barde\b|ardor/],
  [/\bvaci/],
  [/erecci|eyacul/],
  [/colico/],
  [/tapad/],
  [/quedo dormid/],
  [/ahog|respirar/],
  [/tos\b|\btoso\b/],
  [/escucho (menos|mal|poco|bien)/],
]
const DENIABLE = [
  [/\bca(id|yo|er)/, 'caídas'],
  [/conocimiento|desmay/, 'pérdida de conocimiento'],
  [/fiebre/, 'fiebre'],
  [/vomit/, 'vómitos'],
  [/nausea/, 'náuseas'],
  [/duele|dolor/, 'dolor'],
  [/sangr.*orin|orin.*sangr/, 'sangre en la orina'],
  [/(?<!orin.*)visto sangre(?!.*orin)/, 'sangre'],
  [/(?<!visto )sangr(?!.*orin)(?<!orin.*)/, 'sangrado'],
  [/\barde\b|ardor/, 'ardor al orinar'],
  [/bajado de peso/, 'baja de peso'],
  [/reflujo|acidez/, 'reflujo'],
]
const CONDITION = new RegExp(`\\b(${CONDITIONS.map(fold).join('|')})\\b`)
const SINCE =
  /desde (?:ayer|anoche)|(?:hace|desde hace) (?:como |unos |unas )?(?:\d+|una?|dos|tres|cuatro|cinco|seis|siete|ocho|diez) (?:d[ií]as?|semanas?|mes(?:es)?|años?)(?!\p{L})/iu
const SINCE_REPLY =
  /(?:desde (?:el|la) \p{L}+ )?(?:como |unos |unas )?(?:\d+|\p{L}+) (?:d[ií]as?|semanas?|mes(?:es)?|años?)(?!\p{L})/iu
const TIME = /\b(dias?|semanas?|mes(es)?|anos?|ayer|anoche)\b/
const KEEP =
  /^(y )?(el|la) \w+ (lo|la) (dejo|suspendo|sigo|saco|paro)\b|\b(tengo que|debo|puedo|hay que) (dejar|suspender|seguir|parar|cortar)\b/
/** Lo que manda es el verbo de la respuesta; un "sí" o un "no" a secas dependen de cómo se preguntó. */
const keepsTaking = (question, reply) => {
  const asksToKeep = /\b(sigo|seguir)\b/.test(question)
  const [, no, pronoun, verb] = reply.match(/\b(no )?(l[oa]s? )?(sig|tom|us|suspend|dej|saqu|par[ae])/) ?? []
  if (!verb) return asksToKeep !== /^no\b/.test(reply)
  const keeps = /sig|tom|us(?!p)/.test(verb)
  if (!no) return keeps
  // "No la deje" niega el verbo. "No, déjela" contesta la pregunta, y se escribe igual cuando la voz no pone la coma.
  if (pronoun) return !keeps
  return !asksToKeep
}
/** El médico lo dice sin que le pregunten: "la aspirina suspéndala hasta el control", "la losartán sigue igual". */
export const STOP_IT =
  /\b(suspend(e|a|es|as|er|amos|emos)(l[oa]s?)?|(deje|corte|corta|saque|pare)l[oa]s?|deje de (tomar|usar)|(vamos a|hay que) (parar|cortar|dejar|sacar|quitar)(l[oa]s?)?|no (l[oa]s? )?(tomes?|uses?|sigas?)( (tomando|usando)(l[oa]s?)?)? mas)\b/
const KEEP_IT =
  /\b(sig(a|ue|al[oa]|uel[oa])|mantenga(l[oa])?|manten(l[oa])?|continue|continua) (igual|tomando|con|como)\b/
const NOT_STOPPED = /\b(no )(?:me )?(?:l[oa]s? )?(?:suspend|dej|cort)/
/** Habla de un remedio sin nombrarlo: "las suspendes", "esa la vamos a parar", "no la deje". */
const UNNAMED = /\b(l[oa]s?|es[ea]s?|es[eao]s? \w+)\b|(suspend|dej|cort|saqu|par)\w*l[oa]s?\b/
export const FORM =
  /\b(gotas?|gotitas?|cremas?|pomadas?|esprays?|sprays?|pastillas?|jarabes?|inhalador|parches?)\b/
/** Cómo lo cuenta el paciente. Con tilde: "la dejé" no es "no la deje". */
const LEFT =
  /(?<!\p{L})(?:me l[oa]s? (?:sac|quit|suspend|cambi)\p{L}+|ya no l[oa]s? (?:tom|us)o|l[oa]s? (?:dejé|suspendí|boté)|dejé de (?:tomar|usar)l[oa]s?)(?!\p{L})/iu
/** "¿Sigo usando los cotonitos?", "¿dejo la del azúcar?": de eso habla la respuesta. */
const ASKED_ABOUT =
  /\b(?:sigo|seguir|dejo|dejar|suspendo|suspender|usando|tomando|uso|tomo)\b.*?\b((?:el|la|los|las|es[ea]s?) .+?)\??$|^y ((?:el|la|los|las) .+?)\??$/
const FAR = 5

const byForm = (lines, form, until) => {
  const kind = form.startsWith('got') ? /\bgot(as|itas?)\b/ : new RegExp(`\\b${form.slice(0, 4)}`)
  const first = lines.findIndex((line, at) => at <= until && kind.test(fold(line)))
  if (first < 0) return null
  return lines
    .slice(first, Math.min(first + 4, until))
    .filter((line) => !isPrescription(line))
    .flatMap(drugsIn)[0]
}
/** De qué remedio habla quien no lo nombra. Si no está claro, `null`: suspender otro sería peor. */
function namedBefore(lines, index, said) {
  const before = lines[index - 1]?.normalize('NFC') ?? ''
  const asked = fold(before).match(ASKED_ABOUT)
  if (asked) {
    const thing = asked[1] ?? asked[2]
    const drug =
      drugsIn(thing)[0] ?? (FORM.test(thing) ? byForm(lines, thing.match(FORM)[0], index - 1) : null)
    const start = fold(before).lastIndexOf(thing)
    return { drug: drug ?? thing, name: drug ?? before.slice(start, start + thing.length) }
  }
  for (let at = index - 1; at >= Math.max(0, index - FAR); at--) {
    const line = fold(lines[at])
    if (isPrescription(line)) return null
    const names = drugsIn(line)
    // Con dos remedios en la frase no se sabe de cuál habla.
    if (names.length) return names.length === 1 ? { drug: names[0], name: names[0] } : null
    const form = line.match(FORM)?.[0]
    const isPlural = /\bl[oa]s\b|l[oa]s$/.test(said)
    if (form && form.endsWith('s') === isPlural) {
      const drug = byForm(lines, form, index)
      return {
        drug: drug ?? form,
        name:
          drug ??
          `${/^(espray|spray|jarabe|inhalador|parche)/.test(form) ? 'el' : 'la'}${isPlural ? 's' : ''} ${form}`,
      }
    }
  }
  return null
}
/** "¿Y el alopurinol?" "Lo sigue igual." */
const KEEP_UNNAMED =
  /\b(l[oa]s? (sig(a|ue|es|as)|manten\w*)|(sig|manten)\w*l[oa]s?)\b(?! (usando|tomando) mas)/
function toldOfUnnamed(lines, index) {
  const said = fold(lines[index]).replace(/[.,;]+$/, '')
  if (/[?]/.test(lines[index]) || drugsIn(said).length || FORM.test(said) || !UNNAMED.test(said)) return []
  if (/\b(me|mi|yo)\b/.test(said.replace(/\bno me l/, 'no l')) || LEFT.test(lines[index])) return []
  const isKept = !STOP_IT.test(said) && KEEP_UNNAMED.test(said)
  const keeps = isKept || NOT_STOPPED.test(said)
  if (!keeps && !STOP_IT.test(said)) return []
  const before = namedBefore(lines, index, said)
  if (!before) return []
  const isDrug = drugsIn(before.drug).length > 0
  // "Suspender los cotonitos" no se dice.
  const stop =
    isDrug || FORM.test(before.drug) || /^(el|la) (de|para)/.test(before.drug) ? 'Suspender' : 'No usar más'
  return [
    {
      drug: before.drug,
      keeps,
      unnamed: true,
      text: `${isKept ? 'Seguir con' : keeps ? 'No suspender' : stop} ${before.name}`,
    },
  ]
}
/** Suspende o mantiene un remedio sin nombrarlo: eso ya se anota entero. */
export const isDecision = (lines, index) => toldOfUnnamed(lines, index).length > 0
/** "La metformina ya me la sacaron", "la dejé hace un mes porque me mareaba". */
function leftAt(lines, index, punctuated = lines) {
  const line = (punctuated[index] ?? '').normalize('NFC')
  const at = line.search(LEFT)
  if (at < 0) return null
  // El que dejó es el que nombró justo antes: "tomo amlodipino, la clopi, ya me la sacaron" no es el amlodipino.
  const said = line.slice(0, at).replace(/[, ]*(?:\bya\b[, ]*)*$/i, '')
  // Sin comas no se sabe dónde termina: vale solo el que va pegado.
  const near = said.includes(',') ? said.split(/, | y /).at(-1) : said.split(' ').slice(-3).join(' ')
  const drug = said.trim() ? drugsIn(near)[0] : drugsIn(line)[0] ? null : namedBefore(lines, index, '')?.drug
  const clause = line.slice(at).replace(/[.,]+$/, '')
  if (drug && drugsIn(drug).length) return { drug, keeps: false, text: `Ya no usa ${drug}: “${clause}”` }
  if (!/^(el|la|los|las|unas?|unos?) /i.test(near) || drugsIn(near).length || !contentOf(near).length)
    return null
  const guess = contentOf(near).map(drugFromStart).find(Boolean)
  return { drug: guess ?? contentOf(near)[0], keeps: false, text: `Refiere: “${near}, ${clause}”` }
}
function toldAt(line) {
  if (/[?]/.test(line)) return []
  // Sin puntuación, cada "la aspirina…" empieza otra orden.
  const parts = line.split(/[.;,]? +(?=(?:el|la) \p{L}+)/iu).reduce((all, part) => {
    if (all.length && !(drugsIn(part.split(' ')[1] ?? '').length && drugsIn(all.at(-1)).length))
      all.push(`${all.pop()} ${part}`)
    else all.push(part)
    return all
  }, [])
  const told = []
  for (const part of parts) {
    const said = fold(part)
    const names = drugsIn(said)
    if (names.length !== 1 || /\b(me|mi|yo)\b/.test(said.replace(/\bno me l/, 'no l'))) continue
    const [, no] = said.match(NOT_STOPPED) ?? []
    if (!no && !STOP_IT.test(said) && !KEEP_IT.test(said)) continue
    const keeps = Boolean(no) || !STOP_IT.test(said)
    const name = part.split(/[^\p{L}]+/u).find((word) => fold(word) === names[0])
    const until = said.match(/\bhasta (?:el (?:proximo )?control|que (?:nos veamos|vuelva))\b/)
    const text = no ? 'No suspender' : keeps ? 'Seguir con' : 'Suspender'
    told.push({
      drug: names[0],
      keeps,
      text: `${text} ${name}${until && !keeps ? ` ${part.slice(until.index, until.index + until[0].length)}` : ''}`,
    })
  }
  return told
}
/** "¿Y el losartán lo sigo?" "No, no lo sigas.": qué remedio, si se sigue tomando, y cómo se escribe. */
function decisionAt(lines, index) {
  const said = fold(lines[index])
  const reply = fold(lines[index + 1] ?? '')
  const drug = KEEP.test(said) && drugsIn(said)[0]
  if (!drug || !/^(si|no|claro)\b|\b(suspend|dej|sig|saqu)/.test(reply)) return null
  const name = lines[index]
    .normalize('NFC')
    .split(/[^\p{L}]+/u)
    .find((word) => fold(word) === drug)
  const keeps = keepsTaking(said, reply)
  const text = !keeps ? 'Suspender' : /\bno\b/.test(reply) ? 'No suspender' : 'Seguir con'
  return { drug, keeps, text: `${text} ${name}` }
}
export const decisionsIn = (lines, punctuated = lines) =>
  lines.flatMap((line, index) => {
    const told = decisionAt(lines, index) ?? leftAt(lines, index, punctuated)
    return told ?? [...toldAt(line.normalize('NFC')), ...toldOfUnnamed(lines, index)]
  })
const DURATION = /\bdura(n)?\b/
const LASTS =
  /(?:unos |como |medio |media |un |una |\d+ |dos |tres |cinco |diez )?(?:segundos?|minutos?|horas?|d[ií]as?)(?: (?:o )?(?:medio|media|un|una|dos|tres|\d+) (?:segundos?|minutos?|horas?))?/i
const HABITS = [/\b(preservativo|condon(es)?)\b/, /\b(trago|copas?|cervezas?|(?<!me )vino|alcohol)\b/]
const QUALITATIVE =
  /(?<!\p{L})(nitritos|urocultivo|orina|cultivo|vih|vdrl|citolog[ií]a|biopsia|helicobacter) (?:me |sali[oó] |salieron |est[aá]n? |fue |dio )*(negativ[oa]s?|positiv[oa]s?|normal(?:es)?)(?!\p{L})|(?<!\p{L})(leucocitos) (?:como |de |a |unos )*(\d+(?: por campo)?)/giu
const HOW_TO_TAKE =
  /^(siempre |tom(a|e|ate|ese)(l[oa]s?)? )?(con (las? )?(comidas?|harta agua|mucha agua|alimentos)|despues de comer|en ayunas)\b/
const SMOKING = /\b(fum\w+|cigarr\w*|tabaco)\b/
const SMOKED = /\b(fumaba|fume|dej[eo])\b/
const NEXT_VISIT =
  /\b(nos vemos|control|controlo|vuelv[ae]s?|venga|ven|[lt][aoe] veo|(?:[lt][aoe] )?quiero ver(?:l[ao]|te)?|volver)\b.*?\b(?:en|dentro de) ((?:\d+|un|una|dos|tres|cuatro|cinco|seis|siete|ocho|diez|quince) (?:dias?|semanas?|mes(?:es)?|anos?))\b/

/** "Yo no [...] clonazepam": dijo que no lo toma, aunque entre medio se haya oído otra cosa. */
export const isRefused = (line, drug) =>
  new RegExp(
    `\\bno(?: (?!solo\\b|pero\\b|ahora\\b|si\\b|acuerdo\\b|se\\b|mas\\b)[a-z]+){0,4} ${drug}\\b`,
  ).test(fold(line))

/** El médico está diciendo qué cree que es, no lo que el paciente ya tenía. */
export const DIAGNOSED =
  /\b(?:descartar|lo mas probable|probablemente|compatible con|esto (?:es|parece))\b.*|^(?:usted )?tiene una? .*/
export const isDiagnosis = (line, text) => {
  const said = /\bmi \w+/.test(fold(line)) ? '' : (fold(line).match(DIAGNOSED)?.[0] ?? '')
  return Boolean(said) && contentOf(text).every((word) => words(said).some((w) => sameWord(word, w)))
}

const LOOSE_VISIT =
  /^(no )?(?:mejor )?(?:en|dentro de) ((?:\d+|un|una|dos|tres|cuatro|cinco|seis|siete|ocho|diez|quince) (?:dias?|semanas?|mes(?:es)?|anos?))\b/

/** Después de negar, nombró algo. */
export const isMixed = (reply) => /\b(si|pero|salvo|excepto|solo|menos)\b/.test(reply)

/** El médico lo está recetando hoy; no es algo que el paciente ya tome. */
export const isPrescription = (line) => PRESCRIBED.test(fold(line)) && !TAKEN.test(fold(line))

/**
 * @param {Record<string, string>} texts lo que ya quedó en cada campo
 * @param {string[]} lines la conversación, ya corregida
 * @returns {{ id: string, answer: string, unsure?: boolean, quote?: boolean }[]} `unsure`: se muestra como duda.
 *   `quote`: son las palabras del paciente
 */
/** De qué se está hablando: la pregunta del médico vale hasta la siguiente. */
const TOPICS = [
  ['taken', /remedios|medicamentos?.*toma|toma (algo|algun)|que toma/],
  ['allergy', /alergic|alergias/],
  ['complaint', /que (l[oa]|te) trae|desde cuando|que (le|te) pas/],
  ['disease', /enfermedad|operacion|operado/],
  ['other', /familia|trabajas?\b|\bfumas?\b|examin|tratamiento|trajo|trajiste|\b(les?|te) (voy|vamos) a/],
]
export const topicsOf = (lines) => {
  let topic = null
  return lines.map((line) => {
    // "Es alérgico a algún medicamento" pregunta por alergias, no por remedios.
    const asked = [...TOPICS].reverse().find(([, pattern]) => pattern.test(fold(line)))
    if (/alergi[ac]/.test(fold(line)) && !/para la alergia/.test(fold(line))) topic = 'allergy'
    else if (asked) [topic] = asked
    return topic
  })
}

/** Desde aquí el médico examina: lo que se dijo antes lo contó el paciente. */
export const EXAM_STARTS =
  /\bcamilla\b|\b(l[oae]|te) (voy a |vamos a )?(examin|revis)|\b(vamos|voy) a (mirar|examinar|revisar|ver)(te|l[oa])?( (el|la|los|las|es[ea]|como) .*)?$|^a ver\b|\bdejeme (ver|mirar|examinar)|^(miremos|veamos|revisemos|examinemos)\b|^abr[ae] (bien )?(grande )?la boca/

const OPERATIONS =
  /\b(hernia|apendic\w+|vesicula|amigdal\w+|cataratas?|prostata|menisco|tabique|varicocele|fimosis)\b.*?\b(?:19|20)\d\d\b/
const SIDE = /\b(rinon|testiculo|oido|lado|costado|ojo) (derech[oa]|izquierd[oa])\b/
/** "Arder, no", "fiebre no": lo negó en la misma frase. */
const DENIED_HERE = [
  [/\b(arde\w*|ardor) no\b/, 'ardor al orinar', /\barde|ardor/],
  [/\bfiebre (no|nada)\b/, 'fiebre', /fiebre/],
  [/\bsangre (no|nada)\b/, 'sangre', /sangre/],
  [/\bdolor (no|nada)\b(?! (mucho|tanto))/, 'dolor', /dolor|duele/],
]
/** Lo que el médico dice en voz alta al examinar: la parte del cuerpo y cómo está. */
const EXAMINED =
  /^(?:y )?(?:(?:el|la|los|las|tiene (?:el|la|los|las|un|una)) )?(pu[ñn]opercusi[oó]n|globo|varicocele|abdomen|testiculos?|prostata|pene|prepucio|escroto|timpanos?|oidos?|conductos?|amigdalas?|faringe|garganta|mucosas?|cornetes?|tabique|cuerdas vocales|laringe|cuello|tiroides|pulmones|nariz)\b/
/** Sin comas, un hallazgo sigue al otro: "abdomen blando testículos normales". */
const BEFORE_ORGAN =
  / (?=(?:abdomen|test[ií]culos?|pr[oó]stata|t[ií]mpanos?|am[ií]gdalas?|faringe|mucosas?|cornetes?|tabique|cuerdas vocales|laringe) )/i
export const FINDING =
  /\b(blando|depresible|sensible|distendido|normal(es)?|san[oa]s?|roj[oa]s?|congestiv[oa]s?|palid[oa]s?|desviad[oa]|inflamad[oa]s?|hinchad[oa]s?|hipertrofic[oa]s?|abombad[oa]s?|perforad[oa]s?|opac[oa]s?|integr[oa]s?|limpi[oa]s?|grandes?|aumentad[oa]s?|gramos|grado|nodulos?|lis[oa]|dur[oa]|moviles|secrecion|liquido|positiv[oa]|negativ[oa])\b/

/** La voz no pone comas: "creatinina orina completa" son dos exámenes. */
export const NEXT_EXAM =
  /(?<!^|[,.(]|(?<!\p{L})(?:con|de|del|una?|y|la|el)) (?=(?:ant[ií]geno|creatinina|orina completa|examen de|urocultivo|ecograf[ií]a|uroflujometr[ií]a|cistoscop[ií]a|hemograma|glicemia|perfil|radiograf[ií]a|audiometr[ií]a|esc[aá]ner|resonancia|pcr|vih|vdrl|tsh|ecotomograf[ií]a|citolog[ií]a)(?!\p{L}))/giu
/** Aquí empieza lo que tiene que hacer el paciente: "urocultivo toma harta agua", "hemograma no fume". */
const INSTRUCTION =
  /(?:^|[ ,]+)(?:(?:y|pero|luego|despues|mientras|tambien),? )?(?:no|tom(?:a|e|ar|ate|ese)(?! de)|beb[ae]|com[ae]|us[ae]|dej[ae]|sig[ae]|sigue|hag[ao]|haz|ven|ponte|evit\w+|descans\w+|repos[ae]|reposo|cuid[ae]\w*|vuelv\w+|volver|veng[ao]|regres[ae]|mant(?:en|ien)\w+|suspend\w+|pong[ao]\w*|aplic\w+|lav(?:a|e|ate|ese)|camin[ae]|llam[ae]\w*|tra(?:e|iga)\w*|recuerd[ae]|acuerdat?e\w*|trat[ae]|nos vemos|control en|(?:te|l[aoe]) (?:veo|espero|dejo|doy|voy|receto|controlo)|si \w+)(?![a-z])/
/** El nombre del examen, sin lo que se indicó a continuación. Vacío si era solo una indicación. */
export function examIn(text) {
  const { index } = fold(text).match(INSTRUCTION) ?? {}
  // "Tome un examen de orina": la orden es el examen mismo.
  if (index === undefined || (!index && EXAMS.test(fold(text)))) return text
  return text.normalize('NFC').slice(0, index).trim()
}
/** Tras una coma, completa al examen anterior: "renal, vesical y prostática", "de orina". */
const COMPLETES = /^(?:(?:y |e )?\p{L}+(?:ic[ao]|al|ar|iv[ao])(?: |$)|(?:con|de|en|sin) )/iu
/** Con comas se sabe dónde termina lo que se pidió: "urocultivo, ándate tranquilo". */
function upToLastExam(line) {
  const pieces = line.split(', ')
  const last = pieces.findLastIndex((piece) => EXAMS.test(fold(piece)))
  if (last < 0) return line
  const end = pieces.findIndex((piece, index) => index > last && !COMPLETES.test(piece))
  return end < 0 ? line : pieces.slice(0, end).join(', ')
}
const RESULT =
  /((?:el |la )?(?:antigeno|psa|creatinina|glicemia|hemoglobina|urocultivo|volumen|proteina c|leucocitos)(?: (?!creatinina|psa|antigeno|glicemia|negativ|positiv)\w+){0,4}?) (?:me )?(?:salio|dio|esta en|estaba en|en|fue|era)(?: en)? (\d+(?:,\d+)?)/

/** Molestias que se dicen de mil formas y se anotan siempre igual. `null` si no aplica. */
const COMPLAINTS = [
  {
    known: /(\d+|dos|tres|cuatro|cinco|seis|siete|ocho) veces/,
    find: ({ said, next }) => {
      if (!/\b(levant|despiert)\w*\b.*\b(orin|mear|bano)/.test(said) || !/\b(me|yo)\b/.test(said)) return null
      const often = `${said} ${next.join(' ')}`.match(
        /(\d+|dos|tres|cuatro|cinco|seis|siete|ocho) veces/,
      )?.[0]
      return often && /noche/.test(`${said} ${next.join(' ')}`)
        ? `Se levanta ${often} a orinar en la noche`
        : null
    },
  },
  {
    known: /chorro|debil/,
    find: ({ said, before }) => {
      if (!/chorro/.test(`${before} ${said}`)) return null
      const now = said.replace(/antes (era|estaba) \w+/, '')
      const kinds = [...now.matchAll(/\b(debil|cortado|entrecortado|fino|delgado|lento|sin fuerza)\b/g)].map(
        ([kind]) => kind.replace('debil', 'débil'),
      )
      return kinds.length ? `Chorro ${[...new Set(kinds)].join(' y ')}` : null
    },
  },
  {
    known: /cuesta empezar|esper|salga/,
    find: ({ said }) =>
      /\b(quedo|esper(o|ar|ando)|demora|cuesta)\b.*\b(salga|salir|empiece|empezar)\b/.test(said)
        ? 'Le cuesta empezar a orinar'
        : null,
  },
  {
    known: /vaci/,
    find: ({ said }) => (/\bno (me )?vaci/.test(said) ? 'Sensación de vaciado incompleto' : null),
  },
  {
    known: /erecci/,
    find: ({ said, before, earlier, line }) => {
      if (!/erecci/.test(`${earlier} ${before} ${said}`) || !/cuesta manten/.test(said)) return null
      return `Le cuesta mantener la erección ${line.match(SINCE)?.[0] ?? ''}`.trim()
    },
  },
  {
    known: /sangr/,
    find: ({ said, line }) => {
      const at = said.match(/\bsangre (?:vi )?((?:una sola|una|dos|tres|\d+) (?:vez|veces)(?: en \w+)?)/)
      return at
        ? `Sangre ${line.normalize('NFC').slice(at.index + at[0].length - at[1].length, at.index + at[0].length)}`
        : null
    },
  },
]

/** De qué color o aspecto sale la orina, dicho como lo dice el paciente. */
const URINE = /\b(orina|pichi)\b.*\b(como (te|coca|cafe|sangre)\b|oscura|roja|rosada|turbia)/
/** "Llevamos un año tratando": buscan un embarazo. */
const TRYING = /\b(llevamos|llevo)\b.*\b(tratando|intentando|buscando)\b/
/** "¿Ha tenido cálculos antes?" "Sí, boté uno el 2019." */
const BEFORE_ASKED = /\b(?:ha tenido|has tenido) (.+?) antes\b/

const BIRTHS = /\bpartos? (normal(es)?|vaginal(es)?)\b|\b(\d+|un|dos|tres|cuatro|cinco) partos\b/

export function rescue(texts, lines, questions = [], punctuated = lines) {
  const topics = topicsOf(lines)
  const found = []
  /** Lo que ya está en la anamnesis, contando lo que se acaba de rescatar. */
  const noted = () =>
    fold(
      [texts.anamnesis, ...found.filter(({ id }) => id === 'anamnesis').map(({ answer }) => answer)].join(
        ' ',
      ),
    )
  /** El médico sigue enumerando exámenes en la frase siguiente. */
  let ordering = false
  const has = (id, word) => words(texts[id] ?? '').some((other) => sameWord(word, other))
  /** La IA anotó "antígeno" y se pidió "antígeno total y libre". */
  const isLonger = (name) =>
    (texts.examenes ?? '')
      .split('. ')
      .map((exam) => fold(exam).replace(/\.$/, ''))
      .some((exam) => exam.length > 4 && exam.length < name.length && fold(name).includes(exam))
  const somewhere = (word) => Object.keys(texts).some((id) => has(id, word))

  lines.forEach((line, index) => {
    const said = fold(line)
    const before = fold(lines[index - 1] ?? '')
    const after = fold(lines[index + 1] ?? '')
    /** La última pregunta, aunque entre medio alguien se haya corregido. */
    const last = lines.findLastIndex((other, at) => at < index && other)
    const question = questions[last] ? fold(lines[last]) : ''

    for (const drug of drugsIn(line)) {
      if (somewhere(drug) || STOPPED.test(said) || /alergic|alergia (a|al)\b/.test(said)) continue
      if (/alergi/.test(before) && !PRESCRIBED.test(said)) continue
      const rest = from(line, new RegExp(`\\b${drug}\\b`))
      const answer = rest && until(rest) + doseAfter(rest, lines[index + 1])
      if (!answer || /^\S+ no$/.test(fold(answer))) continue
      // "No tome aspirina", o "¿toma aspirina?" sin un "sí" después.
      if (new RegExp(`\\b(no|evite?|sin|suspend\\w+)\\b.{0,15}${drug}`).test(said) || isRefused(said, drug))
        continue
      if (/^(y )?(toma|usa) /.test(said) && !/^si\b/.test(after)) continue
      // "¿Y el losartán lo dejo?" "No, no lo suspenda."
      if (KEEP.test(said)) continue
      // "Paracetamol cada 8 horas si tienes dolor": así habla quien receta, aunque sea otra frase.
      if (PRESCRIBED.test(said) || /\bsi (tiene|tienes) (dolor|fiebre|molestias)\b/.test(said))
        found.push({ id: 'tratamiento', answer })
      else if (TAKEN.test(`${before} ${said}`) || topics[index] === 'taken')
        found.push({ id: 'medicamentos', answer: answer.replace(', ', ' ') })
      else found.push({ id: 'medicamentos', answer, unsure: true })
    }

    const decision = decisionAt(lines, index)
    const left = decision ? null : leftAt(lines, index, punctuated)
    if (
      left &&
      !new RegExp(
        `${left.drug.slice(0, 6)}.*(suspend|dej|ya no)|(suspend|dej|ya no).*${left.drug.slice(0, 6)}`,
      ).test(noted())
    )
      found.push({ id: 'anamnesis', answer: left.text, quote: true, longer: true })
    for (const { drug, text } of decision
      ? [decision]
      : left
        ? []
        : [...toldAt(line.normalize('NFC')), ...toldOfUnnamed(lines, index)])
      if (!has('indicaciones', contentOf(drug)[0] ?? drug))
        found.push({ id: 'indicaciones', answer: text, loose: true })

    // Un remedio que la voz oyó a medias, dicho con su dosis: `check.js` lo deja en duda.
    const guess = isUnknownDrug(line) ? guessDrug(line) : null
    if (guess && !somewhere(fold(guess.drug)) && !somewhere(fold(guess.heard))) {
      const rest = line.slice(line.indexOf(guess.heard))
      found.push({ id: 'tratamiento', answer: until(rest) + doseAfter(rest, lines[index + 1]) })
    }

    if (SURGERY.test(said) && !/\?|^(lo|la) han/.test(said)) {
      const answer = until(from(line, SURGERY))
        .replace(/^me (hice|hicieron) (una |la )?/i, '')
        .replace(/^me /i, 'le ')
      const topics = contentOf(answer).filter(
        (word) => !/^(sacaron|operaron|pusieron|instalaron|operacion|operad[oa]|\d+)$/.test(word),
      )
      if (topics.length && !has('enfermedades', topics[0])) found.push({ id: 'enfermedades', answer })
    }

    const operation = from(line, OPERATIONS)
    if (operation && topics[index] !== 'other' && !/\bmi (?!s)\w+ /.test(said)) {
      const name = operation.match(/^.*?(?:19|20)\d\d/)[0]
      if (!has('enfermedades', contentOf(name)[0])) found.push({ id: 'enfermedades', answer: name })
    }

    // "Tengo hipotiroidismo", "soy hipertenso": una enfermedad de siempre no se puede perder.
    for (const [chronic] of said.matchAll(new RegExp(CHRONIC, 'g')))
      if (
        (/\b(tengo|soy|sufro|(tomo|uso) .* (por|para) (el|la))\b/.test(said) ||
          topics[index] === 'disease') &&
        !/\bmi (?!s)\w+ (es|tiene|era|tenia|tuvo)\b/.test(said) &&
        !new RegExp(`\\bno (\\w+ ){0,2}${chronic}|${chronic}\\w* no\\b`).test(said) &&
        !['enfermedades', 'anamnesis', 'hipotesis'].some((id) => has(id, chronic))
      )
        found.push({
          id: 'enfermedades',
          answer: line.normalize('NFC').slice(said.indexOf(chronic)).split(' ')[0],
        })

    for (const [, relative, rest] of line.matchAll(FAMILY)) {
      const disease = until(rest).replace(/^(?:puros|puras|unos|unas) /i, '')
      if (
        contentOf(disease).length &&
        !(has('familiares', fold(relative)) && contentOf(disease).some((word) => has('familiares', word)))
      )
        found.push({ id: 'familiares', answer: `${relative}: ${disease}` })
    }

    // "¿Cáncer en la familia?" "Mi papá, de próstata."
    for (const [, relative, organ] of line.matchAll(FAMILY_CANCER))
      if (/\bcancer\b/.test(`${before} ${said}`) && !has('familiares', 'cáncer'))
        found.push({ id: 'familiares', answer: `${relative}: cáncer de ${organ}` })

    if (SMOKING.test(said) && !has('anamnesis', 'fuma') && !found.some(({ smoking }) => smoking)) {
      // "Deje de fumar" es un consejo; "dejé" y "lo dejé" los cuenta el paciente.
      const isAdvice =
        /^(y |pero |ademas )?deje (de fumar|el (cigarro|tabaco))/.test(said) && !/dejé/i.test(line)
      const reply = isAdvice ? null : SMOKED.test(said) ? line : SMOKED.test(after) ? lines[index + 1] : null
      const since = reply?.match(/hace .*?años?|(?:el|en) \d{4}/i)?.[0]
      const years = reply?.match(/fum[eé] (?:como |unos )?((?:\d+|\p{L}+) años)/iu)?.[1]
      if (reply)
        found.push({
          id: 'anamnesis',
          answer: `${years ? `Fumó ${years}, dejó` : 'Dejó'} de fumar${since ? ` ${since}` : ''}`,
          smoking: true,
        })
      else if (
        /\bfum(o|as?)\b/.test(said) &&
        !/\bno fum/.test(said) &&
        /^(si|como|un|una|medi[oa]|\d+|dos|tres|cuatro|cinco)\b/.test(after)
      )
        found.push({
          id: 'anamnesis',
          answer: `Fuma ${until(lines[index + 1].replace(/^sí\s*/i, ''))}`,
          smoking: true,
        })
    }

    if (
      (/\bno fumo\b/.test(said) ||
        (/^(y )?fumas?\b/.test(said) && /^(no|nunca|jamas)\b(?!.*\b(deje|antes|ya)\b)/.test(after))) &&
      !has('anamnesis', 'fuma')
    )
      found.push({ id: 'anamnesis', answer: 'No fuma' })

    for (const { known, find } of questions[index] ? [] : COMPLAINTS) {
      const earlier = fold(lines[index - 2] ?? '')
      const next = lines.slice(index + 1, index + 3).map(fold)
      const complaint = known.test(noted()) ? null : find({ line, said, before, earlier, next })
      if (complaint) found.push({ id: 'anamnesis', answer: complaint, longer: true })
    }

    // Lo que el paciente contó con sus palabras y no quedó: va citado.
    if (!questions[index] && FIRST_PERSON.test(said) && !FAMILY_FIRST.test(said) && !SURGERY.test(said)) {
      const clauses = line.split(/ (?:pero|y (?=me |tengo |ando )|porque) ?/i)
      for (const clause of clauses) {
        const symptom = SYMPTOMS.find(([pattern]) => pattern.test(fold(clause)))
        if (!symptom || symptom[0].test(noted()) || DENIED_HERE.some(([pattern]) => pattern.test(said)))
          continue
        // "No me arde": lo negó, no lo cuenta.
        const denied =
          /^no (me|tengo|he|siento)\b/.test(fold(clause).trim()) &&
          DENIABLE.find(([pattern]) => pattern.test(fold(clause)))
        if (denied) {
          found.push({ id: 'anamnesis', answer: `Niega ${denied[1]}` })
          continue
        }
        const told = clause
          .trim()
          .replace(/^\p{L}+ (?:no|nada)(?: tuve)? (?=el |la |pero |dolor |sangre |fiebre )/iu, '')
          .replace(/ doctora?(?!\p{L})/giu, '')
          .replace(/^(?:(?:ya|sí|mire|es que|doctora?|eh|uf) )+/i, '')
        found.push({ id: 'anamnesis', answer: `Refiere: “${told}”`, quote: true })
      }
    }

    const quoted = (label) => found.push({ id: 'anamnesis', answer: `${label}: “${line}”`, quote: true })
    if (!questions[index] && URINE.test(said) && !/turbi|oscur|color|como (te|coca|cafe)/.test(noted()))
      quoted('Orina')
    if (
      !questions[index] &&
      TRYING.test(said) &&
      /hij|guagua|embaraz/.test(`${fold(lines[index - 2] ?? '')} ${before} ${said}`) &&
      !/fertil|tratando|intentando/.test(noted())
    )
      quoted('Refiere')
    const earlier =
      questions[last] && /^si\b.*\b(19|20)\d\d\b/.test(said) && question.match(BEFORE_ASKED)?.[1]
    if (earlier && !noted().includes(said.match(/\b(19|20)\d\d\b/)[0])) {
      const start = question.indexOf(earlier)
      const name = lines[last].normalize('NFC').slice(start, start + earlier.length)
      quoted(`${name[0].toUpperCase()}${name.slice(1)} antes`)
    }
    // "¿Enfermedades?" "Una arritmia y el azúcar."
    if (
      topics[index] === 'disease' &&
      !questions[index] &&
      /\b(el|del|con) azucar\b/.test(said) &&
      !/\b(no|mi (?!senora))\b/.test(said) &&
      !['enfermedades', 'anamnesis', 'hipotesis'].some((id) => has(id, 'diabetes'))
    )
      found.push({ id: 'enfermedades', answer: 'El azúcar' })

    // Los partos importan en urología y la IA suele saltárselos.
    if (
      !questions[index] &&
      BIRTHS.test(said) &&
      !/parto|cesarea/.test(noted()) &&
      !FAMILY_FIRST.test(said)
    ) {
      const weight = /\bpes[oa]\w*\b.*\bkilos?\b/.test(after) ? `. ${lines[index + 1]}` : ''
      found.push({ id: 'anamnesis', answer: `${line.replace(/[.,]+$/, '')}${weight.replace(/[.,]+$/, '')}` })
    }

    // "¿Cómo andan las erecciones?" "Hace un año que me cuesta": el tema quedó en la pregunta.
    const topic = before.match(/\b(erecciones|ereccion|chorro)\b/)?.[1]
    // "Más o menos." "Me cuesta mantenerla."
    const reply = [line, line.split(' ').length < 6 && after.startsWith('me ') && lines[index + 1]]
      .filter(Boolean)
      .join(', ')
    if (
      topic &&
      !/cuesta manten/.test(after) &&
      !new RegExp(topic.slice(0, 5)).test(noted()) &&
      !answersNo(line) &&
      !/^bien\b/.test(said)
    )
      found.push({
        id: 'anamnesis',
        answer: `${topic === 'ereccion' ? 'Erección' : topic[0].toUpperCase() + topic.slice(1)}: “${reply}”`,
        quote: true,
      })

    // "Le voy a pedir un antígeno, un examen de orina y una ecografía": van varios en una frase.
    if (/(?<!\p{L})(pedir|pido|pidamos|solicit\p{L}+)(?!\p{L})/iu.test(line)) ordering = true
    else if (line && !EXAMS.test(said)) ordering = false
    const order = plain(upToLastExam(punctuated[index]))
    const ordered =
      order.match(/(?<!\p{L})(?:pedir|pido|pidamos|h[aá]gase|solicit\p{L}+|quiero)(?!\p{L}) (.+)/iu)?.[1] ??
      (ordering ? order.replace(/^(?:pero s[ií] |y (?:por .*? )?(?=una? ))/i, '') : null)
    for (const exam of ordered
      ?.replace(NEXT_EXAM, ', ')
      .split(/,? (?:y )?(?=una? )| y (?!(?:\p{L}+(?:ica|al|ar)|libre)(?:[ ,]|$))|, /iu) ?? []) {
      const pair = exam.match(
        /^(?:una? )?(.+ y (?:\p{L}+(?:ica|al|ar)|libre)(?: con \p{L}+(?: \p{L}+(?:al|ico|ario))?)?)(?= |$)/iu,
      )?.[1]
      const name = pair ?? examIn(until(exam.replace(/^una? /i, ''))).replace(/ por .*/i, '')
      const topics = contentOf(name)
      if (
        !/^(según|uf|hart|mucho|tanto|esos?|todos?)/i.test(name) &&
        EXAMS.test(fold(name)) &&
        topics.length < 6 &&
        (!topics.some((word) => has('examenes', word)) || isLonger(name))
      )
        found.push({ id: 'examenes', answer: name, longer: isLonger(name) })
    }

    // Desde cuándo: lo primero que cuenta el paciente.
    const isReply = /desde cuando|hace cuanto|cuanto tiempo/.test(
      fold(lines.slice(Math.max(0, index - 3), index).join(' ')),
    )
    const since =
      index < 12 &&
      !SURGERY.test(said) &&
      (isReply || !STOPPED.test(said)) &&
      (line.match(SINCE)?.[0] ?? (isReply && line.match(SINCE_REPLY)?.[0]))
    if (
      since &&
      (isReply
        ? !fold(`${texts.motivo} ${texts.anamnesis}`).includes(fold(since).match(/\S+ \S+$/)[0])
        : FIRST_PERSON.test(said) && !TIME.test(fold(`${texts.motivo} ${texts.anamnesis}`)))
    )
      found.push({ id: 'anamnesis', answer: since })

    const suspected = line.match(/descartar (?:un |una |el |la )?(.+)/i)?.[1]
    if (suspected && !texts.hipotesis)
      found.push({ id: 'hipotesis', answer: `Descartar ${until(suspected)}` })
    // Un diagnóstico que la IA no vio se ofrece, pero lo confirma el médico.
    const diagnosis = line.match(/(?:parece|puede ser|debe ser|tiene|sea|es) (?:un |una )(.+)/i)?.[1]
    if (
      diagnosis &&
      !texts.hipotesis &&
      !FIRST_PERSON.test(said) &&
      !/\bmi \w+/.test(said) &&
      CONDITION.test(fold(until(diagnosis)))
    )
      found.push({
        id: 'hipotesis',
        answer: until(diagnosis).replace(/ (?:es|o sea|muy|bastante) .*/i, ''),
        unsure: !isDiagnosis(line, until(diagnosis)),
      })

    for (const [pattern, name, known] of DENIED_HERE)
      if (pattern.test(said) && !known.test(fold(texts.anamnesis ?? '')))
        found.push({ id: 'anamnesis', answer: `Niega ${name}` })

    // "¿Ha tenido fiebre?" "Sí, ayer 38."
    const asked = /^(?:\p{L}+ )?s[ií] \p{L}/iu.test(line)
      ? DENIABLE.filter(([pattern]) => pattern.test(before))
      : []
    if (asked.length === 1 && !FIRST_PERSON.test(before) && !asked[0][0].test(fold(texts.anamnesis ?? '')))
      found.push({
        id: 'anamnesis',
        answer: `${asked[0][1][0].toUpperCase()}${asked[0][1].slice(1)}: “${line}”`,
        quote: true,
        longer: true,
      })

    // "¿Tiene la nariz tapada?" "La derecha, siempre.": la molestia quedó en la pregunta.
    if (
      /^(solo |mas )?(a |de |en )?(la|el|las|los|ambos|ambas) (derech|izquierd|dos)/.test(said) &&
      SYMPTOMS.some(
        ([pattern]) =>
          pattern.test(question) &&
          !noted()
            .split('. ')
            .some((told) => pattern.test(told) && /derech|izquierd|ambos|los dos/.test(told)),
      )
    ) {
      const topic = lines[last].replace(
        /^(?:y )?(?:(?:tiene|siente|le|ha tenido|se le) )*(?:la |el |los |las )?/i,
        '',
      )
      found.push({
        id: 'anamnesis',
        answer: `${topic[0].toUpperCase()}${topic.slice(1)}: “${line}”`,
        quote: true,
      })
    }

    // "¿Cuánto pesa?" "112."
    const weight = /cuanto pesa/.test(question) && said.match(/\b\d{2,3}(,\d)?\b/)?.[0]
    if (weight && !noted().includes(weight))
      found.push({ id: 'anamnesis', answer: `Pesa ${weight} kilos`, longer: true })

    // "Es la tercera vez este año."
    const again = said.match(/\b(segunda|tercera|cuarta|quinta) vez\b/)?.[0]
    if (again && !questions[index] && !noted().includes(again))
      found.push({ id: 'anamnesis', answer: `Refiere: “${line}”`, quote: true })

    // "Sangre, una vez, en octubre": cuántas veces y cuándo.
    const counted = line.match(
      /(?<!\p{L})(sangre|fiebre|dolor|v[oó]mitos?) ((?:una|dos|tres|\d+) (?:vez|veces)(?: en \p{L}+)?)/iu,
    )
    if (counted && !noted().includes(fold(counted[1])))
      found.push({ id: 'anamnesis', answer: `Refiere: “${counted[0]}”`, quote: true })

    // "Me levanto a orinar cinco veces": cuántas veces importa tanto como la molestia.
    const times = said.match(/\b(?:\d+|dos|tres|cuatro|cinco|seis|siete|ocho) veces\b/)?.[0]
    if (
      times &&
      topics[index] !== 'taken' &&
      FIRST_PERSON.test(said) &&
      SYMPTOMS.some(([pattern]) => pattern.test(said)) &&
      !fold(`${texts.motivo} ${texts.anamnesis}`).includes(times) &&
      !found.some(({ answer }) => fold(answer).includes(times))
    )
      found.push({ id: 'anamnesis', answer: `Refiere: “${line}”`, quote: true })

    // "Antes eran dos veces, ahora son cinco."
    const now = line.match(/^ahora (?:son|es|van|voy) (?:como |unas )?(\S+ (?:vez|veces))/i)
    if (now && !`${fold(texts.motivo ?? '')} ${noted()}`.includes(fold(now[1])))
      found.push({ id: 'anamnesis', answer: now[0] })

    // "Próstata de 40 gramos", "Tímpanos sanos": lo dice el médico, no el paciente.
    for (const part of questions[index] || FIRST_PERSON.test(said) || /\bmi \w+/.test(said)
      ? []
      : line.split(BEFORE_ORGAN)) {
      const organ = fold(part).match(EXAMINED)?.[1].split(' ')[0]
      if (
        organ &&
        FINDING.test(fold(part)) &&
        !DIAGNOSED.test(fold(part)) &&
        !words(texts.anamnesis ?? '').some((word) => sameWord(word, organ))
      )
        found.push({ id: 'anamnesis', prefix: 'Examen físico: ', answer: part })
    }

    // De qué lado: se pierde fácil y cambia todo.
    const side = said.match(SIDE)?.[0]
    if (
      side &&
      !questions[index] &&
      topics[index] !== 'other' &&
      ![...Object.values(texts), noted()].some((text) => fold(text).includes(side.split(' ')[1].slice(0, -1)))
    )
      found.push({ id: 'anamnesis', answer: `Refiere: “${line}”`, quote: true })

    // "El antígeno de noviembre." "Salió 4,8."
    const isAnswer =
      !ordering &&
      EXAMS.test(before) &&
      /^(me )?((salio|dio) (en )?)?\d+(,\d+)?\b(?! (veces|dias?|semanas?|mes|anos?|gramos|mg|horas?))/.test(
        said,
      )
    const verb = /^\d/.test(said) ? ' salió' : ''
    const told = (isAnswer ? `${lines[index - 1]}${verb} ${line}` : line).normalize('NFC')
    const result = fold(told).match(RESULT)
    if (result && !fold(texts.anamnesis ?? '').includes(result[2])) {
      const start = fold(told).indexOf(result[0])
      const name = told.slice(start, start + result[1].length).replace(/^(?:el|la) /i, '')
      const [, when, other] =
        (told.slice(start + result[0].length).trim() || (lines[index + 1] ?? '')).match(
          /^(?:(?:el|la) (?:del? |de la )?(.*?) ?)?(?:me )?(?:fue|era|estaba en|sali[oó]|hab[ií]a (?:salido|sido|dado)) (?:de |en )?(\d+(?:,\d+)?)$/i,
        ) ?? []
      found.push({
        id: 'anamnesis',
        prefix: 'Resultados: ',
        answer: `${name} ${result[2]}${other ? `. ${when ? `El ${when}` : 'Otro valor'}: ${other}` : ''}`,
      })
    }

    const less = line.match(
      /(?<!\p{L})menos (?:l[ií]quidos?|agua|sal|caf[eé]|alcohol|az[uú]car|t[eé])(?!\p{L}).*/iu,
    )?.[0]
    if (less && !/\bmenos\b/.test(fold(texts.indicaciones ?? '')))
      found.push({ id: 'indicaciones', answer: `Tomar ${until(less)}` })

    // "¿Se ha caído, ha perdido el conocimiento?" "No, nada de eso."
    if (!FIRST_PERSON.test(said) && answersNo(lines[index + 1]) && !isMixed(after.slice(0, 40))) {
      const denied = DENIABLE.filter(
        ([pattern]) => pattern.test(said) && !pattern.test(fold(texts.anamnesis ?? '')),
      )
      if (denied.length)
        found.push({ id: 'anamnesis', answer: `Niega ${denied.map(([, name]) => name).join(' y ')}` })
    }

    if (DURATION.test(before)) {
      const lasts = line.match(LASTS)?.[0]
      if (lasts && !contentOf(lasts).some((word) => has('anamnesis', word)))
        found.push({ id: 'anamnesis', answer: `Dura ${lasts}` })
    }

    // La pareja, el preservativo y el alcohol se preguntan poco y la IA los salta: van con sus palabras.
    for (const pattern of HABITS)
      if (
        pattern.test(said) &&
        !questions[index] &&
        !DIAGNOSED.test(said) &&
        !/\b(evit\w+|tu|su|hasta|receta|dej[ea])\b|\bmi \w+ (?:toma|bebe)/.test(said) &&
        !/^no\b/.test(said) &&
        words(line).length > 2 &&
        !pattern.test(noted())
      )
        found.push({ id: 'anamnesis', answer: `Refiere: “${line}”`, quote: true })

    // "Los nitritos negativos": un resultado sin número.
    for (const [name, result] of [...line.matchAll(QUALITATIVE)].map((found) =>
      found.slice(1).filter(Boolean),
    ))
      if (!fold(texts.anamnesis ?? '').includes(fold(name)))
        found.push({ id: 'anamnesis', prefix: 'Resultados: ', answer: `${name} ${result}` })

    // "Siempre con comida", "tómala con harta agua": cómo se toma lo que se acaba de recetar.
    const recent = lines
      .slice(Math.max(0, index - 4), index)
      .findLast((other) => drugsIn(other).length || isUnknownDrug(other))
    if (HOW_TO_TAKE.test(said) && !questions[index] && topics[index] !== 'taken' && !drugsIn(line).length) {
      const how = line.replace(/^t[oó]m(?:a|e|ate|ese)(?:l[oa]s?)? /i, '')
      const drug = recent && !isUnknownDrug(recent) ? drugsIn(recent).at(-1) : null
      if (drug && has('tratamiento', drug))
        found.push({
          id: 'tratamiento',
          answer: `${drug} ${how[0].toLowerCase()}${how.slice(1)}`,
          longer: true,
        })
      else if (!has('indicaciones', contentOf(line)[0] ?? 'comida'))
        found.push({ id: 'indicaciones', answer: line })
    }

    const partner = line.match(/(?<!\p{L})(?:tu|su) pareja (?:también )?(?:tiene|debe|necesita|hay).*/iu)?.[0]
    if (partner && !has('indicaciones', 'pareja'))
      found.push({
        id: 'indicaciones',
        answer: `La ${partner.replace(/^(?:tu|su) /i, '').split(/ y (?!medi)/)[0]}`,
      })

    const maneuver = line.match(/maniobra de \p{Lu}\p{L}+/u)?.[0]
    if (maneuver && !has('tratamiento', 'maniobra')) found.push({ id: 'tratamiento', answer: maneuver })

    // La voz se come el "si" del principio.
    const urgent =
      line.match(/(?<!\p{L})si .*urgencias?/iu)?.[0] ??
      line.match(/^(?:le da|sale|tiene|no puede) .*urgencias?/i)?.[0].replace(/^/, 'Si ')
    if (urgent && !has('indicaciones', 'urgencia')) found.push({ id: 'indicaciones', answer: urgent })

    // "No, ninguna, a los gatos sí" no cuenta: ahí `check.js` avisa.
    if (/alergi/.test(said) && !texts.alergias && answersNo(lines[index + 1]) && !isMixed(after))
      found.push({ id: 'alergias', answer: 'No refiere alergias' })

    // "¿Es alérgico a algo?" "A la dipirona."
    const allergen =
      [
        ...line.matchAll(
          /(?<!\p{L})(?:soy|es) al[eé]rgic[oa] (?:al?|a la|a los|a las) (?!alg)(\p{L}{4,})(?! no(?!\p{L}))/giu,
        ),
      ]
        .map(([, name]) => name)
        .find((name) => !isFamilyAllergy(line, name)) ??
      (/alergi/.test(before) &&
        line.match(/^(?:s[ií] )?(?:al|a la|a los|a las) (\p{L}{4,})(?! no(?!\p{L}))/iu)?.[1])
    if (allergen && !/\bno soy\b/.test(said) && !has('alergias', fold(allergen)))
      found.push({ id: 'alergias', answer: allergen })

    const visit =
      said.match(NEXT_VISIT) ??
      // "Nos vemos en dos semanas, no, mejor en un mes" cortado en pausas: queda "mejor en un mes".
      (index > lines.length * 0.7 ? said.match(LOOSE_VISIT) : null)
    const spoken = line.normalize('NFC')
    const at = visit ? said.indexOf(visit[2], visit.index) : 0
    if (
      visit &&
      !/\b(control\w*|visita|volver|vuelv\w+|regres\w+)\b/.test(fold(texts.indicaciones ?? '')) &&
      !fold(texts.indicaciones ?? '').includes(visit[2])
    )
      found.push({ id: 'indicaciones', answer: `Control en ${spoken.slice(at, at + visit[2].length)}` })
  })
  return found
}
