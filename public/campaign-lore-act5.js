// What is said in Act V, 263 D. (c13 to c16), and Salvage Records 13 to 16. From lore/chapters/13 to 16 and lore/record/13 to 16.
// Handed the helpers of campaign-lore.js, which imports this file, so it imports nothing back.

/** say(speaker, tone, text, beat): one line. */
export const act5Scripts = say => ({
  c13_pear_whip: {
    id: 'c13_pear_whip',
    title: 'The Pear Whip',
    subtitle: 'Night 28',
    era: '263D',
    act: 'V',
    region: 'brazier_rise',
    canonSource: 'lore/chapters/13-the-pear-whip.md',
    summary: 'The record is twenty-seven nights, and this is the twenty-eighth. Nobody can tell the hold what comes next.',
    recordUnlocked: 'rec_13_flight_log',
    briefing: [
      say('corin', 'dry', 'Twenty-seven is as far as I can take you.', 'the board'),
      say('joss', 'wary', 'What happened on the twenty-eighth?', 'the board'),
      say('corin', 'dry', "I wouldn't know. I missed it.", 'the board'),
      say('narrator', 'measured', 'There is a line on every lamp, and two rowers on the end of every line. It was the boats that thought of it.', 'the ropes'),
      say('bess', 'loud', "They kept telling us to stand our ground. It's not our ground. Pull the lamp out of the way!", 'the ropes'),
      say('cog', 'quick', 'Ninety-four. Every dawn. That sum is not possible, and I know what happens to sums like that.', 'the count'),
    ],
    commsByTrigger: {
      start: [
        say('wren', 'frank', "What's your name? I've known you forty-three days. I've been saying the boatman."),
        say('joss', 'plain', 'Pellow. Joss Pellow. You were sick on my boots.'),
        say('cog', 'quick', 'Three lamps, three lines. Check the knots with me. Then I want the gaps shut.'),
        say('corin', 'dry', 'I have been right every night for four weeks. I should not lean on it tonight.'),
      ],
      phase_1: [
        say('dart', 'wry', 'Oh good. Company.'),
        say('tamsin', 'grave', 'South-west. South-east. And the north slope, under our feet. Lamps up.'),
      ],
      first_blood: [
        say('wren', 'frank', "I can't say how many any more. It sounds like shingle going down a beach."),
      ],
      phase_2: [
        say('corin', 'quiet', 'About now.'),
        say('wren', 'frank', 'What is?'),
      ],
      boss_arrival: [
        say('corin', 'quiet', "It was a Breaker. Quite an ordinary one. It wasn't even Crowned. People expect a Tyrant."),
        say('corin', 'quiet', 'It came up through the east side, where there was nobody left to be standing.'),
      ],
      goes_on: [
        say('narrator', 'measured', 'For as long as it takes to breathe eight times, every living person on the Rise listens to the fire.'),
        say('narrator', 'measured', 'It goes on.'),
        say('corin', 'dry', "Well. There we are. I'm no use to anyone now."),
        say('tamsin', 'fair', "Hold your lamp up. You're lighting the ground."),
      ],
      worst: [
        say('cog', 'sharp', "East Wall's gone! Second one's going! I have nothing left to put there!"),
      ],
      knee: [
        say('wren', 'frank', "There's something by me. By the stone. Something's got through."),
        say('dart', 'fast', 'Then look, idiot. I can manage a slope.'),
      ],
      phase_3: [
        say('wren', 'frank', 'Roots. Those are roots.'),
        say('patch', 'quiet', "That's not a symptom. That's the patient sitting up and asking for soup."),
        say('dart', 'fast', "They've stopped. Everything on the warm ground has stopped. Bring them onto it!"),
      ],
      wider: [
        say('cog', 'quick', 'It was forty paces. Now it is fifty. It gets wider every time they come at it.'),
      ],
      meant_to: [
        say('wren', 'frank', "I didn't mean to."),
        say('tamsin', 'quiet', 'No. Nobody could have. We all meant to.'),
        say('dessa', 'gruff', "You've broken my hearthstone, and it's grown in."),
      ],
      hero_down: [
        say('patch', 'quiet', 'One down. It used to be a short walk back. It still is. Hold the place.'),
      ],
      ember_low: [
        say('dessa', 'urgent', 'It is leaning on the fire! Get off my hearthstone, you great lump of dirt!'),
        say('corin', 'quiet', 'Not at twenty-eight. Please. Not one night over.'),
      ],
      secondary_done: [
        say('corin', 'dry', 'Three years ago, that one got to the fire. I am so glad to have been wrong about the end.'),
      ],
      count: [
        say('cog', 'quick', "Ninety-four. Twenty-eight. That's one more than twenty-seven."),
        say('cog', 'quiet', "I don't have any more to say about it. It's just one more."),
        say('bess', 'happy', 'First warm ground I ever lay on. Nobody talk to me.'),
        say('corin', 'dry', "I have no idea what happens now. I can't tell you how much I'm enjoying it."),
      ],
      horn: [
        say('ilka', 'level', "That's not a Tyrant. That's a ship."),
        say('dart', 'quiet', 'Nell?'),
        say('cog', 'quiet', "I told it. It was a joke. If it ever burns a whole month in one place, come down and get us."),
        say('cog', 'quiet', "I said it on the fourth day. Then I was busy, and then I was dead."),
        say('cog', 'quiet', "It's been counting."),
      ],
      victory: [
        say('corin', 'dry', 'Twenty-eight, then.'),
        say('wren', 'frank', 'Five white flowers, in Frostfall. They smell very slightly of rain.'),
      ],
      defeat: [
        say('corin', 'quiet', "It leaned on the fire, and the fire went out. I'm sorry. I had hoped to be out of date."),
        say('tamsin', 'grave', 'Then we find the next one. There is always a next one.'),
      ],
    },
    debriefing: [
      say('narrator', 'measured', 'The light goes out sixty paces from the stone, the colour of honey, and it lies along the ground.'),
      say('dessa', 'gruff', 'And can you lift it? A thing with roots?'),
      say('narrator', 'measured', 'Patch does not answer. Over the Slagfields the cloud is going dark in the middle, in the shape of something long.'),
    ],
  },

  c14_mooring: {
    id: 'c14_mooring',
    title: "The Provident's Mooring",
    subtitle: 'Day 29 and Night 29',
    era: '263D',
    act: 'V',
    region: 'hearthwell',
    canonSource: 'lore/chapters/14-the-providents-mooring.md',
    summary: 'The barge is coming down through an ash squall with nothing to tie to. There were three posts once. Cog set them.',
    recordUnlocked: 'rec_14_manifest',
    briefing: [
      say('cog', 'quick', "It can't land by the fire. It's the oldest rule it's got. I told it, I don't care who asks.", 'the rule'),
      say('cog', 'quick', "So it'll come down on the well, with nothing to tie to, in this.", 'the rule'),
      say('wren', 'frank', 'What does it need?', 'the posts'),
      say('cog', 'quick', 'Posts! I set three. The second day we were here. I thought I would be going home for supper.', 'the posts'),
      say('cog', 'quiet', 'We never used them. There was never an evening.', 'the posts'),
    ],
    commsByTrigger: {
      start: [
        say('narrator', 'measured', 'A brown wall of ash has come up out of the west. Sixty people run down into it with line on their shoulders.'),
        say('wren', 'frank', "I've crossed this ground in three bodies. I have never seen any posts."),
        say('cog', 'quick', "They're under the slag. Kick anything that looks like a hump."),
      ],
      hump: [
        say('cog', 'sharp', 'That one is a hump. There are a lot of humps. Next!'),
      ],
      post: [
        say('forge', 'slow', 'Good weld.'),
        say('cog', 'quick', "It's YOUR weld."),
        say('forge', 'dry', "I know. I'd forgotten I was any good at posts."),
      ],
      phase_1: [
        say('cog', 'quick', "There's a magnet in the top. It wants winding, and I can't wind three. I can't wind ONE."),
        say('bess', 'loud', "That's a capstan. How long do you want it walked round?"),
        say('bess', 'loud', 'A crew to a post! Heads down and WALK! Anybody with legs, get on a bar!'),
      ],
      song: [
        say('narrator', 'measured', 'The blue boat does it in silence. The amber boat sings. It is a song about a harbourmaster.'),
      ],
      hum: [
        say('cog', 'quick', 'Hear that? One cap humming. When all three scream, she can throw us a line.'),
      ],
      phase_2: [
        say('cog', 'quick', "Lines! Don't touch them till they've hit the post. There's seventy-five years of weather in them."),
        say('wren', 'quiet', 'I can see the sky through her. Somebody has taken her apart, very carefully, a bit at a time.'),
        say('cog', 'quiet', "Where's the rest of her?"),
        say('anvil', 'grave', 'Stand by a post and the line stays tight. She will only come down on a tight line.'),
      ],
      first_blood: [
        say('dart', 'fast', "It isn't looking at the barge. We're between it and home. Never mind why."),
      ],
      boss_arrival: [
        say('dart', 'fast', "That's new. I hate it when they're new."),
        say('tamsin', 'flat', "It's driving a stake. It has watched us do that for seventy-five years."),
        say('cog', 'sharp', "It's cooking the line! Never mind the thing, get the STONE!"),
      ],
      slack: [
        say('anvil', 'grave', 'A line is going slack. Somebody to that post, if you please.'),
      ],
      parted: [
        say('cog', 'sharp', "That line's parted! She'll throw it again. She's gone up two fathoms, the poor stupid thing."),
      ],
      phase_3: [
        say('cog', 'sharp', "North line's gone! She's swinging! Get out from under!"),
        say('anvil', 'grave', 'It is asking for you, Nell.'),
        say('cog', 'quiet', 'I KNOW.'),
      ],
      orders: [
        say('provident', 'flat', 'WICK, N. Is. Here. Fire has burned a. Whole month. In. One place. I have. Come down.'),
        say('provident', 'flat', 'Orders. Please.'),
        say('cog', 'quiet', "It's got my voice. It's asked every year. I didn't know what to say to it."),
        say('wren', 'frank', "You don't have to say all of it. It's just somebody waiting to be told. Tell it to hold still."),
      ],
      hold_still: [
        say('cog', 'quiet', "It's me. It's Nell. I'm here."),
        say('cog', 'quick', 'Hold STILL, you great lump. Trim down at the bow. More. Left a bit.'),
        say('cog', 'quick', "That's it. Now throw me that line again, and do it properly this time."),
      ],
      home: [
        say('bess', 'loud', "We've got her! We've done nothing but hold lines since we were twelve! GO!"),
        say('dart', 'fast', "It's turned round. It's going for the hill. Two miles. Run."),
      ],
      hero_down: [
        say('dart', 'quiet', "I'd never thought about that. How close home was."),
      ],
      ember_low: [
        say('dessa', 'urgent', "There's forty of us up here and you've got the guns! Get back up my hill!"),
      ],
      secondary_done: [
        say('dart', 'wry', 'Stones first. They do break. You only have to not mind who is running at you.'),
      ],
      nought: [
        say('narrator', 'measured', 'All along her belly there are holes the size of crates. The edges are filed, so nobody would cut a hand.'),
        say('provident', 'flat', 'Drops. Today. Nought. Is that. All right.'),
        say('cog', 'quiet', "Yes. That's all right. Have a day off."),
      ],
      victory: [
        say('cog', 'quiet', "It cut itself up to feed us. I've been building Walls out of the galley."),
        say('bess', 'happy', 'Three lines, all tight. Now will somebody show me where you keep the breakfast.'),
      ],
      defeat: [
        say('cog', 'quiet', "It came down because I said to. It'll do it again. It'll keep doing it until I'm there to catch it."),
        say('anvil', 'grave', 'Then we will be there, Nell. All of us. A little sooner.'),
      ],
    },
    debriefing: [
      say('narrator', 'measured', 'Three copper caps, three lines, and a ship over the Hearthwell with the sky showing through her.'),
      say('cog', 'quiet', "There were eight ballast coils. There's two left. I remember thinking, that's lucky, that's good brass."),
      say('narrator', 'measured', 'Joss Pellow is asked to copy out a list, because his hands are dry. Every name on it has a locker.'),
    ],
  },

  c15_the_eighty_six: {
    id: 'c15_the_eighty_six',
    title: 'The Unremembered',
    subtitle: 'Day 30 and Night 30',
    era: '263D',
    act: 'V',
    region: 'hearthwell',
    canonSource: 'lore/chapters/15-the-unremembered.md',
    summary: 'Ninety-one lockers, and five people to open them. The horn called all hands, and all hands heard it.',
    recordUnlocked: 'rec_15_cold_halls',
    briefing: [
      say('narrator', 'measured', 'The lockers are the only part of the barge that is all there. Ninety-one grey doors, and a name on every one.', 'the lockers'),
      say('cog', 'quiet', "I'm not opening them. I only want to know if they stick.", 'the lockers'),
      say('dart', 'wry', "They're ours. Five of them. We could open five.", 'the lockers'),
      say('joss', 'wary', "The machine by the door keeps printing. It says ANSWERING, eighty-six times. I've put it down as a fault.", 'the list'),
      say('corin', 'dry', "It's the thirtieth. If they still take turns, it's the Sovereign's night. Cael has the hold ready for it.", 'the thirtieth'),
    ],
    commsByTrigger: {
      start: [
        say('anvil', 'grave', 'I believe mine is seventeen. Shall we?'),
        say('cog', 'quiet', 'One key each. Your own door. I cut the numbers myself.'),
      ],
      locker_17: [
        say('anvil', 'grave', 'Ah. A chair. I was going to ask Mr Kell about the seat. He said he had some cane.'),
        say('anvil', 'quiet', 'I have been wondering for seventy-five years what I was in the middle of.'),
      ],
      locker_52: [
        say('patch', 'quiet', 'A pear, in paper. It rattles. I think I will keep it.'),
      ],
      locker_38: [
        say('dart', 'quiet', "Mine's empty. This one isn't mine. Boots. 'S.V. For when you lose the others. You will. H.'"),
        say('dart', 'quiet', "They're my size."),
      ],
      locker_91: [
        say('cog', 'quick', "Ninety-one. There's nothing in it. I wrote, it's my BARGE, Lorne. I thought that was very funny."),
      ],
      locker_70: [
        say('forge', 'slow', "It's a mistake I made on a boat. A thing to hang the fire in, up there. I called it a Sun-Cradle."),
        say('forge', 'dry', "It's too heavy. I tried it eleven ways. And you can't cut a bit off, because a bit goes out."),
        say('wren', 'frank', 'What if it had roots?'),
      ],
      phase_1: [
        say('corin', 'dry', "The Sovereign's night. I've no idea what it'll make of you people down here."),
        say('narrator', 'measured', 'Nothing comes for the lines. Up on the Rise there is gunfire, steady, nothing much.'),
        say('dart', 'fast', "Two short and one long. No Tyrant up there. It's always come. It's the third one, it always..."),
      ],
      first_blood: [
        say('dessa', 'gruff', "Pack's thin, and there's no Tyrant in it. Two of yours and forty of mine. We'll do."),
      ],
      boss_arrival: [
        say('narrator', 'measured', 'It is ash, like all of them. But they are poured, and this has been put together out of parts.'),
        say('dart', 'fast', "It's a big one, that's all. Spread out."),
      ],
      stance_anvil: [
        say('anvil', 'grave', "That's mine. Left foot forward, chin down. It is standing the gate. Save your shot until it moves."),
      ],
      stance_dart: [
        say('dart', 'quiet', "That's my run. Low, off the left foot. It always turns left."),
      ],
      stance_patch: [
        say('patch', 'quiet', "That's how I do it. I put the left hand under. Nobody else does. Shoot now, before it closes."),
      ],
      phase_2: [
        say('patch', 'quiet', 'It got up. It has eighty-six pairs of hands, and it got up.'),
        say('dart', 'quiet', "They're all there. It's all of us. It's the whole boat."),
      ],
      barge: [
        say('wren', 'frank', "It doesn't want the fire. It's got its back to it. It's looking at the barge."),
        say('wren', 'frank', "All hands. The horn was for all hands. It can't ask. It only knows how to push."),
      ],
      ladder: [
        say('joss', 'wary', "It's on the ladder! It's got hold of the ladder! It isn't hurting it. It's just holding on."),
      ],
      phase_3: [
        say('wren', 'frank', 'Joss! The list! The long one, with the names!'),
        say('wren', 'frank', 'Orrin. You shook their hands. You know them. You have to say good evening.'),
      ],
      names_first: [
        say('anvil', 'grave', 'Number four. Mr Hadley. Lorne Hadley, quartermaster.'),
        say('chorus', 'quiet', 'Here.'),
        say('anvil', 'grave', 'Number nine. Doctor Reeve.'),
        say('chorus', 'quick', 'Here. Are you eating, Sergeant?'),
      ],
      names_hob: [
        say('anvil', 'quiet', 'Number thirty-eight. Sael. Would you like to?'),
        say('dart', 'quiet', "Hob Dray. You daft old man. They're my SIZE."),
        say('chorus', 'warm', 'Here. Well, I should hope so.'),
      ],
      names_aske: [
        say('chorus', 'low', 'Here. There was a mitten.'),
        say('joss', 'plain', "There is. It's safe."),
      ],
      broken_off: [
        say('patch', 'sharp', 'He has stopped reading. Get them off him. He cannot do both.'),
      ],
      all_hands: [
        say('provident', 'flat', 'All hands. Aboard. Eighty-six. And. Five. No change. In. Weight.'),
        say('anvil', 'grave', 'Good evening.'),
      ],
      hero_down: [
        say('dart', 'fast', 'One of us is down. It stopped and looked at them. I wish it would not do that.'),
      ],
      ember_low: [
        say('dessa', 'urgent', "It's in the hold! Tell your sergeant he can have his list when I've still got a hill!"),
      ],
      secondary_done: [
        say('joss', 'plain', 'He read it right through. He never lost his place once.'),
      ],
      last_word: [
        say('cog', 'quick', "What's going on down there? Why's it gone so quiet? Is anybody hurt?"),
        say('anvil', 'quiet', 'I should like to finish that chair.'),
      ],
      victory: [
        say('dart', 'quiet', 'Eighty-six. Every one of them said here.'),
        say('anvil', 'grave', 'I left the captains until last. They would have wanted to see everyone else aboard.'),
      ],
      defeat: [
        say('wren', 'frank', "We shot at them. They heard a horn and came home, and we shot at them. I want to try that again."),
        say('anvil', 'grave', 'So do I.'),
      ],
    },
    debriefing: [
      say('narrator', 'measured', 'It takes an hour. He says mister or miss or what they were, and he waits until he has been answered.'),
      say('narrator', 'measured', 'It was not beaten. It sat down on the slag, like somebody who has been on their feet all day.'),
      say('corin', 'dry', 'And the Sovereign did not come. It has always come. I would rather it had.'),
    ],
  },

  c16_three_weights: {
    id: 'c16_three_weights',
    title: "Three Captains' Weight",
    subtitle: 'Day 32 and Night 32',
    era: '263D',
    act: 'V',
    region: 'slagfields',
    canonSource: 'lore/chapters/16-three-captains-weight.md',
    summary: 'Three captains, each with a third of the right answer. Before any of it, they need one quiet night.',
    recordUnlocked: 'rec_16_notes_on_a_pear',
    briefing: [
      say('dessa', 'polite', "I want it under chain by tomorrow. I've eighteen hundred people in Nineteen with their beds against a pipe.", 'Dessa'),
      say('corin', 'dry', "I'd wall it. Not so much as a warm brick leaves until we know that nothing gets up and goes after it.", 'Corin'),
      say('tamsin', 'tired', "It's rooted. That was all we ever asked. I would leave it exactly where it is.", 'Tamsin'),
      say('patch', 'quiet', "There is another way. You take a cutting. Then it's the same tree, in two places.", 'the graft'),
      say('cog', 'sharp', "You can't have ANYTHING without one night when nobody's shooting. So take it some light. Three lamps.", 'one night'),
      say('cog', 'quick', "One on each old seat. Together, on the instant. Light two, and the whole lot comes up in the third.", 'one night'),
    ],
    commsByTrigger: {
      start: [
        say('narrator', 'measured', 'Late on the thirty-second day somebody walks to each old seat with a lamp on their back.'),
        say('dessa', 'gruff', "Well, I'm not having YOU do mine."),
        say('dart', 'wry', 'I run between them. All three have something they want looked at. Go and look.'),
      ],
      seat_step: [
        say('tamsin', 'quiet', "Put your thumb over the Rise, and go up. Tell me I'm an old woman."),
        say('wren', 'quiet', "There's a hole in the grey. As wide as my thumb. I don't know what that colour is."),
        say('tamsin', 'quiet', "It's only what comes up off one little tree. Oh, I would like my mother to have..."),
      ],
      seat_point: [
        say('corin', 'quiet', "Ash, standing on the bottom, in rows. It isn't slag out there. That's only sea."),
        say('wren', 'quiet', 'They have all got their backs to us.'),
        say('corin', 'quiet', 'I always said it would follow. I never thought that it need not trouble to.'),
      ],
      seat_rise: [
        say('dessa', 'quiet', 'From my sister, in Nineteen. Pip put his ear to the wall. He says there is a clock in there.'),
        say('wren', 'quiet', 'He says it goes a bit slower each night.'),
        say('dessa', 'quiet', "He's six. So I can't take it home. And I can't not."),
      ],
      phase_1: [
        say('cog', 'quick', 'A pair of hands at each seat. When they all blow, light it. Nobody go early.'),
        say('bess', 'loud', 'One note. It goes nowhere. It means everybody. I am good at that one!'),
      ],
      first_blood: [
        say('dart', 'fast', 'It comes out of the dark ones. All of it, shared out. Fewer dark ones is not better.'),
      ],
      gutter: [
        say('cog', 'sharp', 'Not together! They gutter if they are not together! Back to your seats, and wait for the note!'),
      ],
      one_dark: [
        say('dart', 'fast', "One seat dark, and the whole lot's coming up in it! All of it! Get over there!"),
      ],
      phase_2: [
        say('narrator', 'measured', 'Three lights, one for each hold, and all of them the same colour. The ground softens, and does not open.'),
        say('joss', 'wary', 'Is that it? Can we put the ropes down?'),
        say('cog', 'quick', 'Both hands! Everybody! I have wanted this for a MONTH! Hammers!'),
      ],
      phase_3: [
        say('corin', 'sharp', 'My lamp is leaning over.'),
        say('dart', 'fast', "That's not wind. Run."),
      ],
      boss_arrival: [
        say('bess', 'loud', "It's got a ROPE! It's got one of mine by the knee! It's doing it BACK!"),
        say('dart', 'quiet', "Four weeks it's been watching us haul people about. It thought, that looks useful."),
      ],
      lamp_held: [
        say('narrator', 'measured', 'Corin Marrow has both arms round the lamp, like a man holding a child up to see something.'),
      ],
      stands_up: [
        say('corin', 'dry', 'It is standing up by itself again. I believe I will hold on a little longer all the same.'),
      ],
      hero_down: [
        say('anvil', 'grave', 'One of us is down, and there are three places to be. Spread out, please.'),
      ],
      ember_low: [
        say('dessa', 'urgent', 'My lamp is lit and my fire is going out! Never mind the corners! Come home!'),
      ],
      secondary_done: [
        say('joss', 'plain', 'First breath. All three. I had my eyes shut.'),
      ],
      morning: [
        say('narrator', 'measured', 'In the morning the three of them are back at the stone. Nobody is being polite.'),
        say('dessa', 'gruff', "I'd put the heat in brass. Brass travels, and nothing ever got up and followed a doorknob."),
        say('corin', 'dry', "I'd still wall it. I'd like to have something here to come back to."),
        say('tamsin', 'fair', "I would still leave it where it is. It's a very beautiful tree."),
        say('narrator', 'measured', 'Then all three of them look at Wren.'),
        say('wren', 'frank', 'Can we do them all? Not a third each. I mean all of it.'),
        say('wren', 'frank', "It's just, I think one has got to go FIRST."),
      ],
      victory: [
        say('patch', 'quiet', "The youngest Keeper. It's tradition."),
        say('wren', 'frank', "I did a pear once. At home. It died. I kept looking to see if it had taken."),
      ],
      defeat: [
        say('dessa', 'gruff', 'It went dark while we were arguing. We are very good at that.'),
        say('corin', 'dry', 'Then let us argue faster.'),
      ],
    },
    debriefing: [
      say('dessa', 'gruff', "I'd put the heat in brass. I'll never say it's wrong."),
      say('corin', 'dry', "I'd still wall it."),
      say('tamsin', 'fair', 'I would still leave it where it is.'),
      say('narrator', 'measured', 'All three will be done, and all three are right. Which goes first is waiting on the War Table.'),
    ],
  },
});

