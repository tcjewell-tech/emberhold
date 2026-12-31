// Emberhold campaign lore: speakers, mission scripts, the Salvage Record and the War Table text.
// Plain data and lookups only. lore/canon.md wins wherever this file and a chapter differ.
// The fifteen missions of Book I keep to classic canon, and Book II (campaign-lore-act5.js, -act6.js) to section 18 of it.
// Everything else from the expansion lives in the Travelers' Tales, TRAVELER_JOURNAL and the 'traveler_echo' Remembrances.

import { act5Scripts, act5Records } from './campaign-lore-act5.js';
import { act6Scripts, act6Records } from './campaign-lore-act6.js';
import { tales2Scripts, TALES2_JOURNAL } from './campaign-lore-tales2.js';

const who = (id, name, title, role, faction, era, tone, colorToken, portrait = id) =>
  ({ id, name, title, role, faction, era, portrait, tone, colorToken });

export const SPEAKERS = {
  narrator: who('narrator', 'Narrator', 'The Record', 'Voice of the chronicle', 'none', 'both', 'measured', '--gold'),

  // The present vigil, 262 D.
  wren: who('wren', 'Wren Odell', 'Spark', "Seedkeeper's apprentice", 'jade', '262D', 'curious, frank', '--good'),
  tamsin: who('tamsin', 'Tamsin Lir', 'Hearthkeeper', 'Keeper-in-charge of the Greenstep', 'jade', '262D', 'stern, fair', '--good'),
  corin: who('corin', 'Corin Marrow', 'Keeper', 'Old Azure Keeper', 'azure', '262D', 'dry, tired', '--accent'),
  dessa: who('dessa', 'Dessa Cael', 'Hearthwright', 'Keeper-in-charge of Brazier Rise', 'amber', '262D', 'loud, practical', '--ember'),

  // The Five: one crew, remembered by three fires.
  anvil: who('anvil', 'Orrin Brask', 'Anvil', 'Vanguard', 'compact', 'both', 'grave, polite', '--ember'),
  dart: who('dart', 'Sael Venn', 'Dart', 'Striker', 'compact', 'both', 'wry, fast', '--accent'),
  patch: who('patch', 'Imre Tallow', 'Patch', 'Medic', 'compact', 'both', 'quiet, exact', '--good'),
  cog: who('cog', 'Nell Wick', 'Cog', 'Engineer', 'compact', 'both', 'quick, sharp', '--gold'),
  forge: who('forge', 'Maren Holt', 'Forge', 'Support', 'compact', 'both', 'slow, dry', '--arcane'),

  // The captains of the Crossing, 187 D.
  idris: who('idris', 'Idris Cael', 'Forgemaster', 'Captain of the Hearthwrights', 'amber', '187D', 'blunt, urgent', '--ember'),
  thessa: who('thessa', 'Thessa Marrow', 'Warden-Admiral', 'Captain of the Tidewardens', 'azure', '187D', 'level, hard', '--accent'),
  onwe: who('onwe', 'Onwe Lir', 'Seedkeeper', 'Captain of the Seedkeepers', 'jade', '187D', 'gentle, stubborn', '--good'),

  // The same heroes under another fire.
  azure_dart: who('azure_dart', 'Sael Venn of Azure', 'Dart', 'Rival Striker', 'azure', '262D', 'flat, exact', '--accent', 'dart'),
  amber_dart: who('amber_dart', 'Sael Venn of Amber', 'Dart', 'Rival Striker', 'amber', '262D', 'grinning, reckless', '--ember', 'dart'),
  azure_anvil: who('azure_anvil', 'Orrin Brask of Azure', 'Anvil', 'Rival Vanguard', 'azure', '262D', 'spare, formal', '--accent', 'anvil'),
  amber_anvil: who('amber_anvil', 'Orrin Brask of Amber', 'Anvil', 'Rival Vanguard', 'amber', '262D', 'hearty, grave', '--ember', 'anvil'),

  // Book II, 263 D.
  joss: who('joss', 'Joss Pellow', 'Boatman', 'Rows the green boat, and blows its horn', 'travelers', '263D', 'wary, plain', '--good'),
  ilka: who('ilka', 'Ilsabet Rusk', 'Ilka', 'Steers the blue boat. A Keeper once', 'azure', '263D', 'level, private', '--accent'),
  bess: who('bess', 'Bess Varrow', 'Bosun', 'Bosun of the amber boat', 'amber', '263D', 'very loud, kind', '--ember'),
  provident: who('provident', 'The Provident', 'Sky-barge', 'It speaks in Nell Wick\'s voice, in pieces', 'compact', '263D', 'flat, patient', '--gold'),
  chorus: who('chorus', 'The Chorus', 'The eighty-six', 'Everyone the fire did not remember', 'tide', '263D', 'all at once', '--arcane'),
  hollow_star: who('hollow_star', 'The Hollow Star', 'Apex Tyrant', 'The hole where the heart was', 'tide', '263D', 'wordless', '--bad'),
  kestrel: who('kestrel', 'Kestrel', 'Skirmisher', "Travelers' tale hero", 'travelers', 'tales', 'brisk, airy', '--accent'),
  loom: who('loom', 'Loom', 'Lock-keeper', "Travelers' tale hero", 'travelers', 'tales', 'slow, steady', '--accent'),
  vesper: who('vesper', 'Vesper', 'Bio-alchemist', "Travelers' tale hero", 'travelers', 'tales', 'soft, curious', '--good'),

  // The Tide.
  sovereign: who('sovereign', 'The Ash Sovereign', 'Third Tyrant', 'The only thing in the Tide with a will', 'tide', 'both', 'many voices, gentle', '--arcane'),
  colossus: who('colossus', 'The Colossus', 'First Tyrant', 'The ash answering a wall', 'tide', 'both', 'wordless', '--bad'),
  matriarch: who('matriarch', 'The Hive Matriarch', 'Second Tyrant', 'The night the ash learned to breed', 'tide', 'both', 'wordless', '--bad'),

  // Travelers' Tales. Rumours told on the Ringwater boats, outside the canon of the Five.
  traveler: who('traveler', 'The Oar-Hand', 'Storyteller', 'Boat-crew teller of tales', 'travelers', 'tales', 'easy, sly', '--gold'),
  boatman: who('boatman', 'The Boatman', 'Greenstep skiff', 'Not a Keeper', 'travelers', '262D', 'wary, plain', '--gold', 'traveler'),
  cinder: who('cinder', 'Cinder', 'Pyromancer', "Travelers' tale hero", 'travelers', 'tales', 'hot, cheerful', '--ember'),
  prism: who('prism', 'Prism', 'Marksman', "Travelers' tale hero", 'travelers', 'tales', 'cool, precise', '--arcane'),
  bramble: who('bramble', 'Bramble', 'Controller', "Travelers' tale hero", 'travelers', 'tales', 'patient, grim', '--good'),
  leviathan: who('leviathan', 'The Iron Leviathan', 'Rumoured Tyrant', "Travelers' tale boss", 'tide', 'tales', 'grinding', '--bad'),
  void_weaver: who('void_weaver', 'The Void Weaver', 'Rumoured Tyrant', "Travelers' tale boss", 'tide', 'tales', 'thin, doubled', '--arcane'),
};

// One dialogue line. A wrong speaker id throws here, at load.
const say = (speaker, tone, text, beat) =>
  ({ speaker, portrait: SPEAKERS[speaker].portrait, tone, text, ...(beat && { beat }) });

