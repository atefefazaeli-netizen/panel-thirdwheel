// The options a couple has in the app, so the recipe's tags connect to what they entered.
// Interests: app src/features/onboarding/data/interests.ts INTEREST_GROUPS (Figma About you ·
// Interests 80:695). Things to avoid: the server's food keys (explore/domain/cooking.ts AVOID_WORDS),
// read from the app's Things to avoid chips (Alcohol, Spicy food) and what couples type there
// ("No nuts", "Vegan"). Keep in step with those files.

export interface AvoidOption {
  /** Saved in body.mealBank.contains: the server's key. */
  key: string;
  label: string;
  /** app = a Things to avoid chip in the app; typed = couples type it (allergies, diets). */
  from: 'app' | 'typed';
}

export const AVOID_OPTIONS: AvoidOption[] = [
  { key: 'alcohol', label: 'Alcohol', from: 'app' },
  { key: 'spicy', label: 'Spicy food', from: 'app' },
  { key: 'nuts', label: 'Nuts', from: 'typed' },
  { key: 'egg', label: 'Egg', from: 'typed' },
  { key: 'dairy', label: 'Dairy', from: 'typed' },
  { key: 'gluten', label: 'Gluten', from: 'typed' },
  { key: 'fish', label: 'Fish and seafood', from: 'typed' },
  { key: 'meat', label: 'Meat', from: 'typed' },
  { key: 'pork', label: 'Pork', from: 'typed' },
  { key: 'soy', label: 'Soy', from: 'typed' },
  { key: 'sesame', label: 'Sesame', from: 'typed' },
  { key: 'mushroom', label: 'Mushroom', from: 'typed' },
];

export interface InterestGroup {
  name: string;
  items: string[];
}

/** The app's interest chips, group by group. Saved lowercase in body.mealBank.tags (the server compares lowercase). */
export const INTEREST_GROUPS: InterestGroup[] = [
  {
    name: 'Food and drink',
    items: [
      'Foodie',
      'Street food',
      'Fine dining',
      'Brunch',
      'Coffee',
      'Cooking',
      'Baking',
      'Sushi',
      'BBQ',
      'Sweet tooth',
      'Tea',
      'Mocktails',
      'Wine',
      'Cocktails',
    ],
  },
  {
    name: 'Going out',
    items: [
      'Live music',
      'Comedy',
      'Cinema',
      'Theater',
      'Museums',
      'Galleries',
      'Markets',
      'Festivals',
      'Karaoke',
      'Trivia',
      'Rooftops',
      'Dancing',
    ],
  },
  {
    name: 'Staying in',
    items: ['Film nights', 'Board games', 'Video games', 'Puzzles', 'Reading', 'Podcasts', 'House plants', 'Crafts'],
  },
  {
    name: 'Active',
    items: [
      'Walking',
      'Hiking',
      'Running',
      'Yoga',
      'Gym',
      'Padel',
      'Tennis',
      'Swimming',
      'Cycling',
      'Climbing',
      'Surfing',
      'Kayaking',
    ],
  },
  {
    name: 'Creative',
    items: [
      'Pottery',
      'Painting',
      'Photography',
      'Making music',
      'Writing',
      'Design',
      'Dance classes',
      'Cooking classes',
    ],
  },
  {
    name: 'Travel',
    items: ['Road trips', 'Beaches', 'Camping', 'City breaks', 'Staycations', 'Desert trips', 'Spa weekends'],
  },
  {
    name: 'Film, TV and music',
    items: [
      'Documentaries',
      'Rom-com',
      'Thriller',
      'Anime',
      'K-drama',
      'Reality TV',
      'Jazz',
      'Hip hop',
      'Indie',
      'Classical',
      'Arabic pop',
      'Bollywood',
    ],
  },
  {
    name: 'Slowing down',
    items: ['Deep chats', 'Slow mornings', 'Massage', 'Meditation', 'Journaling', 'Time offline'],
  },
];

export const tagOf = (interest: string) => interest.trim().toLowerCase();

/** Toggles `value` in a list. */
export const toggle = (list: readonly string[], value: string) =>
  list.includes(value) ? list.filter((x) => x !== value) : [...list, value];

/** Saved values the chips don't offer (older entries): shown so nothing is lost. */
export const extras = (saved: readonly string[], offered: readonly string[]) =>
  saved.filter((x) => !offered.includes(x));
