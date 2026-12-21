// shitty client-side feature flag to hide features based on "last online" and "last ranked match played" timestamps that are pulled from per-player UGC
// - we fetch this UGC-based data much less frequently than leaderboard data,
//   meaning any notion of "last ranked match played" is bound to be wrong for any player who has played a match between refreshes
// - TODO: re-evaluate showing this stuff anyway, explore options for ad-hoc refreshes of data for specific users and more frequent refreshes overall
export const ACTIVE_UI_ENABLED = false;