export const MISSION_SCRIPTS = {
  // ----------------------------------------------------------------------------------------
  // Prologue, 187 D.
  // ----------------------------------------------------------------------------------------
  p1_cradle: {
    id: 'p1_cradle',
    title: 'The Chain Cradle',
    subtitle: 'Day 1, 187 D.',
    era: '187D',
    act: 'prologue',
    region: 'hearthwell',
    canonSource: 'lore/chapters/06-the-anvil.md',
    summary: 'Ninety-one people carry the Ember, whole, from the Hearthwell up to the north hearthstone. Nobody has died yet.',
    recordUnlocked: null,
    briefing: [
      say('narrator', 'measured', 'Three ships and a sky-barge. Ninety-one people. One fire, the colour of honey, lying in the middle of a crater.', 'arrival'),
      say('idris', 'urgent', 'There is a hearthstone on the north rise. We seat it there, whole, and then we talk about ships.', 'orders'),
      say('thessa', 'level', 'We seat it. The talking about ships can wait until somebody has walked the shore.', 'orders'),
      say('onwe', 'gentle', 'Carry it gently. We do not yet know what it feels.', 'orders'),
      say('forge', 'dry', "It's ship's chain in nine parts. It will hold if ninety-one of you lift together. I keep my forge here, for the heat.", 'cradle'),
      say('dart', 'wry', 'I got you through the Marches. Nobody told me the job included lifting.', 'banter'),
      say('anvil', 'grave', 'Good morning. I have the front left.', 'ready'),
    ],
    commsByTrigger: {
      start: [
        say('forge', 'slow', 'Chains up. Together, on my count. Nobody be a hero.'),
        say('patch', 'quiet', "It's warm. It seems to lean toward whoever talks to it."),
      ],
      phase_1: [
        say('cog', 'quick', 'Heel to toe. If the cradle tips, let go of nothing and swear at me later.'),
        say('dart', 'fast', 'Soft ground ahead. Go left. I always go left.'),
      ],
      phase_2: [
        say('idris', 'urgent', 'Halfway. Change hands on the chains, do not set it down.'),
        say('thessa', 'level', 'Mind the slope. A third of us are walking backwards.'),
      ],
      phase_3: [
        say('onwe', 'gentle', 'The hearthstone. Lower it as you would set down a sleeping child.'),
        say('cog', 'sharp', "A child the size of a house. Yes. Gently. It's sums, not poetry."),
      ],
      first_blood: [
        say('patch', 'quiet', 'A burned palm. The first hurt of the Crossing, and it is only a chain.'),
        say('forge', 'dry', 'Wrap it and take your place. Iron does not care.'),
      ],
      hero_down: [
        say('anvil', 'grave', 'A porter is down with cramp. I have his chain. I have two chains.'),
      ],
      ember_low: [
        say('forge', 'urgent', 'The fire is dipping. Keep the cradle level or we scrape its heart on the slag.'),
        say('onwe', 'gentle', 'Steady. Talk to it. It settles when we talk.'),
      ],
      boss_arrival: [
        say('dart', 'fast', 'The slag just moved. Tell me that was the fire settling.'),
        say('forge', 'slow', 'It was the fire settling. Walk on. Daylight is not for wondering.'),
      ],
      secondary_done: [
        say('cog', 'quick', 'Camp is pegged round the stone. Nobody paid me for the layout.'),
      ],
      crew_rally: [
        say('anvil', 'grave', 'Hands, everyone. I have shaken all of yours once. I would like to count them now.'),
        say('dart', 'wry', 'Do not let him start. It took an hour last time.'),
      ],
      victory: [
        say('idris', 'blunt', 'Seated. Whole. Write that down with the hour.'),
        say('forge', 'dry', "Well. That's the heavy work done."),
      ],
      defeat: [
        say('forge', 'grave', 'The chains slipped. Get your backs under it. We lift again.'),
        say('thessa', 'level', 'Nobody leaves it lying on open slag. Again.'),
      ],
    },
    debriefing: [
      say('narrator', 'measured', 'It took all ninety-one of them and the whole day. Camp is raised round the fire.'),
      say('patch', 'quiet', 'I asked it if it was alive. It purred. I will ask again tomorrow.'),
      say('cog', 'quick', "There's a roof on the store that leaks. I'll nail it in the morning."),
      say('narrator', 'grave', 'At dusk there is water in the trench that was dry at noon. The night tide is coming up through the slag.'),
    ],
  },

  p2_first_night: {
    id: 'p2_first_night',
    title: 'Count Fourteen',
    subtitle: 'Night 1, 187 D.',
    era: '187D',
    act: 'prologue',
    region: 'brazier_rise',
    canonSource: 'lore/record/02-first-night.md',
    summary: 'The Tide rises for the first time. A trench, no Walls, and Maren still down at the well. Hold the east gap until dawn.',
    recordUnlocked: null,
    briefing: [
      say('cog', 'quick', "Watch log, acting watch, that's me. Ground at the east stakes is getting cold.", 'dusk'),
      say('patch', 'quiet', 'There is water in the trench. There was none at noon.', 'dusk'),
      say('idris', 'blunt', 'Probably seep. Nobody fires until I say.', 'orders'),
      say('anvil', 'grave', 'Something is standing up, Captain. I ask leave to fire.', 'sighting'),
      say('idris', 'urgent', 'Wait.', 'sighting'),
      say('dart', 'fast', "Fourteen of them. No eyes. All looking at the fire. I don't think they'll wait.", 'rising'),
    ],
    commsByTrigger: {
      start: [
        say('cog', 'quick', "Count fourteen. They're facing the Ember. Not one of them is facing us."),
        say('onwe', 'urgent', 'Do not let them touch it!'),
      ],
      phase_1: [
        say('anvil', 'grave', 'Six down. They come apart like wet ash.'),
        say('cog', 'sharp', 'Count thirty. They come up behind the ones we drop.'),
      ],
      phase_2: [
        say('patch', 'quiet', 'The porter stood still and they ran round him. Then he moved, and was in the way.'),
        say('cog', 'quick', "I've stopped counting. Writing the time instead."),
      ],
      phase_3: [
        say('dart', 'fast', 'East trench is gone! I am up on the cradle stones with the lamp.'),
        say('anvil', 'grave', 'I have the gap. Four of the gate-guard with me. Go and see to the others.'),
      ],
      first_blood: [
        say('dart', 'wry', 'It bit the porter. It has no mouth and it bit him.'),
        say('patch', 'quiet', 'Hold still. Whatever bit you, it is ash now.'),
      ],
      hero_down: [
        say('patch', 'urgent', "Man down at the stakes. Cover me, I can't carry and count."),
      ],
      ember_low: [
        say('onwe', 'urgent', 'It is all over the fire. Clear them off it, please, clear them off!'),
        say('idris', 'urgent', 'Every gun on the stone. Every one!'),
      ],
      boss_arrival: [
        say('cog', 'sharp', "Anvil down. Brask down. East gap. Three on him. That's what I'm writing."),
        say('patch', 'urgent', 'I have his collar. They are letting me through. They are looking at the fire.'),
      ],
      second_wind: [
        say('patch', 'quiet', 'I put him by the fire because it was warm. I could not think where else.'),
        say('cog', 'sharp', "Eight breaths. Brask is standing up. I am writing what I see."),
        say('anvil', 'grave', 'I remember being very cold. And then I remember being annoyed.'),
      ],
      secondary_done: [
        say('dart', 'fast', 'The porters call them skitters. The name is catching. So are they.'),
      ],
      victory: [
        say('cog', 'quick', "Sky's gone grey all at once. Nothing more coming up through the slag."),
        say('forge', 'slow', 'I walked up from the well. Nothing came near the forge. They went straight past it.'),
      ],
      defeat: [
        say('narrator', 'grave', 'The ash closes over the stone. It does not hate anyone. It only covers.'),
        say('idris', 'grave', 'It is going out. God help the Foundries. It is going out.'),
      ],
    },
    debriefing: [
      say('cog', 'quick', "Count of the dead: nine. Count of the dead standing: one."),
      say('narrator', 'measured', "Surgeon Reeve wrote Brask down as dead. She had been right every time until that night."),
      say('patch', 'quiet', "The other eight did not get up. I don't know why it was him."),
      say('forge', 'dry', 'Blocks, then. We cast blocks tomorrow. A trench is only a place to lie down.'),
    ],
  },

  p3_sundering: {
    id: 'p3_sundering',
    title: 'Three, Not Two',
    subtitle: 'Night 5, 187 D.',
    era: '187D',
    act: 'prologue',
    region: 'hearthwell',
    canonSource: 'lore/record/06-holts-forge-book.md',
    summary: 'The hold at the rise is broken. The Ember comes down to the forge on its chains. Hold the well while three parties carry the thirds away.',
    recordUnlocked: null,
    briefing: [
      say('narrator', 'grave', 'The east side of the island stands up all in one piece. There is no name for it yet.', 'the hill'),
      say('idris', 'urgent', 'The ships! Carry it to the ships, now, tonight, while we have hands!', 'three orders'),
      say('thessa', 'level', 'It stays. We wall the well and we stand here until we are dead.', 'three orders'),
      say('onwe', 'urgent', "Put it in the ground. Don't strike it. It's alive, can't you feel it?", 'three orders'),
      say('forge', 'slow', 'All three of you are right. That is the trouble. Put it on my anvil.', 'the choice'),
      say('forge', 'grave', 'Three. Not two, two can still both go out. Not four, I do not have four parties.', 'the choice'),
      say('anvil', 'grave', 'Take your time, Maren. We will stand behind you.', 'the line'),
      say('dart', 'wry', "Behind, in front, all round. Somebody has to stay at the bottom. That's us.", 'the line'),
    ],
    commsByTrigger: {
      start: [
        say('forge', 'slow', 'I have the three-pound hammer. I hope I do not need it.'),
        say('cog', 'quick', 'All five shield posts burning. There are three of them near you. Guess why.'),
      ],
      phase_1: [
        say('dart', 'fast', "Red ring on the slag. It's the ground drawing breath. Get out of it!"),
        say('anvil', 'grave', 'I am at the well mouth. They may queue.'),
      ],
      phase_2: [
        say('idris', 'urgent', 'My third goes north, back up to the hearthstone. Move!'),
        say('thessa', 'level', 'Azure, south-east. Sling it and walk. No running.'),
      ],
      phase_3: [
        say('onwe', 'grave', 'South-west with mine. Maren, forgive me for asking you to stop.'),
        say('forge', 'dry', 'Go. Walk. Do not look down here again.'),
      ],
      sund_hammer: [
        say('forge', 'slow', 'First blow. Nothing. It gives you time to change your mind.'),
        say('forge', 'grave', 'Second blow.'),
        say('narrator', 'grave', 'It rings, and there are three fires where there was one.'),
      ],
      crew_rally: [
        say('anvil', 'grave', 'Backs to the anvil. Guns out. Nobody comes past us tonight.'),
        say('patch', 'quiet', 'My hands are full. Stay close and I will manage.'),
      ],
      first_blood: [
        say('cog', 'sharp', 'Crowned one, down. Look at its side. That is hull plate. Azure rivets.'),
      ],
      hero_down: [
        say('dart', 'grim', "Somebody's down at the well. Do not stop. They knew what this was."),
      ],
      ember_low: [
        say('forge', 'urgent', 'It is hotter than Day 1. The chains are glowing. Do not let them smother it.'),
        say('dart', 'fast', 'Everything out there wants that anvil. Shoot faster.'),
      ],
      boss_arrival: [
        say('colossus', 'wordless', 'The ground cracks in a ring. The big one is coming up the rise at the fire.'),
        say('anvil', 'grave', 'Good evening.'),
      ],
      secondary_done: [
        say('cog', 'quick', 'Cradle gangs are clear of the well. Forty people who will not die tonight.'),
      ],
      victory: [
        say('dart', 'wry', "They're up the slopes. All three. Look at that. Look how small they are."),
        say('forge', 'grave', "I can see Lir's third, very small, nearly at the top. I've left the book open."),
      ],
      defeat: [
        say('narrator', 'grave', 'One fire, in one place, and one bad night. All of it, for everyone, for good.'),
        say('forge', 'grave', 'No. Strike it sooner. Again.'),
      ],
    },
    debriefing: [
      say('narrator', 'grave', 'Sael fell first, out ahead. Nell at the gun. Imre with his hands full. Orrin in the door.'),
      say('narrator', 'grave', 'And Maren last, with the hammer.'),
      say('forge', 'slow', 'And then I woke up. Three times, on three hills. I have never got used to the arithmetic.'),
      say('narrator', 'measured', 'Dawn 6. Three fires burn in three seats, and in the light of each stand all five of the dead.'),
      say('narrator', 'measured', 'Seventy-five years later a skiff puts a girl ashore at the Greenstep.'),
    ],
  },

  // ----------------------------------------------------------------------------------------
  // Act I, 262 D.
  // ----------------------------------------------------------------------------------------
  c01_landfall: {
    id: 'c01_landfall',
    title: 'Landfall',
    subtitle: 'Day 1 of the 312th vigil',
    era: '262D',
    act: 'I',
    region: 'greenstep',
    canonSource: 'lore/chapters/01-landfall.md',
    summary: 'Wren lands with nine seedlings. The hold is bare ground and sixty Scrap. Raise the works before dusk.',
    recordUnlocked: 'rec_01_fall',
    briefing: [
      say('boatman', 'wary', "It's only slag now. It won't be at dusk. Mind how you go.", 'shore'),
      say('dart', 'wry', "You're the Spark. Up the steps, mind the third one, and don't tell Lir I was nice to you.", 'shore'),
      say('tamsin', 'stern', "Hesper Odell's granddaughter. You have her way of standing where you'll be most in the way.", 'hold'),
      say('cog', 'sharp', "Sixty. It's always sixty. Wall, wall, gap, wall. Gun here. No. Here.", 'building'),
      say('anvil', 'grave', 'Good morning.', 'building'),
      say('wren', 'curious', 'Is it supposed to purr like that?', 'the fire'),
      say('patch', 'quiet', "Does it seem alive to you? You've only just met it, so you're the best person to ask.", 'the fire'),
    ],
    commsByTrigger: {
      start: [
        say('tamsin', 'stern', 'Carry what you are given, go where you are told, and at dusk you hold a lamp.'),
        say('cog', 'quick', 'Scrap from the wrecks. The tram door first. Come on.'),
      ],
      phase_1: [
        say('forge', 'slow', "Walls first. It knows its own fire. You're not its fire. Yet."),
        say('cog', 'sharp', "That Turret costs four Walls and it's worth six. Don't lean on it."),
      ],
      phase_2: [
        say('cog', 'quick', 'Spikes in the gaps. A thorn hedge in iron. Do not sit on it.'),
        say('tamsin', 'fair', 'They leave us thirty-five Scrap. Always have. That is the Keeper share.'),
      ],
      phase_3: [
        say('tamsin', 'stern', 'Lamp. The sun is going. Stand back from the edge and count.'),
        say('forge', 'slow', 'Not there either. That is fill. Fill goes first.'),
      ],
      first_blood: [
        say('wren', 'frank', 'It was the size of a dog. It had too many legs. It looked right past me.'),
        say('anvil', 'grave', 'It looked at the fire. They always do.'),
      ],
      hero_down: [
        say('forge', 'slow', 'One of us is down. Eight breaths. Hold the gap until then.'),
      ],
      ember_low: [
        say('tamsin', 'urgent', 'The fire is catching it! Off the seat, all of you, shoot what is on it!'),
        say('dart', 'fast', 'Behind the Walls, Spark. You are no use to it flat.'),
      ],
      boss_arrival: [
        say('tamsin', 'stern', 'No Tyrant on a first night. If you see something that big, you are counting wrong.'),
      ],
      secondary_done: [
        say('patch', 'quiet', "Frost-kale and a pear whip, bedded in. You've done this before."),
        say('wren', 'curious', 'They were my job before any of this was.'),
      ],
      victory: [
        say('cog', 'quick', 'Hold stands. Look at it. A shelf of frost this morning, a hold by supper.'),
        say('tamsin', 'fair', 'She stands like her grandmother. That is not praise. Yet.'),
      ],
      defeat: [
        say('tamsin', 'grave', 'The fire is out on Day 1. Sit, Spark. There is nothing to do now but watch.'),
        say('forge', 'slow', 'Gaps were wrong. We lay them again.'),
      ],
    },
    debriefing: [
      say('narrator', 'measured', 'The Ember sounds different at dusk, lower than a purr.'),
      say('forge', 'dry', 'Everything out there used to be part of everything in here. Do not pity it. Do not forget it.'),
      say('wren', 'curious', 'What do I do?'),
      say('forge', 'slow', 'Tonight? Hold the lamp and count.'),
      say('narrator', 'grave', 'The Salvage Record opens with a man who timed the piece of star that made this island.'),
    ],
  },

  c02_the_count: {
    id: 'c02_the_count',
    title: 'The Count',
    subtitle: 'Night 1 and the second dawn',
    era: '262D',
    act: 'I',
    region: 'greenstep',
    canonSource: 'lore/chapters/02-the-count.md',
    summary: 'The Tide comes up in a ring. A Keeper calls every fifth. See a friend die and come back.',
    recordUnlocked: 'rec_02_first_night',
    briefing: [
      say('tamsin', 'stern', "Skitters. It's the first night, it sends the plain ones. Count.", 'rising'),
      say('wren', 'frank', 'I was watching the shore.', 'rising'),
      say('tamsin', 'stern', "It doesn't come from the sea. It comes up wherever the night water got under the slag.", 'rising'),
      say('dart', 'wry', 'Somebody owes me a drink at five.', 'banter'),
      say('tamsin', 'fair', 'We call every fifth. It tells the fire its crew is working.', 'the count'),
    ],
    commsByTrigger: {
      start: [
        say('anvil', 'grave', 'Good evening.'),
        say('wren', 'frank', 'One.'),
      ],
      phase_1: [
        say('tamsin', 'stern', 'Five to Venn! Take it up, all of you.'),
        say('cog', 'quick', 'Turret is chattering. Good gun. Good girl.'),
      ],
      phase_2: [
        say('wren', 'frank', "Sixty. Sixty-one. I've lost it."),
        say('tamsin', 'fair', 'Everyone loses it. Count anyway. The night ends on a number.'),
      ],
      phase_3: [
        say('forge', 'slow', 'East side. They found the low Wall. Stand by it.'),
        say('dart', 'fast', 'Last of them are bunched. Come and see what a Pulse rifle is for.'),
      ],
      first_blood: [
        say('dart', 'fast', "I've gone out too far. Story of every first night."),
        say('wren', 'frank', "She's dead. Lir, she's dead."),
        say('tamsin', 'stern', 'Yes. Count your breaths. Out loud. One.'),
      ],
      respawn: [
        say('patch', 'quiet', "Eight breaths, and there she is. That part is my fault. I'd like to say I meant it."),
        say('dart', 'wry', "Eight breaths and a bad taste. Hold your lamp up, you're lighting the ground."),
      ],
      hero_down: [
        say('tamsin', 'stern', 'A thread on the ground, running home. Count it in. Do not stare.'),
      ],
      ember_low: [
        say('tamsin', 'urgent', 'It is at the glass! Spark, put the lamp down and get clear of the seat.'),
        say('forge', 'urgent', 'Get in front of the fire. In front. It shrugs off shot, not this.'),
      ],
      boss_arrival: [
        say('tamsin', 'stern', 'Nothing big tonight. It has other shapes. It learned them from us.'),
      ],
      secondary_done: [
        say('cog', 'quick', 'Every piece we raised is still standing. Do not get used to it.'),
      ],
      victory: [
        say('narrator', 'measured', 'The whole hold stands listening to nothing happen. Then the sun comes up.'),
        say('tamsin', 'fair', 'Dawn mends what is built. Not what stands in front of it. Sit before you fall.'),
      ],
      defeat: [
        say('tamsin', 'grave', 'The green is going. Hands off the lamp. It is done.'),
        say('dart', 'grim', 'Eight breaths only counts if there is a fire to count them by.'),
      ],
    },
    debriefing: [
      say('dart', 'wry', "That's Hob's hook. Hob Dray taught me a door is just a wall that lost an argument."),
      say('wren', 'curious', "There wasn't a dawn offering yesterday."),
      say('dart', 'grim', 'No. Yesterday nobody had died yet.'),
      say('wren', 'frank', 'At home they teach that the other two stole the fire in the night.'),
      say('forge', 'slow', 'Nobody stole any fire. One person broke it, on purpose, with a hammer. Ask me another day.'),
      say('tamsin', 'stern', 'The well comes up within the hour, and you are taking a mantle.'),
    ],
  },

  c03_the_mantle: {
    id: 'c03_the_mantle',
    title: 'The Mantle',
    subtitle: 'Day 2',
    era: '262D',
    act: 'I',
    region: 'slagfields',
    canonSource: 'lore/chapters/03-the-mantle.md',
    summary: "Wren borrows Sael's hands. Run the Slagfields, open the barge's crates and pull for the Wellfire.",
    recordUnlocked: 'rec_03_provident_ledger',
    briefing: [
      say('tamsin', 'stern', "You lend her your will. You borrow her hands. You don't drive.", 'mantle'),
      say('dart', 'wry', "Oh good. A passenger. Don't touch anything. Where are we going?", 'mantle'),
      say('wren', 'curious', 'The well. Lir says it comes up today.', 'mantle'),
      say('dart', 'fast', 'Then we go now, and we go the long way, because the long way has crates on it.', 'the run'),
      say('tamsin', 'fair', 'Three rules. Do not waste the second breath. Watch the crates. Count heads in the ring.', 'the run'),
    ],
    commsByTrigger: {
      start: [
        say('dart', 'fast', "Run. Your knees are wonderful today. Enjoy them, they're mine."),
        say('wren', 'curious', 'The Walls went through me like warm air.'),
      ],
      phase_1: [
        say('dart', 'fast', "Second breath. Don't spend it for fun. The day you want it is the day you just spent it."),
        say('wren', 'frank', 'That was for fun.'),
      ],
      phase_2: [
        say('tamsin', 'stern', 'Well-call! One note, falling. The ground has opened.'),
        say('dart', 'fast', 'Look left. Gold column. That is the Wellfire.'),
      ],
      phase_3: [
        say('amber_dart', 'grinning', 'New passenger? You can always tell. She runs like she is apologising.'),
        say('dart', 'wry', "She's a Spark. Be kind."),
        say('amber_dart', 'grinning', "I'm being quick. It's nearly the same."),
      ],
      provident_crate: [
        say('dart', 'wry', "Barge drops it furthest out, never by a fire. Her last order. It's still obeying."),
        say('wren', 'curious', "Does it know you're all dead?"),
        say('dart', 'grim', "It's a barge. Nell thinks it suspects. She won't talk to it."),
      ],
      wellfire_pull: [
        say('dart', 'fast', 'Most heads has the pull. Three to three, it hangs. Where is Imre?'),
        say('patch', 'quiet', 'Here. At the rim. As far from the guns as I can stand and still count.'),
        say('amber_anvil', 'grave', 'Good morning, Orrin.'),
      ],
      first_blood: [
        say('wren', 'frank', "It's cold. It's only cold. Is this what it is?"),
        say('dart', 'wry', "Down isn't dead. It isn't in the ring, either."),
      ],
      hero_down: [
        say('dart', 'wry', 'Eight breaths and a bad taste. Keep pulling on that well.'),
      ],
      ember_low: [
        say('tamsin', 'urgent', 'Two short notes. Hearth. Home now, the fire is being hit.'),
      ],
      boss_arrival: [
        say('dart', 'fast', "Amber's whole crew at the well. Their Anvil, their Forge, and her with my face."),
      ],
      secondary_done: [
        say('cog', 'quick', 'Three crates! In my sling! Well, in yours. Bring them home.'),
      ],
      victory: [
        say('dart', 'wry', 'Ran the fields and came home with metal. Better than your grandmother did.'),
        say('tamsin', 'fair', 'Kindled. Do not let it go to your head. It is the rank you get for sitting down.'),
      ],
      defeat: [
        say('dart', 'grim', 'North it goes. Amber is Blessed till tomorrow, and there is a night between.'),
        say('tamsin', 'stern', 'Your grandmother walked Tallow into the Ringwater on her first day. Get up.'),
      ],
    },
    debriefing: [
      say('wren', 'frank', 'The well felt like standing inside a bell.'),
      say('tamsin', 'fair', 'You took a mantle, emptied crates and stood at the Hearthwell against Brazier Rise. That is a day.'),
      say('dart', 'wry', "Five people who couldn't find anything else to do. Best thing I was ever part of. Don't repeat that."),
      say('tamsin', 'stern', 'Something new always comes on the second night. Up.'),
    ],
  },

  c04_blood_moon: {
    id: 'c04_blood_moon',
    title: 'Blood Moon',
    subtitle: 'Night 2, Day 3 and Night 3',
    era: '262D',
    act: 'I',
    region: 'greenstep',
    canonSource: 'lore/chapters/04-blood-moon.md',
    summary: 'The Tide learns. Spitters, Breakers, the Crowned, the Blood Altar, a red moon and the first Frost Pylon.',
    recordUnlocked: 'rec_04_field_bestiary',
    briefing: [
      say('tamsin', 'stern', 'Spitters. The first night anyone shot at it, nothing kept its distance. Then these did.', 'spitters'),
      say('dart', 'grim', 'On the third day the well brings up something else. None of us talks near it.', 'altar'),
      say('tamsin', 'stern', 'A red moon tonight. They run faster and smell the Five from much further off.', 'moon'),
      say('cog', 'quick', "Wall: Azure. Turret: Amber. Spikes: Jade. Three peoples, one hold. Nobody had the whole idea.", 'works'),
      say('cog', 'quick', 'Newest thing on the island. A pipe down to the cold of the Greywater, and a vent.', 'pylon'),
      say('wren', 'curious', "That's brilliant.", 'pylon'),
      say('cog', 'grim', 'Yes. I thought so too.', 'pylon'),
    ],
    commsByTrigger: {
      start: [
        say('tamsin', 'stern', 'Hanging back and spitting. Darts first. A runner hits what shoots back.'),
        say('dart', 'fast', 'With pleasure.'),
      ],
      phase_1: [
        say('cog', 'quick', 'Ember-brass on the corners. Costs what the thing cost, hits half again as hard.'),
        say('cog', 'quick', 'While the weld is fresh you get the lot back. Leave it and you get a lesson.'),
      ],
      phase_2: [
        say('cog', 'sharp', "Breaker! It learned about Walls. The first time ever, it had the answer in a day!"),
        say('forge', 'slow', 'A wall is only a slow way of saying no. I say it again.'),
      ],
      phase_3: [
        say('cog', 'grim', 'Frost Crowned. There were none before Pylons. It rose up under it and kept the cold.'),
        say('anvil', 'grave', 'Excuse me.'),
      ],
      altar_offering: [
        say('dart', 'grim', 'Down on one knee. Listen. There goes the purring.'),
        say('tamsin', 'grave', 'That is what a tenth sounds like.'),
        say('dart', 'fast', 'It wakes its own. Sun does not count here.'),
      ],
      blood_moon_rise: [
        say('narrator', 'grave', 'The moon comes up the colour of a wound.'),
        say('tamsin', 'urgent', 'They only run now. And half of them swerve for anyone with a green rim.'),
      ],
      first_blood: [
        say('anvil', 'grave', 'Crowned.'),
        say('dart', 'fast', 'Ring of fire over its head. Kill it quick, it pays.'),
      ],
      hero_down: [
        say('patch', 'quiet', 'He is down. The red moon gives them longer legs. Stay closer.'),
      ],
      ember_low: [
        say('tamsin', 'urgent', 'The moon wants all of it. Guard the glass!'),
        say('forge', 'urgent', 'Stand close. Let my plate do its work.'),
      ],
      boss_arrival: [
        say('cog', 'sharp', "Cart-horse size. Doesn't care about the fire at all. It's looking at my work!"),
      ],
      secondary_done: [
        say('dart', 'fast', "Tear! Take it before it cools. That's Rush. That one remembers coming down."),
      ],
      victory: [
        say('dart', 'wry', 'We ran rings round a Blood Moon till it set.'),
        say('tamsin', 'fair', 'Eyes open, Spark. You are back. Drink something.'),
      ],
      defeat: [
        say('tamsin', 'grave', 'The red moon has the hold. Come out of the mantle.'),
        say('cog', 'grim', 'Everything I make, it reads.'),
      ],
    },
    debriefing: [
      say('dart', 'grim', 'Dace Unwin, a gate corporal, long dead. He and Nell argued a month about lightning.'),
      say('narrator', 'measured', 'At dawn the old smith stands alone on the first terrace, looking at the middle of the island.'),
      say('wren', 'curious', 'Why would the fire pay for that stone?'),
      say('dart', 'grim', "Ask Maren. On the fifth day. It's hers to tell."),
    ],
  },

  // ----------------------------------------------------------------------------------------
  // Act II
  // ----------------------------------------------------------------------------------------
  c05_wellfire: {
    id: 'c05_wellfire',
    title: 'The Wellfire',
    subtitle: 'Day 4 and Night 4',
    era: '262D',
    act: 'II',
    region: 'hearthwell',
    canonSource: 'lore/chapters/05-the-wellfire.md',
    summary: 'Wren is given the horn. Take the Wellfire with five against three, then hold the hold under its Blessing.',
    recordUnlocked: 'rec_05_assay_of_tears',
    briefing: [
      say('tamsin', 'stern', 'Last time at the well you came in ones. This time come as five.', 'the horn'),
      say('wren', 'curious', "Cog and Forge don't leave the hold.", 'the horn'),
      say('tamsin', 'fair', 'They do if they are called. You will learn the calls at the rim.', 'the horn'),
      say('wren', 'curious', "I'm blowing it?", 'the horn'),
      say('tamsin', 'stern', "A Keeper isn't a passenger, whatever Venn calls you. Go on.", 'the horn'),
    ],
    commsByTrigger: {
      start: [
        say('wren', 'frank', 'Well-call. All of you. Straight in, no crates.'),
        say('dart', 'fast', 'Somebody has got there first. Blue rims.'),
        say('dart', 'grim', "That's Azure in the ring. That one has never wasted a round. Or laughed, for years."),
      ],
      phase_1: [
        say('azure_dart', 'flat', 'Venn.'),
        say('dart', 'grim', 'Venn.'),
      ],
      phase_2: [
        say('dart', 'fast', 'Stay wide. Edge of the rifle. Wait for Orrin, then Imre at the rim.'),
        say('forge', 'slow', 'Coming. Do not hurry me. Nobody ever has.'),
      ],
      phase_3: [
        say('cog', 'sharp', 'Five to three. I ran here. I want that noted.'),
        say('dart', 'fast', 'We run down what they put in before we put in ours. Hold. Just hold.'),
      ],
      wellfire_pull: [
        say('dart', 'fast', 'Thread is creeping back upright. Stay in. Everyone stay in.'),
        say('azure_anvil', 'spare', 'We have counted. Venn, stand up. We go.'),
        say('dart', 'wry', "They always count. They'll go and bleed Amber's Walls instead."),
      ],
      first_blood: [
        say('dart', 'fast', 'Red tear off a Spitter. Fury. Every round hits like a dropped anvil.'),
        say('patch', 'quiet', "Green one. Mend. I'd prescribe them if they kept."),
      ],
      hero_down: [
        say('forge', 'slow', 'One less in the ring. Count heads again before you stand on it.'),
      ],
      ember_low: [
        say('tamsin', 'urgent', 'Two short! The hold is hit while you are out playing. Home!'),
      ],
      boss_arrival: [
        say('dart', 'fast', 'Gold one out of a Breaker. Goldrush! Strip the field, it does not last.'),
        say('cog', 'quick', "I can see what's in everything. I've got enough. Is this what enough is?"),
      ],
      secondary_done: [
        say('cog', 'quick', 'Violet tear. Surge. There is a second Sentry in my pack already. Oh, I like that.'),
      ],
      ember_unity: [
        say('dart', 'grim', "That's not their colour. That's the colour it was. I can't make my hand do it."),
        say('narrator', 'measured', 'Five round one fire with their boots off, all laughing, nobody dead, nobody three.'),
        say('wren', 'frank', 'Oh. This is what they had.'),
      ],
      victory: [
        say('dart', 'wry', 'Five to three at the well, and the fourth night held under its Blessing.'),
        say('tamsin', 'fair', 'Listen. The purring dropped a whole tone. It was holding its breath.'),
      ],
      defeat: [
        say('dart', 'grim', 'They have the pull. Do not chase. Walk home and count what is left.'),
        say('tamsin', 'stern', 'A horn is not a toy. Blow it sooner, or blow it again.'),
      ],
    },
    debriefing: [
      say('dart', 'grim', "Don't ask me what I saw."),
      say('wren', 'frank', 'I saw it too.'),
      say('dart', 'grim', "I know you did. Don't ask anyway."),
      say('forge', 'slow', "I said another day. It's tomorrow. I'd like you to see it from where I stood."),
      say('forge', 'slow', "Not in Venn's mantle. In mine."),
    ],
  },

  c06_the_anvil: {
    id: 'c06_the_anvil',
    title: 'The Anvil',
    subtitle: 'Day 5',
    era: '262D',
    act: 'II',
    region: 'hearthwell',
    canonSource: 'lore/chapters/06-the-anvil.md',
    summary: "Maren Holt's anvil has come up in the well. Take her mantle, hear what she did, and do not let her walk in alone.",
    recordUnlocked: 'rec_06_holts_forge_book',
    briefing: [
      say('forge', 'dry', "I'd like, once, to be kept. By somebody who doesn't know how it goes.", 'mantle'),
      say('forge', 'slow', "It's an anvil. Mine. I set my forge down here on the first day, for the heat.", 'the well'),
      say('wren', 'curious', "What happens if you step in?", 'the choice'),
      say('forge', 'dry', 'It works. That is the curse. One thing I carry gets deepened. Two works go up a tier.', 'the choice'),
      say('forge', 'dry', 'And the ground objects. The ash remembers that the fire got away from it here.', 'the choice'),
      say('wren', 'frank', "Then we do it. But not the way you do it.", 'the choice'),
    ],
    commsByTrigger: {
      start: [
        say('wren', 'frank', 'Orrin in with you. Imre at the rim. Sael and Nell wide, where they come up.'),
        say('forge', 'slow', 'Hm. Blow your horn, then.'),
      ],
      phase_1: [
        say('anvil', 'grave', 'Good morning, Maren.'),
        say('forge', 'grave', 'Orrin.'),
      ],
      phase_2: [
        say('cog', 'quick', 'Breakers coming up. Three. The middle one is crowned.'),
        say('forge', 'urgent', 'They go for the block and the tools. Not for us. Stand in front of my things.'),
      ],
      phase_3: [
        say('forge', 'slow', "Reforge wants something built, and there's nothing built out here but me."),
        say('forge', 'dry', "Oh. There's him."),
      ],
      forge_temper: [
        say('narrator', 'measured', 'Something rings, as if the anvil had been struck, though nobody has touched it.'),
        say('forge', 'dry', "Yusta Kell's level has taken a rim of gold. Good level. It may keep it."),
        say('tamsin', 'fair', 'Corners turned to brass at home, and nobody paid. Stay alive to see it.'),
      ],
      first_blood: [
        say('forge', 'urgent', 'Blue light on his plate. There. It walked into the island and stopped.'),
      ],
      hero_down: [
        say('anvil', 'grave', 'Somebody is down. Maren, stay where people can reach you.'),
      ],
      ember_low: [
        say('tamsin', 'urgent', 'They are at the glass while you stand at the well. Finish and come home.'),
      ],
      boss_arrival: [
        say('dart', 'fast', 'Crowned Breaker. All guns. Nobody lets Maren fight it by herself.'),
        say('patch', 'quiet', 'I am here. Hands full. It suits me.'),
      ],
      secondary_done: [
        say('cog', 'quick', 'The Pylon and the Shield Generator took the gold from a mile off. How does iron know?'),
      ],
      victory: [
        say('forge', 'slow', "I'm standing where I started and I haven't taken one step toward my hammer."),
        say('wren', 'curious', 'Is that different?'),
        say('forge', 'grave', 'It has never happened before.'),
      ],
      defeat: [
        say('forge', 'grave', 'It closed over the block with me in front of it. By habit, then. Again.'),
        say('anvil', 'grave', 'Next time I will stand closer.'),
      ],
    },
    debriefing: [
      say('wren', 'curious', 'When one fire wins, who breaks it?'),
      say('forge', 'grave', 'The youngest Keeper at the fire that won. So the newest knows what it cost.'),
      say('narrator', 'measured', 'Wren is the youngest Keeper at the Greenstep by forty years. She does not say so.'),
    ],
  },

  c07_colossus: {
    id: 'c07_colossus',
    title: 'The Colossus',
    subtitle: 'Night 5',
    era: '262D',
    act: 'II',
    region: 'greenstep',
    canonSource: 'lore/chapters/07-the-colossus.md',
    summary: 'The first Tyrant. The ground gathers before the blow. Be outside the ring when it closes.',
    recordUnlocked: 'rec_07_tyrant_night_orders',
    briefing: [
      say('tamsin', 'grave', 'Read the sheet at the hold. Tonight it is not a suggestion.', 'the sheet'),
      say('tamsin', 'stern', 'Every fifth night, a Tyrant. One for each fire still burning. Ours is ours.', 'the sheet'),
      say('wren', 'curious', 'How long is the ring?', 'the sheet'),
      say('tamsin', 'grave', 'About a breath. That breath is the whole of your life.', 'the sheet'),
      say('tamsin', 'stern', 'Stop spending your second breath on running to crates.', 'hearth-call'),
      say('anvil', 'grave', 'I will be at the gap. Outside the red. Somebody did tell me.', 'post'),
    ],
    commsByTrigger: {
      start: [
        say('forge', 'slow', "The east side is standing up all in one piece. There it is."),
        say('tamsin', 'urgent', 'Tyrant in the ring!'),
      ],
      phase_1: [
        say('dart', 'fast', "Don't shoot the little ones, the Turret has them. I'm for big things. Stay wide."),
        say('wren', 'frank', 'Red ring. Out.'),
      ],
      phase_2: [
        say('anvil', 'grave', 'Good evening.'),
        say('dart', 'fast', "He's standing the gate. Six breaths. Bravest stupid trick I know."),
      ],
      phase_3: [
        say('cog', 'quick', "Right. Careful's over. Overclock!"),
        say('dart', 'fast', 'Now, Spark. Now is when I earn my keep. Let it go.'),
      ],
      second_wind: [
        say('forge', 'urgent', 'Imre! You are wanted!'),
        say('patch', 'quiet', 'Second Wind. Sorry. It takes a while to come round to.'),
        say('patch', 'quiet', 'Goodness.'),
      ],
      aegis_up: [
        say('forge', 'grave', 'No. Not this time.'),
        say('dart', 'grim', "Six breaths in which nothing breaks that needn't. It's what she didn't have at the well."),
      ],
      first_blood: [
        say('wren', 'frank', "I reached for the second breath and it isn't there."),
        say('dart', 'wry', 'The day you want it is the day you just spent it.'),
      ],
      hero_down: [
        say('cog', 'sharp', "Thread on the ground! Who stood in the red? Don't tell me, move."),
      ],
      ember_low: [
        say('tamsin', 'urgent', 'It is hitting the Ember! The fire shrugs off shot, not this. Pull it off the seat!'),
        say('narrator', 'grave', 'The fire makes the noise a cat makes when a door shuts on it.'),
      ],
      boss_arrival: [
        say('colossus', 'wordless', 'Three times the height of Anvil, no face, and it turns the whole of itself to the fire.'),
        say('dart', 'fast', "Four breaths between blows. It's the only decent thing about it."),
      ],
      secondary_done: [
        say('tamsin', 'fair', 'Both Turrets still up on a Tyrant night. Write that down, somebody.'),
      ],
      victory: [
        say('narrator', 'measured', 'All of it lets go of all the rest of it, and a hill of slag comes down the terraces.'),
        say('dart', 'wry', 'A Tyrant always leaves a tear. Orrin, that one is yours.'),
      ],
      defeat: [
        say('tamsin', 'grave', 'The fifth night has the hold. It did this once before. Watch, and remember how.'),
        say('forge', 'grave', 'I had the dome up too late. I always have it up too late.'),
      ],
    },
    debriefing: [
      say('tamsin', 'fair', "Azure's blue lamp is fluttering. They spent the day bleeding Amber instead of mending."),
      say('forge', 'dry', 'Mind your second breath on the next one. The ring leaves no room for a late step.'),
      say('narrator', 'measured', 'At the foot of the standing orders, in very old ink: Maren said it first. The ground tells you.'),
    ],
  },

  // ----------------------------------------------------------------------------------------
  // Act III
  // ----------------------------------------------------------------------------------------
  c08_the_raid: {
    id: 'c08_the_raid',
    title: 'The Raid',
    subtitle: 'Days 6 to 9',
    era: '262D',
    act: 'III',
    region: 'brazier_rise',
    canonSource: 'lore/chapters/08-the-raid.md',
    summary: 'Pull down guns at Brazier Rise so the night can do the rest, and be home before Azure takes the hold apart.',
    recordUnlocked: 'rec_08_captains_letters',
    briefing: [
      say('tamsin', 'grave', "We cannot put out a fire. Nobody can. Living fire shrugs off shot.", 'the rule'),
      say('tamsin', 'grave', 'The Tide does the killing on this island. All a raid does is hold the door for it.', 'the rule'),
      say('cog', 'quick', 'Heart-fired red. One trick each, up here.', 'works'),
      say('dart', 'wry', "Don't walk into their Walls. You'll remember why.", 'approach'),
    ],
    commsByTrigger: {
      start: [
        say('tamsin', 'stern', 'One long note, rising. Go on.'),
        say('cog', 'sharp', "Weld won't take, this close. A fire won't suffer another fire's iron. Hammers, then."),
      ],
      phase_1: [
        say('amber_dart', 'grinning', "The apologiser! You've stopped apologising! Who taught you that?"),
        say('wren', 'frank', 'A hill fell on me.'),
      ],
      phase_2: [
        say('wren', 'frank', "Everyone goes left. We're going right."),
        say('dart', 'fast', "That's the first time anyone's got her on the right. I do see what you're for."),
      ],
      phase_3: [
        say('dessa', 'loud', "You'll be Odell's girl. You fight like her. She never went where she was expected."),
        say('dessa', 'grim', 'The Foundries lost a hall this winter. Fourteen hundred moved into full halls. Tell Lir.'),
        say('dessa', 'loud', 'Fire is for the living, girl. Some of us have more of them to keep.'),
      ],
      iron_tide: [
        say('cog', 'grim', 'Iron band. Twice the Breakers and everything built suffers. I am not sleeping.'),
      ],
      stormfire: [
        say('cog', 'sharp', "That's MY rod. He took it off me. It never once did what I meant it to!"),
        say('dart', 'wry', "Every fourth volley it jumps to whoever's nearest. I'd call that working."),
        say('cog', 'grim', 'His shot next to my rod. He was right. I hate that he was right.'),
      ],
      first_blood: [
        say('dart', 'grim', 'She shed her metal like a coat. Twenty Scrap. Take it and do not look at her face.'),
      ],
      hero_down: [
        say('dart', 'grim', "Down on their hill. Long way home for that thread. Don't follow it."),
      ],
      ember_low: [
        say('tamsin', 'urgent', 'Two short. Azure is at our Walls. Home. Now.'),
        say('dart', 'fast', 'They counted. Of course they counted.'),
      ],
      boss_arrival: [
        say('azure_dart', 'flat', 'Finished here. Sling rifles. Walk.'),
        say('dart', 'grim', 'In step, not running. They did exactly what they came to do and nothing more.'),
      ],
      secondary_done: [
        say('forge', 'slow', 'Their Walls are down. I kept everyone under the dome. No, and no.'),
      ],
      victory: [
        say('tamsin', 'fair', "Cael's crew spend every hour of sun putting Walls back. Shall we call the dusk?"),
        say('tamsin', 'grave', 'Every Keeper has to say so. All of us, or it does not take.'),
      ],
      defeat: [
        say('dessa', 'loud', 'Come back tomorrow and try again, and I will have a gun where you are standing.'),
        say('tamsin', 'grave', 'We were pulling their Walls while the night pulled ours.'),
      ],
    },
    debriefing: [
      say('narrator', 'grave', 'Seven Keepers vote to call the dusk. All seven say aye.'),
      say('tamsin', 'stern', 'Bank the fire and fetch the lamps. The ninth night comes early.'),
      say('narrator', 'measured', 'Three captains once wrote home on the same ship, each naming a different fire. None of the letters arrived.'),
    ],
  },

  c09_matriarch: {
    id: 'c09_matriarch',
    title: 'The Matriarch',
    subtitle: 'Night 9, Day 10 and Night 10',
    era: '262D',
    act: 'III',
    region: 'greenstep',
    canonSource: 'lore/chapters/09-the-matriarch.md',
    summary: 'A Volatile night, then the second Tyrant. A Dart under the blue lamp comes to shoot it with you.',
    recordUnlocked: 'rec_09_kit_list',
    briefing: [
      say('dart', 'fast', 'Volatile. They go off when they die. Nobody kills anything in the gap!', 'volatile'),
      say('patch', 'quiet', 'Stay wide of the bursts. I can mend a burn, not five of you standing in the same one.', 'volatile'),
      say('tamsin', 'grave', 'After the ember band comes the tenth night, and the second Tyrant.', 'the sheet'),
      say('tamsin', 'stern', 'She hatches beside her and spits five at a throw. Her ring is green. Same rule.', 'the sheet'),
    ],
    commsByTrigger: {
      start: [
        say('dart', 'fast', 'Pick the first one, middle of the pack, and watch the pack unzip.'),
        say('cog', 'quick', 'Pylon howling. Raise the Spikes red and come on.'),
      ],
      phase_1: [
        say('narrator', 'measured', 'A seam parts along her side and three Skitters fall out, wet, and get up running.'),
        say('dart', 'fast', "Her, not them. It's always her. She's the tap."),
      ],
      phase_2: [
        say('wren', 'frank', "There's a blue rim on the seed-bed wall. It's a raid!"),
        say('azure_dart', 'flat', "I'm on the only hill that'll be here in an hour."),
        say('dart', 'wry', "You're wasting rounds on somebody else's Tyrant."),
        say('azure_dart', 'flat', 'I have never wasted a round in my life.'),
      ],
      phase_3: [
        say('dart', 'grim', "There it is. I wondered where you'd put it."),
        say('azure_dart', 'flat', "Your girl goes right. Seventy-five years going left and it never occurred to me. Keep her."),
      ],
      azure_fall: [
        say('azure_dart', 'flat', 'Ah.'),
        say('narrator', 'grave', 'No thread of light runs home. In the south-east there is no lamp.'),
        say('dart', 'grim', 'Venn.'),
      ],
      first_blood: [
        say('anvil', 'grave', 'My plate is smoking. Arm length, everyone, please.'),
      ],
      hero_down: [
        say('patch', 'quiet', "Down by the brood. I can't reach. Clear them first, then breathe."),
      ],
      ember_low: [
        say('tamsin', 'urgent', 'She is halfway up the terraces! Spend everything, the fire is hurt.'),
      ],
      boss_arrival: [
        say('matriarch', 'wordless', 'Long and low out of the south terrace, she closes her side and walks.'),
        say('wren', 'frank', 'Green ring. Out.'),
      ],
      secondary_done: [
        say('cog', 'quick', 'Lightning jumped twice. Unwin, you stubborn man.'),
      ],
      victory: [
        say('dart', 'grim', "She left a tear. Don't tell me what colour it is."),
        say('tamsin', 'grave', 'Two lamps on the island.'),
      ],
      defeat: [
        say('tamsin', 'grave', 'Banked. Not gone. It sits dark until the Reckoning, and we can only watch.'),
        say('patch', 'quiet', 'I could not mend fast enough. There was always one more.'),
      ],
    },
    debriefing: [
      say('narrator', 'measured', 'One brass round stands on its end on the seed-bed wall. Sael does not pick it up all day.'),
      say('narrator', 'measured', 'In the south-east, Breakwater Point sits dark. Six chairs are carried out round the green fire.'),
      say('corin', 'dry', 'Good morning, Tamsin Lir. I brought my own cup.'),
    ],
  },

  c10_the_stakes: {
    id: 'c10_the_stakes',
    title: 'The Stakes',
    subtitle: 'Days 11 to 14',
    era: '262D',
    act: 'III',
    region: 'greenstep',
    canonSource: 'lore/chapters/10-the-stakes.md',
    summary: 'Azure Keepers sit at the green fire. Hold through an ash storm, hear about the Citadel, and find the black case.',
    recordUnlocked: 'rec_10_almanac_and_stakes',
    briefing: [
      say('narrator', 'measured', 'Six Azure Keepers sit down at your hearth, their truce lamp on its pole beside them.', 'the hearth'),
      say('corin', 'dry', 'Breakwater Point is banked. That leaves us plenty of time to watch how you keep yours.', 'the hearth'),
      say('tamsin', 'stern', 'Corin Marrow knows the Almanac and the five holes cut round every hearthstone.', 'stakes'),
      say('wren', 'curious', 'Five empty holes in the stone. I never asked what they were for.', 'stakes'),
    ],
    commsByTrigger: {
      start: [
        say('corin', 'dry', "That's an Ash Storm. I'm fond of them. They're quiet."),
        say('cog', 'quick', 'Turrets see three quarters as far. Pull the guns in.'),
      ],
      phase_1: [
        say('dart', 'fast', 'Every one of them is wearing a coat of the stuff. Shoot the coat off first.'),
        say('forge', 'slow', 'Tamsin has my hands tonight. She knows the way.'),
      ],
      phase_2: [
        say('corin', 'dry', 'The Almanac is the most honest thing we do. You find out exactly how good you are not.'),
        say('corin', 'tired', 'In the Long Vigil nothing ends when one fire is left. We fell second. I was never prouder.'),
      ],
      phase_3: [
        say('corin', 'tired', 'My grandmother stood a Citadel. Eleven nights. You will have heard it called heresy.'),
        say('corin', 'tired', 'Fire whole, on the north rise, Keepers of every people round it, one set of Five.'),
      ],
      stake_driven: [
        say('tamsin', 'grave', 'Iron in the seat. It is a vow now, and it holds till the vigil ends.'),
        say('corin', 'dry', 'My Wick drove the fifth stake herself. Every vigil.'),
      ],
      solo_hold: [
        say('corin', 'tired', "A Keeper alone at a fire can hold its breath. All of it stops. Two can't do it."),
        say('corin', 'dry', 'You may stop the world, but only when you are the only one in it.'),
      ],
      first_blood: [
        say('anvil', 'grave', 'The coat is off that one. Now it is only ash.'),
      ],
      hero_down: [
        say('corin', 'dry', 'One down in the ash. They do come back. I still dislike watching.'),
      ],
      ember_low: [
        say('tamsin', 'urgent', 'Under the Walls! It is snowing and they are at the seat.'),
      ],
      boss_arrival: [
        say('patch', 'quiet', 'A plated one, and large. I would like it not to reach me.'),
      ],
      secondary_done: [
        say('corin', 'dry', 'Ember Guard already. You will be insufferable by thirty.'),
      ],
      victory: [
        say('corin', 'tired', 'You are still here. Good. Put water on again, would you.'),
        say('dart', 'wry', 'Fourteen days. Nobody is more surprised than me.'),
      ],
      defeat: [
        say('corin', 'tired', 'Now you have it too. Sit by me. It gets no better, but the tea helps.'),
        say('tamsin', 'grave', 'Out. Bank it gently.'),
      ],
    },
    debriefing: [
      say('corin', 'tired', 'Ninety Keepers lit the last Citadel. Twenty-seven nights. I walked off the Rise with eleven.'),
      say('corin', 'dry', "To ask for the hands you must first say, to two peoples, that the thing isn't yours. It turns out people would rather pick up a hammer."),
      say('narrator', 'grave', 'Under the hearth-seat, the black case sits closed. Two lamps remain on the island, and the fifteenth dusk is coming.'),
    ],
  },

  // ----------------------------------------------------------------------------------------
  // Act IV
  // ----------------------------------------------------------------------------------------
  c11_sovereign: {
    id: 'c11_sovereign',
    title: 'The Sovereign',
    subtitle: 'Night 15',
    era: '262D',
    act: 'IV',
    region: 'greenstep',
    canonSource: 'lore/chapters/11-the-sovereign.md',
    summary: 'A red moon and the third Tyrant on one night. Two lamps remain, and what waits in the ash has a mind.',
    recordUnlocked: 'rec_11_sovereign_said',
    briefing: [
      say('narrator', 'grave', 'Tonight the moon will come up red. Watch for what does not rise.', 'waiting'),
      say('dart', 'grim', "It holds them. Nothing else out there can. Everything else just goes.", 'waiting'),
      say('wren', 'frank', 'Lir says it has a mind. What does that mean out here?', 'waiting'),
      say('dart', 'grim', 'The biggest piece of the husk there is. The only one with a will.', 'waiting'),
      say('forge', 'slow', "It's the nearest thing the star has to a voice.", 'waiting'),
      say('dart', 'fast', "Its ring is violet. It doesn't hit where it stands. It steps, and then it bursts.", 'orders'),
      say('tamsin', 'stern', 'It drinks a shield before it touches flesh. Do not trust the dome. Move.', 'orders'),
    ],
    commsByTrigger: {
      start: [
        say('narrator', 'grave', 'It lifts one arm, and the whole waiting ring of ground stands up at once and runs.'),
        say('cog', 'sharp', 'Field was empty. Now it is full. Three of them crowned.'),
      ],
      phase_1: [
        say('dart', 'fast', 'Orrin! Out!'),
        say('anvil', 'grave', 'It drank it. My plate has gone dark.'),
      ],
      phase_2: [
        say('patch', 'quiet', 'It chooses. It stepped to me while I was mending.'),
        say('cog', 'grim', 'It waits until my hands are in the Pylon. It waits!'),
      ],
      phase_3: [
        say('corin', 'urgent', "Tamsin, look north! Amber's lamp is leaning. They never got their Walls back."),
        say('dart', 'grim', "Nothing between it and theirs but my worse half and a woman who spends fire like water."),
      ],
      blood_moon_rise: [
        say('tamsin', 'urgent', 'Red dust on the moon. Faster than you remember. Hold the line close.'),
      ],
      sovereign_whisper: [
        say('sovereign', 'many voices', 'Come home.'),
        say('dart', 'grim', "That's Hob. That's Kit, Fen, Halla Reeve, Dace. Everyone it ever covered."),
        say('wren', 'frank', "It isn't talking to us. It's talking over our heads, to the fire."),
        say('dart', 'grim', "I can't. It's got Hob's voice. I can't make my hands."),
        say('wren', 'frank', 'I can.'),
      ],
      first_blood: [
        say('forge', 'urgent', 'It took the dome off me. I am saying no with nothing behind the word.'),
      ],
      hero_down: [
        say('forge', 'urgent', 'It chose one of us. It will choose again. Do not stand near the hurt.'),
      ],
      ember_low: [
        say('tamsin', 'urgent', 'It steps for the seat! Get between, all of you, now!'),
      ],
      boss_arrival: [
        say('wren', 'frank', "I didn't see it come. It's forty paces off. A coat of ash that stirs with no wind."),
        say('dart', 'fast', "Don't be the nearest."),
      ],
      patch_tear: [
        say('patch', 'quiet', 'Every morning: are you alive, do you choose. I never thought to give you anything.'),
        say('patch', 'quiet', "This is yours. It always was. I think it's a piece you dropped."),
        say('narrator', 'grave', 'The tear does not jump. The fire leans, and takes it.'),
        say('patch', 'quiet', "Mm. Well. That's a symptom."),
      ],
      secondary_done: [
        say('cog', 'quick', 'Frost Pylon survived a Sovereign. I want it written somewhere.'),
      ],
      victory: [
        say('dart', 'grim', 'Oh. She was better than me. Some days.'),
      ],
      defeat: [
        say('sovereign', 'many voices', 'Come home.'),
        say('tamsin', 'grave', "If it's us, we sit at Cael's fire with a green lamp. Come out of the mantle."),
      ],
    },
    debriefing: [
      say('dart', 'grim', "I've got both of her. The one who wasted shot and the one who never did."),
      say('dart', 'wry', "She's telling me to go right."),
      say('narrator', 'measured', 'Dawn 16. One fire burns on the Greenstep, whole and the colour of honey, and waits for noon.'),
    ],
  },

  c12_citadel: {
    id: 'c12_citadel',
    title: 'The Hammer',
    subtitle: 'Day 16',
    era: '262D',
    act: 'IV',
    region: 'brazier_rise',
    canonSource: 'lore/chapters/12-the-hammer.md',
    summary: "The winner's morning ends at noon. Three holds watch the Greenstep, and the youngest Keeper waits by the block.",
    recordUnlocked: 'rec_12_citadel_roll',
    briefing: [
      say('tamsin', 'fair', 'Seven of us sit round the seat with the oil, and the whole shore is watching.', 'the morning'),
      say('patch', 'quiet', 'The heat came back into the terraces before sunrise. That is not a cure, either.', 'the morning'),
      say('wren', 'frank', 'How long until noon?', 'noon'),
      say('tamsin', 'grave', 'Not long. At noon, the youngest Keeper picks up the hammer.', 'noon'),
    ],
    commsByTrigger: {
      start: [
        say('dessa', 'loud', "I've fourteen hundred asleep in corridors. I didn't walk down here to stop meaning it."),
        say('wren', 'frank', "Keep meaning it. Hold it one vigil with the people it's supposed to be for."),
      ],
      phase_1: [
        say('corin', 'dry', "And when it's strong enough to leave? That's my trouble, you understand."),
        say('wren', 'frank', "Then you'll be standing next to it, to say so."),
      ],
      phase_2: [
        say('cog', 'quick', "Ninety-four pairs. That's three over. I don't know what to do with three over."),
        say('dessa', 'grim', "There's a cradle under the hearthstone. We oiled it every spring. Don't ask why."),
      ],
      phase_3: [
        say('forge', 'slow', 'Pace of the slowest. For once that is exactly right.'),
        say('boatman', 'wary', "There's gold in the air round my hand. What is that?"),
      ],
      refuse_hammer: [
        say('narrator', 'measured', 'She lays the hammer on the block and squares it, the way a tidy worker does.'),
        say('tamsin', 'grave', 'It fits. Three hundred and twelve vigils, and it fits.'),
        say('wren', 'frank', "It didn't root. This isn't the one. Not here. Not ours."),
      ],
      crew_rally: [
        say('tamsin', 'fair', "There's no call for it. Hearth, Well, Raid. There has never been a fourth."),
        say('wren', 'frank', 'Then it needs one.'),
        say('narrator', 'measured', 'One long note, held level, out over the terraces and the grey water.'),
      ],
      long_night: [
        say('boatman', 'wary', 'What do I do?'),
        say('wren', 'fair', 'Tonight? Hold the lamp and count.'),
        say('forge', 'slow', "Not there. That's fill. Fill goes first."),
      ],
      first_blood: [
        say('dart', 'fast', 'Three sides. Further out than I have ever seen it. Count if you like.'),
      ],
      hero_down: [
        say('dart', 'wry', "One of us is down and there's only one of each now. Cover the gap."),
      ],
      ember_low: [
        say('cog', 'sharp', 'North Walls! Still sixty Scrap and a whole island up. Close the gap!'),
        say('dessa', 'urgent', 'That is my hill and my fire. Everyone with hands, to the seat!'),
      ],
      boss_arrival: [
        say('tamsin', 'grave', 'Whole fire, whole island. Something big is walking out of the south-west.'),
      ],
      secondary_done: [
        say('patch', 'quiet', 'The pear whip is bedded in the crack by the stone. There may be a second bud.'),
      ],
      victory: [
        say('dart', 'wry', "All of me says it: we've held a first night. I might enjoy this."),
        say('corin', 'dry', 'One night. Nobody knows how many follow. Do not write anything in that column.'),
      ],
      defeat: [
        say('tamsin', 'grave', 'The fire banks. It will be struck again when it is found. It was still asked.'),
        say('dessa', 'grim', 'One vigil, I said. You had it. Ask me again, Spark. Ask me again.'),
      ],
    },
    debriefing: [
      say('narrator', 'measured', 'The sixteenth Citadel is the first carried by people who are not Keepers.'),
      say('narrator', 'measured', 'On the board by the first hearthstone, a new hand adds a line.'),
      say('dessa', 'grim', 'One vigil. Then I want it on a boat.'),
      say('wren', 'frank', "One's a start. Ask the boats again after."),
      say('dart', 'wry', 'Oh good. A passenger. Where are we going?'),
      say('narrator', 'grave', 'At dusk, on three sides, the island begins to stand up again. Whether the Citadel stands is not told.'),
    ],
  },

  ...act5Scripts(say),
  ...act6Scripts(say),

  // ----------------------------------------------------------------------------------------
  // Travelers' Tales. Expansion side-expeditions, told by the boat crews and sworn to by nobody.
  // ----------------------------------------------------------------------------------------
  t01_sunken_causeway: {
    id: 't01_sunken_causeway',
    title: 'The Sunken Causeway',
    subtitle: "A Travelers' Tale of the Sunken Ruin",
    era: 'tales',
    act: 'tales',
    region: 'travelers_dock',
    canonSource: 'public/maps.js',
    summary: 'A tale of stone pillars, two bridges, an Armored Convoy and a marksman called Prism who fires light in straight lines.',
    recordUnlocked: null,
    briefing: [
      say('traveler', 'sly', "Draw up to the fire. No Keeper will swear to this one, and I won't ask them to.", 'campfire'),
      say('traveler', 'easy', 'There is a shore, they say, where pillars stand in rows and two causeways cross the drowned part.', 'campfire'),
      say('prism', 'cool', 'Pillars cut sight. Bridges funnel. Put your Spikes where they have no choice.', 'arrival'),
      say('prism', 'precise', 'My rail goes through three of them if you line them up. Line them up.', 'arrival'),
      say('traveler', 'sly', 'And the iron wagon rolls through, once in a while, with a chest on it and friends around it.', 'rumour'),
      say('cinder', 'cheerful', 'A Flame Mortar on the near bank and I will make it regret the trip.', 'works'),
    ],
    commsByTrigger: {
      start: [
        say('prism', 'cool', 'Dark water off the causeway. Use the pillars. So will they.'),
        say('bramble', 'grim', 'I have the south bridge. Nothing crosses it standing up.'),
      ],
      phase_1: [
        say('prism', 'precise', 'Decoy out. Let them chase it. It does not mind.'),
        say('cinder', 'cheerful', 'Mortar is up. It cannot hit what is too close, so do not let them close.'),
      ],
      phase_2: [
        say('bramble', 'grim', 'Scrap Relay ticking by day. Guard it. A rival who breaks it gets paid.'),
        say('prism', 'cool', 'Jump Pad on the near span. Step on it facing the way you mean to go.'),
      ],
      phase_3: [
        say('cinder', 'hot', 'Sappers on the bridge! They blow up whatever they touch, mostly your Walls.'),
        say('prism', 'precise', 'Lane marked. Orbital Beam in one breath. Stay out of my lane.'),
      ],
      convoy_spotted: [
        say('traveler', 'sly', 'There she rolls. Armored Convoy, and escorts walking beside like dogs.'),
        say('prism', 'cool', 'Thirty breaths before it is gone. Break it and take the chest.'),
        say('cinder', 'cheerful', 'Sixty Scrap on wheels. I love a delivery.'),
      ],
      first_blood: [
        say('prism', 'precise', 'One rail, two down. The third was behind a pillar. Noted.'),
      ],
      hero_down: [
        say('prism', 'cool', 'Down on the bridge. A decoy does not get up either.'),
      ],
      ember_low: [
        say('bramble', 'grim', 'Back over the bridge. The fire is taking it.'),
        say('prism', 'cool', 'Turn around. Convoy can roll. The fire cannot.'),
      ],
      boss_arrival: [
        say('traveler', 'easy', 'And something big comes across the causeway, and the stones tell you first.'),
        say('cinder', 'hot', 'Ring on the ground. Even in a tall tale that rule holds.'),
      ],
      secondary_done: [
        say('prism', 'cool', 'Both bridges held. Elegant.'),
      ],
      victory: [
        say('cinder', 'cheerful', 'Crate open, causeway ours. Who tells this one first?'),
        say('traveler', 'sly', 'Me. And it will be a bigger wagon by the time I reach port.'),
      ],
      defeat: [
        say('traveler', 'sly', 'Ah, but some tell it with a different ending. Shall we hear that one?'),
        say('prism', 'cool', 'I lost the lane. Again, and tighter.'),
      ],
    },
    debriefing: [
      say('traveler', 'easy', "That's the Causeway as I had it off a cook on the Azure boat."),
      say('prism', 'cool', 'The cook was wrong about the pillars. There are more of them.'),
      say('traveler', 'sly', "Tomorrow night, if the oil holds: the mountain that spits, and a woman who spits back."),
    ],
  },

  t02_caldera_vents: {
    id: 't02_caldera_vents',
    title: 'The Caldera Vents',
    subtitle: "A Travelers' Tale of Cinder Caldera",
    era: 'tales',
    act: 'tales',
    region: 'travelers_dock',
    canonSource: 'public/maps.js',
    summary: "A tale of ground that blows after dusk, a smith's stall that trades for Scrap, and Cinder, who sets things alight.",
    recordUnlocked: null,
    briefing: [
      say('traveler', 'sly', 'My uncle swears there is a country where the night has its own teeth, under the ground.', 'campfire'),
      say('cinder', 'cheerful', 'Vents. They glow two breaths before they blow. Step off, or walk the ash onto them.', 'arrival'),
      say('bramble', 'patient', "I'll set the mines. You set the fire. Try not to set me.", 'arrival'),
      say('traveler', 'easy', 'And some days there is an anvil that takes coin. The Merchant, they call it, and it haggles not at all.', 'rumour'),
      say('prism', 'cool', 'A sun that strikes by day, they say. Watch the circles, and take the richer Scrap.', 'sky'),
      say('cinder', 'hot', 'Flame Wall first. Questions after.', 'ready'),
    ],
    commsByTrigger: {
      start: [
        say('cinder', 'cheerful', 'Smell that? Sulphur. Good. My kind of night.'),
        say('traveler', 'sly', 'They say the outer lanes are the ones that go up.'),
      ],
      phase_1: [
        say('cinder', 'hot', 'Flame Wall across the lane. Anything that crosses keeps burning.'),
        say('bramble', 'grim', 'Snare Mine down. Rooted things catch fire nicely.'),
      ],
      phase_2: [
        say('prism', 'precise', 'Burrowers. Watch for the crack in the slag, then step aside.'),
        say('cinder', 'cheerful', 'Leech on the fire! It drinks. Burn it before it has a second glass.'),
      ],
      phase_3: [
        say('cinder', 'hot', 'Three of them alight. Supernova!'),
        say('bramble', 'patient', 'Thorn Dome. Their spit comes back to them. Stand inside.'),
      ],
      vent_eruption: [
        say('cinder', 'hot', 'Vent glowing! Off it, off it!'),
        say('prism', 'cool', 'Good. You drew the pack onto it. It did the work for us.'),
      ],
      merchant_offer: [
        say('traveler', 'easy', "Merchant's Anvil, up and waiting. Fire, relic or draft, whichever your pile covers."),
        say('cinder', 'cheerful', "Team Scrap, so don't look at me. Somebody else spent it."),
      ],
      first_blood: [
        say('cinder', 'cheerful', 'First one is a candle. Kindling keeps them lit.'),
      ],
      hero_down: [
        say('cinder', 'grim', 'Ow. The teller says I get up again. Hold on till I do.'),
      ],
      ember_low: [
        say('bramble', 'grim', 'The fire is gutting. Drop what you carry and hold the seat.'),
      ],
      boss_arrival: [
        say('traveler', 'sly', 'And up comes a thing as big as the lie I am telling about it.'),
        say('cinder', 'hot', 'Ring under it. Vents round it. Mind your feet twice.'),
      ],
      secondary_done: [
        say('prism', 'precise', 'No one scalded. A first, I am told.'),
      ],
      victory: [
        say('cinder', 'cheerful', 'Look at it go. Best night I never had.'),
        say('traveler', 'easy', 'There. My uncle never got that far. He fell asleep.'),
      ],
      defeat: [
        say('traveler', 'sly', 'Some say she walked out of the smoke after. Some say anything for a second cup.'),
        say('cinder', 'grim', 'Put me by a fire and tell it again.'),
      ],
    },
    debriefing: [
      say('traveler', 'easy', 'So ends the Caldera, unless you have heard it with two vents and a goat.'),
      say('bramble', 'patient', 'There was no goat.'),
      say('traveler', 'sly', 'Tomorrow: grass taller than a man, and a warden who does not like visitors.'),
    ],
  },

  t03_overgrown_terraces: {
    id: 't03_overgrown_terraces',
    title: 'The Overgrown Terraces',
    subtitle: "A Travelers' Tale of the Overgrown Spire",
    era: 'tales',
    act: 'tales',
    region: 'travelers_dock',
    canonSource: 'public/maps.js',
    summary: 'A tale of tall brush, healing groves, Hexers in the green and Bramble, who keeps what grows.',
    recordUnlocked: null,
    briefing: [
      say('traveler', 'easy', 'The Terraces boats tell this one. A tower of green where you cannot see your own boots.', 'campfire'),
      say('bramble', 'patient', 'Brush hides you from anyone far off. It hides them from you just the same.', 'arrival'),
      say('bramble', 'patient', 'Groves mend whoever holds them alone. Hold them alone.', 'arrival'),
      say('prism', 'cool', 'I cannot shoot what I cannot see. Burn me a window.', 'arrival'),
      say('cinder', 'cheerful', 'Do not tempt me in a garden.', 'arrival'),
      say('traveler', 'sly', 'And there is a fog some nights that halves what you see, they say, and shrinks your map.', 'sky'),
    ],
    commsByTrigger: {
      start: [
        say('bramble', 'grim', 'Quiet. Something is moving the leaves and it is not wind.'),
        say('cinder', 'cheerful', 'Could be me.'),
      ],
      phase_1: [
        say('bramble', 'patient', 'Grove below the hill. Take it before they do.'),
        say('prism', 'precise', 'Chakrams bounce nicely in a crowd. Give them a crowd.'),
      ],
      phase_2: [
        say('cinder', 'hot', 'Hexer! It wraps its friends in a ward. Kill it first.'),
        say('prism', 'cool', 'Interrupting. Do not stand between me and the hood.'),
      ],
      phase_3: [
        say('bramble', 'grim', 'Phantom Fog. Stay within a shout of each other.'),
        say('traveler', 'sly', 'That is when the story gets quiet, and you lean in.'),
      ],
      specialist_ambush: [
        say('bramble', 'grim', 'Out of the brush, all at once. Hexer, Sappers, Leeches.'),
        say('cinder', 'hot', 'Sapper first or the Walls go. Leech next or the fire does.'),
        say('prism', 'precise', 'And the Burrower under your heel. Move.'),
      ],
      grove_held: [
        say('bramble', 'patient', 'The grove is ours. Stand in it and let it work.'),
      ],
      first_blood: [
        say('bramble', 'patient', 'Root it, then cut it. Snared things take it harder.'),
      ],
      hero_down: [
        say('bramble', 'grim', 'One down in the long grass. Mark the spot or lose it.'),
      ],
      ember_low: [
        say('prism', 'cool', 'The fire is nearly in the weeds. All of you, back.'),
      ],
      boss_arrival: [
        say('traveler', 'easy', 'And the tall grass parts, and it is taller than the grass.'),
        say('bramble', 'grim', 'Dome up when it reaches the seat. Not before.'),
      ],
      secondary_done: [
        say('cinder', 'cheerful', 'I did not set anything on fire that mattered. Mostly.'),
      ],
      victory: [
        say('bramble', 'patient', 'It will grow back. That is the point of it.'),
        say('traveler', 'easy', 'And the Seedkeeper oarsmen always stop here and are quiet a while.'),
      ],
      defeat: [
        say('traveler', 'sly', 'And the green closed over it. Or so says a man who was not there.'),
        say('bramble', 'grim', 'I let go of the grove too soon.'),
      ],
    },
    debriefing: [
      say('traveler', 'easy', "That's the Spire. Every boat has it with a different number of floors."),
      say('bramble', 'patient', 'There are no floors. There are steps, and someone carried the soil.'),
      say('traveler', 'sly', 'One more, the last of them, and the worst. Iron walking on ice, and a thing that weaves.'),
    ],
  },

  t04_iron_and_void: {
    id: 't04_iron_and_void',
    title: 'Iron and Void',
    subtitle: "A Travelers' Tale of Glacier Basin",
    era: 'tales',
    act: 'tales',
    region: 'travelers_dock',
    canonSource: 'public/content.js',
    summary: "The tallest tale the boats have: ice underfoot, a pair of moons, the Iron Leviathan and the Void Weaver.",
    recordUnlocked: null,
    briefing: [
      say('traveler', 'sly', 'No one tells this one sober, and no one tells it the same way twice.', 'campfire'),
      say('traveler', 'easy', 'A basin of ice where your boots keep going after you stop.', 'campfire'),
      say('prism', 'cool', 'Iron Leviathan. Two guns on its back. While they stand, it shrugs you off.', 'the leviathan'),
      say('bramble', 'patient', 'Break the turrets first. Then the beast is only large.', 'the leviathan'),
      say('cinder', 'cheerful', 'And the Void Weaver sweeps a beam and splits into mirages when you hurt it. Lovely.', 'the weaver'),
      say('traveler', 'sly', 'Some nights, under a pair of moons, smaller Tyrants march in twos.', 'sky'),
    ],
    commsByTrigger: {
      start: [
        say('bramble', 'grim', 'Ice. Plan your stop two strides early.'),
        say('cinder', 'cheerful', 'Or do not stop at all.'),
      ],
      phase_1: [
        say('prism', 'precise', 'Left turret marked. Rail through it.'),
        say('bramble', 'grim', 'Mine under its path. It is slow. It will find it.'),
      ],
      phase_2: [
        say('cinder', 'hot', 'Both turrets gone! Now it feels everything.'),
        say('leviathan', 'grinding', 'Plates groan over the ice, and every step leaves a crack behind it.'),
      ],
      phase_3: [
        say('prism', 'cool', 'Beam winding up. One breath. Cross behind it, not ahead.'),
        say('void_weaver', 'thin', 'The line of light swings round, patient as a needle through cloth.'),
      ],
      weaver_split: [
        say('void_weaver', 'doubled', 'One Weaver becomes three, and two of them are thinner than the third.'),
        say('cinder', 'hot', 'Mirages! They hit half as hard and they do not last. Keep your head.'),
        say('prism', 'precise', 'Shoot the solid one.'),
      ],
      convoy_spotted: [
        say('traveler', 'sly', 'And would you believe it, the iron wagon rolls in right in the middle.'),
        say('bramble', 'grim', 'Leave it unless it is in range. The beast comes first.'),
      ],
      first_blood: [
        say('cinder', 'cheerful', 'Small ones first. Warm up.'),
      ],
      hero_down: [
        say('prism', 'cool', 'Down on the ice, and still sliding. Cover until the body stops.'),
      ],
      ember_low: [
        say('bramble', 'grim', 'It is at the fire. Dome up. Everybody in.'),
      ],
      boss_arrival: [
        say('traveler', 'sly', 'Here the old cook always bangs the pot, so you know it has arrived.'),
        say('prism', 'cool', 'Leviathan north. It has seen us. Spread out.'),
      ],
      secondary_done: [
        say('prism', 'precise', 'Both turrets before the first volley landed. I will allow myself a smile.'),
      ],
      victory: [
        say('cinder', 'cheerful', 'Iron sunk, void unpicked. Tell that at your next port.'),
        say('traveler', 'easy', 'I will. Nobody will believe a word, which is how you know it is a good one.'),
      ],
      defeat: [
        say('traveler', 'sly', 'And that is where most tellers stop, and hold out their cup.'),
        say('bramble', 'grim', 'We stood in the beam. Again.'),
      ],
    },
    debriefing: [
      say('traveler', 'easy', "That's all four. None of it in any Record, and no Keeper's book has a line of it."),
      say('cinder', 'cheerful', 'So it did not happen?'),
      say('traveler', 'sly', "I said it isn't written. Bank the fire. We stand off at dawn."),
    ],
  },

  ...tales2Scripts(say),
};