/** record(index, id, unlockMissionId, sourceFile, body) */
export const act5Records = record => ({
  rec_13_flight_log: record(13, 'rec_13_flight_log', 'c13_pear_whip', 'lore/record/13-the-flight-log.md', {
    title: "The Provident's flight log",
    archivalHeader: 'Salvage Record 13. Torn off the printer in the wheelhouse by N. Wick, on the morning of the mooring.',
    sourceDate: '187 D. to 263 D.',
    author: 'The sky-barge Provident, which keeps its own log',
    summary: 'An order given as a joke on the fourth day, and a barge that has watched for it ever since.',
    paragraphs: [
      'FLIGHT ORDER, ENTERED DAY 0004, VOICE, VERBATIM: "And if it ever burns a whole month in one place, then we\'ve won or we\'ve gone mad, and either way come down and get us." ORDER ACCEPTED. NO EXPIRY GIVEN.',
      'DAY 0006. Fire: 3. Condition not met. Holding. DAY 1,031. Stores exhausted. Lines let down to surface drift by night. Stores: sufficient.',
      'DAY 1,377. Ice, ninth day. Stores: nil. Bulkhead 9 is not required for flight. Bulkhead 9 cut to crate size. Drops: 6. Supply complete.',
      'DAY 16,098. Bunks 1 to 91 cut. Not in use. Lockers 1 to 91 examined for cutting. Contents entered by crew as BELONGINGS. Belongings are not stores. Not cut.',
      'DAY 26,336. Fire: 1. Location: 1. Sustained 27 days. Condition will be met at next dawn. Lines coiled down ready. DAY 26,337. Fire: 0. Lines stowed. Lamps out. Holding.',
      'DAY 27,444. Sustained 28 days. Condition met. Ballast coils: 2 of 8. Coils required to descend: 2. Coils required to climb: 6. The order does not mention climbing. DESCENDING. RECALL SOUNDED, ALL HANDS.',
      'DAY 27,444, 21:10. Voice received. Verbatim: "Hold still, you great lump." New order parsed: HOLD STILL. Holding still.',
    ],
    marginNote: "It knew it couldn't get back up. It came anyway because I said to. Nobody tell the captains till I've done the sums again. N.W. (Under it:) I did them again.",
  }),
  rec_14_manifest: record(14, 'rec_14_manifest', 'c14_mooring', 'lore/record/14-the-manifest.md', {
    title: 'The manifest of ninety-one',
    archivalHeader: 'Salvage Record 14. Drawn up by the quartermaster at the Crossing. Copied out on Day 30 by a boatman, because his hands were dry.',
    sourceDate: '187 D.; copied 263 D.',
    author: 'Lorne Hadley, quartermaster; copied by Joss Pellow',
    summary: 'One locker each, and what ninety-one people left in them until they went home.',
    paragraphs: [
      'HANDS LANDED: NINETY-ONE. ONE LOCKER EACH. Leave aboard what you will not need ashore. You will have it back when we go home.',
      '1. Cael, Idris. One good coat, for the Hall, when we bring it in. 2. Marrow, Thessa. A list of names. Sealed. 3. Lir, Onwe. Seed beans, forty. "In case there is soil."',
      '17. Brask, Orrin. A chair he is making. No seat yet. PRESENT. 38. Dray, Hob. Spare boots for Venn, who loses hers. 39. Venn, Sael. Nothing. "I\'m wearing it." PRESENT. 52. Tallow, Imre. A pear, in paper. PRESENT.',
      '31. Loam, Petra. Letters, one a day, not sent. 32. Orrel, Tam. A letter to P. Loam, not given. 70. Holt, Maren. A roll of drawings. PRESENT. 88. Aske, Wil. A child\'s mitten. 91. Wick, Nell. "It\'s my BARGE, Lorne." PRESENT.',
      'Copyist\'s note. The machine by the door prints the last column by itself. At dawn it said PRESENT against the five you would expect. At noon it had a word against number 38 as well, and number 9. The word is ANSWERING.',
      'When I came back at sundown it said ANSWERING against every number that did not say PRESENT. I make that eighty-six. There is a part of the column that gives a place. It was the same place for all of them. It said BELOW.',
    ],
    marginNote: 'It sounded a recall, on the horn, for all hands. We all heard it. We thought it meant us. T. Lir',
  }),
  rec_15_cold_halls: record(15, 'rec_15_cold_halls', 'c15_the_eighty_six', 'lore/record/15-a-tally-of-cold-halls.md', {
    title: 'A tally of cold halls',
    archivalHeader: 'Salvage Record 15. A pocket account-book kept at Brazier Rise. Lent to the Record by its owner, who asks for it back.',
    sourceDate: '231 D. to 263 D.',
    author: 'Dessa Cael, Hearthwright',
    summary: 'Which halls of the Great Foundries went cold, how many were moved, and into what.',
    paragraphs: [
      'Hall Two, 231. 900 heads, into Three and Four. Room for them, then. Seven, 234. Five, 238. That made two halls in Four. Nine, 256. Not enough room. Drew lots for who slept days. Twelve, 260. 3,100, into corridors.',
      'That is ten. With the eight that went before I was old enough to count, eighteen. There were thirty. Fires asked for: 75 years of them. Fires sent: none.',
      'Day 30. Barge down at the well. Holes all over it. Say eight coils, all good. Six days to the Reach by air. She could carry the fire up the valley and set it down in the mouth of One. Asked Tallow how long before it can\'t be lifted. He said, about three days.',
      'Day 31. A letter from my sister in Nineteen. "Ma sits with her feet on the pipe. It has gone a nice even warm now, not too hot to touch like it was. Pip put his ear to the wall and told everyone there\'s a clock in there! He says it goes a bit slower each night, so he can sleep."',
      'Nineteen is 1,800 heads. I haven\'t a line for where.',
    ],
    marginNote: 'She let me read this a month afterwards. She\'d thought it was a nice letter until she got to the end of writing it down. W. Odell',
  }),
  rec_16_notes_on_a_pear: record(16, 'rec_16_notes_on_a_pear', 'c16_three_weights', 'lore/record/16-notes-on-a-pear.md', {
    title: 'Notes on a pear',
    archivalHeader: 'Salvage Record 16. From a graft-doctor\'s casebook. The patient\'s name in all the others is given as "the fire".',
    sourceDate: '263 D., Days 33 to 38 of the sixteenth Citadel',
    author: 'Imre Tallow, graft-doctor, hearth-crew',
    summary: 'One long clean cut, a brass collar, and an answer to why the fire kept five of them.',
    paragraphs: [
      'Day 33. Patient: pear, about eighteen months, on black slag. Never expected to write that. Cut made by W. Odell at first light. She held her breath, and so did ninety others. There\'s a flame in the cut. The parent did not dip.',
      'Day 34. No change. Told W.O. not to look at it. Day 35. No change. Found W.O. looking at it.',
      'Day 36. Asked W.O. where she had her whip from. She said, "Off the old one at Low Terrace. It\'s got a bootlace grown into it." I put that graft on the spring I turned nineteen, as practice. I never heard if it took. She wanted to know why I had sat down.',
      'Day 37. All five of the hearth-crew were burned, every day of that week, because you can\'t look after a fire with a long stick. Nobody else in camp was. What do I do with a graft? I put the raw places together and I keep them there till they heal. Oh.',
      'I went and told Orrin. He said, "Then it wasn\'t that we were better." I said no. It was only that we had been touching it. He said he found that a great relief.',
      'Day 38. It\'s taken. There\'s a new leaf, on the far side of the collar. It\'s one tree. W.O. asked if she could look at it now. I said yes.',
    ],
    marginNote: "It wasn't practice, then. W. Odell",
  }),
});
