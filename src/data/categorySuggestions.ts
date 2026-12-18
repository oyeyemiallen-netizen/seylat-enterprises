/**
 * Suggests a category for a product from its name, for the "Suggest categories" review screen.
 * Suggestions are never saved on their own: staff review every one and can change or skip it.
 *
 * Rules are checked in order and the first match wins, so more specific rules come first
 * (e.g. "popcorn" before the lollipop rule that matches "pop").
 */

export interface SuggestedCategory {
  /** Category id. Ids of the starting categories are reused; others are created only if accepted. */
  id: string;
  label: string;
}

export const SUGGESTED_CATEGORIES: Record<string, SuggestedCategory> = {
  provisions: { id: 'provisions', label: 'Provisions & Cereals' },
  noodles: { id: 'noodles', label: 'Noodles & Pasta' },
  snacks: { id: 'snacks', label: 'Snacks & Chinchin' },
  biscuits: { id: 'biscuits', label: 'Biscuits' },
  drinks: { id: 'dairy-drinks', label: 'Milk & Drinks' },
  bakery: { id: 'bakery', label: 'Fresh Bread' },
  sweets: { id: 'sweets', label: 'Sweets & Chews' },
  seasoning: { id: 'seasoning-and-spices', label: 'Seasoning & Spices' },
  toiletries: { id: 'toiletries-and-personal-care', label: 'Toiletries & Personal Care' },
  household: { id: 'household-and-cleaning', label: 'Household & Cleaning' },
  stationery: { id: 'stationery-and-toys', label: 'Stationery & Toys' },
};

type Key = keyof typeof SUGGESTED_CATEGORIES;

