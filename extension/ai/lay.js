/**
 * Cómo habla el paciente y cómo se escribe en la ficha. Para sumar un sinónimo, basta agregar una línea.
 *
 * - `SLANG`: partes del cuerpo dichas en chileno. Se cambian en la transcripción misma, antes de todo, así
 *   que solo van las que en una consulta no quieren decir otra cosa ("huevo" y "pito" sueltos, no).
 * - `FORMAL`: molestias y antecedentes. Se cambian al final, sobre lo que ya pasó la revisión.
 */
const whole = ([pattern, meant]) => [new RegExp(`(?<!\\p{L})(?:${pattern.source})(?!\\p{L})`, 'giu'), meant]

const ARTICLE = '(el|del|al|un|mi|su|los|mis|sus)'
const MASCULINE = { la: 'el', las: 'los', una: 'un' }
/** "Las bolas" es "los testículos": el artículo cambia con la palabra. */
const his = (word) => (match, article) =>
  article ? `${MASCULINE[article.toLowerCase()] ?? article} ${word}` : word

const SLANG = [
  [/compañón/, 'testículo'],
  [/compañones/, 'testículos'],
  // La voz no conoce "compañón" y suele oír "compañero".
  [new RegExp(`${ARTICLE} compañero(?= (?:derecho|izquierdo))`), '$1 testículo'],
  [/(?:(las|mis|sus) )?(?:bolas|pelotas)(?! de)/, his('testículos')],
  [/(los|mis|sus) cocos/, '$1 testículos'],
  [/(duelen? (?:los|mis)|en (?:los|mis)) huevos/, '$1 testículos'],
  [
    /(duelen? las|duelen? mis|en las|en mis) huevas/,
    (match, lead) => `${lead.replace(/las$/i, 'los')} testículos`,
  ],
  [/los testes/, 'los testículos'],
  [/la puntita(?= del pene)|la punta del pene/, 'el glande'],
  [/la boca del est[oó]mago/, 'el epigastrio'],
  [/aspirin(?:ita|eta)/, 'aspirina'],
  [/las anginas/, 'las amígdalas'],
  [/el galillo/, 'la úvula'],
  [new RegExp(`${ARTICLE} (?:coco|huevo)(?= (?:derecho|izquierdo))`), '$1 testículo'],
  [new RegExp(`${ARTICLE} (?:pichula|pirul[ií]n|pico(?! (?:de|y)(?!\\p{L})))`), '$1 pene'],
  [/(el|del|al|mi|su) pito(?![^.?!]*o[ií](?:do|go|a))/, '$1 pene'],
  [/de la (?:diuca|tula)/, 'del pene'],
  [/a la (?:diuca|tula)/, 'al pene'],
  [/(?:(la|una|mi|su) )?(?:diuca|tula)/, his('pene')],
  [/(?:el )?(?:cuero|pellejo) del pene/, 'el prepucio'],
  [/de la pirula/, 'del pene'],
  [/(?:(la|una|mi|su) )?pirula/, his('pene')],
  [/(?:la )?cabeza del pene/, 'el glande'],
  [/(?:el )?(?:caño|conducto|tubito) (?:de la orina|por donde orino)/, 'la uretra'],
  [/la (?:guata|guatita)/, 'el abdomen'],
  [/la campanilla/, 'la úvula'],
].map(whole)

/**
 * Remedios dichos a medias. Se anotan con el nombre completo y el panel los destaca para la repasada. Solo comienzos que no son otra palabra
 * ni calzan con dos remedios.
 */
export const NICKNAMES = [
  [/tamsu/, 'tamsulosina'],
  [/clopi(?!dogrel)(?:al)?/, 'clopidogrel'],
  [/finas/, 'finasterida'],
  [/dutas/, 'dutasterida'],
  [/solife/, 'solifenacina'],
  [/mirabe/, 'mirabegrón'],
  [/nitrofu/, 'nitrofurantoína'],
  [/cipro(?!floxacin)/, 'ciprofloxacino'],
  [/levoflox(?!acin)/, 'levofloxacino'],
  [/sildena(?!fil)/, 'sildenafilo'],
  [/tadala(?!fil)/, 'tadalafilo'],
  [/metfor(?!min)/, 'metformina'],
  // Con b o con v: al oído es lo mismo.
  [/ator[bv]a(?!statin)/, 'atorvastatina'],
  [/amlo(?!dipin)/, 'amlodipino'],
  [/levotiro(?!xin)/, 'levotiroxina'],
  [/clona(?!zepam)/, 'clonazepam'],
].map(whole)

export const translateSlang = (line) =>
  SLANG.reduce((text, [pattern, meant]) => text.replace(pattern, meant), line)

