/** Vocabulario de urología y otorrino, las especialidades de quienes la usan. Le dice a la voz qué palabras esperar, y a `words.js` cuáles son delicadas. */

/** Remedios y diagnósticos frecuentes en otorrino. Sirven para corregir lo mal oído y para no aceptar inventos. */
export const DRUGS =
  `amoxicilina clavulánico azitromicina claritromicina cefadroxilo cefuroximo ciprofloxacino levofloxacino
  clindamicina penicilina mometasona budesonida fluticasona ciclesonida betametasona dexametasona prednisona
  prednisolona hidrocortisona desloratadina loratadina levocetirizina cetirizina bilastina rupatadina clorfenamina
  montelukast oximetazolina xilometazolina pseudoefedrina ipratropio azelastina betahistina cinarizina
  difenidol omeprazol esomeprazol lansoprazol pantoprazol famotidina domperidona paracetamol ibuprofeno naproxeno
  ketoprofeno diclofenaco ketorolaco dipirona metamizol tramadol aspirina losartán valsartán enalapril amlodipino
  atenolol carvedilol bisoprolol hidroclorotiazida furosemida atorvastatina rosuvastatina metformina glibenclamida
  insulina levotiroxina eutirox warfarina acenocumarol rivaroxabán apixabán clopidogrel salbutamol sertralina
  fluoxetina escitalopram clonazepam zolpidem melatonina gabapentina pregabalina vaselina
  dimenhidrinato metoclopramida ondansetrón flunarizina propranolol amitriptilina acetazolamida metilprednisolona
  deflazacort triamcinolona fexofenadina ebastina hidroxicina codeína levodropropizina ambroxol bromhexina
  acetilcisteína aciclovir valaciclovir oseltamivir fluconazol nistatina clotrimazol mupirocina neomicina
  gentamicina tobramicina ceftriaxona cefalexina cotrimoxazol metronidazol doxiciclina candesartán telmisartán
  captopril nifedipino diltiazem espironolactona clortalidona ezetimiba empagliflozina dapagliflozina semaglutida
  sitagliptina alopurinol colchicina celecoxib meloxicam etoricoxib formoterol tiotropio quetiapina venlafaxina
  duloxetina bupropión paroxetina citalopram alprazolam lorazepam diazepam topiramato carbamazepina levetiracetam
  anticonceptivos dabigatrán heparina
  tamsulosina silodosina alfuzosina doxazosina terazosina finasterida dutasterida solifenacina oxibutinina
  tolterodina darifenacina mirabegrón trospio sildenafil sildenafilo tadalafil tadalafilo vardenafilo avanafilo
  nitrofurantoína fosfomicina norfloxacino cefixima fenazopiridina desmopresina bicalutamida enzalutamida
  apalutamida abiraterona leuprolida goserelina degarelix testosterona clomifeno pargeverina escopolamina
  metotrexato hidroxicloroquina leflunomida azatioprina ciclosporina tacrolimus micofenolato sulfasalazina adalimumab
  fólico cianocobalamina ferroso colecalciferol calcitriol alendronato glimepirida gliclazida linagliptina vildagliptina
  pioglitazona liraglutida tirzepatida irbesartán olmesartán lisinopril ramipril nebivolol metoprolol lercanidipino
  verapamilo amiodarona digoxina ivabradina sacubitrilo simvastatina pravastatina fenofibrato gemfibrozilo prasugrel
  ticagrelor edoxabán enoxaparina cilostazol pentoxifilina isosorbida nitroglicerina levodopa pramipexol donepecilo
  memantina lamotrigina valproico fenitoína oxcarbazepina lacosamida litio olanzapina risperidona aripiprazol
  haloperidol mirtazapina trazodona desvenlafaxina vortioxetina imipramina metilfenidato atomoxetina eszopiclona
  clotiazepam bromazepam ciclobenzaprina tizanidina baclofeno piroxicam etodolaco nimesulida clonixinato mefenámico oxicodona morfina metadona buprenorfina fentanilo sumatriptán ergotamina ranitidina sucralfato
  mesalazina loperamida lactulosa bisacodilo simeticona trimebutina rifaximina vancomicina linezolid moxifloxacino
  sulfametoxazol trimetoprima ampicilina cloxacilina flucloxacilina cefazolina eritromicina ivermectina albendazol
  terbinafina ketoconazol itraconazol salmeterol umeclidinio teofilina beclometasona estradiol progesterona
  drospirenona levonorgestrel metimazol propiltiouracilo vibegrón fesoterodina bumetanida torasemida
  aspirineta cardioaspirina tapsin kitadol nefersil proscar avodart combodart zytiga xtandi uvamin monurol
  aerius allegra telfast zyrtec clarinase buscapina tanakan glafornil lipitor ravotril amoval augmentin zitromax viadil pyridium macrodantina cialis viagra duodart omnic secotex vesicare betmiga nasonex avamys rinocort flixonase`.split(
    /\s+/,
  )
