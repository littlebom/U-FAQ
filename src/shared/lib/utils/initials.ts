const THAI_CONSONANT = /[ก-ฮ]/g;
const LETTER = /[\p{L}\p{N}]/u;

/**
 * Up to two characters for an avatar circle. A Thai name gives the first two consonants of its first word ("สมชาย ใจดี":
 * "สม"), so no vowel or tone mark stands alone; any other name gives the first letter of its first two words
 * ("E2E Admin": "EA"), or the first two letters of a single word. "?" when the name has no letter.
 */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter((word) => LETTER.test(word));
  if (words.length === 0) return "?";
  const thai = words[0].match(THAI_CONSONANT);
  if (thai) return thai.slice(0, 2).join("");
  const letters = (word: string) => [...word].filter((ch) => LETTER.test(ch));
  const picked = words.length === 1 ? letters(words[0]).slice(0, 2) : [letters(words[0])[0], letters(words[1])[0]];
  return picked.join("").toUpperCase();
}

/**
 * One character for the account page's circle: the first letter of the name, in capitals (a Thai name gives its first
 * consonant, so no vowel stands alone), else the first letter of the email, else "?".
 */
export function initialOf(name: string, email: string): string {
  for (const text of [name, email]) {
    const thai = text.trim().split(/\s+/)[0]?.match(THAI_CONSONANT);
    const first = [...text].find((ch) => LETTER.test(ch));
    if (thai && first && /[฀-๿]/.test(first)) return thai[0];
    if (first) return first.toUpperCase();
  }
  return "?";
}