const SIDE = { derecho: 'derecha', izquierdo: 'izquierda' }
const TO_URINATE =
  '(?:al (?:orinar|mear|hacer pip[ií]|hacer pich[ií])|cuando (?:orina|mea|hace pip[ií]|hace pich[ií]))'
const TIMES = '(\\d+(?: o \\d+)?|una|dos|tres|cuatro|cinco|varias) veces'

const FORMAL = [
  // Como enfermedad, sola: "El azúcar".
  [/(?<=^|\n)(?:el )?az[uú]car(?=\.?(?:$|\n))/, 'diabetes'],
  [new RegExp(`(?:(?:le|me) )?(?:ardor|arde|quemaz[oó]n|quema|dolor|duele) ${TO_URINATE}`), 'disuria'],
  [/(?:sangre en la orina|orina con sangre|(?:orina|mea|orinando|meando) (?:con )?sangre)/, 'hematuria'],
  [
    new RegExp(
      `(?:se )?levanta(?:rse)? ${TIMES} (?:(?:en|por|durante) la noche (?:a )?(?:orinar|mear|hacer pip[ií])|a (?:orinar|mear|hacer pip[ií]) (?:en|por|durante|de) (?:la )?noche)`,
    ),
    'nicturia, $1 veces por noche',
  ],
  [
    /(?:se )?levanta(?:rse)? (?:mucho )?(?:(?:en|por|de|durante) (?:la )?noche )?(?:a )?(?:orinar|mear|hacer pip[ií])(?: (?:en|por|de|durante) (?:la )?noche)?/,
    'nicturia',
  ],
  [/(?:orina|mea|va al baño) (?:muy seguido|a cada rato|muchas veces al d[ií]a)/, 'polaquiuria'],
  [
    /(?:se le (?:escapa|sale) la (?:orina|pichi)|se le escapa el pip[ií]|se orina (?:solo|encima))/,
    'incontinencia urinaria',
  ],
  [/piedras? (?:en|a) (?:el|los) riñ[oó]n(?:es)?|c[aá]lculos? (?:en el|al) riñ[oó]n/, 'litiasis renal'],
  [/piedras? (?:en|a) la vejiga/, 'litiasis vesical'],
  [
    /(?:no se le para(?: bien)?(?: el pene)?|problemas? de erecci[oó]n|problemas? para (?:tener (?:una )?)?erecci[oó]n)/,
    'disfunción eréctil',
  ],
  [/dolor de (?:los )?riñones|dolor (?:en|a) los riñones/, 'dolor lumbar'],
  [/dolor (?:de|en|en el|en los|de los) test[ií]culos?/, 'dolor testicular'],
  [/dolor (?:de|en el) o[ií]do (derecho|izquierdo)/, (match, side) => `otalgia ${SIDE[side.toLowerCase()]}`],
  [/dolor de o[ií]dos?/, 'otalgia'],
  [/dolor (?:de|en la) garganta|dolor al tragar/, 'odinofagia'],
  [/(?:dificultad para tragar|le cuesta tragar)/, 'disfagia'],
  [/(?:zumbidos?|pitidos?|pito) (en|de) (el o[ií]do|los o[ií]dos)/, 'tinnitus en $2'],
  [/(?:le )?zumban? (?:el o[ií]do|los o[ií]dos)/, 'tinnitus'],
  [/(?:sangrado (?:de|por la) nariz|sangre de narices?|(?:le )?sangra (?:de |por )?la nariz)/, 'epistaxis'],
  [/ronquera/, 'disfonía'],
  [/nariz tapada/, 'obstrucción nasal'],
  [/presi[oó]n alta/, 'hipertensión arterial'],
  [/(?:az[uú]car alta|(?:sufre|enferm[oa]) del az[uú]car)/, 'diabetes'],
  [/(?:me |le )?(?:sacaron la ves[ií]cula|operaci[oó]n (?:de|a) la ves[ií]cula)/, 'colecistectomía'],
  [/(?<=Operaci[oó]n: )(?:la )?ves[ií]cula/, 'colecistectomía'],
  [
    /(?:me |le )?(?:sacaron (?:el )?ap[eé]ndice|operaci[oó]n (?:de|al) (?:el )?ap[eé]ndice)|(?<=Operaci[oó]n: )(?:el )?ap[eé]ndice/,
    'apendicectomía',
  ],
  [/(?:me |le )?sacaron las am[ií]gdalas|(?<=Operaci[oó]n: )(?:de )?(?:las )?am[ií]gdalas/, 'amigdalectomía'],
  [/raspaje (?:de (?:la )?|a la )pr[oó]stata/, 'resección transuretral de próstata'],
  // Urología
  [/puntadas? (?:al|en el|en los) riñ[oó]n(?:es)?|dolor al riñ[oó]n/, 'dolor lumbar'],
  [/pus en la orina/, 'piuria'],
  [/(?:sangre en el semen|semen con sangre)/, 'hemospermia'],
  [/no (?:alcanza|alcanzo) a llegar al baño/, 'urgencia miccional'],
  [
    /(?:no (?:puede|puedo|pod[ií]a) (?:orinar|mear|hacer pip[ií])|se (?:le |me )?tap[oó] la orina)/,
    'retención urinaria',
  ],
  [/(?:le |me )?cuesta (?:empezar a )?(?:orinar|mear|hacer pip[ií])/, 'dificultad para iniciar la micción'],
  [/goteo despu[eé]s de (?:orinar|mear)/, 'goteo postmiccional'],
  [
    /(?:bolita|pelotita|bulto|poroto) en el test[ií]culo(?: (derecho|izquierdo))?/,
    (match, side) => `nódulo testicular${side ? ` ${side}` : ''}`,
  ],
  // Otorrino
  [/o[ií]dos? tapados?/, 'plenitud ótica'],
  [/(?:pus|supuraci[oó]n) (?:en|por) el o[ií]do/, 'otorrea'],
  [/(?:agua|agüita) por la nariz|moquea(?:ndo)?(?: mucho)?/, 'rinorrea'],
  [/(?:perd(?:i[oó]|[ií]) el olfato|no (?:siente|siento) (?:los )?olores)/, 'anosmia'],
  [/(?:se (?:qued[oó]|quedo) sin voz)/, 'afonía'],
  // Medicina general
  [/colesterol alto/, 'hipercolesterolemia'],
  [/triglic[eé]ridos altos/, 'hipertrigliceridemia'],
  [/tiroides (?:lenta|baja)/, 'hipotiroidismo'],
  [/infarto al coraz[oó]n/, 'infarto al miocardio'],
  [/(?:derrame|trombosis) cerebral/, 'accidente cerebrovascular'],
  [/acidez(?: (?:al|de) est[oó]mago)?/, 'pirosis'],
  [/estitiquez/, 'constipación'],
  [/falta de aire/, 'disnea'],
  [/(?:puntadas?|dolor) (?:al|en el) pecho/, 'dolor torácico'],
  [/ganas de vomitar/, 'náuseas'],
  [/el az[uú]car alta/, 'la diabetes'],
  [/(?<=^|\n)(?:el )?az[uú]car(?=,? (?:hace|desde))/, 'diabetes'],
  [/(?:la )?grasa en la sangre/, 'dislipidemia'],
  [/hemoglobina,? (?:esa )?(?:del promedio|del az[uú]car),?/, 'hemoglobina glicosilada'],
  [/(?:me |le )?pica (?:como (?:el )?diablo|much[ií]simo|una barbaridad)/, 'prurito intenso'],
  [/colorad([oa])/, (match, ending) => `enrojecid${ending}`],
  [/(?:correr|bajar|subir) (?:bien )?el (?:cuero|pellejo)/, 'retraer el prepucio'],
  // Operaciones
  [/(?:operaci[oó]n de (?:la )?fimosis|(?:me |le )?cortaron el (?:cuero|prepucio))/, 'circuncisión'],
  [/(?:me |le )?cortaron los conductos|operaci[oó]n para no tener (?:más )?hijos/, 'vasectomía'],
  [/(?:me |le )?sacaron la pr[oó]stata/, 'prostatectomía'],
  [/(?:me |le )?sacaron (?:un|el) riñ[oó]n/, 'nefrectomía'],
  [/(?:me |le )?sacaron el [uú]tero/, 'histerectomía'],
  [/operaci[oó]n de (?:la |una )?hernia/, 'hernioplastía'],
].map(whole)

/** "No le arde al orinar" queda "sin disuria", no "no disuria". */
const DENIED =
  /(?<!\p{L})(?:no|sin) (?:(?:le|tiene|hay|presenta) )?(?=(?:disuria|hematuria|nicturia|polaquiuria|disfagia|odinofagia|otalgia|epistaxis|tinnitus|piuria|hemospermia|otorrea|rinorrea|disnea|náuseas|pirosis|constipación)(?!\p{L}))/giu

const capital = (text) =>
  text.replace(/(^|\n|[.] |: )(\p{Ll})/gu, (match, before, letter) => before + letter.toUpperCase())

/** El texto de un campo con los términos médicos. */
export function formalize(text) {
  const formal = FORMAL.reduce((said, [pattern, meant]) => said.replace(pattern, meant), text).replace(
    DENIED,
    'sin ',
  )
  return formal === text ? text : capital(formal)
}

/** Campos que cuentan lo del paciente. En remedios, exámenes e indicaciones no se toca nada. */
export const FORMAL_FIELDS = ['motivo', 'anamnesis', 'hipotesis', 'enfermedades', 'familiares']
