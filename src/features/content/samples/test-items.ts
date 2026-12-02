// Sample test entries (owner, 25 Nov): one item per Release 1 template of the content guide, plus a
// Spicy one where the template has a Spicy skin, so every board can be tried on the TestFlight build.
// Every title starts with "TEST · " and every id with "test-", so "Remove test items" takes them all
// down before launch. Written to fit each template's content limits (src/features/content/samples
// test checks them against the API's spec). Not real content: a clinician still approves each one.
import type { ContentImportItem } from '../api/types';

type Item = ContentImportItem;
const quiz = (
  id: string,
  title: string,
  kind: string,
  catalog: Record<string, unknown>,
  body: Record<string, unknown>,
): Item => ({
  id: `test-${id}`,
  code: null,
  pillar: 'quiz',
  kind,
  catalog: {
    title: `TEST · ${title}`,
    meta: 'Under 5 min · One phone',
    where: ['anywhere', 'home', 'apart'],
    minutes: 5,
    duration: 'Under 5 min',
    vibes: [],
    price: null,
    ...catalog,
  },
  body,
});
const game = (id: string, title: string, catalog: Record<string, unknown>, body: Record<string, unknown>): Item => ({
  id: `test-${id}`,
  code: null,
  pillar: 'do',
  kind: 'do-home',
  catalog: {
    title: `TEST · ${title}`,
    meta: 'Under 30 min · At home',
    where: ['anywhere', 'home'],
    category: 'nights-in',
    sub: 'From your quizzes',
    minutes: 20,
    duration: 'Under 30 min',
    vibes: ['playful'],
    price: null,
    ...catalog,
  },
  body,
});
const spicy = { category: 'spicy', only: 'spicy', where: ['anywhere', 'home'] };
const q = (text: string) => ({ q: text });