// ------------------------------------------------------------------------------------------
// The Salvage Record: found documents, abridged from lore/record/. Each core mission opens one.
// ------------------------------------------------------------------------------------------
const record = (index, id, unlockMissionId, sourceFile, body) =>
  ({ id, index, unlockMissionId, sourceFile, ...body });

export const SALVAGE_RECORDS = {
  rec_01_fall: record(1, 'rec_01_fall', 'c01_landfall', 'lore/record/01-the-fall.md', {
    title: 'The Fall',
    archivalHeader: 'Night book of the Callow Hill observatory. Recovered in a sealed brass tube from the dawn wreck below the Greenstep.',
    sourceDate: '0 D.',
    author: 'A. Vance, senior observer',
    summary: 'An astronomer times the breaking of the Hearthstar and the piece of it that made the island.',
    paragraphs: [
      '3rd. Seeing 4. Air 6 degrees. The Hearthstar half a magnitude above the tables. It is the steadiest light in the northern sky, so the fault is likely mine.',
      '5th. Two lobes, visible by eye. Wired the Society. Their reply: Check your mounting. I have checked my mounting.',
      '7th. Three lobes at dusk. By midnight I had stopped counting. The Hearthstar is coming apart, and I understood what I was looking at.',
      '20th. The arc has closed. It is a ring, with bands in it: a red, a grey, a dark one like iron, and a thin bright one that has not stopped glowing.',
      '38th. One bright fragment has left the ring. It will come down in the western sea, well out. I am relieved to write well out.',
      '41st. It came down at 2:14 by the observatory clock. Then the harbour went out. Then it came in.',
      '47th. Water at the foot of the hill road. I have sealed the plates in the tube with this book. I would ask you to check my mounting.',
      '48th. The moon went behind the red band tonight and came out the other side the colour of a coal.',
    ],
    marginNote: 'His "western sea" is ours. He timed the piece that made this island to the minute, and then went on writing for a week. The 48th is the first Blood Moon anyone wrote down. T. Lir',
  }),

  rec_02_first_night: record(2, 'rec_02_first_night', 'c02_the_count', 'lore/record/02-first-night.md', {
    title: 'Watch Log, First Night',
    archivalHeader: 'Lantern Expedition. Watch log of the camp on the north hearthstone, with the surgeon\'s addendum. Held at Brazier Rise.',
    sourceDate: 'Night 1, 187 D.',
    author: 'N. Wick, barge-keeper, acting watch',
    summary: 'The first rising, the last accurate count, and the first of the dead to stand up.',
    paragraphs: [
      'Dusk + 0:09. Movement. Not from the shore. From the trench.',
      'Dusk + 0:11. Count 14. Small, fast, no eyes I can find. All of them facing the Ember. None facing us. Brask asks leave to fire. Captain Cael says wait.',
      'Dusk + 0:12. They do not wait.',
      'Dusk + 0:22. Venn up on the cradle-stones with her lamp gun. Tallow working on the porter. Holt still down at the well. No word from the well.',
      'Dusk + 0:41. Anvil down. Brask down. East gap. Three on him.',
      'Dusk + 0:43. Tallow has laid Brask at the foot of the hearthstone, in the light. He could not think where else to put him. Brask is standing up.',
      'Dusk + 0:43. I counted eight breaths. The one count I have kept tonight. I am writing what I see.',
      'Count of the dead: nine. Names to the Captains\' book. Count of the dead standing: one.',
      'Addendum, H. Reeve, surgeon: Throat opened, no pulse, the eyes fixed. I pronounced him dead. Until tonight I have been right every time. He is at present eating.',
    ],
    marginNote: 'Eight breaths. It has been eight ever since.',
  }),

  rec_03_provident_ledger: record(3, 'rec_03_provident_ledger', 'c03_the_mantle', 'lore/record/03-provident-ledger.md', {
    title: "The Provident's Ledger",
    archivalHeader: 'PROVIDENT. SUPPLY LEDGER. Read off the beacon relay at Breakwater Point by its beacon-keepers.',
    sourceDate: '187 D. to 262 D.',
    author: 'The sky-barge Provident, which keeps itself',
    summary: 'A barge that cannot tell the dead from the living goes on supplying them.',
    paragraphs: [
      'STANDING ORDER, DAY 0003, VERBATIM: "Keep them fed. Drop where the beacons say. Nothing lands by the fire, ever. Good stuff furthest out."',
      'ORDER ACCEPTED. NO EXPIRY GIVEN.',
      'DAY 0001. Crew tags issued: 91. Fire: 1. Exclusion zones: 1.',
      'DAY 0002. Tags silent: 9. Tag BRASK, O.: resumed the same night. Logged: TRANSIENT FAULT.',
      'DAY 0006. Tags HOLT, WICK, VENN, TALLOW, BRASK read present at three beacons at once. Logged: FAULT, TAG HARDWARE. Supply continued at all three beacons.',
      'DAY 0412. VENN S. (location 2) and VENN S. (location 3). Crew discharged weapons at crew. Classified: CREW TRAINING.',
      'DAY 9,011. Fire: 1. Crew tags: 5, each at one location. STATUS: NOMINAL. First nominal reading since DAY 0005.',
      'DAY 27,394. R2 violations to date: 0. Nothing has landed by the fire. Supply continuing.',
    ],
    marginNote: 'It only calls the island nominal when the fire is whole. It is right anyway. Nobody answer it: if it gets a new order from her it will obey that instead. T. Lir',
  }),

  rec_04_field_bestiary: record(4, 'rec_04_field_bestiary', 'c04_blood_moon', 'lore/record/04-field-bestiary.md', {
    title: "Harrow's Field Pages",
    archivalHeader: 'Loose pages from the field book of the Expedition naturalist. The first bestiary. Kept at the Greenstep.',
    sourceDate: 'Nights 1 to 4, 187 D.',
    author: 'Odile Harrow, naturalist',
    summary: 'The Tide learns, and the first person to write it down does not yet know that she has seen it learn.',
    paragraphs: [
      'Night 1. Size of a large dog. Six limbs, sometimes eight. No eyes. Ash, bound with something like iron filings.',
      'They did not come from the sea. There are holes in the slag inside our own stakes, in a ring round the camp, each one damp.',
      'I do not think we were attacked. I think we were in the way.',
      'Night 2. A new form. It keeps its distance and spits. Last night was the first time anyone had shot at them. Probably the two facts are not related.',
      'Night 3. A third new form, slow and heavy. Three blows to a wall for every one to a person. It is very well made for breaking walls, which is odd, since until this morning there were none.',
      'Night 4. A second crowned one, twice as fast, glowing red at the chest. Could they eat on the way up?',
      'Each one, broken open, has a small heat at its centre, like a coal not yet gone out.',
      'If I had to say what they were for, I would say each one is carrying something to the fire.',
    ],
    marginNote: 'Read her Nights 2 and 3 again. The Tide learns. She never saw the Frost Crowned: there were none before there were Pylons. T. Lir',
  }),

  rec_05_assay_of_tears: record(5, 'rec_05_assay_of_tears', 'c05_wellfire', 'lore/record/05-assay-of-tears.md', {
    title: 'An Assay of Six Stones',
    archivalHeader: "Bench notes on the gems that fall from the Tide's dead. Found in a drawer of the Rise's assay room.",
    sourceDate: '223 and 224 D.',
    author: 'Jory Pask, assayer to the Hearthwrights',
    summary: 'An assayer tries to keep a tear, fails, and meets the one that cannot be assayed at all.',
    paragraphs: [
      'Purpose: what the tears are, whether they can be kept, and whether they can be made. The Hearthwrights would like all three answers to be yes.',
      'Forty-five breaths from the breaking to the dark, in a crucible, in wool or in a bare hand. Whatever keeps them warm is not heat.',
      'Blue, Rush. Red, Fury. Green, Mend. Violet, Surge: it smells of the air before a storm. Gold, Goldrush: the bolt has not changed since. I have.',
      'I saw a Skitter take a red one up into itself. It came on with a crown over its head. Do not leave the red ones lying.',
      'Conclusion, provisional: each does one thing and then is nothing. None can be kept. None can be made.',
      'Stone 6. Amber, if amber could be every colour at once. Our Anvil picked it up, and he wept.',
      'For fifteen breaths our Five moved like one crew. Nobody called an order. Then they were five again.',
      'I asked him afterwards. He said, "It was before," and went to stand the gate.',
    ],
    marginNote: 'Ember Unity. A crumb from before the Sundering, never split. T. Lir',
  }),

  rec_06_holts_forge_book: record(6, 'rec_06_holts_forge_book', 'c06_the_anvil', 'lore/record/06-holts-forge-book.md', {
    title: "Maren Holt's Forge-Book",
    archivalHeader: 'Last entries in the work-book of the master smith to the Lantern Compact. Kept at the Greenstep, under glass.',
    sourceDate: 'Nights 3 to 5, 187 D.',
    author: 'Maren Holt',
    summary: 'A tidy worker writes out the Sundering while she still has time to change her mind.',
    paragraphs: [
      'N3. Red moon. Things w/ crowns on, two. One had a hull-plate in it. Mine? Checked: no. Azure rivet pattern. Good.',
      "Brask's plate took a split at the rim. Re-fused overnight on its own. I did not tell him I made it do that. Luck stands better.",
      'D4. The mother-cast throws a field round me. Why not small copies on posts. Cast six, five took. Venn says it feels like standing with her back to a fire. Good. That is what it is.',
      'N5. Big one. Size of a house. Came up at the rise. Hits the ground and the ground cracks in a ring. Hold at the rise is broken.',
      'Three captains in my forge. Ships, says Cael. Hold, says Marrow. Ground, says Lir. All three right, likely. None can carry it far enough and they know it.',
      'Mine to do, then. Anvil: good. Hammer: the three-pound hand hammer, so I can feel what it does.',
      'Three. Not two, two can still both go out. Not four, I do not have four parties. So that no one night can put out all of it.',
      'Three is how many I can carry the blame for.',
    ],
    marginNote: 'The book was found on the anvil, open at this page. The anvil still comes up, some days.',
  }),

  rec_07_tyrant_night_orders: record(7, 'rec_07_tyrant_night_orders', 'c07_colossus', 'lore/record/07-tyrant-night-orders.md', {
    title: 'Standing Orders for a Tyrant Night',
    archivalHeader: "A drill sheet in at least six inks, begun at Breakwater Point. This copy was taken down from the Greenstep's hearth-post.",
    sourceDate: 'Many vigils',
    author: 'Many hands',
    summary: 'One rule, repeated in a different colour for each Tyrant.',
    paragraphs: [
      'READ BEFORE EVERY FIFTH DUSK. READ AGAIN IF YOU WERE NOT LISTENING.',
      'THE RULE UNDER ALL THE RULES. The ground gathers before the blow. Be outside the ring when it closes. (In brown ink: There is no second rule.)',
      'NIGHT 5, THE COLOSSUS, ring red. Walls inside the ring will break. Build so you can lose them. Do NOT stand the gate inside the ring. Brask knows this. Tell him anyway.',
      'NIGHT 10, THE HIVE MATRIARCH, ring green. She does not come alone. She is never alone again after the first breath.',
      'Count the volleys. It is always the same number. (In pencil: What number? Under it: Ask the one who wrote the pencil line where he was standing.)',
      'NIGHT 15, THE ASH SOVEREIGN, ring violet. It drinks a shield before it touches flesh. Do not be the nearest.',
      'If it speaks, do not answer. (It does not speak. Then you will have nothing to write down.)',
      'LAST. The Tyrant does not want you. It wants the fire. You are standing between.',
    ],
    marginNote: 'At the foot, in very old ink: Maren said it first, the night the big one came: the ground tells you. She was standing inside the ring at the time.',
  }),

  rec_08_captains_letters: record(8, 'rec_08_captains_letters', 'c08_the_raid', 'lore/record/08-captains-letters.md', {
    title: 'Three Letters',
    archivalHeader: 'One letter from each captain to their people at home, all sent on one ship. Kept together at the Greenstep.',
    sourceDate: 'Weeks after the Sundering, 187 D.',
    author: 'Idris Cael, Thessa Marrow and Onwe Lir',
    summary: 'Each captain reads the same Compact and finds a different fire in it.',
    paragraphs: [
      'CAEL: I sent a splinter of our third home ahead of us, in a lantern. It guttered the moment the boat left the slag. A third cannot cross. A whole fire can.',
      'CAEL: Brask was at the gate this morning. He nodded to me. I nodded back. I did not know what else to do. Fire is for the living. Send borax, and men.',
      'MARROW: The Tide comes for the fire. Wherever the fire goes, it will follow. The fire stays. The Tide stays with it. That is the duty.',
      "MARROW: Venn came off the wall at dusk and asked after my sister's boat by name. I answered her. Fire is a duty. Hold the water.",
      'LIR: Every morning I take its breadth with the same cord. It is wider than on the day it was struck. It grows.',
      'LIR: A seed is not shared by cutting it in three. It is shared by planting it and waiting.',
      'LIR: The five are here, in the green light. They seem to know us. I would like to be sure we know them. Fire is a seed.',
    ],
    marginNote: 'The ship sank off the Sunk Marches. The letters came up in the dawn wrecks seventy years later, one under each hold. None of them ever reached home. T. Lir',
  }),

  rec_09_kit_list: record(9, 'rec_09_kit_list', 'c09_matriarch', 'lore/record/09-kit-list.md', {
    title: "The Quartermaster's Kit List",
    archivalHeader: 'Lantern Expedition kit ledger. Kit drawn for the Crossing. Ninety-one persons. Each to sign for what they carry ashore.',
    sourceDate: '187 D., at sea',
    author: 'Lorne Hadley, quartermaster, with later hands',
    summary: 'Twelve lines of kit, every one ticked by the Keepers who were offered it back.',
    paragraphs: [
      'Line 341. Foundry shot, cast hollow. Dace Unwin. Will not say why hollow. "You\'ll see."',
      'Line 342. Lightning rod. Nell Wick. Taken off her by Cpl. Unwin as a danger to the powder. She wants it back.',
      'Lines 343 and 344. Cycling bolt, Petra Loam. Vine-spike, Tam Orrel. They share a post. She talks through his watch. He does not talk at all.',
      'Lines 345 and 346. Leech-coil, Halla Reeve. Bramble-mail, Bryn Aldous, who has cut himself on it three times already.',
      'Lines 347 and 348. Relay cell, Fen Ostrow: says past rating is the point. Boots, Kit Sorrel: already worn through one pair.',
      "Lines 349 and 350. Wreck-hook, Hob Dray: found Kell his stone. Mason's level, Yusta Kell: will not let anyone else carry it.",
      'Lines 351 and 352. Tally-knife, Avel Morn: decides what is finished. Spare cell, L. Hadley: "Someone sensible should have one."',
      'Later hand: Nothing on the first day. On the first day nobody had died yet. Each dawn from the second the fire offers three.',
    ],
    marginNote: 'He signed for it so that someone sensible would have one. Someone has carried it at every fire since. T. Lir',
  }),

  rec_10_almanac_and_stakes: record(10, 'rec_10_almanac_and_stakes', 'c10_the_stakes', 'lore/record/10-almanac-and-stakes.md', {
    title: 'A Page of the Almanac, and the Vows',
    archivalHeader: "Two leaves sewn together. Found in a Keeper's kit at the Greenstep.",
    sourceDate: 'Thaw, 248 D.',
    author: 'Keepers, unsigned',
    summary: 'A day read off the Shroud before it happens, and the five vows a Keeper may drive into the hearth.',
    paragraphs: [
      'Every Keeper who reads this page keeps the same vigil. Compare at the end how far you got, and do not lie.',
      'Night 3, the iron band. Night 6, the ash band. Night 9, the red dust. Night 12, the unburnt band. The same moon never rises twice running.',
      'KINDLED: I drive this for the night the Crowned came early. CINDER TIDE: Let my days be short. I will not waste the light.',
      'ECLIPSE RISING: Let the Shroud turn quicker over me. IRON TYRANTS: Let them come in iron. I will stand outside the ring.',
      "EMBER'S EDGE: Let my hold be poor and the Tide be quick. The fire will burn truer for it.",
      'Then all, together: Fire fed on harder nights burns truer. Let it burn true.',
      'THE OATH OF THE LONG VIGIL: We will not gather a fallen fire. We keep vigil until every fire is out, and we count only who falls last.',
    ],
    marginNote: 'In several hands: Night 7, the Point. Night 9, the Rise. Night 11, the Greenstep. Night 12, the Greenstep, and we saw the moon come up, so the page was right about that too.',
  }),

  rec_11_sovereign_said: record(11, 'rec_11_sovereign_said', 'c11_sovereign', 'lore/record/11-what-the-sovereign-said.md', {
    title: 'What the Sovereign Said',
    archivalHeader: 'Testimonies gathered at all three holds from those who stood close enough to hear it. Kept at Breakwater Point.',
    sourceDate: '239 to 258 D.',
    author: 'A Keeper of Breakwater Point who did not sign',
    summary: 'Voices it should not have, a question about which way it faced, and no conclusion.',
    paragraphs: [
      '239 D. "It said my name. Not the name on the roll. Ilka. Only my mother calls me that, and she is at home on the Sound."',
      '244 D. "Old Garrow\'s voice. He has been in the ground eleven years. It said, exactly the way he said it, Bring it home, lad."',
      '247 D. "Counting. Slow. I think it was counting down. It stopped at one. Then it burst."',
      '250 D. "Nothing. It made no sound at all. At home I lie awake listening for it."',
      '253 D. "A long low note, and a word in it. I took it for home. I wanted to be home very much."',
      '256 D. Imre Tallow of the Greenstep would rather not answer. He asked instead: "Which way was it facing? Toward them, or toward the fire?"',
      '258 D. "It said Ilka. That is not my name. Is it someone\'s?"',
      'I was asked to collect, and I have collected. I was not asked to conclude anything, and I do not.',
    ],
    marginNote: 'The Keeper of 239 left the island in 241. The Keeper of 258 had never met her. T. Lir',
  }),

  rec_12_citadel_roll: record(12, 'rec_12_citadel_roll', 'c12_citadel', 'lore/record/12-the-citadel-roll.md', {
    title: 'The Citadel Roll',
    archivalHeader: 'THE CITADEL ROLL. A board by the first hearthstone at Brazier Rise, each line in the hand of one who stood.',
    sourceDate: '196 D. to 262 D.',
    author: 'Many Keepers, and W. Odell',
    summary: 'Every time the whole fire was kept and not struck, and how many nights it lasted.',
    paragraphs: [
      'Here are written the vigils in which the whole fire was not struck again, but carried to the first hearthstone and kept by all three colours, with one set of Five.',
      '196 D., 38th vigil. 4 nights. The first. Called heresy at all three fires, and stood anyway.',
      '211 D., 100th vigil. 11 nights. Marrow\'s grandmother\'s.',
      '226 D., 162nd vigil. 15 nights. The first to see the Sovereign from inside. It was the Sovereign that ended it.',
      '240 D., 220th vigil. 20 nights. Saw the Colossus come round again. Was not ready for it to be bigger.',
      '259 D., 300th vigil. 27 nights. The longest. Ask anyone who stood it what night 27 was like, and then do not.',
      '262 D., 312th vigil. Carried by the Greenstep, with Brazier Rise and Breakwater Point. Nights stood: (left blank).',
      'Entered by W. Odell.',
    ],
    marginNote: 'Ninety Keepers lit the 259 D. fire. Eleven walked off the Rise. T. Lir. A copyist adds: the last line is in a new hand, and a young one.',
  }),

  ...act5Records(record),
  ...act6Records(record),
};

