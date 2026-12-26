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

  const isMan = (text) => /\b(hombres?|masculin[oa]|varon(es)?)\b/.test(fold(text))
  const isWoman = (text) => /\b(mujer(es)?|femenin[oa])\b/.test(fold(text))
  const sameWords = (a, b) => a.length > 0 && a.length === b.length && a.every((word) => b.includes(word))
  const singular = (words) => [...new Set(words.map((word) => word.replace(/s$/, '')))]

  /**
   * El diagnóstico favorito del médico que dice lo mismo, para lo que no tiene regla. De "FISTULA Y
   * QUISTE PREAURICULAR" vale cada parte. Los numéricos son GES: esos los elige él.
   * @param {{ code: string, name: string }[]} favorites
   * @returns {string | null}
   */
  function favoriteDiagnosis(text, favorites) {
    if (!isStated(fold(text))) return null
    const said = singular(contentWords(text).filter((word) => !SIDE.test(word)))
    const isSame = ({ name }) =>
      [name, ...name.split(/,|\s[yo]\s/i)].some((part) => sameWords(said, singular(contentWords(part))))
    const same = favorites.filter((favorite) => /^[A-Z]\d/.test(favorite.code) && isSame(favorite))
    return same.length === 1 ? same[0].code : null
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
    if (/^(tom(a|e|ar) |beber )?(abundantes?|muchos?|hartos?) liquidos?$/.test(said))
      return 'Con abundante líquido'
    if (/^(tom(a|e|ar) |beber )(abundante|mucha|harta) agua$/.test(said)) return 'Con abundante líquido'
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

  // ---------- Exámenes ----------

  /** Condicional, ya hecho o para más adelante: la orden la decide el médico. */
  const NOT_ORDERED =
    /\b(si|no|sin(?! contraste)|traer|traiga|traigame|trajo|resultados?|previ[oa]s?|anterior(es)?|pendientes?|repetir|despues|luego|considerar|evaluar|en \w+ (dias?|semanas?|mes(es)?|anos?))\b/
  /** Con esto el examen es otro, con otro código. */
  const OTHER_SAMPLE = /\b(24|clearance|depuracion|semen|exudado|liquido|curva|tolerancia|post\w*|rapido)\b/
  const OTHER_IMAGE =
    /\b(angio\w*|transrectal|transvaginal|endo\w*|biopsia|guiad\w+|puncion|elastografia|obstetrica|fetal)\b/
  const ECHO = '\\b(eco|ecografia|ecotomografia|ultrasonido)\\b.*'
  const SCAN = '\\b(tac|tc|tomografia|scanner|escaner)\\b.*'
  const MRI = '\\b(rm|rnm|resonancia)\\b.*'
  const XRAY = '\\b(rx|radiografia)\\b.*'
  const image = (kind, organ) => new RegExp(`${kind}\\b(${organ})`)

  /** Como en los diagnósticos: un grupo por examen, y lo que tiene más de un código posible no está. */
  const LAB = [
    [[/\burocultivo/, '0306011']],
    [[/\borina completa|\bexamen(es)? de orina|^orina$/, '0309022']],
    [
      [/(\bpsa\b|antigeno (prostatico|de prostata)).*\blibre/, '0305104'],
      [/\bpsa\b|\bantigeno (prostatico|de (la )?prostata)/, '0305070'],
    ],
    [[/\bhemograma/, '0301045']],
    [[/\bcreatinina(?!.*\borina)/, '0302023']],
    [[/\bperfil bioquimico/, '0302075']],
    [[/\bperfil lipidico/, '0302034']],
    [[/\bperfil hepatico|\bpruebas hepaticas/, '0302076']],
    [[/\bglicemia|\bglucosa(?!.*\borina)/, '0302047']],
    [[/\belectrolitos(?!.*\borina)/, '0302032']],
    [
      [/\btestosterona.*\blibre/, '0303023'],
      [/\btestosterona/, '0303022'],
    ],
    [[/\bhemoglobina (glicosilada|glicada)/, '0301041']],
    [[/\bprotrombina|\binr\b/, '0301059']],
    [[/\bttpa\b|\bttpk\b|\btromboplastina/, '0301085']],
    [[/\btsh\b/, '0303024']],
    [[/\bt4 libre|\btiroxina libre/, '0303026']],
    [[/\bespermiograma/, '0308029']],
    [[/\bacido urico(?!.*\borina)/, '0302005']],
    [[/\bnitrogeno ureico(?!.*\borina)|\buremia|\bbun\b/, '0302057']],
    [[/\bvhs\b|\beritrosedimentacion/, '0301086']],
    [[/\bvitamina d\b/, '0302078']],
    [[/\bvitamina b ?12\b/, '0302077']],
    [[/\blh\b|\bluteinizante/, '0303016']],
    [[/\bfsh\b|\bfoliculo ?estimulante/, '0303015']],
    [[/\bprolactina/, '0303020']],
    [[/\bpth\b|\bparat(h|iroidea|ohormona|hormona)/, '0303018']],
    [[/\bvdrl\b/, '0306042']],
    [[/\bvih\b|\bhiv\b/, '0306112']],
    [[/\balfa ?feto ?proteina/, '0305003']],
    [[/\bldh\b|\bdeshidrogenasa lactica/, '0302030']],
    [[/\balbumina(?!.*\borina)/, '0302101']],
    [
      [/\bbilirrubinas?\b.*\b(conjugada|directa|fraccionada)|\bbilirrubinas\b/, '0302013'],
      [/\bbilirrubina total/, '0302012'],
    ],
    [[/\bcalcio\b(?!.*\b(orina|ionico))/, '0302015']],
    [[/\bcolesterol total/, '0302067']],
    [[/\btrigliceridos/, '0302064']],
    [[/\bproteinas totales/, '0302100']],
    [[/\b(beta|subunidad beta)( de)? (hcg|gonadotro\w+)/, '0303014']],
    [[/\b(pcr|proteina c( reactiva)?) ultrasensible/, '0305100']],
    [[/\bige total/, '0305028']],
    [[/\bpanel (de )?ets\b/, '0306134']],
  ]
  const IMAGES = [
    [[image(ECHO, 'testic|escrot'), '0404014']],
    // La vejiga sola no: el código de vejiga y próstata es solo para hombres.
    [[image(ECHO, 'renal|rinon'), '0404010']],
    [[image(ECHO, 'prostat|vesicoprostat|pelvica masculina'), '0404009']],
    [[image(ECHO, 'abdom'), '0404003']],
    [[image(ECHO, 'ginecolog\\w+|pelvica femenina'), '0404006']],
    [[image(ECHO, 'tiroid'), '0404015']],
    [
      [/\bpielo ?(tac|tc|scan)/, '0403021'],
      [/\buro ?(tac|tc)\b(?!.*\bsin contraste)/, '0403022'],
      [new RegExp(`${SCAN}\\babdom\\w+ y (de )?(la )?pelvis`), '0403020'],
      [image(SCAN, 'abdom'), '0403014'],
      [image(SCAN, 'pelvi'), '0403016'],
      [image(SCAN, 'torax'), '0403013'],
      [image(SCAN, 'oido|temporal'), '0403006'],
      [image(SCAN, 'cuello'), '0403012'],
    ],
    [
      [new RegExp(`${MRI}\\babdom\\w+ y (de )?(la )?pelvis`), '0405012'],
      [image(MRI, 'prostat|pelvi'), '0405011'],
      [image(MRI, 'cuello'), '0405042'],
      [image(MRI, 'oido|cerebr|encef'), '0405001'],
    ],
    [
      [/\b(rx|radiografia) de torax.*\by lateral/, '0401070'],
      [image(XRAY, 'renal'), '0401028'],
      [/\b(rx|radiografia)( de)? abdomen simple/, '0401013'],
    ],
  ]
  /** Con qué puede empezar otro examen después de "y" o "con". */
  const EXAM_START = new RegExp(
    `^((un|una|el|la|los|las|de|otro|otra|perfil|examen|examenes) )*(eco|ecografia|ecotomografia|tac|tc|tomografia|scanner|escaner|uro ?tac|pielo ?tac|rm|resonancia|rx|radiografia|orina|cultivo|audiometria|impedanciometria|\\w+scopia|biopsia|pcr|proteina|bioquimico|lipidico|hepatico|hormonal|preop\\w*|marcadores|t4)\\b`,
  )
  const startsExam = (text) => {
    const said = fold(text)
    return EXAM_START.test(said) || LAB.flat().some(([pattern]) => said.search(pattern) === 0)
  }

  function splitExams(text) {
    const parts = []
    for (const chunk of text.split(/[,;]+/)) {
      const [first, ...rest] = chunk.split(/(\s+(?:y|e|con|más)\s+)/i)
      parts.push(first)
      for (let at = 0; at < rest.length; at += 2)
        if (startsExam(rest[at + 1])) parts.push(rest[at + 1])
        else parts[parts.length - 1] += rest[at] + rest[at + 1]
    }
    return parts.map((part) => part.trim()).filter(Boolean)
  }

  function codesOfExam(text) {
    const said = fold(text)
    if (OTHER_SAMPLE.test(said)) return []
    const pick = (groups) =>
      groups.map((group) => group.find(([pattern]) => pattern.test(said))?.[1]).filter(Boolean)
    const images = OTHER_IMAGE.test(said) ? [] : pick(IMAGES)
    // "Ecografía renal y vesical" son dos zonas: con una sola, la orden quedaría a medias.
    const isPartial =
      images.length > 0 && /\b(vejiga|vesical)/.test(said) && !images.some((code) => code === '0404009')
    return isPartial ? [] : [...pick(LAB), ...images]
  }

  /** Cómo se nombra un grupo de exámenes que el médico puede tener entre sus órdenes favoritas. */
  const GROUP =
    /\b(preop\w*|perfil|panel|bateria|marcadores|hormonales|rutina|chequeo|ets|transmision sexual)\b/
  const isExamGroup = (text) => GROUP.test(fold(text)) && !NOT_ORDERED.test(fold(text))
  const groupWords = (text) =>
    singular(
      contentWords(fold(text).replace(/(enfermedades )?(de )?transmision sexual/, 'ets'))
        .filter((word) => !isMan(word) && !isWoman(word))
        .filter((word) => !/^(examen(es)?|orden(es)?|laboratorio|sangre|perfil|panel|bateria)$/.test(word))
        .map((word) => word.replace(/^preop\w*/, 'preop').replace(/^hormon\w+/, 'hormonal')),
    )

  /**
   * La orden favorita del médico que se nombró: "exámenes preoperatorios" en un hombre es "PREOPERATORIO VARON".
   * @param {string} sex como lo muestra la ficha; si la orden es del otro sexo, no va
   * @returns {string | null} su nombre
   */
  function favoriteOrder(text, names, sex) {
    if (!isExamGroup(text)) return null
    const isFor = (name) =>
      [text, sex].every((of) => !(isMan(name) && isWoman(of)) && !(isWoman(name) && isMan(of)))
    const same = names.filter((name) => isFor(name) && sameWords(groupWords(text), groupWords(name)))
    return same.length === 1 ? same[0] : null
  }

  /** Lo que el nombre de Philaxmed no dice y quien hace el examen tiene que saber. */
  const FOR_NOTES =
    /\b(derech\w+|izquierd\w+|contraste|multiparametric\w+|urgente|doppler|ayunas?)\b|\b(rm|rnm|resonancia)\b.*\bprostat/

  /**
   * Cada examen dicho, con sus códigos (ninguno si no está claro cuál es) y si va en Observaciones.
   * @returns {{ text: string, codes: string[], isNote: boolean }[]}
   */
  function examsIn(text) {
    return text
      .split(/\n+|\.(?:\s+|$)/)
      .filter((sentence) => fold(sentence))
      .flatMap((sentence) => {
        const isOrdered = !NOT_ORDERED.test(fold(sentence))
        return (isOrdered ? splitExams(sentence) : [sentence.trim()]).map((exam) => {
          const codes = isOrdered ? codesOfExam(exam) : []
          return { text: exam, codes, isNote: codes.length > 0 && FOR_NOTES.test(fold(exam)) }
        })
      })
  }

  // ---------- Receta ----------

  /** Aquí termina la marca y empieza cómo viene: "INVENTAL Cápsulas 100 mg". */
  const PRESENTATION =
    /^(\d+|caps?|capsulas?|comp?|comprimidos?|tab|tabletas?|sobres?|crema|gel|unguento|pomada|jarabe|suspension|solucion|gotas|spray|ampollas?|ovulos?|parches?|topic[oa]|vaginal|oral|nasal|otic[oa]|oftalmic[oa]|macrocristales|clorhidrato|sodic[oa]|potasic[oa]|mg|mcg|ug|g|gr|ml|uds?|ui)$/
  /** Con otro apellido, es otro remedio. */
  const VARIANT =
    /^(duo|plus|forte|retard|compuesto|max|flex|atb|xr|sr|cr|od|lp|d|n|h|hct|ultra|rapid|junior)$/
  const NOT_PRESCRIBED =
    /\b(no|si|sin|evit\w+|dej(a|ar|e)|suspend\w+|consider\w+|evalu\w+|sig(a|ue|uiendo)|seguir|manten\w+|mantiene|continu\w+|ya toma|tomaba|despues|luego|o)\b/
  const COUNTS = {
    un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10,
    doce: 12, quince: 15, veinte: 20, veinticuatro: 24, treinta: 30, media: 0.5, medio: 0.5,
  } // prettier-ignore
  const N = '(\\d+(?:\\.\\d+)?)'
  const UNIT =
    '(?:comprimidos?|tabletas?|capsulas?|cap|tab|sobres?|cucharadas?|gotas?|puffs?|ampollas?|ovulos?)'
  const DAYS = { dia: 1, semana: 7, mes: 30 }
  const MOMENTS =
    /\b(manana|tarde|noche|desayuno|almuerzo|cena|comida|ayunas|lunes|martes|miercoles|jueves|viernes|sabado|domingo|dolor|fiebre|relacion|actividad)s?\b/g

  /**
   * Cómo se toma, para comparar lo dictado con lo que guardó el médico. Lo que no se dijo queda en null.
   * `rest`: las cifras que no se entendieron.
   */
  function dosageOf(text) {
    let rest = text
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/(\d)\.(?=\d{3}\b)/g, '$1')
      .replace(/(\d),(?=\d)/g, '$1.')
      .replace(/\((s|es)\)/g, '')
      .replace(/(\d)(?=[a-z])/g, '$1 ')
      .replace(/[^\p{L}\d.%]+/gu, ' ')
      .replace(/\.(?!\d)/g, ' ')
      .replace(/\p{L}+/gu, (word) => COUNTS[word] ?? word)
      .replace(/ +/g, ' ')
    const moments = [...new Set([...rest.matchAll(MOMENTS)].map(([, word]) => word))]
    const take = (pattern, valueOf) => {
      const found = rest.match(new RegExp(`\\b${pattern}`))
      if (!found) return null
      rest = rest.replace(found[0], ' ')
      return valueOf(found.slice(1))
    }
    const strength = take(
      `${N} ?(?:mg|mcg|ug|gr?|%|ml|uds?|ui|unidades|miligramos|gramos)(?![a-z])`,
      ([n]) => +n,
    )
    const length =
      take(`(?:por|durante|x) ${N} (dia|semana|mes)(?:es|s)?\\b`, ([n, unit]) => n * DAYS[unit]) ??
      take(`(?:por|durante|x) ${N} (?:tomas|dosis|veces)\\b`, ([n]) => `${n} tomas`) ??
      take(`${N} tomas\\b`, ([n]) => `${n} tomas`) ??
      take('(?:permanente(?:mente)?|indefinid\\w+|de por vida|uso continuo)', () => 'permanente')
    rest = rest.replace(/\b(permanente(mente)?|de forma)\b/g, ' ')
    const plain = take('([1-4]|0\\.5) (?=cada|al dia|en la|por la)', ([n]) => +n) // "Uno cada 12 horas".
    const every =
      take(`cada ${N} (?:horas?|hrs?|h)\\b`, ([n]) => +n) ??
      take(`cada ${N} (dia|semana|mes)(?:es|s)?\\b`, ([n, unit]) => n * DAYS[unit] * 24) ??
      take(`${N} ve(?:z|ces) (?:al|por|cada) (dia|semana|mes)\\b`, ([n, unit]) => (DAYS[unit] * 24) / n) ??
      take('(?:interdiari\\w+|dia por 0\\.5)', () => 48) ??
      take(
        '(?:cada (?:dia|noche|manana)|todos los dias|todas las (?:noches|mananas)|diari[oa](?:mente)?|(?:en|por) las? (?:noche|manana)s?|al dia)\\b',
        () => 24,
      )
    const amount = take(`${N} ${UNIT}\\b`, ([n]) => +n) ?? plain
    return { strength, every, length, amount, moments, rest: rest.match(/\d+(\.\d+)?/g) ?? [] }
  }
  const hasDosage = (text) => {
    const { strength, every, length, amount } = dosageOf(text)
    return [strength, every, length, amount].some((value) => value !== null)
  }

  /**
   * El remedio favorito del médico que calza con lo que dictó, con su misma dosis. Si dictó otra dosis, otra
   * presentación o algo que el favorito no dice, ninguno: esa receta la hace él.
   * @param {{ name: string, text: string }[]} favorites
   * @returns {{ name: string, text: string } | null}
   */
  function favoriteMedicine(said, favorites) {
    const folded = fold(said)
    if (NOT_PRESCRIBED.test(folded)) return null
    const saidWords = folded.split(' ')
    const brandOf = ({ name }) => {
      const all = fold(name).split(' ')
      const end = all.findIndex((word, at) => at > 0 && PRESENTATION.test(word))
      return end < 0 ? all : all.slice(0, end)
    }
    const startOf = (brand) =>
      saidWords.findIndex((_, at) => brand.every((word, index) => saidWords[at + index] === word))
    const named = favorites.filter((favorite) => {
      const brand = brandOf(favorite)
      const at = startOf(brand)
      return at >= 0 && !VARIANT.test(saidWords[at + brand.length] ?? '')
    })
    // Dos remedios en una frase: no se sabe de cuál es la dosis.
    if (new Set(named.map((favorite) => brandOf(favorite).join(' '))).size !== 1) return null

    const brand = brandOf(named[0])
    const wanted = dosageOf(folded === brand.join(' ') ? '' : withoutBrand(said, brand))
    const same = named.filter((favorite) => {
      const known = dosageOf(favorite.text)
      const strengths = (
        favorite.name
          .replace(/\.(?=\d{3}\b)/g, '')
          .replace(/,(?=\d)/g, '.')
          .match(/\d+(\.\d+)?/g) ?? []
      ).map(Number)
      const fits = (key) => wanted[key] === null || wanted[key] === known[key]
      const left = wanted.rest.map(Number).filter((value) => !strengths.includes(value))
      return (
        (wanted.strength === null || strengths.includes(wanted.strength)) &&
        fits('every') &&
        fits('length') &&
        fits('amount') &&
        wanted.moments.every((moment) => known.moments.includes(moment)) &&
        left.length === 0
      )
    })
    return new Set(same.map(({ text }) => fold(text))).size === 1 ? same[0] : null
  }
  /** "REMEDIAL 500 Comprimidos" → "500 Comprimidos". Conserva puntos y comas de las cifras. */
  function withoutBrand(text, brand) {
    const pieces = text.split(/\s+/)
    const at = pieces.findIndex(
      (_, index) => fold(pieces.slice(index, index + brand.length).join(' ')) === brand.join(' '),
    )
    return at < 0 ? text : [...pieces.slice(0, at), ...pieces.slice(at + brand.length)].join(' ')
  }

  globalThis.fichaVozCatalog = {
    favoriteMedicine,
    hasDosage,
    examsIn,
    codesFor,
    searchFor,
    sameDiagnosis,
    favoriteDiagnosis,
    isExamGroup,
    favoriteOrder,
    withDetail,
    phraseFor,
    boxFor,
  }
})()