export const CONDITIONS =
  `sinusitis rinosinusitis rinitis otitis faringitis laringitis amigdalitis adenoiditis mastoiditis
  epistaxis hipoacusia presbiacusia colesteatoma otosclerosis vértigo tinnitus acúfenos parálisis apnea disfonía
  hiperplasia prostatitis cistitis pielonefritis uretritis litiasis urolitiasis nefrolitiasis hidronefrosis
  hematuria incontinencia varicocele hidrocele fimosis parafimosis balanitis epididimitis orquitis criptorquidia
  hipogonadismo peyronie infertilidad adenocarcinoma nódulos pólipos poliposis reflujo hipertensión diabetes hipotiroidismo hipertiroidismo ménière neuritis vestibular laberintitis asma alergia cáncer
  carcinoma infarto arritmia anticoagulante epilepsia insuficiencia tuberculosis perforación desviación cerumen`.split(
    /\s+/,
  )
export const OTHER_TERMS =
  `próstata prostático vejiga uréter uretra testículo testículos testicular epidídimo escroto glande prepucio
  urocultivo uroflujometría vesicoprostática cistoscopía endoscopía colonoscopía laringoscopía rinoscopía otoscopía artroscopía espermiograma urodinamia creatinina antígeno ureteroscopía litotricia
  nefrolitotomía nefrectomía prostatectomía vasectomía circuncisión orquidopexia cistectomía postmiccional
  inguinal umbilical posicional polaquiuria nicturia disuria tenesmo multiparamétrica gleason foley nasofibroscopía fibroscopía videonistagmografía audiometría impedanciometría timpanometría
  polisomnografía radiografía tomografía ecografía hemograma septoplastía turbinoplastía amigdalectomía
  adenoidectomía timpanoplastía nistagmo epley fonoaudiólogo fonoaudióloga kinesiólogo audífonos tímpano tímpanos amígdalas
  adenoides cornetes tabique mucosa conducto laringe faringe ecotomografía ecocardiograma videolaringoscopía
  uretrocistografía clamidia gonorrea leucocitos nitritos globo parto partos perineo puñopercusión`.split(
    /\s+/,
  )

/** Palabras de cualquier consulta que, sueltas o al empezar, se confunden con otras. */
export const COMMON =
  `alérgico alérgica alergias hipertenso hipertensa diabético diabética prediabético asmático asmática prostática
  vesicoprostática hipertrofia renal lumbar fuma fumo fumaba fumé fiebre orinar orina orino ronca ronco ronquera mareo
  mareada mareado náuseas vómitos vomité zumbido zumban secreción purulenta congestiva remedio remedios comprimido
  comprimidos miligramos gotas puffs espray cada horas urgencia control operado operada operaron vesícula apéndice
  cesárea hernia erección erecciones eyaculación testicular rectal nódulo nódulos cálculo cálculos piedra riñón
  colesterol tiroides migraña artrosis artritis marcapasos fibrilación psiquiatra cardiólogo papá mamá hermano
  hermana abuelo abuela`.split(/\s+/)

