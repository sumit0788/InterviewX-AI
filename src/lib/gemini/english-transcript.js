/** The voice model sometimes leaks markers such as "<no speech detected>" into its captions. */
export function spokenOnly(text) {
  return text.replace(/<!--.*?(?:-->|$)/gs, " ").replace(/<no speech detected>\S*/gi, " ").replace(/<\/?[a-z_]+[^<>]{0,60}>/gi, " ").replace(/\s+/g, " ").trim();
}

/** Where the voice model starts to read its private reasoning aloud: 0 for the whole turn, -1 for never. */
export function reasoningStart(text) {
  if (/^\W*(thinking process|thought process|my reasoning|analy[sz]e the answer|record_answer|next_move)\b/i.test(text)) return 0;
  // Speech has no bullet points or bold headings.
  const at = text.search(/(?:^|\s)(?:\d\.\s+)?\*\*[A-Z]|\s\*\s+["“]?[A-Z][a-z]/);
  // Reasoning after a complete question only has to be cut off.
  return at > 0 && !text.slice(0, at).includes("?") ? 0 : at;
}

export const NOT_ENGLISH_NOTE = "(Answer was not in English)";

/** Interviews are in English, so speech recognised as another language is shown as a note. */
export function englishOnly(text) {
  const letters = text.match(/\p{L}/gu)?.length ?? 0;
  const foreign = text.match(/(?!\p{Script=Latin})\p{L}/gu)?.length ?? 0;
  return /[¿¡]/.test(text) || (letters > 0 && foreign / letters > 0.3) ? NOT_ENGLISH_NOTE : text;
}
