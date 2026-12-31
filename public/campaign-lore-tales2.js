// What is said in the fifth and sixth Travelers' Tales, and their pages of the Journal.
// Handed the helpers of campaign-lore.js, which imports this file, so it imports nothing back.

/** say(speaker, tone, text, beat): one line. */
export const tales2Scripts = say => ({
  t05_barge_ghost: {
    id: 't05_barge_ghost',
    title: 'The Captain Who Never Landed',
    subtitle: "A Travelers' Tale of the Provident's deck",
    era: 'tales',
    act: 'tales',
    region: 'travelers_dock',
    canonSource: 'lore/canon.md',
    summary: 'A cargo nobody ordered, belts that run under two moons, and a captain who never quite touches the ground.',
    recordUnlocked: null,
    briefing: [
      say('traveler', 'easy', 'The boat crews swear the Provident has a captain. Born on the high rail. Never once on the ground.', 'campfire'),
      say('boatman', 'wary', 'Its own log says nobody has been aboard for seventy-five years.', 'campfire'),
      say('traveler', 'sly', 'Logs. A captain who never signs for anything. Sit down.', 'campfire'),
      say('kestrel', 'brisk', 'Three drops coming. The belts will carry them off. Get on before they do.', 'arrival'),
      say('kestrel', 'airy', 'On a bad night you will see my lamp. Stand under it and look up.', 'sky'),
      say('cinder', 'cheerful', 'Who ordered all this?', 'campfire'),
      say('traveler', 'easy', 'Nobody. That is the tale.', 'campfire'),
    ],
    commsByTrigger: {
      start: [
        say('kestrel', 'brisk', 'Deck crew! I call the drops and you catch them. I do not come down.'),
        say('bramble', 'patient', 'The floor is moving.'),
        say('kestrel', 'airy', 'That is a belt. Walk with it or lose your boots.'),
      ],
      crate_down: [
        say('kestrel', 'brisk', 'Drop! On the belt, and it is leaving. After it!'),
      ],
      crate_open: [
        say('cinder', 'cheerful', 'Got one. Scrap, rivets, one left boot.'),
        say('kestrel', 'airy', 'Do not complain to me. I did not pack it.'),
      ],
      phase_1: [
        say('kestrel', 'brisk', 'Now the big one. Nobody ordered it. It goes to the fire, by the belt.'),
        say('traveler', 'sly', 'And up come two moons, because a crate alone is not a story.'),
      ],
      belt_ride: [
        say('kestrel', 'airy', 'Belt has it. Hands off and let it run.'),
        say('bramble', 'patient', 'The first thing tonight that works without me.'),
      ],
      lamp_seen: [
        say('kestrel', 'brisk', 'Lamp is lit. Somebody get under it and look up.'),
      ],
      captain_drops: [
        say('traveler', 'sly', 'Down a harpoon line, no rope on. Three rivets in a neat row.'),
        say('cinder', 'hot', 'Thank you!'),
        say('traveler', 'easy', 'Gone before you finish the word. Always.'),
      ],
      captain_again: [
        say('kestrel', 'airy', 'You looked up. Most never do.'),
      ],
      lamp_missed: [
        say('traveler', 'easy', 'Lamp went out. Eyes on your boots, the lot of you.'),
      ],
      phase_2: [
        say('traveler', 'easy', 'No. Wait. I have it wrong. It was not cargo at all. It was tea.'),
        say('cinder', 'cheerful', 'We carried a kettle through all that?'),
        say('kestrel', 'brisk', 'Nobody disturbs the tea. Not a claw on the boards.'),
      ],
      phase_3: [
        say('bramble', 'grim', 'Something heavy on the deck. Two somethings.'),
        say('kestrel', 'brisk', 'Boarders, under both moons. I want them off my ship.'),
      ],
      first_blood: [
        say('kestrel', 'airy', 'One down. Kick it over the side.'),
      ],
      hero_down: [
        say('bramble', 'grim', 'One down on the boards. Do not let the belt take them.'),
      ],
      ember_low: [
        say('kestrel', 'brisk', 'The fire is guttering. Everybody back to it, belt or no belt.'),
      ],
      boss_arrival: [
        say('traveler', 'sly', 'As big as two boats. Each. I counted them twice to be sure of two.'),
        say('cinder', 'hot', 'Small for Tyrants. Big for guests.'),
      ],
      secondary_done: [
        say('kestrel', 'airy', 'Three times you found my lamp. I may learn your names.'),
      ],
      victory: [
        say('cinder', 'cheerful', 'Deck is clear. Kettle is whole.'),
        say('kestrel', 'airy', 'Good crew. Do not look for me.'),
      ],
      defeat: [
        say('traveler', 'sly', 'And the crate went over the side. Some boats have it floating still.'),
        say('kestrel', 'brisk', 'Again. I will drop another.'),
      ],
    },
    debriefing: [
      say('traveler', 'easy', 'So that is the captain. Never once on the ground.'),
      say('boatman', 'wary', 'You said white hair. Which boat says white hair?'),
      say('traveler', 'sly', 'One with a woman on it who takes her tea at night and will not be asked.'),
    ],
  },

  t06_drowned_bell: {
    id: 't06_drowned_bell',
    title: 'The Bell Beneath the Quay',
    subtitle: "A Travelers' Tale of the Sunk Marches",
    era: 'tales',
    act: 'tales',
    region: 'travelers_dock',
    canonSource: 'lore/canon.md',
    summary: 'A bell under the water, two who keep it, a King Tide, and something iron that wades in under the arches.',
    recordUnlocked: null,
    briefing: [
      say('traveler', 'easy', 'There is a bell under Candle Quay. It rings at low water with nobody near it.', 'campfire'),
      say('loom', 'slow', 'I kept a lock on the Sound. Now I keep a gate shut down here. The sea leans on it.', 'arrival'),
      say('vesper', 'soft', 'I came from the seed-vaults to see what would grow in the dark. Something did.', 'arrival'),
      say('loom', 'steady', 'Ring it before it goes quiet. When it is quiet, one of us is asleep.', 'arrival'),
      say('vesper', 'curious', 'If you cannot wake us, do not stay to find out what comes.', 'arrival'),
      say('boatman', 'wary', 'If it stops, you row. That is what I was told.', 'campfire'),
    ],
    commsByTrigger: {
      start: [
        say('loom', 'slow', 'Low water. Ring it once, so I know you can.'),
        say('boatman', 'wary', 'And put a Lamp up. It is dark enough down here already.'),
      ],
      bell_quiet: [
        say('vesper', 'soft', 'It is going quiet. Somebody is nodding. Ring it, please.'),
      ],
      bell_rung: [
        say('loom', 'steady', 'Awake. I was not sleeping. I was resting the gate.'),
      ],
      phase_1: [
        say('loom', 'steady', 'King Tide. Hold my gate on the viaduct. I cannot hold it and the rope.'),
        say('vesper', 'curious', 'The flats are under. Walk the high stones when you can.'),
      ],
      phase_2: [
        say('traveler', 'sly', 'Did I say one bell? Two keepers. Of course there are two bells.'),
        say('loom', 'slow', 'There was one a moment ago.'),
        say('traveler', 'easy', 'Now there are two, and both want ringing.'),
      ],
      phase_3: [
        say('traveler', 'easy', 'One bell. I was right the first time. Here comes the good part.'),
        say('boatman', 'wary', 'The water is standing up. That is not the tide.'),
      ],
      first_blood: [
        say('vesper', 'soft', 'That one will feed something. Leave it where it fell.'),
      ],
      hero_down: [
        say('loom', 'steady', 'One in the water. Haul them out before the next wave.'),
      ],
      ember_low: [
        say('vesper', 'curious', 'The fire is very small. Come back to it now.'),
      ],
      boss_arrival: [
        say('loom', 'slow', 'Iron, coming in under the arches. It will pass for a lock gate until it moves.'),
        say('boatman', 'plain', 'It moved.'),
      ],
      secondary_done: [
        say('loom', 'steady', 'Not once did I nod off. You rang like a ferryman.'),
      ],
      victory: [
        say('vesper', 'soft', 'The water is going back. The bell is still ringing.'),
        say('loom', 'slow', 'Good. I will keep the gate. You go home.'),
      ],
      defeat: [
        say('traveler', 'sly', 'And the bell stopped. So you row, and you do not look over the side.'),
        say('loom', 'slow', 'Wake me and we will try it again.'),
      ],
    },
    debriefing: [
      say('traveler', 'easy', 'They are down there yet, the crews say, taking it in turns.'),
      say('boatman', 'wary', 'Did anyone go and look?'),
      say('traveler', 'sly', 'It rang once. Nobody went down. Would you?'),
    ],
  },
});