const RULES: [Key, RegExp][] = [
  // Corrections first: names whose words would otherwise point to the wrong aisle.
  ['stationery', /\b(marbles(?! bubble)|magical dice|comb toy)/i],
  ['sweets', /\b(kremela|kreamela|mikina|milkina|milo choco|miilo choco|choco lait|wakana|milk (ball|block|table|abcd)|3d milk|goodtime milk|coffee bite|cadbury sweet|vita milk candy|lighter lolli|hot peppe \d?\s*(roll|ctn)|peak pop|racing car|ben 10|goodtime orange)/i],
  ['biscuits', /\b(custard pie|chocolate pie|short\s*bread|wafers? cube|all milk by|all butter|rich tea|costa roll)/i],
  ['provisions', /\b(cube sugar|sugar \(|cornflakes?|corn flakes)/i],
  ['snacks', /\b(divinne light|merit plantain)/i],
  // Not products: fees and charges are left alone (no suggestion).
  // Toiletries and personal care
  ['toiletries', /\b(close\s*up|colgate|oracare|pepsodent|oral\s*b|tooth\s*(brush|paste|pick)|tootpaste|toothpick|xtreme|xtraeme|vas[ae]?line|pad\b|pads\b|sanitary|besense|diva|soft\s*care|softcare|shaving|blade|tissue|rubber hair|comb\b|green pro|medicalm|paracetamol|activated char)/i],
  // Household and cleaning (detergents, soaps, matches, candles, batteries…)
  ['household', /\b(hypo|so\s*klin|viva|waw\b|waw soa|fab\b|fab 3|morning fresh|excel|mymy|my my|naira soap|joy soap|eva soap|siri\b|siri |soap|detergent|matches|candle|battery|bulb|mosquito|coil|lighter|incense|glue|plate\b|klin|family care|fressia|fresh glow|eve roll|rite\b|power ctn|robo\b|robo |premier cool|premino|oke bond|mczen bond|ruby|cotton board)/i],
  // Seasoning, spices and cooking sauces
  ['seasoning', /\b(maggi|knorr?\b|knor |seasoning|curry|thyme|masala|crayfish|mr chef|zuri|larso|gino|tomato|festin|sonia|lamore|tasty|cube\b|chicken flavour|onion|pepper|peppe\b|atarodo|lasor|hot\s*pepper|chicken\/jollof|party jol|mamuda|whippy|mayonnaise)/i],
  // Noodles, spaghetti and pasta
  ['noodles', /\b(indomi|indomie|noodle|noddle|nod\b|spag|spagh|pasta|cavat|mimee|minime spag|super\s*pack|superpack|bonita|crown spag|crow spag|auntie b|mamas pride|mama's pride|power pasta|pwer pasta|hungry man|tura)/i],
  // Fresh bread
  ['bakery', /\b(bread\b|yale bread|yumm yale|extra bread|choco bread)/i],
  // Snacks: chinchin, popcorn, peanuts, chips
  ['snacks', /\b(chin\s*chin|chinchin|popcorn|pop corn|peanut|kuli\s*kuli|kulikuli|kuli\b|plantain chip|chip|cheese\s*ball|ballsroll|corn chips|puffy|snax\b|crunchy|phocus|ph (crunchy|kulikuli|peanut)|munch|party chip|popzila|gift popcorn|poppin|dodo\b|spicity)/i],
  // Milk, beverages and drinks
  ['drinks', /\b(milk(?! ?(sweet|candy|ball|bite|y bites|y \*|ose|ina|its|kit))|hollandia|holladia|peak\b|peak |dano|cow ?bell|cow milk|milo|bournvita|three crown|three slate|lipton|tea\b(?! biscuit)|coffee|cofee|nescafe|chivita|happy hour|soda\b|youghurt|yoghurt|cocoa|choco lait|hot chocolate|turis|gold roast|top tea|vita milk(?! candy)|pure bliss|fresh yes|oluji|hi milk|galatic)/i],
  // Provisions: cereals, sugar, salt, oil, margarine, custard and pap
  ['provisions', /\b(golden morn|corn\s*flakes?|cornflake|quaker|oats|semovita|sugar|suger|salt\b|salt |oil\b|olive|margarin|blue\s*band|butter plastic|gp butter|custard|cusard|cstd|pap\b|checkers|checker\b|3 in 1|3in1|sardine|sadine|titus|kleo|sweet corn|good mama|goodmama|de wave|da wave|rafa\b|magik 80|power oil|activa|simas|palm\b|amazing day|dano 750)/i],
  // Biscuits, cookies, wafers and crackers
  ['biscuits', /\b(biscuit|bisciut|cabin|carbin|cookies?|digestive|wafer|shortbread|short bread|beloxxi|cracker|coaster|coster|rich tea|marie\b|noreos?|oreo|cream crackers?|fingers?\b(?! pen)|top biscuit|tea biscuit|nice biscuit|ohh biscuit|butter\s*bite|butterbite|butter bake|choco butter|chocolate butter|chocoring|twist gold|superbite|super bite|rocky bite|magik bite|magic bite|coffee bite|choco bite|secrect bite|milky bites|kemps|kingsway|speedy|happy happy|picnic|twister|whizkid|eggrich|amore|all milk|all butter|7 to 7|3 star|festo|newbisco|big boss|munchkins|munch kins|choco ?tee|choco fibre|choco gems|family choco|john vent|my co choco|gala\b|baba gala|lunch pack|lunch box(?! chewing)|good ?day|2 tasty|n50 biscuit|50 naira biscuit|dozen n50|karaole|gola|farha|chic choc|bama\b|tactac|thins|goodtime (wafer|cookies|digestive)|good time (digestive|cookies)|wao cake|wao (custard|chocolate) pie|custard pie|chocolate pie|kings devon|wafers cube|wafer stix|mini stixi|mini digestive|supreme|tictoc|tictok|choco lion|chinchin chocolate)/i],
  // Sweets, gum, lollipops and candy
  ['sweets', /\b(sweet|candy|candie|lolli|loli|lollipop|toff|tofee|eclair|gum|bubble|chupa|mentos|mint|ginj|ginger|jinja|jinger|alpenliebe|center fr|centre fr|pop\b|pop |pop$|rio pop|lola pop|rainbow|swish|chew|caramel|chocolate box|choco pen|choco candy|coin|injection|pen candy|kelifa|mikina|milkina|milkose|milkits|milikit|milk ball|milk block|milk table|milk abcd|super milk|wakana|goodtime milk|kremela|kreamela|hulk|jumbo|marble|ice cream|ice mint|tomtom|butter mint|double decker|dubble|double bubble|first bubble|choco tee|love choco|big lops|fruity|mr fruit|power mint|super mint|sword|cc stick|bubble stick|messy pop|gas sweet|gun sweet|toy sweet|zorro|gafar|baba blue|awa golden|awa carton|aoao|canoe|chairman|aragon|amazing ctn|fizz|splash|fun pop|lamore|magical|happy rabbit|football|umbrella|space shuttle|tycoon|roundo|parago|pinaco|roco|shabe|tougue|tongue|super kitty|number one|gingin|flute|pure cocoa|milky \*|viva bar|viva 3|pop up|robo|siri|cream toffee|caramel toffee|mfa pouch|choco ?lait|dodo|rambo)/i],
  // Stationery and small toys
  ['stationery', /\b(biro|pencil|leaves|leave pack|marbles|magical dice|comb toy|ring and bangles|toy\b|rubber hair|water bottle bubble)/i],
];

/** Fees and charges are not products customers buy, so they get no suggestion. */
const NOT_A_PRODUCT = /\b(charges?|transfer|transport fee)\b/i;

export function suggestCategory(name: string): (SuggestedCategory & { key: Key }) | null {
  if (NOT_A_PRODUCT.test(name)) return null;
  for (const [key, pattern] of RULES) {
    if (pattern.test(name)) return { key, ...SUGGESTED_CATEGORIES[key] };
  }
  return null;
}