/** Frases hechas que la voz parte o cambia por poco. */
export const PHRASES = [
  'ecografía vesicoprostática',
  'cólico renal',
  'cólico nefrítico',
  'vértigo posicional',
  'tacto rectal',
  'globo vesical',
  'antígeno prostático',
  'secreción purulenta',
  'mucosa congestiva',
  'meato medio',
  'fosa nasal',
  'disfunción eréctil',
  'residuo postmiccional',
  'hiperplasia prostática',
  'apnea del sueño',
  'otitis media',
  'cuerdas vocales',
  'tabique desviado',
]

/** Pistas para el reconocimiento de voz: nombres que no son de todos los días y frases que suele confundir. */
export const HINTS = [
  'compañón',
  'compañones',
  ...DRUGS,
  ...CONDITIONS,
  ...OTHER_TERMS,
  'antígeno prostático',
  'hiperplasia prostática benigna',
  'tacto rectal',
  'chorro débil',
  'sangre en la orina',
  'ardor al orinar',
  'se levanta en la noche a orinar',
  'cólico renal',
  'cálculo renal',
  'catéter doble J',
  'sonda Foley',
  'vejiga hiperactiva',
  'disfunción eréctil',
  'eyaculación precoz',
  'residuo postmiccional',
  'ecografía vesicoprostática',
  'resección transuretral',
  'maniobra de Epley',
  'enfermedad de Ménière',
  'vértigo posicional',
  'los oídos se ven normales',
  'le zumban los oídos',
  'qué remedios toma',
  'la veo en dos semanas',
  'lo veo en un mes',
  'suero fisiológico',
  'cuerdas vocales',
  'meato medio',
]