export const TALES2_JOURNAL = {
  t05_barge_ghost: {
    id: 'journal_t05',
    missionId: 't05_barge_ghost',
    title: 'Somebody on the High Rail',
    teller: 'The Oar-Hand, who has it from every boat and no two the same',
    setting: 'A night with no wind, lying on the deck boards, looking up.',
    paragraphs: [
      'The Provident has a captain, the crews say. The name is Kestrel, born on the high rail and never once on the ground.',
      'Kestrel calls the drops. On bad nights the captain comes down a harpoon line without a rope on, puts three rivets in a neat row in whatever is chasing you, and goes back up before you can say thank you.',
      'If you look up at the right moment you can see a lamp.',
      "The barge's own log has had nobody aboard for seventy-five years. Tell a boat hand that and you will be asked who is calling the drops, then.",
      'Since Night 48 the captain in the story has white hair on some boats, and takes tea.',
    ],
    caveat: 'Sworn to by nobody. The log is the log, and nobody on it answers to Kestrel.',
  },
  t06_drowned_bell: {
    id: 'journal_t06',
    missionId: 't06_drowned_bell',
    title: 'Who Keeps the Bell',
    teller: 'A boat crew passing Candle Quay, one oar talking at a time',
    setting: 'Lying off the drowned town at dusk, listening.',
    paragraphs: [
      'There is a bell under Candle Quay that rings at low water with nobody near it. Two people keep it, the crews say.',
      'Loom was a lock-keeper on the Sound, and is still holding a gate shut down there with the sea leaning on it.',
      'Vesper came from the seed-vaults to see what would grow in the dark, and something did.',
      'If the bell stops, one of them has fallen asleep, and you should row.',
      'Maren Holt says there was a bell, and that it was for the ferry. It did ring on Day 39. Nobody went down to look.',
    ],
    caveat: 'A rowing tale. There was a bell, for the ferry. The rest is the rowers.',
  },
};