export const SAMPLE_TEST_ITEMS: Item[] = [
  // 1 · Pick one
  quiz(
    'pick-one',
    'Pick one: Sunday plans',
    'quiz-turn',
    { category: 'laughs', sub: 'Would You Rather', screen: 'Quiz 4' },
    {
      intro: 'Pick the answer that fits you best, then compare.',
      cards: [
        { text: 'On a free Sunday, I’d rather…', pick: ['Sleep in', 'Brunch out', 'A long walk'] },
        { text: 'My ideal holiday is…', pick: ['A beach and a book', 'A city to explore', 'A cabin in the woods'] },
        {
          text: 'When I’m tired, I recharge with…',
          pick: ['Quiet time alone', 'A night out with friends', 'A film with you'],
        },
        { text: 'The best way to celebrate is…', pick: ['A big dinner', 'A small surprise', 'A day trip'] },
        {
          text: 'If we had a free evening tonight, I’d pick…',
          pick: ['Cook together', 'Board games', 'An early night'],
        },
        { text: 'My favourite kind of gift is…', pick: ['Something handmade', 'An experience', 'Something I can use'] },
        { text: 'On a rainy day, I’d rather…', pick: ['Bake something', 'Go to a museum', 'Stay under a blanket'] },
        { text: 'My go-to comfort food is…', pick: ['Something sweet', 'Something cheesy', 'Something spicy'] },
      ],
    },
  ),
  quiz(
    'pick-one-spicy',
    'Pick one: After dark',
    'quiz-turn',
    { ...spicy, sub: 'Strangers Again', screen: 'Quiz 4' },
    {
      intro: 'Pick what feels right tonight. Pass is always fine.',
      cards: [
        {
          text: 'The best start to a date night is…',
          pick: ['A slow dinner', 'A dance in the kitchen', 'A long kiss at the door'],
        },
        { text: 'I feel most wanted when you…', pick: ['Tell me', 'Show me', 'Surprise me'] },
        { text: 'The mood I like best is…', pick: ['Candles and music', 'Playful and silly', 'Slow and quiet'] },
        {
          text: 'A perfect lazy morning together is…',
          pick: ['Breakfast in bed', 'Staying in bed', 'A shower for two'],
        },
        { text: 'Something I’d like more of is…', pick: ['Compliments', 'Touch', 'Time alone together'] },
        {
          text: 'My favourite way to flirt is…',
          pick: ['A look across the room', 'A message during the day', 'A whisper'],
        },
        {
          text: 'The outfit I like you in most is…',
          pick: ['Dressed up', 'Your comfy clothes', 'Nothing fancy at all'],
        },
        { text: 'A night away together should be…', pick: ['A fancy hotel', 'A cosy cabin', 'Somewhere new'] },
      ],
    },
  ),
  // 2 · Fill the blank
  quiz(
    'fill-the-blank',
    'Fill the blank: How we do things',
    'quiz-turn',
    { category: 'us', sub: 'Everyday Us', screen: 'fill-the-blank' },
    {
      intro: 'Finish each sentence so it’s true for you.',
      cards: [
        { text: 'We ___ plan our weekends together.' },
        { text: 'I ___ say thank you for the small things.' },
        { text: 'We ___ eat dinner without our phones.' },
        { text: 'I ___ tell you when something is bothering me.' },
        { text: 'We ___ try something new together.' },
        { text: 'I ___ notice when you’ve had a hard day.' },
        { text: 'We ___ laugh about the same things.' },
        { text: 'I ___ make time just for the two of us.' },
      ],
      deck: { type: 'fill-the-blank', words: ['Always', 'Usually', 'Sometimes', 'Rarely', 'Never'] },
    },
  ),
  // 3 · Hold the heart
  quiz(
    'hold-the-heart',
    'Hold the heart: Things to try',
    'type-quiz',
    { category: 'future', sub: 'Bucket List', screen: 'Result', type: 'V-YNM', meta: '5 to 15 min · Two phones' },
    {
      intro: 'Hold the heart to show how keen you are on each one.',
      deck: {
        type: 'V-YNM',
        theme: 'Light',
        answers: ['No', 'Maybe', 'Yes'],
        cards: [
          { text: 'Trying a new cuisine together every month' },
          { text: 'Taking a cooking class together' },
          { text: 'Watching a sunrise from somewhere high' },
          { text: 'Learning a dance together' },
          { text: 'Going on a trip with no plan' },
          { text: 'Growing something on the balcony' },
          { text: 'A weekend without phones' },
          { text: 'Writing each other a letter to open in a year' },
        ],
      },
    },
  ),
  quiz(
    'hold-the-heart-spicy',
    'Hold the heart: Just imagine',
    'type-quiz',
    { ...spicy, sub: 'Just Imagine', screen: 'V-YNM', type: 'V-YNM', meta: '5 to 15 min · Two phones' },
    {
      intro: 'Hold the heart for how much you like the idea. Pass is always fine.',
      deck: {
        type: 'V-YNM',
        theme: 'Spicy',
        answers: ['No', 'Maybe', 'Yes'],
        cards: [
          { text: 'A slow dance with the lights off' },
          { text: 'A massage that takes all evening' },
          { text: 'A bath for two with candles' },
          { text: 'Leaving each other a flirty note to find' },
          { text: 'A whole day in bed with no plans' },
          { text: 'Dressing up for a date at home' },
          { text: 'A kiss in the rain' },
          { text: 'Trying something neither of us has tried' },
        ],
      },
    },
  ),
  // 4 · You or Me
  quiz(
    'you-or-me',
    'You or Me: Everyday us',
    'quiz-turn',
    { category: 'laughs', sub: 'Hot Takes', screen: 'swipe-to-choose' },
    {
      intro: 'Swipe each card to the person it fits.',
      cards: [
        { text: 'Forget where the keys are' },
        { text: 'Cry at a film' },
        { text: 'Plan the next trip' },
        { text: 'Start a dance in the kitchen' },
        { text: 'Eat the last biscuit' },
        { text: 'Be late and blame the traffic' },
        { text: 'Remember every birthday' },
        { text: 'Talk to a stranger’s dog' },
      ],
      deck: { type: 'swipe-to-choose', ask: 'Who’s more likely to…', answers: ['{me}', '{p}', 'Both', 'Neither'] },
    },
  ),
  quiz(
    'you-or-me-spicy',
    'You or Me: After dark',
    'quiz-turn',
    { ...spicy, sub: 'Strangers Again', screen: 'spin-the-bottle' },
    {
      intro: 'Tap who the bottle should point at. Pass is always fine.',
      cards: [
        { text: 'Make the first move' },
        { text: 'Plan a surprise date night' },
        { text: 'Send a flirty message at work' },
        { text: 'Suggest an early night' },
        { text: 'Pick the music for the evening' },
        { text: 'Steal a kiss in public' },
        { text: 'Remember our first kiss in detail' },
        { text: 'Light the candles' },
      ],
      deck: { type: 'spin-the-bottle', ask: 'Who’s more likely to…', answers: ['Both', '{p}', 'Neither', '{me}'] },
    },
  ),
  // 5 · Never have I ever (10 statements, owner: 5 to 10)
  quiz(
    'never-have-i-ever',
    'Never have I ever: Travel',
    'type-quiz',
    { category: 'laughs', sub: 'Never Have I Ever', screen: 'V-NH', type: 'V-NH' },
    {
      intro: 'Answer I have or Never, then tell the story.',
      deck: {
        type: 'V-NH',
        statements: [
          { q: 'slept in an airport', overline: 'Travel stories' },
          { q: 'found a wallet on a train', left: 'Hand back', right: 'Keep it' },
          q('got lost in a city without a map'),
          q('eaten something I couldn’t name'),
          q('travelled alone'),
          q('taken a night train'),
          q('lost my luggage'),
          q('changed my plans on the spot'),
          q('swum in the sea at night'),
          q('made a friend on a trip'),
        ],
      },
    },
  ),
  quiz(
    'never-have-i-ever-spicy',
    'Never have I ever: Late night',
    'type-quiz',
    { ...spicy, sub: 'Peak Moments', screen: 'V-NH', type: 'V-NH' },
    {
      intro: 'Hold the card to peek, then answer. Pass is always fine.',
      deck: {
        type: 'V-NH',
        statements: [
          q('kissed someone in the rain'),
          q('written a love letter'),
          q('flirted with a stranger for fun'),
          q('planned a surprise night in'),
          q('danced with no music'),
          q('sent a message I wanted to take back'),
          q('fallen asleep mid kiss'),
          q('blushed at a compliment from you'),
          q('worn something just for you'),
          q('stayed up all night talking'),
        ],
      },
    },
  ),
  // 6 · Open answer
  quiz(
    'open-answer',
    'Open answer: Little things',
    'type-quiz',
    { category: 'know-me', sub: 'The Basics', screen: 'V-TX', type: 'V-TX', meta: 'Under 5 min · Two phones' },
    {
      intro: 'Answer in your own words, then read each other’s.',
      deck: {
        type: 'V-TX',
        questions: [
          { q: 'What made you smile this week?', helper: 'Something small counts.' },
          { q: 'What is a small thing I do that you love?', helper: 'Finish the sentence in your own words.' },
          q('What song takes you straight back to being a teenager?'),
          q('What would your perfect lazy day look like?'),
          q('What is something you’d like to learn this year?'),
          q('What is a memory of us you come back to often?'),
          q('What helps you most after a hard day?'),
          q('What are you looking forward to this month?'),
        ],
      },
    },
  ),
  quiz(
    'open-answer-spicy',
    'Open answer: What draws me to you',
    'type-quiz',
    { ...spicy, sub: 'In Their Element', screen: 'V-TX', type: 'V-TX', meta: 'Under 5 min · Two phones' },
    {
      intro: 'Answer in your own words. Pass is always fine.',
      deck: {
        type: 'V-TX',
        questions: [
          q('When did you last feel really wanted by me?'),
          q('What is your favourite way I touch you?'),
          q('What outfit of mine do you like most?'),
          q('What makes a date feel romantic to you?'),
          q('What is a moment between us you still think about?'),
          q('What would you like me to say to you more often?'),
          q('What is your idea of a perfect night in?'),
          q('What first drew you to me?'),
        ],
      },
    },
  ),
  // 6 · Open answer › Partner picks (owner, 2 Dec: new items from the template)
  quiz(
    'partner-picks',
    'Partner picks: Our rules',
    'type-quiz',
    {
      category: 'us',
      sub: 'Rules of Us',
      screen: 'partner-picks',
      type: 'partner-picks',
      meta: '5 questions · 10–15 min',
      minutes: 15,
      duration: '10–15 min',
    },
    {
      intro: 'Write three short answers to each question; your partner picks one rule to keep.',
      deck: {
        type: 'partner-picks',
        ending: 'rule',
        prompts: [
          { q: 'What should we never do when we argue?', helper: 'Three short lines.' },
          { q: 'How do we share the chores?' },
          { q: 'What is our rule for phones at dinner?' },
          { q: 'How do we spend money we didn’t plan for?' },
          { q: 'What do we do when one of us needs space?', helper: 'Keep it kind.' },
        ],
      },
    },
  ),
  // 7 · Card deck (Pick a Card)
  game(
    'card-deck',
    'Card deck: Future us',
    { screen: 'pick-a-card' },
    {
      intro: 'Three cards face down. Pick one and you both answer it out loud.',
      deck: {
        type: 'pick-a-card',
        perRound: 3,
        rounds: [
          {
            cards: [
              { tag: 'Ten years out', text: 'Describe a perfectly ordinary Tuesday, ten years from now.' },
              { tag: 'Make your case', text: 'Pick a city to live in for one year and sell it.' },
              { tag: 'Start this year', text: 'Name one tradition you want us to start this year.' },
            ],
          },
          {
            cards: [
              { tag: 'Bucket list', text: 'One thing we have to do before we are fifty.' },
              { tag: 'Home', text: 'Describe the kitchen of our dream home.' },
              { tag: 'Tiny promise', text: 'Promise one small thing you will do for us next month.' },
            ],
          },
          {
            cards: [
              { tag: 'Big dream', text: 'If money were no object, what would we do next year?' },
              { tag: 'Adventure', text: 'Where should our next real adventure be?' },
              { tag: 'Skills', text: 'What should we learn to do together?' },
            ],
          },
          {
            cards: [
              { tag: 'Weekends', text: 'Describe our perfect weekend in the future.' },
              { tag: 'Pets', text: 'Which animal would we adopt and what would we name it?' },
              { tag: 'Old age', text: 'What will we still be laughing about when we are old?' },
            ],
          },
          {
            cards: [
              { tag: 'Rituals', text: 'Which small ritual should we never give up?' },
              { tag: 'Next chapter', text: 'What is the next chapter for us, in one sentence?' },
              { tag: 'Letter', text: 'What would you write to us in a letter opened in ten years?' },
            ],
          },
        ],
      },
    },
  ),
  // 7 · Card deck (Act It Out, owner 2 Dec: new decks from the template)
  game(
    'act-it-out',
    'Act It Out: Our year',
    { screen: 'act-it-out' },
    {
      intro: 'Act out the word without speaking; your partner guesses before the time runs out.',
      deck: {
        type: 'act-it-out',
        seconds: 45,
        prompts: [
          { answer: 'Meeting the parents' },
          { answer: 'Our first trip' },
          { answer: 'Moving in' },
          { answer: 'Burning dinner' },
          { answer: 'Missing the train' },
          { answer: 'The rainy picnic' },
        ],
      },
    },
  ),
  // 8 · Scratch
  game(
    'scratch',
    'Scratch: Little dares',
    { screen: 'scratch-and-do' },
    {
      intro: 'Scratch the foil to find a small dare you both do, right now.',
      deck: {
        type: 'scratch-and-do',
        dares: [
          { tag: 'Together · 2 min', text: 'Plan tomorrow’s breakfast without saying the word eggs.' },
          { tag: 'Out loud', text: 'Each name three tiny things the other did this week.' },
          { tag: 'Phones down', text: 'Recreate your first photo together.' },
          { tag: 'Together · 1 min', text: 'Hold a staring contest. First to laugh makes tea.' },
          { tag: 'Out loud', text: 'Sing the chorus of the song that reminds you of us.' },
          { tag: 'Phones down', text: 'Swap seats and tell the story of how we met from the other side.' },
          { tag: 'Together · 3 min', text: 'Build the tallest tower you can from things on the table.' },
          { tag: 'Out loud', text: 'Give each other a new nickname for the evening.' },
        ],
      },
    },
  ),
  // 9 · Spin wheel
  game(
    'spin-wheel',
    'Spin wheel: Know me',
    { screen: 'spin-and-play' },
    {
      intro: 'Spin the wheel and do what it lands on, then swap.',
      deck: {
        type: 'spin-and-play',
        slices: [
          { label: 'Compliment', prompt: 'Give {p} a compliment you have never said out loud.' },
          { label: 'Story', prompt: 'Tell the story of the moment you knew you liked {p}.' },
          { label: 'Impression', prompt: 'Do your best impression of {p} saying goodnight.' },
          { label: 'Slow dance', prompt: 'Pick a song and slow dance until it ends.' },
          { label: 'Confess', prompt: 'Confess a tiny habit {p} hasn’t noticed yet.' },
          { label: 'Wildcard', prompt: '{p} picks any slice for you.' },
        ],
      },
    },
  ),
  // 10 · Slots (the app's result sentence reads the reels MOVE, WHERE and FOR)
  game(
    'slots',
    'Slots: Just for laughs',
    { screen: 'date-slots' },
    {
      intro: 'Pull the lever and do the move, the place and the time it lands on, then swap.',
      deck: {
        type: 'date-slots',
        reels: [
          {
            label: 'MOVE',
            words: ['Slow dance', 'Compliment', 'Tell a secret', 'Shoulder rub', 'Do a toast', 'Copy my moves'],
          },
          {
            label: 'WHERE',
            words: [
              'in the kitchen',
              'on the sofa',
              'by the window',
              'on the floor',
              'on the balcony',
              'in the hallway',
            ],
          },
          {
            label: 'FOR',
            words: ['10 seconds', '30 seconds', '1 minute', 'one song', '3 minutes', 'until someone laughs'],
          },
        ],
      },
    },
  ),
  // 11 · Timer challenge (owner, 2 Dec: one round per challenge, each with its own rule, target and seconds)
  game(
    'timer',
    'Timer challenge: Us',
    { screen: 'beat-the-clock' },
    {
      intro: 'One challenge, sixty seconds: name as many as you can together.',
      deck: {
        type: 'beat-the-clock',
        seconds: 60,
        challenges: [
          { text: 'Name things you love about each other.', rule: 'Take turns. No repeats.', target: 10 },
          { text: 'Name places we have been together.', target: 8 },
          { text: 'Name films we have watched together.', rule: 'Titles only.', target: 6, seconds: 45 },
          { text: 'Name foods we both love.', target: 10 },
          { text: 'Name songs that remind you of us.', target: 5, seconds: 90 },
          { text: 'Name things we want to do this year.', target: 8 },
        ],
      },
    },
  ),
  // 12 · Draw & guess
  game(
    'draw-guess',
    'Draw & guess: Things only we know',
    { screen: 'draw-it' },
    {
      intro: 'Draw it, and the other one guesses.',
      deck: {
        type: 'draw-it',
        words: [
          { word: 'Our first date', decoys: ['Moving day', 'A road trip', 'A birthday party'] },
          { word: 'Moving day', decoys: ['A house party', 'Spring cleaning', 'A yard sale'] },
          { word: 'The dog we want', decoys: ['A cat nap', 'The zoo', 'A pony ride'] },
          { word: 'Our wedding cake', decoys: ['A birthday cake', 'A pizza', 'A tower'] },
          { word: 'A lazy Sunday', decoys: ['A snow day', 'A picnic', 'Movie night'] },
          { word: 'Your snoring', decoys: ['A thunderstorm', 'A lion', 'A train'] },
        ],
      },
    },
  ),
  // 13 · Rock paper scissors (no dare list: the round's winner writes the dare in the game)
  game(
    'rock-paper-scissors',
    'Rock paper scissors: Loser does it',
    { screen: 'rock-paper-scissors' },
    {
      intro: 'Pick in secret, then reveal. The winner of each round writes the loser’s dare.',
      deck: { type: 'rock-paper-scissors' },
    },
  ),
  // 15 · Cook together (ingredients "name, amount"; every step a title and its text)
  {
    id: 'test-cook-together',
    code: null,
    pillar: 'do',
    kind: 'do-home',
    catalog: {
      title: 'TEST · Cook together: Lemon garlic pasta',
      meta: 'Under 1 hr · At home',
      where: ['anywhere', 'home', 'apart'],
      category: 'nights-in',
      sub: 'Cook together',
      screen: 'Do 1',
      minutes: 35,
      duration: 'Under 1 hr',
      vibes: ['romantic', 'calm'],
      price: null,
    },
    body: {
      intro: 'A quick pasta for two: one of you cooks the sauce while the other boils the pasta.',
      ingredients: [
        'Spaghetti, 200 g',
        'Garlic, 3 cloves',
        'Lemon, 1',
        'Butter, 30 g',
        'Parmesan, 40 g',
        'Parsley, a small bunch',
        'Salt and pepper, to taste',
      ],
      steps: [
        {
          title: 'Boil the water',
          body: 'Fill a big pot with water, salt it well and bring it to the boil.',
          minutes: 10,
        },
        {
          title: 'Prep together',
          body: 'One of you slices the garlic and chops the parsley, the other zests and juices the lemon.',
        },
        {
          title: 'Cook the pasta',
          body: 'Cook the spaghetti until just tender. Save a cup of the pasta water.',
          minutes: 9,
        },
        {
          title: 'Make the sauce',
          body: 'Melt the butter in a pan and soften the garlic for two minutes without browning it.',
          minutes: 2,
        },
        {
          title: 'Bring it together',
          body: 'Add the pasta, lemon zest, juice and a splash of pasta water. Toss until glossy.',
        },
        { title: 'Finish and serve', body: 'Stir in the parmesan and parsley, season, and serve in two warm bowls.' },
      ],
    },
  },
  // 16 · Outdoor (place, best time, budget and distance are not in the content model yet)
  {
    id: 'test-outdoor-sunset-walk',
    code: null,
    pillar: 'do',
    kind: 'do-outside',
    catalog: {
      title: 'TEST · Outdoor: Sunset walk',
      meta: 'Under 1 hr · Outside',
      where: ['anywhere', 'outside'],
      category: 'outdoors',
      sub: 'Walks',
      screen: 'Do 3',
      minutes: 45,
      duration: 'Under 1 hr',
      vibes: ['romantic', 'calm'],
      price: null,
    },
    body: {
      intro: 'Find the nearest spot with a view and catch the sunset together.',
      steps: [
        {
          title: 'Pick a spot',
          body: 'A park, a hill or the waterfront near you, about twenty minutes before sunset.',
        },
        { title: 'Walk and talk', body: 'Leave the phones in your pockets and walk until the sun goes down.' },
      ],
    },
  },
];
