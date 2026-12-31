// What is said in Act VI, 263 D. (c17 to c20), and Salvage Records 17 to 22. From lore/chapters/17 to 20 and lore/record/17 to 22.
// Handed the helpers of campaign-lore.js, which imports this file, so it imports nothing back.
// A trigger ending in _alloy, _seawall, _graft or _none is one of a set: the pack says the one that fits the player's
// answer to the three captains. All four are true of the same day. None of them is told they were wrong.

/** say(speaker, tone, text, beat): one line. */
export const act6Scripts = say => ({
  c17_sunk_marches: {
    id: 'c17_sunk_marches',
    title: 'The Sunk Marches',
    subtitle: 'Day 39 and Night 39',
    era: '263D',
    act: 'VI',
    region: 'sunk_marches',
    canonSource: 'lore/chapters/17-the-sunk-marches.md',
    summary: 'Sixty miles east by air, with a fire the size of a pear in a basket. There are four ballast coils on a reef, and the tide has turned.',
    recordUnlocked: 'rec_17_fourth_call',
    briefing: [
      say('narrator', 'measured', 'The last time anybody took a piece of the fire to sea, it went out before the boat was out of sight. This one has been gone three hours.', 'the crossing'),
      say('joss', 'wary', 'How is it?', 'the crossing'),
      say('wren', 'frank', "I don't know. I'm not looking.", 'the crossing'),
      say('cog', 'quick', "It's FINE. It's got a better boat than you had.", 'the crossing'),
      say('dart', 'wry', "There's a steeple. We came over it in the ships, and it took the bottom out of a tender. Left again, love, and mind the tram.", 'arrival'),
      say('cog', 'sharp', "Two coils carry us along. Six would take us up. There's a barge-yard out past the last houses, and I only want four.", 'orders'),
      say('forge', 'slow', "You ought to go and help. I'll be along. I'm slow.", 'home'),
    ],
    commsByTrigger: {
      start: [
        say('narrator', 'measured', 'The water goes out of Candle Quay like people leaving a hall, not hurrying, by all the doors at once.'),
        say('provident', 'flat', 'Yard. I know. This yard.'),
        say('cog', 'quick', 'Were you made here?'),
        say('provident', 'patient', 'Before.'),
      ],
      house: [
        say('forge', 'slow', "I made that hinge. I'd have been fifteen. It's a terrible hinge. Look at it, it's on upside down."),
        say('wren', 'curious', 'Is that why it was called Candle Quay? The saucer?'),
        say('forge', 'dry', "You'd put a candle in your top window. Then the ferry knew there was somebody in, and he had to come."),
        say('forge', 'slow', 'Every night there would be one or two fewer. We were the last but three.'),
      ],
      side_alloy: [
        say('wren', 'curious', "Cael wants it in metal. You were on nobody's side, she says. That's why they trusted you."),
        say('forge', 'dry', "I'm a smith. I like her brass. But I'd have put it in the sky, where the damned ferry could see it. I was shy."),
      ],
      side_seawall: [
        say('wren', 'curious', 'Corin would wall it and light it. Did you have a wall here?'),
        say('forge', 'dry', "A good one. We had twelve more years out of it. I'd not sneer at twelve years. Somebody grew up in them."),
      ],
      side_graft: [
        say('wren', 'curious', "It's got a leaf on. Lir says to leave it alone and it'll take."),
        say('forge', 'dry', 'Then leave it alone. She has the right of it. I never made a hinge any better by lying there looking at it.'),
      ],
      side_none: [
        say('wren', 'curious', "They all say you had no side. That's why they trusted you."),
        say('forge', 'dry', "I'd have put it in the sky, where the damned ferry could see it. I should have said so. I was shy."),
      ],
      phase_1: [
        say('cog', 'quick', "Shells! They've got SHELLS on! Four! I only want four! Get a hook on that!"),
        say('joss', 'wary', "Tide's on the turn. It'll have the low streets first. Quay Street, the lock, the church, then the yard. Take them in that order."),
      ],
      first_coil: [
        say('provident', 'flat', 'Three.'),
        say('joss', 'plain', "It's stopped rattling. I didn't know that was a thing it could stop."),
      ],
      bell: [
        say('wren', 'curious', "What's that?"),
        say('forge', 'slow', "That's the ferry bell. It means the tide's turned."),
        say('wren', 'frank', "Who's RINGING it?"),
        say('forge', 'dry', "I shouldn't go down and look."),
      ],
      first_blood: [
        say('joss', 'wary', "There's ash in the gutters. It's in every gutter in the world. It's getting up."),
        say('dart', 'fast', "Not many. Badly made. They've never seen a Wall in their lives. They've seen THAT, though. Keep them off the basket."),
      ],
      street_under: [
        say('joss', 'plain', "Quay Street's gone under. You can still get at what's in it. You'll be up to your chest, and you won't be quick."),
      ],
      secondary_done: [
        say('cog', 'quick', 'Four, and nobody wet above the knee. Write that down. Write down it was LOW WATER and I was right.'),
      ],
      phase_2: [
        say('dart', 'wry', "That tower's where I got the rifle. It was still turning. I only wanted the brass. I've always felt a bit bad."),
        say('dart', 'fast', "So we've brought it a lamp. Get it lit. Nothing stands up where the light goes round."),
      ],
      boss_arrival: [
        say('joss', 'wary', "There was ONE of those. It was at the Point, a week ago. There's sixty miles of sea. How do they KNOW?"),
        say('cog', 'sharp', "They've got ropes on my coil! Two of them! They're even doing it in TIME!"),
      ],
      lamp_lit: [
        say('dart', 'wry', "There. That's that put back. Nobody be clever. Keep to the light, and shoot when it's gone by."),
      ],
      ropes_off: [
        say('cog', 'quick', 'Hook\'s on! Haul! HAUL! It\'s coming!'),
      ],
      phase_3: [
        say('anvil', 'polite', 'Good evening. Is this the rope?'),
        say('cog', 'sharp', "That's the WRONG rope."),
        say('anvil', 'grave', 'I see. Then I will pull it.'),
      ],
      gutter_alloy: [
        say('cog', 'quick', "Cael's collar's gone red and it's burning whatever leans on it. I told her it wouldn't hold. Nobody tell her."),
        say('joss', 'plain', "I'm going to tell her."),
      ],
      gutter_seawall: [
        say('dart', 'fast', "A ring of works and a light in the middle. That's Marrow's whole idea, and it's holding. On a ROCK."),
        say('wren', 'frank', "He'd say it wanted another course."),
      ],
      gutter_graft: [
        say('wren', 'curious', "There's a second leaf. It wasn't there when it got dark."),
        say('forge', 'dry', 'With all this going on? Well. Some things like company.'),
      ],
      six: [
        say('provident', 'flat', 'Six.'),
        say('provident', 'patient', 'Six. Nell. I can go. Up.'),
        say('cog', 'sharp', 'Then GO up!'),
      ],
      candle: [
        say('forge', 'slow', "There. It'll be out by morning. Leave it."),
      ],
      hero_down: [
        say('wren', 'frank', "Eight breaths. It's only the sea, this time. They're getting up. It's the same tree. It's sixty miles, and it's the same TREE."),
      ],
      ember_low: [
        say('wren', 'urgent', "It's gone down to a bead! Somebody come and sit by it! I can't hold it up by myself!"),
      ],
      away: [
        say('joss', 'plain', "There's the tower, on and off. And there's a light under it. Top window, fourth from the corner."),
        say('forge', 'slow', 'Well. Somebody might want the ferry.'),
      ],
      victory: [
        say('narrator', 'measured', 'It has been gone a day and a night. At sunrise it is still the size of a pear. It has two leaves on.'),
      ],
      defeat: [
        say('joss', 'plain', "It's out. It was the size of a pear, and it's out."),
        say('cog', 'sharp', "Then we go home and we ask for another twig, and we come BACK. It's low water again tomorrow."),
      ],
    },
    debriefing: [
      say('corin', 'dry', 'Did they follow you?'),
      say('wren', 'frank', 'No. They were there. It was in the gutters. It got up for something as big as THAT.'),
      say('corin', 'tired', "I had thought of a wall round an island. I don't think I can put one round every gutter there is."),
      say('corin', 'dry', "It would have to be the sky, then. Wouldn't it? How very inconvenient."),
      say('corin', 'polite', 'And how was your town?'),
      say('forge', 'dry', 'Damp.'),
    ],
  },

  c18_unburnt_band: {
    id: 'c18_unburnt_band',
    title: 'The Unburnt Band',
    subtitle: 'Night 44',
    era: '263D',
    act: 'VI',
    region: 'provident',
    canonSource: 'lore/chapters/18-the-unburnt-band.md',
    summary: 'The barge goes up at sunset with eight living people and one small fire. Everything on the ground has a rope on it.',
    recordUnlocked: 'rec_19_sun_cradle',
    briefing: [
      say('cog', 'quick', "Eight. I can lift eight. Living, that is. I don't weigh anything, I've checked.", 'the ladder'),
      say('wren', 'frank', 'No.', 'the ladder'),
      say('corin', 'dry', "The child needs to sleep. Someone's got to mind the pot. I'm eighty, I hardly sleep at all, and I'm no use on a Wall.", 'the ladder'),
      say('corin', 'dry', '"Moon goes behind the ember band." I\'ve written that out a hundred times. I\'d like to see what I was talking about.', 'the ladder'),
      say('cog', 'sharp', "You'll have to leave the boots.", 'the ladder'),
      say('narrator', 'measured', 'There are belts down both sides of the deck and two cranes over it. Nobody has ever told them to stop.', 'the deck'),
    ],
    commsByTrigger: {
      start: [
        say('cog', 'quick', 'Three posts, three lines. Let go of them in any order you like, but let go of ALL of them.'),
        say('joss', 'plain', 'I said I was never going up in this thing again. I want it remembered that I said so.'),
      ],
      stores_alloy: [
        say('cog', 'quick', "Forge's chain, Cael's collar. If anything goes up there, it won't be the join."),
        say('corin', 'dry', 'She asked me to say that she told me so. I said I would. There. I have.'),
      ],
      stores_seawall: [
        say('cog', 'quick', "The hill's shut in. All the way round. Your wall's a day early."),
        say('corin', 'dry', 'I walked it this morning. It took me longer than I liked. I suppose that means it is a proper size.'),
      ],
      stores_graft: [
        say('corin', 'dry', 'Lir has given me a list. Talk to it. Don\'t poke it. Don\'t let Nell poke it.'),
        say('cog', 'sharp', "I've never POKED it. I've measured it."),
      ],
      stores_none: [
        say('corin', 'dry', "It's a very small fire for so much fuss."),
        say('cog', 'sharp', "It's forty pounds with the stone. Don't lean on that."),
      ],
      cast_off: [
        say('provident', 'flat', 'Up. Up. Up.'),
        say('cog', 'quick', "Yes, all right. Don't show off."),
      ],
      phase_1: [
        say('cog', 'sharp', "There are ropes on us! Thirty! FORTY! They're standing in a ring with their heels in!"),
        say('dart', 'wry', 'Did they not want to stay at HOME?'),
        say('cog', 'quick', "It's no good shooting THEM! There's always another! It's the ropes! Get to the rail and get them off!"),
      ],
      first_blood: [
        say('narrator', 'measured', 'The first of them comes over the rail by the port belt. Orrin Brask meets it.'),
      ],
      crate_over: [
        say('cog', 'quick', "That's a crate of good Scrap you've just given to the sea. We ARE going up, though. I felt that."),
      ],
      coil_over: [
        say('cog', 'sharp', "That was a COIL! It was keeping the basket warm! Oh, we're going up. Of COURSE we're going up."),
      ],
      shroud: [
        say('wren', 'curious', "What's that? It's as big as a door."),
        say('corin', 'dry', 'That is the Shroud.'),
      ],
      it_lights: [
        say('narrator', 'measured', 'A corner of it touches the fire. It burns amber, and then it burns blue. It does not fall any more. It goes up.'),
        say('wren', 'curious', 'It lights.'),
        say('corin', 'tired', 'So it does.'),
      ],
      sinking: [
        say('joss', 'wary', "We're going DOWN. There's grey on both rails. Get those lines off!"),
      ],
      phase_2: [
        say('joss', 'plain', "Don't pull. What are you pulling for? There's forty of them and they're standing on the ground."),
        say('joss', 'plain', "He's heavier than you and he's got your line. So you pay out. You make him fast to something you don't mind losing."),
        say('narrator', 'measured', 'They all look round for something they do not mind losing. A crane swings over, and puts down a crate.'),
        say('cog', 'quick', 'Oh, you BEAUTY.'),
      ],
      boss_arrival: [
        say('anvil', 'grave', 'They are coming up their own lines, hand over hand. I will lean on this one while you tie it.'),
      ],
      drops: [
        say('cog', 'quick', "Provident. You're behind with your drops."),
        say('provident', 'flat', 'Drops. Today. Nought. You said. Day off.'),
        say('cog', 'quick', "I did. It's over. Straight DOWN."),
        say('provident', 'patient', 'Drops. Nine. All. Opened.'),
      ],
      phase_3: [
        say('narrator', 'measured', 'They have come out of the top. The cloud is underneath, out to the edge of the world, white, like new snow.'),
        say('corin', 'dry', "There. I thought it would look angrier. It's only banked. That's how you'd leave it if you meant to come down in the morning."),
      ],
      rail: [
        say('wren', 'curious', 'When does it get here?'),
        say('cog', 'quick', "The forty-eighth. A little before dawn. I'd want an hour with nobody bothering me. I'd give ANYTHING for one hour."),
        say('corin', 'dry', 'What does that do? That lever, on the crate?'),
        say('cog', 'quick', "That's the brake. You pull it when you can see the ground. Why?"),
        say('corin', 'polite', 'I like to know how things work.'),
      ],
      below_alloy: [
        say('wren', 'curious', "There's a red light by the gate. That's Dessa's furnace. She's still casting."),
        say('corin', 'dry', "She'll be at it until morning. I used to think that was temper. I believe it's how she worries."),
      ],
      below_seawall: [
        say('wren', 'curious', 'You can see your wall. It goes all the way round.'),
        say('corin', 'dry', 'So it does. Isn\'t it small? I had thought of it as rather large. It\'s keeping them in, though. All of them.'),
      ],
      below_graft: [
        say('wren', 'curious', "You can see the tree. It's got its lamps on."),
        say('corin', 'dry', 'Lir says that it leans this way when the barge goes over. I told her it was the wind. There wasn\'t any wind.'),
      ],
      thats_us: [
        say('wren', 'frank', "That's us."),
        say('corin', 'dry', 'Good gracious. So it is. We HAVE made a lot of fuss.'),
      ],
      secondary_done: [
        say('cog', 'quick', "All four coils still aboard. I counted them twice. I'm not crying, it's the WIND."),
      ],
      hero_down: [
        say('corin', 'dry', "Somebody's gone over the rail. They'll be on the hill in eight breaths, and back in eight more. I do envy them the stairs."),
      ],
      ember_low: [
        say('corin', 'urgent', 'Come here, if you would. It has gone rather small, and I have run out of blanket.'),
      ],
      patch_comes: [
        say('patch', 'quiet', "It was the quickest way to come. I'm sorry. The crack's opened. It's a stair, and it's all glass."),
        say('patch', 'exact', "There's something down there. It isn't coming up. It's only got one voice now, and it's only saying one thing."),
        say('patch', 'quiet', 'Does anybody here know someone called Ilka?'),
      ],
      victory: [
        say('provident', 'patient', 'Highest. Ever been. Is that. All right.'),
        say('cog', 'quiet', "Yes. That's all right."),
      ],
      defeat: [
        say('cog', 'sharp', "They've had us down. Right down. Where's my slate? No. Don't help. We go again."),
        say('corin', 'dry', 'I shall want my boots back after all.'),
      ],
    },
    debriefing: [
      say('narrator', 'measured', "The boat's crew look at each other and shake their heads. Joss Pellow has gone very still."),
      say('joss', 'plain', "I've rowed off that shore with her for twenty-one years. The blue boat, and ours, lying to, side by side."),
      say('joss', 'plain', 'You get talking, of a night. She said, if anyone should ever ask for me by it, Joss, say that you don\'t know.'),
      say('corin', 'polite', 'Then I expect that you had better go on not knowing, and somebody else had better go down and tell her.'),
    ],
  },

  c19_ilkas_voice: {
    id: 'c19_ilkas_voice',
    title: "Ilka's Voice",
    subtitle: 'Day 45 and Night 45',
    era: '263D',
    act: 'VI',
    region: 'hearthvein',
    canonSource: 'lore/chapters/19-ilkas-voice.md',
    summary: 'The crack in the hearthstone is a stair. At the bottom something is standing with its back to the door, saying one name.',
    recordUnlocked: 'rec_20_deckhands_letter',
    briefing: [
      say('dart', 'wry', 'Joss told.', 'the skiff'),
      say('ilka', 'private', "I did tell him to say that he didn't know. What's it sound like?", 'the skiff'),
      say('dart', 'quiet', 'It sounds like somebody young.', 'the skiff'),
      say('ilka', 'level', 'It would.', 'the skiff'),
      say('narrator', 'measured', 'She gets up. She has stood off this island for twenty-one years, and nobody has ever got a reason out of her. She takes the horn off its peg.', 'the skiff'),
      say('bess', 'loud', "I've got the lamp and I'm going FIRST. Mind your heads. It's all roots.", 'the stair'),
    ],
    commsByTrigger: {
      start: [
        say('narrator', 'measured', 'It is black glass, in long folds, as if it had been poured and somebody had said stop. Their boots make it ring.'),
        say('bess', 'loud', "The roots have got LIGHTS in! Go and put a hand to them! They come up for you!"),
      ],
      glass_alloy: [
        say('dessa', 'practical', "There's enough amber in these walls to cast a ship. I'm only saying."),
        say('bess', 'kind', "Say it when we're back up, love."),
      ],
      glass_seawall: [
        say('tamsin', 'fair', 'Marrow sent a note down. A lamp every ten paces, he says, and leave them lit behind us.'),
        say('dessa', 'practical', "Then do it. He's a misery, but I've never yet tripped over anything he'd put a lamp on."),
      ],
      glass_graft: [
        say('wren', 'curious', "That's all off MY TWIG?"),
        say('tamsin', 'fair', 'You did say you wanted it to take.'),
      ],
      glass_none: [
        say('dessa', 'practical', "It's as warm as a kitchen down here. I don't care for it."),
        say('bess', 'kind', 'I do.'),
      ],
      phase_1: [
        say('anvil', 'grave', 'There is a place ahead where the roots have not got to. It is cold. Someone is standing in it.'),
      ],
      first_blood: [
        say('dart', 'fast', "Bits of ash in the folds. They're not guarding anything. I think they've just come to listen."),
      ],
      ilka: [
        say('sovereign', 'gentle', 'Ilka.'),
        say('bess', 'quiet', "That's YOU."),
        say('ilka', 'private', 'That was me. I was twenty-two. You called me by my name, and I ran away and hid behind a Wall.'),
        say('sovereign', 'gentle', "They've gone. All the rest of them. They heard a horn. I let them. I've only got you."),
      ],
      phase_2: [
        say('sovereign', 'gentle', "I came to fetch it home. That's all I am. And it's got a home. It's all along the ceiling."),
        say('sovereign', 'gentle', "I haven't got anything to look for. And I can't stop looking. I don't know how you stop."),
        say('sovereign', 'gentle', 'Please.'),
        say('ilka', 'level', 'No, Venn. Put it down. That only knocks it down. It gets up again the next time, and it\'s still looking.'),
        say('ilka', 'level', "It's here. You don't have to do anything. You just come and stand in it."),
      ],
      struck: [
        say('ilka', 'urgent', "DON'T! It isn't doing anything! It's only standing there!"),
      ],
      struck_again: [
        say('sovereign', 'gentle', "I don't mind. It's what you do."),
        say('ilka', 'private', 'Guns down. All of you. Please.'),
      ],
      halfway: [
        say('sovereign', 'gentle', 'Will it hurt?'),
        say('ilka', 'level', "I don't know. Mind the step."),
      ],
      into_the_light: [
        say('sovereign', 'gentle', "Oh. You can have this back. I shan't want it."),
        say('narrator', 'measured', 'Then there is nobody there.'),
        say('ilka', 'quiet', 'Well.'),
        say('narrator', 'measured', "It has come out clear. It is twenty-one years older than it was, and there's a bit of the Sound in it."),
      ],
      after_alloy: [
        say('dessa', 'quiet', "I brought a rivet gun. I carried it all the way down here. I've never felt such a fool."),
        say('tamsin', 'fair', "You'll want it in a minute. Look up."),
      ],
      after_seawall: [
        say('tamsin', 'fair', 'Wall it and light it. He never did say who the light was for.'),
        say('dessa', 'quiet', "I shan't tell him. He'd be unbearable. All right, I'll tell him. Look up."),
      ],
      after_graft: [
        say('tamsin', 'fair', 'You plant it, and you wait, my mother said. I never thought to ask what else was waiting.'),
        say('dessa', 'quiet', "Lir. Look up."),
      ],
      boss_arrival: [
        say('anvil', 'grave', 'It has left something.'),
        say('tamsin', 'grave', "I think that's just the wanting. It's what was round the hole. There isn't anybody IN it."),
        say('dart', 'fast', 'Down!'),
      ],
      ring_mends: [
        say('dart', 'fast', 'I put everything I had through that ring. It broke, and it came together before the bits had dropped!'),
      ],
      phase_3: [
        say('bess', 'loud', "It's HUMMING! It's in the glass! It's joining in! Do you hear? It's got a NOTE!"),
        say('wren', 'urgent', "Level! It's got to be all three of you! It's got to be all the SAME!"),
        say('bess', 'loud', "One each! One to a ring! I'll have the big one!"),
        say('tamsin', 'fair', "You'll be LOUD."),
        say('bess', 'quiet', "I'll be as quiet as a mouse."),
      ],
      not_level: [
        say('bess', 'loud', "It's no good with two! There's a hole in it! Somebody get back on that horn!"),
      ],
      ring_breaks: [
        say('narrator', 'measured', "It gives a tick, like a cup when you pour in hot water. It tries to come together, and the note is in the way."),
      ],
      last_ring: [
        say('wren', 'quiet', "That's all of them. There's nothing round it. It's no bigger than a hoop."),
        say('dart', 'quiet', "I'll shut it."),
      ],
      hero_down: [
        say('dart', 'wry', "Eight breaths, and then down all those stairs again. I'd like it noted that I hate the stairs."),
      ],
      ember_low: [
        say('corin', 'urgent', "It has gone long and thin up here. I've got both arms round it. Do hurry, if you can."),
      ],
      secondary_done: [
        say('ilka', 'quiet', 'Nobody laid a hand on it. In the end. I would like that put down.'),
      ],
      goodnight: [
        say('narrator', 'measured', "It is a very small noise. It is only a door shutting, a long way off, in a house where somebody has been meaning to do it for years."),
        say('ilka', 'quiet', "I'd like to go up now. I want to say goodnight to somebody."),
        say('joss', 'plain', "Two short and one long. That's the blue boat. That's HER. That's how we say good night."),
        say('joss', 'plain', "I've been saying it to her for twenty-one years. She's never once said it back."),
      ],
      victory: [
        say('corin', 'quiet', 'It only wanted somebody to say that it might. Dear me. And we would have gone on hitting it for ever.'),
      ],
      defeat: [
        say('tamsin', 'grave', "Up the stairs. Leave the lamps. It'll keep. It has kept for two hundred years."),
        say('ilka', 'level', "I'm going back down. I've done the other thing."),
      ],
    },
    debriefing: [
      say('corin', 'dry', "So there's nobody out there now. There's no one in charge of any of it."),
      say('wren', 'frank', 'No.'),
      say('corin', 'dry', 'And will they still get up?'),
      say('wren', 'frank', "I think so. I think it's just what they do."),
      say('corin', 'dry', "Habit. Yes. I've known people like that."),
    ],
  },

  c20_first_thaw: {
    id: 'c20_first_thaw',
    title: 'First Thaw',
    subtitle: 'Night 48, and after',
    era: '263D',
    act: 'VI',
    region: 'brazier_rise',
    canonSource: 'lore/chapters/20-first-thaw.md',
    summary: 'There are two of everything tonight. There is the hill, and there is the ship two miles over it, and seven crates for eight people.',
    recordUnlocked: 'rec_22_the_roll',
    briefing: [
      say('narrator', 'measured', "There are two of everything tonight. There's the hill, and there's the ship, two miles over it, going up into the dark.", 'two fires'),
      say('wren', 'curious', "How's the hill?", 'two fires'),
      say('dart', 'wry', "Loud. Dessa's enjoying herself. How's it here?", 'two fires'),
      say('cog', 'quick', "One line. It goes from the ship to the old ring at the well. If it parts, she swings, and we're nowhere near the middle.", 'the mooring'),
      say('cog', 'quick', "And if the fire on the hill goes down, there's nothing to come home to. So it's both. It's two miles apart and it's BOTH.", 'the mooring'),
      say('corin', 'dry', 'I have made the arrangements. There is no need to go over them.', 'the crates'),
    ],
    commsByTrigger: {
      start: [
        say('narrator', 'measured', "It's the last day, if it works. If it doesn't, it's still probably the last day. Nobody says so. Somebody is hanging out washing."),
        say('tamsin', 'fair', 'Go round and look at everything while there is light. It is what I always do.'),
      ],
      board: [
        say('wren', 'frank', 'The Citadel Roll. "312th vigil. Nights stood." I left it blank. That\'s how it\'s done.'),
      ],
      pear: [
        say('patch', 'quiet', 'I asked it again this morning if it chose. It has put out a new leaf. I am not counting that as an answer.'),
      ],
      line: [
        say('joss', 'plain', "Those are lovely knots. The old gentleman did them himself. I'd be proud of them."),
        say('joss', 'wary', 'He did the crates as well. He asked if he might. I keep thinking there was something I meant to tell him.'),
      ],
      ready_alloy: [
        say('dessa', 'practical', "The Walls are hot, the brass is hung and there's nothing left to hit. I don't like it."),
        say('corin', 'polite', "You've done it beautifully, Dessa."),
        say('dessa', 'loud', "Don't you be NICE to me."),
      ],
      ready_seawall: [
        say('dessa', 'practical', "Your wall's straight. I put a line on it when you weren't looking. It's straight all the way ROUND."),
        say('corin', 'polite', 'Is it? How kind. I had been afraid to look.'),
      ],
      ready_graft: [
        say('tamsin', 'fair', "There are roots in the Walls this morning. I didn't ask it to do that."),
        say('corin', 'polite', "No. It never has waited to be asked. I think that's what I like about it."),
      ],
      ready_none: [
        say('tamsin', 'fair', "It'll be cold up there. Have you a scarf?"),
        say('corin', 'polite', 'I have a blanket, and a chair with a back to it, and a biscuit. I am very well found.'),
      ],
      phase_1: [
        say('dart', 'fast', "Nobody's in charge of them now. They've all just turned up."),
        say('cog', 'quick', 'The hill and the well! Pick one! Then go and look at the other one!'),
      ],
      first_blood: [
        say('dessa', 'loud', "THAT'S it! Come on! There's a whole hill of us!"),
      ],
      up: [
        say('provident', 'patient', "Up. Nell. I can't. Up."),
        say('cog', 'sharp', "There's two HUNDRED ropes on us! It's a quarter of a mile! It's NOTHING! I want an HOUR!"),
        say('corin', 'dry', 'Yes. I thought it might come to that.'),
      ],
      hold_alloy: [
        say('dessa', 'loud', "Look at that! They can't get a hand on it! It's burning them! That's ninety people's kettles, that Wall!"),
      ],
      hold_seawall: [
        say('dessa', 'loud', "Marrow's wall's holding! Somebody go up and TELL him! Tell him I said it was a good wall!"),
      ],
      hold_graft: [
        say('patch', 'quiet', "The Walls are closing up by themselves. I have stopped carrying bandages. There's bark on this one."),
      ],
      phase_2: [
        say('corin', 'polite', 'I wonder if the rest of you would mind going home.'),
        say('narrator', 'measured', 'Joss Pellow goes first, to show the boys how. He opens his mouth, and puts his cap back on again.'),
      ],
      seven: [
        say('wren', 'frank', "There's one crate left, with my name on a card. That's seven. There are eight of us."),
        say('wren', 'urgent', 'No.'),
        say('corin', 'polite', "If there's only one Keeper at a fire, everything stops. So they must all step back, down there. And so must you."),
        say('wren', 'urgent', "You can do it and then get in a crate. It's nine breaths. She SAID."),
        say('corin', 'quiet', "It's nine for you."),
        say('corin', 'quiet', "I greased the brake, so you wouldn't have any excuse."),
      ],
      secondary_done: [
        say('joss', 'plain', 'Annet, the Sorleys, Tarrant, Jory, me. And hers. Seven down, and all of them walked away. They were very good knots.'),
      ],
      boss_arrival: [
        say('tamsin', 'grave', 'It is all coming up the hill. Everything there is. It has never been so many.'),
      ],
      crew: [
        say('cog', 'quiet', "Provident. It's Nell. This is Marrow, C. He's got the ship. You do what he says."),
        say('provident', 'patient', 'Marrow. C. Crew.'),
        say('cog', 'quiet', 'You did it right. All that time. I should have said. You can stop now, if you want.'),
        say('provident', 'flat', 'Is there. A new order.'),
        say('cog', 'quiet', 'No. You do as you like.'),
      ],
      count_them: [
        say('corin', 'polite', "You'd better go. You've got work in the morning."),
        say('wren', 'quiet', "What do I DO? Down there. While you're..."),
        say('corin', 'polite', "Oh. Count them, would you? They'll be keeping still for once. I've always wondered."),
      ],
      phase_3: [
        say('dessa', 'loud', 'OFF THE STONE!'),
      ],
      hands_off: [
        say('dessa', 'urgent', 'Leave it! I know! I KNOW it is! Take your hands off it and get BACK!'),
      ],
      stopped: [
        say('narrator', 'quiet', 'She thinks that she has gone deaf.'),
        say('narrator', 'quiet', "It'll stay stopped until he lets go. She can't do anything for him but the one thing."),
      ],
      count_1: [
        say('wren', 'quiet', 'One hundred and twelve. One hundred and thirteen.'),
      ],
      count_2: [
        say('narrator', 'quiet', "They haven't got faces. But they've each got a way of standing."),
      ],
      count_3: [
        say('wren', 'quiet', 'One thousand, three hundred and sixty.'),
      ],
      count_4: [
        say('narrator', 'quiet', "One of the Five is running at the south gate, both feet off the ground. Wren does up the top button of her coat."),
        say('wren', 'quiet', 'One thousand, nine hundred and four.'),
      ],
      count_5: [
        say('dessa', 'quiet', "Don't touch it. Nobody touch it. He said an hour."),
        say('wren', 'quiet', "Two thousand, two hundred and six. That's how many there are."),
      ],
      lets_go: [
        say('narrator', 'quiet', 'They all feel it. It is like a step that is not there.'),
        say('narrator', 'quiet', "There is a spark, up there. It's so small that you'd think you had made it up. It gets a bit bigger."),
      ],
      blue: [
        say('bess', 'quiet', "Oh. It's blue."),
        say('wren', 'quiet', 'Six. Seven. Eight.'),
        say('narrator', 'quiet', "It's eight for any of the Five. It always has been. All five of them are here."),
        say('wren', 'quiet', 'Nine.'),
        say('wren', 'quiet', 'Ten.'),
        say('narrator', 'quiet', "Tamsin Lir comes and puts her coat round her. She doesn't say anything."),
        say('cog', 'quiet', 'Ninety-three.'),
      ],
      three_things: [
        say('narrator', 'quiet', 'At dawn the next day the fire holds out three things, as it does every morning.'),
        say('narrator', 'quiet', 'A rifle bolt. A surgeon\'s needle. A tin cup, with a black ring inside it that will not come out.'),
      ],
      cup: [
        say('dessa', 'quiet', "He'd want it used. He'd be MORTIFIED."),
        say('narrator', 'quiet', 'So Wren makes tea. It goes round all ninety-three of them, a mouthful each, and it is horrible.'),
      ],
      spark: [
        say('narrator', 'measured', 'The new Spark comes in the Thaw. He is fifteen. At sundown the ground goes soft, and starts very quietly to stand up.'),
        say('narrator', 'measured', '"I thought it was over," says the boy.'),
        say('wren', 'fair', "It's nearly over. They don't know how to stop. We help them. Hold the lamp and count."),
        say('narrator', 'measured', '"How many ARE there?"'),
        say('wren', 'fair', "There were two thousand, two hundred and six. It's fewer now."),
      ],
      still_burning: [
        say('narrator', 'measured', 'On the board by the first hearthstone, in the sixteenth line, under "Nights stood", somebody has written: still burning.'),
      ],
      hero_down: [
        say('dart', 'wry', "Down at one end and up at the other. It's the only thing about tonight that's CONVENIENT."),
      ],
      ember_low: [
        say('dessa', 'urgent', "The hill's going! Leave the rope a minute! Everybody with a gun, up HERE!"),
      ],
      line_low: [
        say('cog', 'sharp', "The line's PARTING! The well! Somebody get to the well!"),
      ],
      victory: [
        say('narrator', 'measured', 'The chair is finished. It has a cane seat. It is by the fire if anybody wants it.'),
      ],
      defeat: [
        say('dessa', 'grim', "Not tonight, then. The band comes round again in twelve days. We've held for less."),
        say('corin', 'dry', "I'll put the kettle on."),
      ],
    },
    debriefing: [
      say('narrator', 'measured', "The Greenstep's green again. Ilka Rusk is Hearthkeeper at the Point, and reads aloud in the evenings."),
      say('narrator', 'measured', "Dessa Cael has sailed, with a cutting in a basket of ship's chain, for a boy who wanted to know if it was noisy."),
      say('provident', 'patient', 'Marrow. C. Status. Aboard. Drops today. Four. Reason for drops. I like to.'),
      say('wren', 'quiet', "I've got one page left in his book. Lir says to leave it blank. She says in case."),
    ],
  },
});

