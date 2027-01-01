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
  thaw: { category: 'field_notes', kind: 'thaw', icon: 'scroll' },
  origin: { category: 'field_notes', kind: 'origin', icon: 'core' },
};

function section(group, rows) {
  const { category, kind, icon: defaultIcon } = sections[group];
  return rows.map(([key, title, source, body, icon = defaultIcon, hint]) => ({
    id: `lore_${kind}_${key}`, title, category, group, icon, source, body, ...(hint && { secret: true, hint }),
  }));
}

// lore/canon.md wins wherever an entry differs. What its section 18 does not name of the expansion is outside that canon, so
// those entries are hearsay from the boats, as in campaign-lore.js's Travelers' Tales. The 'thaw' five are section 18's own.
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
    ['marches', 'The Sunk Marches', 'Azure boat, pilot’s marks',
      'At low water you can walk the old streets and read the shop signs. After dark the alleys fill to the thigh, so the crews keep to the viaducts. Whoever laid that dry stone knew about the tide.'],
    ['barge', 'The Provident Deck', 'Two riggers, separately',
      'Both swear they found the old sky-barge moored, with her belts still running and nobody aboard. After dusk the cranes set crates down on painted pads. A shadow on the paint gives you a breath and a half to be elsewhere.'],
    ['hearthvein', 'The Hearthvein Rift', 'Rowing song, Jade boat',
      'The black glass split and pear roots came up through the crack. Lie down among them and your cuts close by morning. Build near the crystal and it hums back through the wall.'],
  ]),
  ...section('shrines', [
    ['blood_altar', 'Blood Altar', 'Keeper’s note, by the stone',
      'An offering here is paid out of your own Ember. The gifts come at once, with the scratch of little claws just behind.'],
    ['relic_forge', 'Cursed Forge', 'Keeper’s note, by the anvil',
      'Two works back home rang like struck iron while Maren Holt’s anvil deepened my Relic. The Breakers heard it too.'],
    ['merchant_anvil', 'Merchant’s Anvil', 'The Oar-Hand’s uncle',
      'Lay the company Scrap on the scales and listen for the hammer. One tune for a keener relic, one for a sealed chest, one to coax an Ember back to health.'],
    ['root_shrine', 'The Pear Sapling', 'Told on the Jade boat',
      'Wren Odell bedded a pear cutting in a crack in the stone, and the boats say it flowered in the snow. Dig thirty Scrap in at its foot and a grove comes up around you. Hold a relic to its bark and it grows stronger in your hand.', 'bramble'],
    ['barge_beacon', 'The Provident Beacon', 'Keeper’s note, by the pylon',
      'Light it and the barge sends down three crates, as it was told to three generations ago. Then it sounds the foghorn. Everything on the island with ears knows where you are standing.'],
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
    ['loom', 'Loom', 'Lock-keeper, Azure Sound',
      'Loom can put a Pressure Lance through a rivet hole and not wet the plate. When the pack came over the breakwater, Loom opened a well in dry ground and it dragged them all back down.'],
    ['vesper', 'Vesper', 'Seed-vault visitor’s book',
      'Vesper asked us not to step on the Rootlings, then sent two of them at a Breaker. The cloud from that Spore Repeater left the beast choking. I stood in the same cloud and my cough cleared.', 'bramble'],
    ['kestrel', 'Kestrel', 'A rigger off the Provident',
      'Kestrel called the drops from the high rail and never wore a line. The harpoon goes out first and Kestrel goes after it. We found the rivets in a neat row, all in the one beast.', 'target'],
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
    ['pyre_brand', 'Pyre Brand', 'Stock iron, Amber boat',
      'It was made to mark crates. Now whatever your craft touches carries the mark for two breaths and a half, and the mark stays lit.', 'fire'],
    ['graft_sap', 'Graft Sap', 'Clay pot, Jade boat',
      'The terrace hands paint it on a cut branch to make it take. Paint it on your wrist and stand by a Wall you trust. The skin draws closed as if you had been planted there.'],
    ['tidestone', 'Tidestone', 'Ballast, Azure boat',
      'We threw it over the side twice and twice it was back in the bilge. Rounds kept beside it come out dripping, and a soaked beast runs as if it were wading.'],
    ['barge_anchor', 'Barge Anchor', 'Two riggers, separately',
      'A fluke off the Provident’s smallest anchor, worn on the belt. Walk and it is only heavy. Stand your ground and the blows land on something larger than you.'],
    ['shatter_lens', 'Shatter Lens', 'Lens keeper',
      'The crack was there when I got it. Look through at anything held fast or frozen stiff and the crack lies along the place to hit.'],
    ['echo_chime', 'Echo Chime', 'Buoy bell, port unknown',
      'It rings once when your craft finds its mark. A little of the effort comes back on the second ring, which nobody else hears.'],
    ['slag_capacitor', 'Slag Capacitor', 'A skiff hand, under oath',
      'I took it for a clinker until it bit me. Break a wreck open with this in your pocket and the last of its charge jumps to you, bright as a coat.'],
    ['hearth_compass', 'Hearth Compass', 'The Oar-Hand’s uncle',
      'The needle points home and nowhere else, so he held it behind him and walked the other way. He said his boots were lighter the moment the hold’s light was off his back.'],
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
    ['living_bastion', 'Living Bastion', 'Told on the Jade boat',
      'Paint Graft Sap along the bubble of a Fortifier and lay it on a cracked Wall. The crack will be shorter when you come back from supper. It wants you close by while it works.'],
    ['tempest_surge', 'Tempest Surge', 'Told on the Azure boat',
      'Every deckhand knows not to hold copper in the wet. Wind an Arc Coil round a Tidestone and let the pack find that out. The spark hits harder in the soaked ones and leaves them no drier.'],
    ['apex_hunter', 'Apex Hunter', 'Told on the Amber boat',
      'The Executioner used to wait until a beast was nearly done. Look along it through a Shatter Lens and it turns in the hand at half. The quick kills leave you warmer than you were.'],
    ['skyline_raider', 'Skyline Raider', 'A rigger off the Provident',
      'Swiftstep boots, a Hearth Compass and a Jump Pad pointed away from home. My bunkmate cleared the yard and the wall after it, landed standing, and the first claws hardly marked him.'],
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
    ['chorus', 'The Chorus', 'The last night aboard, all three crews',
      'Eighty-six died here that the fire did not keep whole, and the boats say this is where the rest of them went. It braced like Anvil, then ran like Dart, then knelt and mended its own like Patch. It never did get the faces right.'],
    ['hollow_star', 'The Hollow Star', 'Lens keeper',
      'It has a dark heart with three pieces of the Shroud turning round it. We shot the rings and they healed. Then someone waited for a gap and shot through that. When the light swings round, stop counting and move.'],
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
    ['warden_husk', 'Aegis-Husk', 'Gate watch',
      'It carries a slab of slag in front of it the way Anvil carries the plate. We wasted a whole belt on the slab. Dart walked round the back.', 'shield'],
    ['obelisk_bearer', 'Cinder-Spire', 'Mason’s calendar',
      'It stops, stoops and plants a black stone, as careful as any mason. Everything near the stone starts to run. Knock the stone down first and argue about the rest afterwards.'],
    ['tetherer', 'Mire-Dragger', 'Tally stick, port unknown',
      'A rope of wet ash came out of the dark and had me by the boot. I could walk, but I could not run, and it was reeling in. Two breaths is a long time to be a fish.'],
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
    ['shroud_fall', 'Shroud Fall', 'Red almanac',
      'Some nights the ring overhead lets go of its slag. Watch the ground for the glow and be off it before the shard comes down. By morning there is good Scrap in the holes, and sometimes a tear.'],
    ['tide_surge', 'King Tide', 'Azure boat, sounding log',
      'The Ringwater came in past every mark we had cut and stood there until dawn. The outer ground was knee deep all the way round. We rowed over places we had walked that noon, and the Scrap we hauled up fetched more.'],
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
  ...section('thaw', [ // each has a cause of its own in achievements.js
    ['hearth_lamp', 'The Hearth Lamp', 'Bess Varrow, bosun of the amber boat',
      'You light it from the whole fire and set it on slag, and the fire’s light goes where the lamp goes. The Tide will not come up through lit ground. We put one on each old seat and lit all three in one breath.', 'flame'],
    ['sun_cradle', 'The Sun-Cradle', 'Maren Holt, on the back of the drawing',
      'A frame to hold a fire in the high air. I drew it before I had seen the fire, and gave it up when I learned the weight. In the end we made it out of the old chain cradle, which had carried the Ember once already.', 'blueprint'],
    ['lockers', 'Ninety-One Lockers', 'The Provident’s log',
      'Stores ran out in the third year. Decks, bulkheads and six ballast coils have since been cut up and dropped. The lockers have not been touched. They were entered as belongings and not as stores.', 'convoy'],
    ['graft', 'The Graft', 'Patch, notes on a pear',
      'Cut two living things, hold them together, and wait for them to heal. If it takes, they are one tree. This one has two doors. Go down by the fire on the barge and you may stand up again by the fire on the Rise.', 'bramble'],
    ['vigil', 'The Thaw Vigil', 'Tamsin Lir, Hearthkeeper',
      'The holds still keep their matches, as drill and as remembrance. A fire that falls is banked, and lit again from the tree in the morning. Nobody strikes anything. The youngest Keeper waters the pear.', 'flag'],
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
