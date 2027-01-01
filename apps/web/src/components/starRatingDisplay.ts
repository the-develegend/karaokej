export type RatingTone = 'muted' | 'raspberry' | 'blue' | 'silver' | 'gold';

export interface RatingColors {
  ratingGold: string;
  ratingSilver: string;
  ratingBlue: string;
  ratingRaspberry: string;
}

export const DEFAULT_RATING_COLORS: RatingColors = {
  ratingGold: '#ffe08a',
  ratingSilver: '#c8d0dc',
  ratingBlue: '#3b82f6',
  ratingRaspberry: '#e11d74',
};

/** Internal 0–10 half-star units → display label in view mode. */
export function formatRatingLabel(units: number | null): string {
  if (units == null || units <= 0) {
    return '';
  }
  const stars = units / 2;
  return Number.isInteger(stars) ? String(stars) : stars.toFixed(1);
}

/** Color tier for view-mode rating text and edit-mode star fills. */
export function ratingTone(units: number | null): RatingTone {
  if (units == null || units <= 0) {
    return 'muted';
  }
  switch (units) {
    case 10:
    case 9:
      return 'gold';
    case 8:
    case 7:
      return 'silver';
    case 6:
    case 5:
      return 'blue';
    default:
      return 'raspberry';
  }
}

export function ratingToneColor(
  tone: RatingTone,
  colors: RatingColors,
): string | null {
  switch (tone) {
    case 'gold':
      return colors.ratingGold;
    case 'silver':
      return colors.ratingSilver;
    case 'blue':
      return colors.ratingBlue;
    case 'raspberry':
      return colors.ratingRaspberry;
    default:
      return null;
  }
}

export function unitsLabel(units: number): string {
  if (units <= 0) {
    return 'Unrated';
  }
  const stars = units / 2;
  return stars === 1 ? '1 star' : `${stars} stars`;
}