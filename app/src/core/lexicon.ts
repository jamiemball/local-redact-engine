// Name lists and ordinary words (shared/names/lexicon.json.gz). Callers decompress; this module only wraps the lists in Sets.
export interface Lexicon { first: Set<string>; last: Set<string>; common: Set<string>; countries: Set<string>; towns: Set<string> }
export interface LexiconData { first: string[]; last: string[]; common: string[]; countries: string[]; towns: string[] }
export const makeLexicon = (d: LexiconData): Lexicon => ({ first: new Set(d.first), last: new Set(d.last), common: new Set(d.common), countries: new Set(d.countries), towns: new Set(d.towns) });
