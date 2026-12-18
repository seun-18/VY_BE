export type ViewerTaste = {
  interests?: string[] | null;
  vibe_tags?: string[] | null;
  game_tags?: string[] | null;
  app_tags?: string[] | null;
  now_playing_artist?: string | null;
};

function overlapScore(a: string[] = [], b: string[] = [], weight: number): number {
  if (!a.length || !b.length) return 0;
  const setA = new Set(a.map((x) => x.toLowerCase().trim()));
  const matches = b.filter((x) => setA.has(x.toLowerCase().trim())).length;
  return matches * weight;
}

export function scoreFeedItem(
  viewer: ViewerTaste,
  item: {
    tags?: string[] | null;
    music_overlay?: string | null;
    created_at?: string;
  }
): number {
  const tags = (item.tags || []).map((t) => t.toLowerCase());
  let score = 0;

  score += overlapScore(viewer.interests || [], tags, 3.5);
  score += overlapScore(viewer.vibe_tags || [], tags, 2.5);
  score += overlapScore([...(viewer.game_tags || []), ...(viewer.app_tags || [])], tags, 4.0);

  if (viewer.now_playing_artist && item.music_overlay) {
    if (item.music_overlay.toLowerCase().includes(viewer.now_playing_artist.toLowerCase())) {
      score += 5;
    }
  }

  if (item.created_at) {
    const ageHours = Math.max(0, (Date.now() - new Date(item.created_at).getTime()) / 3_600_000);
    score += Math.max(0, 12 - ageHours * 0.25);
  }

  return score;
}