// ------------------------------------------------------------------------------------------
// Remembrances. Keys match the Relic and Synergy ids in sim.js.
// 'classic' is canon. 'traveler_echo' is boat-crew hearsay about the expansion Relics.
// ------------------------------------------------------------------------------------------
const relic = (id, name, owner, hold, ledger, memory) =>
  ({ id, kind: 'relic', echoType: 'classic', name, owner, hold, ledger, memory });
const duo = (id, name, req, owner, memory) =>
  ({ id, kind: 'synergy', echoType: 'classic', name, req, owner, memory });
const echo = (id, name, memory) =>
  ({ id, kind: 'relic', echoType: 'traveler_echo', name, owner: 'Nobody the Record names', hold: null, ledger: 'Not on any kit list.', memory });

export const REMEMBRANCE_LORE = {
  hollowpoint: relic('hollowpoint', 'Hollow Point', 'Dace Unwin, gate-corporal', 'amber',
    'Line 341. Foundry shot, cast hollow, 2 bags.',
    'He would not say why hollow. He said you would see, and argued with Nell Wick about lightning until the end.'),
  rapidbolt: relic('rapidbolt', 'Rapid Bolt', 'Petra Loam, signal-gunner', 'azure',
    'Line 343. Cycling bolt, signal pattern.',
    'She shared a post with Tam Orrel and talked all through his watch.'),
  pierce: relic('pierce', 'Pierce', 'Tam Orrel, spiker', 'jade',
    'Line 344. Vine-spike, iron, long.',
    'Made to go through one trunk and into the next. He shared a post with Loam and did not talk at all.'),
  vampiric: relic('vampiric', 'Vampiric', 'Halla Reeve, surgeon', 'compact',
    'Line 345. Leech-coil, surgical.',
    'She asked for two and was given one. "Then I shan\'t waste it."'),
  overcharge: relic('overcharge', 'Overcharge', 'Fen Ostrow, relay-keeper', 'azure',
    'Line 347. Relay cell, wound past rating.',
    'He was told a hundred times it would kill him. It did not, because something else got there first.'),
  thorns: relic('thorns', 'Thorns', 'Bryn Aldous, thorn-warden', 'jade',
    'Line 346. Bramble-mail, terrace weave.',
    'He cut himself on it every day they had, and Reeve dressed every cut.'),
  swiftstep: relic('swiftstep', 'Swiftstep', 'Kit Sorrel, deck-runner', 'compact',
    "Line 348. Boots, deck-runner's.",
    'Fastest man on a wet deck Sael ever saw, and it did him no good at all.'),
  salvager: relic('salvager', 'Salvager', 'Hob Dray, wreck-diver', 'azure',
    "Line 349. Wreck-hook, diver's.",
    'He taught Sael that a door is just a wall somebody lost an argument with.'),
  fortifier: relic('fortifier', 'Fortifier', 'Yusta Kell, mason', 'azure',
    "Line 350. Level, mason's, breakwater pattern.",
    'She would not let anyone else carry it. Dray found her the stone she built with.'),
  executioner: relic('executioner', 'Executioner', 'Avel Morn, gate-judge', 'amber',
    'Line 351. Tally-knife.',
    'Decided what was finished, and notched it.'),
  capacitor: relic('capacitor', 'Capacitor', 'Lorne Hadley, quartermaster', 'compact',
    'Line 352. Spare cell, Provident stores.',
    'Signed for so that someone sensible would have one. Someone has carried it at every fire since.'),
  arc_coil: relic('arc_coil', 'Arc Coil', "Nell Wick's rod, carried by Dace Unwin", 'compact',
    'Line 342. Lightning rod, copper, one.',
    'Unwin took it off her as a danger to the powder. It never worked the way she meant.'),

  stormfire: duo('stormfire', 'Stormfire', ['hollowpoint', 'arc_coil'], 'Dace Unwin and Nell Wick',
    'A gate-guard and the engineer he argued with. He said lightning would obey if it had something heavy to follow.'),
  bloodforged: duo('bloodforged', 'Bloodforged', ['vampiric', 'thorns'], 'Halla Reeve and Bryn Aldous',
    'The surgeon and her patient. What the mail gives back to the Tide, the coil gives back to the hero.'),
  gatling: duo('gatling', 'Gatling', ['rapidbolt', 'pierce'], 'Petra Loam and Tam Orrel',
    'One post, two guns, one of them talking.'),
  architect: duo('architect', 'Architect', ['fortifier', 'salvager'], 'Yusta Kell and Hob Dray',
    'The diver found the mason her stone, and the mason built with it.'),

  cryo_core: echo('cryo_core', 'Cryo Core', 'A boat cook says it is a lump of the deep Greywater that never learned to melt.'),
  ember_heart: echo('ember_heart', 'Ember Heart', 'They say someone held a coal to their chest one whole winter and it stayed.'),
  ricochet: echo('ricochet', 'Ricochet', 'A skiff hand swears a shot once came back off a pillar and asked politely to go again.'),
  aegis_weave: echo('aegis_weave', 'Aegis Weave', 'Sail-thread from a dome somebody saw once, or says they saw.'),
  bounty_hunter: echo('bounty_hunter', 'Bounty Hunter', 'A tally stick notched for every crown brought in. The count differs by port.'),
  adrenaline: echo('adrenaline', 'Adrenaline', 'What a sailor feels when the oar snaps. Kept in a stoppered flask.'),
  siege_breaker: echo('siege_breaker', 'Siege Breaker', 'A wedge said to have opened a slag-glass Wall that was not its own.'),
  phase_cloak: echo('phase_cloak', 'Phase Cloak', 'An oilskin that is a step ahead of the person wearing it.'),
  tesla_pylon: echo('tesla_pylon', 'Tesla Pylon', 'A coil for a Pylon, from someone who thought cold was not enough.'),
  scrap_magnet: echo('scrap_magnet', 'Scrap Magnet', 'A lodestone on a cord. Every oar-hand claims to have lost one.'),
  berserker: echo('berserker', 'Berserker', 'A red rag tied on when things go badly. It is said things then go worse for the other side.'),
  chrono_shard: echo('chrono_shard', 'Chrono Shard', 'A splinter that is warm before it should be. The teller never says more.'),
  pyre_brand: echo('pyre_brand', 'Pyre Brand', 'A crate iron off the Amber boat. What it marks goes on smoking after the iron is put away.'),
  graft_sap: echo('graft_sap', 'Graft Sap', 'Terrace paint for a cut branch. Some swear it closes skin too, with a good Wall to lean on.'),
  tidestone: echo('tidestone', 'Tidestone', 'A ballast stone thrown over the side twice. Twice it was back in the bilge, still wet.'),
  barge_anchor: echo('barge_anchor', 'Barge Anchor', "A fluke off the Provident's smallest anchor. A burden to walk with, a comfort to stand with."),
  shatter_lens: echo('shatter_lens', 'Shatter Lens', 'A cracked glass. Look at something held fast and the crack lies along the place to hit.'),
  echo_chime: echo('echo_chime', 'Echo Chime', 'A buoy bell from a port nobody will name. Strike true and it rings you ready again.'),
  slag_capacitor: echo('slag_capacitor', 'Slag Capacitor', 'A knot of slag that hums when you pick over a wreck. A skiff hand swears to it under oath.'),
  hearth_compass: echo('hearth_compass', 'Hearth Compass', 'The needle points home and nowhere else. Put home behind you, they say, and your boots go light.'),
};