/** Lo que la voz suele oír en vez de otra cosa. Solo confusiones que no quieren decir nada en una consulta. */
export const MISHEARD = [
  [/lav[eé]o/, 'la veo'],
  [/cancel[oó](?= en (?:la|su) familia)/, 'cáncer'],
  [/pre diab[eé]tico/, 'prediabético'],
  [/pre diab[eé]tica/, 'prediabética'],
  [/tarde(?= ha visto sangre)/, 'le arde'],
  [/ardernos/, 'arder no'],
  [/uroco ?cultivo|(?:con )?p?uro cultivo/, 'urocultivo'],
  [/(?:de )?(?:psico|besico|visico|f[ií]sico|vesico) ?prost[aá]tica/, 'vesicoprostática'],
  [/arderno/, 'arder no'],
  [/sangr[ei] ?v[iy]/, 'sangre vi'],
  [/(?<=levant\p{L}+ )con mucha orina/, 'mucho a orinar'],
  [/(?<=c[oó]mo anda la )(?:direcci[oó]n|elecci[oó]n)/, 'erección'],
  [/yo (?:ir[ií]a|dar[ií]a)(?= \d)/, 'yo diría'],
  [/(?:volte[oó]|bot[oó])(?= (?:el|un) c[aá]lculo)/, 'boté'],
  [/(?:puro|uro|euro) flujo ?metr[ií]a|puro ?flujometr[ií]a/, 'uroflujometría'],
  [/pos ?mi[cs]+ional|post[- ]?m?in?[cs]+ional/, 'postmiccional'],
  [/cito ?scop[ií]a/, 'cistoscopía'],
  [/urina/, 'orina'],
  [
    /(?:el|la|lo) (?:avi[oó]n|lavi[oó]n)(?: en)?(?= (?:un|una|dos|tres|cuatro|seis|\d+) (?:d[ií]as?|semanas?|mes(?:es)?))/,
    'la veo en',
  ],
  [/v[ií]deos?(?= (?:se ven|est[aá]n|normales?))/, 'oídos'],
  [/los h[uú]me(?:l|d)os o[ií]dos/, 'le zumban los oídos'],
  [/(?:por ah[ií] )?qui?ero medios(?= (?:toma|usa))/, 'qué remedios'],
  [/(?:me|mi) ni+e+re?|m[ei]n[ií]er[ae]?s?|mi?eniere/, 'Ménière'],
  [/(?<=maniobra (?:de )?)(?:e*p+l[ae]y|epilepsi?[ay]|e play|epli)/, 'Epley'],
  [/pe ese a|p s a|pesea|pe esea/, 'PSA'],
  [/uro ?tac/, 'uroTAC'],
  [/pielo ?tac/, 'pieloTAC'],
  [/doble jota/, 'doble J'],
  [/(?<=sonda )(?:foli|foly|fole|foley)/, 'Foley'],
  [/gl[ei]+[sz]+[oa]n/, 'Gleason'],
  [/movit[eé]/, 'vomité'],
  [/se(?= vomita (?:mucho|mas|más))/, 'si'],
  [/(?<=pcr,? )(?:m?orina|norina|(?:en )?la orina)/, 'en orina'],
  [/paraclamidia/, 'para clamidia'],
  [/[bv]e?dr?[rl]e?l|vdlr/, 'VDRL'],
  [/ulfas?|(?<=a las )(?:sur[fp]as?|u[lr]pas?)/, 'sulfas'],
  [/calzoncill/, 'calzoncillo'],
  [/no seas(?=[^\p{L}]*$)/, 'náuseas'],
  [/(l[oa]|te) quiero ver(?= (?:en|dentro))/, '$1 veo'],
  [/quiero ver(l[oa]|te)(?= (?:en|dentro))/, 'veo'],
  [/mecho/, ''],
  [/like(?= )/, ''],
  [/mari[cz]o(?:sel|cele|c[eé])/, 'varicocele'],
  [/(?:que|ke)tol[aá]co/, 'ketorolaco'],
  [/(?:vis|li)cerina/, 'glicerina'],
  [/[sc]edumen|serumen/, 'cerumen'],
  [/(un[oa]) en ritma/, '$1 arritmia'],
  [/liebre(?= o ardor| alta|\?)/, 'fiebre'],
  [/bye viene/, 'va y viene'],
  [/pielo tacto/, 'pielo TAC'],
  // "De 50" se oye "D50".
  [/d(?=\d{2,4}(?![\d,]))/, 'de '],
  [/cero com a(?= )/, 'cero coma'],
].map(([pattern, meant]) => [new RegExp(`(?<!\\p{L})(?:${pattern.source})(?!\\p{L})`, 'giu'), meant])

/** Enfermedades de siempre, sobre texto sin tildes. */
export const CHRONIC =
  /\b(hipertens[oa]|hipertension|(?:pre)?diabetic[oa]|(?:pre)?diabetes|hipotiroidismo|hipertiroidismo|asmatic[oa]|asma|epilepsia|insuficiencia renal)\b/

/** Nombres de exámenes, sobre texto sin tildes. */
export const EXAMS =
  /radiograf|escaner|\btac\b|resonancia|tomograf|ecograf|audiometr|impedanci|timpanometr|polisomno|poligraf|hemograma|examen|orina completa|^orina$|cultivo|\bpsa\b|antigeno|uroflujo|cistoscop|espermiogram|\w+tac\b|creatinina|urodinam|residuo|uretrocist|cistografia|densitometr|cintigra|biopsia|endoscop|fibroscop|electro|\binr\b|glicemia|prick|\bpcr\b|proteina c|\bvih\b|\bvdrl\b|\btsh\b|\bt4\b|hepatitis|clamidia|gonorrea|citologia|coagulacion|electrolitos|espirometr|mamograf|holter|ferritina|\btest\b|perfil|nistagmo|\bvhit\b|potencial/
