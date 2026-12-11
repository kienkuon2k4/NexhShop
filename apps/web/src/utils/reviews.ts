type Filterable = { rating: number; images?: string[]; reply?: unknown };

/** Lọc đánh giá: theo số sao ('1'..'5'), có ảnh, điểm thấp (1-3 sao), hoặc shop chưa trả lời. */
export type ReviewFilter = 'all' | 'images' | 'unreplied' | 'low' | '1' | '2' | '3' | '4' | '5';

export function filterReviews<T extends Filterable>(reviews: T[], filter: ReviewFilter): T[] {
  switch (filter) {
    case 'all': return reviews;
    case 'images': return reviews.filter(review => !!review.images?.length);
    case 'unreplied': return reviews.filter(review => !review.reply);
    case 'low': return reviews.filter(review => review.rating <= 3);
    default: return reviews.filter(review => review.rating === Number(filter));
  }
}