// ------------------------------------------------------------------------------------------
// The Travelers' Journal: the frame round each tale, and why none of it is canon.
// ------------------------------------------------------------------------------------------
export const TRAVELER_JOURNAL = {
  t01_sunken_causeway: {
    id: 'journal_t01',
    missionId: 't01_sunken_causeway',
    title: 'The Cook of the Azure Boat',
    teller: 'A ship\'s cook, heard second-hand by the Oar-Hand',
    setting: 'The galley brazier on the Azure boat, anchored off the south-east shingle, the pot still on it.',
    paragraphs: [
      'The three boats stand off in the Ringwater while a vigil is fought. There is nothing to do on them but wait and talk, and the talk grows.',
      'The cook says there is a second shore, the Sunken Ruin, where pillars cut the sight and two bridges cross. No Keeper has walked it, and no page of the Record names it.',
      'He puts a marksman there, Prism, who fires light through three bodies and blinks away leaving a copy behind. In some tellings Prism fights close and quick, and the teller calls that Parallax.',
      'He puts works there no hold has ever raised: a Flame Mortar that lobs, a Scrap Relay that earns, a Jump Pad that throws you over your own Wall.',
      'And the Armored Convoy, rolling with its escorts and a chest. Ask him where it is going and he asks for more salt.',
    ],
    caveat: 'The Five never sat at this fire. Nothing here is in the canon of the Five.',
  },
  t02_caldera_vents: {
    id: 'journal_t02',
    missionId: 't02_caldera_vents',
    title: "The Oar-Hand's Uncle",
    teller: 'The Oar-Hand, on the authority of an uncle now dead',
    setting: 'Below deck in a squall, one lamp between nine.',
    paragraphs: [
      'The uncle rowed for the Hearthwrights and saw, or heard of, a country where the ground blows after dusk. He called it Cinder Caldera.',
      'There a pyromancer named Cinder lays a wall of flame and, when enough things are burning, sets them all off at once. Careful tellers add a second way of doing it, the Firebreak, wide and cooler.',
      "There too stands the Merchant's Anvil, which takes a team's Scrap and gives back a mended fire or a deeper relic. Keepers who hear this look sharply at the teller: there is one anvil, and it is Maren Holt's, and it takes nothing in coin.",
      'The uncle also spoke of a sun that strikes by day, and of creatures that tunnel and creatures that drink. The Bestiary has none of them.',
      'The Oar-Hand admits the uncle was not a truthful man. He was, however, very good.',
    ],
    caveat: 'A rumour from the boats. The Keepers keep no page for it.',
  },
  t03_overgrown_terraces: {
    id: 'journal_t03',
    missionId: 't03_overgrown_terraces',
    title: 'What the Terrace Crew Sing',
    teller: 'The Seedkeeper rowers, as a rowing song with the verses talked through',
    setting: 'A still evening, oars shipped, the green lamp on the bow.',
    paragraphs: [
      'The Greenstep is the only soil on Emberhold. The rowers cannot stand that, so they sing of the Overgrown Spire, where soil is everywhere and brush hides a standing man.',
      'Its warden is Bramble, who throws chakrams that skip between bodies, roots them with mines and raises a dome of thorns that sends their spit back. A sterner verse calls the warden Hedge and gives the dome more room.',
      'The groves in the song mend whoever holds them alone. The rowers slow the stroke on that line.',
      'The bad verses have Hexers who ward their own, and a fog that halves what anyone can see.',
      'No one claims to have been there. Claiming it would end the song.',
    ],
    caveat: "Bramble the warden is not Bryn Aldous's bramble-mail, though rowers blur the two.",
  },
  t04_iron_and_void: {
    id: 'journal_t04',
    missionId: 't04_iron_and_void',
    title: 'The Last Night Aboard',
    teller: 'All three crews at once, contradicting each other',
    setting: 'The night before the boats go home, with the three lamps in view and every story allowed.',
    paragraphs: [
      'On the last night the boats raft together and each tries to top the others.',
      'Amber puts iron in it: the Iron Leviathan, with two guns on its back that shield it while they stand.',
      'Azure puts the sky in it: the Void Weaver, which sweeps a beam and, hurt, splits into mirages.',
      'Jade adds a pair of moons, under which Tyrants march in twos. Somebody adds ice. Everybody adds the wagon again.',
      'There are Three Tyrants. Every Keeper knows it and every child can name them. That is why this is a tale.',
    ],
    caveat: 'Strictly hearsay. The Keepers count three Tyrants and no more.',
  },

  ...TALES2_JOURNAL,
};