/** record(index, id, unlockMissionId, sourceFile, body) */
export const act6Records = record => ({
  rec_17_fourth_call: record(17, 'rec_17_fourth_call', 'c17_sunk_marches', 'lore/record/17-the-fourth-call.md', {
    title: 'The Fourth Call',
    archivalHeader: 'A leaf added to the horn-book of the Rise. The first three calls are printed. The fourth is written in underneath, by several people.',
    sourceDate: 'Days 32 to 43 of the sixteenth Citadel, 263 D.',
    author: 'T. Lir, with B. Varrow, M. Holt and C. Marrow',
    summary: 'What the level call is for, what it does to black glass, and four breaths on Night 42 that nobody can explain.',
    paragraphs: [
      'LEVEL. One long, neither rising nor falling. All of you, together, now. Three horns, one from each boat. Agree the note first. Keep it for things that have to be done in one breath.',
      "Used, Night 34, to clear the crew off a hot black stone. The stone split from top to bottom before anyone had touched it. It's not how loud it is. It has to be the same. B.V.",
      'The black glass under the Rise does it too. I should think that anything made out of the star has got that note in it somewhere, and doesn\'t care to be reminded. M.H.',
      'Night 42. A Breaker got over the second Wall and was going to come down on the hearthstone. I had Level blown, and I shouted, "Off the stone." Ninety people jumped backwards on the end of the note.',
      'The Breaker stopped in the air. So did everything else. The Five had stopped too. I counted four breaths. Then somebody put a hand down on the stone to get up, and it all came on again.',
      'Night 43. Tried it. Everyone at their places round the fire, perfectly in tune. Nothing stopped. Tried it louder. Nothing. Cause not known. Do not rely on it.',
      'Was anyone touching the stone? No. Was anybody at all still sitting vigil? Not on the Rise. Where was Marrow? Down at the barge, sitting up with the twig. By himself? He says he likes the quiet.',
      "In a thin upright hand: I noticed the quiet, as a matter of fact. The tea I was pouring had stopped halfway to the cup. I shouldn't trouble with the horns, Tamsin. It wasn't the horns.",
    ],
    marginNote: "He had put under that: I'd be obliged if nobody mentioned this to Wren for the present. I found this in the spring. W. Odell",
  }),

  rec_18_candle_quay: record(18, 'rec_18_candle_quay', 'c17_sunk_marches', 'lore/record/18-tides-at-candle-quay.md', {
    title: 'Tides at Candle Quay',
    archivalHeader: 'CANDLE QUAY FERRY. O. PERRIN, FERRYMAN. Low water by the church steps. Lights: how many candles in top windows, last crossing.',
    sourceDate: 'Winter of 136 D.',
    author: 'O. Perrin, with pencil notes by J. Pellow',
    summary: 'A tide table from a biscuit tin. Every twelve days the water drops, the night is warm, and nobody asks why.',
    paragraphs: [
      'Day 1. Low water, 9 steps showing. Lights, 14.',
      'Day 13. 14 steps. Lights, 13. Warm night. Stars all wrong, red, and low down. Never saw so many steps.',
      "Day 22. 8 steps. Lights, 9. The smith's girl shouted down that there was a new hinge on the shutter and I was not to look at it. Looked at it.",
      'Day 25. 13 steps. Lights, 8. Warm again. You could put your hand up and feel it. Rang the bell for low water and it sounded like a different bell.',
      'Day 37. 13 steps. Lights, 4. Warm. Paint on the masthead has blistered. Only the masthead.',
      'Day 43. 6 steps. Lights, 3. The company has written to say there is no call for a ferry. I have written to say there are three.',
      "In pencil: Twelve days between the warm nights. Something goes over, and it's heavy, and it's hot. If you wanted to put a light to it, you'd not go and look for it. You'd wait, and it'd come round to you like a tram.",
      "She said Marrow had asked her the same thing last week, and had wanted to know as well how the brakes worked on a crate. J.P.",
    ],
    marginNote: "The summer after. Stood off at dusk and counted, since there's a column for it. The tower. The smith's window, and that candle would have been out by morning. Two more, down by the lock. Lights: 4. I rang our bell. After a bit something rang back. J. Pellow",
  }),

  rec_19_sun_cradle: record(19, 'rec_19_sun_cradle', 'c18_unburnt_band', 'lore/record/19-the-sun-cradle.md', {
    title: 'The Sun-Cradle',
    archivalHeader: 'SHEET 1 OF 1. A CRADLE TO HANG A FIRE IN THE HIGH AIR. From locker 70 of the Provident.',
    sourceDate: '187 D., and Days 33 to 44 of the sixteenth Citadel, 263 D.',
    author: 'Maren Holt, master smith, twice',
    summary: 'Four faults in an old drawing, and how each of them was mended, except one.',
    paragraphs: [
      "The old ink. Purpose: to put it where everybody can see it. Faults. 1, weight. 2, wind. 3, somebody must stay with it to the end. 4, how do they get back? Can't see 4. Not building this. Put away.",
      'The new ink. Day 33. Weight: 40 lb with the stone. Fault 1 mended. It only took having the right fire.',
      "Day 34. Fault 2 mended. My collar, Cael's brass, and Lir held the lamp. Never thought I'd write that.",
      "Day 41. Sat by it by myself for a quarter of an hour, and it went down to a bead. Tried Brask. A bead. Tried all of us. You can't warm your hands on yourself. It has to be a person with a pulse. Fault 3 stands.",
      "Day 42. Fault 4. Crates. Whoever's with it lights it, and then gets in a crate, and goes. About ten paces. I make it about nine breaths. Eight up, eight crates. Fault 4 mended. I think.",
      'Day 43. Marrow read it right through, faults and all. He wanted to know if there would be somewhere to put a cup. He asked if the nine breaths were for a person of my age or a person of Wren\'s. I said, of Wren\'s.',
      "Day 44. Seat's on, with a back to it. He said not to trouble about making it wide enough for two.",
      "Did 4 again after they'd gone up. It comes out the same. It comes out if it's Wren. It didn't come to me who'd asked for the chair until I had put my tools away.",
    ],
    marginNote: 'She told me she ran out on the hill and shouted. She said it was the only time she ever hurried. They were already in the cloud. W. Odell',
  }),

  rec_20_deckhands_letter: record(20, 'rec_20_deckhands_letter', 'c19_ilkas_voice', 'lore/record/20-a-deckhands-letter.md', {
    title: "A Deckhand's Letter",
    archivalHeader: 'Written on the deck of the Provident to a sister on the Terraces. Found folded in the lid of a biscuit tin. It was not sent.',
    sourceDate: 'Night 47 of the sixteenth Citadel, 263 D.',
    author: 'Joss Pellow, boatman',
    summary: 'Three quiet days in the high air with a very generous old gentleman, and a boatman who cannot stop counting.',
    paragraphs: [
      "Dear Nan, You will not believe where I am so I shan't tell you. It is very high up. I am quite well. My ears hurt.",
      "I must tell you about the old gentleman, for you would like him. He is minding the fire so that our girl can get some rest. He sits there with his cup and his blanket, and he is never any trouble.",
      'He asked could a person of sixteen work the brake by herself with cold hands. I said she could if somebody had greased it. So he greased them. He did every one himself.',
      'He has given Jory his boots. Tarrant has his pipe. He gave our girl his own Almanac. I got his good knife. I said it was too much. He said, "Not at all, Joss, I\'m only tidying."',
      "Wick has worked it out that it's nine breaths from the basket to the crates. I walked it with Mr Marrow, as he asked me to. He stopped to look at the view. It took us twenty-six. He laughed about it.",
      "I went round just now with a lamp, the way you'd check a mooring. They're lovely knots. He has put a name on each one, so there won't be any pushing. There are seven. But there's eight of us up here.",
      "I was going to wake him and tell him, only he isn't asleep. He's sitting with his back to me and his hand on the rim. It seemed a shame to disturb him. I'll tell him in the morning.",
      'Your loving brother, Joss',
    ],
    marginNote: 'On the back, in pencil: I did tell him. He said, "Thank you, Joss, that\'s very careful of you." And then he asked if I would mind going first, to show the boys how. J.P.',
  }),

  rec_21_what_it_asked: record(21, 'rec_21_what_it_asked', 'c19_ilkas_voice', 'lore/record/21-what-it-asked.md', {
    title: 'What It Asked',
    archivalHeader: 'Two leaves added at the back of the collection called What the Sovereign Said.',
    sourceDate: 'Days 46 and 47 of the sixteenth Citadel, 263 D.',
    author: 'Ilsabet Rusk, steerswoman, once a Keeper of Breakwater Point',
    summary: 'The end of an unfinished book, by the person it was asking for.',
    paragraphs: [
      "I'm told that this book was never finished, because whoever kept it did not want to conclude anything. I'll do it. I don't mind now.",
      'Breakwater Point, 239 D. That was me. I was twenty-two. It said "Ilka".',
      'Breakwater Point, 241 D. That was me as well, and nobody wrote it down. I stood in front of it and I said, "It\'s Ilka. What do you want?" It said in my own voice, very politely, "Can you make me stop?"',
      'I said, "How?" It said, "I don\'t know. I thought you might." That is all of it. It asked me the way you\'d ask somebody the time. And I went and got on a boat.',
      'The Greenstep, 247. Somebody counting. It was counting who it had left that might answer. It stopped at one. I was the one.',
      "Tallow's question, which way it was facing. When it said my name it was facing me. It had its back to the fire. I should have thought about that more than I did.",
      'I would like it put down that I was sorry. My mother calls me Ilka. Anybody can.',
      'A note passed up and down by crate-line. "To Miss Rusk. Forgive an odd question. Did it seem to hurt? C. Marrow." "Mr Marrow. I had hold of its hand. I don\'t think so. It only looked surprised. It was warm."',
    ],
    marginNote: "We all had a bit of it. Joss had the crates, and Forge the chair, and Lir the forty-second night, and Ilka had this. He'd asked each of us, very nicely, not to trouble the others. W. Odell",
  }),

  rec_22_the_roll: record(22, 'rec_22_the_roll', 'c20_first_thaw', 'lore/record/22-the-roll.md', {
    title: 'The Roll',
    archivalHeader: 'THE CITADEL ROLL. The board by the first hearthstone at Brazier Rise, copied into the last page but one of an old Almanac.',
    sourceDate: 'Summer, 263 D.',
    author: 'W. Odell, Keeper, and various hands',
    summary: 'Sixteen Citadels, ninety-four names, and a column nobody had ruled before.',
    paragraphs: [
      "262 D., 312th vigil. Nights stood: still burning. Nobody knew what to put. Ilka said that it was bad luck to leave a gap in a log, and Dessa said write down what it's doing, then, so I did.",
      'THOSE WHO STOOD IT. Ninety-four. Home again: ninety-three.',
      'Marrow, Corin. Keeper of Breakwater Point. Eighty. Lit the sky. (He would say that was putting it a bit strongly. D.C.)',
      "THE TIDE. There's no column for this. I've ruled one. First night, 187 D.: 14, kept by N. Wick. 48th night: 2,206, kept by W. Odell. First Thaw Vigil: 1,980. Second: 1,871. Third: 1,655, kept by A. Tolley, Spark. He wants it known he did it twice.",
      "They stand very still when they come up now, some of them. You can go along the line with a lamp. I don't think they mind being counted.",
      "In chalk: 93. I know it's 93. I do it every morning. N.W. In pencil: The chair is finished. It's by the fire if anybody wants it. O. Brask. Scratched with a nail: 39. ONE PAIR BOOTS. COLLECTED. THEY FIT. S.V.",
      'A printed slip: TAG MARROW, C.: SILENT FROM DAY 27,464. STATUS: ABOARD. CREW ABOARD: 87. STANDING ORDER: NONE. DROPS TODAY: 4. REASON FOR DROPS: I LIKE TO.',
    ],
    marginNote: "I've got one page left in his book. I was going to write down what the last night was like. I find I've mostly put what he had for breakfast. Lir says to leave it blank. She says in case. W. Odell",
  }),
});
