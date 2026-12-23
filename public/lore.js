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

// lore/canon.md wins wherever an entry differs. The expansion is outside that canon, so its entries are hearsay from the
// boats, as in campaign-lore.js's Travelers' Tales.
export const LORE_ENTRIES = [
  ...section('maps', [
    ['glacier', 'Glacier Basin', 'Azure boat, sounding log',
      'The crews call it the Basin once Frostfall has the island. We sank a bell through the ice to measure the depth. On still mornings you can hear it keep pace beneath your skates, long after you turn for home.'],
    ['ruin', 'Sunken Ruin', 'The cook of the Azure boat',
      'The sea took the lower streets of that second shore. From the bridge, he says, you can still pick out the pillars by the little heaps of spent shot on their windward sides.'],
    ['caldera', 'Cinder Caldera', 'The Oar-Hand’s uncle',
      'After dusk, he said, the seams in the outer lanes shine like light under a door. You count two breaths and step aside to let the ground through.'],
    ['spire', 'Overgrown Spire', 'Rowing song, Jade boat',
      'The brush grew tall enough to swallow a patrol in a single Thaw. In the groves the sap still knits our cuts, provided we can agree whose ground it is.'],
  ]),
  ...section('shrines', [
    ['blood_altar', 'Blood Altar', 'Keeper’s note, by the stone',
      'An offering here is paid out of your own Ember. The gifts come at once, with the scratch of little claws just behind.'],
    ['relic_forge', 'Cursed Forge', 'Keeper’s note, by the anvil',
      'Two works back home rang like struck iron while Maren Holt’s anvil deepened my Relic. The Breakers heard it too.'],
    ['merchant_anvil', 'Merchant’s Anvil', 'The Oar-Hand’s uncle',
      'Lay the company Scrap on the scales and listen for the hammer. One tune for a keener relic, one for a sealed chest, one to coax an Ember back to health.'],
  ]),
  ...section('convoy', [
    ['manifest', 'Armored Convoy', 'Waybill, sworn to by three rowers',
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
    ['cinder', 'Cinder', 'The Oar-Hand’s uncle',
      'Cinder drew a bright line across the pass and let the pack run through. At a snap of the fingers every coal caught in their fur became a little sun.', 'flame'],
    ['prism', 'Prism', 'The cook of the Azure boat',
      'I watched the pack tear through Prism on the ridge. Then one rail shot threaded three of them from the next ridge over.', 'prism'],
    ['bramble', 'Bramble', 'Rowing song, Jade boat',
      'Bramble winds the snare with the same patient hands that braid the dome. We sat under those thorns in a rain of shot and heard it patter back the way it came.', 'bramble'],
  ]),
  ...section('relics', [
    ['hollowpoint', 'Hollow Point', 'Dace Unwin, gate-corporal',
      'Foundry shot, cast hollow at the gate. He would not say why. The first proof plate bowed so deep that he kept it.'],
    ['rapidbolt', 'Rapid Bolt', 'Petra Loam, signal-gunner',
      'A cycling bolt from a signal gun. It sends the next round chasing the last before the brass hits the ground. Loam talked at about the same speed.'],
    ['pierce', 'Pierce', 'Tam Orrel, spiker',
      'A Jade vine-spike, made to go through one trunk and into the next. We hung a second plate behind the first, and both now hang on one nail through the same neat hole.'],
    ['vampiric', 'Vampiric', 'Halla Reeve, surgeon',
      'A fine red coil runs from the grip into the cuff. Each time a foe falls, a little color returns to the hand inside. Reeve never wasted anything.'],
    ['overcharge', 'Overcharge', 'Fen Ostrow, relay-keeper',
      'A relay cell, wound past its rating. The needle sweeps up with every wound dealt or dressed. Ostrow had to paint a second scale on the glass.'],
    ['thorns', 'Thorns', 'Bryn Aldous, thorn-warden',
      'Bramble-mail from the Terraces. The barbs lie flat until a claw presses inward, and then a dozen points press out. Aldous cut himself on it every day.'],
    ['swiftstep', 'Swiftstep', 'Kit Sorrel, deck-runner',
      'Boots made for a wet deck. Run fast enough in them and the loose gems roll after you like pups.'],
    ['salvager', 'Salvager', 'Hob Dray, wreck-diver',
      'Slip the hook under the first rivet and the whole wreck comes apart along its seams. Dray taught Sael Venn the trick of it.'],
    ['fortifier', 'Fortifier', 'Yusta Kell, mason',
      'A breakwater level with one extra mark on the glass. Set a brace to that mark and a lighter frame will bear a heavier blow.'],
    ['executioner', 'Executioner', 'Avel Morn, gate-judge',
      'A tally-knife, notched along the spine. In the hand it turns of its own accord toward great beasts, and toward anything close to death.'],
    ['capacitor', 'Capacitor', 'Lorne Hadley, quartermaster',
      'A spare cell from the Provident, signed for in full. Give it a little peace and it draws a fresh skin of light around you.'],
    ['arc_coil', 'Arc Coil', 'Nell Wick’s lightning rod',
      'Three turns of copper store the kick of three volleys. On the fourth the wire sings and a second target lights up. It never worked the way she meant.'],
    ['cryo_core', 'Cryo Core', 'The cook of the Azure boat',
      'A lump of the deep Greywater that never learned to melt. Set it in the breech and your rounds leave frost in the wounds.'],
    ['ember_heart', 'Ember Heart', 'Told on the Jade boat',
      'Hold the little stone near home and two beats fall into step. Stay for a while and the ache in your ribs eases.'],
    ['ricochet', 'Ricochet', 'A skiff hand, under oath',
      'A thin brass rim spins free of the slug. At the first impact it takes the shot around a corner in search of fresh trouble.'],
    ['aegis_weave', 'Aegis Weave', 'Sailmaker, Azure boat',
      'The thread goes taut the moment you commit to a skill. For a few heartbeats it catches blows like a net catches hail.'],
    ['bounty_hunter', 'Bounty Hunter', 'Tally stick, port unknown',
      'Common work earns a scratch on the stick. Bring in the crown of an Elite or the horn of a boss and the notch is cut deep.'],
    ['adrenaline', 'Adrenaline', 'Stoppered flask, Amber boat',
      'A kill puts a drop of bitter oil under the tongue. For two seconds the ground comes flying up to meet your feet.'],
    ['siege_breaker', 'Siege Breaker', 'A wedge with no owner',
      'They say it once opened a slag-glass Wall that was not its own. It finds the weak pins in a rival’s defenses by touch.'],
    ['phase_cloak', 'Phase Cloak', 'Oilskin, Azure boat',
      'The lining takes a fraction of a second to follow you into a sprint. Some of the hurt stays behind in the empty folds.'],
    ['tesla_pylon', 'Tesla Pylon', 'Told on the Amber boat',
      'Bolt the little crown to a Frost Pylon and watch the rime stand on end. Each second a blue spark leaps from the tallest crystal.'],
    ['scrap_magnet', 'Scrap Magnet', 'Every oar-hand’s lost lodestone',
      'We used to dredge the harbor with this stone on a rope. Now the wrecks give up their nails from across the road.'],
    ['berserker', 'Berserker', 'Red rag, tied on late',
      'Tie it on when things go badly. Once half your strength is spent, your gun stops waiting for you.'],
    ['chrono_shard', 'Chrono Shard', 'Teller unknown',
      'A fallen foe leaves a little unused time behind. The shard slips it between the teeth of your winding gear.'],
  ]),
  ...section('synergies', [
    ['stormfire', 'Stormfire', 'Dace Unwin and Nell Wick',
      'He had heavy shot and she had lightning, and they argued about both. Seat her coil behind his hollow round and the spark forks inside it.'],
    ['bloodforged', 'Bloodforged', 'Halla Reeve and Bryn Aldous',
      'The surgeon’s coil, threaded through her patient’s mail. Every claw that tears itself open pays the wearer back in full.'],
    ['gatling', 'Gatling', 'Petra Loam and Tam Orrel',
      'One post, two guns. The stream runs so fast that the rear rank takes nearly the same beating as the front.'],
    ['architect', 'Architect', 'Yusta Kell and Hob Dray',
      'The diver found the stone and the mason built with it. Between them they could fit a feed chute from almost any offcut, and the nearby Turrets scarcely pause to swallow.'],
    ['shatter_storm', 'Shatter Storm', 'Told on the Azure boat',
      'Ricochet puts a spin on the ice left by a Cryo Core. When a frozen beast falls, the splinters fly in every direction.'],
    ['phoenix_protocol', 'Phoenix Protocol', 'Told on the Jade boat',
      'Bind an Ember Heart in Aegis Weave before the last breath. The bearer comes home early, already wrapped in light.'],
    ['chain_lightning', 'Chain Lightning', 'Told on the Amber boat',
      'The Tesla Pylon answers the pitch of an Arc Coil. The echo carries the charge across one more gap in the pack.'],
    ['iron_fortress', 'Iron Fortress', 'Told on the Azure boat',
      'Press the Siege Breaker to your own gate and it finds the weak pins. A Fortifier can then brace the nearby walls just where the next blow will land.'],
    ['greed_engine', 'Greed Engine', 'Told on the Amber boat',
      'Tie the Bounty Hunter’s tally to a Scrap Magnet. Fresh drops come up with a second purse of metal clinging underneath.'],
    ['time_warp', 'Time Warp', 'Teller unknown',
      'At full discharge, Overcharge drives the Chrono Shard backward through a whole turn. Your skill is ready again and for a moment the world struggles to keep up.'],
  ]),
  ...section('bosses', [
    ['colossus', 'Colossus', 'Foundation report',
      'The masons found a handprint pressed through three courses of flagstone. Four seconds down the road they found another.'],
    ['matriarch', 'Hive Matriarch', 'Nest watch',
      'Five streaks crossed the lantern beam in a fan. Beneath the great shell three new sets of feet were already scrabbling for purchase.'],
    ['sovereign', 'Ash Sovereign', 'Shield bearer',
      'A crown of soot hung where the Sovereign had been. When it settled, the beast stood among us and the light was draining from our shields.'],
    ['leviathan', 'Iron Leviathan', 'The last night aboard, Amber crew',
      'Two guns ride the iron back, each feeding power into the hide below. Amber swears they pried them loose one at a time and watched the armor dim. The Keepers count three Tyrants and no more.'],
    ['void_weaver', 'Void Weaver', 'The last night aboard, Azure crew',
      'Hurt it, and the Weaver draws two more bodies out of its shadow. Only one leaves a memory behind when the sweeping light goes out.'],
  ]),
  ...section('specialists', [
    ['leech', 'Leech', 'The Oar-Hand’s uncle',
      'We found bright scales in its throat the exact blue of our shields. The cuts along its belly closed as it fed.'],
    ['sapper', 'Sapper', 'The cook of the Azure boat',
      'Listen for a short hiss at the foot of the wall. A single Sapper can take the whole footing with it.'],
    ['hexer', 'Hexer', 'Rowing song, Jade boat',
      'The Hexer stops to sing even in the thick of a charge. By the last note six of its kin can be running under fresh shields.'],
    ['burrower', 'Burrower', 'The Oar-Hand’s uncle',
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
    ['solar_flare', 'Solar Flare', 'The Oar-Hand’s uncle',
      'At noon the sun laid a bright circle at my feet. The ground inside it ran like water a moment later, and we brought home more Scrap than our sled could bear.'],
    ['phantom_fog', 'Phantom Fog', 'Told on the Jade boat',
      'Our lamps reached half their usual distance and the far marks faded off the chart. Two scraps of writing drifted past, dry as bone in all that wet.'],
    ['twin_moon', 'Twin Moon', 'The last night aboard, Jade crew',
      'Each Ember cast two shadows across the slag. Up each shadow marched a little Colossus.'],
  ]),
  ...section('field_notes', [
    ['1', 'I · The Bell', 'Surveyor’s pocketbook',
      'Our sounding bell came back from the Greywater with a name scratched inside the lip. I know the hand because I taught my sister to write.'],
    ['2', 'II · The Wreck', 'Surveyor’s pocketbook',
      'She was a diver, and the Sunk Marches kept her nine years ago. Today I found her mark again, on wreckage the night tide left below the hold.'],
    ['3', 'III · The Seam', 'Surveyor’s pocketbook',
      'I held a strip of tin over a warm seam by the Hearthwell. As it cooled, the strokes of her name rose in the metal under my thumb.'],
    ['4', 'IV · The Voices', 'Surveyor’s pocketbook',
      'At dusk I laid the tin against the slag. A crowd of voices came up through it, and hers was one of them. All of them said the same thing. Come home.'],
    ['5', 'V · The Reply', 'Surveyor’s pocketbook',
      'Tonight I rang the bell at the Hearthwell. From below came the two quick knocks we used to share through the nursery wall. The Keepers have asked me to sleep on the boat.'],
  ]),
  ...section('origin', [
    ['first_ember', 'The First Ember', 'Scratched under Maren Holt’s anvil',
      'It burned amber when it was whole, and it took all ninety-one of us a day to carry it. On the fifth night I put it on this anvil and struck it in three, so that no one night can put out all of it. I still hear the third blow.',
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