// ------------------------------------------------------------------------------------------
// The War Table: region tooltips. nx and ny are 0..1 across the table map, north at the top.
// ------------------------------------------------------------------------------------------
export const ISLAND_REGIONS = {
  hearthwell: {
    id: 'hearthwell', name: 'The Hearthwell', nx: 0.5, ny: 0.5,
    tooltip: 'The dead centre, where the Ember first lay. Things still rise there.',
    eras: {
      '187D': "Where the fire was found. Maren Holt's forge stands here for the heat.",
      '262D': 'The Wellfire, the Blood Altar and the Cursed Forge come up by day and are gone by dusk.',
      '263D': 'Three Anchor Pylons stand up out of the slag, with a sky-barge tied to them.',
    },
  },
  brazier_rise: {
    id: 'brazier_rise', name: 'Brazier Rise', nx: 0.5, ny: 0.14,
    tooltip: "North. The first hearthstone, where the unsplit Ember was seated. Amber's hold.",
    eras: {
      '187D': 'The first camp. A trench, then slag-glass blocks, then the hill that broke.',
      '262D': 'The Hearthwrights of the Amber Reach. The Citadel roll hangs beside a stone three times too big for a third.',
      '263D': 'The whole fire has gone down through its own hearthstone and rooted. The pear whip in the crack is in flower.',
    },
  },
  breakwater_point: {
    id: 'breakwater_point', name: 'Breakwater Point', nx: 0.81, ny: 0.68,
    tooltip: "South-east. Azure's hold, built like a sea-wall facing inland.",
    eras: {
      '187D': "Open slag until the fifth night, when Thessa Marrow's party carried a third up it.",
      '262D': 'The Tidewardens of Azure Sound. A blue lamp, and the beacon relay that reads the barge.',
      '263D': 'The seat is cold and the relay is still manned. A Hearth Lamp stands where the third burned.',
    },
  },
  greenstep: {
    id: 'greenstep', name: 'The Greenstep', nx: 0.19, ny: 0.68,
    tooltip: "South-west. Jade's hold, terraced, the only place on the island with soil.",
    eras: {
      '187D': "Bare rise until Onwe Lir's party laid soil and set down a third of the fire.",
      '262D': 'The Seedkeepers. Seven terraces, a seat cut too large, and nine seedlings in a crate.',
      '263D': 'Soil on the terraces and no fire above them. A Hearth Lamp stands where the third burned.',
    },
  },
  slagfields: {
    id: 'slagfields', name: 'The Slagfields', nx: 0.66, ny: 0.34,
    tooltip: 'The open ground between the holds, where crates fall, wrecks wash up and rivals meet.',
    eras: {
      '187D': 'Grey shelf between the trench and the well. Nothing on it yet but the walk.',
      '262D': "The Provident's richest crates come down here, in reach of anyone.",
    },
  },
  ringwater: {
    id: 'ringwater', name: 'The Ringwater', nx: 0.08, ny: 0.4,
    tooltip: 'The shore. Nobody builds there.',
    eras: {
      '187D': 'Three ships lie off it. The Tide does not come from here, whatever it sounds like.',
      '262D': 'Three boats stand off till the vigil is done, to take the news home.',
    },
  },
  // The second book's places. The barge is drawn west of the well it is moored over, so that both can be read.
  provident: {
    id: 'provident', name: 'The Provident', nx: 0.34, ny: 0.42,
    tooltip: 'The sky-barge, down through the cloud for the first time in seventy-five years and moored over the Hearthwell.',
    eras: {
      '263D': 'Two coils left of eight, half its decks cut up and dropped for Scrap, and ninety-one lockers it never touched.',
    },
  },
  hearthvein: {
    id: 'hearthvein', name: 'The Hearthvein', nx: 0.32, ny: 0.27,
    tooltip: "The seam under the island where the star's heat ran out into the ground.",
    eras: {
      '263D': 'The fire on the Rise has rooted in it. Under the rift something waits that is only the shape of a hole.',
    },
  },
  sunk_marches: {
    id: 'sunk_marches', name: 'The Sunk Marches', nx: 0.93, ny: 0.36,
    tooltip: 'Sixty miles east by air. The country the sea took when the Hearthstar fell.',
    eras: {
      '263D': 'Candle Quay, at low water: the streets can be walked, and old ballast coils stand on what is now a reef.',
    },
  },
  travelers_dock: {
    id: 'travelers_dock', name: "The Travelers' Dock", nx: 0.5, ny: 0.93,
    tooltip: 'Where the skiffs tie up and the boat crews tell what they cannot prove.',
    eras: {
      tales: "Six tales, none of them in the Record. Sit, bring your own cup, and don't ask for dates.",
    },
  },
};

