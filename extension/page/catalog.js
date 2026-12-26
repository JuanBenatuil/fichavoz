/**
 * Lo que Philaxmed ya trae hecho: qué código le corresponde a un diagnóstico dicho con otras palabras,
 * y con qué frase y en qué cuadro va cada indicación.
 *
 * Los códigos son los de la lista "Todos" de Philaxmed. Aquí solo se elige cuál buscar: el nombre que
 * queda escrito es siempre el de Philaxmed, y si no lo encuentra se escribe lo que se dijo, sin código.
 * Va antes que `ficha.js`, en la misma página.
 */
;(() => {
  const fold = (text) =>
    text
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/[^\p{L}\d]+/gu, ' ')
      .trim()

  /** Con esto el diagnóstico no está afirmado, así que no lleva código. */
  const NOT_STATED =
    /\b(descart\w+|sospech\w+|sin|no|versus|vs|o|antecedentes?|operad[oa]s?|post\w*|control(ado|ada)?)\b/
  const MALIGNANT = /\b(cancer|\w*carcinoma|maligno|melanoma|linfoma|metasta\w+)\b/
  const MAYBE = /\b(probable\w*|posible\w*|eventual\w*|parece\w*|podria)\b/
  const cancer = (organ) => new RegExp(`(cancer|carcinoma|tumor maligno)\\b.*\\b(${organ})`)

  /**
   * Un grupo por enfermedad; en cada uno vale la primera regla que calza, de lo más preciso a lo más
   * general. Lo que tiene más de un código posible (sinusitis, sin decir si es aguda) no está.
   */
  const DIAGNOSES = [
    // Urología
    [[/(hiperplasia|hipertrofia|adenoma)\b.*prostat|crecimiento prostatico benigno|\b(hpb|hbp)\b/, 'N40']],
    [
      [/prostatitis\b.*\baguda/, 'N410'],
      [/prostatitis\b.*\bcronica/, 'N411'],
      [/prostatitis/, 'N419'],
    ],
    [[cancer('prostat'), 'C61']],
    [[cancer('testic'), 'C629']],
    [[cancer('rinon|renal'), 'C64']],
    [[cancer('vejiga|vesical'), 'C679']],
    [
      [/(epididimitis|orquitis|orquiepididimitis)\b.*\babsceso|absceso.*(epididim|orqui)/, 'N450'],
      [/epididimitis|orquitis/, 'N459'],
    ],
    [
      [/cistitis\b.*\bintersticial/, 'N301'],
      [/cistitis\b.*\baguda/, 'N300'],
      [/\bcistitis\b(?!.*\b(cronica|actinica|radica|irradiacion))/, 'N309'],
    ],
    [[/infeccion(es)? (de |del )?(las? )?(tracto |vias? )?urinari|\bitu\b/, 'N390']],
    [[/pielonefritis\b.*\baguda/, 'N10']],
    [
      [/\b(calculos?|\w*litiasis)\b.*\b(rinon|renal).*\bureter|\bureter.*\b(rinon|renal)/, 'N202'],
      [/\b(calculos?|\w*litiasis)\b.*\bureter|\bureterolitiasis/, 'N201'],
      [/\b(calculos?|litiasis)\b.*\b(rinon|renal)|\bnefrolitiasis/, 'N200'],
      [/\b(calculos?|litiasis)\b.*\b(vejiga|vesical)/, 'N210'],
      [/colico (renal|nefritico|ureteral)/, 'N23'],
    ],
    [[/varicocele/, 'I861']],
    [[/hidrocele/, 'N433']],
    [[/espermatocele/, 'N434']],
    [[/torsion\b.*\btesticul/, 'N44']],
    [[/fimosis/, 'N47']],
    [[/balanitis|balanopostitis/, 'N481']],
    [[/peyronie/, 'N486']],
    [[/eyaculacion precoz/, 'F524']],
    [[/(disfuncion erectil|impotencia)\b.*\borganic/, 'N484']],
    [[/hematuria/, 'R31']],
    [
      [/incontinencia\b.*\besfuerzo/, 'N393'],
      [/incontinencia\b.*\burgencia/, 'N394'],
      [/incontinencia (urinaria|de orina)/, 'R32'],
    ],
    [[/retencion\b.*\b(urinaria|orina)/, 'R33']],
    [[/disuria/, 'R300']],
    [[/(estenosis|estrechez)\b.*\buretra/, 'N359']],
    [[/quistes?\b.*\b(rinon|renal)/, 'N281']],
    [[/hidronefrosis/, 'N133']],
    [[/vejiga neurogenica/, 'N319']],
    [[/(infertilidad|esterilidad)\b.*\b(masculina|varon)/, 'N46']],
    [[/\bvasectomia/, 'Z302']],
    [[/criptorquidia/, 'Q539']],
    [[/condilomas?|verrugas? (genital|venerea)/, 'A630']],
    // Otorrinolaringología
    [[/otitis externa(?!.*\bmaligna)/, 'H609']],
    [
      [/otitis media\b.*\b(aguda serosa|serosa aguda)/, 'H650'],
      [/otitis media\b.*\b(cronica serosa|serosa cronica)/, 'H652'],
      [/otitis media(?!.*\b(cronica|serosa|efusion|supura\w+))/, 'H669'],
    ],
    [[/tapon\w* (de )?(cera|cerumen)|cerumen impactado/, 'H612']],
    [[/perforacion\b.*\b(timpan|membrana)/, 'H729']],
    [[/colesteatoma(?!.*\bextern)/, 'H71']],
    [
      [/hipoacusia (subita|brusca)|sordera subita/, 'H912'],
      [/hipoacusia (sensorio|neuro)\s?(neural|sensorial)\b.*\bbilateral/, 'H903'],
      [/hipoacusia (sensorio|neuro)\s?(neural|sensorial)/, 'H905'],
      [/hipoacusia (de )?conduc\w+\b.*\bbilateral/, 'H900'],
      [/hipoacusia (de )?conduc/, 'H902'],
      [/hipoacusia mixta\b.*\bbilateral/, 'H906'],
      [/hipoacusia mixta/, 'H908'],
      [/hipoacusia/, 'H919'],
    ],
    [[/presbiacusia/, 'H911']],
    [[/\btinn?itus|acufenos?/, 'H931']],
    [[/\bvppb\b|vertigo (postural|posicional|paroxistico)/, 'H811']],
    [[/\bmeniere/, 'H810']],
    [[/neur(on)?itis vestibular/, 'H812']],
    [[/vertigo periferico/, 'H813']],
    [
      [/rinitis\b.*\balergica/, 'J304'],
      [/rinitis\b.*\bvasomotora/, 'J300'],
    ],
    [
      [/\w*sinusitis\b.*\baguda/, 'J019'],
      [/\w*sinusitis\b.*\bcronica/, 'J329'],
    ],
    [[/desvi\w+\b.*\b(tabique|sept)|(tabique|sept\w+)\b.*\bdesvi/, 'J342']],
    [[/hipertrofia\b.*\bcornete/, 'J343']],
    [[/polip\w+ nasal/, 'J339']],
    [[/epistaxis/, 'R040']],
    [
      [/amigdalitis\b.*\bcronica/, 'J350'],
      [/amigdalitis/, 'J039'],
    ],
    [
      [/hipertrofia\b.*\bamigdal.*\badenoid|hipertrofia\b.*\badenoid.*\bamigdal|adenoamigdalina/, 'J353'],
      [/hipertrofia\b.*\bamigdal/, 'J351'],
      [/hipertrofia\b.*\badenoid/, 'J352'],
    ],
    [[/absceso periamigdalino/, 'J36']],
    [
      [/\bfaringitis\b.*\bcronica/, 'J312'],
      [/\bfaringitis/, 'J029'],
    ],
    [
      [/\blaringitis\b.*\bcronica/, 'J370'],
      [/\blaringitis/, 'J040'],
    ],
    [[/nodulos?\b.*\b(cuerdas?|vocal)/, 'J382']],
    [[/polipos?\b.*\b(cuerdas?|vocal)/, 'J381']],
    [[/paralisis\b.*\bcuerdas?/, 'J380']],
    [[/disfonia/, 'R490']],
    [[/reflujo gastroesofagico/, 'K219']],
    [[/apnea\b.*\bsueno/, 'G473']],
    [[/paralisis (de bell|facial periferica)/, 'G510']],
    [[/\botalgia/, 'H920']],
    [[/disfagia/, 'R13']],
    [[/fractura (nasal|de (los )?huesos (propios|nasales|de la nariz))/, 'S022']],
    [[/cuerpo extrano\b.*\boido/, 'T16']],
    [[/cuerpo extrano\b.*\b(nariz|nasal)/, 'T171']],
    [[cancer('laring'), 'C329']],
    [[cancer('tiroid'), 'C73']],
  ]

  const isStated = (folded) => !NOT_STATED.test(folded) && !(MALIGNANT.test(folded) && MAYBE.test(folded))

  /** Códigos de lo dicho; más de uno si se nombraron dos enfermedades. */
  function codesFor(text) {
    // En "cólico renal por cálculo del uréter", el cálculo no es del riñón.
    const said = fold(text)
    if (!isStated(said)) return []
    const place = /\b(calculos?|\w*litiasis)\b/.test(said) ? said.replace(/colico renal/, 'colico') : said
    return DIAGNOSES.map((group) => group.find(([pattern]) => pattern.test(place))?.[1]).filter(Boolean)
  }

  const FILLER = new Set(
    'de del la las el los en y e con por a al no sin otra especificada especificado especificacion sitio parte'.split(
      ' ',
    ),
  )
  const SIDE = /^(derech|izquierd)[oa]s?$/
  const contentWords = (text) =>
    fold(text)
      .split(' ')
      .filter((word) => word && !FILLER.has(word))

  /** Qué buscar en "Todos" cuando no hay regla. `null` si no conviene buscar. */
  function searchFor(text) {
    const words = contentWords(text).filter((word) => !SIDE.test(word))
    return isStated(fold(text)) && words.length && words.length <= 6 ? words.join(' ') : null
  }

  /**
   * De los nombres encontrados, el que dice lo mismo que se dijo y nada más.
   * @returns {number} posición, o -1 si ninguno o si hay más de uno
   */
  function sameDiagnosis(text, names) {
    const said = new Set(contentWords(text))
    const same = names.flatMap((name, at) => (contentWords(name).every((word) => said.has(word)) ? [at] : []))
    return same.length === 1 ? same[0] : -1
  }

  /** Lo que se dijo de más (el lado, el tamaño, la causa) va después del nombre, para no perderlo. */
  const COMMON = /^(agud|cronic|benign|urinari|enfermedad|infeccion|sindrome|cuadro)/
  function withDetail(name, text) {
    const stems = contentWords(name).map((word) => word.slice(0, 5))
    const isImplied = (word) =>
      COMMON.test(word) || stems.includes(word.slice(0, 5)) || codesFor(word).length > 0
    const extra = contentWords(text).filter((word) => !isImplied(word))
    return extra.some((word) => SIDE.test(word) || /\d/.test(word)) || extra.length > 2
      ? `${name}: ${text}`
      : name
  }

  const NUMBERS = { un: 1, una: 1, dos: 2, tres: 3 }
  const REGIMES = {
    livian: 'liviano',
    comun: 'común',
    normal: 'normal',
    hipogras: 'hipograso',
    hiposodic: 'hiposódico',
    hipocaloric: 'hipocalórico',
  }

  /** La frase de Philaxmed, solo si dice exactamente lo mismo; si no, la que se dijo. */
  function phraseFor(text) {
    const said = fold(text)
    const [, count, unit] =
      said.match(/^(?:proximo )?control (?:en|dentro de) (\w+) (semana|mes)(?:e?s)?$/) ?? []
    const number = NUMBERS[count] ?? Number(count)
    if (number >= 1 && number <= 3)
      return `Control en ${number} ${number === 1 ? unit : unit === 'mes' ? 'meses' : 'semanas'}`
    if (/^control con (los )?examenes$/.test(said)) return 'Control con exámenes'
    if (/^(tomar |beber )?(abundantes?|muchos?|hartos?) liquidos?$/.test(said)) return 'Con abundante líquido'
    if (/^(tomar |beber )(abundante|mucha|harta) agua$/.test(said)) return 'Con abundante líquido'
    const [, cold] =
      said.match(/^(?:aplicar |poner(?:se)? |usar )?(hielo|calor)(?: local| en la zona)?$/) ?? []
    if (cold) return `${cold[0].toUpperCase()}${cold.slice(1)} local`
    const [, kind] = said.match(/^(?:dieta|regimen) (\w+?)[oa]?$/) ?? []
    return REGIMES[kind] ? `Régimen ${REGIMES[kind]}` : text
  }

  /** Cuadro de Indicaciones: 0 Generales, 1 Reposo, 2 Ejercicios, 3 Régimen, 4 Próximo Control. */
  function boxFor(text) {
    const said = fold(text)
    // "Suspender la aspirina hasta el control" no dice cuándo es el control.
    const when = said.replace(/\bhasta (el |la )?(proxim[oa] )?(control|consulta)\b/, '')
    if (/\b(control|volver|vuelv\w+|proxim\w+)\b|^(te|l[oa]|nos) ve(o|mos) (en|dentro)\b/.test(when)) return 4
    if (/\breposo\b|^(hielo|calor) local$/.test(said)) return 1
    if (/\b(regimen|dieta|liquidos?)\b|\btomar \w+ agua\b|\b(sin|en|menos) (sal|azucar|grasas?)\b/.test(said))
      return 3
    if (/\b(ejercicios?|actividad fisica|deportes?|gimnasia|caminar|trotar|natacion|pesas)\b/.test(said))
      return 2
    return 0
  }

  globalThis.fichaVozCatalog = { codesFor, searchFor, sameDiagnosis, withDetail, phraseFor, boxFor }
})()
