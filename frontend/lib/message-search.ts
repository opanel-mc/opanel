export function parseSearchRegex(query: string, caseSensitive: boolean) {
  try {
    return new RegExp(query, caseSensitive ? "" : "i");
  } catch {
    return null;
  }
}

export function matchesSearch(text: string, filter: string | RegExp, caseSensitive: boolean) {
  if(filter instanceof RegExp) return filter.test(text);
  return caseSensitive ? text.includes(filter) : text.toLowerCase().includes(filter.toLowerCase());
}