// ------------------------------------------------------------------------------------------
// The timeline. year is in years of the Dusk (D.), counted from the Fall; null is undated.
// ------------------------------------------------------------------------------------------
const mark = (id, year, title, text) => ({ id, year, title, text });

export const CANON_TIMELINE = [
  mark('the_fall', 0, 'The Fall', 'The Hearthstar breaks up. The Shroud forms, the seas rise over the Sunk Marches, and the Long Dusk begins.'),
  mark('lantern_compact', null, 'The Lantern Compact', 'Generations later, Hearthwrights, Tidewardens and Seedkeepers sign for one expedition and one fire, shared.'),
  mark('crossing', 187, 'The Crossing', 'Three ships and the sky-barge Provident reach the crater. Ninety-one people land.'),
  mark('day_one', 187, 'The Cradle', 'The Ember is carried whole from the Hearthwell to the north hearthstone. It takes all of them and the whole day.'),
  mark('first_night', 187, 'The First Night', 'The Tide rises. Nine dead. The fire gives one of them back.'),
  mark('first_eclipse', 187, 'The First Blood Moon', 'On the third night the Expedition sees its first Eclipse, and the first of the Crowned walk in.'),
  mark('sun_cradle', 187, 'The Sun-Cradle', "Maren Holt draws a cradle to carry fire upwards, and leaves the sheet in the Provident's hold."),
  mark('anchor_pylons', 187, 'The Anchor Pylons', 'Day 2. Nell Wick sets three posts round the Hearthwell to tie the barge to. They are never used, and the slag closes over them.'),
  mark('recall', 187, 'The Recall', 'Day 4. Nell gives the barge a second order, half as a joke: if the fire burns a whole moon in one place, come and get us.'),
  mark('sundering', 187, 'The Sundering', 'On the fifth night the Colossus breaks the hold. Maren Holt strikes the Ember into three. The Five die at the well.'),
  mark('war_of_thirds', 187, 'The War of Thirds', 'At dawn three fires burn in three seats, with all five of the dead standing in each.'),
  mark('first_citadel', 196, 'The First Citadel', 'In the 38th vigil the whole fire is kept, not struck. It stands 4 nights.'),
  mark('marrow_citadel', 211, "The Grandmother's Citadel", "Corin Marrow's grandmother stands an eleven-night Citadel."),
  mark('assay', 224, 'The Assay', 'Jory Pask of Brazier Rise sees Ember Unity and cannot weigh it.'),
  mark('ilka_called', 239, 'A Name Called', 'The Ash Sovereign calls Ilsabet Rusk, a Keeper of the Point, by her home name.'),
  mark('ilka_leaves', 241, 'The Blue Boat', 'Ilsabet Rusk answers it. She leaves the island the same week and takes an oar on the blue boat.'),
  mark('record_recovered', 241, 'The Night Book', 'The Callow Hill night book comes up below the Greenstep, its tube still sealed.'),
  mark('last_citadel', 259, 'The Twenty-Seven Nights', 'Ninety Keepers light the fifteenth Citadel. Eleven walk off the Rise.'),
  mark('vigil_312', 262, 'The 312th Vigil', 'Frostfall. Wren Odell, sixteen, lands at the Greenstep with a crate of seedlings.'),
  mark('citadel_16', 262, 'The Sixteenth Citadel', 'Wren does not strike the fire. Boat crews and Keepers, 94 pairs of hands, carry it north. The year turns on its twentieth night.'),
  mark('night_28', 263, 'The Twenty-Eighth Night', 'The record falls. The pear flowers, the hearthstone cracks to the Hearthvein, and Rootlight comes up.'),
  mark('mooring', 263, "The Provident's Mooring", 'Day 29. The sky-barge comes down through an ash squall and is tied over the Hearthwell. The first Cinder-Spires rise that night.'),
  mark('chorus', 263, 'The Chorus', "Night 30. The Sovereign's night, and it does not come. The eighty-six do."),
  mark('three_lamps', 263, 'Three Lamps', 'Night 32. Three captains argue for two days. Then three Hearth Lamps are lit in one breath, one on each old seat.'),
  mark('graft_cut', 263, 'The Graft', 'Day 33. A living piece of the fire is cut, root and stone and all, and bound. It takes in six days.'),
  mark('sunk_marches', 263, 'The Sunk Marches', 'Night 39. Four ballast coils come off a reef under a red moon. The cutting is off its slag for a day and a night, and lives.'),
  mark('climb', 263, 'The Climb', 'Night 44. The barge goes up with the cutting and eight people aboard.'),
  mark('hollow_star', 263, 'The Hollow Star', 'Night 45. At the Hearthvein Rift the Ash Sovereign asks to be finished.'),
  mark('cutting_lit', 263, 'The Cutting Is Lit', 'Night 48. The unburnt band comes over and catches. Corin Marrow dies, at eighty.'),
  mark('blue_sky', 263, 'Blue Sky', 'Dawn 49. The first blue sky in 263 years opens over the island.'),
  mark('thaw', 263, 'The Thaw', 'A cutting is seated at each of the three old seats, and the first Thaw Vigil is kept.'),
];

// ------------------------------------------------------------------------------------------
// Lookups. Unknown ids answer empty or null, never a prototype member.
// ------------------------------------------------------------------------------------------
const own = (table, id) => (Object.hasOwn(table, id) ? table[id] : null);

export function getDialogue(missionId, triggerId) {
  const comms = own(MISSION_SCRIPTS, missionId)?.commsByTrigger;
  return (comms && own(comms, triggerId)) || [];
}

export function getRecord(recordId) {
  return own(SALVAGE_RECORDS, recordId);
}

export function listRecordsForMission(missionId) {
  return Object.values(SALVAGE_RECORDS).filter((r) => r.unlockMissionId === missionId);
}
