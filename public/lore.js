// Shared by the match and the journal. Reading a fragment never advances the match RNG.
export const LORE_FRAGMENT_DEF = Object.freeze({
  ttl: 75, maxActive: 4, magnetR: 95, pickupR: 26, spawnDelay: 16,
  wreckChance: 0.35, dropChance: 0.5, minEmberDist: 300,
});
export const LORE_FRAGMENT_SOURCES = Object.freeze(['map', 'wreck', 'drop', 'convoy', 'boss', 'shrine', 'core', 'fog']);

/** One Mulberry32 draw from an independently salted seed. */
export function loreHash(seed, salt = 0) {
  const n = (seed + Math.imul(salt, 0x9e3779b9) + 0x6d2b79f5) | 0;
  let t = Math.imul(n ^ (n >>> 15), 1 | n);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export const LORE_CATEGORIES = ['world', 'heroes', 'relics', 'bestiary', 'eclipses', 'field_notes'];
export const LORE_CATEGORY_LABELS = {
  world: 'World + Shrines', heroes: 'Heroes', relics: 'Relics + Synergies',
  bestiary: 'Bestiary', eclipses: 'Eclipses', field_notes: 'Field Notes + Origins',
};

// Rows in each section share their shelf, ID prefix and default illustration.
const sections = {
  maps: { category: 'world', kind: 'map', icon: 'map' },
  shrines: { category: 'world', kind: 'shrine', icon: 'shrine' },
  convoy: { category: 'world', kind: 'convoy', icon: 'convoy' },
  heroes: { category: 'heroes', kind: 'hero', icon: 'crown' },
  relics: { category: 'relics', kind: 'relic', icon: 'relic' },
  synergies: { category: 'relics', kind: 'duo', icon: 'star' },
  bosses: { category: 'bestiary', kind: 'boss', icon: 'boss' },
  specialists: { category: 'bestiary', kind: 'enemy', icon: 'skull' },
  eclipses: { category: 'eclipses', kind: 'eclipse', icon: 'moon' },
  field_notes: { category: 'field_notes', kind: 'note', icon: 'scroll' },
  origin: { category: 'field_notes', kind: 'origin', icon: 'core' },
};

function section(group, rows) {
  const { category, kind, icon: defaultIcon } = sections[group];
  return rows.map(([key, title, source, body, icon = defaultIcon, hint]) => ({
    id: `lore_${kind}_${key}`, title, category, group, icon, source, body, ...(hint && { secret: true, hint }),
  }));
}

export const LORE_ENTRIES = [
  ...section('maps', [
    ['glacier', 'Glacier Basin', 'Ice survey, third sounding',
      'We sank a bell through the ice to measure the depth. On still mornings you can hear it keep pace beneath your skates, long after you turn for home.'],
    ['ruin', 'Sunken Ruin', 'Causeway toll stone',
      'The sea has taken the lower streets. From the bridge you can still pick out the roof pillars by the little heaps of spent shot on their windward sides.'],
    ['caldera', 'Cinder Caldera', 'Kiln watch',
      'After dusk the seams in the outer lanes shine like light under a door. The kiln hands used to count two breaths and step aside to let the mountain through.'],
    ['spire', 'Overgrown Spire', 'Greenwardens’ ledger',
      'The brush grew tall enough to swallow a patrol in a single summer. In the groves the sap still knits our cuts, provided we can agree whose ground it is.'],
  ]),
  ...section('shrines', [
    ['blood_altar', 'Blood Altar', 'Offering bowl',
      'The bowl stands dry until a distant Ember gutters. Then the gifts come rattling up the drain, with the scratch of little claws just behind.'],
    ['relic_forge', 'Cursed Forge', 'Smith’s last invoice',
      'Two walls back home rang like struck iron as I lifted my relic from the coals. The Breakers heard it too.'],
    ['merchant_anvil', 'Merchant’s Anvil', 'Price board',
      'Lay the company Scrap on the scales and listen for the hammer. One tune for a keener relic, one for a sealed chest, one to coax an Ember back to health.'],
  ]),
  ...section('convoy', [
    ['manifest', 'Armored Convoy', 'Waybill in a steel tube',
      'Cargo checked at first light, sixty weight of Scrap and one chest under seal. Six beasts fell in beside the wagon as it took the old circuit, though we paid for no escort.'],
  ]),
  ...section('heroes', [
    ['anvil', 'Anvil', 'Gate watch',
      'Anvil learned to count four quiet seconds in the din of a breach. When the shield hums again, the whole line knows to brace for the lunge.'],
    ['dart', 'Dart', 'Quartermaster’s complaint',
      'I issue Dart one satchel each dawn. By the time I have signed the chit it comes sliding back under the grille, full of warm Scrap.'],
    ['patch', 'Patch', 'Infirmary wall',
      'We taught the wounded to whistle so Patch could find them in the dark. Once, after the line went silent, a single great breath lifted every blanket in the ward.'],
    ['cog', 'Cog', 'Workshop apprentice',
      'Cog walks the firing line with a tuning fork between the teeth. You can tell which end of the line by the quickening chatter of the guns.'],
    ['forge', 'Forge', 'Riveter’s oath',
      'Stand close while Forge works and the sparks settle over your coat like mail. When Aegis rings, even the farthest sentry wears it.'],
    ['cinder', 'Cinder', 'Burnt dispatch',
      'Cinder drew a bright line across the pass and let the pack run through. At a snap of the fingers every coal caught in their fur became a little sun.', 'flame'],
    ['prism', 'Prism', 'Spotter’s glass',
      'I watched the pack tear through Prism on the ridge. Then one rail shot threaded three of them from the next ridge over.', 'prism'],
    ['bramble', 'Bramble', 'Thorn guard',
      'Bramble winds the snare with the same patient hands that braid the dome. We sat under those thorns in a rain of shot and heard it patter back the way it came.', 'bramble'],
  ]),
  ...section('relics', [
    ['hollowpoint', 'Hollow Point', 'Armory sample',
      'The first batch came out of the mold with a bubble in every nose. The proof plate bowed so deep we kept the mold.'],
    ['rapidbolt', 'Rapid Bolt', 'Courier’s gun',
      'A sliver of spring steel runs the length of the bolt. It sends the next round chasing the last before the brass hits the ground.'],
    ['pierce', 'Pierce', 'Range log',
      'We hung a second plate behind the first to catch the splinters. Both now hang on the same nail through the same neat hole.'],
    ['vampiric', 'Vampiric', 'Medic’s quarantine tag',
      'A fine red tube runs from the grip into the cuff. Each time a foe falls, a little color returns to the hand inside.'],
    ['overcharge', 'Overcharge', 'Dynamo plate',
      'The needle sweeps up with every wound dealt or dressed. We had to paint a second scale on the glass.'],
    ['thorns', 'Thorns', 'Hedge smith',
      'The barbs lie flat against the grain of the armor. A claw pressing inward finds a dozen points pressing out.'],
    ['swiftstep', 'Swiftstep', 'Runner’s kit',
      'The soles came off a pair of mail boots found upright in a drift. Run fast enough and the loose gems roll after you like pups.'],
    ['salvager', 'Salvager', 'Breaker yard',
      'Slip the fork under the first rivet and the whole wreck comes apart along its seams. Even the filings come away clean enough to sell.'],
    ['fortifier', 'Fortifier', 'Builder’s square',
      'The extra mark on the blade gives the angle of the old sea walls. Set a brace there and a lighter frame will bear a heavier blow.'],
    ['executioner', 'Executioner', 'Hunter’s sight',
      'The reticle settles of its own accord on the joints of great beasts. It shows the same tender seams on anything close to death.'],
    ['capacitor', 'Capacitor', 'Glassworks stamp',
      'Two leaves of gold float in a jar of storm air. Give them a little peace and they draw a fresh skin of light around you.'],
    ['arc_coil', 'Arc Coil', 'Coil winder',
      'Three turns of copper store the kick of three volleys. On the fourth the wire sings and a second target lights up.'],
    ['cryo_core', 'Cryo Core', 'Basin drill crew',
      'A plug of blue ice came up hot enough to blister the drill. Ever since we set it in the breech, our rounds leave frost in the wounds.'],
    ['ember_heart', 'Ember Heart', 'Hearth keeper',
      'Hold the little stone near home and two beats fall into step. Stay for a while and the ache in your ribs eases.'],
    ['ricochet', 'Ricochet', 'Bank shot medal',
      'A thin brass rim spins free of the slug. At the first impact it takes the shot around a corner in search of fresh trouble.'],
    ['aegis_weave', 'Aegis Weave', 'Loom card',
      'The thread goes taut the moment you commit to a skill. For a few heartbeats it catches blows like a net catches hail.'],
    ['bounty_hunter', 'Bounty Hunter', 'Guild scales',
      'The guild pays by the tooth for common work. Bring the crest of an Elite or the horn of a boss and they fetch the big weights.'],
    ['adrenaline', 'Adrenaline', 'Scout’s ampoule',
      'A kill cracks a bead of bitter oil under the tongue. For two seconds the ground comes flying up to meet your feet.'],
    ['siege_breaker', 'Siege Breaker', 'Demolition permit',
      'This sight came off a gun once used to open condemned tenements. It picks out the load-bearing pins in a rival’s defenses in pale gold.'],
    ['phase_cloak', 'Phase Cloak', 'Tailor’s warning',
      'The lining takes a fraction of a second to follow you into a sprint. Most of the hurt stays behind in the empty folds.'],
    ['tesla_pylon', 'Tesla Pylon', 'Lightning rod patent',
      'Bolt the little crown to a Frost Pylon and watch the rime stand on end. Each second a blue spark leaps from the tallest crystal.'],
    ['scrap_magnet', 'Scrap Magnet', 'Dock salvage license',
      'We used to dredge the harbor with this stone on a rope. Now the wrecks give up their nails from across the road.'],
    ['berserker', 'Berserker', 'Trigger fitting',
      'The governor listens to the pulse in your wrist. When half your strength is spent, it throws the throttle wide.'],
    ['chrono_shard', 'Chrono Shard', 'Broken watch',
      'A fallen foe leaves a little unused time behind. The shard slips it between the teeth of your winding gear.'],
  ]),
  ...section('synergies', [
    ['stormfire', 'Stormfire', 'Burned proof plate',
      'Seat an Arc Coil behind a Hollow Point and the spark forks inside the cup. We found two black silhouettes on the range wall beyond the target.'],
    ['bloodforged', 'Bloodforged', 'Red smith’s pattern',
      'Thread the Vampiric tube through the roots of Thorns. Every claw that tears itself open pays the wearer back in full.'],
    ['gatling', 'Gatling', 'Range captain',
      'Pierce leaves a clean path for Rapid Bolt to follow. The stream runs so fast the rear rank takes nearly the same beating as the front.'],
    ['architect', 'Architect', 'Gun crew roster',
      'A Salvager with a Fortifier square can fit a feed chute from almost any offcut. The nearby Turrets scarcely pause to swallow.'],
    ['shatter_storm', 'Shatter Storm', 'Blue casualty slip',
      'Ricochet puts a spin on the ice left by a Cryo Core. When a frozen beast falls, the splinters fly in every direction.'],
    ['phoenix_protocol', 'Phoenix Protocol', 'Recovery ward',
      'Bind an Ember Heart in Aegis Weave before the last breath. The bearer comes home early, already wrapped in light.'],
    ['chain_lightning', 'Chain Lightning', 'Storm survey',
      'The Tesla Pylon answers the pitch of an Arc Coil. The echo carries the charge across one more gap in the pack.'],
    ['iron_fortress', 'Iron Fortress', 'Mason’s chalk',
      'Look through Siege Breaker at your own gate and mark the weak pins. A Fortifier can brace the nearby walls just where the next blow will land.'],
    ['greed_engine', 'Greed Engine', 'Salvage auction',
      'The Bounty Hunter stamped a guild seal onto a Scrap Magnet. Fresh drops now come up with a second purse of metal clinging underneath.'],
    ['time_warp', 'Time Warp', 'Clock shop receipt',
      'At full discharge, Overcharge drives the Chrono Shard backward through a whole turn. Your skill is ready again and for a moment the world struggles to keep up.'],
  ]),
  ...section('bosses', [
    ['colossus', 'Colossus', 'Foundation report',
      'The masons found a handprint pressed through three courses of flagstone. Four seconds down the road they found another.'],
    ['matriarch', 'Hive Matriarch', 'Nest watch',
      'Five streaks crossed the lantern beam in a fan. Beneath the great shell three new sets of feet were already scrabbling for purchase.'],
    ['sovereign', 'Ash Sovereign', 'Shield bearer',
      'A crown of soot hung where the Sovereign had been. When it settled, the beast stood among us and the light was draining from our shields.'],
    ['leviathan', 'Iron Leviathan', 'Gunner’s sketch',
      'Two guns ride the iron back, each feeding power into the hide below. We pried them loose one at a time and watched the armor dim.'],
    ['void_weaver', 'Void Weaver', 'Beam scar survey',
      'Halfway through the fight the Weaver drew two more bodies out of its shadow. Only one left a memory behind when the sweeping light went out.'],
  ]),
  ...section('specialists', [
    ['leech', 'Leech', 'Ward inspection',
      'We found bright scales in its throat the exact blue of our shields. The cuts along its belly closed as it fed.'],
    ['sapper', 'Sapper', 'Gatehouse orders',
      'Listen for a short hiss at the foot of the wall. A single Sapper can take the whole footing with it.'],
    ['hexer', 'Hexer', 'Patrol log',
      'The Hexer stops to sing even in the thick of a charge. By the last note six of its kin can be running under fresh shields.'],
    ['burrower', 'Burrower', 'Tunnel guard',
      'A hairline crack ran ahead of us through the yard. We had just enough time to jump before the jaws came up through the paving.'],
  ]),
  ...section('eclipses', [
    ['blood_moon', 'Blood Moon', 'Red almanac',
      'Under a red moon the pack lifts its heads while the watch is still a speck on the hill. It covers the distance before the horn runs out of breath.'],
    ['iron_tide', 'Iron Tide', 'Mason’s calendar',
      'The Breakers come two abreast on these nights. In the morning we measure the tide by how far the stones have washed inland.'],
    ['ash_storm', 'Ash Storm', 'Lens keeper',
      'Ash clouds the Turret glass and cakes on every creature in the dark. The first shots go to knocking off that hard gray shell.'],
    ['volatile', 'Volatile', 'Blast crew',
      'A dead Skitter swelled like a bellows and burst in the middle of its pack. The crew waited for the popping to stop before gathering the extra Scrap.'],
    ['solar_flare', 'Solar Flare', 'Day watch',
      'At noon the sun laid a bright circle at my feet. The ground inside it ran like water a moment later, and we brought home more Scrap than our sled could bear.'],
    ['phantom_fog', 'Phantom Fog', 'Lost patrol',
      'Our lamps reached half their usual distance and the far marks faded off the chart. Two scraps of writing drifted past, dry as bone in all that wet.'],
    ['twin_moon', 'Twin Moon', 'Double tide table',
      'Each Ember cast two shadows across the shore. Up each shadow marched a little Colossus.'],
  ]),
  ...section('field_notes', [
    ['1', 'I · The Bell', 'Surveyor’s pocketbook',
      'Our sounding bell came back from the Basin with a name scratched inside the lip. I know the hand because I taught my sister to write.'],
    ['2', 'II · The Crossing', 'Surveyor’s pocketbook',
      'She went down with the lower streets before we ever cast that bell. Today I found her mark again on a pillar above the flood line.'],
    ['3', 'III · The Vent', 'Surveyor’s pocketbook',
      'I held a strip of tin over a glowing seam. As it cooled, the strokes of her name rose in the metal under my thumb.'],
    ['4', 'IV · The Grove', 'Surveyor’s pocketbook',
      'In the quiet of the grove I laid the tin against a root. A hundred voices came up through the wood, each calling someone home.'],
    ['5', 'V · The Reply', 'Surveyor’s pocketbook',
      'Tonight I rang the bell at the very center of the island. From beneath the Core came the two quick knocks we used to share through the nursery wall.'],
  ]),
  ...section('origin', [
    ['first_ember', 'The First Ember', 'Inside the bell',
      'When the sea reached the nursery, my sister cupped the last coal in both hands and whispered every name she knew into it. At dawn we carried its sparks to three shores. The coal is still down here, learning names.',
      'core', 'Seek the oldest memory beneath the Core.'],
  ]),
];

export const LORE_IDS = LORE_ENTRIES.map((e) => e.id);
export const LORE_BY_ID = new Map(LORE_ENTRIES.map((e) => [e.id, e]));
export const LORE_GROUPS = Object.fromEntries(Object.keys(sections).map(group =>
  [group, LORE_ENTRIES.filter(e => e.group === group).map(e => e.id)]));
LORE_GROUPS.bestiary = [...LORE_GROUPS.bosses, ...LORE_GROUPS.specialists];

export function loreIdFor(kind, key) {
  if (!['map', 'shrine', 'hero', 'relic', 'duo', 'boss', 'enemy', 'eclipse'].includes(kind) || typeof key !== 'string') return null;
  const id = `lore_${kind}_${key}`;
  return LORE_BY_ID.has(id) ? id : null;
}

export function nextUnseenFieldNote(seen) {
  const read = seen instanceof Set ? seen : new Set(seen);
  return LORE_GROUPS.field_notes.find(id => !read.has(id)) ?? null;
}

/** Accept ID lists or the keyed definition tables themselves. */
export function validateLoreCatalog({ maps, heroes, relics, synergies, bosses, specialists, shrines, eclipses, icons } = {}) {
  const errors = [], ids = new Set();
  const keys = list => Array.isArray(list) || list instanceof Set ? list : Object.keys(list);
  const pictures = icons && new Set(keys(icons));
  for (const e of LORE_ENTRIES) {
    if (typeof e.id !== 'string' || !/^[a-z0-9_]{1,64}$/.test(e.id)) errors.push(`Invalid lore ID ${e.id}`);
    if (ids.has(e.id)) errors.push(`Duplicate lore ID ${e.id}`);
    ids.add(e.id);
    if (!LORE_CATEGORIES.includes(e.category)) errors.push(`${e.id} has unknown category ${e.category}`);
    if (!Object.hasOwn(sections, e.group) || sections[e.group].category !== e.category)
      errors.push(`${e.id} has invalid group ${e.group}`);
    for (const field of ['title', 'source', 'body', 'icon', ...(e.secret ? ['hint'] : [])]) {
      if (typeof e[field] !== 'string' || !e[field].trim()) errors.push(`${e.id} needs ${field}`);
    }
    if (pictures && !pictures.has(e.icon)) errors.push(`${e.id} has unknown icon ${e.icon}`);
  }
  for (const [group, list] of Object.entries({ maps, heroes, relics, synergies, bosses, specialists, shrines, eclipses })) {
    if (!list) continue;
    for (const key of keys(list)) {
      const id = `lore_${sections[group].kind}_${key}`;
      if (!ids.has(id)) errors.push(`Missing ${id}`);
    }
  }
  return errors;
}
