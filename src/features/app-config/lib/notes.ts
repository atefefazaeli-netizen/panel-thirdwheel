// What a switch also covers since a later app release, where the server's FEATURE_DESCRIPTIONS
// text (shown above each switch) doesn't say it yet. Panel copy only; the API owns the behaviour.

export const FEATURE_NOTES: Partial<Record<string, string>> = {
  // v2.5.0 round 2: POST ai/dishes "Needs the aiCreate switch"; owner, 22 Nov: off until zero data retention.
  aiCreate:
    'It also switches AI dishes (Cook together recipes, POST ai/dishes). The server keeps them off until zero data retention with the AI provider is signed (AI_ZERO_DATA_RETENTION); cooking ideas then come from the curated dishes.',
  // v2.5.0 round 2: THIRD_EAR_FAIR_USE_DAILY, default 50, a server setting.
  thirdEar:
    'Plus daily cap: 50 messages a day, set on the server (THIRD_EAR_FAIR_USE_DAILY), not here. Past it Third Ear pauses until midnight ("Back at midnight"); vent and crisis never pause.',
};

/** The server's description of a switch plus the panel's note, if any. */
export const featureDescription = (key: string, description: string) =>
  FEATURE_NOTES[key] ? `${description} ${FEATURE_NOTES[key]}` : description;
