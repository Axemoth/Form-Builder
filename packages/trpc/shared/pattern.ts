export function isSafeRegex(pattern: string): boolean {
  // A pattern is vulnerable to ReDoS if it has nested quantifiers or consecutive quantifiers.
  // 1. Check for nested quantifiers like (a+)+, (a*)*, (a+)*, (\w+)+, etc.
  const nestedQuantifiersRegex = /\([^)]*[*+?][^)]*\)[*+?{]/;
  if (nestedQuantifiersRegex.test(pattern)) {
    return false;
  }

  // 2. Check for consecutive quantifiers like a++, a**
  const consecutiveQuantifiersRegex = /[*+?]{2,}/;
  if (consecutiveQuantifiersRegex.test(pattern)) {
    return false;
  }

  // 3. Check for overlapping alternative groups with quantifiers e.g. (a|a)+
  const groupWithAlternativesRegex = /\([^|)]*\|[^)]*\)[*+?]/;
  if (groupWithAlternativesRegex.test(pattern)) {
    const inside = pattern.match(/\(([^)]+)\)/);
    if (inside && inside[1]) {
      const parts = inside[1].split("|");
      const hasQuantifier = parts.some((p) => /[*+?]/.test(p));
      const hasDuplicates = new Set(parts).size !== parts.length;
      if (hasQuantifier || hasDuplicates) {
        return false;
      }
    }
  }

  return true;
}
